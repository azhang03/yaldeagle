// The moments of one session and the story time of its replay. No DOM and no Three.js.
//
// Real time is a poor axis for a replay: the night is long and empty, and two fill times are
// 8 minutes apart. So the replay runs on story seconds. storyOf maps real time to story seconds
// and back. Each gap between two moments gets a story length inside a floor and a ceiling.
//
// New York times come from the feed's own UTC times where the feed has them. etAt and etDayOf
// use Intl.DateTimeFormat with the zone America/New_York for the rest, so summer time is right.
import type { DayFile, Fill, HealthFile, Miss } from './contract';

// ---------------------------------------------------------------------------------------------
// New York time

const NY = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/New_York',
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
});

interface Wall {
  y: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  s: number;
}

function wallOf(t: number): Wall {
  const w: Wall = { y: 0, mo: 0, d: 0, h: 0, mi: 0, s: 0 };
  for (const p of NY.formatToParts(t)) {
    const v = Number(p.value);
    if (p.type === 'year') w.y = v;
    else if (p.type === 'month') w.mo = v;
    else if (p.type === 'day') w.d = v;
    else if (p.type === 'hour') w.h = v;
    else if (p.type === 'minute') w.mi = v;
    else if (p.type === 'second') w.s = v;
  }
  return w;
}

/** New York wall time less UTC at the time t, in ms (-5 h in winter, -4 h in summer). */
function nyOffset(t: number): number {
  const w = wallOf(t);
  return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi, w.s) - Math.floor(t / 1000) * 1000;
}

/** The UTC time of a New York wall time ("09:00") on a date ("2026-11-27"). NaN for bad text. */
export function etAt(date: string, hhmm: string): number {
  const naive = Date.parse(`${date}T${hhmm.padStart(5, '0')}:00Z`);
  if (!Number.isFinite(naive)) return NaN;
  // Two passes find the offset at the result, also near a change of summer time.
  return naive - nyOffset(naive - nyOffset(naive));
}

/** The New York date of the time t, as YYYY-MM-DD. An empty text for a time that is not finite. */
export function etDayOf(t: number): string {
  if (!Number.isFinite(t)) return '';
  const w = wallOf(t);
  return `${w.y}-${String(w.mo).padStart(2, '0')}-${String(w.d).padStart(2, '0')}`;
}

/** The date n days after a YYYY-MM-DD date (n can be below 0). Calendar math, no zone. */
export function addDays(date: string, n: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
}

// ---------------------------------------------------------------------------------------------
// Moments

export type MomentKind = 'push' | 'deadline' | 'open' | 'slot' | 'close' | 'settle';

/** The decision of one arm for the session is pushed (sealed). Most pushes are the evening before. */
export interface PushMoment {
  kind: 'push';
  /** UTC ms. */
  at: number;
  arm: string;
  /** The arm whose decision feeds this arm (`R` for R20 and R-late). */
  decision_arm: string;
  /** The receipt's word. Null when the feed has none. */
  on_time: boolean | null;
  /** True only when the feed says the push was not on time. */
  late: boolean;
}

/** 09:00 ET of the session, from the day file's `deadline`. */
export interface DeadlineMoment {
  kind: 'deadline';
  at: number;
}

/** The market opens. */
export interface OpenMoment {
  kind: 'open';
  at: number;
  half_day: boolean;
}

/** An order to come at a slot, from a decision of a session that is not settled. */
export interface PlannedOrder {
  symbol: string;
  side: 'buy' | 'sell';
}

/**
 * What one arm does at one slot. A settled session gives the fills and misses (matched by
 * their `slot_et`) and no planned orders. A session that is not settled gives the planned
 * orders (matched by `entry_time_et` and `exit_time_et`) and no fills or misses.
 */
export interface SlotArm {
  arm: string;
  fills: Fill[];
  misses: Miss[];
  planned: PlannedOrder[];
}

/**
 * A fill time of the menu. `slot` is the menu label ("15:50"); `at` is the real time, which is
 * earlier on a half day. `arms` holds only the arms with a fill, a miss, or a planned order at
 * this slot, in the order of the day file. An order whose time is not a slot of the day (a
 * 14:00 order on a half day) is in no slot.
 */
