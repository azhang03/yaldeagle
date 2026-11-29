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
import { type Area, type Room, type Shot, placeShot, smallestFit } from './fit';
import { GLINT, GOLD, SET_SPECS, altar } from './set-specs';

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

/** A shot from points in px from the middle of the screen; `tags` marks the anchors of tags. */
function shotOf(
  points: readonly (readonly [number, number])[],
  tags: readonly number[] = [],
): Shot {
  return {
    xs: Float64Array.from(points.map((p) => p[0])),
    ys: Float64Array.from(points.map((p) => p[1])),
    room: Uint8Array.from(points.map((_, i) => (tags.includes(i) ? 1 : 0))),
    n: points.length,
  };
}

describe('the home fit', () => {
  const rooms: Room[] = [
    { side: 0, up: 0, down: 0 },
    { side: 40, up: 50, down: 0 },
  ];
  const screen: Area = { x0: 0, y0: 0, x1: 1000, y1: 800 };

  it('puts the middle of the box in the middle of the free area', () => {
    const out = { x: 0, y: 0 };
    // A box from (-100, -50) to (300, 150): its middle is at (100, 50).
    const shot = shotOf([
      [-100, -50],
      [300, 150],
    ]);
    expect(placeShot(shot, rooms, [{ x0: 0, y0: 100, x1: 1000, y1: 700 }], 0, out)).toBe(true);
    expect(out).toEqual({ x: 400, y: 350 });
  });

  it('does not fit a box larger than the free area', () => {
    const shot = shotOf([
      [-600, 0],
      [600, 0],
    ]);
    expect(placeShot(shot, rooms, [screen], 0, { x: 0, y: 0 })).toBe(false);
  });

  it('gives a tag its room above its anchor', () => {
    const out = { x: 0, y: 0 };
    const shot = shotOf(
      [
        [0, -100],
        [0, 100],
      ],
      [0],
    );
    expect(placeShot(shot, rooms, [screen], 0, out)).toBe(true);
    // The box runs from the top of the tag (-150) to the lowest point (100).
    expect(out.y).toBe(400 + 25);
    expect(placeShot(shot, rooms, [{ x0: 0, y0: 0, x1: 1000, y1: 240 }], 0, out)).toBe(false);
  });

  it('lets the narrow top of the scene stand beside a card in the corner', () => {
    // A card covers the top left: the free area is the part right of it and the part below it.
    const free: Area[] = [
      { x0: 300, y0: 0, x1: 1000, y1: 800 },
      { x0: 0, y0: 300, x1: 1000, y1: 800 },
    ];
    const out = { x: 0, y: 0 };
    // A temple at the top middle and a wide arc at the bottom.
    const scene = shotOf([
      [-100, -350],
      [100, -350],
      [-480, 350],
      [480, 350],
    ]);
    expect(placeShot(scene, rooms, free, 0, out)).toBe(true);
    // A wide top would stand under the card.
    const wide = shotOf([
      [-480, -350],
      [480, 350],
    ]);
    expect(placeShot(wide, rooms, free, 0, out)).toBe(false);
    // A nudge to the right clears it when the box is narrow enough.
    const narrow = shotOf([
      [-300, -350],
      [300, 350],
    ]);
    expect(placeShot(narrow, rooms, free, 0, out)).toBe(false);
    expect(placeShot(narrow, rooms, free, 150, out)).toBe(true);
  });

  it('finds the smallest value that fits', () => {
    expect(smallestFit(0, 100, (v) => v >= 37.5)).toBeCloseTo(37.5, 3);
    expect(smallestFit(0, 100, () => false)).toBe(Infinity);
  });
});

describe('the glints of the landmarks', () => {
  it('the hearth and the treasury each have gold boxes that pulse', () => {
    for (const part of [SET_SPECS.hearth, SET_SPECS.treasury]) {
      const glints = part.filter((b) => b.id === GLINT);
      expect(glints.length).toBeGreaterThan(0);
      for (const b of glints) expect(b.color).toBe(GOLD);
    }
  });
});
