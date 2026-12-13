import { afterEach, describe, expect, it, vi } from 'vitest';
import { VOICE_FILE_MAX_AGE_MS, VOICE_LINE_MAX_AGE_MS, createVoice } from './voice';

const NOW = Date.parse('2026-12-12T20:16:00Z');
const URL = '/feed/v1/yaldidi/now.json';

/** A time `ms` before NOW, as an ISO time and as a line id. */
const iso = (ms: number): string => new Date(NOW - ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
const id = (ms: number): string => iso(ms).replace(/[-:]/g, '');

const MIN = 60 * 1000;
const line = (agoMs: number, text = `Line from ${agoMs / MIN} minutes ago.`) => ({
  id: id(agoMs),
  at: iso(agoMs),
  text,
});

const file = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  schema: 1,
  track: 'yaldidi',
  built_at: iso(MIN),
  state: 'awake',
  lines: [line(30 * MIN), line(10 * MIN)],
  ...extra,
});

/** A fetch that answers with the next item of the list: a file, a status, or an error. */
function fakeFetch(answers: (Record<string, unknown> | number | Error)[]) {
  const calls: { url: string; init: RequestInit | undefined }[] = [];
  const fn = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    calls.push({ url: String(input), init });
    const answer = answers.length > 1 ? answers.shift() : answers[0];
    if (answer instanceof Error) return Promise.reject(answer);
    if (typeof answer === 'number') return Promise.resolve(new Response(null, { status: answer }));
    return Promise.resolve(Response.json(answer));
  };
  return { fn: fn as typeof fetch, calls };
}

