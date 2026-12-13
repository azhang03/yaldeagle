import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { buildSkeleton, type Skeleton } from './skeleton';

const PHASES = [0, 0.13, 0.37, 0.5, 0.71, 0.94];
const STARTS = [-3, 0, 3];
/** 1 runs to the right (+x), -1 runs to the left. */
const WAYS = [1, -1];

function camera(): PerspectiveCamera {
  const lens = new PerspectiveCamera(40, 16 / 9, 0.1, 100);
  lens.position.set(0.5, 1.7, 7);
  lens.lookAt(0, 1, 0);
  return lens;
}

function place(skeleton: Skeleton, way: number, x: number): void {
  skeleton.root.scale.x = way;
  skeleton.root.position.set(x, 0, 0);
}

/** The world direction that the face looks along, and the world position of the skull pivot. */
function face(skeleton: Skeleton): { look: Vector3; up: Vector3; at: Vector3 } {
  skeleton.root.updateMatrixWorld(true);
  const m = skeleton.head.matrixWorld;
  return {
    look: new Vector3(1, 0, 0).transformDirection(m),
    up: new Vector3(0, 1, 0).transformDirection(m),
    at: new Vector3().setFromMatrixPosition(m),
  };
}

describe('buildSkeleton', () => {
  const lens = camera();

  it('plants a foot on each step and clears the floor between steps', () => {
    const skeleton = buildSkeleton();
    const bounds = new Box3();
    const sole = (phase: number) => {
      skeleton.pose(phase, 0.5, lens);
      return bounds.setFromObject(skeleton.root, true).min.y;
    };
    for (const phase of [0.25, 0.75]) expect(sole(phase)).toBeCloseTo(0, 2);
    for (const phase of [0, 0.5]) expect(sole(phase)).toBeGreaterThan(0.05);
  });

  for (const way of WAYS) {
    const name = way > 0 ? 'right' : 'left';

    it(`looks into the lens during the glance, running ${name}`, () => {
      const skeleton = buildSkeleton();
      for (const x of STARTS) {
        place(skeleton, way, x);
        for (const progress of [0.43, 0.5, 0.59]) {
          for (const phase of PHASES) {
            skeleton.pose(phase, progress, lens);
            const { look, up, at } = face(skeleton);
            const toLens = lens.position.clone().sub(at).normalize();
            expect(look.dot(toLens)).toBeGreaterThan(0.9999);
            expect(up.y).toBeGreaterThan(0.9);
          }
        }
      }
    });

    it(`looks ahead before and after the glance, running ${name}`, () => {
      const skeleton = buildSkeleton();
      const plain = buildSkeleton();
      for (const x of STARTS) {
        place(skeleton, way, x);
        place(plain, way, x);
        for (const phase of PHASES) {
          plain.pose(phase, 0, lens);
          const ahead = face(plain);
          expect(ahead.look.x * way).toBeGreaterThan(0.5);

          // Through the glance and back again.
          for (const progress of [0.2, 0.39, 0.5, 0.7, 0.95]) {
            skeleton.pose(phase, progress, lens);
            const now = face(skeleton);
            if (progress === 0.5) {
              expect(now.look.dot(ahead.look)).toBeLessThan(0.99);
            } else {
              expect(now.look.distanceTo(ahead.look)).toBeLessThan(1e-9);
              expect(now.up.distanceTo(ahead.up)).toBeLessThan(1e-9);
            }
          }
        }
      }
    });
  }
});
