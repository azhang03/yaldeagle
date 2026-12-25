import { describe, expect, it } from 'vitest';
import { AURAS, GAP, PERIOD, SHOW, auraAt, startOf } from './peerless-cycle';

describe('the idle cycle of Peerless', () => {
  it('finds each aura in the middle of its show from the clock alone', () => {
    for (const name of AURAS) {
      const middle = startOf(name) + SHOW[name] / 2;
      // A visitor who comes in at a time like the wall clock of today: about 1.8e9 seconds.
      const found = auraAt(Math.round(1.8e9 / PERIOD) * PERIOD + middle);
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

  it('changes at the exact second where a show starts and where it ends', () => {
    const start = startOf('spider');
    expect(auraAt(start - 0.001).s).toBeLessThan(0);
    expect(auraAt(start + 0.001)).toMatchObject({ name: 'spider' });
    expect(auraAt(start + 0.001).s).toBeGreaterThan(0);
    const end = start + SHOW.spider;
    expect(auraAt(end - 0.001).name).toBe('spider');
    expect(auraAt(end + 0.001).name).toBe('bee');
    expect(auraAt(end + 0.001).s).toBeLessThan(0);
  });

  it('starts again after one period, and works before time 0', () => {
    expect(auraAt(PERIOD + 20).name).toBe(auraAt(20).name);
    expect(auraAt(PERIOD + 20).s).toBeCloseTo(auraAt(20).s, 6);
    const before = auraAt(-1);
    expect(before.name).toBe('bee');
    expect(before.s).toBeCloseTo(SHOW.bee - 1, 6);
  });
});
