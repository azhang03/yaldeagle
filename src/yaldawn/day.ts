// The director of the sky: it turns the model's scene state and the moments of the clock into
// calls on the scene. No Three.js and no DOM.
//
// plan() is pure: from the scene before, the scene now, and the moments between, it gives a list
// of calls as plain data, so the tests check it with a fake scene. createDirector() applies the
// calls to the real scene, with a short delay where an act must wait for another one.
import type { Figure } from './scene/cast';
import { figureFor } from './scene/cast';
import type { DayFile, LiveFile, Read } from './data/contract';
import { fmtET, fmtFracBp } from './data/format';
import { NIGHT_FROM_ET, type Phase, type Scene, type SessionInfo } from './data/model';
import { etAt, etDayOf, type Moment, type SlotMoment } from './data/story';

/** Who a call is for: a god, the eagle, the temple, or an arm (`arm:R`). */
export type Who = 'themis' | 'tyche' | 'eagle' | 'temple' | `arm:${string}`;

export type DayCall =
  | { op: 'phase'; phase: Phase; seconds: number }
  /** The sun clears the temple gable: dawn after the deadline. */
  | { op: 'rise'; on: boolean; seconds: number }
  | { op: 'roster'; arms: readonly string[] }
  | { op: 'flame'; on: boolean }
  | { op: 'glow'; arm: string; on: boolean }
  | { op: 'rest'; arm: string; on: boolean }
  /** `delay` in wall seconds. `instant` (in opts) sets the end state of the act at once. */
  | { op: 'play'; who: Who; act: string; opts?: Readonly<Record<string, unknown>>; delay?: number }
  /** A small label over a figure or the temple, for `hold` wall seconds. `short` is for a phone. */
  | { op: 'chip'; who: Who; text: string; hold: number; short?: string }
  /** A ring of light that runs out from the temple. */
  | { op: 'ring'; kind: 'deadline' | 'gong' }
  /** The quiet warm sun after a passed read. */
  | { op: 'glory'; on: boolean }
  /** The full light of a read that passed: the sun flares and a warm light floods the scene. */
  | { op: 'flare' }
  | { op: 'banner'; text: string };

export interface PlanOptions {
  /** A seek, a new session, or the first frame: set the state with no acts and no chips. */
  jumped: boolean;
  /** The seconds that the light takes to reach the state of a jump. 0: at once. */
  ease: number;
  /** Live mode (the full light plays only live). */
  live: boolean;
  /** Story seconds for each wall second (1 when live). */
  speed: number;
  /** The day file of the session in view, for the numbers of the settle. */
  day: DayFile | null;
}

/** The text of a chip: the full one, and a short one for a phone. */
export interface ChipText {
  full: string;
  short: string;
}

/** A chip holds this long at 1 and 2 times speed (wall seconds). */
export const CHIP_HOLD_S = 2.2;
/** The Pythia speaks this long before her scroll lands. */
const SPEAK_LEAD_S = 0.7;
const NONE: readonly DayCall[] = [];

const armWho = (arm: string): Who => `arm:${arm}`;

/** Adds a call to a list that starts as null, so a frame with no change makes nothing. */
function put(out: DayCall[] | null, c: DayCall): DayCall[] {
  if (!out) return [c];
  out.push(c);
  return out;
}

/** The scroll lies at an arm's feet while its decision is pushed and the session is open. */
const scrollOf = (s: Scene, i: number): boolean => {
  const a = s.arms[i];
  return !!a && a.sealed && s.t < s.session.close_at;
};

/** The sun clears the gable: dawn of the session in view, after its deadline. */
const riseOf = (s: Scene): boolean =>
  s.phase === 'dawn' && s.day_session === s.session.session && s.t >= s.session.deadline;

function glorious(s: Scene): boolean {
  for (const r of s.read.done) if (r.passed === true) return true;
  return false;
}

/** The weigh of Themis: R's t against the next read's threshold. */
const weighOpts = (s: Scene): Record<string, unknown> => ({
  t: s.read.t,
  threshold: s.read.next?.threshold ?? null,
});

function shareOf(s: Scene): number | null {
  for (const a of s.arms) if (a.arm === s.read.arm) return a.c_rand_p;
  return null;
}

