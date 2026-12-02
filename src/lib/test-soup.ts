// A test helper: the triangles of a scene in world space, with the look of each one. Two scenes
// with the same soup look the same.
import { Color, Mesh, Vector3, type Object3D } from 'three';

/** One triangle in world space, and the look of its mesh. */
export interface Tri {
  /** The nine world coordinates of the three corners. */
  readonly p: readonly number[];
  /** The linear color: the material color, times the vertex color when the material has `vertexColors`. */
  readonly color: readonly [number, number, number];
  readonly type: string;
  readonly transparent: boolean;
  readonly opacity: number;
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
  const c = new Color();
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const material = o.material;
    if (Array.isArray(material)) throw new Error('The soup does not take a material array.');
    let visible = true;
    for (let p: Object3D | null = o; p; p = p.parent) visible &&= p.visible;
    const base =
      'color' in material && material.color instanceof Color ? material.color : new Color(1, 1, 1);
    const P = o.geometry.getAttribute('position');
    const C = material.vertexColors ? o.geometry.getAttribute('color') : undefined;
    const index = o.geometry.index;
    const count = index ? index.count : P.count;
    for (let t = 0; t < count; t += 3) {
      const p: number[] = [];
      for (let k = 0; k < 3; k++) {
        v.fromBufferAttribute(P, index ? index.getX(t + k) : t + k).applyMatrix4(o.matrixWorld);
        p.push(v.x, v.y, v.z);
      }
      c.copy(base);
      if (C) {
        const first = index ? index.getX(t) : t;
        c.multiply(new Color(C.getX(first), C.getY(first), C.getZ(first)));
      }
      out.push({
        p,
        color: [c.r, c.g, c.b],
        type: material.type,
        transparent: material.transparent,
        opacity: material.opacity,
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
  // A missing number gives NaN, and NaN is near nothing.
  const near = (x: readonly number[], y: readonly number[]): boolean =>
    x.every((n, i) => Math.abs(n - (y[i] ?? Number.NaN)) <= eps);
  const used = new Array<boolean>(b.length).fill(false);
  for (const s of a) {
    const j = b.findIndex(
      (t, i) =>
        !used[i] &&
        t.type === s.type &&
        t.transparent === s.transparent &&
        t.castShadow === s.castShadow &&
        t.receiveShadow === s.receiveShadow &&
        t.renderOrder === s.renderOrder &&
        t.visible === s.visible &&
        Math.abs(t.opacity - s.opacity) <= eps &&
        near(t.color, s.color) &&
        near(t.p, s.p),
    );
    if (j < 0) return false;
    used[j] = true;
  }
  return true;
}
