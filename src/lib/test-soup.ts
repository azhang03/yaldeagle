// A test helper: the triangles of a scene in world space, with the look of each one. Two scenes
// with the same soup look the same.
import { Color, Matrix3, Mesh, Vector3, type Object3D, type Plane } from 'three';

/** One triangle in world space, and the look of its mesh. */
export interface Tri {
  /** The nine world coordinates of the three corners. */
  readonly p: readonly number[];
  /** The three world normals of the corners, normalized, as nine numbers. */
  readonly n: readonly number[];
  /** The sign of the face normal from the winding against the normal of the first corner. */
  readonly facing: number;
  /** The linear color: the material color, times the vertex color when the material has `vertexColors`. */
  readonly color: readonly [number, number, number];
  readonly type: string;
  readonly transparent: boolean;
  readonly opacity: number;
  /** The clipping planes of the material. Two records match only with the same array object. */
  readonly clippingPlanes: readonly Plane[] | null;
  readonly clipShadows: boolean;
  readonly castShadow: boolean;
  readonly receiveShadow: boolean;
  readonly renderOrder: number;
  /** The mesh and all its parents are visible. */
  readonly visible: boolean;
}

/** Gives one record for each triangle of each mesh under root. */
export function soup(root: Object3D): Tri[] {
  root.updateMatrixWorld(true);
  const out: Tri[] = [];
  const v = new Vector3();
  const c0 = new Vector3();
  const c1 = new Vector3();
  const c2 = new Vector3();
  const corners = [c0, c1, c2];
  const first = new Vector3();
  const e1 = new Vector3();
  const e2 = new Vector3();
  const nm = new Matrix3();
  const c = new Color();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const material = o.material;
    if (Array.isArray(material)) throw new Error('The soup does not take a material array.');
    let visible = true;
    for (let p: Object3D | null = o; p; p = p.parent) visible &&= p.visible;
    const base =
      'color' in material && material.color instanceof Color ? material.color : new Color(1, 1, 1);
    nm.getNormalMatrix(o.matrixWorld);
    const P = o.geometry.getAttribute('position');
    const N = o.geometry.getAttribute('normal');
    const C = material.vertexColors ? o.geometry.getAttribute('color') : undefined;
    const index = o.geometry.index;
    const count = index ? index.count : P.count;
    for (let t = 0; t < count; t += 3) {
      const p: number[] = [];
      const n: number[] = [];
      for (const [k, corner] of corners.entries()) {
        const i = index ? index.getX(t + k) : t + k;
        corner.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        p.push(corner.x, corner.y, corner.z);
        v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
        n.push(v.x, v.y, v.z);
        if (k === 0) first.copy(v);
      }
      e1.subVectors(c1, c0);
      e2.subVectors(c2, c0);
      const facing = Math.sign(e1.cross(e2).dot(first));
      c.copy(base);
      if (C) {
        const i = index ? index.getX(t) : t;
        c.multiply(new Color(C.getX(i), C.getY(i), C.getZ(i)));
      }
      out.push({
        p,
        n,
        facing,
        color: [c.r, c.g, c.b],
        type: material.type,
        transparent: material.transparent,
        opacity: material.opacity,
        clippingPlanes: material.clippingPlanes,
        clipShadows: material.clipShadows,
        castShadow: o.castShadow,
        receiveShadow: o.receiveShadow,
        renderOrder: o.renderOrder,
        visible,
      });
    }
  });
  return out;
}

/** Matches each record of a to one unused record of b with equal flags and all numbers within eps. */
export function sameSoup(a: Tri[], b: Tri[], eps = 1e-5): boolean {
  if (a.length !== b.length) return false;
  // A merged geometry keeps its normals as float32 after the turn, so the normals get a looser eps.
  const normalEps = Math.max(eps, 1e-4);
  // A missing number gives NaN, and NaN is near nothing.
  const near = (x: readonly number[], y: readonly number[], e = eps): boolean =>
    x.every((n, i) => Math.abs(n - (y[i] ?? Number.NaN)) <= e);
  const used = new Array<boolean>(b.length).fill(false);
  for (const s of a) {
    const j = b.findIndex(
      (t, i) =>
        !used[i] &&
        t.type === s.type &&
        t.transparent === s.transparent &&
        t.clippingPlanes === s.clippingPlanes &&
        t.clipShadows === s.clipShadows &&
        t.castShadow === s.castShadow &&
        t.receiveShadow === s.receiveShadow &&
        t.renderOrder === s.renderOrder &&
        t.visible === s.visible &&
        t.facing === s.facing &&
        Math.abs(t.opacity - s.opacity) <= eps &&
        near(t.color, s.color) &&
        near(t.p, s.p) &&
        near(t.n, s.n, normalEps),
    );
    if (j < 0) return false;
    used[j] = true;
  }
  return true;
}
