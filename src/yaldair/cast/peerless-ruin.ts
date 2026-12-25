// Stand-in for the ruin: the room after the malediction. The modeler of the ruin replaces this
// file.
import { Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';
import { kit } from '../../lib/box-kit';
import { createRandom } from '../../lib/rng';
import type { Bed, Ruin, RuinContext, Versions } from './peerless-kit';

export const RUINS: Versions<(c: RuinContext) => Ruin> = {
  standin(c) {
    const { rect } = c.layout;
    const k = kit();
    const floor = new Mesh(
      new PlaneGeometry(80, 80),
      new MeshLambertMaterial({ color: '#6b665e' }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;
    k.g.add(floor);
    const random = createRandom(5);
    const beds: Bed[] = [];
    for (let i = 0; i < 60; i++) {
      const u = rect.u0 + random() * (rect.u1 - rect.u0);
      const v = rect.v0 + random() * (rect.v1 - rect.v0);
      if (Math.hypot(u - c.origin[0], v - c.origin[1]) < 1) continue;
      const s = 0.2 + random() * 0.5;
      k.box([s, s * 0.5, s * 0.8], [u, s * 0.25, v], '#8d857a', [0, random() * 3, 0]);
      beds.push({ p: [u, s * 0.5, v], r: s, at: random() * 0.7 });
    }
    k.fuse();
    const garden = c.garden(beds);
    k.g.add(garden.root);
    return {
      root: k.g,
      pose(level, t) {
        const flat = level > 0.15;
        for (const part of c.live) part.visible = !flat;
        k.g.visible = flat;
        garden.pose(Math.max(0, (level - 0.15) / 0.85), t);
      },
    };
  },
};
