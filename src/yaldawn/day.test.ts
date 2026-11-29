import { describe, expect, it } from 'vitest';
import type { DayFile, Fill, LiveFile, Read } from './data/contract';
import { prepare, type ArmState, type Scene } from './data/model';
import { etAt, type Moment, type SlotMoment } from './data/story';
import { FIXTURE, S2 } from './data/test-fixture';
import {
  captionOf,
  createDirector,
  liveSession,
  pendingRead,
  plan,
  readBanner,
  slotChip,
  sessionWord,
  type DayCall,
  type DayTarget,
  type PlanOptions,
} from './day';
import type { Figure } from './scene/cast';

const SESSION = '2026-07-02';
const DEADLINE = etAt(SESSION, '09:00');
const OPEN = etAt(SESSION, '09:30');
const CLOSE = etAt(SESSION, '16:00');

const armState = (arm: string, over: Partial<ArmState> = {}): ArmState => ({
  arm,
  built_by: 'research',
  sealed: false,
  late: false,
  as_of: null,
  scored_days: 5,
  mean_bp: 1,
  t: 0.5,
  c_rand_p: 0.4,
  nav: 1000,
  total_hedged: 0.001,
  glow: true,
  ...over,
});

const read = (over: Partial<Read> = {}): Read => ({
  day: 20,
  date: '2026-07-30',
  threshold: 2.54,
  r_t: null,
  r20_net: null,
  passed: null,
  ...over,
});

function scene(over: Partial<Scene> = {}, arms = [armState('R'), armState('R20')]): Scene {
  return {
    t: OPEN + 3600e3,
    phase: 'day',
    day_session: SESSION,
    session: {
      session: SESSION,
      source: 'day',
      deadline: DEADLINE,
      open_at: OPEN,
      close_at: CLOSE,
      half_day: false,
      settled: false,
      settled_at: null,
      settle_at: Infinity,
    },
    settled: false,
    arms,
    read: {
      arm: 'R',
      scored_days: 5,
      t: 0.5,
      next: read(),
      cash_check_arm: 'R20',
      cash_check_nav: 1000,
      cash_check_net_usd: 0,
      done: [],
    },
    stale: false,
    ...over,
  };
}

const OPTS: PlanOptions = { jumped: false, ease: 0, live: false, speed: 1, day: null };
const ops = (calls: readonly DayCall[]): string[] =>
  calls.map((c) => (c.op === 'play' ? `play ${c.who} ${c.act}` : c.op));
const fill = (side: string, symbol: string): Fill => ({
  slot_et: '10:30',
  intent_slot_et: '10:30',
  at: null,
  side,
  symbol,
  price: 1,
  qty: 1,
  usd: 1,
});

describe('plan: a jump', () => {
  it('sets the whole state with no acts and no chips', () => {
    const next = scene({}, [armState('R', { sealed: true, late: true }), armState('R20')]);
    const calls = plan(null, next, [], OPTS);
    expect(calls.some((c) => c.op === 'chip' || c.op === 'ring' || c.op === 'banner')).toBe(false);
    const plays = calls.filter((c) => c.op === 'play');
    expect(plays.length).toBeGreaterThan(0);
    for (const p of plays) expect(p.op === 'play' && p.opts?.instant).toBe(true);
    expect(calls).toContainEqual({ op: 'phase', phase: 'day', seconds: 0 });
    expect(calls).toContainEqual({
      op: 'play',
      who: 'arm:R',
      act: 'seal',
      opts: { late: true, instant: true },
    });
    expect(calls).toContainEqual({ op: 'roster', arms: ['R', 'R20'] });
  });

  it('ignores the moments of a seek', () => {
    const m: Moment = { kind: 'deadline', at: DEADLINE };
    const calls = plan(scene(), scene(), [m], { ...OPTS, jumped: true });
    expect(calls.some((c) => c.op === 'ring' || c.op === 'chip')).toBe(false);
  });
});

describe('plan: no change', () => {
  it('gives no calls and the same empty list', () => {
    const a = scene();
    expect(plan(a, scene(), [], OPTS)).toEqual([]);
    expect(plan(a, scene(), [], OPTS)).toBe(plan(a, scene(), [], OPTS));
  });
});

