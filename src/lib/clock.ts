// A clock that holds a shown position and moves it with the wall time at a speed. No DOM.
// The firm's replay clock and the sky's session clock build on it. The position is a number
// in ms: a UTC time for the firm, a story time for the sky's replay.

/** In live mode, a step longer than this (and longer than twice the frame time) is a jump. */
const LONG_STEP_MS = 5000;

export interface ClockStart {
  /** The start position, or null for live mode. */
  t: number | null;
  speed: number | null;
  paused: boolean;
}

export interface ClockTick {
  from: number;
  to: number;
  /** The first tick after a seek: set the state at `to` and play no motion. */
  jumped: boolean;
}

export interface Clock {
  readonly t: number;
  readonly speed: number;
  readonly playing: boolean;
  /** True while the clock follows the wall clock. A seek or a speed change ends it. */
  readonly live: boolean;
  tick(dt: number): ClockTick;
  seek(t: number): void;
  setSpeed(speed: number): void;
  play(): void;
  pause(): void;
  toggle(): void;
  /** Back to live: the position of `liveAt`, at 1x. */
  goLive(): void;
  /** fn runs after each change of speed, play state, live state, or a seek. */
  onChange(fn: (clock: Clock) => void): () => void;
}

/**
 * Makes the clock. `bounds` gives the positions the clock can show (they can grow).
 * In live mode each tick sets t to `liveAt()`, kept inside the bounds.
 * In replay each tick moves t by dt seconds times the speed (in ms) and stops at the end.
 */
export function createClock(
  bounds: () => { start: number; end: number },
  opts: ClockStart,
  liveAt: () => number,
): Clock {
  const clampT = (x: number): number => {
    const b = bounds();
    return Math.min(b.end, Math.max(b.start, x));
  };
  const listeners = new Set<(clock: Clock) => void>();
  let t = clampT(opts.t ?? liveAt());
  let speed: number = opts.speed ?? 1;
  let playing = !opts.paused;
  let live = opts.t == null && (opts.speed == null || opts.speed === 1);
  let jumped = true;

  const clock: Clock = {
    get t() {
      return t;
    },
    get speed() {
      return speed;
    },
    get playing() {
      return playing;
    },
    get live() {
      return live;
    },
    tick(dt) {
      const from = t;
      const wasJump = jumped;
      jumped = false;
      if (live && playing) {
        t = clampT(liveAt());
        // A long step (a hidden tab, or a stale feed that caught up) is a jump: the page sets
        // the state at t and plays no motion for the skipped span.
        if (!wasJump && t - from > Math.max(LONG_STEP_MS, dt * 2000)) {
          return { from: t, to: t, jumped: true };
        }
      } else if (playing && !wasJump) {
        t = clampT(t + dt * 1000 * speed);
        if (t >= bounds().end) {
          playing = false;
          emit();
        }
      }
      return { from: wasJump ? t : from, to: t, jumped: wasJump };
    },
    seek(x) {
      t = clampT(x);
      jumped = true;
      live = false;
      emit();
    },
    setSpeed(s) {
      speed = s;
      live = false;
      emit();
    },
    play() {
      if (t >= bounds().end) clock.seek(bounds().start);
      playing = true;
      emit();
    },
    pause() {
      playing = false;
      live = false;
      emit();
    },
    toggle() {
      if (playing) clock.pause();
      else clock.play();
    },
    goLive() {
      t = clampT(liveAt());
      speed = 1;
      playing = true;
      jumped = true;
      live = true;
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
