import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFeed, dayBefore } from './feed';
import { makeDay, makeLive, makePc, makeRoute, makeTotals } from './test-fixture';

const START = Date.parse('2026-06-02T12:01:00Z');
let store: Record<string, unknown>;
let calls: string[];

const fakeFetch = (async (input: string) => {
  const path = String(input).slice('base/'.length);
  calls.push(path);
  if (!(path in store)) return new Response(null, { status: 204 });
  const body = store[path];
  if (body === 'down') throw new TypeError('no network');
  return new Response(JSON.stringify(body), { status: 200 });
}) as unknown as typeof fetch;

/** Lets the queue of the client run. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
  await vi.advanceTimersByTimeAsync(0);
};
const nextPoll = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(60_000);
  await settle();
};

beforeEach(() => {
  vi.useFakeTimers({ now: START });
  calls = [];
  store = {
    'live.json': makeLive(),
    'days/2026-06-01.json': makeDay('2026-06-01', { complete: true }),
    'days/2026-06-02.json': makeDay('2026-06-02'),
    'route.json': makeRoute(),
    'totals.json': makeTotals(),
  };
});
afterEach(() => vi.useRealTimers());

async function started() {
  const feed = createFeed('base/', { fetch: fakeFetch });
  feed.start();
  await settle();
  return feed;
}

describe('createFeed', () => {
  it('loads the live file, two days, the route, and the totals', async () => {
    const feed = await started();
    expect(feed.status).toBe('live');
    expect([...feed.files!.days.keys()].sort()).toEqual(['2026-06-01', '2026-06-02']);
    expect(feed.files!.route?.end.title).toBe('The end');
    expect(feed.files!.totals?.items).toHaveLength(1);
    feed.stop();
  });

  it('is empty with an empty store, and offline with no answer', async () => {
    store = {};
    const empty = await started();
    expect([empty.status, empty.files]).toEqual(['empty', null]);
    empty.stop();
    store = { 'live.json': 'down' };
    const off = await started();
    expect(off.status).toBe('offline');
    off.stop();
  });

  it('forgets all files when the live file leaves the store', async () => {
    const feed = await started();
    delete store['live.json'];
    await nextPoll();
    expect([feed.status, feed.files]).toEqual(['empty', null]);
    feed.stop();
  });

  it('keeps the last good file after a file that fails the check, and after a lost answer', async () => {
    const feed = await started();
    store['live.json'] = { ...makeLive({ built_at: '2026-06-02T12:09:00Z' }), secret_score: 1 };
    await nextPoll();
    expect(feed.files!.live.built_at).toBe('2026-06-02T12:00:35Z');
    store['live.json'] = 'down';
    await nextPoll();
    expect(feed.status).toBe('live');
    feed.stop();
  });

  it('does not ask again for a complete day, but does after a new days_rev', async () => {
    const feed = await started();
    calls = [];
    await nextPoll();
    expect(calls).toEqual(['live.json']);
    store['live.json'] = makeLive({ days_rev: 2 });
    store['days/2026-06-01.json'] = makeDay('2026-06-01', { complete: true, events: [] });
    await nextPoll();
    expect(feed.files!.days.get('2026-06-01')?.events).toEqual([]);
    feed.stop();
  });

  it('asks for the day of today again after 10 minutes', async () => {
    const feed = await started();
    calls = [];
    for (let i = 0; i < 10; i++) await nextPoll();
    expect(calls.filter((c) => c === 'days/2026-06-02.json')).toHaveLength(1);
    expect(calls.filter((c) => c === 'route.json')).toHaveLength(2);
    feed.stop();
  });

  it('loads an older day for the replay only when the live file lists it', async () => {
    store['live.json'] = makeLive({ days: ['2026-05-20', '2026-06-01', '2026-06-02'] });
    store['days/2026-05-20.json'] = makeDay('2026-05-20', { complete: true });
    const feed = await started();
    expect(feed.files!.days.has('2026-05-20')).toBe(false);
    await feed.loadDay('2026-05-20');
    expect(feed.files!.days.has('2026-05-20')).toBe(true);
    calls = [];
    await feed.loadDay('2026-05-19');
    expect(calls).toEqual([]);
    feed.stop();
  });

  it('gives a new object with each change', async () => {
    const feed = await started();
    const first = feed.files;
    store['live.json'] = makeLive({
      built_at: '2026-06-02T12:01:35Z',
      pcs: [makePc('sonnet', { state: 'building' }), makePc('opus')],
    });
    await nextPoll();
    expect(feed.files).not.toBe(first);
    expect(feed.files!.live.pcs[0]?.state).toBe('building');
    feed.stop();
  });
});

describe('dayBefore', () => {
  it('crosses a month', () => expect(dayBefore('2026-06-01')).toBe('2026-05-31'));
});
