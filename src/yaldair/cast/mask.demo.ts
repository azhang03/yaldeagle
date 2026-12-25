import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { buildMask } from './mask';

export function demo(layout: Layout): Demo {
  const m = buildMask();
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
