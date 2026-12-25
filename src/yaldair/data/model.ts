// The model of the crash: what each PC did at a time t. The page plays 4 minutes behind real
// time, so every display takes its values from the row at t and never from "now". No DOM.
//
// Rule: nothing here is finer than the feed. A value between two rows is the value of the older
// row. A time with no row is a hole, and the page says so.
import type { DayRow, EventKind, FeedEvent, FeedRow, Pc, PcId, PcState } from './contract';
import { PC_IDS } from './contract';
import type { Files } from './feed';

/** The page plays this far behind real time. */
export const LIVE_DELAY_MS = 4 * 60_000;
/**
 * A live file older than this is old news, and the page says when the last news came. A file is
 * up to 4 minutes old in normal work: the host sends one each minute, and the store and the page
 * each hold it for a minute.
 */
export const STALE_MS = 6 * 60_000;
/** The `pcs` of a live file tell the state at its build. They hold for a time this near to it. */
const NEAR_MS = 5 * 60_000;
/** The values of a full clock hour come 5 minutes after its end. */
const HOUR_MS = 60 * 60_000;
const HOUR_SHOWS_MS = 65 * 60_000;
/** A row of live.json stands for its minute. One lost minute is no hole. */
const LIVE_ROW_MS = 2.5 * 60_000;
/** A row of a day file stands for its 10 minutes. */
const DAY_ROW_MS = 10 * 60_000;
/** The weekly limit and the free disk move slowly. A row of a day file holds this long for them. */
const SLOW_ROW_MS = 25 * 60_000;
/** One or two minutes with no answer keep the last numbers. Three make the PC silent. */
const LOST_ROW_MS = 4 * 60_000;

export const ms = (iso: string): number => Date.parse(iso);

export interface TimedEvent {
  at: number;
  pc: PcId;
  kind: EventKind;
}
interface SlowRow {
  at: number;
  row: DayRow;
}
interface TimedRow {
  at: number;
  /** The row counts until this time, or until the next row. */
  until: number;
  row: FeedRow | DayRow;
}

export interface Model {
  readonly files: Files;
  /** The first and the last time that the page can show. */
  readonly start: number;
  readonly end: number;
  /** The time of the first row of the live file. */
  readonly liveFrom: number;
  readonly rows: Readonly<Record<PcId, readonly TimedRow[]>>;
  /** All rows of the day files. They hold the values that the live rows do not have. */
  readonly slow: Readonly<Record<PcId, readonly SlowRow[]>>;
  readonly events: readonly TimedEvent[];
}

/** One PC at a time t. A null value is not known. */
export interface PcView {
  readonly id: PcId;
  readonly label: string;
  /** null: a hole, with no record at this time. */
  readonly state: PcState | null;
  readonly task: { n: number; of: number | null; project: string | null } | null;
  readonly wording: { n: number; of: number | null } | null;
  readonly steps: { done: number | null; of: number | null };
  readonly runs: { done: number | null; of: number | null };
  readonly batch: {
    n: number;
    of: number | null;
    done: number | null;
    steps: number | null;
  } | null;
  /** The mean of the last full clock hour. */
  readonly cpu: number | null;
  /** Model requests in a minute, as the mean of the last full clock hour. */
  readonly requests: number | null;
  /** The share of the weekly limit that is used. */
  readonly weekUsed: number | null;
  readonly diskFreeGb: number | null;
  /** The bags: finished steps that the last good copy did not take yet. null: not known. */
  readonly bags: number | null;
  /** The last copy failed. */
  readonly copyFailed: boolean;
  /** The other values of the live file. null in a replay of an older time. */
  readonly now: Pc | null;
}

export interface ViewState {
  readonly t: number;
  readonly pcs: Readonly<Record<PcId, PcView>>;
}

const dayStart = (day: string): number => ms(`${day}T00:00:00Z`);

export function buildModel(files: Files): Model {
  const { live } = files;
  const liveFrom = Math.min(...live.rows.map((r) => ms(r.t)), Infinity);
  const rows = Object.fromEntries(PC_IDS.map((id) => [id, [] as TimedRow[]])) as Record<
    PcId,
    TimedRow[]
  >;
  const slow: Record<PcId, SlowRow[]> = { sonnet: [], opus: [] };
  const add = (row: FeedRow | DayRow, spanMs: number): void => {
    const at = ms(row.t);
    rows[row.pc].push({ at, until: at + spanMs, row });
  };
  const events = new Map<string, TimedEvent>();
  const addEvent = (e: FeedEvent): void => {
    events.set(`${e.t} ${e.pc} ${e.kind}`, { at: ms(e.t), pc: e.pc, kind: e.kind });
  };
  for (const day of files.days.values()) {
    for (const r of day.rows) {
      slow[r.pc].push({ at: ms(r.t), row: r });
      // The rows of the live file are closer together, so they win where they exist.
      if (ms(r.t) < liveFrom) add(r, DAY_ROW_MS);
    }
    day.events.forEach(addEvent);
  }
  for (const r of live.rows) add(r, LIVE_ROW_MS);
  live.events.forEach(addEvent);
  for (const id of PC_IDS) {
    rows[id].sort((a, b) => a.at - b.at);
    slow[id].sort((a, b) => a.at - b.at);
  }

  const end = ms(live.built_at);
  const firstRow = Math.min(...PC_IDS.map((id) => rows[id][0]?.at ?? Infinity));
  const firstDay = live.days[0];
  // The first row of a day file stands for 10 minutes, so it can start before the record does.
  const start = Math.min(live.recording_since ? ms(live.recording_since) : firstRow, end);
  return {
    files,
    start: firstDay ? Math.max(start, dayStart(firstDay)) : start,
    end,
    liveFrom,
    rows,
    slow,
    events: [...events.values()].sort((a, b) => a.at - b.at),
  };
}

