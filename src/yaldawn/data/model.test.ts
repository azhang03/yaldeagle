import { describe, expect, it } from 'vitest';
import type { ArmFile, DayFile, LiveFile } from './contract';
import {
  DAWN_FROM_ET,
  DUSK_FROM_ET,
  momentsBetween,
  prepare,
  STALE_AFTER_MS,
  type ArmState,
  type SceneInput,
} from './model';
import { etAt, momentsOf, storyOf } from './story';
import { FIXTURE, S1, S2, S3 } from './test-fixture';

const ms = (iso: string): number => Date.parse(iso);
const DAY1 = FIXTURE.days[S1] as DayFile;
const DAY2 = FIXTURE.days[S2] as DayFile;
const DAY3 = FIXTURE.days[S3] as DayFile;
const R = FIXTURE.arms['R'] as ArmFile;

/** Far from any stale time. */
const NOW = ms('2026-07-03T12:00:00Z');

const input = (over: Partial<SceneInput> = {}): SceneInput => ({
  live: FIXTURE.live,
  arms: FIXTURE.arms,
  session: S2,
  days: [DAY1, DAY2, DAY3],
  ...over,
});

const arm = (arms: ArmState[], name: string): ArmState => {
  const a = arms.find((x) => x.arm === name);
  if (!a) throw new Error(`no arm ${name}`);
  return a;
};

describe('sceneAt: the phase', () => {
  const scene = prepare(input());
  const phase = (iso: string): string => scene.sceneAt(ms(iso), NOW).phase;

  it('follows a half day by the New York clock, not by the close or the settle (ET is UTC-4)', () => {
    expect(phase('2026-07-02T06:00:00Z')).toBe('night'); // 02:00 ET
    expect(phase('2026-07-02T12:30:00Z')).toBe('dawn'); // 08:30 ET
    expect(phase('2026-07-02T15:00:00Z')).toBe('day'); // 11:00 ET
    expect(phase('2026-07-02T17:30:00Z')).toBe('day'); // 13:30 ET, after the half day's close
    expect(phase('2026-07-02T19:30:00Z')).toBe('day'); // 15:30 ET, at the settle
    expect(phase('2026-07-02T21:00:00Z')).toBe('dusk'); // 17:00 ET
    expect(phase('2026-07-02T23:00:00Z')).toBe('night'); // 19:00 ET
  });

  it('is night on a Saturday afternoon', () => {
    const s = scene.sceneAt(ms('2026-07-04T18:00:00Z'), NOW); // 14:00 ET
    expect([s.phase, s.day_session]).toEqual(['night', null]);
  });

  it('is night on the evening before a session, also when the day before has none', () => {
    expect(phase('2026-07-02T03:00:00Z')).toBe('night'); // Wed 23:00 ET, before the half day
    expect(phase('2026-07-06T01:00:00Z')).toBe('night'); // Sun 21:00 ET, before Monday
  });

  it('gives dusk at 18:00 ET whether the session is settled or not', () => {
    expect(phase('2026-07-06T22:00:00Z')).toBe('dusk');
    expect(phase('2026-07-01T22:00:00Z')).toBe('dusk');
  });

  it('uses the calendar for a session with no day file', () => {
    const noFile = prepare(input({ session: S3, days: [] }));
    expect(noFile.session.source).toBe('calendar');
    expect(noFile.session.deadline).toBe(ms('2026-07-06T13:00:00Z'));
    expect(noFile.sceneAt(ms('2026-07-06T15:00:00Z'), NOW).phase).toBe('day');
    expect(noFile.sceneAt(ms('2026-07-06T20:30:00Z'), NOW).phase).toBe('dusk');
  });

  it('uses Intl for a winter session with only a calendar row (ET is UTC-5)', () => {
    const live: LiveFile = {
      ...FIXTURE.live,
      calendar: [
        {
          session: '2026-12-01',
          open_at: '2026-12-01T14:30:00Z',
          close_at: '2026-12-01T21:00:00Z',
          half_day: false,
        },
      ],
    };
    const winter = prepare(input({ live, session: '2026-12-01', days: [] }));
    expect(winter.session.deadline).toBe(ms('2026-12-01T14:00:00Z'));
    expect(winter.sceneAt(ms('2026-12-01T12:50:00Z'), NOW).phase).toBe('night'); // 07:50 ET
    expect(winter.sceneAt(ms('2026-12-01T13:10:00Z'), NOW).phase).toBe('dawn'); // 08:10 ET
  });

  it('counts a settled session with no day file as settled at the end of its New York day', () => {
    const scene2 = prepare(input({ days: [DAY2] }));
    const s1 = scene2.sessionOf(S1);
    expect(s1?.source).toBe('list');
    expect(s1?.settle_at).toBe(ms('2026-07-02T04:00:00Z'));
    expect(scene2.sessionOf('2026-07-04')).toBeNull();
  });
});

