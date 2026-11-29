// The state of the sky scene at a time, and the moments between two times. No DOM and no
// Three.js.
//
// The brief's rule: the page computes no new statistic. This module only picks the feed's own
// numbers as of a time, and adds running totals of the feed's daily series. It never computes
// a mean, a t, or a pass.
import type { ArmDay, ArmFile, DayFile, LiveFile, Read } from './contract';
import { addDays, etAt, etDayOf, type Moment, type Story } from './story';

/**
 * The light follows the New York clock on a day with a session (a half day too): night before
 * DAWN_FROM_ET, dawn to the open, day to DUSK_FROM_ET (the market can close early, the sun does
 * not), dusk to NIGHT_FROM_ET, then night. A day with no session is night all day.
 */
export const DAWN_FROM_ET = '08:00';
export const DUSK_FROM_ET = '16:00';
export const NIGHT_FROM_ET = '18:30';
/**
 * A session that is not settled in the feed makes the scene stale this long after 16:00 ET of
 * its day (or after its close, when that is later). The daily run starts at 16:30 ET on a half
 * day too, and its upload can come at 19:30 ET, so the count does not start at an early close.
 */
export const STALE_AFTER_MS = 5.5 * 3600e3;
/**
 * The book value of each arm on its first day, in USD (the brief). Condition 2 of the read is
 * the change of the cash check arm's book from this value, as live.read.cash_check_net_usd.
 */
export const OPENING_NAV_USD = 1000;

/**
 * What sceneAt reads. The arm files and the day files can be partial: a missing file gives
 * null numbers or times from the calendar, never an error.
 */
export interface SceneInput {
  live: LiveFile;
  /** The arm files that are loaded, by arm name. */
  arms: Readonly<Record<string, ArmFile>>;
  /** The session in view (YYYY-MM-DD). Its day file can be missing. */
  session: string;
  /**
   * The day files that are loaded: the session in view and the next session when they exist.
   * The day file of the session before is welcome too: it makes the evening exact (see
   * SessionInfo.settle_at).
   */
  days: readonly DayFile[];
}

/** Where the times of a session come from. */
export type TimesSource =
  /** Its day file. */
  | 'day'
  /** A row of live.calendar[]. */
  | 'calendar'
  /** A row of live.sessions[] with no day file: 09:00, 09:30, and 16:00 ET by Intl. */
  | 'list'
  /** No source knows the date: the same Intl times, and it is not a session. */
  | 'none';

/**
 * The times of one session, in UTC ms. A feed time that does not parse gives the Intl default
 * time (09:00, 09:30, or 16:00 ET); a settled_at that does not parse counts as not settled.
 */
export interface SessionInfo {
  session: string;
  source: TimesSource;
  /** 09:00 ET of the session. */
  deadline: number;
  open_at: number;
  close_at: number;
  /** Null when no source says (a session from live.sessions[] with no day file). */
  half_day: boolean | null;
  /** The feed says the session is settled. */
  settled: boolean;
  /** The day file's settled_at. Null with no day file or before the settle. */
  settled_at: number | null;
  /**
   * The time from which the scene counts the session as settled: settled_at, or for a settled
   * session with no day file the end of its New York day (the scene does not show a number
   * before it can exist). Infinity for a session that is not settled.
   */
  settle_at: number;
}

/** The light of the scene. The times are in the doc of DAWN_FROM_ET. */
export type Phase = 'night' | 'dawn' | 'day' | 'dusk';

/** One arm of the roster at a time. */
export interface ArmState {
  arm: string;
  /** `research`, `code`, or null for an arm that the feed's code does not know. */
  built_by: string | null;
  /** A decision of this arm for the session in view is pushed at t. */
  sealed: boolean;
  /** Sealed, and the feed says the push was not on time. */
  late: boolean;
  /** The newest session that is settled at t and has a row in the arm file. Null before. */
  as_of: string | null;
  /** The numbers of the `as_of` row of the arm file. Null before the first row. */
  scored_days: number | null;
  mean_bp: number | null;
  t: number | null;
  c_rand_p: number | null;
  nav: number | null;
  /**
   * The running total of the arm's daily `hedged_return` (a fraction) through `as_of`. A day
   * with a null return adds nothing. Null before the first row.
   */
  total_hedged: number | null;
  /** total_hedged > 0: the faint glow. */
  glow: boolean;
}