describe('plan: the moments', () => {
  it('push: the Pythia speaks, her scroll lands after, and a chip says the time', () => {
    const prev = scene();
    const next = scene({}, [armState('R', { sealed: true }), armState('R20')]);
    const push: Moment = {
      kind: 'push',
      at: Date.parse('2026-07-01T21:08:00Z'),
      arm: 'R',
      decision_arm: 'R',
      on_time: true,
      late: false,
    };
    const calls = plan(prev, next, [push], OPTS);
    expect(ops(calls)).toEqual(['play arm:R seal', 'play arm:R speak', 'chip']);
    const seal = calls[0];
    expect(seal?.op === 'play' && seal.delay).toBeGreaterThan(0);
    expect(calls[2]).toMatchObject({ who: 'arm:R', text: 'Sealed 17:08 ET' });
  });

  it('push: a late one has a broken seal and the chip says Late', () => {
    const next = scene({}, [armState('R'), armState('R20', { sealed: true, late: true })]);
    const push: Moment = {
      kind: 'push',
      at: DEADLINE + 60e3,
      arm: 'R20',
      decision_arm: 'R',
      on_time: false,
      late: true,
    };
    const calls = plan(scene(), next, [push], OPTS);
    expect(calls).toContainEqual({
      op: 'play',
      who: 'arm:R20',
      act: 'seal',
      opts: { late: true },
    });
    expect(calls).toContainEqual(expect.objectContaining({ op: 'chip', text: 'Late' }));
  });

  it('deadline: a ring and a chip at the temple; the sun rises over the gable', () => {
    const prev = scene({ phase: 'dawn', t: DEADLINE - 1 });
    const next = scene({ phase: 'dawn', t: DEADLINE });
    const calls = plan(prev, next, [{ kind: 'deadline', at: DEADLINE }], OPTS);
    expect(calls).toContainEqual({ op: 'ring', kind: 'deadline' });
    expect(calls).toContainEqual(expect.objectContaining({ op: 'rise', on: true }));
    expect(calls).toContainEqual(
      expect.objectContaining({ who: 'temple', text: '09:00 ET. The books are closed.' }),
    );
  });

  it('open: the phase turns to day', () => {
    const prev = scene({ phase: 'dawn', t: OPEN - 1 });
    const next = scene({ phase: 'day', t: OPEN });
    const calls = plan(prev, next, [{ kind: 'open', at: OPEN, half_day: false }], OPTS);
    expect(calls).toContainEqual(expect.objectContaining({ op: 'phase', phase: 'day' }));
    expect(calls).toContainEqual(expect.objectContaining({ op: 'rise', on: false }));
  });

  it('slot: a gong, the slot label, an order act, and a chip with counts and symbols', () => {
    const slot: SlotMoment = {
      kind: 'slot',
      at: etAt(SESSION, '10:30'),
      slot: '10:30',
      arms: [
        {
          arm: 'R',
          fills: [fill('buy', 'AAA'), fill('buy', 'BBB'), fill('buy', 'CCC'), fill('sell', 'DDD')],
          misses: [],
          planned: [],
        },
      ],
    };
    const calls = plan(scene(), scene(), [slot], OPTS);
    expect(ops(calls)).toEqual(['ring', 'chip', 'play arm:R order', 'chip']);
    expect(calls[1]).toMatchObject({ who: 'temple', text: '10:30 ET' });
    expect(calls[3]).toMatchObject({ who: 'arm:R', text: '3 buys, 1 sell: AAA, BBB, CCC' });
  });

  it('slot: planned orders and misses have their own words', () => {
    const planned = {
      arm: 'R',
      fills: [],
      misses: [],
      planned: [] as SlotMoment['arms'][0]['planned'],
    };
    for (let i = 0; i < 8; i++) planned.planned.push({ symbol: `S${i}`, side: 'buy' });
    expect(slotChip(planned)).toEqual({ full: 'Planned: 8 orders', short: 'Planned: 8 orders' });
    const miss = {
      arm: 'R',
      fills: [fill('buy', 'AAA')],
      misses: [
        { slot_et: '10:30', intent_slot_et: '10:30', side: 'buy', symbol: 'X', reason: null },
      ],
      planned: [],
    };
    expect(slotChip(miss)).toEqual({ full: '1 buy, 1 miss: AAA', short: '1 buy, 1 miss' });
  });

  it('slot 15:58: Hesperus lights his lamp', () => {
    const arms = [armState('R'), armState('R-late')];
    const slot: SlotMoment = { kind: 'slot', at: etAt(SESSION, '15:58'), slot: '15:58', arms: [] };
    const calls = plan(scene({}, arms), scene({}, arms), [slot], OPTS);
    expect(ops(calls)).toContain('play arm:R-late light');
  });

  it('close: the light turns to dusk and the scrolls go', () => {
    const prev = scene({ t: CLOSE - 1 }, [armState('R', { sealed: true }), armState('R20')]);
    const next = scene({ t: CLOSE, phase: 'dusk' }, [
      armState('R', { sealed: true }),
      armState('R20'),
    ]);
    const calls = plan(prev, next, [{ kind: 'close', at: CLOSE, half_day: false }], OPTS);
    expect(calls).toContainEqual(expect.objectContaining({ op: 'phase', phase: 'dusk' }));
    expect(ops(calls)).toContain('play arm:R unseal');
  });

  it('settle: the eagle loops, Themis weighs, Tyche spins, and each arm shows both numbers', () => {
    const day = {
      results: [{ arm: 'R', net_return: 0.0067, hedged_return: -0.00123 }],
    } as unknown as DayFile;
    const calls = plan(
      scene({ phase: 'dusk' }),
      scene({ phase: 'dusk' }),
      [{ kind: 'settle', at: CLOSE + 3600e3 }],
      {
        ...OPTS,
        day,
      },
    );
    expect(ops(calls)).toEqual(['play eagle loop', 'play themis weigh', 'play tyche spin', 'chip']);
    expect(calls[3]).toMatchObject({ who: 'arm:R', text: 'hedged \u221212.3 bp, net +67.0 bp' });
  });

  it('settle: a new total turns the glow and moves the scales only once', () => {
    const prev = scene({}, [armState('R', { glow: true, t: 0.5 }), armState('R20')]);
    const next = scene({}, [
      armState('R', { glow: false, t: -0.4, c_rand_p: 0.7 }),
      armState('R20'),
    ]);
    next.read.t = -0.4;
    const calls = plan(prev, next, [{ kind: 'settle', at: CLOSE + 3600e3 }], OPTS);
    expect(calls).toContainEqual({ op: 'glow', arm: 'R', on: false });
    expect(ops(calls).filter((x) => x === 'play themis weigh')).toHaveLength(1);
    expect(ops(calls).filter((x) => x === 'play tyche spin')).toHaveLength(1);
    expect(calls).toContainEqual({
      op: 'play',
      who: 'themis',
      act: 'weigh',
      opts: { t: -0.4, threshold: 2.54 },
    });
  });

  it('drops the speak and the push chips at 4 times speed', () => {
    const next = scene({}, [armState('R', { sealed: true }), armState('R20')]);
    const push: Moment = {
      kind: 'push',
      at: 0,
      arm: 'R',
      decision_arm: 'R',
      on_time: true,
      late: false,
    };
    expect(ops(plan(scene(), next, [push], { ...OPTS, speed: 4 }))).toEqual(['play arm:R seal']);
  });
});

