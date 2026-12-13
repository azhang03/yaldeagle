import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseLeetifySummary } from './leetify';
import {
  LEETIFY_BROWSER_CACHE,
  LEETIFY_CDN_CACHE,
  LEETIFY_URL,
  leetifyResponse,
  resetLeetifyMemory,
} from './leetify-server';

const KEY = 'made-up-key-1234';
const PROFILE = {
  name: 'someone',
  steam64_id: '76561198130482337',
  total_matches: 1967,
  winrate: 0.4828,
  ranks: { leetify: 3.17, premier: 21000 },
  rating: { aim: 91.6207, positioning: 60 },
  recent_matches: [{ id: 'x' }],
};
const VALUES = { matches: 1967, winRate: 0.4828, rating: 3.17, aim: 91.6207 };

/** Replaces fetch with one that gives `answer` and keeps each call. */
function stubFetch(answer: () => Promise<Response>) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return answer();
  });
  return calls;
}

const json =
  (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status, headers }));

/** Moves the clock of Date. */
const later = (ms: number) => vi.setSystemTime(Date.now() + ms);

beforeEach(() => {
  resetLeetifyMemory();
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('leetifyResponse', () => {
  it('asks for the profile with the key in the Authorization header', async () => {
    const calls = stubFetch(json(PROFILE));
    await leetifyResponse(KEY);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe(
      'https://api-public.cs-prod.leetify.com/v3/profile?steam64_id=76561198130482337',
    );
    expect(LEETIFY_URL).toBe(calls[0]!.url);
    expect(new Headers(calls[0]!.init?.headers).get('Authorization')).toBe(`Bearer ${KEY}`);
    expect(calls[0]!.init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('answers with only the four values, a CDN cache header, and a browser header', async () => {
    stubFetch(json(PROFILE));
    const r = await leetifyResponse(KEY);
    expect(r.status).toBe(200);
    expect(r.headers.get('Vercel-CDN-Cache-Control')).toBe(LEETIFY_CDN_CACHE);
    expect(r.headers.get('Cache-Control')).toBe(LEETIFY_BROWSER_CACHE);
    // Vercel's CDN does not cache an answer with one of these in Cache-Control.
    expect(r.headers.get('Cache-Control')).not.toMatch(/no-store|no-cache|private/);
    const text = await r.text();
    expect(text).not.toContain(KEY);
    const body = JSON.parse(text) as unknown;
    expect(body).toEqual(VALUES);
    expect(parseLeetifySummary(body)).toEqual(body);
  });

  it('keeps the data for well under the 8 hours that Leetify allows', () => {
    const seconds = (name: string) =>
      Number(new RegExp(`${name}=(\\d+)`).exec(LEETIFY_CDN_CACHE)![1]);
    // The CDN times, and the 10 minutes of the copy in memory.
    expect(seconds('max-age') + seconds('stale-while-revalidate') + 600).toBeLessThanOrEqual(
      4 * 3600,
    );
  });

  it('gives null for a missing value', async () => {
    stubFetch(json({ total_matches: 12, ranks: {} }));
    const r = await leetifyResponse(KEY);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ matches: 12, winRate: null, rating: null, aim: null });
  });

  it('answers with no key as the Steam route does, sends nothing, and starts no wait', async () => {
    const calls = stubFetch(json(PROFILE));
    const r = await leetifyResponse(undefined);
    expect(r.status).toBe(502);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(await r.json()).toEqual({ error: 'no-key' });
    expect(calls).toHaveLength(0);
    expect((await leetifyResponse(KEY)).status).toBe(200);
    expect(calls).toHaveLength(1);
  });

  const timeout = () => Promise.reject(new DOMException('late', 'TimeoutError'));
  const offline = () => Promise.reject(new TypeError('fetch failed'));
  const notJson = () => Promise.resolve(new Response('<html>', { status: 200 }));
  const slowBody = () =>
    Promise.resolve({
      ok: true,
      status: 200,
      headers: new Headers(),
      json: () => Promise.reject(new DOMException('late', 'TimeoutError')),
    } as unknown as Response);
  it.each([
    ['401', json({ error: 'no' }, 401), 502, 'key'],
    ['429', json({ error: 'slow' }, 429), 503, 'busy'],
    ['500', json({}, 500), 502, 'upstream'],
    ['503', json({}, 503), 502, 'upstream'],
    ['a body that is not JSON', notJson, 502, 'shape'],
    ['a profile with none of the values', json({ name: 'x' }), 502, 'shape'],
    ['a body that is not an object', json([1, 2]), 502, 'shape'],
    ['no answer in time', timeout, 504, 'timeout'],
    ['no body in time', slowBody, 504, 'timeout'],
    ['no connection', offline, 502, 'network'],
  ])(
    'answers %s with its status, an error word, and no-store',
    async (_, answer, status, error) => {
      stubFetch(answer);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const r = await leetifyResponse(KEY);
      expect(r.status).toBe(status);
      expect(r.headers.get('Cache-Control')).toBe('no-store');
      expect(r.headers.get('Vercel-CDN-Cache-Control')).toBeNull();
      expect(r.headers.get('Retry-After')).toBeNull();
      const text = await r.text();
      expect(JSON.parse(text)).toEqual({ error });
      expect(text).not.toContain(KEY);
      for (const args of warn.mock.calls) expect(args.join(' ')).not.toContain(KEY);
    },
  );

  it('puts the key in no answer and no log line when the error text holds it', async () => {
    stubFetch(() => Promise.reject(new Error(`bad request with Bearer ${KEY}`)));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const r = await leetifyResponse(KEY);
    expect(r.status).toBe(502);
    expect(await r.text()).not.toContain(KEY);
    for (const spy of [warn, error, log]) {
      for (const args of spy.mock.calls) expect(args.map(String).join(' ')).not.toContain(KEY);
    }
  });
});

describe('the memory of the Leetify route', () => {
  it('answers from its copy for 10 minutes, and then asks Leetify again', async () => {
    const calls = stubFetch(json(PROFILE));
    await leetifyResponse(KEY);
    later(9 * 60_000);
    const r = await leetifyResponse(KEY);
    expect(calls).toHaveLength(1);
    expect(r.status).toBe(200);
    expect(r.headers.get('Vercel-CDN-Cache-Control')).toBe(LEETIFY_CDN_CACHE);
    expect(await r.json()).toEqual(VALUES);
    later(60_000);
    await leetifyResponse(KEY);
    expect(calls).toHaveLength(2);
  });

  it('does not use its copy when the clock moved back', async () => {
    const calls = stubFetch(json(PROFILE));
    await leetifyResponse(KEY);
    later(-1000);
    await leetifyResponse(KEY);
    expect(calls).toHaveLength(2);
  });

  it('shares one request among calls that come together', async () => {
    const calls = stubFetch(json(PROFILE));
    const answers = await Promise.all([leetifyResponse(KEY), leetifyResponse(KEY)]);
    expect(answers.map((r) => r.status)).toEqual([200, 200]);
    expect(calls).toHaveLength(1);
  });

  it('waits the seconds of Retry-After after a 429, and answers the fault meanwhile', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let answer = json({}, 429, { 'Retry-After': '120' });
    const calls = stubFetch(() => answer());
    expect((await leetifyResponse(KEY)).status).toBe(503);
    answer = json(PROFILE);
    later(119_000);
    const r = await leetifyResponse(KEY);
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({ error: 'busy' });
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(calls).toHaveLength(1);
    later(1000);
    expect((await leetifyResponse(KEY)).status).toBe(200);
    expect(calls).toHaveLength(2);
  });

  it.each([
    ['a short Retry-After', '5', 30_000],
    ['a long Retry-After', '3600', 600_000],
    ['no Retry-After', null, 30_000],
    ['a Retry-After that is too large', '1e306', 600_000],
    ['a Retry-After of Infinity', 'Infinity', 600_000],
    ['a Retry-After that is not a number', 'soon', 30_000],
  ])('keeps the wait after a 429 with %s from 30 s to 10 minutes', async (_, header, waitMs) => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const calls = stubFetch(json({}, 429, header === null ? {} : { 'Retry-After': header }));
    await leetifyResponse(KEY);
    later(waitMs - 1000);
    await leetifyResponse(KEY);
    expect(calls).toHaveLength(1);
    later(1000);
    await leetifyResponse(KEY);
    expect(calls).toHaveLength(2);
  });

  it('waits 10 minutes after a 401', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const calls = stubFetch(json({}, 401));
    await leetifyResponse(KEY);
    later(599_000);
    const r = await leetifyResponse(KEY);
    expect(r.status).toBe(502);
    expect(await r.json()).toEqual({ error: 'key' });
    expect(calls).toHaveLength(1);
    later(1000);
    await leetifyResponse(KEY);
    expect(calls).toHaveLength(2);
  });

  it('waits 30 s after another fault', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const calls = stubFetch(json({}, 500));
    await leetifyResponse(KEY);
    later(29_000);
    expect((await leetifyResponse(KEY)).status).toBe(502);
    expect(calls).toHaveLength(1);
    later(1000);
    await leetifyResponse(KEY);
    expect(calls).toHaveLength(2);
  });
});
