// Merges static meshes into fewer meshes, so the renderer draws fewer objects.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Matrix3,
  Mesh,
  Vector3,
  type Material,
  type Matrix4,
  type Object3D,
} from 'three';

/** One source of a merged geometry: its geometry, its matrix in the space of the result, and its color when the result has vertex colors. */
export interface Part {
  readonly geometry: BufferGeometry;
  readonly matrix: Matrix4;
  readonly color?: Color;
}

/**
 * Merges the parts into one indexed geometry. Without `colors`: position, normal, and uv
 * (zeros for a part with no uv). With `colors`: position, normal, and color (the color of
 * each part on each of its vertices, as linear values: Color.r, .g, .b), and no uv.
 */
export function mergeParts(parts: readonly Part[], colors?: boolean): BufferGeometry {
  let nv = 0;
  let ni = 0;
  for (const { geometry } of parts) {
    const n = geometry.getAttribute('position').count;
    nv += n;
    ni += geometry.index ? geometry.index.count : n;
  }
  const pos = new Float32Array(nv * 3);
  const nor = new Float32Array(nv * 3);
  const uv = colors ? null : new Float32Array(nv * 2);
  const col = colors ? new Float32Array(nv * 3) : null;
  const idx = new Uint32Array(ni);
  const v = new Vector3();
  const nm = new Matrix3();
  let ov = 0;
  let oi = 0;
  for (const { geometry, matrix, color } of parts) {
    nm.getNormalMatrix(matrix);
    const P = geometry.getAttribute('position');
    const N = geometry.getAttribute('normal');
    const U = geometry.attributes.uv;
    for (let i = 0; i < P.count; i++) {
      const o = (ov + i) * 3;
      v.fromBufferAttribute(P, i).applyMatrix4(matrix);
      pos[o] = v.x;
      pos[o + 1] = v.y;
      pos[o + 2] = v.z;
      v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      nor[o] = v.x;
      nor[o + 1] = v.y;
      nor[o + 2] = v.z;
      if (col && color) {
        col[o] = color.r;
        col[o + 1] = color.g;
        col[o + 2] = color.b;
      }
      if (uv && U) {
        uv[(ov + i) * 2] = U.getX(i);
        uv[(ov + i) * 2 + 1] = U.getY(i);
      }
    }
    const index = geometry.index;
    if (index) for (let i = 0; i < index.count; i++) idx[oi + i] = index.getX(i) + ov;
    else for (let i = 0; i < P.count; i++) idx[oi + i] = ov + i;
    ov += P.count;
    oi += index ? index.count : P.count;
  }
  const out = new BufferGeometry();
  out.setAttribute('position', new BufferAttribute(pos, 3));
  out.setAttribute('normal', new BufferAttribute(nor, 3));
  if (uv) out.setAttribute('uv', new BufferAttribute(uv, 2));
  if (col) out.setAttribute('color', new BufferAttribute(col, 3));
  out.setIndex(new BufferAttribute(idx, 1));
  out.computeBoundingSphere();
  return out;
}

/**
 * Merges meshes that have the same parent into one mesh, and removes the merged meshes from
 * the parent. `solid` gives the vertex-color material that takes the place of a plain
 * material, or null when the material stays. Returns the new meshes.
 */
export function fuseSiblings(
  meshes: readonly Mesh[],
  solid: (material: Material) => Material | null,
): Mesh[] {
  const groups = new Map<
    string,
    { parent: Object3D; target: Material; colored: boolean; first: Mesh; meshes: Mesh[] }
  >();
  for (const mesh of meshes) {
    const material = mesh.material;
    const parent = mesh.parent;
    // Transparent meshes stay, so the draw order of see-through parts does not change.
    if (!parent || !mesh.visible || Array.isArray(material) || material.transparent) continue;
    if (mesh.children.length > 0) continue;
    const target = solid(material) ?? material;
    const key = [
      parent.id,
      target.id,
      mesh.castShadow,
      mesh.receiveShadow,
      mesh.renderOrder,
      mesh.layers.mask,
      mesh.frustumCulled,
    ].join(' ');
    let g = groups.get(key);
    if (!g) {
      g = { parent, target, colored: target !== material, first: mesh, meshes: [] };
      groups.set(key, g);
    }
    g.meshes.push(mesh);
  }
  const out: Mesh[] = [];
  for (const { parent, target, colored, first, meshes: group } of groups.values()) {
    if (group.length < 2) continue;
    const parts = group.map((mesh): Part => {
      mesh.updateMatrix();
      const material = mesh.material;
      const color =
        colored && 'color' in material && material.color instanceof Color
          ? material.color
          : undefined;
      return { geometry: mesh.geometry, matrix: mesh.matrix, color };
    });
    const fused = new Mesh(mergeParts(parts, colored), target);
    fused.castShadow = first.castShadow;
    fused.receiveShadow = first.receiveShadow;
    fused.renderOrder = first.renderOrder;
    fused.layers.mask = first.layers.mask;
    fused.frustumCulled = first.frustumCulled;
    fused.userData.fused = true;
    parent.add(fused);
    parent.remove(...group);
    out.push(fused);
  }
  return out;
}
