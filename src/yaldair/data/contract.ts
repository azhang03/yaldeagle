// The contract of the YaldAir files in the store: their types, their fixed words, and their
// limits. Another project writes the files. The upload check (check.ts) holds each key and each
// limit. A file that is not there yet answers 204 with no body.
//
// A missing value is null, never 0. A share is 0 to 1. Times are UTC and end in Z. All words
// about the work (labels, titles, notes) come from the files and never from this code.
// No DOM, no Three.js.

export const YALDAIR_SCHEMA = 1;
export const YALDAIR_TRACK = 'yaldair';

/** The two machines. */
export const PC_IDS = ['sonnet', 'opus'] as const;
export type PcId = (typeof PC_IDS)[number];

export const PC_STATES = [
  'working',
  'building',
  /** No work for a technical reason. Nobody has to do anything. */
  'waiting',
  /** The weekly limit is used up. */
  'limit',
  'tuning',
  /** A person has to look. */
  'stopped',
  'finished',
  /** Three looks in a row with no answer. */
  'silent',
] as const;
export type PcState = (typeof PC_STATES)[number];

/** The kinds of an event in a day file. */
export const DAY_KINDS = [
  'step_done',
  'task_done',
  'batch_done',
  'build_start',
  'build_done',
  'tuning_start',
  'tuning_done',
  'copy_ok',
  'copy_bad',
  'limit_start',
  'limit_end',
  'stop',
  'resume',
  'restart',
  'list_done',
] as const;
/** The kinds in live.json. `look`: the watcher asked this PC and it answered. */
export const LIVE_KINDS = ['look', 'no_answer', ...DAY_KINDS] as const;
export type EventKind = (typeof LIVE_KINDS)[number];

export const STOP_STATES = ['done', 'next', 'ahead', 'late'] as const;
export type StopState = (typeof STOP_STATES)[number];
export const LEG_STATES = ['done', 'now', 'ahead'] as const;
export type LegState = (typeof LEG_STATES)[number];

/** The most characters (Unicode code points) of a text. */
export const MAX_LABEL = 24;
export const MAX_TITLE = 40;
export const MAX_NOTE = 140;
export const MAX_UNIT = 16;

/** The most entries of a list. */
export const MAX_DAYS = 400;
export const MAX_PROJECTS = 12;
export const MAX_LIVE_ROWS = 70;
export const MAX_LIVE_EVENTS = 200;
export const MAX_DAY_ROWS = 300;
export const MAX_DAY_EVENTS = 1500;
export const MAX_STOPS = 20;
export const MAX_LEGS = 12;
export const MAX_ITEMS = 16;

/** The most bytes of one file. */
export const YALDAIR_MAX_BYTES = 300_000;

export interface FeedEvent {
  t: string;
  pc: PcId;
  kind: EventKind;
}

/** The state of one PC at one time. The page takes the row at its own play time. */
export interface FeedRow {
  t: string;
  pc: PcId;
  state: PcState;
  steps_done: number | null;
  /** Counted evenly over the steps, so it is "about" this many. */
  runs_done: number | null;
  task_n: number | null;
  wording: number | null;
  project: string | null;
  /** The share of the processor, as the mean of the last full clock hour. */
  cpu: number | null;
  /** Model requests in a minute, as the mean of the last full clock hour. */
  requests: number | null;
}
export interface DayRow extends FeedRow {
  disk_free_gb: number | null;
  week_used: number | null;
}

export interface Pc {
  id: PcId;
  label: string;
  looked_at: string | null;
  answered_at: string | null;
  state: PcState;
  since: string | null;
  task: {
    n: number | null;
    of: number | null;
    project: string | null;
    wording: number | null;
    wordings: number | null;
  } | null;
  step: { n: number | null; of: number | null; started_at: string | null } | null;
  runs: { done: number | null; of: number | null } | null;
  batch: {
    n: number | null;
    of: number | null;
    done: number | null;
    steps: number | null;
  } | null;
  projects: { project: string; done: number; of: number }[];
  /** null until there are 24 hours of history. */
  pace: { steps_24h: number | null; finish_on: string | null } | null;
  week_limit: { used: number | null; resets_at: string | null } | null;
  disk_size_gb: number | null;
  up_since: string | null;
  /** The last full clock hour. */
  hour: {
    from: string | null;
    requests_day: number | null;
    tokens_day: number | null;
    disk_free_gb: number | null;
    memory: number | null;
    card_temp_c: number | null;
    card_load: number | null;
    card_power_w: number | null;
    card_power_max_w: number | null;
  } | null;
  /** Only while the PC builds. */
  build: {
    part: 'images' | 'indexes';
    done: number | null;
    of: number | null;
    card: { temp_c: number | null; load: number | null; power_w: number | null } | null;
  } | null;
  copy: { last_at: string | null; ok: boolean | null } | null;
  tuning: { last_at: string | null } | null;
  needs_person: boolean;
  last_stop_at: string | null;
}

interface FileHead {
  schema: typeof YALDAIR_SCHEMA;
  track: typeof YALDAIR_TRACK;
  built_at: string;
}

/** live.json: both PCs now, and the last 30 minutes. */
export interface LiveFile extends FileHead {
  /** Each date that has a day file, oldest first. */
  days: string[];
  /** It goes up when an old day file is replaced. */
  days_rev: number;
  recording_since: string | null;
  pcs: Pc[];
  rows: FeedRow[];
  events: FeedEvent[];
}

/** days/<YYYY-MM-DD>.json: the replay of one UTC day, with a row for each 10 minutes and PC. */
export interface DayFile extends FileHead {
  date: string;
  complete: boolean;
  rows: DayRow[];
  events: FeedEvent[];
}

export interface RouteStop {
  id: string;
  title: string;
  /** A `day` passes by itself on its date. A `work` stop must be reached. */
  kind: 'day' | 'work';
  on: string | null;
  state: StopState;
  after_end: boolean;
  note: string | null;
}
export interface RouteLeg {
  title: string;
  done: number;
  of: number;
  state: LegState;
}
/** route.json: the progress map. */
export interface RouteFile extends FileHead {
  start: { on: string; title: string };
  end: { on: string; title: string };
  stops: RouteStop[];
  legs: RouteLeg[];
}

export interface TotalItem {
  id: string;
  label: string;
  value: number | null;
  unit: string | null;
}
/** totals.json: the big sums, once a day. */
export interface TotalsFile extends FileHead {
  as_of: string | null;
  items: TotalItem[];
}
