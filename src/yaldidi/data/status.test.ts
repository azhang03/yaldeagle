import { describe, expect, it } from 'vitest';
import { ageText, moodStep, yaldidiStatus } from './status';
import { createVoice } from './voice';

const NOW = Date.parse('2026-12-12T20:16:00Z');
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

/** A time `ms` before NOW, as an ISO time and as a line id. */
const iso = (ms: number): string => new Date(NOW - ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
const id = (ms: number): string => iso(ms).replace(/[-:]/g, '');
const line = (agoMs: number, text: string) => ({ id: id(agoMs), at: iso(agoMs), text });

const CULVERT = 'A culvert is a water tunnel!! I like it a lot.';
const LEVEL = 'Is it level in here? I think it is. I checked with my beak.';
const MOOD = { level: 72, word: 'happy', because: 'a friend talked to it' };

const file = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  schema: 1,
  track: 'yaldidi',
  built_at: iso(MIN),
  state: 'awake',
  lines: [line(2 * HOUR, LEVEL), line(12 * MIN, CULVERT)],
  ...extra,
});

/** The status after one poll of a voice that gets `answer`, at the time `nowMs`. */
async function statusOf(answer: Record<string, unknown> | number, nowMs = NOW) {
  const fetchFn = (() =>
    Promise.resolve(
      typeof answer === 'number' ? new Response(null, { status: answer }) : Response.json(answer),
    )) as typeof fetch;
  const voice = createVoice('/feed/v1/yaldidi/now.json', { fetch: fetchFn, now: () => NOW });
  await voice.poll();
  return yaldidiStatus(voice.file(), nowMs);
}

describe('yaldidiStatus', () => {
  it('is away with no file', async () => {
    expect(yaldidiStatus(null, NOW)).toEqual({ away: true });
    expect(await statusOf(204)).toEqual({ away: true });
  });

  it('is away when the only file fails the check', async () => {
    expect(await statusOf(file({ state: 'dreaming' }))).toEqual({ away: true });
    expect(await statusOf(file({ mood: { ...MOOD, word: 'sad' } }))).toEqual({ away: true });
  });

  it('is away when built_at is 45 minutes old or more', async () => {
    expect(await statusOf(file({ built_at: iso(45 * MIN) }))).toEqual({ away: true });
    expect((await statusOf(file({ built_at: iso(44 * MIN) }))).away).toBe(false);
  });

  it('goes away when the kept file grows old', async () => {
    expect((await statusOf(file())).away).toBe(false);
    expect(await statusOf(file(), NOW + 44 * MIN)).toEqual({ away: true });
  });

  it('gives the mood, the wish, and the newest line of an awake file', async () => {
    const s = await statusOf(file({ mood: MOOD, wish: 'a culvert sticker' }));
    expect(s).toEqual({
      away: false,
      state: 'awake',
      mood: MOOD,
      wish: 'a culvert sticker',
      line: { text: CULVERT, atMs: NOW - 12 * MIN },
    });
  });

  it('gives null for an absent mood and wish', async () => {
    const s = await statusOf(file());
    expect(s).toMatchObject({ away: false, mood: null, wish: null });
  });

  it('gives the asleep state with its last line', async () => {
    const s = await statusOf(file({ state: 'asleep' }));
    expect(s).toMatchObject({ away: false, state: 'asleep', line: { text: CULVERT } });
  });

  it('finds the newest line by its time, not by its place in the list', async () => {
    const s = await statusOf(file({ lines: [line(12 * MIN, CULVERT), line(2 * HOUR, LEVEL)] }));
    expect(s).toMatchObject({ line: { text: CULVERT } });
  });

  it('gives no line for a file with no lines', async () => {
    expect(await statusOf(file({ lines: [] }))).toMatchObject({ away: false, line: null });
  });

  it('gives the line even after the bubble used it up', async () => {
    const fetchFn = (() => Promise.resolve(Response.json(file()))) as typeof fetch;
    const voice = createVoice('/x', { fetch: fetchFn, now: () => NOW });
    await voice.poll();
    expect(voice.next()?.text).toBe(CULVERT);
    expect(yaldidiStatus(voice.file(), NOW)).toMatchObject({ line: { text: CULVERT } });
  });

  it('keeps the good file after a failed poll and a bad file, until it is 45 minutes old', async () => {
    const good = file({ mood: MOOD, wish: 'a culvert sticker' });
    const answers: (Record<string, unknown> | Error)[] = [
      good,
      new Error('offline'),
      file({ state: 'dreaming' }),
    ];
    let t = NOW;
    const fetchFn = (() => {
      const answer = answers.shift();
      return answer instanceof Error
        ? Promise.reject(answer)
        : Promise.resolve(Response.json(answer));
    }) as typeof fetch;
    const voice = createVoice('/x', { fetch: fetchFn, now: () => t });
    await voice.poll();
    await voice.poll();
    await voice.poll();
    expect(yaldidiStatus(voice.file(), t)).toMatchObject({
      away: false,
      mood: MOOD,
      wish: 'a culvert sticker',
      line: { text: CULVERT },
    });
    // The good file was built 1 minute before NOW.
    t = NOW + 43 * MIN;
    expect(yaldidiStatus(voice.file(), t).away).toBe(false);
    t = NOW + 44 * MIN;
    expect(yaldidiStatus(voice.file(), t)).toEqual({ away: true });
  });

  it('leaves a waiting line waiting', async () => {
    const fetchFn = (() => Promise.resolve(Response.json(file()))) as typeof fetch;
    const voice = createVoice('/x', { fetch: fetchFn, now: () => NOW });
    await voice.poll();
    expect(voice.ready()).toBe(true);
    yaldidiStatus(voice.file(), NOW);
    yaldidiStatus(voice.file(), NOW);
    expect(voice.ready()).toBe(true);
    expect(voice.next()?.text).toBe(CULVERT);
  });
});

describe('moodStep', () => {
  it('gives 1 to 5 from the lowest word to the highest', () => {
    const words = ['grumpy', 'bored', 'content', 'happy', 'delighted'] as const;
    expect(words.map((word) => moodStep({ level: 50, word, because: 'a quiet day' }))).toEqual([
      1, 2, 3, 4, 5,
    ]);
  });
});

describe('ageText', () => {
  it('gives minutes under an hour, hours under 2 days, then days', () => {
    expect(ageText(-5000)).toBe('just now');
    expect(ageText(59 * 1000)).toBe('just now');
    expect(ageText(MIN)).toBe('1 min ago');
    expect(ageText(12 * MIN + 30 * 1000)).toBe('12 min ago');
    expect(ageText(59 * MIN)).toBe('59 min ago');
    expect(ageText(HOUR)).toBe('1 h ago');
    expect(ageText(2 * HOUR + 59 * MIN)).toBe('2 h ago');
    expect(ageText(47 * HOUR)).toBe('47 h ago');
    expect(ageText(48 * HOUR)).toBe('2 d ago');
  });
});
