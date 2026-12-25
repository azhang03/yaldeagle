import { Group } from 'three';
import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { buildTub, tubHole } from './tub';

export function demo(layout: Layout): Demo {
  const root = new Group();
  const m = buildTub();
  // He has the place at the left wall.
  const [u, v, turn = 0] = layout.still.koolaid;
  m.root.position.set(u, 0, v);
  m.root.rotation.y = turn;
  const hole = tubHole();
  hole.position.set(layout.bounds.u0, 0, v);
  root.add(m.root, hole);
  const buttons: Record<string, () => void> = {};
  for (const n of [0, 0.3, 0.6, 1, null]) buttons[`level ${n}`] = () => m.setLevel(n);
  buttons.empty = () => m.setEmpty(true);
  buttons['empty, still'] = () => m.setEmpty(true, true);
  buttons['stand up'] = () => m.setEmpty(false);
  return { root, update: m.update, buttons, focus: { u, v, span: 3 } };
}
