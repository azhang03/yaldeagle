import { describe, expect, it } from 'vitest';
import type { DayFile, HealthFile } from './contract';
import {
  addDays,
  etAt,
  etDayOf,
  GAP_CEIL_S,
  GAP_FLOOR_S,
  LEAD_MS,
  LEAD_S,
  momentsOf,
  storyOf,
  PUSH_GAP_CEIL_S,
  PUSH_GAP_FLOOR_S,
  PUSH_TO_DEADLINE_CEIL_S,
  TAIL_MS,
  type Moment,
  type SlotMoment,
} from './story';
import { FIXTURE, S1, S2, S3 } from './test-fixture';

const ms = (iso: string): number => Date.parse(iso);
const DAY1 = FIXTURE.days[S1] as DayFile;
const DAY2 = FIXTURE.days[S2] as DayFile;
const DAY3 = FIXTURE.days[S3] as DayFile;

const slot = (moments: Moment[], label: string): SlotMoment => {
  const m = moments.find((x): x is SlotMoment => x.kind === 'slot' && x.slot === label);
  if (!m) throw new Error(`no slot ${label}`);
  return m;
};

describe('New York time', () => {
  it('finds 09:00 ET in winter and in summer', () => {
    expect(etAt('2026-01-15', '09:00')).toBe(ms('2026-01-15T14:00:00Z'));
    expect(etAt('2026-07-01', '09:00')).toBe(ms('2026-07-01T13:00:00Z'));
    expect(etAt('2026-07-01', '9:30')).toBe(ms('2026-07-01T13:30:00Z'));
  });

  it('finds the right offset on the days that summer time starts and ends', () => {
    expect(etAt('2026-03-08', '12:00')).toBe(ms('2026-03-08T16:00:00Z'));
    expect(etAt('2026-11-01', '12:00')).toBe(ms('2026-11-01T17:00:00Z'));
  });

  it('gives the New York date of a time', () => {
    expect(etDayOf(ms('2026-07-02T03:00:00Z'))).toBe('2026-07-01');
    expect(etDayOf(ms('2026-07-02T04:00:00Z'))).toBe('2026-07-02');
    expect(etDayOf(ms('2026-01-16T04:30:00Z'))).toBe('2026-01-15');
    expect(etDayOf(ms('2026-01-16T05:00:00Z'))).toBe('2026-01-16');
  });

  it('adds days across a month and a year', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
  });

  it('finds 09:30 ET on the Monday after each change of summer time', () => {
    expect(etAt('2026-03-09', '09:30')).toBe(ms('2026-03-09T13:30:00Z'));
    expect(etAt('2026-11-02', '09:30')).toBe(ms('2026-11-02T14:30:00Z'));
  });

  it('handles the repeated hour at the end of summer time', () => {
    // 01:30 ET comes twice on 2026-11-01: at 05:30Z (summer) and at 06:30Z (winter).
    expect(etAt('2026-11-01', '01:30')).toBe(ms('2026-11-01T05:30:00Z'));
    expect(etDayOf(ms('2026-11-01T05:30:00Z'))).toBe('2026-11-01');
    expect(etDayOf(ms('2026-11-01T06:30:00Z'))).toBe('2026-11-01');
    expect(etDayOf(ms('2026-11-02T04:59:59Z'))).toBe('2026-11-01');
    expect(etDayOf(ms('2026-11-02T05:00:00Z'))).toBe('2026-11-02');
  });

  it('gives an empty date for a time that is not finite', () => {
    expect(etDayOf(NaN)).toBe('');
  });

  it('gives NaN for bad text', () => {
    expect(etAt('2026-13-01', '09:00')).toBeNaN();
  });
});

