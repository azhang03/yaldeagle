// The cloud floor: a flat cloud under the set, blocky clouds around it out to the horizon, a sea
// of cloud that the fog fades into the sky, a band of cloud under the floor for the arrival, and
// a few clouds that drift high in the sky. Each group of boxes is one instanced mesh.
import {
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  Quaternion,
  type Scene,
  Vector3,
} from 'three';
import { createRandom, type Random } from '../../lib/rng';
import { CLEAR_R } from './layout';
import { rimMaterial } from './rim';

/** The top of the cloud floor. The set stands on it. */
export const FLOOR_TOP = 0;
/** The radius of the flat cloud floor. */
export const FLOOR_R = 20;
/** The bottom of the floor slab. The band of the arrival lies below it. */
export const FLOOR_BOTTOM = -1.6;

export interface Clouds {
  update(dt: number, t: number): void;
  dispose(): void;
}

interface Puff {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  ry: number;
  phase: number;
}

const WHITE = new Color('#ffffff');
const CREAM = new Color('#fff0df');
const LILAC = new Color('#eef0fb');

/**
 * Adds a cluster: a wide base and up to two smaller boxes on top. Each top box stands on the
 * base, so no two boxes share a face plane that faces the same way.
 */
function cluster(
  out: Puff[],
  rand: Random,
  x: number,
  z: number,
  top: number,
  scale: number,
  layers: number,
): void {
  const ry = rand() * Math.PI;
  const phase = rand() * Math.PI * 2;
  const w = scale * (1.4 + rand() * 1.6);
  const d = scale * (1.1 + rand() * 1.2);
  const h = 0.5 + rand() * 0.6 * scale;
  out.push({ x, y: top - h / 2, z, w, h, d, ry, phase });
  let y = top;
  let cw = w;
  let cd = d;
  for (let k = 1; k < layers; k++) {
    cw *= 0.45 + rand() * 0.2;
    cd *= 0.45 + rand() * 0.25;
    const ch = 0.35 + rand() * 0.45 * scale;
    const ox = (rand() - 0.5) * (w - cw) * 0.6;
    const oz = (rand() - 0.5) * (d - cd) * 0.6;
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    out.push({
      x: x + ox * c + oz * s,
      y: y + ch / 2,
      z: z - ox * s + oz * c,
      w: cw,
      h: ch,
      d: cd,
      ry,
      phase,
    });
    y += ch;
  }
}

function ring(rand: Random): { near: Puff[]; far: Puff[]; band: Puff[]; high: Puff[] } {
  const near: Puff[] = [];
  const far: Puff[] = [];
  const band: Puff[] = [];
  const high: Puff[] = [];
  // Near: a ring of low mounds over the edge of the floor.
  for (let i = 0; i < 70; i++) {
    const a = (i / 70) * Math.PI * 2 + rand() * 0.08;
    const r = CLEAR_R + 0.5 + rand() * 6;
    const top = 0.15 + rand() * 0.55 + (r - CLEAR_R) * 0.05;
    cluster(
      near,
      rand,
      Math.cos(a) * r,
      Math.sin(a) * r,
      top,
      0.9 + rand() * 0.5,
      1 + Math.floor(rand() * 2),
    );
  }
  // Far: larger banks out to the horizon. Fewer of them as they go out.
  for (let i = 0; i < 190; i++) {
    const a = rand() * Math.PI * 2;
    const r = 20 + rand() ** 1.3 * 75;
    const top = -0.4 + rand() * 1.4 + Math.min(1.2, r * 0.012);
    cluster(
      far,
      rand,
      Math.cos(a) * r,
      Math.sin(a) * r,
      top,
      1.4 + rand() * 1.8 + r * 0.02,
      1 + Math.floor(rand() * 3),
    );
  }
  // The band under the floor: the visitor rises through it on the way up.
  for (let i = 0; i < 110; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() ** 0.7 * 34;
    const top = FLOOR_BOTTOM - 0.3 - rand() * 4;
    cluster(
      band,
      rand,
      Math.cos(a) * r,
      Math.sin(a) * r,
      top,
      1.4 + rand() * 1.4,
      1 + Math.floor(rand() * 2),
    );
  }
  // High clouds that drift in the sky, far out.
  for (let i = 0; i < 16; i++) {
    const a = rand() * Math.PI * 2;
    const r = 34 + rand() * 28;
    const y = 7 + rand() * 13;
    const n = 3 + Math.floor(rand() * 3);
    const ry = -a + Math.PI / 2;
    for (let j = 0; j < n; j++) {
      const along = (j - (n - 1) / 2) * 1.5;
      high.push({
        x: Math.cos(a) * r + Math.cos(ry) * along,
        y: y + rand() * 0.5,
        z: Math.sin(a) * r - Math.sin(ry) * along,
        w: 1.6 + rand() * 2.4,
        h: 0.7 + rand() * 0.9,
        d: 1.4 + rand() * 1.6,
        ry,
        phase: rand() * 6,
      });
    }
  }
  return { near, far, band, high };
}