function voiceWith(answers: (Record<string, unknown> | number | Error)[], now = () => NOW) {
  const f = fakeFetch(answers);
  return { voice: createVoice(URL, { fetch: f.fn, now }), calls: f.calls };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('createVoice', () => {
  it('fetches the url with no-cache', async () => {
    const { voice, calls } = voiceWith([file()]);
    await voice.poll();
    expect(calls).toEqual([{ url: URL, init: { cache: 'no-cache' } }]);
  });

  it('gives only the newest line of the first file, once', async () => {
    const { voice } = voiceWith([file()]);
    expect(voice.ready()).toBe(false);
    await voice.poll();
    expect(voice.ready()).toBe(true);
    expect(voice.next()?.id).toBe(id(10 * MIN));
    expect(voice.ready()).toBe(false);
    expect(voice.next()).toBeNull();
  });

  it('finds the newest line by its time, not by its place in the list', async () => {
    const { voice } = voiceWith([file({ lines: [line(10 * MIN), line(30 * MIN)] })]);
    await voice.poll();
    expect(voice.next()?.id).toBe(id(10 * MIN));
    expect(voice.next()).toBeNull();
  });

  it('gives a new line of a later file', async () => {
    const later = file({ lines: [line(30 * MIN), line(10 * MIN), line(2 * MIN)] });
    const { voice } = voiceWith([file(), later]);
    await voice.poll();
    expect(voice.next()?.id).toBe(id(10 * MIN));
    await voice.poll();
    expect(voice.next()?.id).toBe(id(2 * MIN));
    expect(voice.next()).toBeNull();
  });

  it('gives the older new lines of a later file after the newest, while they are fresh', async () => {
    const later = file({ lines: [line(10 * MIN), line(5 * MIN), line(2 * MIN)] });
    const { voice } = voiceWith([file(), later]);
    await voice.poll();
    voice.next();
    await voice.poll();
    expect(voice.next()?.id).toBe(id(2 * MIN));
    expect(voice.next()?.id).toBe(id(5 * MIN));
    expect(voice.next()).toBeNull();
  });

  it('gives no line older than 6 hours', async () => {
    const lines = [line(VOICE_LINE_MAX_AGE_MS), line(VOICE_LINE_MAX_AGE_MS + MIN)];
    const { voice } = voiceWith([file({ lines })]);
    await voice.poll();
    expect(voice.next()).toBeNull();
  });

  it('gives a line just under 6 hours old', async () => {
    const { voice } = voiceWith([file({ lines: [line(VOICE_LINE_MAX_AGE_MS - 1000)] })]);
    await voice.poll();
    expect(voice.next()).not.toBeNull();
  });

  it('gives no line from a file built 45 minutes ago or more', async () => {
    const { voice } = voiceWith([file({ built_at: iso(VOICE_FILE_MAX_AGE_MS) })]);
    await voice.poll();
    expect(voice.next()).toBeNull();
  });

  it('stops giving lines when the file grows old', async () => {
    let now = NOW;
    const { voice } = voiceWith([file()], () => now);
    await voice.poll();
    now = NOW + VOICE_FILE_MAX_AGE_MS;
    expect(voice.next()).toBeNull();
  });

  it('gives no line while the mind is asleep', async () => {
    const { voice } = voiceWith([file({ state: 'asleep' })]);
    await voice.poll();
    expect(voice.next()).toBeNull();
  });

  it.each([
    ['an extra key', { extra: 1 }],
    ['an extra key in a line', { lines: [{ ...line(MIN), extra: 1 }] }],
    ['a line with a link', { lines: [line(MIN, 'Look at https://example.com')] }],
    ['a line that is too long', { lines: [line(MIN, 'a'.repeat(141))] }],
    ['a wrong track', { track: 'yaldawn' }],
    ['a wrong schema', { schema: 2 }],
  ])('gives no line from a file with %s', async (_name, extra) => {
    const { voice } = voiceWith([file(extra)]);
    await voice.poll();
    expect(voice.next()).toBeNull();
  });

  it('keeps the last good file after a 204, a fault, a bad file, or bad JSON', async () => {
    const later = file({ lines: [line(10 * MIN), line(2 * MIN)] });
    const { voice } = voiceWith([file(), 204, new Error('offline'), { bad: true }, 500, later]);
    await voice.poll();
    for (let i = 0; i < 4; i++) {
      await voice.poll();
      expect(voice.ready()).toBe(true);
    }
    expect(voice.next()?.id).toBe(id(10 * MIN));
    await voice.poll();
    expect(voice.next()?.id).toBe(id(2 * MIN));
  });

  it('takes the first good file as the first file, after a 204', async () => {
    const { voice } = voiceWith([204, file()]);
    await voice.poll();
    expect(voice.next()).toBeNull();
    await voice.poll();
    expect(voice.next()?.id).toBe(id(10 * MIN));
    expect(voice.next()).toBeNull();
  });

  it('keeps HTML as plain text', async () => {
    const { voice } = voiceWith([file({ lines: [line(MIN, 'A <b>bold</b> culvert.')] })]);
    await voice.poll();
    expect(voice.next()?.text).toBe('A <b>bold</b> culvert.');
  });

  it('polls at start and then each pollMs, until stop', async () => {
    vi.useFakeTimers();
    const f = fakeFetch([file()]);
    const voice = createVoice(URL, { fetch: f.fn, now: () => NOW, pollMs: 1000 });
    voice.start();
    voice.start();
    expect(f.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2500);
    expect(f.calls).toHaveLength(3);
    voice.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(f.calls).toHaveLength(3);
  });

  it('polls each 2 minutes by default', async () => {
    vi.useFakeTimers();
    const f = fakeFetch([file()]);
    const voice = createVoice(URL, { fetch: f.fn, now: () => NOW });
    voice.start();
    await vi.advanceTimersByTimeAsync(119000);
    expect(f.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(f.calls).toHaveLength(2);
    voice.stop();
  });

  it('runs one fetch at a time', async () => {
    const { voice, calls } = voiceWith([file()]);
    await Promise.all([voice.poll(), voice.poll()]);
    expect(calls).toHaveLength(1);
  });
});
