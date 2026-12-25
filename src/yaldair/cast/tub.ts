// Tubbs, the bathtub that ran in through the left wall on the same day. He stands on four gold
// paws and has a window in his side, so the level of the water shows. An octopus lives in him and
// floats on the water. The hole behind him has the shape of both.
import { type Group, MathUtils, Mesh, MeshLambertMaterial } from 'three';
import { type Vec3, clamp01, ease, kit, smooth, unitBox } from '../../lib/box-kit';
import type { Model } from '../scene/types';

export interface Tub extends Model {
  readonly update: (dt: number, t: number) => void;
  /** The water level, 0 to 1. Null is no value: the water turns grey at its last level. */
  setLevel(k: number | null): void;
  /** Empty: his legs give way and the octopus rests his dizzy head on the edge. `still`: with no motion. */
  setEmpty(on: boolean, still?: boolean): void;
}

const ENAMEL = '#ff7ab8';
const ENAMEL_DARK = '#d9508f';
const GOLD = '#f2b632';
const OCTO = '#ff8a2b';
const OCTO_DARK = '#d9661a';
const WATER = '#2fd0e0';
const NO_WATER = '#8b919b';
/** The height of the tub floor over the ground, and the height of the water when it is full. */
const LEGS = 0.3;
const DEEP = 0.56;
/** The seconds to fall and to stand up again. */
const FALL = 0.7;
const RISE = 0.9;

