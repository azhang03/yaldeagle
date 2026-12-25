// Stand-in for the man, his blade, and his rubble. The modeler of the figure replaces this file.
import { MathUtils } from 'three';
import { kit } from '../../lib/box-kit';
import { SIZE, type Figure, type Versions } from './peerless-kit';

export const FIGURES: Versions<() => Figure> = {
  standin() {
    const k = kit();
    const seat = k.sub();
    k.box([0.95, SIZE.seatTop, 0.8], [0, SIZE.seatTop / 2, 0], '#7d766c', [0, 0.2, 0], seat);
    for (const [x, z, s, r, c] of [
      [-0.5, 0.15, 0.42, 0.4, '#8d857a'],
      [0.48, 0.2, 0.44, 1.1, '#9b9286'],
      [-0.16, 0.45, 0.3, 0.9, '#9b9286'],
      [0.3, 0.5, 0.22, 0.7, '#7d766c'],
    ] as const)
      k.box([s, s * 0.6, s * 0.9], [x, s * 0.28, z], c, [0.08, r, 0.1], seat);

    const body = k.sub([0, SIZE.seatTop, 0]);
    k.box([0.5, 0.7, 0.3], [0, 0.4, 0], '#17171d', null, body);
    k.box([0.3, 0.3, 0.3], [0, 0.92, 0], '#e9d9cf', null, body);
    const sword = k.sub([0.6, 1.25, 0.35]);
    k.box([0.05, SIZE.grip, 0.05], [0, SIZE.grip / 2, 0], '#22222a', null, sword);
    k.box([0.16, 0.03, 0.16], [0, 0, 0], '#b89b4a', null, sword);
    k.box([0.05, SIZE.sheath, 0.05], [0, -SIZE.sheath / 2, 0], '#2a1c1c', null, sword);
    k.fuse();

    return {
      root: k.g,
      seat,
      sword,
      marks: {
        seat: [0, SIZE.seatTop, 0],
        chest: [0, SIZE.seatTop + 0.45, 0],
        head: [0, SIZE.seatTop + 0.92, 0],
        sword: [0.6, 1.25, 0.35],
        floatChest: [0, SIZE.float + 1.15, 0],
      },
      pose(rise, draw, t) {
        body.position.y = SIZE.seatTop + rise * (SIZE.float + 0.35 - SIZE.seatTop);
        sword.position.set(
          MathUtils.lerp(0.6, 0, draw),
          1.25 + rise * 0.9 + Math.sin(t * 1.3) * 0.02,
          0.35,
        );
      },
    };
  },
};
