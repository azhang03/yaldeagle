import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { buildRing } from './ring';

export function demo(layout: Layout): Demo {
  const m = buildRing();
  // He has the place on the rubble next to the nose of the plane.
  const [u, v, turn = 0] = layout.still.clippy;
  m.root.position.set(u, 0, v);
  m.root.rotation.y = turn;
  const buttons: Record<string, () => void> = {
    up: () => m.setUp(true),
    'up, still': () => m.setUp(true, true),
    down: () => m.setUp(false),
    'down, still': () => m.setUp(false, true),
  };
  return { root: m.root, update: m.update, buttons, focus: { u, v, span: 3 } };
}