function sameRoster(a: Scene, b: Scene): boolean {
  if (a.arms.length !== b.arms.length) return false;
  for (let i = 0; i < a.arms.length; i++) if (a.arms[i]?.arm !== b.arms[i]?.arm) return false;
  return true;
}

function inRoster(s: Scene, arm: string): boolean {
  for (const a of s.arms) if (a.arm === arm) return true;
  return false;
}

/** The text of a slot's chip for one arm: counts and up to three symbols, or the planned count. */
export function slotChip(arm: SlotMoment['arms'][number]): ChipText | null {
  if (arm.planned.length) {
    const n = arm.planned.length;
    const text = `Planned: ${n} ${n === 1 ? 'order' : 'orders'}`;
    return { full: text, short: text };
  }
  let buys = 0;
  let sells = 0;
  const symbols: string[] = [];
  for (const f of arm.fills) {
    if (f.side === 'sell') sells++;
    else buys++;
    if (symbols.length < 3 && !symbols.includes(f.symbol)) symbols.push(f.symbol);
  }
  const parts: string[] = [];
  if (buys) parts.push(`${buys} ${buys === 1 ? 'buy' : 'buys'}`);
  if (sells) parts.push(`${sells} ${sells === 1 ? 'sell' : 'sells'}`);
  const miss = arm.misses.length;
  if (miss) parts.push(`${miss} ${miss === 1 ? 'miss' : 'misses'}`);
  if (!parts.length) return null;
  const short = parts.join(', ');
  return { full: symbols.length ? `${short}: ${symbols.join(', ')}` : short, short };
}

/** The text of the settle chip: the day's two numbers, the hedged one first (the main number). */
export function settleChip(day: DayFile | null, arm: string): string | null {
  const r = day?.results.find((x) => x.arm === arm);
  if (!r) return null;
  return `hedged ${fmtFracBp(r.hedged_return)}, net ${fmtFracBp(r.net_return)}`;
}

/** The text of a read that is done, as a banner. Only the feed's own word. */
export function readBanner(r: Read): string {
  if (r.passed === true) return `The read of day ${r.day}: passed.`;
  if (r.passed === false) return `The read of day ${r.day}: not proved yet. No arm stops.`;
  return `The read of day ${r.day} is not in the record yet.`;
}

/**
 * The read whose date is before `today` (YYYY-MM-DD) and that the feed has not filled yet, or
 * null. The scene then says that the read is not in the record yet.
 */
export function pendingRead(reads: readonly Read[], today: string): Read | null {
  for (const r of reads) {
    if (r.date !== null && r.date < today && r.r_t === null && r.passed === null) return r;
  }
  return null;
}

/** The caption of the part of the story at the time t, for the replay bar. */
export function captionOf(t: number, info: SessionInfo): string {
  if (t < info.deadline) return 'The evening before: the arms seal their decisions';
  if (t < info.open_at) return '09:00 ET: the deadline. The books are closed';
  if (t < info.close_at) return 'The session: fills at the fixed times';
  return t >= info.settle_at
    ? 'After the close: the settle'
    : 'After the close: the settle comes later';
}

/**
 * The word after a session that is not settled, for the session picker: "next" before its
 * open, "open" while the market is open, "closed" after the close. Short, so they fit the picker.
 */
export function sessionWord(info: SessionInfo | null, now: number): string {
  if (!info || info.settled) return '';
  if (now < info.open_at) return 'next';
  if (now < info.close_at) return 'open';
  return 'closed';
}