/** The read card at a time. */
export interface ReadState {
  /** R, from live.read.arm. */
  arm: string;
  /** R's scored days and t as of t (its ArmState numbers). */
  scored_days: number | null;
  t: number | null;
  /** The first read of live.reads[] with a day above R's scored days. Null after the last. */
  next: Read | null;
  /** R20, from live.read.cash_check_arm. */
  cash_check_arm: string;
  /**
   * The book value (USD) of the cash check arm as of t: the newest `nav` of its day rows at or
   * before the newest session settled at t. For the feed's own `cash_check_session` it is
   * live.read.cash_check_nav. Null with no such row.
   */
  cash_check_nav: number | null;
  /** cash_check_nav less OPENING_NAV_USD (live.read.cash_check_net_usd for that session). */
  cash_check_net_usd: number | null;
  /**
   * The reads that are done at t: the feed has the read (`r_t` or `passed` is not null) and
   * R's scored days as of t reach its day. `passed` is the feed's word, as it is.
   */
  done: readonly Read[];
}

/** What the scene shows at the time t. Plain data. */
export interface Scene {
  t: number;
  phase: Phase;
  /** The session of the New York day of t, or null on a day with no session. */
  day_session: string | null;
  /** The session in view. */
  session: SessionInfo;
  /** The session in view is settled at t. */
  settled: boolean;
  /** The arms of the roster at t, in page order. */
  arms: ArmState[];
  read: ReadState;
  /** A session closed more than STALE_AFTER_MS ago (by the wall clock) and is not settled. */
  stale: boolean;
}

/** The index of one input. Build it once; call sceneAt each frame. */
export interface PreparedScene {
  readonly input: SceneInput;
  /** The session in view. */
  readonly session: SessionInfo;
  /** The times of a date, or null when no source names it as a session. */
  sessionOf(date: string): SessionInfo | null;
  /**
   * The scene at the time t (UTC ms). `now` is the wall clock: only `stale` reads it.
   * The cost is a few binary searches; it does not depend on the length of the record.
   */
  sceneAt(t: number, now?: number): Scene;
}

interface ArmIndex {
  arm: string;
  built_by: string | null;
  /** The arm joins the roster here. */
  joinAt: number;
  sealAt: number;
  late: boolean;
  rows: ArmDay[];
  /** settle_at of each row, never falling. */
  settle: number[];
  /** Running totals of `hedged_return` through each row. */
  hedged: number[];
  /** The newest non-null `nav` at or before each row. */
  nav: (number | null)[];
}

const ms = (iso: string | null | undefined): number => (iso ? Date.parse(iso) : NaN);