export interface SlotMoment {
  kind: 'slot';
  at: number;
  slot: string;
  arms: SlotArm[];
}

/** The market closes. */
export interface CloseMoment {
  kind: 'close';
  at: number;
  half_day: boolean;
}

/** The session is settled: the day file's `settled_at`. */
export interface SettleMoment {
  kind: 'settle';
  at: number;
}

export type Moment =
  PushMoment | DeadlineMoment | OpenMoment | SlotMoment | CloseMoment | SettleMoment;

/** At one time, the moments sort in this order. */
const KIND_ORDER: Record<MomentKind, number> = {
  push: 0,
  deadline: 1,
  open: 2,
  slot: 3,
  close: 4,
  settle: 5,
};

const ms = (iso: string | null | undefined): number => (iso ? Date.parse(iso) : NaN);

/**
 * The moments of one session in time order (ties in the order push, deadline, open, slot,
 * close, settle). A time that does not parse drops its moment.
 *
 * `health` is optional: it gives the push time of a research arm whose decision block in the
 * day file has no `pushed_at`. The day file wins where both have a time.
 */
export function momentsOf(day: DayFile, health?: HealthFile | null): Moment[] {
  const out: Moment[] = [];
  const healthRow = health?.sessions.find((s) => s.session === day.session);

  for (const block of day.decisions) {
    let pushedAt = block.pushed_at;
    let onTime = block.on_time;
    if (!pushedAt && healthRow) {
      const h = healthRow.decisions.find((d) => d.arm === block.arm);
      if (h?.pushed_at) {
        pushedAt = h.pushed_at;
        onTime = h.on_time;
      }
    }
    const at = ms(pushedAt);
    if (Number.isFinite(at)) {
      out.push({
        kind: 'push',
        at,
        arm: block.arm,
        decision_arm: block.decision_arm,
        on_time: onTime,
        late: onTime === false,
      });
    }
  }

  out.push({ kind: 'deadline', at: ms(day.deadline) });
  out.push({ kind: 'open', at: ms(day.open_at), half_day: day.half_day });

  const settled = day.settled_at !== null;
  for (const slot of day.slots) {
    const arms: SlotArm[] = [];
    if (settled) {
      for (const r of day.results) {
        const fills = r.fills.filter((f) => f.slot_et === slot.slot_et);
        const misses = r.misses.filter((m) => m.slot_et === slot.slot_et);
        if (fills.length || misses.length) arms.push({ arm: r.arm, fills, misses, planned: [] });
      }
    } else {
      for (const block of day.decisions) {
        const planned = plannedAt(block, day.session, slot.slot_et);
        if (planned.length) arms.push({ arm: block.arm, fills: [], misses: [], planned });
      }
    }
    out.push({ kind: 'slot', at: ms(slot.at), slot: slot.slot_et, arms });
  }

  out.push({ kind: 'close', at: ms(day.close_at), half_day: day.half_day });
  const settledAt = ms(day.settled_at);
  if (Number.isFinite(settledAt)) out.push({ kind: 'settle', at: settledAt });

  return out
    .filter((m) => Number.isFinite(m.at))
    .sort((a, b) => a.at - b.at || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
}

/**
 * The planned orders of one decision block at one slot label.
 * A research arm: an `open_long` buys at its `entry_time_et`; a candidate sells at its
 * `exit_time_et` when its `exit_session` is this session, or when it is a `close` with no exit
 * session. A code arm: a line with a weight above 0 buys at its `entry_time_et`; a line with
 * weight 0 sells at its `exit_time_et` (or `entry_time_et`); another line sells at its
 * `exit_time_et` when its `exit_session` is this session.
 */
function plannedAt(
  block: DayFile['decisions'][number],
  session: string,
  slot: string,
): PlannedOrder[] {
  const out: PlannedOrder[] = [];
  for (const c of block.candidates ?? []) {
    if (c.action === 'open_long' && c.entry_time_et === slot) {
      out.push({ symbol: c.symbol, side: 'buy' });
    }
    const exits = c.exit_session === session || (c.exit_session === null && c.action === 'close');
    if (exits && c.exit_time_et === slot) out.push({ symbol: c.symbol, side: 'sell' });
  }
  for (const line of block.lines ?? []) {
    if (line.weight !== null && line.weight > 0 && line.entry_time_et === slot) {
      out.push({ symbol: line.symbol, side: 'buy' });
    }
    const sellAt =
      line.weight === 0
        ? (line.exit_time_et ?? line.entry_time_et)
        : line.exit_session === session
          ? line.exit_time_et
          : null;
    if (sellAt === slot) out.push({ symbol: line.symbol, side: 'sell' });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Story time

/** Moments closer than this to the first moment of a beat join that beat. */
export const MERGE_MS = 5000;
/** Story seconds for each real second of a gap, before the floor and the ceiling (1 h is 3 s). */
export const STORY_RATE = 1 / 1200;
/** The shortest and the longest story length of a gap between two beats, in seconds. */
export const GAP_FLOOR_S = 2.5;
export const GAP_CEIL_S = 5;
/** A gap between two beats that start with a push: shorter, so the evening does not drag. */
export const PUSH_GAP_FLOOR_S = 1.2;
export const PUSH_GAP_CEIL_S = 1.8;
/** The longest gap from a beat that starts with a push to the deadline (its floor is PUSH_GAP_FLOOR_S). */
export const PUSH_TO_DEADLINE_CEIL_S = 2.5;
/** The lead-in before the first moment: its story length and the real span it shows. */
export const LEAD_S = 1.5;
export const LEAD_MS = 30 * 60e3;
/** The tail after the settle: its story length and the real span it shows. */
export const TAIL_S = 3;
export const TAIL_MS = 60 * 60e3;

/** A moment on the scrubber. */
export interface StoryMark {
  /** Story second. */
  s: number;
  /** UTC ms. */
  at: number;
  /** Index of the beat: moments in one beat have the same number. */
  beat: number;
  label: string;
  moment: Moment;
}

/**
 * The story time of one session's replay. Both maps are piecewise linear, monotonic, and each
 * other's inverse inside [start, end] and [0, duration]. Outside, they hold at the ends.
 */
export interface Story {
  /** The moments, in time order (the input of storyOf). */
  readonly moments: readonly Moment[];
  /** One mark for each moment in the story's time, in time order. A live story leaves out the moments after endAt. */
  readonly marks: readonly StoryMark[];
  /** The length in story seconds. */
  readonly duration: number;
  /** The real time (UTC ms) at story second 0. */
  readonly start: number;
  /** The real time (UTC ms) at story second `duration`. */
  readonly end: number;
  /** True when the moments hold a settle. Then the story has a tail. */
  readonly settled: boolean;
  /** Story second of a real time. */
  toStory(t: number): number;
  /** Real time of a story second. */
  toTime(s: number): number;
}

/** A short text for a moment, for the scrubber. The pages format times themselves. */
export function labelOf(m: Moment): string {
  switch (m.kind) {
    case 'push':
      return `${m.arm} pushed${m.late ? ' late' : ''}`;
    case 'deadline':
      return 'Deadline';
    case 'open':
      return 'Open';
    case 'slot':
      return m.slot;
    case 'close':
      return 'Close';
    case 'settle':
      return 'Settled';
  }
}

/**
 * The story of a session's moments (in time order, as momentsOf gives them).
 *
 * Each distinct moment time is a knot. A gap of more than MERGE_MS from the start of the beat
 * gets the real gap times STORY_RATE, held between a floor and a ceiling by the kinds of the
 * two beats (the kind of a beat is the kind of its first moment): from a push to a push,
 * PUSH_GAP_FLOOR_S to PUSH_GAP_CEIL_S; from a push to the deadline, PUSH_GAP_FLOOR_S to
 * PUSH_TO_DEADLINE_CEIL_S; else GAP_FLOOR_S to GAP_CEIL_S. A gap inside a beat gets only the
 * rate, so a beat plays as one. A lead-in comes before the first moment.
 *
 * A settled session (a settle moment) ends with a tail after the settle. A session that is not
 * settled ends at its last moment, or at `endAt` (the present) when that is given: moments
 * after endAt are not in the story's time, and the gap to endAt gets the rate up to the ceiling
 * (no floor, so a live story grows smoothly). endAt has no effect on a settled session.
 * An empty list with no endAt gives a story of length 0 at time 0.
 */
export function storyOf(moments: readonly Moment[], endAt?: number): Story {
  const settled = moments.some((m) => m.kind === 'settle');
  const cutAt = !settled && endAt !== undefined && Number.isFinite(endAt) ? endAt : Infinity;
  const kt: number[] = [];
  const ks: number[] = [];
  // The newest knot.
  let lastT = -Infinity;
  let lastS = 0;
  const knot = (t: number, s: number): void => {
    kt.push(t);
    ks.push(s);
    lastT = t;
    lastS = s;
  };

  let beatStart = -Infinity;
  let beatKind: MomentKind | null = null;
  for (const m of moments) {
    if (m.at > cutAt) break;
    if (m.at <= lastT) continue;
    if (!kt.length) {
      knot(m.at - LEAD_MS, 0);
      knot(m.at, LEAD_S);
      beatStart = m.at;
      beatKind = m.kind;
      continue;
    }
    const rated = ((m.at - lastT) / 1000) * STORY_RATE;
    if (m.at - beatStart <= MERGE_MS) {
      knot(m.at, lastS + rated);
      continue;
    }
    let floor = GAP_FLOOR_S;
    let ceil = GAP_CEIL_S;
    if (beatKind === 'push' && m.kind === 'push') {
      floor = PUSH_GAP_FLOOR_S;
      ceil = PUSH_GAP_CEIL_S;
    } else if (beatKind === 'push' && m.kind === 'deadline') {
      floor = PUSH_GAP_FLOOR_S;
      ceil = PUSH_TO_DEADLINE_CEIL_S;
    }
    beatStart = m.at;
    beatKind = m.kind;
    knot(m.at, lastS + Math.min(ceil, Math.max(floor, rated)));
  }

  if (settled && kt.length) {
    knot(lastT + TAIL_MS, lastS + TAIL_S);
  } else if (cutAt < Infinity) {
    if (!kt.length) {
      knot(cutAt - LEAD_MS, 0);
      knot(cutAt, LEAD_S);
    } else if (cutAt > lastT) {
      knot(cutAt, lastS + Math.min(((cutAt - lastT) / 1000) * STORY_RATE, GAP_CEIL_S));
    }
  }
  if (!kt.length) knot(0, 0);

  const toStory = (t: number): number => interp(kt, ks, t);
  const toTime = (s: number): number => interp(ks, kt, s);

  const marks: StoryMark[] = [];
  let beat = -1;
  let markBeatStart = -Infinity;
  for (const m of moments) {
    if (m.at > cutAt) break;
    if (m.at - markBeatStart > MERGE_MS) {
      beat++;
      markBeatStart = m.at;
    }
    marks.push({ s: toStory(m.at), at: m.at, beat, label: labelOf(m), moment: m });
  }

  return {
    moments,
    marks,
    duration: lastS,
    start: kt[0] ?? 0,
    end: lastT,
    settled,
    toStory,
    toTime,
  };
}

/** Linear map through knots: xs and ys rise strictly. Holds at the ends. */
function interp(xs: readonly number[], ys: readonly number[], x: number): number {
  const n = xs.length;
  if (!(x > (xs[0] ?? 0))) return ys[0] ?? 0;
  if (x >= (xs[n - 1] ?? 0)) return ys[n - 1] ?? 0;
  let lo = 0;
  let hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if ((xs[mid] ?? 0) <= x) lo = mid;
    else hi = mid;
  }
  const x0 = xs[lo] ?? 0;
  const y0 = ys[lo] ?? 0;
  return y0 + ((x - x0) / ((xs[hi] ?? 0) - x0)) * ((ys[hi] ?? 0) - y0);
}
