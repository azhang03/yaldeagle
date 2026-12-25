import { describe, expect, it } from 'vitest';
import { LAYOUTS } from '../scene/layout';
import { closedPath } from './path';
import { planPeerless } from './peerless-plan';

/** Each floor plan as it is, and with the place of Peerless. */
const plans = Object.values(LAYOUTS).flatMap((l) => [l, planPeerless(l).layout]);
const curves = plans.flatMap((l) => [
  { name: `${l.name} walk`, points: l.walk.points, soften: 0.5 },
  { name: `${l.name} flight`, points: l.flight, soften: 0 },
]);
const dist = (a: number[], b: number[]): number => Math.hypot(...a.map((x, k) => x - (b[k] ?? 0)));

describe.each(curves)('$name', ({ points, soften }) => {
  const path = closedPath(points, { soften });

  it('closes with no jump', () => {
    expect(dist(path.at(path.length - 1e-4, []), path.at(1e-4, []))).toBeLessThan(1e-3);
    expect(dist(path.at(-0.7, []), path.at(path.length - 0.7, []))).toBeLessThan(1e-9);
  });

  it('gives even steps for even distances', () => {
    for (let s = 0; s < path.length; s += 0.05) {
      const step = dist(path.at(s, []), path.at(s + 0.05, []));
      expect(step).toBeGreaterThan(0.035);
      expect(step).toBeLessThan(0.0505);
    }
  });

  it('has no corners', () => {
    for (let s = 0; s < path.length; s += 0.02) {
      const a = path.dir(s, []);
      const b = path.dir(s + 0.02, []);
      const dot = a.reduce((sum, x, k) => sum + x * (b[k] ?? 0), 0);
      expect(dot).toBeGreaterThan(Math.cos(0.4));
    }
  });
});

it('passes through the points when it is not softened', () => {
  const path = closedPath(LAYOUTS.wide.flight);
  for (const p of LAYOUTS.wide.flight) {
    expect(dist(path.at(path.nearest(p), []), [...p])).toBeLessThan(0.02);
  }
});

it('finds the nearest point', () => {
  const circle = closedPath(
    Array.from({ length: 12 }, (_, i) => [
      2 * Math.cos((i / 6) * Math.PI),
      2 * Math.sin((i / 6) * Math.PI),
    ]),
  );
  expect(circle.length).toBeCloseTo(4 * Math.PI, 1);
  const p = circle.at(circle.nearest([0, 5]), []);
  expect(p[0]).toBeCloseTo(0, 1);
  expect(p[1]).toBeCloseTo(2, 1);
});
