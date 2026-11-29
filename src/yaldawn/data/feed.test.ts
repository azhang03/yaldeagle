import { describe, expect, it } from 'vitest';
import type { DayFile } from './contract';
import { createFeed, type Feed } from './feed';
import { BUILT_AT, FIXTURE, FIXTURE_FILES, MONTH, S1, S2, S3, fixtureFetch } from './test-fixture';

const BASE = 'https://feed.test/v1/yaldawn/';
const NEW_BUILD = '2026-07-06T22:00:00Z';

/** A fetch on a set of files that counts the requests of each path and can fail on demand. */
function counted(start: Record<string, unknown> = FIXTURE_FILES): {
  fetch: typeof fetch;
  calls: Map<string, number>;
  files: Record<string, unknown>;
  fail: { on: boolean };
} {
  const files = { ...start };
  const calls = new Map<string, number>();
  const fail = { on: false };
  const inner = fixtureFetch(files);
  const wrapped = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const path = String(input).slice(BASE.length);
    calls.set(path, (calls.get(path) ?? 0) + 1);
    if (fail.on) throw new Error('offline');
    return inner(input, init);
  };
  return { fetch: wrapped as typeof fetch, calls, files, fail };
}

const feedOn = (f: { fetch: typeof fetch }): Feed =>
  createFeed(BASE, { fetch: f.fetch, pollMs: 3600e3 });

/** Puts a new build into the files: live.json and the given files get a new built_at. */
function newBuild(files: Record<string, unknown>, paths: string[]): void {
  files['live.json'] = { ...FIXTURE.live, built_at: NEW_BUILD };
  for (const p of paths) {
    const old = files[p];
    if (typeof old === 'object' && old !== null) files[p] = { ...old, built_at: NEW_BUILD };
  }
}

