// The old staff of the firm after the crash. They never move, so all bodies are one grey mesh,
// and all printed words are a second mesh. The poses are in dead-bodies.ts.
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Vector3 } from 'three';
import { DEAD, type DeadName, type Layout } from '../scene/layout';
import { BODIES, pricerOnGlass } from './dead-bodies';
import { deadKit } from './dead-kit';
import { deadText } from './dead-text';

/** The space that a body takes, in room coordinates: u0, u1, y0, y1, v0, v1. */
export interface HitBox {
  name: DeadName;
  box: [number, number, number, number, number, number];
}

export interface Dead {
  root: Group;
  /**
   * One group for each body, with `userData.dead`. Each holds an unseen box, so a ray finds it.
   * The pricer is not in `root`: put it on the window of the cockpit.
   */
  bodies: Record<DeadName, Group>;
  /** The boxes of the 13 bodies in `root`. */
  hitBoxes: HitBox[];
}

const unseen = new MeshBasicMaterial();

/**
 * The pricer, spread out on a window. He lies in the xy plane with his face to the glass at
 * z = 0, and +z points away from the glass. He is about 1.3 wide and 1.3 tall around the origin.
 */
export function buildPricer(): Group {
  const g = new Group();
  g.userData.dead = 'pricer' satisfies DeadName;
  const k = deadKit();
  pricerOnGlass(k, g);
  const mesh = k.merge(g);
  g.clear();
  g.add(mesh);
  return g;
}

export function buildDead(layout: Layout): Dead {
  const root = new Group();
  root.name = 'dead';
  const k = deadKit();
  const text = deadText();
  const bodies: Partial<Record<DeadName, Group>> = {};
  const hitBoxes: HitBox[] = [];
  for (const name of DEAD) {
    if (name === 'pricer') {
      bodies.pricer = buildPricer();
      continue;
    }
    const [u, v, turn = 0] = layout.dead[name];
    const body = new Group();
    body.name = `dead-${name}`;
    body.userData.dead = name;
    body.position.set(u, 0, v);
    body.rotation.y = turn;
    root.add(body);
    BODIES[name](k, body, text);
    bodies[name] = body;
    const { min, max } = k.bounds(body, root);
    hitBoxes.push({ name, box: [min.x, max.x, min.y, max.y, min.z, max.z] });
  }
  const mesh = k.merge(root, true);
  const words = text.merge(root);
  for (const { name, box } of hitBoxes) {
    const body = bodies[name];
    if (!body) continue;
    body.clear();
    const [u0, u1, y0, y1, v0, v1] = box;
    // The renderer skips a mesh that is not visible. A raycaster does not.
    const hit = new Mesh(new BoxGeometry(u1 - u0, y1 - y0, v1 - v0), unseen);
    hit.visible = false;
    root.updateWorldMatrix(true, true);
    hit.position.copy(
      body.worldToLocal(
        root.localToWorld(new Vector3((u0 + u1) / 2, (y0 + y1) / 2, (v0 + v1) / 2)),
      ),
    );
    hit.rotation.y = -body.rotation.y;
    body.add(hit);
  }
  root.add(mesh, words);
  return { root, bodies: bodies as Record<DeadName, Group>, hitBoxes };
}
