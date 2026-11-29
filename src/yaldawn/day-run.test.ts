import { describe, expect, it } from 'vitest';
import type { ArmFile, DayFile, LiveFile } from './data/contract';
import { FIXTURE, S1, S2, S3 } from './data/test-fixture';
import { plan, type DayTarget } from './day';
import { createDayRun, type DayFeed, type DayRun } from './day-run';
import type { BarControl, ReplayBar } from './hud/replay';
import type { Figure } from './scene/cast';
import { prepare } from './data/model';
import { etAt } from './data/story';

const ms = (iso: string): number => Date.parse(iso);
const DAY3 = FIXTURE.days[S3] as DayFile;

/** Runs the queued promise jobs, so the loads and their follow-ups finish. No real time passes. */
const settle = async (): Promise<void> => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

interface Harness {
  log: string[];
  notes: (string | null)[];
  wall: { t: number };
  feed: DayFeed;
  setLive(live: LiveFile): void;
  /** The day files of the store. null: the store has none. */
  store: Map<string, DayFile | null>;
  /** Runs the loads that wait (with `late` files). */
  flush(): void;
  fire(): void;
  ctl(): BarControl;
}

function harness(o: { now: string; late?: boolean }): Harness {
  const log: string[] = [];
  const notes: (string | null)[] = [];
  const wall = { t: ms(o.now) };
  const arms = new Map<string, ArmFile>();
  const days = new Map<string, DayFile>();
  const store = new Map<string, DayFile | null>(
    Object.entries(FIXTURE.days).map(([k, v]) => [k, v as DayFile]),
  );
  const fns: (() => void)[] = [];
  const waiting: (() => void)[] = [];
  let live: LiveFile | null = null;
  const fire = (): void => {
    for (const fn of fns) fn();
  };
  // Promise.withResolvers is not in the project's lib or Node version, so the executor form.
  const later = <T>(fn: () => T): Promise<T> =>
    new Promise<T>((resolve) => {
      const go = (): void => resolve(fn());
      if (o.late) waiting.push(go);
      else void Promise.resolve().then(go);
    });
  const feed: DayFeed = {
    get live() {
      return live;
    },
    files: {
      get live() {
        return live;
      },
      arms,
      days,
      trades: new Map(),
      reviews: new Map(),
      compare: null,
      health: null,
    },
    arm: (name) =>
      later(() => {
        const f = FIXTURE.arms[name] ?? null;
        if (f && arms.get(name) !== f) {
          arms.set(name, f);
          fire();
        }
        return f;
      }),
    day: (s) =>
      later(() => {
        const f = store.get(s) ?? null;
        if (f && days.get(s) !== f) {
          days.set(s, f);
          fire();
        }
        return f;
      }),
    trades: async () => null,
    review: async () => null,
    compare: async () => null,
    health: async () => null,
    onChange(fn) {
      fns.push(fn);
      return () => {};
    },
  } as DayFeed;
  let control: BarControl | null = null;
  const bar = (_layer: HTMLElement, c: BarControl): ReplayBar => {
    control = c;
    return {
      dock: {} as HTMLElement,
      setSessions() {},
      setStory() {},
      setArrival() {},
      setNote: (t) => notes.push(t),
      setCaption() {},
      setAside() {},
      update() {},
      destroy() {},
    };
  };
  const fig = (name: string): Figure =>
    ({
      setGlow: () => {},
      setRest: () => {},
      play: (act: string, opts?: Record<string, unknown>) =>
        log.push(`${name} ${act}${opts?.instant ? ' instant' : ''}`),
    }) as unknown as Figure;
  const target: DayTarget = {
    setRoster: () => {},
    setPhase: (p, s) => log.push(`phase ${p} ${s}`),
    setRise: () => {},
    setFlame: () => {},
    setGlory: () => {},
    flare: () => log.push('flare'),
    figure: (arm) => fig(arm),
    themis: () => fig('themis'),
    tyche: () => fig('tyche'),
    eagle: () => fig('eagle'),
    ring: (k) => log.push(`ring ${k}`),
    chip: (who, text) => log.push(`chip ${who} ${text}`),
    banner: (text) => log.push(`banner ${text}`),
  };
  return {
    log,
    notes,
    wall,
    feed,
    store,
    setLive(l) {
      live = l;
      fire();
    },
    flush() {
      for (const run of waiting.splice(0)) run();
    },
    fire,
    ctl: () => {
      if (!control) throw new Error('no bar');
      return control;
    },
    // The run is made by each test, with this harness's parts.
    ...{ target, bar },
  } as Harness & { target: DayTarget; bar: typeof bar };
}

