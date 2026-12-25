// The three wise monkeys as the crew of the control tower, on stools at a broken console. The first
// wears a red blindfold and has the radar, the second wears yellow headphones, and the third has
// blue tape over his mouth.
import { CircleGeometry, Euler, type Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { type Vec3, kit, smooth } from '../../lib/box-kit';
import type { Model } from '../scene/types';

const FUR = '#b4521e';
const FUR_LIGHT = '#c8652a';
const BEIGE = '#ffcb94';
const NOSE = '#d9541e';
const LINE = '#7a3216';
const BLACK = '#0d0b0d';
const GLOVE = '#ffffff';
const RED = '#ff2f2a';
const YELLOW = '#ffc81f';
const BLUE = '#36a8ff';
const BAND = '#20232b';
/** The top of the stools, and the neck above it. */
const SEAT = 0.2;
const NECK = 0.53;
/** The heads lean back, so the faces look up at the camera. */
const LEAN = -0.26;
/** The seconds from one pat of the glove to the next, and from one shrug to the next. */
const PAT = 7;
const SHRUG = 6.5;
/** The nods in one second, times 2 pi. */
const BEAT = 9.4;

/** 0 to 1 and back to 0, from a to b, with soft ends of length e. */
const pulse = (t: number, a: number, b: number, e: number): number =>
  smooth((t - a) / e) * (1 - smooth((t - b + e) / e));

export function buildMonkeys(): Model & { readonly update: (dt: number, t: number) => void } {
  const k = kit();

  /** A pear on a stool, with a belly. Gives the head, which turns on the neck. */
  function monkey(x: number, z: number): Group {
    k.cyl(0.2, 0.03, [x, 0.015, z], '#7f97c4');
    k.cyl(0.07, 0.14, [x, 0.09, z], '#7f97c4');
    k.cyl(0.29, 0.06, [x, SEAT - 0.03, z], '#a9c0ea');
    // Each layer is two crossed boxes, so its corners are cut.
    const layers = [
      [0.6, 0.1, 0.5, 0.05],
      [0.76, 0.24, 0.62, 0.2],
      [0.66, 0.11, 0.54, 0.375],
      [0.5, 0.12, 0.42, 0.48],
    ] as const;
    for (const [w, h, d, y] of layers) {
      k.box([w, h, d * 0.68], [x, SEAT + y, z], FUR);
      k.box([w * 0.8, h, d], [x, SEAT + y, z], FUR);
    }
    // The belly: a slab over the bulge, and one that leans back to the neck.
    k.box([0.38, 0.06, 0.06], [x, SEAT + 0.07, z + 0.25], BEIGE);
    k.box([0.52, 0.23, 0.06], [x, SEAT + 0.205, z + 0.31], BEIGE);
    k.box([0.44, 0.27, 0.06], [x, SEAT + 0.42, z + 0.255], BEIGE, [-0.5, 0, 0]);

    const head = k.sub([x, SEAT + NECK, z]);
    k.box([0.58, 0.32, 0.4], [0, 0.23, 0], FUR, null, head);
    k.box([0.48, 0.45, 0.36], [0, 0.23, 0], FUR, null, head);
    k.box([0.46, 0.34, 0.47], [0, 0.23, 0], FUR, null, head);
    // The tuft.
    k.box([0.2, 0.07, 0.2], [0, 0.47, 0.06], FUR_LIGHT, [-0.1, 0, 0], head);
    k.box([0.13, 0.09, 0.13], [0.01, 0.53, 0.05], FUR_LIGHT, [-0.25, 0, -0.1], head);
    k.box([0.07, 0.09, 0.07], [0.03, 0.6, 0.01], FUR_LIGHT, [-0.4, 0, -0.35], head);
    // The face: a lobe around each eye and a wide muzzle.
    for (const s of [-1, 1]) k.box([0.216, 0.2, 0.03], [s * 0.107, 0.27, 0.24], BEIGE, null, head);
    k.box([0.48, 0.14, 0.06], [0, 0.12, 0.23], BEIGE, null, head);
    k.box([0.4, 0.19, 0.12], [0, 0.11, 0.26], BEIGE, null, head);
    k.box([0.1, 0.05, 0.05], [0, 0.2, 0.325], NOSE, null, head);
    k.box([0.05, 0.03, 0.05], [0, 0.165, 0.32], NOSE, null, head);
    return head;
  }

  /** Tall black beads with a tiny light dot. */
  function eyes(head: Group, size = 1): void {
    for (const s of [-1, 1]) {
      k.box([0.056 * size, 0.15 * size, 0.02], [s * 0.11, 0.285, 0.26], BLACK, null, head);
      k.box([0.08 * size, 0.11 * size, 0.02], [s * 0.11, 0.285, 0.261], BLACK, null, head);
      k.box([0.018, 0.02, 0.01], [s * 0.11 - 0.014, 0.322, 0.272], GLOVE, null, head);
    }
  }

  function ears(head: Group): void {
    const flat: Vec3 = [Math.PI / 2, 0, 0];
    for (const s of [-1, 1]) {
      k.cyl(0.135, 0.07, [s * 0.33, 0.24, -0.02], FUR, flat, head);
      k.cyl(0.09, 0.02, [s * 0.34, 0.24, 0.022], BEIGE, flat, head);
    }
  }

  function smile(head: Group, w: number, y: number): void {
    k.box([w, 0.022, 0.01], [0, y, 0.322], LINE, null, head);
    for (const s of [-1, 1])
      k.box(
        [0.05, 0.022, 0.01],
        [s * (w / 2 + 0.015), y + 0.013, 0.322],
        LINE,
        [0, 0, s * 0.7],
        head,
      );
  }

  /** An open glove with three fingers up and the thumb on the side s. The palm is at p with turn r. */
  function glove(p: Vec3, r: Vec3, s: number, parent: Group): void {
    const turn = new Euler(...r);
    const part = (size: Vec3, x: number, y: number, tilt = 0): void => {
      const v = new Vector3(x, y, 0).applyEuler(turn);
      k.box(size, [p[0] + v.x, p[1] + v.y, p[2] + v.z], GLOVE, [r[0], r[1], r[2] + tilt], parent);
    };
    part([0.21, 0.15, 0.15], 0, 0);
    part([0.16, 0.19, 0.19], 0, 0);
    for (const i of [-1, 0, 1])
      part([0.078, 0.1, 0.12], i * 0.078, 0.115 - Math.abs(i) * 0.015, i * -0.2);
    part([0.075, 0.12, 0.11], s * 0.12, 0.01, s * -0.8);
  }

  // The first: a blindfold with a knot and two tails, and a grin.
  const blind = monkey(-0.84, -0.08);
  ears(blind);
  k.box([0.62, 0.17, 0.44], [0, 0.295, 0], RED, null, blind);
  k.box([0.5, 0.17, 0.55], [0, 0.295, 0.005], RED, null, blind);
  k.box([0.12, 0.13, 0.12], [-0.26, 0.37, -0.2], RED, [0, 0, 0.4], blind);
  k.box([0.22, 0.09, 0.04], [-0.32, 0.48, -0.22], RED, [0, 0, -0.95], blind);
  k.box([0.18, 0.09, 0.04], [-0.33, 0.37, -0.22], RED, [0, 0, -0.1], blind);
  smile(blind, 0.2, 0.09);
  k.box([0.15, 0.04, 0.01], [0, 0.06, 0.322], GLOVE, null, blind);
  glove([-1.08, 0.46, 0.36], [1.9, 0, -0.1], 1, k.g);
  const feeler = k.sub([-0.62, 0.52, 0]);
  glove([0, 0, 0.46], [1.9, 0, 0.1], -1, feeler);

  // The second: big headphones. Both gloves are on his belly, and one of them nods
  // with the head.
  const music = monkey(0, -0.16);
  eyes(music);
  smile(music, 0.17, 0.065);
  const arch: readonly Vec3[] = [
    [0.33, 0.3, -0.02],
    [0.32, 0.45, -0.02],
    [0.2, 0.555, -0.02],
    [0, 0.585, -0.02],
  ];
  for (const s of [-1, 1]) {
    const side: Vec3 = [0, 0, Math.PI / 2];
    k.cyl(0.15, 0.08, [s * 0.32, 0.23, 0], BAND, side, music);
    k.cyl(0.18, 0.1, [s * 0.4, 0.23, 0], YELLOW, side, music);
    k.cyl(0.12, 0.03, [s * 0.46, 0.23, 0], YELLOW, side, music);
    arch.slice(1).forEach(([x, y, z], i) => {
      const [x0, y0, z0] = arch[i] ?? [0, 0, 0];
      k.beam([s * x0, y0, z0], [s * x, y, z], 0.075, BAND, music);
    });
  }
  glove([-0.27, 0.38, 0.2], [-0.2, 0, -0.9], 1, k.g);
  glove([0.24, -0.26, 0.38], [0.1, 0, 0.8], -1, music);

  // The third: tape in a big X, and both palms up.
  const taped = monkey(0.84, -0.08);
  ears(taped);
  eyes(taped, 1.12);
  k.box([0.46, 0.085, 0.015], [0, 0.1, 0.328], BLUE, [0, 0, 0.45], taped);
  k.box([0.46, 0.085, 0.015], [0, 0.1, 0.338], BLUE, [0, 0, -0.45], taped);
  const palms = k.sub([0.84, 0.52, 0.2]);
  for (const s of [-1, 1]) glove([s * 0.37, 0, 0], [-0.6, 0, s * -0.95], -s, palms);

  // The console. It is low, so the bellies show over it. The right end is broken off.
  k.box([1.6, 0.15, 0.3], [-0.29, 0.075, 0.5], '#46536b');
  k.box([1.66, 0.04, 0.36], [-0.29, 0.16, 0.5], '#5d6c88', [0.12, 0, 0]);
  k.box([0.5, 0.13, 0.3], [0.8, 0.06, 0.54], '#46536b', [0, -0.2, -0.16]);
  k.box([0.52, 0.04, 0.34], [0.83, 0.14, 0.54], '#5d6c88', [0.1, -0.2, -0.16]);
  const buttons = ['#ff5a4d', '#ffc53a', '#4be08a', '#38b3e8'];
  for (let i = 0; i < 8; i++)
    k.box(
      [0.075, 0.04, 0.075],
      [-0.22 + (i % 4) * 0.17, 0.195 - Math.floor(i / 4) * 0.015, 0.44 + Math.floor(i / 4) * 0.13],
      buttons[(i * 3 + 1) % 4] ?? BLACK,
    );

  // The radar, in front of the monkey who does not look.
  const radar = k.sub([-0.84, 0.2, 0.56]);
  radar.rotation.x = -1.05;
  k.cyl(0.2, 0.08, [0, 0, 0], '#2b3347', [Math.PI / 2, 0, 0], radar);
  k.cyl(0.165, 0.02, [0, 0, 0.04], '#0b3b22', [Math.PI / 2, 0, 0], radar);
  k.box([0.035, 0.035, 0.01], [0.07, 0.06, 0.05], '#4dff9a', null, radar);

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
    new CircleGeometry(0.155, 8, 0, 1.1),
    new MeshBasicMaterial({ color: '#4dff9a' }),
  );
  sweep.position.z = 0.053;
  radar.add(sweep);

  function update(_dt: number, t: number): void {
    sweep.rotation.z = -t * 1.6;
    dish.rotation.y = t * 0.5;

    // He feels the air from side to side, and then pats what he finds.
    const pat = pulse(t % PAT, 4, 6.4, 0.5);
    const search = Math.sin(t * 1.3) * (1 - pat);
    feeler.rotation.y = search * 0.3 + pat * 0.35;
    feeler.position.y = 0.52 + search * search * 0.03 - pat * 0.05 * (1 + Math.sin(t * 9));
    blind.rotation.set(LEAN, 0.12 - search * 0.16, Math.sin(t * 0.9) * 0.05);

    const nod = Math.sin(t * BEAT);
    music.rotation.set(LEAN + 0.06 + nod * 0.07, 0, Math.sin(t * BEAT * 0.25) * 0.07);

    const shrug = pulse(t % SHRUG, 1.5, 4, 0.45);
    palms.position.y = 0.5 + shrug * 0.14 + Math.sin(t * 1.4) * 0.01;
    taped.position.y = SEAT + NECK - shrug * 0.03;
    taped.rotation.set(LEAN, -0.12, shrug * 0.16 + Math.sin(t * 0.7) * 0.03);
  }
  update(0, 0);
  return { root: k.g, height: 1.6, update };
}