const m4 = new Matrix4();
const q = new Quaternion();
const e = new Euler();
const p = new Vector3();
const s = new Vector3();

function place(im: InstancedMesh, puffs: readonly Puff[], t: number, bob: number): void {
  for (let i = 0; i < puffs.length; i++) {
    const b = puffs[i];
    if (!b) continue;
    p.set(b.x, b.y + Math.sin(t * 0.4 + b.phase) * bob, b.z);
    q.setFromEuler(e.set(0, b.ry, 0));
    im.setMatrixAt(i, m4.compose(p, q, s.set(b.w, b.h, b.d)));
  }
  im.instanceMatrix.needsUpdate = true;
}

export function createClouds(scene: Scene): Clouds {
  const rand = createRandom(7);
  const sets = ring(rand);
  const box = new BoxGeometry(1, 1, 1);
  const mat = rimMaterial('#ffffff');
  const color = new Color();

  function instanced(puffs: readonly Puff[], tint: Color, shadow: boolean): InstancedMesh {
    const im = new InstancedMesh(box, mat, puffs.length);
    im.receiveShadow = shadow;
    for (let i = 0; i < puffs.length; i++) {
      color.copy(WHITE).lerp(tint, rand() * 0.55);
      im.setColorAt(i, color);
    }
    place(im, puffs, 0, 0);
    im.computeBoundingSphere();
    return im;
  }
  const near = instanced(sets.near, CREAM, true);
  const far = instanced(sets.far, CREAM, false);
  const band = instanced(sets.band, LILAC, false);
  const high = instanced(sets.high, CREAM, false);
  // The near mounds bob in place, so their bounds must hold the bob.
  near.frustumCulled = false;

  const floorGeo = new CylinderGeometry(FLOOR_R, FLOOR_R - 2, FLOOR_TOP - FLOOR_BOTTOM, 28);
  // Both sides: on the arrival the camera passes through the floor and sees its inside.
  // A faint glow keeps the underside light when the camera passes under it.
  const floorMat = rimMaterial('#ffffff');
  floorMat.side = DoubleSide;
  floorMat.emissive.set('#fff0e6');
  floorMat.emissiveIntensity = 0.12;
  const bandMat = rimMaterial('#ffffff');
  bandMat.emissive.copy(floorMat.emissive);
  bandMat.emissiveIntensity = 0.35;
  band.material = bandMat;
  const floor = new Mesh(floorGeo, floorMat);
  floor.position.y = (FLOOR_TOP + FLOOR_BOTTOM) / 2;
  floor.receiveShadow = true;
  // The sea of cloud reaches past the far plane. The fog fades it into the sky at the horizon.
  const seaGeo = new CircleGeometry(600, 48);
  const sea = new Mesh(seaGeo, mat);
  sea.rotation.x = -Math.PI / 2;
  sea.position.y = -1.05;

  const parts = [floor, sea, near, far, band, high];
  scene.add(...parts);
  const materials: Material[] = [mat, floorMat, bandMat];

  return {
    update(_dt, t) {
      place(near, sets.near, t, 0.05);
      // The far banks and the high clouds drift slowly around the set.
      far.rotation.y = t * 0.0035;
      band.rotation.y = -t * 0.006;
      high.rotation.y = t * 0.006;
    },
    dispose() {
      scene.remove(...parts);
      for (const im of [near, far, band, high]) im.dispose();
      box.dispose();
      floorGeo.dispose();
      seaGeo.dispose();
      for (const m of materials) m.dispose();
    },
  };
}
