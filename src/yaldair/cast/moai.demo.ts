import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { buildMoai } from './moai';

export function demo(layout: Layout): Demo {
  const m = buildMoai();
  const [u, v, turn = 0] = layout.still.moai;
  m.root.position.set(u, 0, v);
  m.root.rotation.y = turn;
  const buttons: Record<string, () => void> = {
    cool: () => m.cool(),
    'cool, still': () => m.cool(true),
  };
  return { root: m.root, update: m.update, buttons, focus: { u, v, span: 3 } };
}
