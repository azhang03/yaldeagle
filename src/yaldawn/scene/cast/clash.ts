// The flicker rule. Two faces in the same plane that overlap flicker, because the depth test
// cannot choose between them. Two boxes that go into each other by a very small depth also
// leave two faces close together. This file finds both cases in a list of box specs, and it
// finds props that pass through a body in a built model. It uses Three.js math only, no DOM.
import { Euler, Matrix4, Vector3, type Mesh, type Object3D } from 'three';
import type { BoxSpec, Vec3 } from './spec';

/** Two faces nearer than this, along their normal, count as one plane. */
export const PLANE_EPS = 0.004;
/** Two boxes that go into each other by less than this depth, and more than TOUCH, clash. */
export const MIN_DEPTH = 0.004;
/** Boxes that meet by less than this depth only touch. */
export const TOUCH = 0.0015;
/** The smallest shared area of two faces that counts. */
const AREA_EPS = 1e-5;

/** A box with its own axes: a center, three unit axes, and the half sizes along them. */
export interface Obb {
  readonly c: Vector3;
  readonly ax: readonly [Vector3, Vector3, Vector3];
  readonly h: readonly [number, number, number];
}

export interface Clash {
  readonly kind: 'plane' | 'shallow' | 'cross';
  /** The parts and the labels (id, or index and color) of the two boxes. */
  readonly a: string;
  readonly b: string;
  /** The depth of a shallow or crossing pair, or the shared area of two faces. */
  readonly amount: number;
}

const _m = new Matrix4();
const _e = new Euler();

/** The box of a spec, in the space of its part. */
export function obbOf(b: BoxSpec): Obb {
  _m.makeRotationFromEuler(_e.set(...(b.rot ?? ([0, 0, 0] as Vec3))));
  const ax: [Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3()];
  _m.extractBasis(ax[0], ax[1], ax[2]);
  return { c: new Vector3(...b.pos), ax, h: [b.size[0] / 2, b.size[1] / 2, b.size[2] / 2] };
}

/** The box of a built mesh (a unit box with a scale), from its matrix in some space. */
export function obbOfMatrix(m: Matrix4): Obb {
  const c = new Vector3().setFromMatrixPosition(m);
  const ax: [Vector3, Vector3, Vector3] = [new Vector3(), new Vector3(), new Vector3()];
  m.extractBasis(ax[0], ax[1], ax[2]);
  const h: [number, number, number] = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const len = ax[i]!.length();
    h[i] = len / 2;
    ax[i]!.divideScalar(len || 1);
  }
  return { c, ax, h };
}

const radiusOf = (o: Obb): number => Math.hypot(o.h[0], o.h[1], o.h[2]);

/** The half length of the box o along the unit axis n. */
function reach(o: Obb, n: Vector3): number {
  return (
    o.h[0] * Math.abs(o.ax[0].dot(n)) +
    o.h[1] * Math.abs(o.ax[1].dot(n)) +
    o.h[2] * Math.abs(o.ax[2].dot(n))
  );
}

const _n = new Vector3();
const _d = new Vector3();

/**
 * How deep two boxes go into each other: the smallest overlap over the 15 separating axes.
 * 0 or less means that they are apart.
 */
export function depthOf(a: Obb, b: Obb): number {
  _d.subVectors(b.c, a.c);
  let depth = Infinity;
  const test = (n: Vector3): boolean => {
    const len = n.length();
    if (len < 1e-6) return true;
    n.divideScalar(len);
    const overlap = reach(a, n) + reach(b, n) - Math.abs(_d.dot(n));
    if (overlap < depth) depth = overlap;
    return overlap > 0;
  };
  for (let i = 0; i < 3; i++) {
    if (!test(_n.copy(a.ax[i]!))) return depth;
    if (!test(_n.copy(b.ax[i]!))) return depth;
  }
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      if (!test(_n.crossVectors(a.ax[i]!, b.ax[j]!))) return depth;
    }
  }
  return depth;
}

type P2 = [number, number];

/** The area of the part of polygon `poly` inside the rectangle |x| <= hx, |y| <= hy. */
function clippedArea(poly: P2[], hx: number, hy: number): number {
  let pts = poly;
  const edges: [number, number, number][] = [
    [1, 0, hx],
    [-1, 0, hx],
    [0, 1, hy],
    [0, -1, hy],
  ];
  for (const [ex, ey, lim] of edges) {
    const out: P2[] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const q = pts[(i + 1) % pts.length]!;
      const dp = p[0] * ex + p[1] * ey - lim;
      const dq = q[0] * ex + q[1] * ey - lim;
      if (dp <= 0) out.push(p);
      if (dp < 0 !== dq < 0) {
        const t = dp / (dp - dq);
        out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
      }
    }
    pts = out;
    if (pts.length < 3) return 0;
  }
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(area) / 2;
}

/**
 * The largest shared area of two faces of a and b that face the same way and lie in the same
 * plane. 0 if there is none.
 */
