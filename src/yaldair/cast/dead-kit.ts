// The tools for the dead staff: flat greys, a box kit that merges a whole crowd into one mesh,
// and a figure with joints. All turns are in degrees.
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  FrontSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshLambertMaterial,
  type Object3D,
  Object3D as Node3D,
  PlaneGeometry,
  Vector2,
  Vector3,
} from 'three';
import { UP, type Vec3, deg, unitBox } from '../../lib/box-kit';
import { type Part, mergeParts } from '../../lib/fuse';

type Point = readonly [number, number];

/** The greys of the dead, from black to white. In the night light they come out darker. */
const DARKEST = 0x38;
const LIGHTEST = 0xbe;

/** A flat dark grey with the same brightness order as the color. */
export function deadGrey(hex: string): Color {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  const g = Math.round(DARKEST + (LIGHTEST - DARKEST) * l);
  // The light of the room is warm. A little blue makes the greys flat and cold again.
  const channel = (k: number): number => Math.round(g * k);
  return new Color((channel(0.92) << 16) | (channel(0.98) << 8) | channel(1.1));
}

/** Eight sides are enough for a post or a coin. */
const cyl8 = new CylinderGeometry(1, 1, 1, 8);
const unitPlate = new PlaneGeometry(1, 1);

/** A flat shape in the xy plane that faces +z. The points go counterclockwise around the center. */
export function fan(points: readonly Point[], center: Point = [0, 0]): BufferGeometry {
  const pos = [center[0], center[1], 0];
  const nor = [0, 0, 1];
  const index: number[] = [];
  points.forEach((p, i) => {
    pos.push(p[0], p[1], 0);
    nor.push(0, 0, 1);
    index.push(0, i + 1, ((i + 1) % points.length) + 1);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setIndex(index);
  return g;
}

/** A round thing from a profile of [radius, y], with flat faces. */
export function turned(profile: readonly Point[], sides = 12): BufferGeometry {
  const g = new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    sides,
  ).toNonIndexed();
  g.computeVertexNormals();
  return g;
}

/** A coil spring along +y. It gets wider toward its free end. The wire has three sides. */
export function spring(r: number, length: number, turns: number, wire: number): BufferGeometry {
  const steps = turns * 7;
  const pos: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / 7) * Math.PI * 2;
    const R = r * (0.8 + (0.35 * i) / steps);
    for (let j = 0; j < 3; j++) {
      const b = (j / 3) * Math.PI * 2;
      const out = R + wire * Math.cos(b);
      pos.push(out * Math.cos(a), (length * i) / steps + wire * Math.sin(b), out * Math.sin(a));
      if (i === steps) continue;
      const p = i * 3 + j;
      const q = i * 3 + ((j + 1) % 3);
      index.push(p, q, p + 3, q, q + 3, p + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The same numbers on each load, so the mess looks the same for each visitor. */
export function dice(seed: number): (a: number, b: number) => number {
  let s = seed;
  return (a, b) => {
    s = (s * 16807) % 2147483647;
    return a + ((s - 1) / 2147483646) * (b - a);
  };
}

/** A part that waits for the merge. */
interface Loose {
  geometry: BufferGeometry;
  node: Object3D;
  color: Color;
}

export interface DeadKit {
  /** A group at p, turned by r. */
  sub(p: Vec3, r: Vec3 | null, parent: Object3D): Group;
  box(s: Vec3, p: Vec3, c: string, parent: Object3D, r?: Vec3 | null): void;
  /** A cylinder with eight sides along y. */
  cyl(r: number, h: number, p: Vec3, c: string, parent: Object3D, turn?: Vec3 | null): void;
  /** A box of thickness t from point a to point b. */
  beam(a: Vec3, b: Vec3, t: number, c: string, parent: Object3D): void;
  /** A flat rectangle that faces +z. It costs two triangles. */
  plate(w: number, h: number, p: Vec3, c: string, parent: Object3D, r?: Vec3 | null): void;
  geo(g: BufferGeometry, p: Vec3, c: string, parent: Object3D, r?: Vec3 | null): void;
  /** The box around the parts below a node, in the space of `space`. */
  bounds(node: Object3D, space: Object3D): Box3;
  /**
   * Merges all parts below `space` into one mesh in the space of `space`. `trim` drops the
   * triangles that no camera and no sunlight of the room can reach.
   */
  merge(space: Object3D, trim?: boolean): Mesh;
}

/** How far the dead go back into the room: 0 full contrast, 1 only the color of the dark. */
export const away = { value: 0 };
/** The dark of the room, near the color of its floors at night. */
const DARK = { value: new Color('#45424e') };

/**
 * Lets a material go back into the room. All of its colors move toward the dark of the floor, as
 * far things do in a painting. A transparent mesh would show the parts that lie behind its own.
 */
export function goesAway(m: MeshLambertMaterial): MeshLambertMaterial {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uAway = away;
    shader.uniforms.uDark = DARK;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uAway;\nuniform vec3 uDark;')
      .replace(
        '#include <opaque_fragment>',
        'outgoingLight = mix(outgoingLight, uDark, uAway);\n#include <opaque_fragment>',
      );
  };
  return m;
}

// The trimmed mesh has no far sides, so its lit sides make the shadow.
const flat = goesAway(new MeshLambertMaterial({ vertexColors: true, shadowSide: FrontSide }));

/** The sun of the room, and the corners of the space where a camera can be. */
const SUN = new Vector3(-0.44, 0.87, 0.25).normalize();
const VIEWS = [-40, 0, 40].flatMap((az) =>
  [18, 75].map(
    (el) =>
      new Vector3(
        Math.sin(deg(az)) * Math.cos(deg(el)),
        Math.sin(deg(el)),
        Math.cos(deg(az)) * Math.cos(deg(el)),
      ),
  ),
);

/** Drops the triangles that face away from the sun and from each view. */
function dropHidden(g: BufferGeometry): void {
  const pos = g.getAttribute('position');
  const index = g.index;
  if (!index) return;
  const kept: number[] = [];
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < index.count; i += 3) {
    const [x, y, z] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    a.fromBufferAttribute(pos, x);
    b.fromBufferAttribute(pos, y).sub(a);
    c.fromBufferAttribute(pos, z).sub(a);
    b.cross(c).normalize();
    if (b.dot(SUN) > 0 || VIEWS.some((view) => b.dot(view) > 0)) kept.push(x, y, z);
  }
  g.setIndex(kept);
}

export function deadKit(): DeadKit {
  const loose: Loose[] = [];
  const greys = new Map<string, Color>();
  const grey = (c: string): Color => {
    let g = greys.get(c);
    if (!g) greys.set(c, (g = deadGrey(c)));
    return g;
  };
  const turn = (o: Object3D, r?: Vec3 | null): void => {
    if (r) o.rotation.set(deg(r[0]), deg(r[1]), deg(r[2]));
  };
  function put(
    geometry: BufferGeometry,
    s: Vec3,
    p: Vec3,
    c: string,
    parent: Object3D,
    r?: Vec3 | null,
  ): Object3D {
    const node = new Node3D();
    node.scale.set(...s);
    node.position.set(...p);
    turn(node, r);
    parent.add(node);
    loose.push({ geometry, node, color: grey(c) });
    return node;
  }
  return {
    sub(p, r, parent) {
      const g = new Group();
      g.position.set(...p);
      turn(g, r);
      parent.add(g);
      return g;
    },
    box: (s, p, c, parent, r) => void put(unitBox, s, p, c, parent, r),
    cyl: (r, h, p, c, parent, t) => void put(cyl8, [r, h, r], p, c, parent, t),
    beam(a, b, t, c, parent) {
      const A = new Vector3(...a);
      const B = new Vector3(...b);
      const mid = A.clone().add(B).multiplyScalar(0.5);
      const node = put(unitBox, [t, A.distanceTo(B), t], [mid.x, mid.y, mid.z], c, parent);
      node.quaternion.setFromUnitVectors(UP, B.sub(A).normalize());
    },
    plate: (w, h, p, c, parent, r) => void put(unitPlate, [w, h, 1], p, c, parent, r),
    geo: (g, p, c, parent, r) => void put(g, [1, 1, 1], p, c, parent, r),
    bounds(node, space) {
      space.updateWorldMatrix(true, true);
      const inverse = space.matrixWorld.clone().invert();
      const all = new Box3();
      const one = new Box3();
      for (const { geometry, node: part } of loose) {
        let up: Object3D | null = part;
        while (up && up !== node) up = up.parent;
        if (!up) continue;
        geometry.computeBoundingBox();
        if (!geometry.boundingBox) continue;
        all.union(one.copy(geometry.boundingBox).applyMatrix4(part.matrixWorld));
      }
      return all.applyMatrix4(inverse);
    },
    merge(space, trim) {
      space.updateWorldMatrix(true, true);
      const inverse = space.matrixWorld.clone().invert();
      const parts = loose.map(({ geometry, node, color }): Part => ({
        geometry,
        matrix: inverse.clone().multiply(node.matrixWorld),
        color,
      }));
      for (const { node } of loose) node.removeFromParent();
      loose.length = 0;
      const merged = mergeParts(parts, true);
      if (trim) dropHidden(merged);
      const mesh = new Mesh(merged, flat);
      mesh.castShadow = true;
      return mesh;
    },
  };
}

// The figure. It has the sizes of the old staff, but its origin is the hip, and it has knees,
// elbows, and a waist, so it can hang over things. It stands along +y and faces +z.

export interface Look {
  skin: string;
  shirt: string;
  pants: string;
  shoes: string;
  /** The leg on -x, when it differs. */
  pantsR?: string;
  sleeve?: string;
  sleeveR?: string;
  hand?: string;
  hair?: string;
  /** Hair at the sides only, or with a part. */
  hairStyle?: 'short' | 'sides' | 'part';
  w?: number;
  /** The length of the leg. */
  leg?: number;
}

/** The turns of the joints. A leg or an arm with a negative x turn goes forward. */
export interface Limbs {
  waist?: Vec3;
  head?: Vec3;
  legL?: Vec3;
  legR?: Vec3;
  /** A positive knee takes the foot back. */
  kneeL?: number;
  kneeR?: number;
  armL?: Vec3;
  armR?: Vec3;
  /** A negative elbow takes the hand forward. */
  elbowL?: number;
  elbowR?: number;
}

export interface Figure {
  hip: Group;
  /** The chest. Its origin is the waist. */
  chest: Group;
  head: Group;
  handL: Group;
  handR: Group;
  footL: Group;
  footR: Group;
  /** The height of the shoulders above the waist, and the depth of the front of the chest. */
  top: number;
  front: number;
  w: number;
}

const HIP = 0.14;
const CHEST = 0.32;
const DEPTH = 0.28;
export const HEAD = 0.44;

/** The eyes of the dead: two small crosses on a face that faces +z. */
export function crosses(
  k: DeadKit,
  head: Object3D,
  y: number,
  z: number,
  c: string,
  size = 1,
): void {
  for (const x of [-0.105, 0.105])
    for (const a of [45, -45])
      k.box([0.15 * size, 0.036 * size, 0.014], [x, y, z], c, head, [0, 0, a]);
}

/** Two legs on a hip, with the seat of the pants. */
export function legs(
  k: DeadKit,
  parent: Object3D,
  look: Look,
  pose: Limbs,
): Pick<Figure, 'hip' | 'footL' | 'footR'> {
  const w = look.w ?? 0.46;
  const hip = k.sub([0, 0, 0], null, parent);
  k.box([w - 0.03, HIP + 0.05, DEPTH], [0, 0.02, 0], look.pants, hip);
  const half = ((look.leg ?? 0.4) - 0.07) / 2;
  const leg = (s: 1 | -1): Group => {
    const pants = s < 0 ? (look.pantsR ?? look.pants) : look.pants;
    const thigh = k.sub([s * 0.115, -0.04, 0], (s > 0 ? pose.legL : pose.legR) ?? null, hip);
    k.box([0.17, half + 0.04, 0.18], [0, -half / 2, 0], pants, thigh);
    const knee = (s > 0 ? pose.kneeL : pose.kneeR) ?? 0;
    const shin = k.sub([0, -half, 0], [knee, 0, 0], thigh);
    k.box([0.155, half + 0.02, 0.165], [0, -half / 2, 0], pants, shin);
    const foot = k.sub([0, -half - 0.035, 0.03], null, shin);
    if (look.shoes !== 'none') {
      k.box([0.175, 0.08, 0.25], [0, 0, 0.01], look.shoes, foot);
    }
    return foot;
  };
  return { hip, footL: leg(1), footR: leg(-1) };
}

function hairOn(k: DeadKit, head: Object3D, c: string, style: Look['hairStyle']): void {
  const W = HEAD;
  if (style === 'sides') {
    for (const s of [-1, 1])
      k.box([0.05, 0.2, 0.32], [s * (W / 2 + 0.015), W * 0.56, -0.04], c, head);
    k.box([W + 0.03, 0.2, 0.06], [0, W * 0.5, -0.19], c, head);
    return;
  }
  k.box([W + 0.03, 0.09, 0.44], [0, W + 0.03, 0], c, head);
  k.box([W + 0.03, W * 0.62, 0.06], [0, W * 0.67, -0.19], c, head);
  for (const s of [-1, 1])
    k.box([0.04, W * 0.36, 0.3], [s * (W / 2 + 0.01), W * 0.8, -0.04], c, head);
  if (style === 'part') k.box([W * 0.62, 0.08, 0.06], [W * 0.16, W - 0.02, 0.2], c, head);
  else k.box([W + 0.03, 0.06, 0.05], [0, W - 0.01, 0.205], c, head);
}

/** A head with hair and crossed-out eyes. Its origin is the neck. */
export function face(
  k: DeadKit,
  head: Object3D,
  skin: string,
  hair: string,
  style?: Look['hairStyle'],
): void {
  k.box([HEAD, HEAD, 0.4], [0, HEAD / 2, 0.01], skin, head);
  hairOn(k, head, hair, style);
  crosses(k, head, HEAD * 0.52, 0.216, '#000000');
}

export function figure(k: DeadKit, parent: Object3D, look: Look, pose: Limbs): Figure {
  const w = look.w ?? 0.46;
  const low = legs(k, parent, look, pose);
  const chest = k.sub([0, HIP - 0.03, 0], pose.waist ?? null, low.hip);
  k.box([w, CHEST + 0.04, DEPTH + 0.02], [0, CHEST / 2 - 0.02, 0], look.shirt, chest);
  const arm = (s: 1 | -1): Group => {
    const sleeve = (s < 0 ? look.sleeveR : undefined) ?? look.sleeve ?? look.shirt;
    const p = k.sub(
      [s * (w / 2 + 0.06), CHEST - 0.07, 0],
      (s > 0 ? pose.armL : pose.armR) ?? null,
      chest,
    );
    k.box([0.125, 0.2, 0.145], [0, -0.07, 0], sleeve, p);
    const e = k.sub([0, -0.16, 0], [(s > 0 ? pose.elbowL : pose.elbowR) ?? 0, 0, 0], p);
    k.box([0.12, 0.17, 0.135], [0, -0.065, 0], sleeve, e);
    const hand = k.sub([0, -0.2, 0], null, e);
    k.box([0.125, 0.11, 0.13], [0, 0, 0], look.hand ?? look.skin, hand);
    return hand;
  };
  const handL = arm(1);
  const handR = arm(-1);
  const head = k.sub([0, CHEST, 0], pose.head ?? null, chest);
  if (look.hair !== undefined) face(k, head, look.skin, look.hair, look.hairStyle);
  return { ...low, chest, head, handL, handR, top: CHEST, front: DEPTH / 2 + 0.01, w };
}