/** Builds the index of one input. */
export function prepare(input: SceneInput): PreparedScene {
  const { live } = input;
  const sessions = new Map<string, SessionInfo>();
  const listed = new Map(live.sessions.map((row) => [row.session, row.settled]));

  const fallback = (session: string, source: TimesSource): SessionInfo => {
    const settled = listed.get(session) ?? false;
    return {
      session,
      source,
      deadline: etAt(session, '09:00'),
      open_at: etAt(session, '09:30'),
      close_at: etAt(session, '16:00'),
      half_day: null,
      settled,
      settled_at: null,
      settle_at: settled ? etAt(addDays(session, 1), '00:00') : Infinity,
    };
  };

  for (const row of live.sessions) sessions.set(row.session, fallback(row.session, 'list'));
  const nd = live.arms.find((a) => a.next_decision.session === live.next_session)?.next_decision;
  // A feed time that does not parse keeps the Intl default time of the fallback.
  const timeOr = (iso: string | null | undefined, otherwise: number): number => {
    const t = ms(iso);
    return Number.isFinite(t) ? t : otherwise;
  };
  for (const row of live.calendar) {
    const info = fallback(row.session, 'calendar');
    if (row.session === nd?.session) info.deadline = timeOr(nd.deadline, info.deadline);
    info.open_at = timeOr(row.open_at, info.open_at);
    info.close_at = timeOr(row.close_at, info.close_at);
    info.half_day = row.half_day;
    sessions.set(row.session, info);
  }
  for (const day of input.days) {
    const info = fallback(day.session, 'day');
    const settledAt = ms(day.settled_at);
    const settled = Number.isFinite(settledAt);
    info.deadline = timeOr(day.deadline, info.deadline);
    info.open_at = timeOr(day.open_at, info.open_at);
    info.close_at = timeOr(day.close_at, info.close_at);
    info.half_day = day.half_day;
    info.settled = settled;
    info.settled_at = settled ? settledAt : null;
    info.settle_at = settled ? settledAt : Infinity;
    sessions.set(day.session, info);
  }

  // A later session never counts as settled before an earlier one.
  const dates = [...sessions.keys()].sort();
  let floor = -Infinity;
  for (const date of dates) {
    const info = sessions.get(date);
    if (!info) continue;
    if (info.settle_at < floor) info.settle_at = floor;
    floor = Math.max(floor, info.settle_at);
  }
  const settleOf = (session: string): number =>
    sessions.get(session)?.settle_at ?? etAt(addDays(session, 1), '00:00');

  let staleAfter = Infinity;
  for (const info of sessions.values()) {
    if (!info.settled && info.source !== 'list') {
      const from = Math.max(info.close_at, etAt(info.session, DUSK_FROM_ET));
      staleAfter = Math.min(staleAfter, from + STALE_AFTER_MS);
    }
  }

  const view = sessions.get(input.session) ?? fallback(input.session, 'none');
  const viewDay = input.days.find((d) => d.session === input.session) ?? null;

  // The roster: the arms of live.json in page order, then arms that only a day file names.
  const names: string[] = live.arms.map((a) => a.arm);
  for (const day of input.days) {
    for (const block of day.decisions) if (!names.includes(block.arm)) names.push(block.arm);
  }

  const arms: ArmIndex[] = names.map((arm) => {
    const liveRow = live.arms.find((a) => a.arm === arm);
    const file = input.arms[arm];
    let joinAt = Infinity;
    const first = file?.first_scored_day ?? liveRow?.first_scored_day ?? null;
    if (first) joinAt = etAt(first, '00:00');
    const pushed = ms(liveRow?.next_decision.pushed_at);
    if (pushed < joinAt) joinAt = pushed;
    let builtBy = file?.built_by ?? liveRow?.built_by ?? null;
    for (const day of input.days) {
      for (const block of day.decisions) {
        if (block.arm !== arm) continue;
        builtBy ??= block.built_by;
        const at = ms(block.pushed_at);
        if (at < joinAt) joinAt = at;
      }
    }

    let sealAt = Infinity;
    let late = false;
    const block = viewDay?.decisions.find((b) => b.arm === arm);
    if (block) {
      sealAt = ms(block.pushed_at);
      late = block.on_time === false;
    } else if (liveRow?.next_decision.session === input.session) {
      sealAt = ms(liveRow.next_decision.pushed_at);
      late = liveRow.next_decision.on_time === false;
    }
    if (Number.isNaN(sealAt)) sealAt = Infinity;

    const rows = [...(file?.days ?? [])].sort((a, b) => (a.session < b.session ? -1 : 1));
    const settle: number[] = [];
    const hedged: number[] = [];
    const nav: (number | null)[] = [];
    let sumH = 0;
    let lastNav: number | null = null;
    let top = -Infinity;
    for (const row of rows) {
      top = Math.max(top, settleOf(row.session));
      settle.push(top);
      // Round to the feed's 8 digits, so float error never lights the glow for a zero total.
      sumH = Math.round((sumH + (row.hedged_return ?? 0)) * 1e8) / 1e8;
      hedged.push(sumH);
      lastNav = row.nav ?? lastNav;
      nav.push(lastNav);
    }
    return { arm, built_by: builtBy, joinAt, sealAt, late, rows, settle, hedged, nav };
  });

  const readArm = arms.find((a) => a.arm === live.read.arm);
  const cashArm = arms.find((a) => a.arm === live.read.cash_check_arm);
  const reads = [...live.reads].sort((a, b) => a.day - b.day);
  const feedDone = reads.filter((r) => r.r_t !== null || r.passed !== null);
  // doneLists[k] holds the first k reads that the feed has done, so sceneAt allocates no list.
  const doneLists = feedDone.map((_, k) => feedDone.slice(0, k));
  doneLists.push(feedDone);

  // The New York day of the last call and its light times, so most calls skip Intl.
  let dayFrom = NaN;
  let dayTo = NaN;
  let dawnAt = NaN;
  let duskAt = NaN;
  let nightAt = NaN;
  let dayInfo: SessionInfo | null = null;
  const sessionOfTime = (t: number): SessionInfo | null => {
    if (!Number.isFinite(t)) return null;
    if (!(t >= dayFrom && t < dayTo)) {
      const date = etDayOf(t);
      dayFrom = etAt(date, '00:00');
      dayTo = etAt(addDays(date, 1), '00:00');
      dawnAt = etAt(date, DAWN_FROM_ET);
      duskAt = etAt(date, DUSK_FROM_ET);
      nightAt = etAt(date, NIGHT_FROM_ET);
      dayInfo = sessions.get(date) ?? null;
    }
    return dayInfo;
  };

  const rowIndex = (a: ArmIndex, t: number): number => {
    // The count of rows settled at t.
    let lo = 0;
    let hi = a.settle.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((a.settle[mid] ?? Infinity) <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo - 1;
  };

  const armState = (a: ArmIndex, t: number): ArmState => {
    const sealed = a.sealAt <= t;
    const i = rowIndex(a, t);
    const row = a.rows[i];
    const total = row ? (a.hedged[i] ?? null) : null;
    return {
      arm: a.arm,
      built_by: a.built_by,
      sealed,
      late: sealed && a.late,
      as_of: row?.session ?? null,
      scored_days: row?.scored_days ?? null,
      mean_bp: row?.mean_bp ?? null,
      t: row?.t ?? null,
      c_rand_p: row?.c_rand_p ?? null,
      nav: row?.nav ?? null,
      total_hedged: total,
      glow: total !== null && total > 0,
    };
  };

  return {
    input,
    session: view,
    sessionOf: (date) => sessions.get(date) ?? null,
    sceneAt(t, now = Date.now()) {
      const info = sessionOfTime(t);
      let phase: Phase = 'night';
      if (info && t >= dawnAt && t < nightAt) {
        if (t < info.open_at) phase = 'dawn';
        else if (t < duskAt) phase = 'day';
        else phase = 'dusk';
      }

      const roster: ArmState[] = [];
      let rState: ArmState | null = null;
      for (const a of arms) {
        if (a.joinAt > t) continue;
        const s = armState(a, t);
        roster.push(s);
        if (a === readArm) rState = s;
      }
      if (!rState && readArm) rState = armState(readArm, t);

      const sd = rState?.scored_days ?? 0;
      let k = 0;
      while (k < feedDone.length && (feedDone[k]?.day ?? Infinity) <= sd) k++;
      let cashNav: number | null = null;
      let cashNetUsd: number | null = null;
      if (cashArm) {
        const i = rowIndex(cashArm, t);
        const feed = live.read;
        if (
          i >= 0 &&
          cashArm.rows[i]?.session === feed.cash_check_session &&
          feed.cash_check_nav !== null
        ) {
          // The newest settled session: the feed's own numbers.
          cashNav = feed.cash_check_nav;
          cashNetUsd = feed.cash_check_net_usd;
        } else if (i >= 0) {
          cashNav = cashArm.nav[i] ?? null;
          // Book values have 2 digits in the feed; the difference keeps them.
          cashNetUsd =
            cashNav === null ? null : Math.round((cashNav - OPENING_NAV_USD) * 100) / 100;
        }
      }

      return {
        t,
        phase,
        day_session: info?.session ?? null,
        session: view,
        settled: view.settle_at <= t,
        arms: roster,
        read: {
          arm: live.read.arm,
          scored_days: rState?.scored_days ?? null,
          t: rState?.t ?? null,
          next: reads.find((r) => r.day > sd) ?? null,
          cash_check_arm: live.read.cash_check_arm,
          cash_check_nav: cashNav,
          cash_check_net_usd: cashNetUsd,
          done: doneLists[k] ?? feedDone,
        },
        stale: now > staleAfter,
      };
    },
  };
}

const NONE: readonly Moment[] = [];

/** The moments of the story in (t0, t1], in time order. For the acts of each frame. */
export function momentsBetween(story: Story, t0: number, t1: number): readonly Moment[] {
  const list = story.moments;
  const first = (t: number): number => {
    // The index of the first moment after t.
    let lo = 0;
    let hi = list.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if ((list[mid]?.at ?? Infinity) <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  };
  if (!(t1 > t0)) return NONE;
  const i = first(t0);
  const j = first(t1);
  return i < j ? list.slice(i, j) : NONE;
}
