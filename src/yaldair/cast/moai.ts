// The stone head from the island, belted into a seat of the plane. He does nothing at all. At a
// big moment, sunglasses fall on his nose.
import { type Vec3, clamp01, kit, smooth } from '../../lib/box-kit';
import type { Model } from '../scene/types';

export interface Moai extends Model {
  readonly update: (dt: number, t: number) => void;
  /** The sunglasses fall on, stay for some time, and slide off. `still`: they are on at once. */
  cool(still?: boolean): void;
}

const STONE = '#b3a78f';
const STONE_DARK = '#8f846e';
const SEAT = '#12a08c';
const SEAT_DARK = '#0c7567';
/** The place of the sunglasses on the nose, in the space of the head. */
const ON: Vec3 = [0, 0.83, 0.37];
/** The motion of the sunglasses, in seconds: the fall, the bounces, the stay, and the slide. */
const FALL = 0.55;
const BOUNCE = 0.5;
const STAY = 20;
const SLIDE = 1.3;

export function buildMoai(): Moai {
  const k = kit();

  // The seat.
  for (const s of [-1, 1]) {
    k.box([0.08, 0.2, 0.5], [s * 0.36, 0.1, 0], '#7f8794');
    k.box([0.13, 0.12, 0.66], [s * 0.53, 0.68, 0.06], '#d5dae2');
    k.box([0.1, 0.42, 0.42], [s * 0.53, 0.42, 0.02], SEAT_DARK);
  }
  k.box([0.98, 0.2, 0.74], [0, 0.29, 0.04], SEAT);
  k.box([0.98, 1.3, 0.18], [0, 0.95, -0.4], SEAT, [-0.1, 0, 0]);
  k.box([0.72, 0.3, 0.2], [0, 1.62, -0.45], SEAT_DARK, [-0.1, 0, 0]);
  k.box([0.6, 0.18, 0.02], [0, 1.64, -0.335], '#ffffff', [-0.1, 0, 0]);

  // The head leans back a little and looks over everybody.
  const head = k.sub([0, 0.4, -0.02]);
  head.rotation.x = -0.06;
  k.box([0.66, 0.36, 0.5], [0, 0.18, 0], STONE, null, head);
  k.box([0.6, 0.7, 0.48], [0, 0.66, -0.02], STONE, null, head);
  k.box([0.56, 0.22, 0.44], [0, 1.1, -0.05], STONE, [-0.12, 0, 0], head);
  // The brow, the long nose, the thin mouth, and the chin.
  k.box([0.66, 0.14, 0.2], [0, 0.94, 0.2], STONE, null, head);
  k.box([0.18, 0.5, 0.2], [0, 0.68, 0.3], STONE, [-0.14, 0, 0], head);
  k.box([0.28, 0.12, 0.2], [0, 0.46, 0.35], STONE, null, head);
  k.box([0.42, 0.05, 0.03], [0, 0.31, 0.25], '#4d4538', null, head);
  k.box([0.46, 0.07, 0.1], [0, 0.36, 0.25], STONE, null, head);
  k.box([0.44, 0.07, 0.1], [0, 0.26, 0.26], STONE, null, head);
  k.box([0.5, 0.16, 0.12], [0, 0.12, 0.25], STONE, null, head);
  for (const s of [-1, 1]) {
    k.box([0.2, 0.13, 0.03], [s * 0.19, 0.8, 0.22], '#4d4538', null, head);
    k.box([0.09, 0.56, 0.2], [s * 0.34, 0.66, -0.04], STONE_DARK, null, head);
    k.box([0.12, 0.13, 0.22], [s * 0.35, 0.37, -0.03], STONE_DARK, null, head);
  }
  // A little moss, so he does not look like one of the dead.
  k.box([0.3, 0.05, 0.3], [0.14, 1.215, -0.06], '#6fae4a', [-0.12, 0, 0], head);
  k.box([0.16, 0.12, 0.03], [0.2, 1.13, 0.175], '#6fae4a', [-0.12, 0, 0], head);

  // The belt, with its buckle.
  k.box([1.0, 0.11, 0.05], [0, 0.53, 0.34], '#20242e');
  for (const s of [-1, 1]) k.box([0.05, 0.11, 0.5], [s * 0.48, 0.51, 0.1], '#20242e');
  k.box([0.24, 0.18, 0.05], [0, 0.53, 0.375], '#dfe4ea');
  k.box([0.13, 0.08, 0.02], [0, 0.53, 0.405], '#f04a3e');

  // The sunglasses: stairs of black blocks with white glints.
  const shades = k.sub(ON, head);
  k.box([0.78, 0.07, 0.07], [0, 0.09, 0], '#0b0b0f', null, shades);
  for (const s of [-1, 1]) {
    k.box([0.32, 0.08, 0.07], [s * 0.2, 0.02, 0], '#0b0b0f', null, shades);
    k.box([0.24, 0.07, 0.07], [s * 0.2, -0.05, 0], '#0b0b0f', null, shades);
    k.box([0.05, 0.06, 0.34], [s * 0.38, 0.09, -0.16], '#0b0b0f', null, shades);
    k.box([0.06, 0.05, 0.01], [s * 0.2 - 0.08, 0.05, 0.04], '#ffffff', null, shades);
    k.box([0.06, 0.05, 0.01], [s * 0.2 - 0.02, 0, 0.04], '#ffffff', null, shades);
  }
  k.fuse();
  shades.visible = false;

  const END = FALL + BOUNCE + STAY + SLIDE;
  let clock = END;

  function update(dt: number): void {
    if (clock >= END) return;
    clock += dt;
    shades.visible = clock < END;
    let y = 0;
    let z = 0;
    let turn = 0;
    if (clock < FALL) {
      const f = clock / FALL;
      y = 1.7 * (1 - f * f);
      turn = (1 - f) * 0.5;
    } else if (clock < FALL + BOUNCE) {
      // Two bounces, the second one smaller.
      const f = (clock - FALL) / BOUNCE;
      y =
        f < 0.62
          ? Math.sin((f / 0.62) * Math.PI) * 0.13
          : Math.sin(((f - 0.62) / 0.38) * Math.PI) * 0.04;
      turn = y * -0.8;
    } else if (clock > END - SLIDE) {
      // Slowly down the nose, then off.
      const f = clamp01((clock - (END - SLIDE)) / SLIDE);
      const off = clamp01((f - 0.55) / 0.45);
      y = -0.3 * smooth(f / 0.6) - 0.95 * off * off;
      z = 0.06 * smooth(f / 0.6) + 0.34 * off;
      turn = off * 1.1;
    }
    shades.position.set(ON[0], ON[1] + y, ON[2] + z);
    shades.rotation.set(turn, 0, clock < FALL ? turn * 0.6 : 0);
  }

  return {
    root: k.g,
    height: 1.8,
    update,
    cool(still = false) {
      const worn = clock > FALL && clock < END - SLIDE;
      // A second call while he wears them only starts the stay again.
      clock = still || worn ? FALL + BOUNCE : 0;
    },
  };
}
