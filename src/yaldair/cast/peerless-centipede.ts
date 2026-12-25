// Stand-in for the centipede: the aura of the idle, and the four tendrils of the wake. The modeler
// of the centipede replaces this file.
import { Group, Mesh, RingGeometry } from 'three';
import { kit, painter } from '../../lib/box-kit';
import {
  INK,
  SIZE,
  drape,
  inkOnGround,
  type Aura,
  type AuraContext,
  type Versions,
  type Wake,
} from './peerless-kit';

export const CENTIPEDES: Versions<(c: AuraContext) => Aura> = {
  standin(c) {
    const root = new Group();
    const shape = new RingGeometry(0.5, 1.1, 96, 12);
    shape.rotateX(-Math.PI / 2);
    const ring = new Mesh(drape(shape, c.ground), inkOnGround());
    root.add(ring);
    const length = 6;
    return {
      root,
      length,
      pose(s, _t, k) {
        ring.visible = k > 0 && s > 0 && s < length;
      },
    };
  },
};

export const TENDRILS: Versions<(c: AuraContext) => Wake> = {
  standin(c) {
    const k = kit(painter(), false);
    const [x, y, z] = c.marks.floatChest;
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + 0.6;
      k.beam(
        [x, y, z],
        [x + Math.cos(a) * SIZE.burst, y + 0.6, z + Math.sin(a) * SIZE.burst],
        0.06,
        INK,
      );
    }
    k.fuse();
    return {
      root: k.g,
      pose(level) {
        k.g.scale.setScalar(Math.max(0.001, level));
      },
    };
  },
};