export function buildTub(): Tub {
  const k = kit();
  const d = kit(k.paint, false);

  // The body moves down when the legs give way.
  const body = k.sub([0, LEGS, 0]);
  k.box([1.3, 0.1, 0.62], [0, 0.03, 0], ENAMEL_DARK, null, body);
  k.box([1.34, 0.62, 0.1], [0, 0.36, -0.32], ENAMEL, null, body);
  for (const s of [-1, 1]) {
    k.box([0.12, 0.6, 0.66], [s * 0.67, 0.38, 0], ENAMEL, [0, 0, s * -0.12], body);
    k.box([0.14, 0.62, 0.12], [s * 0.6, 0.36, 0.32], ENAMEL, null, body);
    k.box([0.16, 0.1, 0.84], [s * 0.76, 0.7, 0], '#ffd3e6', null, body);
  }
  k.box([1.3, 0.12, 0.12], [0, 0.11, 0.32], ENAMEL, null, body);
  k.box([1.4, 0.1, 0.14], [0, 0.7, 0.35], '#ffd3e6', null, body);
  k.box([1.4, 0.1, 0.14], [0, 0.7, -0.35], '#ffd3e6', null, body);
  // The marks of the level, at the edge of the window.
  for (let i = 1; i <= 3; i++)
    k.box([0.12, 0.03, 0.02], [0.47, 0.1 + (DEEP * i) / 4, 0.375], '#ffffff', null, body);

  // The shower pipe.
  k.beam([-0.62, 0.7, -0.36], [-0.62, 1.42, -0.36], 0.06, GOLD, body);
  k.beam([-0.62, 1.4, -0.36], [-0.4, 1.46, -0.16], 0.06, GOLD, body);
  k.cyl(0.13, 0.06, [-0.38, 1.41, -0.14], GOLD, [0.3, 0, -0.3], body);

  // The legs, one pair for each side. They turn out when he falls.
  const legs = [-1, 1].map((s) => {
    const g = k.sub([s * 0.52, LEGS + 0.04, 0]);
    for (const z of [-0.24, 0.28]) {
      k.box([0.13, 0.2, 0.13], [0, -0.12, z], GOLD, null, g);
      k.box([0.22, 0.12, 0.26], [s * 0.03, -0.27, z + 0.05], GOLD, null, g);
      for (const x of [-0.07, 0, 0.07])
        k.box([0.045, 0.05, 0.03], [s * 0.03 + x, -0.3, z + 0.19], '#fff3cf', null, g);
    }
    return g;
  });

  // The octopus. His head is over the edge when the tub is full.
  const octo = k.sub([0.12, 0, -0.04], body);
  k.box([0.56, 0.5, 0.44], [0, 0.3, 0], OCTO, null, octo);
  k.box([0.46, 0.12, 0.36], [0, 0.6, 0], OCTO, null, octo);
  k.box([0.09, 0.08, 0.02], [0.19, 0.18, 0.225], OCTO_DARK, null, octo);
  k.box([0.07, 0.06, 0.02], [-0.21, 0.42, 0.225], OCTO_DARK, null, octo);
  // The shower cap.
  k.box([0.6, 0.08, 0.48], [0, 0.6, 0], '#ffffff', null, octo);
  k.box([0.5, 0.18, 0.4], [0, 0.7, 0], '#a86bf0', null, octo);
  for (const [x, z] of [
    [-0.14, 0.1],
    [0.12, 0.12],
    [0.02, -0.08],
  ] as const)
    k.box([0.08, 0.02, 0.08], [x, 0.795, z], '#ffffff', null, octo);
  k.box([0.18, 0.05, 0.02], [0, 0.15, 0.225], '#6b2a10', null, octo);

  // The eyes: open, and the two crosses of the dizzy face.
  const eyes = d.sub([0, 0.36, 0.23], octo);
  const dizzy = d.sub([0, 0.36, 0.23], octo);
  for (const s of [-1, 1]) {
    d.box([0.18, 0.2, 0.03], [s * 0.13, 0, 0], '#ffffff', null, eyes);
    d.box([0.09, 0.11, 0.02], [s * 0.11, -0.02, 0.02], '#20140e', null, eyes);
    for (const r of [-0.8, 0.8])
      d.box([0.2, 0.045, 0.02], [s * 0.13, 0, 0], '#4a1c0a', [0, 0, r], dizzy);
  }

  // Two arms rest on the edge of the tub. One arm waves a brush.
  const rest = k.sub([0, 0.72, 0.4], body);
  for (const x of [-0.26, 0.42]) {
    k.box([0.13, 0.1, 0.3], [x, 0.07, -0.08], OCTO, null, rest);
    k.box([0.12, 0.26, 0.1], [x, -0.05, 0.08], OCTO, [0.12, 0, 0], rest);
    k.box([0.13, 0.1, 0.13], [x + 0.02, -0.18, 0.12], OCTO_DARK, null, rest);
  }
  const arm = k.sub([0.3, 0.3, 0.02], octo);
  k.beam([0, 0, 0], [0.3, 0.12, 0.04], 0.12, OCTO, arm);
  k.beam([0.29, 0.08, 0.04], [0.36, 0.42, 0.06], 0.1, OCTO, arm);
  k.beam([0.2, 0.42, 0.08], [0.56, 0.5, 0.08], 0.05, '#8a5a35', arm);
  k.box([0.2, 0.09, 0.1], [0.56, 0.55, 0.08], '#ffe45c', [0, 0, 0.22], arm);

  // The foam floats on the water.
  const foam = d.sub([0, 0, 0], body);
  for (const [x, z, s] of [
    [-0.42, 0.12, 0.2],
    [-0.28, 0.2, 0.14],
    [-0.46, -0.1, 0.15],
    [0.5, 0.16, 0.16],
    [0.52, -0.02, 0.12],
  ] as const)
    d.box([s, s * 0.7, s], [x, s * 0.25, z], '#f4fdff', [0, x * 3, 0], foam);

  k.fuse();
  d.fuse();

  const waterMat = new MeshLambertMaterial({ color: WATER, emissive: '#06414a' });
  const water = new Mesh(unitBox, waterMat);
  water.position.set(0, 0.08, 0);
  body.add(water);
  // The window. The water shows through it.
  const glass = new Mesh(
    unitBox,
    new MeshLambertMaterial({ color: '#e6fbff', transparent: true, opacity: 0.16 }),
  );
  glass.scale.set(1.08, 0.5, 0.02);
  glass.position.set(0, 0.4, 0.35);
  body.add(glass);
  // The water that runs from the shower while the level goes up.
  const stream = new Mesh(unitBox, waterMat);
  stream.visible = false;
  body.add(stream);

  const live = waterMat.color.clone();
  const dull = waterMat.color.clone().set(NO_WATER);
  let level = 0.8;
  let levelTo = 0.8;
  let known = 1;
  let knownTo = 1;
  // 0 he stands, 1 he lies flat. The time of the last change drives the motion.
  let empty = false;
  let clock = 9;

  function update(dt: number, t: number): void {
    clock += dt;
    const to = empty ? 0 : levelTo;
    level = MathUtils.damp(level, to, 2.2, dt);
    known = MathUtils.damp(known, knownTo, 4, dt);
    waterMat.color.lerpColors(dull, live, known);

    // The fall speeds up and ends with one small bounce. He gets up with a small stretch.
    const f = clamp01(clock / (empty ? FALL : RISE));
    const flat = empty
      ? Math.min(1, (f / 0.6) ** 2) - (f > 0.6 ? Math.sin(((f - 0.6) / 0.4) * Math.PI) * 0.14 : 0)
      : 1 - smooth(f) - Math.sin(f * Math.PI) * 0.08;
    const limp = empty ? ease(clock / (FALL * 1.4)) : 1 - smooth(f);

    body.position.y = LEGS - flat * (LEGS - 0.03);
    body.rotation.z = flat * 0.05 + Math.sin(t * 1.1) * 0.006 * (1 - flat);
    legs.forEach((g, i) => {
      const s = i ? 1 : -1;
      g.rotation.z = s * flat * 1.35;
      g.position.x = s * (0.52 + flat * 0.2);
      g.position.y = LEGS + 0.04 - flat * 0.2;
    });

    const h = Math.max(0.004, level * DEEP);
    const top = 0.08 + h;
    water.scale.set(1.2, h, 0.6);
    water.position.y = 0.08 + h / 2;
    water.visible = level > 0.01;
    foam.position.y = top + Math.sin(t * 1.7) * 0.008;
    foam.visible = level > 0.04;
    const rising = to - level;
    stream.visible = !empty && rising > 0.02;
    if (stream.visible) {
      stream.scale.set(0.09, 1.38 - top, 0.09);
      stream.position.set(-0.38, top + (1.38 - top) / 2, -0.12);
    }

    // He floats: his head goes down with the water.
    const bob = Math.sin(t * 1.7 + 0.6) * 0.018 * (1 - limp);
    octo.position.y = MathUtils.lerp(0.12 + level * 0.5 + bob, 0.62, limp);
    octo.position.z = -0.04 + limp * 0.14;
    octo.rotation.x = limp * 0.12;
    octo.rotation.z = Math.sin(t * 0.9) * 0.05 * (1 - limp) + limp * 0.32;
    arm.rotation.z = Math.sin(t * 2.1) * 0.16 * (1 - limp) - limp * 1.5;
    eyes.visible = limp < 0.5;
    dizzy.visible = !eyes.visible;
  }
  update(0, 0);

  return {
    root: k.g,
    height: 1.8,
    update,
    setLevel(v) {
      knownTo = v === null ? 0 : 1;
      if (v !== null) levelTo = clamp01(v);
    },
    setEmpty(on, still = false) {
      if (on !== empty) {
        empty = on;
        clock = 0;
      }
      if (still) {
        clock = 9;
        level = empty ? 0 : levelTo;
      }
    },
  };
}