/** The calls that set the whole state with no acts and no chips. */
function setAll(next: Scene, ease: number, out: DayCall[]): void {
  out.push({ op: 'roster', arms: next.arms.map((a) => a.arm) });
  out.push({ op: 'phase', phase: next.phase, seconds: ease });
  out.push({ op: 'rise', on: riseOf(next), seconds: ease });
  out.push({ op: 'flame', on: !next.stale });
  out.push({ op: 'glory', on: glorious(next) });
  for (let i = 0; i < next.arms.length; i++) {
    const a = next.arms[i]!;
    out.push({ op: 'glow', arm: a.arm, on: a.glow });
    out.push({ op: 'rest', arm: a.arm, on: next.phase === 'night' });
    out.push(
      scrollOf(next, i)
        ? { op: 'play', who: armWho(a.arm), act: 'seal', opts: { late: a.late, instant: true } }
        : { op: 'play', who: armWho(a.arm), act: 'unseal', opts: { instant: true } },
    );
  }
  out.push({
    op: 'play',
    who: 'themis',
    act: 'weigh',
    opts: { ...weighOpts(next), instant: true },
  });
  out.push({
    op: 'play',
    who: 'tyche',
    act: 'spin',
    opts: { share: shareOf(next), instant: true },
  });
}

/**
 * The calls on the scene from the state before (`prev`, null on the first frame), the state now,
 * and the moments that the clock passed between them. It allocates only when something changes.
 */
