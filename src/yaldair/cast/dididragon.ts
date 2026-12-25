// Dididragon, the watcher: a long bone-white skull on a snake body with two tiny arms. He
// slithers through the air. The head plans its path a little ahead. The body follows that same
// path, with a wave that runs from the head to the tail.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { clamp, kit, smooth } from '../../lib/box-kit';
import type { AirPoint, Layout } from '../scene/layout';
import type { Model } from '../scene/types';
import { closedPath } from './path';

export interface Dragon extends Model {
  readonly update: (dt: number, t: number) => void;
  /** A group at the head, for a name tag, a tap, or a close view. */
  readonly head: Group;
  /** He leaves the loop, circles this floor point once, and joins the loop again. */
  visit(u: number, v: number): void;
  /** He circles this floor point slowly until `release()`. */
  hover(u: number, v: number): void;
  release(): void;
  /** On: he coils up on the perch and sleeps. Off: he uncoils and flies again. */
  sleep(on: boolean): void;
  /** Puts him on the loop at the time t (seconds), with no motion. It ends all visits. */
  still(t: number): void;
}

// Sizes in room units.
/** The radius of the plane under his bed. */
const HULL = 1.25;
/** The length of the body from the neck to the tip of the tail. */
const BODY = 5.3;
const BONES = 34;
const GAP = BODY / BONES;
/** The distance between two samples of the path. */
const DS = 0.05;
/** The path is known this far ahead of the head, so the head can look into a turn. */
const AHEAD = 1;
/** The number of path samples that stay. It covers the body, the way ahead, and a rest. */
const KEEP = 256;
/** The numbers of a sample: u, y, v, the size of the wave, in the air (1) or in bed (0), and how
 * much the head turns to the point of the visit. */
const NUMS = 6;
/** The points of the spine, and the path distance between two of them. */
const SPINE = 92;
const SPINE_STEP = 0.075;
/** One wave of the body has this length. */
const WAVE = (2 * Math.PI) / 2.5;
const LOW = 1.9;
const RING = 1.2;
const RING_Y = 2.12;
/** The bone of the back that holds the arms. */
const ARM_BONE = 4;
/** The length of the upper arm, and of the forearm. */
const LIMB = 0.27;
const FINGERS = 3;

const BONE = '#eef3fa';
const SHADE = '#b9c8dc';
const DARK = '#141a2a';
const FIN = '#8fd3f5';
const EYE = '#7fe9ff';

type Guide =
  | { kind: 'loop'; s: number }
  | { kind: 'link'; line: Float32Array; i: number; next: Guide }
  | { kind: 'ring'; u: number; v: number; a: number; sign: number; left: number }
  | { kind: 'coil'; line: Float32Array; i: number };

/** A soft maximum: a corner between a and b becomes a curve of size k. */
const softMax = (a: number, b: number, k: number): number =>
  (a + b + Math.sqrt((a - b) ** 2 + k * k)) / 2;

