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
    expect(drawsInLastSecond(pacer, 144, undefined, 9000)).toBe(72);
  });

  it('draws the next tick after reset', () => {
    const pacer = createPacer();
    drawsInLastSecond(pacer, 144);
    // Find a tick that does not draw, then reset.
    let t = 4000;
    while (pacer.tick(t)) t += 1000 / 144;
    pacer.reset();
    expect(pacer.tick(t + 1000 / 144)).toBe(true);
  });
});