export function sharedFace(a: Obb, b: Obb): number {
  let best = 0;
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      const dot = a.ax[i]!.dot(b.ax[j]!);
      if (Math.abs(dot) < 1 - 1e-6) continue;
      // The two other axes of a give the plane coordinates.
      const u = a.ax[(i + 1) % 3]!;
      const v = a.ax[(i + 2) % 3]!;
      const hu = a.h[(i + 1) % 3]!;
      const hv = a.h[(i + 2) % 3]!;
      const bu = b.ax[(j + 1) % 3]!;
      const bv = b.ax[(j + 2) % 3]!;
      const hbu = b.h[(j + 1) % 3]!;
      const hbv = b.h[(j + 2) % 3]!;
      const n = a.ax[i]!;
      for (const sa of [1, -1]) {
        const planeA = n.dot(a.c) * sa + a.h[i]!;
        // The face of b that faces the same way: its axis j is parallel to n.
        const planeB = n.dot(b.c) * sa + b.h[j]!;
        if (Math.abs(planeA - planeB) > PLANE_EPS) continue;
        // The face of b, as a polygon in the plane coordinates of the face of a.
        _d.subVectors(b.c, a.c);
        const cx = _d.dot(u);
        const cy = _d.dot(v);
        const ux = bu.dot(u) * hbu;
        const uy = bu.dot(v) * hbu;
        const vx = bv.dot(u) * hbv;
        const vy = bv.dot(v) * hbv;
        const poly: P2[] = [
          [cx + ux + vx, cy + uy + vy],
          [cx - ux + vx, cy - uy + vy],
          [cx - ux - vx, cy - uy - vy],
          [cx + ux - vx, cy + uy - vy],
        ];
        best = Math.max(best, clippedArea(poly, hu, hv));
      }
    }
  }
  return best;
}

/** A box to check: its part, a label for the report, its box, and the boxes it may join. */
export interface PlacedBox {
  readonly part: string;
  readonly label: string;
  readonly obb: Obb;
  readonly id?: string;
  readonly joined?: readonly string[];
}

/** The same-part check (see findClashes) on boxes in any one space, for example a built model. */
export function findPlacedClashes(items: readonly PlacedBox[]): Clash[] {
  const out: Clash[] = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const A = items[i]!;
      const B = items[j]!;
      if (A.part !== B.part) continue;
      const a = A.obb;
      const b = B.obb;
      if (a.c.distanceTo(b.c) > radiusOf(a) + radiusOf(b) + PLANE_EPS) continue;
      const pair = { a: `${A.part}/${A.label}`, b: `${B.part}/${B.label}` };
      const area = sharedFace(a, b);
      if (area > AREA_EPS) {
        out.push({ kind: 'plane', ...pair, amount: area });
        continue;
      }
      const depth = depthOf(a, b);
      const joined =
        (A.id && B.joined?.includes(A.id)) || (B.id && A.joined?.includes(B.id)) || false;
      if (depth > TOUCH && depth < MIN_DEPTH && !joined) {
        out.push({ kind: 'shallow', ...pair, amount: depth });
      }
    }
  }
  return out;
}

/**
 * The clashes between boxes of the same rigid part: two faces in one plane that overlap, or a
 * pass-through shallower than MIN_DEPTH that `joined` does not allow. Boxes of different parts
 * move apart, so this check skips them. The set calls it with its own box specs.
 */
export function findClashes(boxes: readonly BoxSpec[]): Clash[] {
  return findPlacedClashes(
    boxes.map((b, i) => ({
      part: b.part,
      label: b.id ?? `#${i} ${b.color}`,
      obb: obbOf(b),
      ...(b.id ? { id: b.id } : {}),
      ...(b.joined ? { joined: b.joined } : {}),
    })),
  );
}

/** The nearest object at or above `o` that names a part. */
function partOf(o: Object3D): Object3D | null {
  for (let p: Object3D | null = o; p; p = p.parent) {
    if (typeof p.userData.part === 'string') return p;
  }
  return null;
}

const shown = (o: Object3D): boolean => {
  for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
  return true;
};

const _rel = new Matrix4();

/**
 * The visible boxes of a built model. The caller must update the world matrices first. Effects
 * (userData.fx) do not count. In 'world' space the boxes can meet across parts (findCrossings).
 * In 'part' space each box is in the space of its own part, as in the specs (findPlacedClashes):
 * so a squash of a parent or a tiny scale in the arrival does not change the result.
 */
export function placedBoxes(root: Object3D, space: 'world' | 'part'): PlacedBox[] {
  const out: PlacedBox[] = [];
  root.traverse((o) => {
    const m = o as Mesh;
    if (!m.isMesh || !shown(m)) return;
    for (let p: Object3D | null = m; p; p = p.parent) if (p.userData.fx) return;
    if (m.geometry.type !== 'BoxGeometry') return;
    const part = partOf(m);
    if (space === 'part' && part) _rel.copy(part.matrixWorld).invert().multiply(m.matrixWorld);
    else _rel.copy(m.matrixWorld);
    const joined = m.userData.joined as readonly string[] | undefined;
    out.push({
      part: (part?.userData.part as string | undefined) ?? '',
      label: m.name || m.uuid.slice(0, 6),
      obb: obbOfMatrix(_rel),
      ...(m.name ? { id: m.name } : {}),
      ...(joined ? { joined } : {}),
    });
  });
  return out;
}

/**
 * The boxes of two different parts that pass through each other. A part may touch its own
 * parent (a joint), so those pairs do not count. `parentOf` gives the parent part of a part.
 */
export function findCrossings(
  boxes: readonly PlacedBox[],
  parentOf: (part: string) => string | null,
): Clash[] {
  const out: Clash[] = [];
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const A = boxes[i]!;
      const B = boxes[j]!;
      if (A.part === B.part || parentOf(A.part) === B.part || parentOf(B.part) === A.part) continue;
      if (A.obb.c.distanceTo(B.obb.c) > radiusOf(A.obb) + radiusOf(B.obb)) continue;
      const depth = depthOf(A.obb, B.obb);
      if (depth > TOUCH) {
        out.push({
          kind: 'cross',
          a: `${A.part}/${A.label}`,
          b: `${B.part}/${B.label}`,
          amount: depth,
        });
      }
    }
  }
  return out;
}