/** The index of the last entry at or before t, or -1. */
function lastAt(list: readonly { at: number }[], t: number): number {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if ((list[mid]?.at ?? Infinity) <= t) lo = mid + 1;
    else hi = mid;
  }
  return lo - 1;
}

/**
 * The last known value of a key at row i, or in a row at most LOST_ROW_MS before it. A minute
 * with no answer has no numbers.
 */
function known<
  K extends 'steps_done' | 'runs_done' | 'task_n' | 'wording' | 'project' | 'cpu' | 'requests',
>(list: readonly TimedRow[], i: number, key: K): FeedRow[K] | null {
  const at = list[i]?.at ?? 0;
  for (let j = i; j >= 0; j--) {
    const r = list[j];
    if (!r || at - r.at > LOST_ROW_MS) return null;
    const value = r.row[key];
    if (value !== null) return value;
    // A PC that gave no answer for some looks has no value, and an older one must not stand for it.
    if (r.row.state === 'silent') return null;
  }
  return null;
}
/** True when the page has the events of the whole time from `from` to `to`. */
function hasEvents(m: Model, from: number, to: number): boolean {
  if (from >= m.liveFrom) return true;
  // The live file covers the last part, also when the file of a new day is not there yet.
  const last = Math.min(to, m.liveFrom);
  for (let day = Math.floor(from / 864e5) * 864e5; day <= last; day += 864e5) {
    if (!m.files.days.has(new Date(day).toISOString().slice(0, 10))) return false;
  }
  return true;
}

/**
 * The finished steps of a PC at t that no good copy took yet, and if the last copy failed. With no
 * good copy on record before t, nobody knows how many bags there were: null.
 */
function bagsAt(m: Model, id: PcId, t: number): { bags: number | null; copyFailed: boolean } {
  let bags = 0;
  let copyFailed: boolean | null = null;
  for (let i = lastAt(m.events, t); i >= 0; i--) {
    const e = m.events[i];
    if (!e || e.pc !== id) continue;
    if (e.kind === 'copy_ok') {
      return { bags: hasEvents(m, e.at, t) ? bags : null, copyFailed: copyFailed ?? false };
    }
    if (e.kind === 'copy_bad') copyFailed ??= true;
    if (e.kind === 'step_done') bags++;
  }
  return { bags: null, copyFailed: copyFailed ?? false };
}

function pcAt(m: Model, id: PcId, t: number): PcView {
  const snap = m.files.live.pcs.find((p) => p.id === id);
  const list = m.rows[id];
  const i = lastAt(list, t);
  const found = list[i];
  const row = found && t < found.until ? found.row : null;
  // The hour of the newest file can be ahead of t for some minutes, and that of a silent PC is old.
  const shown = (h: Pc['hour'] | undefined): boolean =>
    h?.from != null && ms(h.from) === meanHour(t);
  const now =
    snap && t >= m.end - NEAR_MS
      ? { ...snap, hour: [snap.hour, m.files.hourBefore.get(id)].find(shown) ?? null }
      : null;
  const of = (n: number | null | undefined): number | null => n ?? null;

  // The batch of the live file is the batch at its build. Take back what came after t.
  let batch: PcView['batch'] = null;
  if (now?.batch?.n != null) {
    const { n, of: batches, done, steps } = now.batch;
    const later = m.events.filter((e) => e.pc === id && e.at > t);
    const after = later.filter((e) => e.kind === 'step_done').length;
    const ended = later.filter((e) => e.kind === 'batch_done').length;
    if (!ended || (done !== null && steps !== null && done >= steps)) {
      // The same batch ran at t. After the last one, the file still tells it.
      batch = { n, of: batches, done: done === null ? null : Math.max(0, done - after), steps };
    } else {
      // At t the batch before it ran. All batches have one size, but the last one can be smaller.
      const size = ended === 1 && n !== batches ? steps : null;
      const had = size === null || done === null ? null : size - Math.max(0, after - done);
      batch = { n: Math.max(1, n - ended), of: batches, done: had, steps: size };
    }
  }
  const slow = m.slow[id][lastAt(m.slow[id], t)];
  const kept = row && slow && t - slow.at < SLOW_ROW_MS ? slow.row : null;
  // With no step, the live file has no task. The row can still hold the last one.
  const busy = row?.state === 'working';
  const last = <K extends Parameters<typeof known>[2]>(key: K) =>
    row ? known(list, i, key) : null;
  const taskN = busy ? last('task_n') : null;
  const wordingN = busy ? last('wording') : null;
  return {
    id,
    label: snap?.label ?? '',
    state: row?.state ?? null,
    task: taskN === null ? null : { n: taskN, of: of(snap?.task?.of), project: last('project') },
    wording: wordingN === null ? null : { n: wordingN, of: of(snap?.task?.wordings) },
    steps: { done: last('steps_done'), of: of(snap?.step?.of) },
    runs: { done: last('runs_done'), of: of(snap?.runs?.of) },
    batch,
    cpu: last('cpu'),
    requests: last('requests'),
    weekUsed: of(now?.week_limit?.used ?? kept?.week_used),
    diskFreeGb: of(now?.hour?.disk_free_gb ?? kept?.disk_free_gb),
    ...bagsAt(m, id, t),
    now,
  };
}

