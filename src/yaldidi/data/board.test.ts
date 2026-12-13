import { afterEach, describe, expect, it, vi } from 'vitest';
import { BOARD_POLL_MS, createBoardFeed, guardBoard } from './board';

const NOW = Date.parse('2026-12-12T20:16:00Z');
const URL = '/feed/v1/yaldidi/board.json';

const pin = (place: number, extra: Record<string, unknown> = {}) => ({
  id: String(1449000000000000000n + BigInt(place)),
  place,
  at: '2026-12-12T19:58:00Z',
  name: 'Nick',
  text: 'Hello Yaldidi!',
  reply: null,
  why: 'A kind hello.',
  stickers: ['star'],
  ...extra,
});

const board = (pins: unknown[] = [pin(0)], extra: Record<string, unknown> = {}) => ({
  schema: 1,
  track: 'yaldidi',
  built_at: '2026-12-12T20:15:00Z',
  places: 8,
  pins,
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

function feedWith(answers: (Record<string, unknown> | number | Error)[]) {
  const f = fakeFetch(answers);
  return { feed: createBoardFeed(URL, { fetch: f.fn, now: () => NOW }), calls: f.calls };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('guardBoard', () => {
  it('passes a good file and refuses a file that the store would refuse', () => {
    expect(guardBoard(board(), NOW)).toEqual(board());
    expect(guardBoard(board([], { places: 6 }), NOW)).toBeNull();
    expect(guardBoard(board([pin(8)]), NOW)).toBeNull();
    expect(guardBoard(board([pin(0, { name: 'x'.repeat(25) })]), NOW)).toBeNull();
    expect(guardBoard(board([pin(0, { stickers: [] })]), NOW)).toBeNull();
    expect(guardBoard({ ...board(), lines: [] }, NOW)).toBeNull();
    expect(guardBoard(null, NOW)).toBeNull();
  });
});

describe('createBoardFeed', () => {
  it('fetches the url with no-cache and keeps the file', async () => {
    const { feed, calls } = feedWith([board()]);
    expect(feed.board()).toBeNull();
    await feed.load();
    expect(calls).toEqual([{ url: URL, init: { cache: 'no-cache' } }]);
    expect(feed.board()?.pins).toHaveLength(1);
  });

  it('keeps the last good file on a 204, a fault, a bad file, or bad JSON', async () => {
    const f = fakeFetch([board(), 204, 500, new Error('offline'), board([pin(9)])]);
    const feed = createBoardFeed(URL, { fetch: f.fn, now: () => NOW });
    await feed.load();
    for (let i = 0; i < 4; i++) await feed.load();
    expect(feed.board()).toEqual(board());

    const text = (body: string) =>
      createBoardFeed(URL, {
        fetch: (() => Promise.resolve(new Response(body, { status: 200 }))) as typeof fetch,
        now: () => NOW,
      });
    const broken = text('{not json');
    await broken.load();
    expect(broken.board()).toBeNull();
  });

  it('tells the listeners of a new file, and not of the same file again', async () => {
    const { feed } = feedWith([board(), board(), board([pin(0), pin(5)])]);
    const seen: number[] = [];
    feed.onChange((b) => seen.push(b.pins.length));
    await feed.load();
    await feed.load();
    await feed.load();
    expect(seen).toEqual([1, 2]);
  });

  it('shares one fetch between calls that come during it', async () => {
    const { feed, calls } = feedWith([board()]);
    await Promise.all([feed.load(), feed.load()]);
    expect(calls).toHaveLength(1);
  });

  it('fetches at the start and each 2 minutes until the stop', async () => {
    vi.useFakeTimers();
    const { feed, calls } = feedWith([board()]);
    feed.start();
    feed.start();
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(BOARD_POLL_MS - 1);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(calls).toHaveLength(2);
    feed.stop();
    await vi.advanceTimersByTimeAsync(3 * BOARD_POLL_MS);
    expect(calls).toHaveLength(2);
  });
});