describe('momentsOf', () => {
  it('lists a settled session in time order', () => {
    const moments = momentsOf(DAY1);
    expect(moments.map((m) => m.kind)).toEqual([
      'push',
      'push',
      'deadline',
      'open',
      'slot',
      'slot',
      'slot',
      'slot',
      'close',
      'settle',
    ]);
    expect(moments[0]).toMatchObject({ arm: 'R', at: ms('2026-06-30T22:10:00Z'), late: false });
    expect(moments[1]).toMatchObject({ arm: 'R20', decision_arm: 'R' });
    expect(moments.at(-1)?.at).toBe(ms('2026-07-01T22:00:00Z'));
  });

  it('puts the fills of a settled session at their slots, with no planned orders', () => {
    const moments = momentsOf(DAY1);
    const first = slot(moments, '10:30');
    expect(first.at).toBe(ms('2026-07-01T14:30:00Z'));
    expect(first.arms.map((a) => [a.arm, a.fills.map((f) => f.symbol), a.planned])).toEqual([
      ['R', ['BEAM'], []],
      ['R20', ['BEAM'], []],
    ]);
    expect(slot(moments, '14:00').arms).toEqual([]);
  });

  it('gives a half day its real slot times, the misses, and a late push after the deadline', () => {
    const moments = momentsOf(DAY2);
    expect(moments.filter((m) => m.kind === 'slot').map((m) => m.at)).toEqual([
      ms('2026-07-02T14:30:00Z'),
      ms('2026-07-02T16:50:00Z'),
      ms('2026-07-02T16:58:00Z'),
    ]);
    expect(moments.map((m) => (m.kind === 'push' ? m.arm : m.kind)).slice(0, 5)).toEqual([
      'R',
      'R20',
      'deadline',
      'A-owl',
      'open',
    ]);
    expect(moments[3]).toMatchObject({ kind: 'push', late: true, on_time: false });
    expect(moments.find((m) => m.kind === 'close')).toMatchObject({
      at: ms('2026-07-02T17:00:00Z'),
      half_day: true,
    });
    const last = slot(moments, '15:58');
    expect(last.arms.map((a) => [a.arm, a.fills.length, a.misses.length])).toEqual([
      ['R', 1, 0],
      ['R20', 0, 1],
    ]);
  });

  it('gives the planned orders of a session that is not settled, and no settle', () => {
    const moments = momentsOf(DAY3);
    expect(moments.some((m) => m.kind === 'settle')).toBe(false);
    const plan = (label: string): [string, string[]][] =>
      slot(moments, label).arms.map((a) => [a.arm, a.planned.map((p) => `${p.side} ${p.symbol}`)]);
    // The held name moves its exit to 10:30 (a code line with a null weight).
    expect(plan('10:30')).toEqual([['R20', ['sell GRDR']]]);
    expect(plan('14:00')).toEqual([
      ['R', ['buy GRDR']],
      ['R20', ['buy GRDR']],
    ]);
    expect(plan('15:50')).toEqual([]);
    expect(plan('15:58')).toEqual([
      ['R', ['sell GRDR']],
      ['R20', ['sell GRDR']],
    ]);
  });

  it('takes a missing push time from the health file', () => {
    const day: DayFile = {
      ...DAY3,
      decisions: DAY3.decisions.map((b) => (b.arm === 'R' ? { ...b, pushed_at: null } : b)),
    };
    const health: HealthFile = {
      ...FIXTURE.health,
      sessions: [
        {
          session: S3,
          settled: false,
          runs: [],
          decisions: [{ arm: 'R', pushed_at: '2026-07-02T21:00:00Z', on_time: true }],
          fills: null,
          misses: null,
          failed_steps: [],
        },
      ],
    };
    expect(momentsOf(day).filter((m) => m.kind === 'push')).toHaveLength(1);
    const pushes = momentsOf(day, health).filter((m) => m.kind === 'push');
    expect(pushes.map((m) => m.at)).toEqual([
      ms('2026-07-02T21:00:00Z'),
      ms('2026-07-02T21:30:00Z'),
    ]);
  });
});