/** Everything that the page shows at the time t. */
export function stateAt(m: Model, t: number): ViewState {
  return { t, pcs: { sonnet: pcAt(m, 'sonnet', t), opus: pcAt(m, 'opus', t) } };
}

/** The events with from < at <= to, in time order. */
export function eventsBetween(m: Model, from: number, to: number): readonly TimedEvent[] {
  return m.events.slice(lastAt(m.events, from) + 1, lastAt(m.events, to) + 1);
}

/** True when a PC waits for a person at t. A stopped PC that gives no answer still does. */
export const needsPerson = (pc: PcView, t: number): boolean =>
  pc.state === 'stopped' ||
  (pc.state === 'silent' &&
    pc.now?.needs_person === true &&
    pc.now.last_stop_at !== null &&
    ms(pc.now.last_stop_at) <= t);

/** The start of the clock hour that the hourly means at t come from. */
export const meanHour = (t: number): number =>
  Math.floor((t - (HOUR_SHOWS_MS - HOUR_MS)) / HOUR_MS) * HOUR_MS - HOUR_MS;

/** The time of the last news when the live file is old, else null. */
export function staleSince(m: Model, nowMs: number): number | null {
  return nowMs - m.end > STALE_MS ? m.end : null;
}

/** A span of one day with one state of a PC. state null: a hole. */
export interface Span {
  from: number;
  to: number;
  state: PcState | null;
}

/** The states of a PC over one UTC day up to the end of the record, for the replay bar. */
export function daySpans(m: Model, id: PcId, day: string): Span[] {
  const from = Math.max(dayStart(day), m.start);
  const to = Math.min(dayStart(day) + 864e5, m.end);
  const out: Span[] = [];
  const push = (a: number, b: number, state: PcState | null): void => {
    if (b <= a) return;
    const last = out.at(-1);
    if (last && last.state === state && last.to === a) last.to = b;
    else out.push({ from: a, to: b, state });
  };
  let at = from;
  const list = m.rows[id];
  list.forEach((r, i) => {
    const next = list[i + 1]?.at ?? Infinity;
    const a = Math.max(r.at, from);
    const b = Math.min(r.until, next, to);
    if (b <= from || a >= to) return;
    push(at, a, null);
    push(Math.max(at, a), b, r.row.state);
    at = Math.max(at, b);
  });
  push(at, to, null);
  return out;
}

/** The kinds that a visitor may want to jump to. */
const MOMENTS: readonly EventKind[] = [
  'batch_done',
  'list_done',
  'build_start',
  'tuning_start',
  'limit_start',
  'copy_bad',
  'stop',
  'restart',
];
export function moments(m: Model, day: string): readonly TimedEvent[] {
  const from = dayStart(day);
  return m.events.filter((e) => e.at >= from && e.at < from + 864e5 && MOMENTS.includes(e.kind));
}

/** How far the project is, on the date of `nowMs`. */
export interface Progress {
  /** The share of the days from the start to the end. */
  readonly time: number;
  /** The share of the work of the present leg, or null. */
  readonly work: number | null;
  readonly day: number;
  readonly days: number;
  readonly left: number;
}
export function progress(route: NonNullable<Files['route']>, nowMs: number): Progress {
  const a = dayStart(route.start.on);
  const b = dayStart(route.end.on);
  const days = Math.max(1, Math.round((b - a) / 864e5));
  // The dates of the map are days on the wall calendar of the visitor.
  const d = new Date(nowMs);
  const today = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const day = Math.round((today - a) / 864e5);
  const leg = route.legs.find((l) => l.state === 'now');
  return {
    time: Math.min(1, Math.max(0, day / days)),
    work: leg && leg.of > 0 ? Math.min(1, leg.done / leg.of) : null,
    day: Math.max(0, day),
    days,
    left: Math.max(0, days - day),
  };
}
