// Stand-in for the spider, an aura of the idle. The modeler of the spider replaces this file.
import { kit, painter } from '../../lib/box-kit';
import { INK, type Aura, type AuraContext, type Versions } from './peerless-kit';

export const SPIDERS: Versions<(c: AuraContext) => Aura> = {
  standin(c) {
    const k = kit(painter(), false);
    const bug = k.sub();
    k.box([0.3, 0.2, 0.4], [0, 0.1, 0], INK, null, bug);
    k.fuse();
    const length = 6;
    return {
      root: k.g,
      length,
      pose(s, _t, level) {
        const a = s * 0.8;
        const x = Math.cos(a) * 1.1;
        const z = Math.sin(a) * 1.1;
        bug.position.set(x, c.ground.height(x, z), z);
        bug.scale.setScalar(Math.max(0.001, level * Math.min(1, s, length - s)));
      },
    };
  },
};
