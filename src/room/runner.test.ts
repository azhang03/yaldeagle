import { Mesh, Vector3 } from 'three';
import { expect, it } from 'vitest';
import type { Foreground } from '../stage/stage';
import { CROSSING_MS, crossingSchedule } from './crossings';
import { createRunner } from './runner';

// Screen bounds of the visible bones in camera coordinates. The screen runs from -1 to 1.
function bounds({ scene, camera }: Foreground) {
  scene.updateMatrixWorld();
  const v = new Vector3();
  let left = Infinity;
  let right = -Infinity;
  scene.traverse((part) => {
    if (!(part instanceof Mesh) || !part.castShadow) return;
    const positions = part.geometry.getAttribute('position');
    for (let i = 0; i < positions.count; i++) {
      v.fromBufferAttribute(positions, i).applyMatrix4(part.matrixWorld).project(camera);
      left = Math.min(left, v.x);
      right = Math.max(right, v.x);
    }
  });
  return { left, right };
}

it('crosses the full screen in the shared direction, even after a resize or a late arrival', () => {
  const runner = createRunner();
  const passes = Array.from({ length: 10 }, (_, day) =>
    crossingSchedule(Date.UTC(2026, 11, day + 1)),
  ).flat();
  for (const direction of [-1, 1]) {
    const pass = passes.find((p) => p.direction === direction)!;
    for (const aspect of [1440 / 900, 390 / 844]) {
      const first = bounds(runner(pass.start, aspect)!);
      const middle = bounds(createRunner()(pass.start + CROSSING_MS / 2, aspect)!);
      const last = bounds(runner(pass.start + CROSSING_MS - 1, aspect)!);
      expect((direction === 1 ? first : last).right).toBeLessThan(-1);
      expect((direction === 1 ? last : first).left).toBeGreaterThan(1);
      expect(middle.left).toBeLessThan(0);
      expect(middle.right).toBeGreaterThan(0);
      expect(runner(pass.start + CROSSING_MS, aspect)).toBeNull();
    }
  }
});
