// A small made-up feed for the tests. The words and the numbers mean nothing.
import type {
  DayFile,
  DayRow,
  FeedEvent,
  FeedRow,
  LiveFile,
  Pc,
  PcId,
  RouteFile,
  TotalsFile,
} from './contract';

const HEAD = { schema: 1, track: 'yaldair', built_at: '2026-06-02T12:00:35Z' } as const;

export function makePc(id: PcId, over: Partial<Pc> = {}): Pc {
  return {
    id,
    label: id === 'sonnet' ? 'Left' : 'Right',
    looked_at: '2026-06-02T12:00:03Z',
    answered_at: '2026-06-02T12:00:03Z',
    state: 'working',
    since: '2026-06-02T06:00:00Z',
    task: { n: 4, of: 20, project: 'Pottery', wording: 2, wordings: 3 },
    step: { n: 11, of: 60, started_at: '2026-06-02T11:52:00Z' },
    runs: { done: 40, of: 240 },
    batch: { n: 1, of: 4, done: 10, steps: 15 },
    projects: [{ project: 'Pottery', done: 3, of: 8 }],
    pace: null,
    week_limit: { used: 0.25, resets_at: '2026-06-08T11:00:00Z' },
    disk_size_gb: 900,
    up_since: '2026-06-01T00:00:00Z',
    hour: {
      from: '2026-06-02T11:00:00Z',
      requests_day: 1000,
      tokens_day: 5_000_000,
      disk_free_gb: 600,
      memory: 0.3,
      card_temp_c: 40,
      card_load: 0.05,
      card_power_w: 30,
      card_power_max_w: 300,
    },
    build: null,
    copy: { last_at: '2026-06-02T11:17:40Z', ok: true },
    tuning: { last_at: null },
    needs_person: false,
    last_stop_at: null,
    ...over,
  };
}

export function makeRow(t: string, pc: PcId, over: Partial<FeedRow> = {}): FeedRow {
  return {
    t,
    pc,
    state: 'working',
    steps_done: 10,
    runs_done: 40,
    task_n: 4,
    wording: 2,
    project: 'Pottery',
    cpu: 0.4,
    requests: 2.5,
    ...over,
  };
}

export const makeDayRow = (t: string, pc: PcId, over: Partial<DayRow> = {}): DayRow => ({
  ...makeRow(t, pc),
  disk_free_gb: 600,
  week_used: 0.25,
  ...over,
});

const EVENTS: FeedEvent[] = [
  { t: '2026-06-02T11:51:58Z', pc: 'sonnet', kind: 'step_done' },
  { t: '2026-06-02T11:58:03Z', pc: 'sonnet', kind: 'look' },
];

export function makeLive(over: Partial<LiveFile> = {}): LiveFile {
  return {
    ...HEAD,
    days: ['2026-06-01', '2026-06-02'],
    days_rev: 1,
    recording_since: '2026-06-01T09:00:00Z',
    pcs: [makePc('sonnet'), makePc('opus')],
    rows: [makeRow('2026-06-02T11:59:00Z', 'sonnet'), makeRow('2026-06-02T11:59:00Z', 'opus')],
    events: EVENTS,
    ...over,
  };
}

export function makeDay(date: string, over: Partial<DayFile> = {}): DayFile {
  return {
    ...HEAD,
    date,
    complete: false,
    rows: [makeDayRow(`${date}T10:00:00Z`, 'sonnet'), makeDayRow(`${date}T10:00:00Z`, 'opus')],
    events: [{ t: `${date}T10:03:00Z`, pc: 'opus', kind: 'step_done' }],
    ...over,
  };
}

export function makeRoute(over: Partial<RouteFile> = {}): RouteFile {
  return {
    ...HEAD,
    start: { on: '2026-05-01', title: 'The start' },
    end: { on: '2026-07-01', title: 'The end' },
    stops: [
      {
        id: 'first-pot',
        title: 'First pot',
        kind: 'work',
        on: '2026-05-10',
        state: 'done',
        after_end: false,
        note: 'It leaked.',
      },
    ],
    legs: [{ title: 'Leg 1', done: 80, of: 480, state: 'now' }],
    ...over,
  };
}

export function makeTotals(over: Partial<TotalsFile> = {}): TotalsFile {
  return {
    ...HEAD,
    as_of: '2026-06-02T00:00:00Z',
    items: [{ id: 'pots', label: 'Pots', value: 12, unit: null }],
    ...over,
  };
}