describe('plan: the roster, the night, and the stale feed', () => {
  it('a new arm comes through the roster and gets its state', () => {
    const next = scene({}, [armState('R'), armState('R20'), armState('A-new', { glow: false })]);
    const calls = plan(scene(), next, [], OPTS);
    expect(calls[0]).toEqual({ op: 'roster', arms: ['R', 'R20', 'A-new'] });
    expect(calls).toContainEqual({ op: 'glow', arm: 'A-new', on: false });
    expect(calls).toContainEqual({ op: 'rest', arm: 'A-new', on: false });
  });

  it('night puts each arm at rest', () => {
    const calls = plan(scene({ phase: 'dusk' }), scene({ phase: 'night' }), [], OPTS);
    expect(calls).toContainEqual({ op: 'rest', arm: 'R', on: true });
    expect(calls).toContainEqual({ op: 'rest', arm: 'R20', on: true });
  });

  it('a stale feed puts the flame out, and a fresh one lights it', () => {
    expect(plan(scene(), scene({ stale: true }), [], OPTS)).toContainEqual({
      op: 'flame',
      on: false,
    });
    expect(plan(scene({ stale: true }), scene(), [], OPTS)).toContainEqual({
      op: 'flame',
      on: true,
    });
  });
});

describe('plan: a read', () => {
  const withDone = (r: Read): Scene => {
    const s = scene();
    s.read.done = [r];
    return s;
  };

  it('a passed read in live mode: the full light, a banner, and the quiet sun after', () => {
    const r = read({ r_t: 2.7, passed: true });
    const calls = plan(scene(), withDone(r), [], { ...OPTS, live: true });
    expect(ops(calls)).toEqual([
      'glory',
      'banner',
      'flare',
      'play eagle look',
      'play themis weigh',
    ]);
    expect(calls).toContainEqual({ op: 'glory', on: true });
    expect(calls).toContainEqual({ op: 'banner', text: 'The read of day 20: passed.' });
  });

  it('a passed read in a replay keeps the quiet sun and has no flare', () => {
    const r = read({ r_t: 2.7, passed: true });
    const calls = plan(scene(), withDone(r), [], OPTS);
    expect(ops(calls)).not.toContain('flare');
    expect(calls).toContainEqual({ op: 'glory', on: true });
  });

  it('a read that does not pass: Themis weighs and the banner says no arm stops', () => {
    const r = read({ r_t: 1.2, passed: false });
    const calls = plan(scene(), withDone(r), [], { ...OPTS, live: true });
    expect(ops(calls)).toEqual(['banner', 'play themis weigh']);
    expect(calls[0]).toEqual({
      op: 'banner',
      text: 'The read of day 20: not proved yet. No arm stops.',
    });
  });

  it('a read with no word yet, after its date', () => {
    expect(readBanner(read({ r_t: 2.7, passed: null }))).toBe(
      'The read of day 20 is not in the record yet.',
    );
    expect(pendingRead([read()], '2026-07-31')?.day).toBe(20);
    expect(pendingRead([read()], '2026-07-30')).toBeNull();
    expect(pendingRead([read({ passed: false, r_t: 1 })], '2026-08-01')).toBeNull();
  });

  it('the fixture: a passed read that the feed brings plays the full light once', () => {
    const r20 = FIXTURE.arms['R'];
    if (!r20) throw new Error('no R');
    const input = { live: FIXTURE.live, arms: FIXTURE.arms, session: S2, days: [] };
    const before = prepare(input).sceneAt(Date.parse('2026-07-03T12:00:00Z'), 0);
    const done = {
      ...before,
      read: { ...before.read, done: FIXTURE.liveReadDone.reads.filter((x) => x.passed !== null) },
    };
    const calls = plan(before, done, [], { ...OPTS, live: true });
    expect(ops(calls).filter((x) => x === 'flare')).toHaveLength(1);
    expect(plan(done, done, [], { ...OPTS, live: true })).toEqual([]);
  });
});