export function plan(
  prev: Scene | null,
  next: Scene,
  moments: readonly Moment[],
  opts: PlanOptions,
): readonly DayCall[] {
  if (!prev || opts.jumped) {
    const all: DayCall[] = [];
    setAll(next, opts.ease, all);
    return all;
  }
  let out: DayCall[] | null = null;
  const fast = opts.speed >= 4;
  const hold = fast ? CHIP_HOLD_S * 0.6 : CHIP_HOLD_S;
  // Live eases slowly; a replay's fast clock needs a short ease, or dawn comes after the deadline.
  const ease = opts.live ? 4 : 0.8 / Math.max(1, opts.speed);

  // ---------------------------------------------------------------- the state
  if (!sameRoster(prev, next)) out = put(out, { op: 'roster', arms: next.arms.map((a) => a.arm) });
  if (prev.phase !== next.phase) out = put(out, { op: 'phase', phase: next.phase, seconds: ease });
  if (riseOf(prev) !== riseOf(next))
    out = put(out, { op: 'rise', on: riseOf(next), seconds: ease });
  if (prev.stale !== next.stale) out = put(out, { op: 'flame', on: !next.stale });
  if (glorious(prev) !== glorious(next)) out = put(out, { op: 'glory', on: glorious(next) });

  const night = next.phase === 'night';
  const wasNight = prev.phase === 'night';
  let pushes = false;
  for (const m of moments) if (m.kind === 'push') pushes = true;
  // Index loops: this runs each frame of a replay, so it makes no iterators.
  for (let i = 0; i < next.arms.length; i++) {
    const a = next.arms[i]!;
    let j = prev.arms[i]?.arm === a.arm ? i : -1;
    for (let k = 0; j < 0 && k < prev.arms.length; k++) if (prev.arms[k]?.arm === a.arm) j = k;
    const b = j >= 0 ? prev.arms[j] : undefined;
    // A new arm: it arrives through the roster. Set its state at once.
    if (!b || b.glow !== a.glow) out = put(out, { op: 'glow', arm: a.arm, on: a.glow });
    if (!b || wasNight !== night) out = put(out, { op: 'rest', arm: a.arm, on: night });
    const had = j >= 0 && scrollOf(prev, j);
    const has = scrollOf(next, i);
    if (has && (!had || b?.late !== a.late)) {
      // The Pythia speaks before her own scroll lands.
      const speaks = !fast && a.arm === next.read.arm && pushes;
      out = put(out, {
        op: 'play',
        who: armWho(a.arm),
        act: 'seal',
        opts: { late: a.late },
        ...(speaks ? { delay: SPEAK_LEAD_S } : {}),
      });
    } else if (had && !has) out = put(out, { op: 'play', who: armWho(a.arm), act: 'unseal' });
  }

  let weighed = false;
  if (prev.read.t !== next.read.t || prev.read.next?.threshold !== next.read.next?.threshold) {
    out = put(out, { op: 'play', who: 'themis', act: 'weigh', opts: weighOpts(next) });
    weighed = true;
  }
  let spun = false;
  if (shareOf(prev) !== shareOf(next)) {
    out = put(out, { op: 'play', who: 'tyche', act: 'spin', opts: { share: shareOf(next) } });
    spun = true;
  }

  // ---------------------------------------------------------------- the moments
  for (const m of moments) {
    switch (m.kind) {
      case 'push': {
        if (!inRoster(next, m.arm)) break;
        if (fast) break;
        if (m.arm === next.read.arm)
          out = put(out, { op: 'play', who: armWho(m.arm), act: 'speak' });
        out = put(out, {
          op: 'chip',
          who: armWho(m.arm),
          text: m.late ? 'Late' : `Sealed ${fmtET(m.at)}`,
          hold,
        });
        break;
      }
      case 'deadline':
        out = put(out, { op: 'ring', kind: 'deadline' });
        out = put(out, {
          op: 'chip',
          who: 'temple',
          text: `${fmtET(m.at)}. The books are closed.`,
          hold,
        });
        break;
      case 'open':
        // The phase turns to day through the state.
        break;
      case 'slot': {
        out = put(out, { op: 'ring', kind: 'gong' });
        if (!fast) out = put(out, { op: 'chip', who: 'temple', text: fmtET(m.at), hold });
        const lamp = m.slot === '15:58';
        for (const sa of m.arms) {
          if (!inRoster(next, sa.arm)) continue;
          const lamps = lamp && figureFor(sa.arm) === 'hesperus';
          out = put(out, { op: 'play', who: armWho(sa.arm), act: lamps ? 'light' : 'order' });
          const text = slotChip(sa);
          if (text)
            out = put(out, {
              op: 'chip',
              who: armWho(sa.arm),
              text: text.full,
              short: text.short,
              hold,
            });
        }
        if (lamp) {
          for (const a of next.arms) {
            if (figureFor(a.arm) !== 'hesperus') continue;
            let acted = false;
            for (const x of m.arms) if (x.arm === a.arm) acted = true;
            if (!acted) out = put(out, { op: 'play', who: armWho(a.arm), act: 'light' });
          }
        }
        break;
      }
      case 'close':
        // The light turns to dusk and the scrolls go through the state. Hesperus dims his lamp.
        for (const a of next.arms) {
          if (figureFor(a.arm) === 'hesperus')
            out = put(out, { op: 'play', who: armWho(a.arm), act: 'dim' });
        }
        break;
      case 'settle': {
        out = put(out, {
          op: 'play',
          who: 'eagle',
          act: 'loop',
          opts: { radius: 1.6, height: 1.4, seconds: fast ? 2.2 : 3.2 },
        });
        if (!weighed)
          out = put(out, { op: 'play', who: 'themis', act: 'weigh', opts: weighOpts(next) });
        if (!spun)
          out = put(out, { op: 'play', who: 'tyche', act: 'spin', opts: { share: shareOf(next) } });
        weighed = spun = true;
        for (const a of next.arms) {
          const text = settleChip(opts.day, a.arm);
          if (text) out = put(out, { op: 'chip', who: armWho(a.arm), text, hold: hold * 1.4 });
        }
        break;
      }
    }
  }

  // ---------------------------------------------------------------- a read that is done
  for (const r of next.read.done) {
    // A read is new when it was not done, or when a later build filled its word.
    let seen = false;
    for (const x of prev.read.done) if (x.day === r.day && x.passed === r.passed) seen = true;
    if (seen) continue;
    out = put(out, { op: 'banner', text: readBanner(r) });
    if (r.passed === true) {
      if (opts.live) out = put(out, { op: 'flare' });
      out = put(out, { op: 'play', who: 'eagle', act: 'look' });
    }
    if (r.passed !== null && !weighed) {
      out = put(out, { op: 'play', who: 'themis', act: 'weigh', opts: weighOpts(next) });
      weighed = true;
    }
  }
  return out ?? NONE;
}

// -------------------------------------------------------------------------------------------
// The session in view

/**
 * The session in view in live mode at the wall time `now`:
 * - the newest session up to today that is not settled;
 * - else, after today's settle, the next session once it has a day file (its pushes come in the
 *   evening), or today's session until its night;
 * - else the next session of the calendar that has not closed.
 */
