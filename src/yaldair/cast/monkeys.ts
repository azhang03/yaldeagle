// The three wise monkeys as the crew of the control tower, at a broken console. The first covers
// his eyes and has the radar, the second covers his ears and wears the headset over his hands, and
// the third covers his mouth and has the microphone.
import { CircleGeometry, Mesh, MeshBasicMaterial } from 'three';
import { type Vec3, kit, smooth } from '../../lib/box-kit';
import type { Model } from '../scene/types';

const SKIN = '#eec08f';
const DARK = '#1d1a1c';
const CREW = [
  { x: -0.76, fur: '#8a4f2b', shirt: '#f04a3e' },
  { x: 0, fur: '#5f3a26', shirt: '#ffc53a' },
  { x: 0.76, fur: '#b0713c', shirt: '#38b3e8' },
] as const;
/** The seconds from one peek to the next, and from one shake of the heads to the next. */
const PEEK = 11;
const SHAKE = 8;

/** 0 to 1 and back to 0, from a to b, with soft ends of length e. */
const pulse = (t: number, a: number, b: number, e: number): number =>
  smooth((t - a) / e) * (1 - smooth((t - b + e) / e));

export function buildMonkeys(): Model & { readonly update: (dt: number, t: number) => void } {
  const k = kit();

  const heads = CREW.map(({ x, fur, shirt }, i) => {
    // The body sits on a crate.
    k.box([0.44, 0.26, 0.36], [x, 0.13, -0.12], '#7a6a58');
    k.box([0.36, 0.38, 0.28], [x, 0.44, -0.1], shirt);
    k.box([0.3, 0.07, 0.24], [x, 0.65, -0.08], '#ffffff');
    const g = k.sub([x, 0.67, -0.06]);
    g.scale.setScalar(0.88);
    k.box([0.44, 0.38, 0.36], [0, 0.22, 0], fur, null, g);
    k.box([0.3, 0.08, 0.26], [0, 0.44, 0], fur, null, g);
    for (const s of [-1, 1]) {
      k.cyl(0.14, 0.07, [s * 0.29, 0.26, 0], fur, [Math.PI / 2, 0, 0], g);
      k.cyl(0.09, 0.02, [s * 0.29, 0.26, 0.04], SKIN, [Math.PI / 2, 0, 0], g);
      k.box([0.19, 0.17, 0.04], [s * 0.09, 0.27, 0.185], SKIN, null, g);
      k.box([0.09, 0.11, 0.02], [s * 0.09, 0.27, 0.21], '#ffffff', null, g);
      k.box([0.055, 0.075, 0.02], [s * 0.08, 0.26, 0.222], DARK, null, g);
    }
    k.box([0.32, 0.17, 0.12], [0, 0.11, 0.2], SKIN, null, g);
    k.box([0.05, 0.025, 0.01], [-0.03, 0.16, 0.262], '#7a4a2a', null, g);
    k.box([0.05, 0.025, 0.01], [0.04, 0.16, 0.262], '#7a4a2a', null, g);
    if (i !== 2) k.box([0.16, 0.035, 0.01], [0, 0.075, 0.262], '#7a2f2a', null, g);
    // The headset band.
    k.box([0.5, 0.05, 0.08], [0, 0.49, 0], '#2b2f3a', null, g);
    return g;
  });

  const hand = (p: Vec3, parent = heads[0], w = 0.19): void =>
    k.box([w, 0.17, 0.09], p, SKIN, null, parent);

  // The first: a hand on each eye. The left arm of the picture moves for the peek.
  const [first, second, third] = heads;
  const furs = CREW.map((c) => c.fur);
  const peeker = k.sub([-0.2, -0.1, 0.06], first);
  k.beam([0, 0, 0], [-0.1, 0.16, 0.2], 0.11, furs[0] ?? DARK, peeker);
  k.beam([-0.1, 0.14, 0.2], [0.08, 0.34, 0.2], 0.1, furs[0] ?? DARK, peeker);
  k.box([0.2, 0.18, 0.09], [0.1, 0.37, 0.2], SKIN, null, peeker);
  k.beam([0.2, -0.1, 0.06], [0.3, 0.06, 0.26], 0.11, furs[0] ?? DARK, first);
  k.beam([0.3, 0.04, 0.26], [0.13, 0.24, 0.26], 0.1, furs[0] ?? DARK, first);
  hand([0.1, 0.27, 0.26], first, 0.2);
  for (const s of [-1, 1]) k.box([0.06, 0.16, 0.14], [s * 0.38, 0.26, 0], '#2b2f3a', null, first);

  // The second: a hand on each ear, with the big headset on top of the hands.
  for (const s of [-1, 1]) {
    k.beam([s * 0.2, -0.12, 0.02], [s * 0.48, 0.06, 0.05], 0.11, furs[1] ?? DARK, second);
    k.beam([s * 0.48, 0.04, 0.05], [s * 0.36, 0.26, 0.05], 0.11, furs[1] ?? DARK, second);
    k.box([0.09, 0.22, 0.2], [s * 0.36, 0.28, 0.03], SKIN, null, second);
    k.box([0.09, 0.26, 0.24], [s * 0.45, 0.28, 0.03], '#ff5a4d', null, second);
  }
  k.box([0.98, 0.06, 0.1], [0, 0.55, 0.03], '#2b2f3a', null, second);

  // The third: one hand on the mouth. The other holds the microphone far away.
  k.beam([-0.2, -0.1, 0.04], [-0.3, 0.02, 0.28], 0.11, furs[2] ?? DARK, third);
  k.beam([-0.3, 0.02, 0.28], [-0.05, 0.09, 0.3], 0.1, furs[2] ?? DARK, third);
  hand([0, 0.1, 0.3], third, 0.26);
  const reach = k.sub([0.93, 0.56, -0.04]);
  k.beam([0, 0, 0], [0.27, 0.27, 0.2], 0.11, furs[2] ?? DARK, reach);
  k.box([0.13, 0.13, 0.13], [0.28, 0.3, 0.21], SKIN, null, reach);
  k.beam([0.28, 0.28, 0.22], [0.27, 0.5, 0.24], 0.07, '#2b2f3a', reach);
  k.box([0.15, 0.15, 0.15], [0.27, 0.56, 0.24], '#c9ced8', null, reach);
  for (const s of [-1, 1]) k.box([0.06, 0.16, 0.14], [s * 0.38, 0.26, 0], '#2b2f3a', null, third);

  // The console. It is low, so the crew shows over it. The right end is broken off.
  k.box([1.6, 0.34, 0.34], [-0.29, 0.17, 0.42], '#46536b');
  k.box([1.66, 0.05, 0.4], [-0.29, 0.36, 0.42], '#5d6c88', [0.12, 0, 0]);
  k.box([0.5, 0.3, 0.34], [0.8, 0.13, 0.46], '#46536b', [0, -0.2, -0.22]);
  k.box([0.52, 0.05, 0.38], [0.84, 0.3, 0.46], '#5d6c88', [0.1, -0.2, -0.22]);
  const buttons = ['#ff5a4d', '#ffc53a', '#4be08a', '#38b3e8'];
  for (let i = 0; i < 8; i++)
    k.box(
      [0.075, 0.04, 0.075],
      [-0.22 + (i % 4) * 0.17, 0.4 - Math.floor(i / 4) * 0.02, 0.36 + Math.floor(i / 4) * 0.13],
      buttons[(i * 3 + 1) % 4] ?? DARK,
    );

  // The radar, in front of the monkey who does not look.
  const radar = k.sub([-0.76, 0.34, 0.56]);
  radar.rotation.x = -0.75;
  k.cyl(0.3, 0.1, [0, 0, 0], '#2b3347', [Math.PI / 2, 0, 0], radar);
  k.cyl(0.25, 0.02, [0, 0, 0.05], '#0b3b22', [Math.PI / 2, 0, 0], radar);

  // The tower leans behind them.
  const tower = k.sub([0.42, 0, -0.72]);
  tower.rotation.z = -0.12;
  tower.scale.setScalar(0.84);
  k.box([0.32, 1.3, 0.32], [0, 0.65, 0], '#e8e2d6', null, tower);
  k.box([0.34, 0.16, 0.34], [0, 0.72, 0], '#f04a3e', null, tower);
  k.box([0.34, 0.16, 0.34], [0, 1.08, 0], '#f04a3e', null, tower);
  k.box([0.72, 0.08, 0.6], [0, 1.32, 0], '#e8e2d6', null, tower);
  k.box([0.62, 0.26, 0.5], [0, 1.49, 0], '#6fd8c8', null, tower);
  for (const x of [-0.31, -0.1, 0.1, 0.31])
    k.box([0.03, 0.26, 0.52], [x, 1.49, 0], '#e8e2d6', null, tower);
  k.box([0.76, 0.22, 0.6], [0, 1.73, 0], '#f04a3e', null, tower);

  // The dish on its post.
  k.beam([-0.5, 0, -0.72], [-0.46, 1.05, -0.72], 0.09, '#8b8f98');
  const dish = k.sub([-0.46, 1.09, -0.72]);
  k.box([0.5, 0.32, 0.06], [0, 0.18, 0], '#dfe6ee', [-0.3, 0, 0], dish);
  for (const s of [-1, 1])
    k.box([0.18, 0.28, 0.06], [s * 0.3, 0.18, 0.05], '#dfe6ee', [-0.3, s * -0.6, 0], dish);
  k.beam([0, 0.14, 0], [0, 0.24, 0.3], 0.04, '#8b8f98', dish);
  k.box([0.08, 0.08, 0.08], [0, 0.24, 0.3], '#ff5a4d', null, dish);

  k.fuse();

  k.label('TOWER', 0.7, 0.19, [0, 1.73, 0.31], '#ffffff', '#c9352b', tower);

  const sweep = new Mesh(
    new CircleGeometry(0.235, 8, 0, 1.1),
    new MeshBasicMaterial({ color: '#4dff9a' }),
  );
  sweep.position.z = 0.064;
  const blip = new Mesh(new CircleGeometry(0.03, 6), sweep.material);
  blip.position.set(0.1, 0.09, 0.066);
  radar.add(sweep, blip);

  function update(_dt: number, t: number): void {
    sweep.rotation.z = -t * 1.6;
    dish.rotation.y = t * 0.5;
    const peek = pulse(t % PEEK, 6, 8.2, 0.35);
    peeker.rotation.z = peek * 0.62;
    peeker.position.y = -0.1 - peek * 0.1;
    if (first) first.rotation.set(peek * 0.12, 0, Math.sin(t * 0.8) * 0.03);
    for (const [g, shift] of [
      [second, 0],
      [third, 2.6],
    ] as const) {
      const at = (t + shift) % SHAKE;
      const turn = Math.sin(at * 7) * 0.26 * pulse(at, 3, 4.9, 0.4);
      g?.rotation.set(0, turn, Math.sin(t * 0.7 + shift) * 0.03);
    }
    reach.rotation.z = Math.sin(t * 1.1) * 0.05;
  }
  update(0, 0);
  return { root: k.g, height: 1.6, update };
}