describe('liveSession', () => {
  const live = {
    ...FIXTURE.live,
    next_session: '2026-11-30',
    sessions: [
      { session: '2026-11-27', decided: true, settled: true, day_file: true },
      { session: '2026-11-30', decided: true, settled: false, day_file: true },
    ],
    calendar: [
      {
        session: '2026-11-30',
        open_at: '2026-11-30T14:30:00Z',
        close_at: '2026-11-30T21:00:00Z',
        half_day: false,
      },
      {
        session: '2026-12-01',
        open_at: '2026-12-01T14:30:00Z',
        close_at: '2026-12-01T21:00:00Z',
        half_day: false,
      },
    ],
  } as LiveFile;

  it('on a weekend: the next session of the calendar', () => {
    expect(liveSession(live, Date.parse('2026-11-28T18:00:00Z'))).toBe('2026-11-30');
  });
  it('during a session: that session', () => {
    expect(liveSession(live, Date.parse('2026-11-30T16:00:00Z'))).toBe('2026-11-30');
  });
  it('days after a session that never settled: that session, so the feed shows stale', () => {
    expect(liveSession(live, Date.parse('2026-12-02T12:00:00Z'))).toBe('2026-11-30');
  });
  it('after the settle: the next session once it has a day file (its evening pushes)', () => {
    const at = Date.parse('2026-11-27T22:00:00Z');
    const next = {
      ...live,
      sessions: [{ ...live.sessions[0]! }, { ...live.sessions[1]!, decided: true }],
    };
    expect(liveSession(next, at)).toBe('2026-11-30');
  });
  it('after the settle with no next day file: today until its night, then the calendar', () => {
    const settled = { ...live, sessions: [{ ...live.sessions[0]! }] };
    expect(liveSession(settled, Date.parse('2026-11-27T22:00:00Z'))).toBe('2026-11-27');
    expect(liveSession(settled, Date.parse('2026-11-27T23:31:00Z'))).toBe('2026-11-30');
  });
});

