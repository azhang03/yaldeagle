// Peerless alone on a floor: /?crash=peerless. The buttons wake him, and they move the idle cycle
// to the start of an aura. Options for a picture:
//   &aura=centipede|spider|bee&s=<seconds>  holds the cycle at this second of the show
//   &up=1                                   he is awake, at the end state
import { Group, Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';
import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { buildPeerless, type Peerless } from './peerless';
import { AURAS, PERIOD, startOf } from './peerless-cycle';
import { stagePeerless } from './peerless-stage';

/** Peerless at his place of a floor plan, with the buttons and the options of his demo pages. */
export function peerlessAt(layout: Layout): {
  model: Peerless;
  buttons: Record<string, () => void>;
} {
  const q = new URLSearchParams(location.search);
  const held = AURAS.find((name) => name === q.get('aura'));
  const second = Number(q.get('s'));
  let shift = 0;
  const wall = (): number => Date.now() / 1000;
  const model = buildPeerless(
    held ? () => startOf(held) + (Number.isFinite(second) ? second : 0) : () => wall() + shift,
  );
  const [u, v, turn = 0] = layout.still.clippy;
  model.root.position.set(u, 0, v);
  model.root.rotation.y = turn;
  if (q.get('up') === '1') model.setUp(true, true);

  const buttons: Record<string, () => void> = {
    up: () => model.setUp(true),
    'up, still': () => model.setUp(true, true),
    down: () => model.setUp(false),
    'down, still': () => model.setUp(false, true),
  };
  for (const name of AURAS) {
    buttons[name] = () => {
      shift = startOf(name) - (wall() % PERIOD);
    };
  }
  return { model, buttons };
}

export function demo(layout: Layout): Demo {
  const staged = stagePeerless(layout).layout;
  const { model, buttons } = peerlessAt(staged);
  const [u, v] = staged.still.clippy;
  const floor = new Mesh(new PlaneGeometry(14, 14), new MeshLambertMaterial({ color: '#4d5266' }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(u, 0, v);
  floor.receiveShadow = true;
  const root = new Group();
  root.add(floor, model.root);
  return { root, update: model.update, buttons, focus: { u, v, span: 5 } };
}
