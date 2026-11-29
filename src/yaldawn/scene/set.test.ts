import { describe, expect, it } from 'vitest';
import { findClashes } from './cast/clash';
import {
  ARC,
  CLEAR_R,
  KEEP_OUT,
  TEMPLE_RECT,
  arcSpots,
  plinthRadius,
  type ArcShape,
  type Spot,
} from './layout';
import { lookOf, mixLooks, newLook, PHASE_SPECS, PHASES } from './light';
import { SET_SPECS, altar } from './set-specs';

describe('the set boxes', () => {
  for (const [name, boxes] of Object.entries(SET_SPECS)) {
    it(`${name} has no faces that flicker`, () => {
      expect(findClashes(boxes)).toEqual([]);
    });
  }
  it('the plinth of an unknown god has no faces that flicker', () => {
    expect(findClashes(altar(1.6))).toEqual([]);
  });
});

/** The plinth radii of a roster: most figures are small, one has a wide prop. */
function radii(n: number): number[] {
  return Array.from({ length: n }, (_, i) => plinthRadius(i === 4 ? 1.1 : 0.7));
}

function apart(spots: readonly Spot[], rs: readonly number[]): boolean {
  for (let i = 0; i < spots.length; i++) {
    for (let j = i + 1; j < spots.length; j++) {
      const a = spots[i]!;
      const b = spots[j]!;
      if (Math.hypot(a.x - b.x, a.z - b.z) < rs[i]! + rs[j]! + 0.2) return false;
    }
  }
  return true;
}

const SHAPES: readonly ArcShape[] = ['wide', 'tall'];

describe('the arc of plinths', () => {
  it('places one spot for each arm', () => {
    for (const shape of SHAPES)
      for (let n = 0; n <= 11; n++) expect(arcSpots(radii(n), shape)).toHaveLength(n);
  });

  it('holds up to 12 arms (11 beside the Pythia) with no plinths that touch', () => {
    for (const shape of SHAPES)
      for (let n = 1; n <= 11; n++) {
        const rs = radii(n);
        expect(apart(arcSpots(rs, shape), rs), `${shape}, ${n} arms`).toBe(true);
      }
  });

  it('keeps each plinth clear of the landmarks, the temple, and the clouds', () => {
    for (const shape of SHAPES)
      for (let n = 1; n <= 11; n++) {
        const rs = radii(n);
        for (const [i, s] of arcSpots(rs, shape).entries()) {
          const r = rs[i]!;
          const at = `${shape}, ${n} arms`;
          for (const k of KEEP_OUT) {
            expect(Math.hypot(s.x - k.x, s.z - k.z), `${at}, ${k.name}`).toBeGreaterThan(
              r + k.r + 0.2,
            );
          }
          const dx = Math.max(TEMPLE_RECT.x0 - s.x, 0, s.x - TEMPLE_RECT.x1);
          const dz = Math.max(TEMPLE_RECT.z0 - s.z, 0, s.z - TEMPLE_RECT.z1);
          expect(Math.hypot(dx, dz), `${at}, temple`).toBeGreaterThan(r + 0.2);
          expect(Math.hypot(s.x, s.z) + r, `${at}, clouds`).toBeLessThan(CLEAR_R);
        }
      }
  });

  it('keeps the roster order: from the back to the front on the left, then back on the right', () => {
    for (const shape of SHAPES) {
      const spots = arcSpots(radii(6), shape);
      expect(spots.slice(0, 3).every((s) => s.x < ARC.cx)).toBe(true);
      expect(spots.slice(3).every((s) => s.x > ARC.cx)).toBe(true);
      expect(spots[0]!.z).toBeLessThan(spots[2]!.z);
      expect(spots[3]!.z).toBeGreaterThan(spots[5]!.z);
    }
  });

  it('puts each place on a side further out from the home camera than the place behind it', () => {
    // Seen from the front, the side angle of each plinth grows toward the camera, so no figure
    // stands right behind the one in front of it. The camera stands about 20 units in front.
    const sideAngle = (s: Spot): number => Math.abs(s.x - ARC.cx) / (20 - s.z);
    const spots = arcSpots(radii(6), 'wide');
    for (const side of [spots.slice(0, 3), spots.slice(3).reverse()])
      for (let i = 1; i < side.length; i++)
        expect(sideAngle(side[i]!)).toBeGreaterThan(sideAngle(side[i - 1]!) + 0.05);
  });
});

describe('the phases of the light', () => {
  it('a blend at 0 and at 1 gives the two phases', () => {
    const a = lookOf(PHASE_SPECS.dawn);
    const b = lookOf(PHASE_SPECS.night);
    const out = newLook();
    mixLooks(a, b, 0, out);
    expect(out.horizon.getHexString()).toBe(a.horizon.getHexString());
    expect(out.sunI).toBeCloseTo(a.sunI);
    mixLooks(a, b, 1, out);
    expect(out.skyTop.getHexString()).toBe(b.skyTop.getHexString());
    expect(out.stars).toBeCloseTo(1);
  });

  it('a blend halfway lies between the two phases', () => {
    const a = lookOf(PHASE_SPECS.day);
    const b = lookOf(PHASE_SPECS.dusk);
    const out = mixLooks(a, b, 0.5, newLook());
    expect(out.sunI).toBeCloseTo((a.sunI + b.sunI) / 2);
    expect(out.sunDir.length()).toBeCloseTo(1);
  });

  it('only the night shows the stars fully, and the day shows none', () => {
    for (const p of PHASES) {
      const s = PHASE_SPECS[p].stars;
      if (p === 'night') expect(s).toBe(1);
      else expect(s).toBeLessThan(0.5);
    }
    expect(PHASE_SPECS.day.stars).toBe(0);
  });
});
