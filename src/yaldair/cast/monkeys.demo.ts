import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { buildMonkeys } from './monkeys';

export function demo(layout: Layout): Demo {
  const m = buildMonkeys();
  const [u, v, turn = 0] = layout.still.monkeys;
  m.root.position.set(u, 0, v);
  m.root.rotation.y = turn;
  return { root: m.root, update: m.update, focus: { u, v, span: 3 } };
}
