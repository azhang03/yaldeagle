import { describe, expect, it } from 'vitest';
import { CROSSING_MS, createCrossingClock, crossingSchedule, type Crossing } from './crossings';

const DAY_MS = 86_400_000;
const FIRST_DAY = Date.UTC(2026, 11, 1);
const DAYS = 400;

const dayStart = (index: number) => FIRST_DAY + index * DAY_MS;
const scheduleOf = (index: number) => crossingSchedule(dayStart(index));

function findDay(test: (passes: readonly Crossing[]) => boolean): number {
  for (let i = 0; i < DAYS; i++) if (test(scheduleOf(i))) return i;
  throw new Error('no day matches');
}

function first(passes: readonly Crossing[]): Crossing {
  const pass = passes[0];
  if (!pass) throw new Error('empty schedule');
  return pass;
}

describe('crossingSchedule', () => {
  it('gives one or two passes inside the UTC day, in order, at least an hour apart', () => {
    for (let i = 0; i < DAYS; i++) {
      const passes = scheduleOf(i);
      expect(passes.length === 1 || passes.length === 2).toBe(true);
      for (const pass of passes) {
        expect(pass.start).toBeGreaterThanOrEqual(dayStart(i));
        expect(pass.start + CROSSING_MS).toBeLessThanOrEqual(dayStart(i + 1));
        expect(Number.isInteger(pass.start)).toBe(true);
      }
      const [a, b] = passes;
      if (a && b) expect(b.start - a.start).toBeGreaterThanOrEqual(3_600_000);
    }
  });

  it('varies the daily count and travel direction', () => {
    const days = Array.from({ length: DAYS }, (_, i) => scheduleOf(i));
    expect(new Set(days.map((passes) => passes.length))).toEqual(new Set([1, 2]));
    expect(new Set(days.flat().map((pass) => pass.direction))).toEqual(new Set([-1, 1]));
  });

  it('gives the same passes for any time of the same UTC day', () => {
    const i = findDay((p) => p.length === 2);
    const morning = scheduleOf(i);
    expect(crossingSchedule(dayStart(i) + 12_345_678)).toEqual(morning);
    expect(crossingSchedule(dayStart(i + 1) - 1)).toEqual(morning);
    expect(crossingSchedule(dayStart(i + 1))).not.toEqual(morning);
  });
});

describe('createCrossingClock', () => {
  it('gives two separate clients the same pass at the same time', () => {
    const i = findDay((p) => p.length === 2);
    const a = createCrossingClock();
    const b = createCrossingClock();
    for (const pass of scheduleOf(i)) {
      const t = pass.start + 1000;
      expect(a(t)).toEqual(pass);
      expect(b(t)).toEqual(a(t));
    }
  });

  it('shows the pass only from its start to start plus CROSSING_MS', () => {
    const pass = first(scheduleOf(0));
    const clock = createCrossingClock();
    expect(clock(pass.start - 1)).toBeNull();
    expect(clock(pass.start)).toEqual(pass);
    expect(clock(pass.start + CROSSING_MS - 1)).toEqual(pass);
    expect(clock(pass.start + CROSSING_MS)).toBeNull();
  });

  it('lets a client that opens halfway through a pass join it at the same start', () => {
    const pass = first(scheduleOf(0));
    const late = createCrossingClock();
    expect(late(pass.start + CROSSING_MS / 2)).toEqual(pass);
  });

  it('does not replay passes missed while the client slept', () => {
    const i = findDay((p) => p.length === 2);
    const [a, b] = scheduleOf(i);
    if (!a || !b) throw new Error('need two passes');
    const clock = createCrossingClock();
    expect(clock(a.start - 1000)).toBeNull();
    // The tab sleeps past both passes and wakes after them.
    expect(clock(b.start + CROSSING_MS + 1000)).toBeNull();
    // It sleeps past midnight and the whole next day too.
    expect(clock(dayStart(i + 2) - 1)).toBeNull();
    // Then it sees the passes of the day it wakes in, at their own times.
    const later = first(scheduleOf(i + 2));
    expect(clock(later.start)).toEqual(later);
  });

  it('switches to the new day at UTC midnight', () => {
    const next = first(scheduleOf(1));
    const clock = createCrossingClock();
    expect(clock(dayStart(1) - 1)).toBeNull();
    expect(clock(dayStart(1))).toBeNull();
    expect(clock(next.start)).toEqual(next);
  });
});
