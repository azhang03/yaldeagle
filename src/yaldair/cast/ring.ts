// Bobber, the life ring. He sleeps on a heap of rubble. When a person is needed, he springs up,
// waves a glove, and holds up his sign.
import { MathUtils, Mesh, MeshBasicMaterial, PlaneGeometry } from 'three';
import { clamp01, kit, smooth, textCanvas, texture } from '../../lib/box-kit';
import type { Model } from '../scene/types';

export interface Ring extends Model {
  readonly update: (dt: number, t: number) => void;
  /** Up: he offers help. Down: he sleeps flat on the rubble. `still`: with no motion. */
  setUp(on: boolean, still?: boolean): void;
}

const RED = '#f5342c';
const WHITE = '#ffffff';
const ROPE = '#f0c25a';
/** The radius of the middle of the ring, and the height of that middle over his foot. */
const R = 0.45;
const MID = 0.6;
const PIECES = 16;

export function buildRing(): Ring {
  const k = kit();
  const d = kit(k.paint, false);

  // The rubble.
  for (const [x, z, s, r, c] of [
    [-0.42, 0.1, 0.4, 0.4, '#8d857a'],
    [0.4, 0.14, 0.42, 1.1, '#9b9286'],
    [0, -0.1, 0.5, 0.2, '#7d766c'],
    [-0.16, 0.42, 0.24, 0.9, '#9b9286'],
    [0.3, 0.48, 0.18, 0.7, '#7d766c'],
    [-0.62, -0.2, 0.22, 0.1, '#9b9286'],
  ] as const)
    k.box([s, s * 0.6, s * 0.9], [x, s * 0.28, z], c, [0.08, r, 0.1]);

  // The ring turns about his foot.
  const body = k.sub([0, 0.28, 0]);
  for (let i = 0; i < PIECES; i++) {
    const a = ((i + 0.5) / PIECES) * Math.PI * 2;
    // Four white bands: two pieces white, two pieces red.
    const white = Math.floor(i / 2) % 2 === 1;
    k.box(
      [0.235, white ? 0.29 : 0.27, white ? 0.27 : 0.25],
      [Math.sin(a) * R, MID + Math.cos(a) * R, 0],
      white ? WHITE : RED,
      [0, 0, -a],
      body,
    );
  }
  // The smile, on the lower part of the ring.
  k.box([0.3, 0.06, 0.03], [0, MID - R - 0.02, 0.135], '#4a0f12', null, body);
  for (const s of [-1, 1])
    k.box([0.12, 0.06, 0.03], [s * 0.18, MID - R + 0.02, 0.135], '#4a0f12', [0, 0, s * 0.7], body);

  // The eyes stand on the top of the ring.
  for (const s of [-1, 1])
    k.cyl(0.19, 0.16, [s * 0.2, MID + R + 0.12, 0.1], WHITE, [Math.PI / 2, 0, 0], body);
  const eyes = d.sub([0, MID + R + 0.11, 0.19], body);
  for (const s of [-1, 1])
    d.cyl(0.095, 0.02, [s * 0.18, 0, 0], '#17171d', [Math.PI / 2, 0, 0], eyes);
  const lids = d.sub([0, MID + R + 0.12, 0.19], body);
  for (const s of [-1, 1]) {
    d.cyl(0.195, 0.02, [s * 0.2, 0, 0], RED, [Math.PI / 2, 0, 0], lids);
    d.box([0.26, 0.045, 0.02], [s * 0.2, -0.05, 0.015], '#4a0f12', null, lids);
  }

  // The arms are rope, with big gloves. The right one of the picture waves.
  const wave = k.sub([R + 0.1, MID + 0.06, 0], body);
  k.beam([0, 0, 0], [0.24, 0.12, 0.04], 0.08, ROPE, wave);
  k.beam([0.23, 0.1, 0.04], [0.3, 0.42, 0.06], 0.08, ROPE, wave);
  k.box([0.22, 0.2, 0.12], [0.31, 0.52, 0.06], WHITE, null, wave);
  for (let i = 0; i < 3; i++)
    k.box([0.06, 0.14, 0.1], [0.235 + i * 0.075, 0.68, 0.06], WHITE, null, wave);
  k.box([0.12, 0.07, 0.1], [0.16, 0.54, 0.06], WHITE, [0, 0, -0.5], wave);

  const hold = k.sub([-R - 0.1, MID + 0.02, 0], body);
  // The sign is over his head, so it stays inside the walls of the narrow floor plan.
  k.beam([0, 0, 0], [-0.16, 0.08, 0.12], 0.08, ROPE, hold);
  k.box([0.17, 0.16, 0.16], [-0.17, 0.1, 0.14], WHITE, null, hold);
  k.beam([-0.21, -0.14, 0.14], [0.02, 0.9, 0.14], 0.05, '#8a5a35', hold);
  k.box([0.84, 0.42, 0.05], [0.18, 1.03, 0.14], WHITE, [0, 0, 0.07], hold);
  k.fuse();
  d.fuse();

  // The sign glows a little, so its word shows at night.
  const sign = new Mesh(
    new PlaneGeometry(0.78, 0.36),
    new MeshBasicMaterial({ map: texture(textCanvas('HELP?', 256, 118, '#d3201a', '#fff6e0')) }),
  );
  sign.position.set(0.18, 1.03, 0.17);
  sign.rotation.z = 0.07;
  hold.add(sign);

  let up = false;
  let clock = 9;
  let from = 0;
  let rise = 0;

  function update(dt: number, t: number): void {
    clock += dt;
    // Up on a spring that goes past the end and comes back. Down in a soft fall.
    rise = up
      ? 1 + (from - 1) * Math.exp(-4 * clock) * Math.cos(10 * clock)
      : from * (1 - smooth(clock / 0.7));
    const awake = clamp01(rise);

    body.position.y = 0.3 + (1 - awake) * 0.1 + Math.abs(Math.sin(t * 3)) * 0.03 * awake;
    body.position.z = MathUtils.lerp(0.55, 0.05, awake);
    body.rotation.x = MathUtils.lerp(-1.42, -0.2, rise) + Math.sin(t * 1.2) * 0.012;
    body.rotation.z = Math.sin(t * 1.5) * 0.06 * awake;

    // He blinks when he is awake.
    const open = awake > 0.35 && t % 4.3 > 0.14;
    eyes.visible = open;
    lids.visible = !open;
    eyes.position.x = Math.sin(t * 0.9) * 0.03;
    wave.rotation.z = MathUtils.lerp(-1.5, Math.sin(t * 7.5) * 0.3 - 0.1, awake);
    hold.rotation.z = MathUtils.lerp(0.15, Math.sin(t * 1.5 + 1) * 0.05, awake);
  }
  update(0, 0);

  return {
    root: k.g,
    height: 2.1,
    update,
    setUp(v, still = false) {
      if (v !== up) {
        from = rise;
        up = v;
        clock = 0;
      }
      if (still) clock = 9;
    },
  };
}
