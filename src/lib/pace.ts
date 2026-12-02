// Frame pacing. On a fast screen the stages draw only each n-th refresh, so the frame rate
// stays near the target and the frames stay evenly spaced. No DOM, so Vitest runs it in Node.

export interface Pacer {
  /** True when this animation frame draws. `now` is the frame time in ms (the argument of requestAnimationFrame). */
  tick(now: number): boolean;
  /** Forgets the measured frame times, after a pause. The next tick draws. */
  reset(): void;
}

/** The count of refresh times that give the median. */
const RING = 21;
/** The count of ticks in a row with the same divisor before the divisor changes. */
const SETTLE = 30;

export function createPacer(targetFps = 60): Pacer {
  const ring: number[] = [];
  let head = 0;
  let last: number | undefined;
  let n = 1;
  let count = 0;
  let candidate = 0;
  let run = 0;

  function median(): number {
    const sorted = [...ring].sort((a, b) => a - b);
    return sorted[RING >> 1] ?? 0;
  }

  return {
    tick(now) {
      if (last !== undefined) {
        const delta = now - last;
        // A delta out of this range comes from a pause or a duplicate frame.
        if (delta >= 1 && delta <= 100) {
          if (ring.length < RING) ring.push(delta);
          else ring[head] = delta;
          head = (head + 1) % RING;
        }
      }
      last = now;
      if (ring.length === RING) {
        const next = Math.max(1, Math.floor(1000 / median() / targetFps + 0.15));
        run = next === candidate ? run + 1 : 1;
        candidate = next;
        if (run >= SETTLE && candidate !== n) {
          n = candidate;
          count = 0;
        }
      }
      const draw = count === 0;
      count = (count + 1) % n;
      return draw;
    },
    reset() {
      last = undefined;
      ring.length = 0;
      head = 0;
      run = 0;
      candidate = 0;
      count = 0;
    },
  };
}
