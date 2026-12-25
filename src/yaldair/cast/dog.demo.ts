import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { buildDog } from './dog';

export function demo(layout: Layout): Demo {
  const m = buildDog();
  const [u, v, turn = 0] = layout.still.dog;
  m.root.position.set(u, 0, v);
  m.root.rotation.y = turn;
  const buttons: Record<string, () => void> = {};
  for (const n of [0, 0.3, 0.6, 1]) {
    buttons[`heat ${n}`] = () => m.setHeat(n);
    buttons[`load ${n}`] = () => m.setLoad(n);
    buttons[`dials ${n}`] = () => m.setDials([{ share: n }, { share: n * 0.7 }, { share: 1 - n }]);
  }
  buttons['dials null'] = () => m.setDials([{ share: null }, { share: null }, { share: null }]);
  return { root: m.root, update: m.update, buttons, focus: { u, v, span: 3 } };
}
