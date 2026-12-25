import { Group } from 'three';
import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { buildBeast } from './beast';

export function demo(layout: Layout): Demo {
  const root = new Group();
  const m = buildBeast();
  // He has the place at the left wall.
  const [u, v, turn = 0] = layout.still.koolaid;
  m.root.position.set(u, 0, v);
  m.root.rotation.y = turn;
  root.add(m.root);
  const buttons: Record<string, () => void> = {};
  for (const n of [1, 0.85, 0.7, 0.6, 0.45, 0.3, 0.2, 0.05, null])
    buttons[`level ${n}`] = () => m.setLevel(n);
  buttons.empty = () => m.setEmpty(true);
  buttons['empty, still'] = () => m.setEmpty(true, true);
  buttons['not empty'] = () => m.setEmpty(false);
  m.setLevel(1);
  return { root, update: m.update, buttons, focus: { u, v, span: 3.2 } };
}
