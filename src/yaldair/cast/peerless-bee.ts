// Stand-in for the bee, an aura of the idle. The modeler of the bee replaces this file.
import { CircleGeometry, Group, Mesh } from 'three';
import { inkOnGround, type Aura, type AuraContext, type Versions } from './peerless-kit';

export const BEES: Versions<(c: AuraContext) => Aura> = {
  standin(c) {
    const root = new Group();
    const shape = new CircleGeometry(1, 48);
    shape.rotateX(-Math.PI / 2);
    const hole = new Mesh(shape, inkOnGround());
    hole.position.y = 0.02;
    root.add(hole);
    const length = 6;
    return {
      root,
      length,
      pose(s, _t, k) {
        const open = k * Math.min(1, s, length - s);
        hole.scale.setScalar(Math.max(0.001, open));
        c.seat.visible = open < 0.5;
      },
    };
  },
};
