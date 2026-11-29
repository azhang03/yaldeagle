// The session clock of the sky: live, or the replay of one session on story time. No DOM.
// readOptions reads the URL only when the page passes it or `location` exists.
// The moving parts are the shared clock in src/lib/clock.ts.
import { createClock, type Clock, type ClockTick } from '../../lib/clock';
import { etAt, type Story } from './story';

export type { ClockTick } from '../../lib/clock';

/** Story seconds for each wall second. */
export const SPEEDS = [1, 2, 4] as const;
export type Speed = (typeof SPEEDS)[number];

export interface SessionClockOptions {
  /** The session to replay, or null for live mode. */
  session: string | null;
  /** The start of the replay in UTC ms (from ?at), or null for the start of the story. */
  at: number | null;
  speed: Speed | null;
  paused: boolean;
}

/**
 * URL options:
 *   ?session=2026-11-27   start the replay of this session
 *   ?at=10:30             start at this New York time of the session (needs ?session)
 *   ?speed=1|2|4          the start speed
 *   ?paused               start paused
 * With no ?session the clock is live. The page loads the session's day file, builds its
 * story, and then calls startReplay with these options.
 */
export function readOptions(
  search: string = globalThis.location?.search ?? '',
): SessionClockOptions {
  const p = new URLSearchParams(search);
  const text = p.get('session') ?? '';
  const session =
    /^\d{4}-\d{2}-\d{2}$/.test(text) && Number.isFinite(Date.parse(text)) ? text : null;
  const atText = p.get('at') ?? '';
  const at = session && /^\d{1,2}:\d{2}$/.test(atText) ? etAt(session, atText) : NaN;
  const speed = SPEEDS.find((s) => s === Number(p.get('speed'))) ?? null;
  return { session, at: Number.isFinite(at) ? at : null, speed, paused: p.has('paused') };
}

/** How a replay starts. */
export interface ReplayStart {
  /** The start time in UTC ms; null or absent for the start of the story. */
  at?: number | null;
  speed?: Speed | null;
  paused?: boolean;
}

/**
 * The clock of the scene and the replay bar.
 *
 * Live: `t` is the wall clock, the speed is 1, and `s` is null. play, pause, setSpeed, seek,
 * seekTime, and step do nothing in live mode: the bar starts a replay first (startReplay).
 *
 * Replay: one session and a story second `s`. The clock moves `s` at the speed and stops at
 * the end of the story. `t` is the real time of `s` (story.toTime). A seek gives a jump on the
 * next tick, as the firm's clock does.
 */
export interface SessionClock {
  readonly live: boolean;
  /** The real time (UTC ms) that the scene shows. */
  readonly t: number;
  /** The story second of the replay. Null when live. */
  readonly s: number | null;
  /** The session of the replay. Null when live. */
  readonly session: string | null;
  /** The story of the replay. Null when live. */
  readonly story: Story | null;
  readonly speed: number;
  readonly playing: boolean;
  /** Moves the clock by dt wall seconds. `from` and `to` are real times (UTC ms). */
  tick(dt: number): ClockTick;
  /** Starts the replay of a session. */
  startReplay(session: string, story: Story, start?: ReplayStart): void;
  /**
   * Gives the replay a new story of the same session (it grew, or its day file loaded again).
   * The clock keeps its real time.
   */
  setStory(story: Story): void;
  /** Goes to a story second. */
  seek(s: number): void;
  /** Goes to a real time (UTC ms), for example the time of a moment. */
  seekTime(t: number): void;
  /** Jumps to the next (1) or the previous (-1) beat of the marks. */
  step(dir: 1 | -1): void;
  setSpeed(speed: Speed): void;
  play(): void;
  pause(): void;
  toggle(): void;
  /** Back to live. */
  goLive(): void;
  /** fn runs after each change of mode, speed, play state, or a seek. */
  onChange(fn: (clock: SessionClock) => void): () => void;
}

/** Makes the clock in live mode. `now` is the wall clock. */
export function createSessionClock(now: () => number = Date.now): SessionClock {
  const listeners = new Set<(clock: SessionClock) => void>();
  const unbounded = (): { start: number; end: number } => ({ start: -Infinity, end: Infinity });
  let replay: { session: string; story: Story } | null = null;
  let inner: Clock = createClock(unbounded, { t: null, speed: null, paused: false }, now);
  let unsubscribe = inner.onChange(() => emit());

  const use = (next: Clock): void => {
    unsubscribe();
    inner = next;
    unsubscribe = inner.onChange(() => emit());
  };
  /** The replay's position is the story time in ms, so the shared clock moves it at the speed. */
  const replayClock = (start: number, speed: number, paused: boolean): Clock =>
    createClock(
      () => ({ start: 0, end: (replay?.story.duration ?? 0) * 1000 }),
      { t: start * 1000, speed, paused },
      now,
    );

  const clock: SessionClock = {
    get live() {
      return replay === null;
    },
    get t() {
      return replay ? replay.story.toTime(inner.t / 1000) : inner.t;
    },
    get s() {
      return replay ? inner.t / 1000 : null;
    },
    get session() {
      return replay?.session ?? null;
    },
    get story() {
      return replay?.story ?? null;
    },
    get speed() {
      return inner.speed;
    },
    get playing() {
      return inner.playing;
    },
    tick(dt) {
      const step = inner.tick(dt);
      if (!replay) return step;
      const { story } = replay;
      return {
        from: story.toTime(step.from / 1000),
        to: story.toTime(step.to / 1000),
        jumped: step.jumped,
      };
    },
    startReplay(session, story, start = {}) {
      replay = { session, story };
      const s = start.at == null ? 0 : story.toStory(start.at);
      use(replayClock(s, start.speed ?? 1, start.paused ?? false));
      emit();
    },
    setStory(story) {
      if (!replay) return;
      const t = clock.t;
      replay = { session: replay.session, story };
      inner.seek(story.toStory(t) * 1000);
    },
    seek(s) {
      if (replay) inner.seek(s * 1000);
    },
    seekTime(t) {
      if (replay) inner.seek(replay.story.toStory(t) * 1000);
    },
    step(dir) {
      if (!replay) return;
      const s = inner.t / 1000;
      const { marks, duration } = replay.story;
      // A beat start this close counts as the current one.
      const near = 1e-3;
      let target = dir > 0 ? duration : 0;
      for (let i = 0; i < marks.length; i++) {
        const m = marks[i];
        if (!m || marks[i - 1]?.beat === m.beat) continue;
        if (dir > 0 && m.s > s + near) {
          target = m.s;
          break;
        }
        if (dir < 0 && m.s < s - near) target = m.s;
      }
      inner.seek(target * 1000);
    },
    setSpeed(speed) {
      if (replay) inner.setSpeed(speed);
    },
    play() {
      if (replay) inner.play();
    },
    pause() {
      if (replay) inner.pause();
    },
    toggle() {
      if (replay) inner.toggle();
    },
    goLive() {
      replay = null;
      use(createClock(unbounded, { t: null, speed: null, paused: false }, now));
      emit();
    },
    onChange(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
  function emit(): void {
    for (const fn of listeners) fn(clock);
  }
  return clock;
}
