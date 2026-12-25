import { describe, expect, it } from 'vitest';
import type { DayFile, LiveFile } from './contract';
import type { Files } from './feed';
import {
  buildModel,
  daySpans,
  eventsBetween,
  moments,
  ms,
  progress,
  staleSince,
  stateAt,
} from './model';
import { makeDay, makeDayRow, makeLive, makePc, makeRoute, makeRow } from './test-fixture';

const D = '2026-06-02';
const T = (hm: string): string => `${D}T${hm}:00Z`;
const at = (hm: string): number => ms(T(hm));

function filesOf(live: Partial<LiveFile>, day: Partial<DayFile> = {}): Files {
  return {
    live: makeLive({ days: [D], recording_since: T('09:00'), built_at: T('12:00'), ...live }),
    days: new Map([[D, makeDay(D, { rows: [], events: [], ...day })]]),
    route: null,
    totals: null,
  };
}

describe('stateAt', () => {
  it('takes the row at the play time and not the newest one', () => {
    const m = buildModel(
      filesOf({
        rows: [
          makeRow(T('11:55'), 'sonnet', { steps_done: 10, task_n: 4 }),
          makeRow(T('11:56'), 'sonnet', { steps_done: 11, task_n: 5 }),
        ],
        events: [{ t: '2026-06-02T11:55:40Z', pc: 'sonnet', kind: 'step_done' }],
        pcs: [makePc('sonnet', { batch: { n: 1, of: 4, done: 11, steps: 15 } }), makePc('opus')],
      }),
    );
    const before = stateAt(m, ms('2026-06-02T11:55:30Z')).pcs.sonnet;
    expect(before.steps.done).toBe(10);
    expect(before.task?.n).toBe(4);
    // The batch of the live file already counts the step that comes at 11:55:40.
    expect(before.batch?.done).toBe(10);
    expect(stateAt(m, at('11:56')).pcs.sonnet.batch?.done).toBe(11);
  });

  it('keeps the numbers of a day row for its whole 10 minutes, then shows a hole', () => {
    const rows = [makeDayRow(T('10:00'), 'opus', { steps_done: 7 })];
    const m = buildModel(filesOf({ rows: [makeRow(T('11:59'), 'opus')] }, { rows }));
    expect(stateAt(m, at('10:09')).pcs.opus).toMatchObject({
      state: 'working',
      steps: { done: 7 },
    });
    const hole = stateAt(m, at('10:11')).pcs.opus;
    expect(hole).toMatchObject({ state: null, task: null, cpu: null, requests: null });
    expect(hole.steps.done).toBeNull();
  });

  it('holds the last block while the new one runs, but not across a silent PC', () => {
    const rows = (state: 'working' | 'silent') => [
      makeRow(T('11:50'), 'sonnet', { requests: 3, cpu: 0.5 }),
      makeRow(T('11:51'), 'sonnet', { state, requests: null, cpu: null }),
      makeRow(T('11:52'), 'sonnet', { requests: null, cpu: null }),
    ];
    const live = (state: 'working' | 'silent') =>
      stateAt(buildModel(filesOf({ rows: rows(state) })), at('11:52')).pcs.sonnet;
    expect(live('working')).toMatchObject({ requests: 3, cpu: 0.5 });
    expect(live('silent')).toMatchObject({ requests: null, cpu: null });
  });

  it('shows no task while a PC does not work on one', () => {
    const rows = [makeRow(T('11:59'), 'opus', { state: 'building' })];
    expect(stateAt(buildModel(filesOf({ rows })), at('11:59')).pcs.opus.task).toBeNull();
  });

  it('counts the bags since the last good copy, and says when a copy failed', () => {
    const events = [
      { t: T('10:00'), pc: 'opus', kind: 'step_done' },
      { t: T('10:17'), pc: 'opus', kind: 'copy_ok' },
      { t: T('10:30'), pc: 'opus', kind: 'step_done' },
      { t: T('10:40'), pc: 'sonnet', kind: 'step_done' },
      { t: T('11:00'), pc: 'opus', kind: 'step_done' },
      { t: T('11:17'), pc: 'opus', kind: 'copy_bad' },
      { t: T('11:30'), pc: 'opus', kind: 'step_done' },
    ] as const;
    const m = buildModel(filesOf({}, { events: [...events] }));
    const opus = (hm: string) => {
      const { bags, copyFailed } = stateAt(m, at(hm)).pcs.opus;
      return [bags, copyFailed];
    };
    expect(opus('10:16')).toEqual([1, false]);
    expect(opus('10:18')).toEqual([0, false]);
    expect(opus('11:01')).toEqual([2, false]);
    expect(opus('11:31')).toEqual([3, true]);
  });
});

describe('the events', () => {
  it('come once when the live file and the day file both hold them', () => {
    const e = { t: T('11:45'), pc: 'opus', kind: 'step_done' } as const;
    const m = buildModel(filesOf({ events: [e] }, { events: [e] }));
    expect(m.events).toHaveLength(1);
    expect(eventsBetween(m, at('11:44'), at('11:45'))).toHaveLength(1);
    expect(eventsBetween(m, at('11:45'), at('11:46'))).toHaveLength(0);
  });

  it('give the moments of a day without the many small ones', () => {
    const events = [
      { t: T('10:00'), pc: 'opus', kind: 'step_done' },
      { t: T('10:05'), pc: 'opus', kind: 'batch_done' },
    ] as const;
    const m = buildModel(filesOf({ events: [] }, { events: [...events] }));
    expect(moments(m, D).map((e) => e.kind)).toEqual(['batch_done']);
  });
});

describe('the record', () => {
  it('starts at the first record and marks a hole', () => {
    const rows = [
      makeDayRow(T('10:00'), 'opus'),
      makeDayRow(T('10:10'), 'opus', { state: 'building' }),
      makeDayRow(T('10:40'), 'opus'),
    ];
    const live = { rows: [], events: [], recording_since: T('10:00'), built_at: T('10:50') };
    const m = buildModel(filesOf(live, { rows }));
    expect(m.start).toBe(at('10:00'));
    expect(daySpans(m, 'opus', D)).toEqual([
      { from: at('10:00'), to: at('10:10'), state: 'working' },
      { from: at('10:10'), to: at('10:20'), state: 'building' },
      { from: at('10:20'), to: at('10:40'), state: null },
      { from: at('10:40'), to: at('10:50'), state: 'working' },
    ]);
  });

  it('is old news 10 minutes after the last file', () => {
    const m = buildModel(filesOf({}));
    expect(staleSince(m, at('12:10'))).toBeNull();
    expect(staleSince(m, at('12:11'))).toBe(at('12:00'));
  });
});

describe('progress', () => {
  it('counts the days and the work of the present leg', () => {
    const route = makeRoute({
      legs: [
        { title: 'Leg 1', done: 100, of: 100, state: 'done' },
        { title: 'Leg 2', done: 25, of: 100, state: 'now' },
      ],
    });
    const p = progress(route, new Date(2026, 5, 1, 12).getTime());
    expect(p).toMatchObject({ day: 31, days: 61, left: 30, work: 0.25 });
    expect(p.time).toBeCloseTo(31 / 61);
  });
});
