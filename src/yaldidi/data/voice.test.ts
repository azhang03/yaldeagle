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

  it('gives only the newest of the new lines of a later file', async () => {
    const later = file({ lines: [line(10 * MIN), line(5 * MIN), line(2 * MIN)] });
    const { voice } = voiceWith([file(), later]);
    await voice.poll();
    voice.next();
    await voice.poll();
    expect(voice.next()?.id).toBe(id(2 * MIN));
    expect(voice.next()).toBeNull();
  });

  it('drops a waiting line when a later file brings newer lines, and never repeats one', async () => {
    // Poll 1: the newest line of the first file waits. It does not show before poll 2.
    const first = file({ lines: [line(60 * MIN), line(40 * MIN), line(30 * MIN)] });
    // Poll 2: two new lines. The oldest line falls out of the list.
    const second = file({ lines: [line(40 * MIN), line(30 * MIN), line(8 * MIN), line(6 * MIN)] });
    // Poll 3: one more new line, and the next oldest falls out.
    const third = file({ lines: [line(30 * MIN), line(8 * MIN), line(6 * MIN), line(MIN)] });
    const { voice } = voiceWith([first, second, second, third]);
    const said: string[] = [];
    const say = (): void => {
      const l = voice.next();
      if (l) said.push(l.id);
    };
    await voice.poll();
    expect(voice.ready()).toBe(true);
    await voice.poll();
    say();
    say();
    await voice.poll();
    say();
    await voice.poll();
    say();
    say();
    expect(said).toEqual([id(6 * MIN), id(MIN)]);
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

  it.each([
    ['first', []],
    ['after a 204', [204]],
    ['after a fault', [new Error('offline')]],
  ])(
    'gives only the newest line after an empty file (%s)',
    async (_name, before: (number | Error)[]) => {
      const three = file({ lines: [line(20 * MIN), line(10 * MIN), line(5 * MIN)] });
      const { voice } = voiceWith([...before, file({ lines: [] }), three]);
      for (let i = 0; i <= before.length; i++) {
        await voice.poll();
        expect(voice.ready()).toBe(false);
      }
      await voice.poll();
      expect(voice.next()?.id).toBe(id(5 * MIN));
      expect(voice.next()).toBeNull();
    },
  );

  it.each([
    ['shows while it is under 6 hours old', 60 * MIN, true],
    ['does not show once it is 6 hours old', VOICE_LINE_MAX_AGE_MS - 10 * MIN, false],
  ])('holds a waiting line while the file is old: it %s', async (_name, later, shows) => {
    let now = NOW;
    // The second file is built 1 minute before the later time, and holds the same line.
    const fresh = file({ built_at: iso(MIN - later), lines: [line(10 * MIN)] });
    const { voice } = voiceWith([file({ lines: [line(10 * MIN)] }), fresh], () => now);
    await voice.poll();
    now = NOW + VOICE_FILE_MAX_AGE_MS;
    expect(voice.ready()).toBe(false);
    now = NOW + later;
    await voice.poll();
    expect(voice.next()?.id ?? null).toBe(shows ? id(10 * MIN) : null);
    expect(voice.next()).toBeNull();
  });

  it('gives a line with a time in the future once', async () => {
    const { voice } = voiceWith([file({ lines: [line(-5 * MIN)] })]);
    await voice.poll();
    expect(voice.next()?.id).toBe(id(-5 * MIN));
    await voice.poll();
    expect(voice.next()).toBeNull();
  });

  it('keeps HTML as plain text', async () => {
    const { voice } = voiceWith([file({ lines: [line(MIN, 'A <b>bold</b> culvert.')] })]);
    await voice.poll();
    expect(voice.next()?.text).toBe('A <b>bold</b> culvert.');
  });

  it('polls after start and then each pollMs, until stop', async () => {
    vi.useFakeTimers();
    const f = fakeFetch([file()]);
    const voice = createVoice(URL, { fetch: f.fn, pollMs: 1000 });
    voice.start();
    voice.start();
    await vi.advanceTimersByTimeAsync(0);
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
    const voice = createVoice(URL, { fetch: f.fn });
    voice.start();
    await vi.advanceTimersByTimeAsync(119000);
    expect(f.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(f.calls).toHaveLength(2);
    voice.stop();
  });

  it('does not fetch at a start less than pollMs after the last fetch', async () => {
    vi.useFakeTimers();
    const f = fakeFetch([file()]);
    const voice = createVoice(URL, { fetch: f.fn, pollMs: 10000 });
    voice.start();
    await vi.advanceTimersByTimeAsync(3000);
    voice.stop();
    voice.start();
    await vi.advanceTimersByTimeAsync(6000);
    expect(f.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(f.calls).toHaveLength(2);
    voice.stop();
  });

  it('waits the delay before the first fetch, and a stop in the delay cancels it', async () => {
    vi.useFakeTimers();
    const f = fakeFetch([file()]);
    const voice = createVoice(URL, { fetch: f.fn });
    voice.start(1500);
    await vi.advanceTimersByTimeAsync(1000);
    voice.stop();
    await vi.advanceTimersByTimeAsync(5000);
    expect(f.calls).toHaveLength(0);
    voice.start(1500);
    await vi.advanceTimersByTimeAsync(1499);
    expect(f.calls).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1);
    expect(f.calls).toHaveLength(1);
    voice.stop();
  });

  it('runs one fetch at a time', async () => {
    const { voice, calls } = voiceWith([file()]);
    await Promise.all([voice.poll(), voice.poll()]);
    expect(calls).toHaveLength(1);
  });
});
