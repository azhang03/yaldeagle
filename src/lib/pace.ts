// Frame pacing. On a fast screen the stages draw only each n-th refresh, so the frame rate
// stays near the target and the frames stay evenly spaced. The draw decision goes by time:
// when a drawn frame makes the next refresh come late, the pacer does not throw away one more
// refresh. The refresh time comes only from ticks after a tick that did not draw, so the late
// refreshes after a draw do not change it. No DOM, so Vitest runs it in Node.

export interface Pacer {
  /** True when this animation frame draws. `now` is the frame time in ms (the argument of requestAnimationFrame). */
  tick(now: number): boolean;
  /** Forgets the measured frame times and the last draw, after a pause. Keeps the divisor. The next tick draws. */
  reset(): void;
}

/** The count of refresh times that give the median. */
const RING = 21;
/** The count of ticks in a row with the same divisor before the divisor changes. */
const SETTLE = 30;
/**
 * The margin of the divisor, as a share of the rate. A screen of 117 Hz or more gives a
 * divisor of 2 for a target of 60, so 119.88 Hz does too. A share keeps the same margin
 * at 360 Hz, where a fixed margin is too small for the jitter of the frame times.
 */
const MARGIN = 1.025;
/** A smaller divisor needs a rate under this share of the divisor. */
const BAND = 0.95;

export function createPacer(targetFps = 60): Pacer {
  const ring = new Float64Array(RING);
  /** The median takes its sort here, so a tick makes no new array. */
  const scratch = new Float64Array(RING);
  let filled = 0;
  let head = 0;
  let last: number | undefined;
  /** The divisor: the pacer draws each n-th refresh. */
  let n = 1;
  /** The last median refresh time (ms), 0 before the ring is full. */
  let period = 0;
  let lastDraw: number | undefined;
  /** The tick before drew, so this delta can hold a late refresh. */
  let drewLast = false;
  let candidate = 0;
  let run = 0;

  function median(): number {
    scratch.set(ring);
    scratch.sort();
    return scratch[RING >> 1] ?? 0;
  }

  return {
    tick(now) {
      if (last !== undefined) {
        const delta = now - last;
        // A delta out of this range comes from a pause or a duplicate frame. With a divisor
        // above 1, a delta after a draw can hold a late refresh.
        if (delta >= 1 && delta <= 100 && (n === 1 || !drewLast)) {
          ring[head] = delta;
          head = (head + 1) % RING;
          if (filled < RING) filled++;
        }
      }
      last = now;
      if (filled === RING) {
        period = median();
        const rate = (1000 / period / targetFps) * MARGIN;
        let next = Math.max(1, Math.floor(rate));
        // A smaller divisor needs a clear drop of the rate, so the jitter of the median does
        // not lower it.
        if (next < n && rate >= n * BAND) next = n;
        run = next === candidate ? run + 1 : 1;
        candidate = next;
        if (run >= SETTLE && candidate !== n) n = candidate;
      }
      // Half a refresh of margin absorbs the jitter of the frame times.
      const draw = n === 1 || lastDraw === undefined || now - lastDraw >= (n - 0.5) * period;
      if (draw) lastDraw = now;
      drewLast = draw;
      return draw;
    },
    reset() {
      last = undefined;
      filled = 0;
      head = 0;
      run = 0;
      candidate = 0;
      lastDraw = undefined;
      drewLast = false;
    },
  };
}
