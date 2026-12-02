// The eagle of the sky: the site's own eagle model and animator, on the omphalos. It looks
// around, squawks, and flies a loop from its base.
import { MeshLambertMaterial, type Mesh } from 'three';
import { bump, easeInOutCubic, ramp } from '../../../lib/ease';
import { createAnimator } from '../../../eagle/animator';
import { TUNING } from '../../../eagle/actions';
import { buildEagle, fuseEagle } from '../../../eagle/model';
import { hash01, type FigureInfo } from './core';
import { draft } from './spec';

const TAU = Math.PI * 2;
const num = (v: unknown, d: number): number => (typeof v === 'number' && v > 0 ? v : d);

export const EAGLE: FigureInfo = {
  id: 'eagle',
  name: 'Eagle',
  line: "Nick's eagle. In the myth, two eagles of Zeus met here, at the navel of the world.",
  spec: draft().spec,
  sealAt: [0.6, 0.42],
  behave(r) {
    const eagle = buildEagle();
    // Its own copies of the shared materials, so the glow does not light the eagle of Nick's room.
    const copies = new Map<MeshLambertMaterial, MeshLambertMaterial>();
    eagle.root.traverse((o) => {
      const m = o as Mesh;
      if (!(m.material instanceof MeshLambertMaterial)) return;
      let c = copies.get(m.material);
      if (!c) {
        c = m.material.clone();
        copies.set(m.material, c);
      }
      m.material = c;
    });
    // Name the rigid parts for the clash check.
    for (const g of [
      eagle.body,
      eagle.head,
      eagle.jaw,
      eagle.legL,
      eagle.legR,
      eagle.wingL,
      eagle.wingR,
    ]) {
      g.userData.part = g.name;
    }
    r.inner.add(eagle.root);
    const anim = createAnimator(eagle, { x: 0, z: 0, facing: 0 });
    let nextLook = 2;
    let lookSide = 1;
    let clock = 0;
    // A small seeded random source, so each look differs.
    let seed = 1 + Math.floor(hash01('eagle') * 1000);
    const rnd = (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
    let flap = 0;
    const look = (yaw: number, hold: number): void => {
      anim.play({ kind: 'idle', duration: hold });
      anim.play({ kind: 'look', duration: hold, yaw, roll: yaw * -0.12 });
    };
    return {
      idle(p, t) {
        p.sy = 1 + Math.sin(t * 0.5) * 0.004;
      },
      apply(p, dt) {
        const rest = r.state.rest;
        clock += dt;
        // Now and then a look to one side, while no act runs.
        if (clock > nextLook && anim.bodyLeft() === 0) {
          lookSide = -lookSide;
          const hold = 1.4 + rnd() * 1.6;
          look(lookSide * (0.25 + 0.2 * rnd()) * (1 - 0.7 * rest), hold);
          nextLook = clock + hold + 1.2 + 2.5 * rnd();
        }
        anim.update(dt * (1 - 0.5 * rest));
        // The flight of a loop: the wings beat, the body leans and banks.
        const f = p.b;
        if (f > 0.001) {
          flap += dt * 15;
          const w = f * (1.25 + 0.5 * Math.sin(flap));
          eagle.wingL.rotation.z = w;
          eagle.wingR.rotation.z = -w;
        }
        // The whole eagle leans into the flight, so no part turns into another.
        eagle.root.rotation.set(0.3 * f, eagle.root.rotation.y, p.roll);
      },
      acts: {
        squawk: {
          dur: TUNING.squawk.duration,
          start() {
            anim.play({ kind: 'squawk', duration: TUNING.squawk.duration });
          },
        },
        look: {
          dur: 1.6,
          start(o) {
            lookSide = -lookSide;
            look(typeof o.yaw === 'number' ? o.yaw : lookSide * 0.45, 1.6);
            nextLook = clock + 2.4;
          },
        },
        loop: {
          dur: 3.2,
          hold: true,
          start(o) {
            nextLook = clock + num(o.seconds, 3.2) + 1;
            anim.cutIdle();
            return num(o.seconds, 3.2);
          },
          tick(u, p, o) {
            const R = num(o.radius, 1.6);
            const H = num(o.height, 1.4);
            const s = easeInOutCubic(ramp(u, 0.1, 0.9));
            const phi = TAU * s;
            const air = Math.sin(Math.PI * s);
            p.x += R - R * Math.cos(phi);
            p.z += R * Math.sin(phi);
            p.yaw += phi;
            p.y += H * Math.sqrt(air);
            p.roll -= 0.45 * air;
            p.b += ramp(u, 0.04, 0.12) * (1 - ramp(u, 0.88, 0.96));
            p.sy -= 0.16 * bump(u, 0, 0.1) + 0.14 * bump(u, 0.9, 1);
          },
        },
      },
      fuse() {
        // Its own vertex-color material, so the glow does not light the eagle of Nick's room.
        const solid = r.own(new MeshLambertMaterial({ vertexColors: true }));
        for (const m of fuseEagle(eagle, solid)) r.own(m.geometry);
      },
    };
  },
};