function run(h: Harness, search = '', reduced = true) {
  const parts = h as Harness & {
    target: DayTarget;
    bar: (l: HTMLElement, c: BarControl) => ReplayBar;
  };
  const day = createDayRun({
    feed: h.feed,
    now: () => h.wall.t,
    target: parts.target,
    layer: {} as HTMLElement,
    search,
    reducedMotion: () => reduced,
    openSession: () => {},
    onDock: () => {},
    onJump: () => h.log.push('jump'),
    makeBar: parts.bar,
  });
  day.setActive(true);
  return day;
}

/** Steps the run for `seconds` of wall time in frames of 0.1 s. The wall clock moves too. */
function steps(h: Harness, day: DayRun, seconds: number): void {
  for (let s = 0; s < seconds; s += 0.1) {
    h.wall.t += 100;
    day.step(0.1);
  }
}

describe('createDayRun', () => {
  it('plays a settle that a new build brings while the session is in view', async () => {
    const h = harness({ now: '2026-07-06T21:30:00Z' });
    const day = run(h);
    h.setLive(FIXTURE.live);
    await settle();
    steps(h, day, 1);
    expect(day.scene?.session.session).toBe(S3);
    h.log.length = 0;
    // The next build settles S3.
    const settled: DayFile = { ...DAY3, settled_at: '2026-07-06T21:00:00Z', built_at: 'x' };
    h.store.set(S3, settled);
    h.setLive({
      ...FIXTURE.live,
      built_at: '2026-07-06T21:20:00Z',
      last_settled_session: S3,
      sessions: FIXTURE.live.sessions.map((r) => (r.session === S3 ? { ...r, settled: true } : r)),
    });
    await settle();
    steps(h, day, 1);
    expect(h.log).toContain('eagle loop');
    expect(h.log).not.toContain('jump');
  });

  it('a first live load waits for its files: no acts and no chips from late files', async () => {
    const h = harness({ now: '2026-07-06T15:00:00Z', late: true });
    const day = run(h);
    h.setLive(FIXTURE.live);
    steps(h, day, 0.5);
    expect(day.scene).toBeNull();
    h.flush();
    await settle();
    h.flush();
    await settle();
    steps(h, day, 2);
    expect(day.scene?.session.session).toBe(S3);
    const acts = h.log.filter((x) => /^(themis|tyche|eagle|R|R20|A-owl) /.test(x));
    expect(acts.every((x) => x.endsWith(' instant'))).toBe(true);
    expect(h.log.some((x) => x.startsWith('chip'))).toBe(false);
  });

  it('a live switch to the next session acts out its evening pushes', async () => {
    const h = harness({ now: '2026-07-02T22:00:00Z' });
    const day = run(h);
    const before = {
      ...FIXTURE.live,
      sessions: FIXTURE.live.sessions.filter((r) => r.session !== S3),
    };
    h.setLive(before);
    await settle();
    steps(h, day, 1.5);
    expect(day.scene?.session.session).toBe(S2);
    h.log.length = 0;
    h.setLive({ ...FIXTURE.live, built_at: '2026-07-02T21:45:00Z' });
    await settle();
    steps(h, day, 1.5);
    await settle();
    steps(h, day, 1.5);
    expect(day.scene?.session.session).toBe(S3);
    expect(h.log.some((x) => x.startsWith('chip arm:R Sealed'))).toBe(true);
    expect(h.log).toContain('R seal');
  });

  it('a feed change during a replay keeps the time and makes no jump', async () => {
    const h = harness({ now: '2026-07-06T15:00:00Z' });
    const day = run(h, `?session=${S2}&speed=1`);
    h.setLive(FIXTURE.live);
    await settle();
    steps(h, day, 1);
    expect(day.clock.session).toBe(S2);
    const s = day.clock.s ?? 0;
    h.log.length = 0;
    // A document loads a trades file: the feed fires, with no input of the day changed.
    h.fire();
    steps(h, day, 0.5);
    expect(h.log).not.toContain('jump');
    expect(day.clock.s ?? 0).toBeGreaterThan(s);
  });

  it('shows the banner of a pending read after the jump of the same frame', async () => {
    const h = harness({ now: '2026-07-30T12:00:00Z' });
    const day = run(h);
    h.setLive(FIXTURE.live);
    await settle();
    steps(h, day, 0.2);
    const banner = h.log.findIndex((x) => x.startsWith('banner'));
    expect(banner).toBeGreaterThan(h.log.lastIndexOf('jump'));
    expect(h.log[banner]).toBe('banner The read of day 20 is not in the record yet.');
  });

  it('a session with no day file stays live and says so in the bar', async () => {
    const h = harness({ now: '2026-07-06T15:00:00Z' });
    h.store.set(S1, null);
    const day = run(h, `?session=${S1}`);
    h.setLive(FIXTURE.live);
    await settle();
    steps(h, day, 0.5);
    expect(day.clock.live).toBe(true);
    expect(day.scene?.session.session).toBe(S3);
    expect(h.notes).toContain('The file of Wed 1 Jul could not be loaded.');
  });

  it('a jump from the bar lands just before its moment and plays', async () => {
    const h = harness({ now: '2026-07-06T15:00:00Z' });
    const day = run(h, `?session=${S2}&paused`);
    h.setLive(FIXTURE.live);
    await settle();
    steps(h, day, 0.2);
    const story = day.clock.story;
    const mark = story?.marks.find((m) => m.moment.kind === 'deadline');
    if (!mark) throw new Error('no deadline mark');
    h.ctl().jump(mark.s);
    expect(day.clock.playing).toBe(true);
    expect(day.clock.s).toBeCloseTo(Math.max(0, mark.s - 0.4), 3);
    h.log.length = 0;
    steps(h, day, 1);
    expect(h.log).toContain('ring deadline');
  });

  /** A live run whose first load is done, with files that load only on flush(). */
  async function liveWithLateFiles(): Promise<{ h: Harness; day: DayRun }> {
    const h = harness({ now: '2026-07-06T15:00:00Z', late: true });
    const day = run(h);
    h.setLive(FIXTURE.live);
    for (let i = 0; i < 3; i++) {
      h.flush();
      await settle();
    }
    steps(h, day, 0.3);
    expect(day.scene?.session.session).toBe(S3);
    return { h, day };
  }

  it('a second pick before the first loads wins, and the first does not fall back to live', async () => {
    const { h, day } = await liveWithLateFiles();
    h.ctl().pick(S1);
    h.ctl().pick(S2);
    for (let i = 0; i < 3; i++) {
      h.flush();
      await settle();
    }
    steps(h, day, 0.3);
    expect(day.clock.live).toBe(false);
    expect(day.clock.session).toBe(S2);
    expect(day.scene?.session.session).toBe(S2);
  });

  it('"Live" before a pick loads cancels the pick', async () => {
    const { h, day } = await liveWithLateFiles();
    h.ctl().pick(S1);
    h.ctl().live();
    for (let i = 0; i < 3; i++) {
      h.flush();
      await settle();
    }
    steps(h, day, 0.3);
    expect(day.clock.live).toBe(true);
    expect(day.scene?.session.session).toBe(S3);
  });
});

describe('the chip of a slot on a phone', () => {
  it('keeps the count in its short text', () => {
    const p = prepare({ live: FIXTURE.live, arms: FIXTURE.arms, session: S3, days: [DAY3] });
    const at = etAt(S3, '10:30');
    const a = p.sceneAt(at - 1, 0);
    const b = p.sceneAt(at, 0);
    const slot = {
      kind: 'slot' as const,
      at,
      slot: '10:30',
      arms: [{ arm: 'R', fills: [], misses: [], planned: [{ symbol: 'X', side: 'buy' as const }] }],
    };
    const calls = plan(a, b, [slot], { jumped: false, ease: 0, live: true, speed: 1, day: null });
    expect(calls).toContainEqual(
      expect.objectContaining({ op: 'chip', who: 'arm:R', short: 'Planned: 1 order' }),
    );
  });
});

void S1;