describe('sceneAt: the edges of the phase', () => {
  const scene = prepare(input());
  const phase = (t: number): string => scene.sceneAt(t, NOW).phase;

  it('changes the phase at each exact edge of a full day', () => {
    const dawn = etAt(S1, DAWN_FROM_ET);
    const open = ms('2026-07-01T13:30:00Z');
    const dusk = etAt(S1, DUSK_FROM_ET);
    const night = etAt(S1, '18:30');
    expect(dawn).toBe(ms('2026-07-01T12:00:00Z'));
    expect(night).toBe(ms('2026-07-01T22:30:00Z'));
    expect([phase(dawn - 1), phase(dawn)]).toEqual(['night', 'dawn']);
    expect([phase(open - 1), phase(open)]).toEqual(['dawn', 'day']);
    expect([phase(dusk - 1), phase(dusk)]).toEqual(['day', 'dusk']);
    expect([phase(night - 1), phase(night)]).toEqual(['dusk', 'night']);
  });

  it('changes the phase at the same clock times on a half day', () => {
    const close = ms('2026-07-02T17:00:00Z');
    const dusk = ms('2026-07-02T20:00:00Z'); // 16:00 ET
    const night = ms('2026-07-02T22:30:00Z'); // 18:30 ET
    expect([phase(ms('2026-07-02T12:00:00Z') - 1), phase(ms('2026-07-02T12:00:00Z'))]).toEqual([
      'night',
      'dawn',
    ]);
    expect([phase(ms('2026-07-02T13:30:00Z') - 1), phase(ms('2026-07-02T13:30:00Z'))]).toEqual([
      'dawn',
      'day',
    ]);
    expect([phase(close - 1), phase(close)]).toEqual(['day', 'day']);
    expect([phase(dusk - 1), phase(dusk)]).toEqual(['day', 'dusk']);
    expect([phase(night - 1), phase(night)]).toEqual(['dusk', 'night']);
  });

  it('uses the winter offset for the light times (ET is UTC-5)', () => {
    expect(etAt('2026-11-27', DUSK_FROM_ET)).toBe(ms('2026-11-27T21:00:00Z'));
  });

  it('uses the Intl times when a feed time does not parse, and never throws', () => {
    const bad: DayFile = { ...DAY2, deadline: 'soon', open_at: '', close_at: 'later' };
    const s = prepare(input({ days: [DAY1, bad, DAY3] }));
    expect(s.session).toMatchObject({
      deadline: ms('2026-07-02T13:00:00Z'),
      open_at: ms('2026-07-02T13:30:00Z'),
      close_at: ms('2026-07-02T20:00:00Z'),
    });
    expect(s.sceneAt(ms('2026-07-02T15:00:00Z'), NOW).phase).toBe('day');
    expect(s.sceneAt(NaN, NOW)).toMatchObject({ phase: 'night', day_session: null });
    const noSettle = prepare(input({ days: [{ ...DAY2, settled_at: 'x' }] }));
    expect(noSettle.session).toMatchObject({ settled: false, settled_at: null });
  });
});