describe('createFeed', () => {
  it('starts as connecting and shows an empty store after a 204', async () => {
    const f = counted({});
    const feed = feedOn(f);
    expect(feed.status).toBe('connecting');
    await feed.refresh();
    expect(feed.status).toBe('empty');
    expect(feed.live).toBeNull();
    expect(f.calls.get('arms/R.json')).toBeUndefined();
  });

  it('loads live.json and then the file of each arm', async () => {
    const f = counted();
    const feed = feedOn(f);
    let heard = 0;
    feed.onChange(() => heard++);
    await feed.refresh();
    expect(feed.status).toBe('ok');
    expect(feed.live?.next_session).toBe(S3);
    expect([...feed.files.arms.keys()].sort()).toEqual(['A-owl', 'R', 'R20']);
    for (const a of ['R', 'R20', 'A-owl']) expect(f.calls.get(`arms/${a}.json`)).toBe(1);
    expect(heard).toBe(1);
  });

  it('polls when started, and stops', async () => {
    const f = counted();
    const feed = feedOn(f);
    const changed = new Promise<void>((resolve) => feed.onChange(resolve));
    feed.start();
    feed.start();
    await changed;
    feed.stop();
    expect(f.calls.get('live.json')).toBe(1);
  });

  it('keeps the files and shows offline when a poll fails', async () => {
    const f = counted();
    const feed = feedOn(f);
    await feed.refresh();
    f.fail.on = true;
    await feed.refresh();
    expect(feed.status).toBe('offline');
    expect(feed.live).not.toBeNull();
    expect(feed.files.arms.size).toBe(3);
    f.fail.on = false;
    await feed.refresh();
    expect(feed.status).toBe('ok');
  });

  it('shows offline with no live file on a first poll that fails', async () => {
    const f = counted();
    f.fail.on = true;
    const feed = feedOn(f);
    await feed.refresh();
    // How a page tells "the poll failed with nothing in memory".
    expect(feed.status).toBe('offline');
    expect(feed.live).toBeNull();
    expect(feed.files.arms.size).toBe(0);
  });

  it('takes a live.json that fails its guard as missing', async () => {
    const f = counted({ ...FIXTURE_FILES, 'live.json': { ...FIXTURE.live, schema: 2 } });
    const feed = feedOn(f);
    await feed.refresh();
    expect(feed.status).toBe('empty');
  });

  it('clears the files when the store loses live.json', async () => {
    const f = counted();
    const feed = feedOn(f);
    await feed.refresh();
    delete f.files['live.json'];
    await feed.refresh();
    expect(feed.status).toBe('empty');
    expect(feed.live).toBeNull();
    expect(feed.files.arms.size).toBe(0);
  });

  it('loads nothing again while built_at stays the same', async () => {
    const f = counted();
    const feed = feedOn(f);
    await feed.refresh();
    await feed.compare();
    await feed.day(S3);
    let heard = 0;
    feed.onChange(() => heard++);
    await feed.refresh();
    expect(f.calls.get('live.json')).toBe(2);
    expect(f.calls.get('arms/R.json')).toBe(1);
    expect(f.calls.get('compare.json')).toBe(1);
    expect(f.calls.get(`days/${S3}.json`)).toBe(1);
    expect(heard).toBe(0);
  });

  it('loads the files that can change again when built_at changes', async () => {
    const f = counted();
    const feed = feedOn(f);
    await feed.refresh();
    await Promise.all([
      feed.compare(),
      feed.health(),
      feed.trades(MONTH),
      feed.review(S2),
      feed.day(S1),
      feed.day(S3),
    ]);
    const settled: DayFile = {
      ...(FIXTURE.days[S3] as DayFile),
      built_at: NEW_BUILD,
      complete: true,
    };
    f.files[`days/${S3}.json`] = settled;
    newBuild(f.files, ['arms/R.json', 'compare.json']);
    let heard = 0;
    feed.onChange(() => heard++);
    await feed.refresh();
    for (const p of [
      'arms/R.json',
      'arms/R20.json',
      'arms/A-owl.json',
      'compare.json',
      'health.json',
      `trades/${MONTH}.json`,
      `days/${S3}.json`,
    ]) {
      expect(f.calls.get(p), p).toBe(2);
    }
    expect(f.calls.get(`days/${S1}.json`)).toBe(1);
    expect(f.calls.get(`reviews/${S2}.json`)).toBe(1);
    expect(feed.live?.built_at).toBe(NEW_BUILD);
    expect(feed.files.arms.get('R')?.built_at).toBe(NEW_BUILD);
    expect(feed.files.arms.get('R20')?.built_at).toBe(BUILT_AT);
    expect(feed.files.compare?.built_at).toBe(NEW_BUILD);
    expect(feed.files.days.get(S3)?.complete).toBe(true);
    expect(heard).toBe(1);
  });

  it('loads a complete day file only once', async () => {
    const f = counted();
    const feed = feedOn(f);
    await feed.refresh();
    await feed.day(S1);
    newBuild(f.files, []);
    await feed.refresh();
    await feed.day(S1);
    expect(f.calls.get(`days/${S1}.json`)).toBe(1);
  });

  it('makes one request for two calls of one file', async () => {
    const f = counted();
    const feed = feedOn(f);
    const [a, b] = await Promise.all([feed.day(S2), feed.day(S2)]);
    expect(a).toBe(b);
    expect(a?.session).toBe(S2);
    expect(await feed.day(S2)).toBe(a);
    expect(await feed.trades(MONTH)).toBe(await feed.trades(MONTH));
    expect(f.calls.get(`days/${S2}.json`)).toBe(1);
    expect(f.calls.get(`trades/${MONTH}.json`)).toBe(1);
  });

  it('gives null for a file that is not in the store, until the next build', async () => {
    const f = counted();
    const feed = feedOn(f);
    await feed.refresh();
    expect(await feed.review(S1)).toBeNull();
    expect(await feed.review(S1)).toBeNull();
    expect(f.calls.get(`reviews/${S1}.json`)).toBe(1);
    f.files[`reviews/${S1}.json`] = { ...FIXTURE.review, session: S1 };
    newBuild(f.files, []);
    await feed.refresh();
    expect((await feed.review(S1))?.session).toBe(S1);
  });

  it('gives null for a file that fails its guard or belongs to another key', async () => {
    const f = counted({
      ...FIXTURE_FILES,
      'compare.json': { ...FIXTURE.compare, track: 'yaldaq' },
      [`days/${S1}.json`]: FIXTURE.days[S2],
      'arms/R.json': FIXTURE.arms.R20,
    });
    const feed = feedOn(f);
    expect(await feed.compare()).toBeNull();
    expect(await feed.day(S1)).toBeNull();
    expect(await feed.arm('R')).toBeNull();
  });

  it('asks for no path that the store does not serve', async () => {
    const f = counted();
    const feed = feedOn(f);
    expect(await feed.arm('../live')).toBeNull();
    expect(await feed.day('27 Nov')).toBeNull();
    expect(await feed.trades('2026-7')).toBeNull();
    expect(f.calls.size).toBe(0);
  });

  it('keeps a loaded file when a load fails, and rejects with no file', async () => {
    const f = counted();
    const feed = feedOn(f);
    await feed.refresh();
    const health = await feed.health();
    f.fail.on = true;
    newBuild(f.files, []);
    await expect(feed.trades(MONTH)).rejects.toThrow(Error);
    await expect(feed.day(S2)).rejects.toThrow(Error);
    expect(await feed.health()).toBe(health);
    f.fail.on = false;
    // The failure is not kept: the next call tries again.
    expect((await feed.trades(MONTH))?.month).toBe(MONTH);
    expect(f.calls.get(`trades/${MONTH}.json`)).toBe(2);
    expect(feed.files.health).toBe(health);
  });

  it('gives one rejection to each call that shares a failed request', async () => {
    const f = counted();
    f.fail.on = true;
    const feed = feedOn(f);
    const [a, b] = await Promise.allSettled([feed.review(S2), feed.review(S2)]);
    expect(a.status).toBe('rejected');
    expect(b.status).toBe('rejected');
    expect(f.calls.get(`reviews/${S2}.json`)).toBe(1);
  });

  it('tells the listeners of a file that loads on demand', async () => {
    const f = counted();
    const feed = feedOn(f);
    let heard = 0;
    const off = feed.onChange(() => heard++);
    await feed.day(S2);
    expect(heard).toBe(1);
    expect(feed.files.days.get(S2)?.half_day).toBe(true);
    off();
    await feed.day(S1);
    expect(heard).toBe(1);
  });

  it('drops the file of an arm that leaves the roster', async () => {
    const f = counted();
    const feed = feedOn(f);
    await feed.refresh();
    f.files['live.json'] = {
      ...FIXTURE.live,
      built_at: NEW_BUILD,
      arms: FIXTURE.live.arms.filter((a) => a.arm !== 'A-owl'),
    };
    await feed.refresh();
    expect([...feed.files.arms.keys()].sort()).toEqual(['R', 'R20']);
  });
  it('takes a 500 answer as an error and keeps the files', async () => {
    const f = counted();
    const inner = f.fetch;
    let broken = false;
    const fetch500 = (async (input: RequestInfo | URL, init?: RequestInit) =>
      broken ? new Response('fault', { status: 500 }) : inner(input, init)) as typeof fetch;
    const feed = createFeed(BASE, { fetch: fetch500, pollMs: 3600e3 });
    await feed.refresh();
    await feed.day(S1);
    broken = true;
    await feed.refresh();
    expect(feed.status).toBe('offline');
    expect(feed.files.arms.size).toBe(3);
    await expect(feed.trades(MONTH)).rejects.toThrow(Error);
    expect(await feed.day(S1)).toBe(feed.files.days.get(S1));
    broken = false;
    expect((await feed.trades(MONTH))?.month).toBe(MONTH);
  });

  it('loads the roster and reloads after a build with no unhandled failure', async () => {
    const f = counted();
    const inner = f.fetch;
    let down = ['arms/R20.json'];
    const partial = (async (input: RequestInfo | URL, init?: RequestInit) =>
      down.some((p) => String(input).endsWith(p))
        ? new Response('fault', { status: 503 })
        : inner(input, init)) as typeof fetch;
    const feed = createFeed(BASE, { fetch: partial, pollMs: 3600e3 });
    await feed.refresh();
    expect(feed.status).toBe('ok');
    expect([...feed.files.arms.keys()].sort()).toEqual(['A-owl', 'R']);
    await feed.compare();
    await feed.day(S3);
    down = ['arms/R.json', 'arms/R20.json', 'compare.json', `days/${S3}.json`];
    newBuild(f.files, ['arms/R.json', 'compare.json']);
    await feed.refresh();
    expect(feed.status).toBe('ok');
    expect(feed.files.arms.get('R')?.built_at).toBe(BUILT_AT);
    expect(feed.files.compare?.built_at).toBe(BUILT_AT);
    expect(feed.files.days.has(S3)).toBe(true);
    await expect(feed.arm('R20')).rejects.toThrow(Error);
    down = [];
    expect((await feed.arm('R20'))?.arm).toBe('R20');
  });

  it('takes a body that is not JSON as a missing file', async () => {
    const f = counted();
    const inner = f.fetch;
    const fetchBad = (async (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith('health.json') || String(input).endsWith('live.json')
        ? new Response('{not json', { status: 200 })
        : inner(input, init)) as typeof fetch;
    const feed = createFeed(BASE, { fetch: fetchBad, pollMs: 3600e3 });
    await feed.refresh();
    expect(feed.status).toBe('empty');
    expect(await feed.health()).toBeNull();
    expect((await feed.compare())?.base_arm).toBe('R');
  });

  it('gives null for a day file that fails its guard', async () => {
    const { complete: _, ...noFlag } = FIXTURE.days[S1] as DayFile;
    const f = counted({
      ...FIXTURE_FILES,
      [`days/${S1}.json`]: noFlag,
      [`days/${S2}.json`]: { ...FIXTURE.days[S2], slots: null },
    });
    const feed = feedOn(f);
    expect(await feed.day(S1)).toBeNull();
    expect(await feed.day(S2)).toBeNull();
    expect(feed.files.days.size).toBe(0);
  });

  it('loads again a request that spans a new build', async () => {
    const f = counted();
    const inner = f.fetch;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let held = true;
    const gated = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (held && String(input).endsWith(`reviews/${S1}.json`)) {
        held = false;
        const answer = await inner(input, init);
        await gate;
        return answer;
      }
      return inner(input, init);
    }) as typeof fetch;
    const feed = createFeed(BASE, { fetch: gated, pollMs: 3600e3 });
    await feed.refresh();
    // The request starts before the build adds the file and answers 204 after it.
    const first = feed.review(S1);
    await new Promise((r) => setTimeout(r, 0));
    f.files[`reviews/${S1}.json`] = { ...FIXTURE.review, session: S1 };
    newBuild(f.files, []);
    await feed.refresh();
    release();
    expect((await first)?.session).toBe(S1);
    expect(feed.files.reviews.get(S1)?.session).toBe(S1);
    expect(f.calls.get(`reviews/${S1}.json`)).toBe(2);
  });

  it('keeps no old file from a request that spans a new build', async () => {
    const f = counted();
    const inner = f.fetch;
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    let held = true;
    const gated = (async (input: RequestInfo | URL, init?: RequestInit) => {
      if (held && String(input).endsWith('health.json')) {
        held = false;
        const answer = await inner(input, init);
        await gate;
        return answer;
      }
      return inner(input, init);
    }) as typeof fetch;
    const feed = createFeed(BASE, { fetch: gated, pollMs: 3600e3 });
    await feed.refresh();
    const first = feed.health();
    await new Promise((r) => setTimeout(r, 0));
    // The old answer lands after the poll has seen the new build.
    newBuild(f.files, ['health.json']);
    await feed.refresh();
    release();
    expect((await first)?.built_at).toBe(NEW_BUILD);
    expect(feed.files.health?.built_at).toBe(NEW_BUILD);
  });
});
