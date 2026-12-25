// Stand-in for the garden of the malediction and for the butterflies around him. The modeler of
// the garden replaces this file.
import { kit, painter, clamp01 } from '../../lib/box-kit';
import {
  INK,
  type AuraContext,
  type Bed,
  type Garden,
  type Versions,
  type Wake,
} from './peerless-kit';

export const GARDENS: Versions<(beds: readonly Bed[]) => Garden> = {
  standin(beds) {
    const k = kit();
    const stems = beds.map((bed) => {
      const g = k.sub(bed.p);
      k.box([0.04, 0.3, 0.04], [0, 0.15, 0], '#4f8a4a', null, g);
      k.box([0.14, 0.1, 0.14], [0, 0.33, 0], '#f4f1ea', null, g);
      return g;
    });
    k.fuse();
    return {
      root: k.g,
      pose(level) {
        beds.forEach((bed, i) =>
          stems[i]?.scale.setScalar(Math.max(0.001, clamp01((level - bed.at) / 0.3))),
        );
      },
    };
  },
};

export const SWARMS: Versions<(c: AuraContext) => Wake> = {
  standin(c) {
    const k = kit(painter(), false);
    const flies = [0, 1, 2].map(() => k.boxRef([0.12, 0.02, 0.08], [0, 0, 0], INK));
    const [x, y, z] = c.marks.floatChest;
    return {
      root: k.g,
      pose(level, t) {
        flies.forEach((fly, i) => {
          const a = t * 1.4 + i * 2.1;
          fly.position.set(x + Math.cos(a), y + Math.sin(a * 0.7) * 0.5, z + Math.sin(a));
          fly.scale.set(0.12, 0.02, 0.08).multiplyScalar(Math.max(0.001, level));
        });
      },
    };
  },
};