describe('sceneAt: the session and the arms', () => {
  const scene = prepare(input());

  it('says whether the session in view is settled at t', () => {
    expect(scene.sceneAt(ms('2026-07-02T19:29:00Z'), NOW).settled).toBe(false);
    expect(scene.sceneAt(ms('2026-07-02T19:30:00Z'), NOW).settled).toBe(true);
  });

  it('adds an arm to the roster at its first decision or its first scored day', () => {
    const names = (iso: string): string[] => scene.sceneAt(ms(iso), NOW).arms.map((a) => a.arm);
    expect(names('2026-07-01T12:00:00Z')).toEqual(['R', 'R20']);
    // 00:00 ET of A-owl's first scored day.
    expect(names('2026-07-02T04:00:00Z')).toEqual(['R', 'R20', 'A-owl']);
  });

  it('seals a decision at its push and marks a late one', () => {
    const before = scene.sceneAt(ms('2026-07-01T22:00:00Z'), NOW).arms;
    expect(arm(before, 'R').sealed).toBe(false);
    const night = scene.sceneAt(ms('2026-07-01T22:05:00Z'), NOW).arms;
    expect([arm(night, 'R').sealed, arm(night, 'R20').sealed]).toEqual([true, true]);
    const owl = (iso: string): ArmState => arm(scene.sceneAt(ms(iso), NOW).arms, 'A-owl');
    expect([owl('2026-07-02T13:10:00Z').sealed, owl('2026-07-02T13:10:00Z').late]).toEqual([
      false,
      false,
    ]);
    expect([owl('2026-07-02T13:20:00Z').sealed, owl('2026-07-02T13:20:00Z').late]).toEqual([
      true,
      true,
    ]);
  });

  it('gives the numbers as of the newest settled session and the running hedged total', () => {
    const morning = scene.sceneAt(ms('2026-07-02T14:00:00Z'), NOW).arms;
    expect(arm(morning, 'R')).toMatchObject({
      as_of: S1,
      scored_days: 1,
      mean_bp: 20,
      t: null,
      c_rand_p: 0.3,
      nav: 1003,
      glow: true,
    });
    expect(arm(morning, 'R').total_hedged).toBeCloseTo(0.002);
    expect(arm(morning, 'A-owl')).toMatchObject({
      as_of: null,
      scored_days: null,
      total_hedged: null,
      glow: false,
    });

    const evening = scene.sceneAt(ms('2026-07-02T19:30:00Z'), NOW).arms;
    expect(arm(evening, 'R')).toMatchObject({ as_of: S2, scored_days: 2, t: 0.6, glow: true });
    expect(arm(evening, 'R').total_hedged).toBeCloseTo(0.0015);
    expect(arm(evening, 'R20').total_hedged).toBeCloseTo(-0.0014);
    expect(arm(evening, 'R20').glow).toBe(false);
    expect(arm(evening, 'A-owl')).toMatchObject({ as_of: S2, glow: true });
  });

  it('rounds the running total, so a zero total gives no glow', () => {
    const rows = [
      { session: '2026-06-30', ret: -0.3 },
      { session: S1, ret: 0.1 },
      { session: S2, ret: 0.2 },
    ];
    const first = R.days[0] as ArmFile['days'][number];
    const zero: ArmFile = {
      ...R,
      days: rows.map(({ session, ret }) => ({ ...first, session, hedged_return: ret })),
    };
    const s = prepare(input({ arms: { ...FIXTURE.arms, R: zero } }));
    const r = arm(s.sceneAt(ms('2026-07-02T20:00:00Z'), NOW).arms, 'R');
    expect([r.total_hedged, r.glow]).toEqual([0, false]);
  });

  it('passes null statistics through', () => {
    const nulls: ArmFile = {
      ...R,
      days: R.days.map((d) => ({ ...d, mean_bp: null, t: null, c_rand_p: null, nav: null })),
    };
    const s = prepare(input({ arms: { ...FIXTURE.arms, R: nulls } }));
    const r = arm(s.sceneAt(ms('2026-07-02T20:00:00Z'), NOW).arms, 'R');
    expect([r.scored_days, r.mean_bp, r.t, r.c_rand_p, r.nav]).toEqual([2, null, null, null, null]);
  });

  it('shows a new arm with no days and no arm file from its first push', () => {
    const day: DayFile = {
      ...DAY3,
      decisions: [
        ...DAY3.decisions,
        { ...(DAY3.decisions[0] as DayFile['decisions'][number]), arm: 'A-new', built_by: null },
      ],
    };
    const s = prepare(input({ session: S3, days: [DAY2, day] }));
    const names = (iso: string): string[] => s.sceneAt(ms(iso), NOW).arms.map((a) => a.arm);
    expect(names('2026-07-02T21:00:00Z')).not.toContain('A-new');
    const later = s.sceneAt(ms('2026-07-06T12:00:00Z'), NOW).arms;
    expect(arm(later, 'A-new')).toMatchObject({
      sealed: true,
      built_by: null,
      as_of: null,
      total_hedged: null,
      glow: false,
    });
  });

  it('seals from live.json when the day file of the session is not loaded', () => {
    const s = prepare(input({ session: S3, days: [] }));
    const r = (iso: string): boolean => arm(s.sceneAt(ms(iso), NOW).arms, 'R').sealed;
    expect([r('2026-07-02T21:00:00Z'), r('2026-07-02T21:30:00Z')]).toEqual([false, true]);
  });
});

