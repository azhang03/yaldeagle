import { describe, expect, it } from 'vitest';
import { planPeerless } from '../cast/peerless-plan';
import { type FloorPoint, LAYOUTS, type Layout } from './layout';

/** The radius of the fuselage in plane.ts. This test does not load Three.js. */
const FUSELAGE = 1.25;
const CLEAR = 0.45;

/** The distance from p to the line between a and b. */
function toSegment(p: FloorPoint, a: FloorPoint, b: FloorPoint): number {
  const du = b[0] - a[0];
  const dv = b[1] - a[1];
  const t = ((p[0] - a[0]) * du + (p[1] - a[1]) * dv) / (du * du + dv * dv || 1);
  const c = Math.min(1, Math.max(0, t));
  return Math.hypot(p[0] - a[0] - c * du, p[1] - a[1] - c * dv);
}

/** Many points along the smooth closed curve through the points, as the walk and the flight use it. */
function curve(points: readonly (readonly number[])[]): number[][] {
  const n = points.length;
  const at = (i: number): readonly number[] => points[(i + n) % n] ?? [];
  return points.flatMap((_, i) =>
    Array.from({ length: 12 }, (_, s) => {
      const t = s / 12;
      return at(i).map((p1, k) => {
        const p0 = at(i - 1)[k] ?? 0;
        const p2 = at(i + 1)[k] ?? 0;
        const p3 = at(i + 2)[k] ?? 0;
        return (
          0.5 *
          (2 * p1 +
            (p2 - p0) * t +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * t ** 2 +
            (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)
        );
      });
    }),
  );
}

/** The two ends of the middle line of the plane, on the floor. */
function planeLine({ plane: { nose, yaw, tail } }: Layout): [FloorPoint, FloorPoint] {
  return [nose, [nose[0] + tail * Math.cos(yaw), nose[1] - tail * Math.sin(yaw)]];
}

/** Each floor plan as it is, and with the place of Peerless. */
const PLANS = Object.values(LAYOUTS).flatMap((L) => [L, planPeerless(L).layout]);

describe.each(PLANS)('the $name floor plan', (L) => {
  const B = L.bounds;
  const [nose, tail] = planeLine(L);

  it('keeps each place in the room', () => {
    const places: Record<string, readonly (number | undefined)[]> = {
      ...L.still,
      ...L.dead,
      slideFoot: L.slideFoot,
      bagsA: L.bags.michael,
      bagsB: L.bags.freddy,
      nose: L.plane.nose,
    };
    L.walk.points.forEach((p, i) => (places[`walk ${i}`] = p));
    L.flight.forEach((p, i) => (places[`flight ${i}`] = p));
    const out = Object.entries(places).filter(
      ([, [u = NaN, v = NaN]]) => !(u >= B.u0 && u <= B.u1 && v >= B.v0 && v <= B.v1),
    );
    expect(out).toEqual([]);
  });

  it('keeps the board on the back wall', () => {
    expect(L.board.u - L.board.w / 2).toBeGreaterThan(B.u0);
    expect(L.board.u + L.board.w / 2).toBeLessThan(B.u1);
  });

  it('puts the torn end of the plane outside the wall', () => {
    expect(tail[0]).toBeGreaterThan(B.u1);
  });

  it('keeps the walk away from the leads, the slide, and the plane', () => {
    // The slide starts at the side of the plane, behind the cockpit.
    const door: FloorPoint = [
      nose[0] + (tail[0] - nose[0]) * (2.63 / L.plane.tail),
      nose[1] + (tail[1] - nose[1]) * (2.63 / L.plane.tail) + FUSELAGE,
    ];
    for (const [u = 0, v = 0] of curve(L.walk.points)) {
      const p: FloorPoint = [u, v];
      const where = `walk at ${u.toFixed(2)}, ${v.toFixed(2)}`;
      for (const name of ['michael', 'freddy'] as const) {
        const [lu, lv] = L.still[name];
        expect(Math.hypot(u - lu, v - lv), `${where} to ${name}`).toBeGreaterThan(CLEAR);
      }
      expect(toSegment(p, door, L.slideFoot), `${where} to the slide`).toBeGreaterThan(CLEAR);
      expect(toSegment(p, nose, tail), `${where} to the plane`).toBeGreaterThan(FUSELAGE + CLEAR);
    }
  });

  it('starts the walk at the hatch', () => {
    expect(L.walk.points[0]).toEqual(L.walk.hatch);
  });

  it('keeps the flight high and off the board', () => {
    // The height of a point on the screen, from the angle of the camera.
    const up = (y: number, v: number): number => y * 0.788 - v * 0.616;
    const left = L.board.u - L.board.w / 2;
    const bottom = up(L.board.y - L.board.h / 2, B.v0);
    for (const [u = 0, v = 0, y = 0] of curve(L.flight)) {
      const where = `flight at ${u.toFixed(2)}, ${v.toFixed(2)}, ${y.toFixed(2)}`;
      expect(y, where).toBeGreaterThan(1.9);
      if (u > left) expect(up(y, v), where).toBeLessThan(bottom);
    }
  });
});