/** The bone material: flat Lambert, with a cool light on each side that turns from the viewer. */
export function boneMaterial(): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      float rim = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
      totalEmissiveRadiance += diffuseColor.rgb * (vec3(0.05, 0.07, 0.11) + rim * rim * vec3(0.12, 0.42, 0.85));`,
    );
  };
  return m;
}

/** The skull with an open jaw. The neck joint is at the origin and the nose points to +z. */
function skull(material: MeshLambertMaterial): { head: Group; jaw: Group } {
  const k = kit();
  const { box } = k;
  // The round back of the skull and the brow.
  box([0.5, 0.42, 0.42], [0, 0.12, 0.2], BONE);
  box([0.4, 0.54, 0.34], [0, 0.12, 0.2], BONE);
  box([0.58, 0.24, 0.22], [0, 0.08, 0.14], BONE);
  box([0.55, 0.09, 0.3], [0, -0.02, 0.38], BONE);
  box([0.34, 0.4, 0.2], [0, 0.1, 0], BONE);
  // The long snout. It gets lower and thinner toward the nose.
  box([0.4, 0.34, 0.34], [0, 0.06, 0.5], BONE);
  box([0.36, 0.26, 0.34], [0, 0.02, 0.78], BONE);
  box([0.4, 0.27, 0.18], [0, 0.05, 1.0], BONE);
  box([0.28, 0.08, 0.14], [0, 0.2, 0.98], BONE);
  // The big eye holes. Each goes over the edge, so it shows from the side and from above.
  for (const s of [-1, 1]) {
    box([0.14, 0.3, 0.27], [s * 0.205, 0.215, 0.38], DARK);
    box([0.06, 0.065, 0.065], [s * 0.255, 0.21, 0.4], EYE);
    box([0.08, 0.1, 0.09], [s * 0.115, 0.215, 1.04], DARK);
    box([0.05, 0.1, 0.2], [s * 0.19, 0.03, 0.66], SHADE);
    // Chunky teeth.
    for (let i = 0; i < 4; i++) {
      box([0.08, 0.15 - (i % 2) * 0.05, 0.09], [s * 0.15, -0.15, 0.58 + i * 0.145], '#ffffff');
    }
  }
  box([0.09, 0.13, 0.07], [0, -0.13, 1.06], '#ffffff');
  box([0.28, 0.06, 0.6], [0, -0.1, 0.7], '#3a2a3c');
  const jaw = k.sub([0, -0.12, 0.2]);
  box([0.42, 0.13, 0.34], [0, -0.08, 0.1], BONE, null, jaw);
  box([0.34, 0.11, 0.5], [0, -0.12, 0.48], BONE, null, jaw);
  box([0.3, 0.15, 0.12], [0, -0.11, 0.74], BONE, null, jaw);
  box([0.22, 0.03, 0.42], [0, -0.055, 0.44], '#3a2a3c', null, jaw);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      box([0.07, 0.12, 0.08], [s * 0.125, -0.02, 0.4 + i * 0.15], '#ffffff', null, jaw);
    }
  }
  for (const mesh of k.fuse()) mesh.material = material;
  return { head: k.g, jaw };
}

/** One bone of the back. It is 1 wide and 1 high, and GAP long, so the thin tail stays joined. */
function bone(): BufferGeometry {
  const k = kit();
  const l = GAP * 1.12;
  // Two crossed boxes look like one round chunk.
  k.box([1, 0.62, l], [0, 0, 0], BONE);
  k.box([0.66, 1, l], [0, 0, 0], BONE);
  k.box([1.05, 0.44, l * 0.36], [0, 0.0, 0], SHADE);
  k.box([0.16, 0.5, l * 0.42], [0, 0.62, -l * 0.1], FIN, [-0.5, 0, 0]);
  const [mesh] = k.fuse();
  return mesh ? mesh.geometry : new BufferGeometry();
}

/** One half of an arm, from the joint at the origin down to the next joint. */
function limb(): BufferGeometry {
  const k = kit();
  k.box([0.105, LIMB, 0.105], [0, -LIMB / 2, 0], BONE);
  k.box([0.16, 0.12, 0.16], [0, 0, 0], BONE);
  k.box([0.17, 0.1, 0.14], [0, -LIMB, 0], BONE);
  const [mesh] = k.fuse();
  return mesh ? mesh.geometry : new BufferGeometry();
}

/** One finger with its claw, from the hand at the origin down. */
function finger(): BufferGeometry {
  const k = kit();
  k.box([0.062, 0.12, 0.068], [0, -0.06, 0], BONE);
  k.box([0.048, 0.11, 0.052], [0, -0.15, -0.017], DARK, [0.35, 0, 0]);
  const [mesh] = k.fuse();
  return mesh ? mesh.geometry : new BufferGeometry();
}

/** The width of the body at the part f (0 the neck, 1 the tip of the tail). */
function girth(f: number): number {
  const neck = 0.34 + 0.1 * smooth(f / 0.25);
  return neck * (1 - 0.84 * smooth((f - 0.3) / 0.75));
}

const HALOS = 16;
const PUFFS = 72;
const EYES = 2;
const LIGHTS = HALOS + PUFFS + EYES;
const PUFF_LIFE = 2.6;
const PUFF_GAP = 0.09;

/** Soft round lights that always face the camera, drawn in one call. */
function lights(): {
  mesh: Mesh;
  set(
    i: number,
    x: number,
    y: number,
    z: number,
    size: number,
    r: number,
    g: number,
    b: number,
  ): void;
  flush(): void;
} {
  const geo = new InstancedBufferGeometry();
  const quad = new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]);
  geo.setAttribute('position', new BufferAttribute(quad, 3));
  geo.setIndex([0, 1, 2, 0, 2, 3]);
  const place = new InstancedBufferAttribute(new Float32Array(LIGHTS * 4), 4);
  const tint = new InstancedBufferAttribute(new Float32Array(LIGHTS * 3), 3);
  geo.setAttribute('place', place);
  geo.setAttribute('tint', tint);
  geo.instanceCount = LIGHTS;
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: `attribute vec4 place; attribute vec3 tint; varying vec2 vQ; varying vec3 vT;
      void main() {
        vQ = position.xy; vT = tint;
        vec4 p = modelViewMatrix * vec4(place.xyz, 1.0);
        // The small lights (the eyes) come forward, so the skull does not cut them.
        p.z += place.w < 0.2 ? 0.12 : 0.0;
        p.xy += position.xy * place.w;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `varying vec2 vQ; varying vec3 vT;
      void main() {
        float d = max(0.0, 1.0 - dot(vQ, vQ));
        gl_FragColor = vec4(vT * d * d, 1.0);
      }`,
  });
  const mesh = new Mesh(geo, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return {
    mesh,
    set(i, x, y, z, size, r, g, b) {
      place.setXYZW(i, x, y, z, size);
      tint.setXYZ(i, r, g, b);
    },
    flush() {
      place.needsUpdate = true;
      tint.needsUpdate = true;
    },
  };
}

