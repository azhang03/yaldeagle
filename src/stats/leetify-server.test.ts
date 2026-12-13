import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseLeetifySummary } from './leetify';
import { LEETIFY_CACHE, LEETIFY_URL, leetifyResponse } from './leetify-server';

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
  (body: unknown, status = 200) =>
  () =>
    Promise.resolve(new Response(JSON.stringify(body), { status }));

afterEach(() => {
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

  it('answers with only the four values and the cache header', async () => {
    stubFetch(json(PROFILE));
    const r = await leetifyResponse(KEY);
    expect(r.status).toBe(200);
    expect(r.headers.get('Cache-Control')).toBe(LEETIFY_CACHE);
    const text = await r.text();
    expect(text).not.toContain(KEY);
    const body = JSON.parse(text) as unknown;
    expect(body).toEqual({ matches: 1967, winRate: 0.4828, rating: 3.17, aim: 91.6207 });
    expect(parseLeetifySummary(body)).toEqual(body);
  });

  it('keeps the data for well under the 8 hours that Leetify allows', () => {
    const seconds = (name: string) => Number(new RegExp(`${name}=(\\d+)`).exec(LEETIFY_CACHE)![1]);
    expect(seconds('s-maxage') + seconds('stale-while-revalidate')).toBeLessThanOrEqual(4 * 3600);
  });

  it('gives null for a missing value', async () => {
    stubFetch(json({ total_matches: 12, ranks: {} }));
    const r = await leetifyResponse(KEY);
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ matches: 12, winRate: null, rating: null, aim: null });
  });

  it('answers with no key as the Steam route does, and sends nothing', async () => {
    const calls = stubFetch(json(PROFILE));
    const r = await leetifyResponse(undefined);
    expect(r.status).toBe(502);
    expect(r.headers.get('Cache-Control')).toBe('no-store');
    expect(await r.json()).toEqual({ error: 'no-key' });
    expect(calls).toHaveLength(0);
  });

  const timeout = () => Promise.reject(new DOMException('late', 'TimeoutError'));
  const offline = () => Promise.reject(new TypeError('fetch failed'));
  const notJson = () => Promise.resolve(new Response('<html>', { status: 200 }));
  it.each([
    ['401', json({ error: 'no' }, 401), 502, 'key'],
    ['429', json({ error: 'slow' }, 429), 503, 'busy'],
    ['500', json({}, 500), 502, 'upstream'],
    ['503', json({}, 503), 502, 'upstream'],
    ['a body that is not JSON', notJson, 502, 'shape'],
    ['a profile with none of the values', json({ name: 'x' }), 502, 'shape'],
    ['a body that is not an object', json([1, 2]), 502, 'shape'],
    ['no answer in time', timeout, 504, 'timeout'],
    ['no connection', offline, 502, 'network'],
  ])(
    'answers %s with its status, an error word, and no-store',
    async (_, answer, status, error) => {
      stubFetch(answer);
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const r = await leetifyResponse(KEY);
      expect(r.status).toBe(status);
      expect(r.headers.get('Cache-Control')).toBe('no-store');
      const text = await r.text();
      expect(JSON.parse(text)).toEqual({ error });
      expect(text).not.toContain(KEY);
      for (const args of warn.mock.calls) expect(args.join(' ')).not.toContain(KEY);
    },
  );
});