describe('storyOf', () => {
  const moments = momentsOf(DAY1);
  const story = storyOf(moments);
  const sOf = (iso: string): number => story.toStory(ms(iso));

  it('starts with a lead-in and ends with a tail after the settle', () => {
    expect(story.start).toBe(ms('2026-06-30T22:10:00Z') - LEAD_MS);
    expect(sOf('2026-06-30T22:10:00Z')).toBe(LEAD_S);
    expect(story.end).toBe(ms('2026-07-01T22:00:00Z') + TAIL_MS);
    expect(story.settled).toBe(true);
    expect(story.toStory(story.end)).toBe(story.duration);
  });

  it('holds each gap between the floor and the ceiling', () => {
    // The night: 14 h 50 min from the pushes to the deadline gets the push-to-deadline ceiling.
    expect(sOf('2026-07-01T13:00:00Z') - sOf('2026-06-30T22:10:00Z')).toBeCloseTo(
      PUSH_TO_DEADLINE_CEIL_S,
    );
    // 1 h from the open to 10:30 gets the rate: 3 s.
    expect(sOf('2026-07-01T14:30:00Z') - sOf('2026-07-01T13:30:00Z')).toBeCloseTo(3);
    // 8 min from 15:50 to 15:58 gets the floor.
    expect(sOf('2026-07-01T19:58:00Z') - sOf('2026-07-01T19:50:00Z')).toBeCloseTo(GAP_FLOOR_S);
    // 3 h 30 min from 10:30 to 14:00 gets the ceiling.
    expect(sOf('2026-07-01T18:00:00Z') - sOf('2026-07-01T14:30:00Z')).toBeCloseTo(GAP_CEIL_S);
  });

  it('gives the pushes of the evening shorter gaps', () => {
    const t = ms('2026-07-05T22:00:00Z');
    const push = (at: number, arm: string): Moment => ({
      kind: 'push',
      at,
      arm,
      decision_arm: arm,
      on_time: true,
      late: false,
    });
    const evening: Moment[] = [
      push(t, 'A'),
      push(t + 60e3, 'B'), // 1 min: the push floor
      push(t + 3600e3, 'C'), // 59 min: the push ceiling
      { kind: 'deadline', at: ms('2026-07-06T13:00:00Z') }, // 14 h: the push-to-deadline ceiling
      { kind: 'open', at: ms('2026-07-06T13:30:00Z'), half_day: false }, // 30 min: the floor
    ];
    const s = storyOf(evening);
    const gaps = evening.slice(1).map((m, i) => s.toStory(m.at) - s.toStory(evening[i]?.at ?? 0));
    expect(gaps[0]).toBeCloseTo(PUSH_GAP_FLOOR_S);
    expect(gaps[1]).toBeCloseTo(PUSH_GAP_CEIL_S);
    expect(gaps[2]).toBeCloseTo(PUSH_TO_DEADLINE_CEIL_S);
    expect(gaps[3]).toBeCloseTo(GAP_FLOOR_S);
    expect(s.toStory(t)).toBe(LEAD_S);
    // A push one minute before the deadline gets the push floor.
    const late = storyOf([push(t, 'A'), { kind: 'deadline', at: t + 60e3 }]);
    expect(late.toStory(t + 60e3) - late.toStory(t)).toBeCloseTo(PUSH_GAP_FLOOR_S);
  });

  it('gives one mark for each moment, and one beat for moments at one time', () => {
    expect(story.marks).toHaveLength(moments.length);
    expect(story.marks.slice(0, 3).map((m) => [m.label, m.beat])).toEqual([
      ['R pushed', 0],
      ['R20 pushed', 0],
      ['Deadline', 1],
    ]);
    expect(story.marks[0]?.s).toBe(story.marks[1]?.s);
  });

  it('merges moments a few seconds apart into one short beat', () => {
    const t = ms('2026-07-01T12:00:00Z');
    const close: Moment[] = [
      { kind: 'deadline', at: t },
      { kind: 'open', at: t + 3000, half_day: false },
      { kind: 'close', at: t + 3600e3, half_day: false },
    ];
    const s = storyOf(close);
    expect(s.toStory(t + 3000) - s.toStory(t)).toBeLessThan(0.01);
    expect(s.marks.map((m) => m.beat)).toEqual([0, 0, 1]);
  });

  it('has two maps that rise and undo each other', () => {
    let prev = -1;
    for (let t = story.start; t <= story.end; t += 7 * 60e3 + 13e3) {
      const s = story.toStory(t);
      expect(s).toBeGreaterThan(prev);
      expect(story.toTime(s)).toBeCloseTo(t, -1);
      prev = s;
    }
    for (let s = 0; s <= story.duration; s += 0.37) {
      expect(story.toStory(story.toTime(s))).toBeCloseTo(s, 6);
    }
    expect(story.toStory(story.start - 1e6)).toBe(0);
    expect(story.toTime(story.duration + 10)).toBe(story.end);
  });

  it('gives a half day a shorter story than a full day', () => {
    const half = storyOf(momentsOf(DAY2));
    const close = half.toStory(ms('2026-07-02T17:00:00Z'));
    expect(close).toBeGreaterThan(half.toStory(ms('2026-07-02T16:58:00Z')));
    expect(close - half.toStory(ms('2026-07-02T13:30:00Z'))).toBeLessThan(
      sOf('2026-07-01T20:00:00Z') - sOf('2026-07-01T13:30:00Z'),
    );
  });

  it('ends a session that is not settled at its last moment, or at the present', () => {
    const open = momentsOf(DAY3);
    expect(storyOf(open).end).toBe(ms('2026-07-06T20:00:00Z'));
    expect(storyOf(open).settled).toBe(false);
    const now = ms('2026-07-06T13:10:00Z');
    const live = storyOf(open, now);
    expect(live.end).toBe(now);
    expect(live.toStory(ms('2026-07-06T14:30:00Z'))).toBe(live.duration);
    // The 10 min after the deadline get the rate only: 0.5 s.
    expect(live.duration - live.toStory(ms('2026-07-06T13:00:00Z'))).toBeCloseTo(0.5);
  });

  it('leaves the moments after the present out of the marks of a live story', () => {
    // A decided session, with the present after the pushes and before the deadline.
    const now = ms('2026-07-03T12:00:00Z');
    const live = storyOf(momentsOf(DAY3), now);
    expect(live.marks.map((m) => m.label)).toEqual(['R pushed', 'R20 pushed']);
    expect(live.marks.every((m) => m.s < live.duration)).toBe(true);
    const later = storyOf(momentsOf(DAY3), ms('2026-07-06T13:10:00Z'));
    expect(later.marks.map((m) => m.label)).toEqual(['R pushed', 'R20 pushed', 'Deadline']);
  });

  it('ignores the present for a settled session', () => {
    expect(storyOf(moments, ms('2026-07-03T00:00:00Z')).end).toBe(story.end);
  });

  it('gives a present before the first moment a lead-in only', () => {
    const now = ms('2026-07-02T12:00:00Z');
    const early = storyOf(momentsOf(DAY3), now);
    expect([early.start, early.end, early.duration]).toEqual([now - LEAD_MS, now, LEAD_S]);
  });

  it('gives an empty list a story of length 0', () => {
    expect(storyOf([]).duration).toBe(0);
  });
});