export function buildDididragon(layout: Layout): Dragon {
  const root = new Group();
  const material = boneMaterial();
  const { head, jaw } = skull(material);
  head.scale.setScalar(1.15);
  root.add(head);
  const body = new InstancedMesh(bone(), material, BONES);
  body.frustumCulled = false;
  body.castShadow = true;
  root.add(body);
  // The tiny arms: an upper arm and a forearm for each side, then the fingers.
  const limbs = new InstancedMesh(limb(), material, 4);
  const fingers = new InstancedMesh(finger(), material, 2 * FINGERS);
  for (const mesh of [limbs, fingers]) {
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    root.add(mesh);
  }
  const glow = lights();
  root.add(glow.mesh);

  // The plane, as a line from behind the nose to the torn end.
  const yaw = layout.plane.yaw;
  const axis = [Math.cos(yaw), -Math.sin(yaw)] as const;
  const [noseU, noseV] = layout.plane.nose;
  const perch: AirPoint = [noseU + axis[0] * 3.4, noseV + axis[1] * 3.4, 2.37];

  /** The lowest height for the middle of his body over the floor point (u, v). */
  function floorAt(u: number, v: number): number {
    const du = u - noseU;
    const dv = v - noseV;
    const along = clamp(du * axis[0] + dv * axis[1], 1, layout.plane.tail);
    const off = Math.hypot(du - axis[0] * along, dv - axis[1] * along);
    return LOW + (0.8 + 0.03 * along) * smooth((2.1 - off) / 1.1);
  }

  // The path. Sample n has its numbers at (n % KEEP) * NUMS.
  const loop = closedPath(layout.flight, { soften: 0.6 });
  const path = new Float32Array(KEEP * NUMS);
  /** The last sample, and the place of the head in samples. */
  let tip = 0;
  let headAt = 0;
  let guide: Guide = { kind: 'loop', s: 0 };
  const now = [0, 0, 0];
  const dirNow = [0, 0, 1];
  let swim = 1;
  let air = 1;
  let look = 0;

  // What he wants to do.
  let visits: [number, number][] = [];
  let hoverAt: [number, number] | null = null;
  let sleepy = false;
  let visiting = false;
  const focus = new Vector3();
  const focusTo = new Vector3();

  /** The coil on the back of the plane, from the outer end to the head in the middle. */
  function coilLine(): Float32Array {
    const turns = 1.9;
    const n = 220;
    const raw: number[] = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n;
      const a = (f - 1) * turns * 2 * Math.PI;
      const r = 0.72 - 0.36 * f;
      const u = Math.cos(a) * r - 0.1;
      const v = Math.sin(a) * r;
      const w = u * axis[1] - v * axis[0];
      const drop = HULL - Math.sqrt(Math.max(0.05, HULL * HULL - w * w));
      raw.push(perch[0] + u, perch[2] + 0.18 + 0.62 * smooth(f * 1.05) - drop * 0.8, perch[1] + v);
    }
    return even(raw);
  }

  /** Puts the points of a line at the distance DS from each other. */
  function even(raw: readonly number[]): Float32Array {
    const out: number[] = [];
    let left = 0;
    for (let i = 3; i < raw.length; i += 3) {
      const [ax = 0, ay = 0, az = 0, bx = 0, by = 0, bz = 0] = raw.slice(i - 3, i + 3);
      const d = Math.hypot(bx - ax, by - ay, bz - az);
      while (left < d) {
        const f = left / d;
        out.push(ax + (bx - ax) * f, ay + (by - ay) * f, az + (bz - az) * f);
        left += DS;
      }
      left -= d;
    }
    return new Float32Array(out);
  }

  // A link is a Bezier curve from the end of the known path to a point of the next guide.
  const ends = { p: [0, 0, 0], d: [0, 0, 1] };
  function bezier(f: number, out: number[]): number[] {
    const gap = Math.hypot(...now.map((x, k) => (ends.p[k] ?? 0) - x));
    const h = clamp(gap * 0.42, 0.5, 4);
    const g = 1 - f;
    for (let k = 0; k < 3; k++) {
      const a = now[k] ?? 0;
      const d = ends.p[k] ?? 0;
      const b = a + (dirNow[k] ?? 0) * h;
      const c = d - (ends.d[k] ?? 0) * h;
      out[k] = g * g * g * a + 3 * g * g * f * b + 3 * g * f * f * c + f * f * f * d;
    }
    return out;
  }
  /** The length of the link, plus a price for tight turns and for places outside the room. */
  function price(): number {
    const { u0, u1, v0, v1 } = layout.bounds;
    let sum = 0;
    let [x = 0, y = 0, z = 0] = now;
    let [dx = 0, dy = 0, dz = 0] = dirNow;
    const p = [0, 0, 0];
    for (let i = 1; i <= 20; i++) {
      const [px = 0, py = 0, pz = 0] = bezier(i / 20, p);
      const d = Math.hypot(px - x, py - y, pz - z) || 1e-4;
      const nx = (px - x) / d;
      const ny = (py - y) / d;
      const nz = (pz - z) / d;
      const turn = Math.acos(clamp(nx * dx + ny * dy + nz * dz, -1, 1));
      sum += d + 6 * Math.max(0, turn - d * 1.1);
      if (px < u0 + 0.4 || px > u1 - 0.4 || pz < v0 + 0.4 || pz > v1 - 0.1) sum += 1;
      [x, y, z, dx, dy, dz] = [px, py, pz, nx, ny, nz];
    }
    return sum;
  }
  function link(next: Guide): Guide {
    const raw: number[] = [];
    const p = [0, 0, 0];
    for (let i = 0; i <= 80; i++) raw.push(...bezier(i / 80, p));
    return { kind: 'link', line: even(raw), i: 1, next };
  }

  function toLoop(): Guide {
    let best: Guide = guide;
    let least = Infinity;
    const p = [0, 0, 0];
    for (let i = 0; i < 40; i++) {
      const s = (i / 40) * loop.length;
      const [u = 0, v = 0, y = 0] = loop.at(s, p);
      ends.p = [u, y, v];
      const [du = 0, dv = 0, dy = 0] = loop.dir(s, p);
      ends.d = [du, dy, dv];
      const cost = price();
      if (cost >= least) continue;
      least = cost;
      best = link({ kind: 'loop', s });
    }
    return best;
  }
  function toRing(u: number, v: number, left: number): Guide {
    let best: Guide = guide;
    let least = Infinity;
    for (let i = 0; i < 32; i++) {
      const sign = i % 2 ? 1 : -1;
      const a = (i / 32) * 2 * Math.PI;
      ends.p = [u + Math.cos(a) * RING, RING_Y, v + Math.sin(a) * RING];
      ends.d = [-Math.sin(a) * sign, 0, Math.cos(a) * sign];
      const cost = price();
      if (cost >= least) continue;
      least = cost;
      best = link({ kind: 'ring', u, v, a, sign, left });
    }
    focusTo.set(u, 1.1, v);
    return best;
  }
  const bed = coilLine();
  function toCoil(): Guide {
    ends.p = [bed[0] ?? 0, bed[1] ?? 0, bed[2] ?? 0];
    const d = [
      (bed[6] ?? 0) - (bed[0] ?? 0),
      (bed[7] ?? 0) - (bed[1] ?? 0),
      (bed[8] ?? 0) - (bed[2] ?? 0),
    ];
    const l = Math.hypot(...d) || 1;
    ends.d = d.map((x) => x / l);
    return link({ kind: 'coil', line: bed, i: 1 });
  }

  /** Chooses the next guide from what he wants to do. */
  function choose(): void {
    const next = visits.shift();
    visiting = next !== undefined;
    if (next) guide = toRing(next[0], next[1], 2 * Math.PI * RING);
    else if (hoverAt) guide = toRing(hoverAt[0], hoverAt[1], Infinity);
    else guide = sleepy ? toCoil() : toLoop();
  }

  const spot = [0, 0, 0];
  /** The next point of the path into `spot` (u, y, v). False when he lies in bed. */
  function step(): boolean {
    if (guide.kind === 'link' && guide.i * 3 >= guide.line.length) guide = guide.next;
    if (guide.kind === 'ring' && guide.left <= 0) {
      choose();
    }
    if (guide.kind === 'link') {
      const o = guide.i++ * 3;
      for (let k = 0; k < 3; k++) spot[k] = guide.line[o + k] ?? 0;
    } else if (guide.kind === 'loop') {
      guide.s += DS;
      const [u = 0, v = 0, y = 0] = loop.at(guide.s, spot);
      spot[1] = y;
      spot[2] = v;
      spot[0] = u;
    } else if (guide.kind === 'ring') {
      guide.a += (guide.sign * DS) / RING;
      guide.left -= DS;
      spot[0] = guide.u + Math.cos(guide.a) * RING;
      spot[1] = RING_Y;
      spot[2] = guide.v + Math.sin(guide.a) * RING;
    } else {
      const o = guide.i * 3;
      if (o >= guide.line.length) return false;
      guide.i++;
      for (let k = 0; k < 3; k++) spot[k] = guide.line[o + k] ?? 0;
    }
    return true;
  }

  /** Adds one sample to the path. */
  function extend(): boolean {
    if (!step()) return false;
    const [u = 0, y = 0, v = 0] = spot;
    const d = Math.hypot(u - (now[0] ?? 0), y - (now[1] ?? 0), v - (now[2] ?? 0));
    if (d > 1e-5) {
      dirNow[0] = (u - (now[0] ?? 0)) / d;
      dirNow[1] = (y - (now[1] ?? 0)) / d;
      dirNow[2] = (v - (now[2] ?? 0)) / d;
    }
    now[0] = u;
    now[1] = y;
    now[2] = v;
    // The way into the bed is calm, and the way out gets lively again.
    let toBed = guide.kind === 'coil';
    if (guide.kind === 'link' && guide.next.kind === 'coil') {
      toBed = (guide.line.length / 3 - guide.i) * DS < 1.3;
    }
    const k = DS / 0.55;
    swim += ((toBed ? 0 : guide.kind === 'ring' ? 0.5 : 1) - swim) * k;
    air += ((toBed ? 0 : 1) - air) * k;
    look += ((guide.kind === 'ring' ? 1 : 0) - look) * k;
    tip++;
    const o = (tip % KEEP) * NUMS;
    path[o] = u;
    path[o + 1] = y;
    path[o + 2] = v;
    path[o + 3] = swim;
    path[o + 4] = air;
    path[o + 5] = look;
    return true;
  }

  const sample = new Float32Array(NUMS);
  /** The path at x (in samples) into `sample`. */
  function readPath(x: number): void {
    const c = clamp(x, tip - KEEP + 2, tip);
    const i = Math.floor(c);
    const f = c - i;
    const a = (i % KEEP) * NUMS;
    const b = (Math.min(i + 1, tip) % KEEP) * NUMS;
    for (let k = 0; k < NUMS; k++)
      sample[k] = (path[a + k] ?? 0) * (1 - f) + (path[b + k] ?? 0) * f;
  }

  // The motion of the body.
  let phase = 0;
  let clock = 0;
  let speed = 1.7;
  const spine = new Float32Array(SPINE * 3);
  const calm = new Float32Array(SPINE);
  const arc = new Float32Array(SPINE);
  const P = new Vector3();
  const Q = new Vector3();
  const T = new Vector3();
  const U = new Vector3();
  const S = new Vector3();
  const R = new Vector3();
  const L = new Vector3();
  const M = new Matrix4();
  const bones = Array.from({ length: BONES + 1 }, () => new Vector3());
  const quat = new Quaternion();
  const headQuat = new Quaternion();
  const chest = new Matrix4();
  const joint = new Matrix4();
  const wrist = new Matrix4();
  const fold = new Matrix4();
  const euler = new Euler();

  /** The spine at the path distance e behind the head (before the head when below 0) into `out`. */
  function wavePoint(e: number, out: Vector3): void {
    const x = headAt - e / DS;
    readPath(x + 3);
    const u = sample[0] ?? 0;
    const v = sample[2] ?? 0;
    readPath(x - 3);
    let su = -(v - (sample[2] ?? 0));
    let sv = u - (sample[0] ?? 0);
    const l = Math.hypot(su, sv) || 1;
    su /= l;
    sv /= l;
    readPath(x);
    const w = sample[3] ?? 0;
    const a = w * (0.12 + 0.36 * smooth((e + 0.3) / 1.7));
    const side = a * Math.sin(WAVE * e - phase);
    // The head is held up, and the body hangs a little under it.
    const lift =
      w * (0.24 * Math.exp(-((e / 0.7) ** 2)) - 0.08) +
      a * 0.42 * Math.sin(WAVE * 0.8 * e - phase * 0.8 + 1.1);
    out.set((sample[0] ?? 0) + su * side, (sample[1] ?? 0) + lift, (sample[2] ?? 0) + sv * side);
    const free = sample[4] ?? 1;
    out.y += (softMax(out.y, floorAt(out.x, out.z), 0.2) - out.y) * free;
  }

  let spineAt = 0;
  /** The spine at the arc distance a from the head into `out`. Gives the calm value there. */
  function onSpine(a: number, out: Vector3): number {
    while (spineAt < SPINE - 2 && (arc[spineAt + 1] ?? 0) < a) spineAt++;
    const i = spineAt;
    const a0 = arc[i] ?? 0;
    const f = clamp((a - a0) / ((arc[i + 1] ?? 0) - a0 || 1), 0, 1);
    const o = i * 3;
    out.set(
      (spine[o] ?? 0) * (1 - f) + (spine[o + 3] ?? 0) * f,
      (spine[o + 1] ?? 0) * (1 - f) + (spine[o + 4] ?? 0) * f,
      (spine[o + 2] ?? 0) * (1 - f) + (spine[o + 5] ?? 0) * f,
    );
    return (calm[i] ?? 0) * (1 - f) + (calm[i + 1] ?? 0) * f;
  }

  // The trail behind the tail.
  const puffs = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, age: PUFF_LIFE }));
  let puffNext = 0;
  const puffAt = new Vector3();

  // The jaw chatters in bursts.
  let burst = 0;
  let quiet = 2;
  let bursts = 0;

  /** Moves `joint` to the point (x, y, z) of its own space, and turns it there. */
  function hinge(x: number, y: number, z: number, rx: number, rz: number): void {
    fold.makeRotationFromEuler(euler.set(rx, 0, rz, 'ZXY')).setPosition(x, y, z);
    joint.multiply(fold);
  }

  /**
   * Sets the arms on the chest. They paddle in the air, drag behind him when he is fast, and type
   * when he watches a person (`watch`). In bed (`awake` is 0) they are folded and still.
   */
  function poseArms(awake: number, watch: number): void {
    const free = awake * (1 - watch);
    const busy = awake * watch;
    const rest = 1 - awake;
    const drag = free * smooth((speed - 1.5) / 1.3);
    // In a visit the head turns to the person, so the arm on that side makes room for the jaw.
    L.copy(focus).sub(head.position).setY(0).normalize();
    const side = L.dot(S.setFromMatrixColumn(chest, 0));
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      const room = busy * clamp(s * side * 1.5, 0, 1);
      const paddle = Math.sin(phase + i * Math.PI);
      const follow = Math.sin(phase + i * Math.PI - 1.1);
      const tap = Math.sin(clock * 11 + i * Math.PI);
      joint.copy(chest);
      // A turn about x above 0 goes to the back, and below 0 to the front.
      hinge(
        s * (0.18 + 0.05 * rest),
        -0.1 * awake,
        0,
        (0.3 + 0.38 * paddle) * free + 0.6 * drag + 0.45 * busy + 0.85 * room + 1.6 * rest,
        s * (0.8 * free + 0.75 * busy + 0.4 * rest),
      );
      limbs.setMatrixAt(i * 2, joint);
      hinge(
        0,
        -LIMB,
        0,
        (-1.55 + 0.6 * drag + 0.3 * follow) * free +
          (-1.45 + 0.25 * tap) * busy +
          0.3 * room -
          2.75 * rest,
        s * (0.35 * rest - 0.25 * awake),
      );
      limbs.setMatrixAt(i * 2 + 1, joint);
      wrist.copy(joint);
      for (let n = 0; n < FINGERS; n++) {
        const spread = n - (FINGERS - 1) / 2;
        const type = Math.max(0, Math.sin(clock * 15 + n * 2.1 + i * 1.3));
        const curl = (0.3 + 0.2 * follow) * free + (0.05 + 0.9 * type) * busy + 1.4 * rest;
        joint.copy(wrist);
        hinge(spread * 0.06, -LIMB - 0.02, 0, curl, spread * 0.5);
        fingers.setMatrixAt(i * FINGERS + n, joint);
      }
    }
    limbs.instanceMatrix.needsUpdate = true;
    fingers.instanceMatrix.needsUpdate = true;
  }

  /** Sets the bones, the skull, and the lights from the path. `k`: how far the head turns. */
  function pose(k: number): void {
    // The spine, then its length, so the bones stay at even distances on it.
    let far = 0;
    for (let j = 0; j < SPINE; j++) {
      wavePoint(j * SPINE_STEP, P);
      calm[j] = 1 - (sample[4] ?? 1);
      const o = j * 3;
      if (j)
        far += Math.hypot(
          P.x - (spine[o - 3] ?? 0),
          P.y - (spine[o - 2] ?? 0),
          P.z - (spine[o - 1] ?? 0),
        );
      arc[j] = far;
      spine[o] = P.x;
      spine[o + 1] = P.y;
      spine[o + 2] = P.z;
    }
    // The bones. The last ones bend up into the curl of the tail.
    const CURL = Math.floor(BONES * 0.6);
    spineAt = 0;
    for (let i = 0; i <= BONES; i++) {
      const b = bones[i];
      if (!b) continue;
      const rest = onSpine(i * GAP, P);
      if (i > CURL) {
        const f = (i - CURL) / (BONES - CURL);
        const prev = bones[i - 1] ?? b;
        // The direction toward the tail, turned up by the curl.
        T.copy(P).sub(Q);
        const flat = Math.hypot(T.x, T.z) || 1e-4;
        const bend =
          (1 - rest) *
          (1.62 * smooth(f / 0.5) - 1.15 * smooth((f - 0.62) / 0.4)) *
          (0.92 + 0.08 * Math.sin(clock * 1.7));
        const pitch = Math.atan2(T.y, flat) * (1 - 0.6 * (1 - rest) * smooth(f * 3)) + bend;
        b.set((T.x / flat) * Math.cos(pitch), Math.sin(pitch), (T.z / flat) * Math.cos(pitch));
        b.multiplyScalar(GAP).add(prev);
      } else {
        b.copy(P);
      }
      Q.copy(P);
    }
    U.set(0, 1, 0);
    for (let i = 0; i < BONES; i++) {
      const b = bones[i];
      const before = bones[Math.max(0, i - 1)];
      const after = bones[i + 1];
      if (!b || !before || !after) continue;
      T.copy(before).sub(after).normalize();
      // Lean into the turn: the top of a bone points to the inside of the curve.
      const tilt = 1 - Math.abs(T.y);
      U.y += 0.35 * tilt;
      if (i > 0) {
        U.addScaledVector(b, (-0.5 * tilt) / GAP);
        U.addScaledVector(before, (0.25 * tilt) / GAP);
        U.addScaledVector(after, (0.25 * tilt) / GAP);
      }
      S.crossVectors(U, T).normalize();
      U.crossVectors(T, S);
      const rest =
        1 - (path[((((Math.floor(headAt) - i * 2) % KEEP) + KEEP) % KEEP) * NUMS + 4] ?? 1);
      const g = girth(i / (BONES - 1)) * (1 + 0.07 * rest * Math.sin(clock * 1.5 - i * 0.12));
      M.makeBasis(R.copy(S).multiplyScalar(g), L.copy(U).multiplyScalar(g), T);
      M.setPosition(b);
      body.setMatrixAt(i, M);
      if (i === ARM_BONE) chest.makeBasis(S, U, T).setPosition(b);
    }
    body.instanceMatrix.needsUpdate = true;

    // The skull: it looks where the path goes, and at the point of a visit.
    wavePoint(-0.25, P);
    wavePoint(0.3, Q);
    head.position.copy(bones[0] ?? P);
    T.copy(P).sub(Q).normalize();
    readPath(headAt + 0.9 / DS);
    L.set(sample[0] ?? 0, sample[1] ?? 0, sample[2] ?? 0);
    readPath(headAt + 0.3 / DS);
    L.x -= sample[0] ?? 0;
    L.y -= sample[1] ?? 0;
    L.z -= sample[2] ?? 0;
    const awake = sample[4] ?? 1;
    const watch = sample[5] ?? 0;
    if (L.lengthSq() > 1e-4) T.addScaledVector(L.normalize(), 0.9 * awake).normalize();
    let turn = Math.atan2(T.x, T.z);
    let nod = Math.asin(clamp(T.y, -1, 1)) * 0.7;
    poseArms(awake, watch);
    const free = awake * (1 - watch);
    turn += free * (0.26 * Math.sin(clock * 0.83) + 0.16 * Math.sin(clock * 1.57 + 1));
    nod += free * (0.12 * Math.sin(clock * 0.61 + 2) - 0.04) - 0.3 * (1 - awake);
    if (watch > 0.001) {
      L.copy(focus).sub(head.position);
      const want = Math.atan2(L.x, L.z);
      const off = Math.atan2(Math.sin(want - turn), Math.cos(want - turn));
      turn += clamp(off, -1.25, 1.25) * watch;
      nod += (Math.atan2(L.y, Math.hypot(L.x, L.z)) * 0.8 - nod) * watch;
    }
    const lean = clamp(Math.sin(turn - Math.atan2(T.x, T.z)) * 0.35, -0.5, 0.5);
    T.set(Math.sin(turn) * Math.cos(nod), Math.sin(nod), Math.cos(turn) * Math.cos(nod));
    S.set(Math.cos(turn), 0, -Math.sin(turn));
    U.crossVectors(T, S);
    M.makeBasis(S, U, T);
    headQuat.setFromRotationMatrix(M);
    quat.setFromAxisAngle(R.set(0, 0, 1), -lean * free);
    headQuat.multiply(quat);
    head.quaternion.slerp(headQuat, k);
    head.updateMatrix();

    // The soft light around him, the light in his eyes, and the trail.
    for (let i = 0; i < HALOS; i++) {
      const b = bones[Math.round((i / (HALOS - 1)) * BONES)];
      if (!b) continue;
      const g = girth(i / (HALOS - 1));
      const p = 0.75 + 0.25 * Math.sin(clock * 2 - i * 0.7);
      const f = (0.4 + 0.6 * awake) * p;
      glow.set(i, b.x, b.y, b.z, 0.3 + g * 1.3, 0.02 * f, 0.075 * f, 0.15 * f);
    }
    for (let i = 0; i < EYES; i++) {
      P.set(i ? 0.29 : -0.29, 0.21, 0.4).applyMatrix4(head.matrix);
      const f = 0.15 + 0.85 * awake;
      glow.set(HALOS + i, P.x, P.y, P.z, 0.19, 0.05 * f, 0.5 * f, 0.75 * f);
    }
    for (let i = 0; i < PUFFS; i++) {
      const p = puffs[i];
      if (!p) continue;
      const f = Math.max(0, 1 - p.age / PUFF_LIFE);
      const on = f * f * Math.min(1, p.age * 5);
      glow.set(
        HALOS + EYES + i,
        p.x,
        p.y,
        p.z,
        0.17 + 0.2 * (1 - f),
        0.05 * on,
        0.18 * on,
        0.38 * on,
      );
    }
    glow.flush();
  }

  function still(t: number): void {
    visits = [];
    hoverAt = null;
    sleepy = false;
    visiting = false;
    const s = 1.8 * t;
    swim = air = 1;
    look = 0;
    tip = headAt = 0;
    guide = { kind: 'loop', s: s - KEEP * DS };
    for (let i = 0; i < KEEP; i++) extend();
    headAt = tip - AHEAD / DS;
    phase = WAVE * (1.2 * s + 0.4 * t);
    clock = t;
    speed = 1.8;
    burst = 0;
    for (const p of puffs) p.age = PUFF_LIFE;
    jaw.rotation.x = 0.42;
    pose(1);
    puffAt.copy(bones[BONES] ?? P);
  }
  still(0);

  /** Plans again at once, but never in the middle of a visit. */
  function replan(): void {
    if (!visiting) choose();
  }

  return {
    root,
    height: 0.8,
    head,
    visit(u, v) {
      visits = [[u, v]];
      replan();
    },
    hover(u, v) {
      hoverAt = [u, v];
      replan();
    },
    release() {
      if (!hoverAt) return;
      hoverAt = null;
      replan();
    },
    sleep(on) {
      if (on === sleepy) return;
      sleepy = on;
      if (!hoverAt) replan();
    },
    still,
    update(dt) {
      clock += dt;
      // Long glides with small surges. A visit is quick on the way, and slow at the end of it.
      const surge = Math.max(0, Math.sin(clock * 0.47 + 0.8 * Math.sin(clock * 0.19))) ** 5;
      let want = 1.55 + 0.3 * Math.sin(clock * 0.71) + 1.15 * surge;
      if (guide.kind === 'ring') want = guide.left === Infinity ? 0.85 : 1.45;
      if (guide.kind === 'link') {
        if (guide.next.kind === 'ring') want = guide.next.left === Infinity ? 1.9 : 2.5;
        if (guide.next.kind === 'coil') want = 1.6;
      }
      if (guide.kind === 'coil') want = Math.min(1.1, 0.03 + (tip - headAt) * DS * 0.9);
      speed += (want - speed) * (1 - Math.exp(-dt * 1.8));
      if (guide.kind === 'coil') speed = Math.min(speed, want);
      headAt += (speed * dt) / DS;
      while (tip < headAt + AHEAD / DS && extend());
      headAt = Math.min(headAt, tip);
      phase += WAVE * (1.2 * speed + 0.4) * dt;
      focus.lerp(focusTo, 1 - Math.exp(-dt * 3));

      for (const p of puffs) {
        p.age += dt;
        p.y += dt * 0.05;
      }
      // The jaw: slow breath, and bursts of 5 to 9 bites.
      quiet -= dt * (guide.kind === 'ring' ? 2.5 : 1);
      if (quiet <= 0 && burst <= 0) {
        bursts++;
        burst = 0.9 + 0.5 * Math.abs(Math.sin(bursts * 2.4));
        quiet = burst + 2.4 + 1.8 * Math.abs(Math.sin(bursts * 1.7));
      }
      burst = Math.max(0, burst - dt);
      readPath(headAt);
      const awake = sample[4] ?? 1;
      const bite = Math.min(1, burst * 6) * Math.abs(Math.sin(burst * 6.5 * Math.PI));
      const open = (0.42 + 0.07 * Math.sin(clock * 1.1)) * (0.25 + 0.75 * awake);
      jaw.rotation.x += (open * (1 - bite * awake) - jaw.rotation.x) * (1 - Math.exp(-dt * 40));
      pose(1 - Math.exp(-dt * 9));
      // The tail leaves a light at each PUFF_GAP of its way.
      const end = bones[BONES];
      if (!end) return;
      let gap = puffAt.distanceTo(end);
      while (gap > PUFF_GAP) {
        puffAt.lerp(end, PUFF_GAP / gap);
        gap -= PUFF_GAP;
        const p = puffs[puffNext];
        puffNext = (puffNext + 1) % PUFFS;
        if (p) Object.assign(p, { x: puffAt.x, y: puffAt.y, z: puffAt.z, age: 0 });
      }
    },
  };
}