const PLASTER = '#d6cbbb';
const PLASTER_DARK = '#a89c8b';
const NIGHT = '#141c3a';
/** The rows of the hole, from the floor up. Each has its two edges along the wall. */
const SHAPE: readonly (readonly [number, number])[] = [
  [-0.72, 0.72],
  [-0.66, 0.68],
  [-0.84, 0.82],
  [-0.86, 0.88],
  [-0.92, 0.9],
  [-0.74, 0.62],
  [-0.72, 0.84],
  [-0.7, 0.9],
  [-0.68, 0.46],
  [-0.62, 0.3],
];
const ROW = 0.19;

/**
 * The hole that he made. The origin is on the floor at the inner face of the left wall, and +x is
 * the room. The camera looks along that wall, so the gap alone is hard to see. The piece of wall
 * that he took with him stands behind him, turned to the viewer, with his shape cut out of it.
 */
export function tubHole(): Group {
  const k = kit();
  // The gap in the wall, with cracks at its edge.
  const top = SHAPE.length * ROW;
  SHAPE.forEach(([a, b], i) => {
    const y = (i + 0.5) * ROW;
    k.box([0.02, ROW, b - a], [0.012, y, -(a + b) / 2], NIGHT);
    for (const z of [a, b])
      k.box([0.05, ROW * 0.9, 0.1], [0.02, y, -z], PLASTER_DARK, [i * 0.7, 0, 0]);
  });
  for (const [z, y, r, l] of [
    [0.5, top + 0.2, 0.5, 0.5],
    [-0.4, top + 0.16, -0.7, 0.42],
    [1.15, 1.2, 1.2, 0.4],
    [-1.15, 0.9, -1.1, 0.4],
  ] as const)
    k.box([0.02, l, 0.03], [0.012, y, z], '#6f665a', [r, 0, 0]);

  // The piece of wall. It turns on the far edge of the gap, like a door.
  const slab = k.sub([0.1, 0, -0.95]);
  slab.rotation.set(-0.06, 0.08, 0.02);
  const mid = 1.08;
  const half = 1.1;
  SHAPE.forEach(([a, b], i) => {
    const y = (i + 0.5) * ROW;
    const jag = (i % 3) * 0.05;
    k.box([half + a, ROW, 0.12], [mid + (a - half) / 2, y, 0], PLASTER, null, slab);
    k.box([half - b - jag, ROW, 0.12], [mid + (half + b - jag) / 2, y, 0], PLASTER, null, slab);
    k.box([b - a + 0.04, ROW, 0.03], [mid + (a + b) / 2, y, -0.03], NIGHT, null, slab);
    k.box([0.05, ROW * 0.8, 0.13], [mid + a, y, 0.004], PLASTER_DARK, [0, 0, i], slab);
    k.box([0.05, ROW * 0.8, 0.13], [mid + b, y, 0.004], PLASTER_DARK, [0, 0, i * 1.7], slab);
  });
  k.box([1.5, 0.26, 0.12], [0.8, top + 0.13, 0], PLASTER, null, slab);
  k.box([0.45, 0.16, 0.12], [1.72, top + 0.06, 0], PLASTER, [0, 0, -0.3], slab);

  // The chunks on the floor.
  for (const [x, z, s, r] of [
    [0.3, 0.95, 0.26, 0.4],
    [0.55, 1.12, 0.15, 1.1],
    [0.2, 1.3, 0.13, 0.2],
    [1.95, -0.55, 0.22, 0.8],
    [2.12, -0.2, 0.12, 0.3],
    [0.24, -0.6, 0.18, 1.4],
  ] as const) {
    const p: Vec3 = [x, s * 0.3, z];
    k.box([s, s * 0.6, s * 0.8], p, x > 1 ? PLASTER_DARK : PLASTER, [0.1, r, 0.12]);
  }
  k.fuse();
  return k.g;
}
