// The gallery page of the dead staff (dev only): /?crash=dead. The pricer stands on a pane at
// the front. `&u=..&v=..&span=3` goes close to one body.
import { Group, Mesh, MeshLambertMaterial, PlaneGeometry } from 'three';
import { deg } from '../../lib/box-kit';
import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { buildDead } from './dead';

export function demo(layout: Layout): Demo {
  const { rect } = layout;
  const root = new Group();
  const { root: dead, bodies, hitBoxes } = buildDead(layout);
  const floor = new Mesh(
    new PlaneGeometry(rect.u1 - rect.u0, rect.v1 - rect.v0),
    new MeshLambertMaterial({ color: '#4d5266' }),
  );
  floor.rotation.x = deg(-90);
  floor.position.set((rect.u0 + rect.u1) / 2, 0, (rect.v0 + rect.v1) / 2);
  floor.receiveShadow = true;
  const wall = new Mesh(
    new PlaneGeometry(rect.u1 - rect.u0, 2.4),
    new MeshLambertMaterial({ color: '#2c3a63' }),
  );
  wall.position.set((rect.u0 + rect.u1) / 2, 1.2, layout.bounds.v0);
  // The window leans back, as the window of the cockpit does.
  const pane = new Group();
  pane.position.set(0, 0.9, 0.5);
  pane.rotation.x = deg(-30);
  pane.add(
    new Mesh(new PlaneGeometry(1.9, 1.7), new MeshLambertMaterial({ color: '#33506e' })),
    bodies.pricer,
  );
  root.add(floor, wall, dead, pane);
  Reflect.set(window, 'deadHitBoxes', hitBoxes);
  return { root };
}