export function liveSession(live: LiveFile, now: number): string {
  const today = etDayOf(now);
  let open: string | null = null;
  for (const row of live.sessions) {
    if (!row.settled && row.session <= today && (open === null || row.session > open))
      open = row.session;
  }
  if (open) return open;
  const todayRow = live.sessions.find((r) => r.session === today);
  let next: string | null = null;
  for (const c of live.calendar) {
    if (c.session > today && (next === null || c.session < next)) next = c.session;
  }
  for (const r of live.sessions) {
    if (r.session > today && (next === null || r.session < next)) next = r.session;
  }
  if (todayRow?.settled) {
    const nextRow = next ? live.sessions.find((r) => r.session === next) : undefined;
    if (nextRow?.day_file) return nextRow.session;
    if (now < etAt(today, NIGHT_FROM_ET)) return today;
  } else {
    const c = live.calendar.find((r) => r.session === today);
    if (c && !(now >= Date.parse(c.close_at))) return today;
  }
  return next ?? live.next_session;
}

/** The session before `session` in the feed's list, or null. */
export function sessionBefore(live: LiveFile, session: string): string | null {
  let best: string | null = null;
  for (const row of live.sessions) {
    if (row.session < session && (best === null || row.session > best)) best = row.session;
  }
  return best;
}

// -------------------------------------------------------------------------------------------
// The runner

/** What the director drives: the scene's API of F2 and the few parts that F5 adds. */
export interface DayTarget {
  setRoster(arms: readonly string[]): void;
  setPhase(phase: Phase, seconds: number): void;
  setRise(on: boolean, seconds: number): void;
  setFlame(on: boolean): void;
  setGlory(on: boolean): void;
  flare(): void;
  figure(arm: string): Figure | null;
  themis(): Figure;
  tyche(): Figure;
  eagle(): Figure;
  ring(kind: 'deadline' | 'gong'): void;
  chip(who: Who, text: string, hold: number, short?: string): void;
  banner(text: string): void;
}

export interface Director {
  /** Applies the calls. */
  run(calls: readonly DayCall[]): void;
  /** Steps the calls that wait (dt in wall seconds). */
  step(dt: number): void;
  /** Drops the calls that wait (after a jump). */
  clear(): void;
}

export function createDirector(target: DayTarget): Director {
  /** The calls that wait, with their time left. The arrays only grow. */
  const waiting: (DayCall | null)[] = [];
  const left: number[] = [];

  const figureOf = (who: Who): Figure | null => {
    if (who === 'themis') return target.themis();
    if (who === 'tyche') return target.tyche();
    if (who === 'eagle') return target.eagle();
    if (who === 'temple') return null;
    return target.figure(who.slice(4));
  };

  function apply(c: DayCall): void {
    switch (c.op) {
      case 'phase':
        target.setPhase(c.phase, c.seconds);
        break;
      case 'rise':
        target.setRise(c.on, c.seconds);
        break;
      case 'roster':
        target.setRoster(c.arms);
        break;
      case 'flame':
        target.setFlame(c.on);
        break;
      case 'glow':
        target.figure(c.arm)?.setGlow(c.on);
        break;
      case 'rest':
        target.figure(c.arm)?.setRest(c.on);
        break;
      case 'play':
        figureOf(c.who)?.play(c.act, c.opts);
        break;
      case 'chip':
        target.chip(c.who, c.text, c.hold, c.short);
        break;
      case 'ring':
        target.ring(c.kind);
        break;
      case 'glory':
        target.setGlory(c.on);
        break;
      case 'flare':
        target.flare();
        break;
      case 'banner':
        target.banner(c.text);
        break;
    }
  }

  return {
    run(calls) {
      for (const c of calls) {
        const delay = c.op === 'play' ? (c.delay ?? 0) : 0;
        if (delay <= 0) {
          apply(c);
          continue;
        }
        let i = waiting.indexOf(null);
        if (i < 0) i = waiting.push(null) - 1;
        waiting[i] = c;
        left[i] = delay;
      }
    },
    step(dt) {
      for (let i = 0; i < waiting.length; i++) {
        const c = waiting[i];
        if (!c) continue;
        left[i] = (left[i] ?? 0) - dt;
        if ((left[i] ?? 0) <= 0) {
          waiting[i] = null;
          apply(c);
        }
      }
    },
    clear() {
      waiting.fill(null);
    },
  };
}