describe('sceneAt: the read and stale', () => {
  it('gives R, the next read, and the book value change of R20 as of t', () => {
    const read = (iso: string) => prepare(input()).sceneAt(ms(iso), NOW).read;
    const morning = read('2026-07-02T14:00:00Z');
    expect(morning).toMatchObject({
      arm: 'R',
      scored_days: 1,
      t: null,
      done: [],
      cash_check_nav: 998,
      cash_check_net_usd: -2,
    });
    const evening = read('2026-07-02T20:00:00Z');
    expect(evening).toMatchObject({ scored_days: 2, t: 0.6, cash_check_arm: 'R20' });
    expect(evening.next).toMatchObject({ day: 20, date: '2026-07-29', threshold: 1.5 });
    expect(read('2026-07-01T12:00:00Z')).toMatchObject({
      cash_check_nav: null,
      cash_check_net_usd: null,
    });
  });

  it('gives the feed own condition 2 numbers for the newest settled session', () => {
    const { read } = FIXTURE.live;
    expect(read.cash_check_session).toBe(S2);
    const evening = prepare(input()).sceneAt(ms('2026-07-02T20:00:00Z'), NOW).read;
    expect([evening.cash_check_nav, evening.cash_check_net_usd]).toEqual([
      read.cash_check_nav,
      read.cash_check_net_usd,
    ]);
  });

  it('takes the cash check arm from live.json and keeps the last nav over a null one', () => {
    const live: LiveFile = {
      ...FIXTURE.live,
      read: { ...FIXTURE.live.read, cash_check_arm: 'R', cash_check_session: null },
    };
    const nullNav: ArmFile = {
      ...R,
      days: R.days.map((d) => (d.session === S2 ? { ...d, nav: null } : d)),
    };
    const s = prepare(input({ live, arms: { ...FIXTURE.arms, R: nullNav } }));
    const evening = s.sceneAt(ms('2026-07-02T20:00:00Z'), NOW).read;
    expect(evening).toMatchObject({
      cash_check_arm: 'R',
      cash_check_nav: 1003,
      cash_check_net_usd: 3,
    });
  });

  it('gives a done read with the feed own passed word, only once R reaches its day', () => {
    const r20: ArmFile = {
      ...R,
      days: R.days.map((d) => (d.session === S2 ? { ...d, scored_days: 20, t: 1.8 } : d)),
    };
    const s = prepare(input({ live: FIXTURE.liveReadDone, arms: { ...FIXTURE.arms, R: r20 } }));
    const before = s.sceneAt(ms('2026-07-02T19:00:00Z'), NOW).read;
    expect(before.done).toEqual([]);
    expect(before.next?.day).toBe(20);
    const after = s.sceneAt(ms('2026-07-02T19:30:00Z'), NOW).read;
    expect(after.done.map((r) => [r.day, r.passed])).toEqual([[20, true]]);
    expect(after.next?.day).toBe(60);
  });

  it('is stale when a session closed long ago and is not settled, by the wall clock', () => {
    const s = prepare(input());
    const close = ms('2026-07-06T20:00:00Z');
    const t = ms('2026-07-01T12:00:00Z');
    expect(s.sceneAt(t, close + STALE_AFTER_MS - 60e3).stale).toBe(false);
    expect(s.sceneAt(t, close + STALE_AFTER_MS + 60e3).stale).toBe(true);
  });

  it('counts the stale time of a half day from 16:00 ET, not from the early close', () => {
    const live: LiveFile = {
      ...FIXTURE.live,
      last_settled_session: S1,
      calendar: [],
      sessions: FIXTURE.live.sessions
        .filter((x) => x.session !== S3)
        .map((x) => (x.session === S2 ? { ...x, settled: false } : x)),
    };
    const half: DayFile = { ...DAY2, complete: false, settled_at: null, results: [] };
    const s = prepare(input({ live, days: [DAY1, half] }));
    const t = ms('2026-07-01T12:00:00Z');
    // The half day closes at 13:00 ET (17:00Z). 16:00 ET is 20:00Z.
    const from = ms('2026-07-02T20:00:00Z');
    expect(s.sceneAt(t, ms('2026-07-02T17:00:00Z') + STALE_AFTER_MS + 60e3).stale).toBe(false);
    expect(s.sceneAt(t, from + STALE_AFTER_MS - 60e3).stale).toBe(false);
    expect(s.sceneAt(t, from + STALE_AFTER_MS + 60e3).stale).toBe(true);
  });

  it('is not stale when each session is settled', () => {
    const live: LiveFile = { ...FIXTURE.live, calendar: [] };
    const s = prepare(input({ live, days: [DAY1, DAY2] }));
    expect(s.sceneAt(NOW, ms('2027-01-01T00:00:00Z')).stale).toBe(false);
  });
});

describe('momentsBetween', () => {
  const story = storyOf(momentsOf(DAY2));

  it('gives the moments in (t0, t1]', () => {
    const between = momentsBetween(story, ms('2026-07-02T13:00:00Z'), ms('2026-07-02T13:30:00Z'));
    expect(between.map((m) => m.kind)).toEqual(['push', 'open']);
  });

  it('gives nothing for an empty or a backward span', () => {
    const t = ms('2026-07-02T13:30:00Z');
    expect(momentsBetween(story, t, t)).toEqual([]);
    expect(momentsBetween(story, t, t - 1)).toEqual([]);
  });

  it('gives the settle in the hour after it', () => {
    const settle = ms('2026-07-02T19:30:00Z');
    const kinds = momentsBetween(story, settle - 1, settle + 3600e3).map((m) => m.kind);
    expect(kinds).toEqual(['settle']);
  });
});
