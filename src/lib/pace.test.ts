import { describe, expect, it } from 'vitest';
import { createPacer, type Pacer } from './pace';

/** A seeded jitter in [-0.4, 0.4] ms. */
function jitter(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return ((s - 1) / 2147483646 - 0.5) * 0.8;
  };
}

/** Ticks at `hz` for 4 s from `start` and gives the count of draws in the last second. */
function drawsInLastSecond(pacer: Pacer, hz: number, noise?: () => number, start = 0): number {
  const ticks = 4 * hz;
  let draws = 0;
  for (let i = 0; i < ticks; i++) {
    const draw = pacer.tick(start + (i * 1000) / hz + (noise ? noise() : 0));
    if (i >= ticks - hz && draw) draws++;
  }
  return draws;
}

/**
 * Ticks at `hz` for 3 s from `start`. After a tick that draws, the next tick comes two
 * refreshes later; after one that does not, one refresh later. Gives the count of draws in
 * the last second.
 */
function drawsWithOverrun(pacer: Pacer, hz: number, start: number): number {
  const step = 1000 / hz;
  let t = start;
  let draws = 0;
  while (t < start + 3000) {
    const draw = pacer.tick(t);
    if (t >= start + 2000 && draw) draws++;
    t += draw ? 2 * step : step;
  }
  return draws;
}

const CASES: [number, number][] = [
  [60, 60],
  [75, 75],
  [120, 60],
  [144, 72],
  [240, 60],
  [360, 60],
];

describe('createPacer', () => {
  it.each(CASES)('draws the right count at %i Hz', (hz, fps) => {
    expect(drawsInLastSecond(createPacer(), hz)).toBe(fps);
  });

  it.each(CASES)('draws the right count at %i Hz with jitter', (hz, fps) => {
    expect(drawsInLastSecond(createPacer(), hz, jitter(hz))).toBe(fps);
  });

  it('draws 82 or 83 frames at 165 Hz', () => {
    expect([82, 83]).toContain(drawsInLastSecond(createPacer(), 165));
    expect([82, 83]).toContain(drawsInLastSecond(createPacer(), 165, jitter(7)));
  });

  it('draws 30 frames at 60 Hz for a target of 30', () => {
    expect(drawsInLastSecond(createPacer(30), 60)).toBe(30);
    expect(drawsInLastSecond(createPacer(30), 60, jitter(3))).toBe(30);
  });

  it('keeps the divisor after a gap of 5 s', () => {
    const pacer = createPacer();
    drawsInLastSecond(pacer, 144);
    let draws = 0;
    for (let i = 0; i < 20; i++) if (pacer.tick(9000 + (i * 1000) / 144)) draws++;
    expect(draws).toBe(10);
  });

  it('draws the next tick after reset, and not without it', () => {
    for (const withReset of [true, false]) {
      const pacer = createPacer();
      drawsInLastSecond(pacer, 144);
      let t = 4000;
      while (!pacer.tick(t)) t += 1000 / 144;
      if (withReset) pacer.reset();
      expect(pacer.tick(t + 1000 / 144)).toBe(withReset);
    }
  });

  it('keeps the frame rate when a drawn frame makes the next refresh late', () => {
    const pacer = createPacer();
    expect(drawsInLastSecond(pacer, 144)).toBe(72);
    expect(drawsWithOverrun(pacer, 144, 4000)).toBe(72);
    expect(drawsInLastSecond(pacer, 144, undefined, 8000)).toBe(72);
  });

  it('keeps 30 frames for a target of 30 under load', () => {
    const pacer = createPacer(30);
    expect(drawsInLastSecond(pacer, 60)).toBe(30);
    expect(drawsWithOverrun(pacer, 60, 4000)).toBe(30);
  });

  it('draws each refresh at 100 and 110 Hz', () => {
    expect(drawsInLastSecond(createPacer(), 100)).toBe(100);
    expect(drawsInLastSecond(createPacer(), 110)).toBe(110);
  });

  it('draws 59 or 60 frames at 119.88 Hz', () => {
    expect([59, 60]).toContain(drawsInLastSecond(createPacer(), 119.88));
  });
});
