// The replay clock. It holds the shown time and moves it with the wall time at a speed.
// No DOM. readOptions reads the URL only when the page passes it or `location` exists.
// The clock itself is the shared one in src/lib/clock.ts.
import { createClock as createBaseClock, type Clock } from '../../lib/clock';
import { ms } from './format';
import { LIVE_DELAY_MS } from './model';

export type { Clock, ClockTick } from '../../lib/clock';

export const SPEEDS = [1, 10, 60] as const;
export type Speed = (typeof SPEEDS)[number];

export interface ClockOptions {
  /** The start time, or null for live mode. */
  t: number | null;
  speed: Speed | null;
  paused: boolean;
}

/**
 * URL options:
 *   ?t=2026-11-07T05:08:30Z  start at this time (UTC), speed 1 unless ?speed
 *   ?speed=1|10|60           the start speed
 *   ?paused                  start paused
 * With no ?t, the clock starts in live mode: LIVE_DELAY_MS behind the wall clock.
 */
export function readOptions(search: string = globalThis.location?.search ?? ''): ClockOptions {
  const p = new URLSearchParams(search);
  const tText = p.get('t');
  const t = tText ? ms(tText) : NaN;
  const speed = SPEEDS.find((s) => s === Number(p.get('speed'))) ?? null;
  return { t: Number.isFinite(t) ? t : null, speed, paused: p.has('paused') };
}

/**
 * Makes the clock. `bounds` gives the times the clock can show (the model can grow).
 * In live mode each tick sets t to the wall clock less LIVE_DELAY_MS, kept inside the bounds.
 * In replay each tick moves t by dt seconds times the speed and stops at the end.
 */
export function createClock(
  bounds: () => { start: number; end: number },
  opts: ClockOptions = readOptions(),
  now: () => number = Date.now,
): Clock {
  return createBaseClock(bounds, opts, () => now() - LIVE_DELAY_MS);
}
