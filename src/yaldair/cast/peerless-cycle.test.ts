import { describe, expect, it } from 'vitest';
import { AURAS, GAP, PERIOD, SHOW, auraAt, startOf } from './peerless-cycle';

describe('the idle cycle of Peerless', () => {
  it('finds each aura in the middle of its show from the clock alone', () => {
    for (const name of AURAS) {
      const middle = startOf(name) + SHOW[name] / 2;
      // A visitor who comes in at this second of the wall clock, many cycles after the start.
      const found = auraAt(1_798_000_000 * PERIOD + middle);
      expect(found.name).toBe(name);
      expect(found.s).toBeCloseTo(SHOW[name] / 2, 3);
    }
  });

  it('gives each aura one whole show in a cycle, in order, with a pause before it', () => {
    const seen: string[] = [];
    let shown = 0;
    const step = 0.05;
    for (let at = 0; at < PERIOD; at += step) {
      const { name, s } = auraAt(at);
      expect(s).toBeGreaterThanOrEqual(-GAP);
      expect(s).toBeLessThan(SHOW[name]);
      if (s >= 0) shown += step;
      if (seen.at(-1) !== name) seen.push(name);
    }
    expect(seen).toEqual([...AURAS]);
    expect(shown).toBeCloseTo(SHOW.centipede + SHOW.spider + SHOW.bee, 0);
  });

  it('starts again after one period, and works before time 0', () => {
    expect(auraAt(PERIOD + 20).name).toBe(auraAt(20).name);
    expect(auraAt(PERIOD + 20).s).toBeCloseTo(auraAt(20).s, 6);
    const before = auraAt(-1);
    expect(before.name).toBe('bee');
    expect(before.s).toBeCloseTo(SHOW.bee - 1, 6);
  });
});
