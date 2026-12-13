// The skeleton crossings: one or two short passes across the room on each UTC day. The times come
// from the UTC day number alone, so every visitor sees the same passes at the same moment. A
// visitor who arrives late or whose tab sleeps does not see the missed passes later. This file has
// no Three.js and no DOM.
import { createRandom } from '../lib/rng';

const DAY_MS = 86_400_000;
/** The smallest time between the starts of two passes on the same day. */
const GAP_MS = 3_600_000;
const SEED_SALT = 0xb0ae5;

/** The length of one pass in milliseconds. */
export const CROSSING_MS = 2200;

export interface Crossing {
  /** The UTC epoch time in milliseconds when the pass starts. */
  readonly start: number;
  /** The side the pass moves to: 1 or -1. */
  readonly direction: 1 | -1;
}

/**
 * Returns the passes of the UTC day that holds `nowMs`, in time order. Each pass starts and ends
 * inside that day, and two passes start at least one hour apart.
 */
export function crossingSchedule(nowMs: number): readonly Crossing[] {
  const day = Math.floor(nowMs / DAY_MS);
  const roll = createRandom(day ^ SEED_SALT);
  const count = roll() < 0.5 ? 1 : 2;
  const span = DAY_MS - 2 * CROSSING_MS - (count - 1) * GAP_MS;
  const starts: { start: number; direction: 1 | -1 }[] = [];
  for (let i = 0; i < count; i++) {
    starts.push({
      start: day * DAY_MS + CROSSING_MS + Math.floor(roll() * span),
      direction: roll() < 0.5 ? 1 : -1,
    });
  }
  starts.sort((a, b) => a.start - b.start);
  const second = starts[1];
  if (second) second.start += GAP_MS;
  return starts;
}

/**
 * Makes a clock that returns the pass active at `nowMs`, or null. A pass is active from `start`
 * (included) to `start + CROSSING_MS` (not included). The clock computes the schedule again only
 * when the UTC day changes, so a call on each frame allocates nothing.
 */
export function createCrossingClock(): (nowMs: number) => Crossing | null {
  let day = Number.NaN;
  let passes: readonly Crossing[] = [];
  return (nowMs) => {
    const today = Math.floor(nowMs / DAY_MS);
    if (today !== day) {
      day = today;
      passes = crossingSchedule(nowMs);
    }
    for (let i = 0; i < passes.length; i++) {
      const pass = passes[i];
      if (pass && nowMs >= pass.start && nowMs < pass.start + CROSSING_MS) return pass;
    }
    return null;
  };
}