describe('captionOf and sessionWord', () => {
  const info = scene().session;
  it('names the part of the story', () => {
    expect(captionOf(DEADLINE - 1, info)).toBe('The evening before: the arms seal their decisions');
    expect(captionOf(DEADLINE, info)).toBe('09:00 ET: the deadline. The books are closed');
    expect(captionOf(OPEN, info)).toBe('The session: fills at the fixed times');
    expect(captionOf(CLOSE, info)).toBe('After the close: the settle comes later');
    expect(captionOf(CLOSE, { ...info, settle_at: CLOSE })).toBe('After the close: the settle');
  });
  it('says next, open, or closed for a session that is not settled', () => {
    expect(sessionWord(info, OPEN - 1)).toBe('next');
    expect(sessionWord(info, OPEN)).toBe('open');
    expect(sessionWord(info, CLOSE)).toBe('closed, not settled');
    expect(sessionWord({ ...info, settled: true }, CLOSE)).toBe('');
  });
});

describe('createDirector', () => {
  function fake(): { target: DayTarget; log: string[] } {
    const log: string[] = [];
    const fig = (name: string): Figure =>
      ({
        setGlow: (on: boolean) => log.push(`${name} glow ${on}`),
        setRest: (on: boolean) => log.push(`${name} rest ${on}`),
        play: (act: string) => log.push(`${name} ${act}`),
      }) as unknown as Figure;
    const target: DayTarget = {
      setRoster: (arms) => log.push(`roster ${arms.join(',')}`),
      setPhase: (p) => log.push(`phase ${p}`),
      setRise: (on) => log.push(`rise ${on}`),
      setFlame: (on) => log.push(`flame ${on}`),
      setGlory: (on) => log.push(`glory ${on}`),
      flare: () => log.push('flare'),
      figure: (arm) => fig(arm),
      themis: () => fig('themis'),
      tyche: () => fig('tyche'),
      eagle: () => fig('eagle'),
      ring: (k) => log.push(`ring ${k}`),
      chip: (who, text) => log.push(`chip ${who} ${text}`),
      banner: (text) => log.push(`banner ${text}`),
    };
    return { target, log };
  }

  it('applies the calls, and a delayed act waits for its time', () => {
    const { target, log } = fake();
    const d = createDirector(target);
    d.run([
      { op: 'play', who: 'arm:R', act: 'seal', delay: 0.5 },
      { op: 'play', who: 'arm:R', act: 'speak' },
      { op: 'ring', kind: 'gong' },
    ]);
    expect(log).toEqual(['R speak', 'ring gong']);
    d.step(0.3);
    expect(log).toHaveLength(2);
    d.step(0.3);
    expect(log).toEqual(['R speak', 'ring gong', 'R seal']);
  });

  it('drops the waiting acts after a jump', () => {
    const { target, log } = fake();
    const d = createDirector(target);
    d.run([{ op: 'play', who: 'eagle', act: 'loop', delay: 0.2 }]);
    d.clear();
    d.step(1);
    expect(log).toEqual([]);
  });
});

describe('plan: a read that a later build fills', () => {
  it('plays when its word changes from none to passed', () => {
    const a = scene();
    a.read.done = [read({ r_t: 2.7, passed: null })];
    const b = scene();
    b.read.done = [read({ r_t: 2.7, passed: true })];
    const calls = plan(a, b, [], { ...OPTS, live: true });
    expect(calls).toContainEqual({ op: 'banner', text: 'The read of day 20: passed.' });
    expect(calls).toContainEqual({ op: 'flare' });
  });
});
