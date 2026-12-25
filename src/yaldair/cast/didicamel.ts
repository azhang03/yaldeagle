// Didicamel, the hauler: a wide skull on a plain camel with one hump. He walks a closed path,
// takes the bags that wait at the desks, and gives them to the plane at the hatch.
import {
  CanvasTexture,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
  BufferGeometry,
} from 'three';
import {
  EL,
  clamp,
  clamp01,
  ease,
  kit,
  lerpAngle,
  smooth,
  texture,
  type Vec3,
} from '../../lib/box-kit';
import type { FloorPoint, Layout } from '../scene/layout';
import type { Model } from '../scene/types';
import { boneMaterial } from './dididragon';
import { closedPath } from './path';

export type Desk = 'michael' | 'freddy';
export type Waiting = Record<Desk, number>;

export interface Camel extends Model {
  readonly update: (dt: number, t: number) => void;
  /** The group of his body, for a name tag, a tap, or a close view. */
  readonly anchor: Group;
  /** The number of bags that stay on the hump. Bags that `unload` sent away do not count. */
  setLoad(n: number): void;
  /** The bags on the floor at the two desks. He takes them when he comes past. */
  setWaiting(waiting: Waiting): void;
  /** Takes n bags off the load. He brings them to the hatch, and they slide into the plane. */
  unload(n: number): void;
  /** Sets the bags at once, with no motion. `t`: also the place on the walk, by time. */
  still(state: { load: number; waiting: Waiting; t?: number }): void;
  /**
   * He took n bags at this desk. The model has already moved them from `waiting` to `load`, so
   * the same numbers can come back through `setLoad` and `setWaiting`.
   */
  onPickup: ((who: Desk, n: number) => void) | null;
  /** The bags of an `unload` are in the plane. */
  onUnloaded: ((n: number) => void) | null;
}

const FUR = '#cfc8bb';
const FUR_LOW = '#b4ac9f';
const BONE = '#f2f6fc';
const DARK = '#12151f';
const CLOTH = '#e2308f';
const TRIM = '#ffc93c';

const PACE = 0.35;
const HURRY = 1.05;
/** He takes a pile when the middle of his body is this near to it. */
const NEAR = 0.8;
/** The part of a step in which the foot stands on the floor. */
const STANCE = 0.66;
const HIP = 0.63;
const THIGH = 0.32;
const SHIN = 0.32;
/** The legs: side, place along the body, and place in the step. Both legs of a side move together. */
const LEGS = [
  { x: 0.14, z: -0.36, step: 0, knee: -1 },
  { x: 0.14, z: 0.33, step: 0.1, knee: 1 },
  { x: -0.14, z: -0.36, step: 0.5, knee: -1 },
  { x: -0.14, z: 0.33, step: 0.6, knee: 1 },
] as const;
/** The place in a step where all four feet stand. A second one is half a step later. */
const STAND = 0.03;

const COLORS = [
  '#e8483f',
  '#2f9e8f',
  '#f2a92f',
  '#4a6fe0',
  '#8c55c9',
  '#e87fa8',
  '#6bb34a',
  '#d9703a',
];
/** The places on the hump: the middle, the size, and the turn. The pile gets silly from the top on. */
const SLOTS: readonly { p: Vec3; s: Vec3; r: Vec3 }[] = [
  { p: [0.37, 0.88, -0.04], s: [0.16, 0.32, 0.42], r: [0, 0, 0.1] },
  { p: [-0.37, 0.88, -0.04], s: [0.16, 0.32, 0.42], r: [0, 0, -0.1] },
  { p: [0, 1.4, -0.06], s: [0.44, 0.19, 0.62], r: [0, 0.08, 0] },
  { p: [0.02, 1.58, -0.04], s: [0.38, 0.17, 0.52], r: [0, -0.2, 0.03] },
  { p: [-0.03, 1.74, -0.08], s: [0.36, 0.16, 0.44], r: [0, 0.3, -0.04] },
  { p: [0, 1.03, -0.5], s: [0.36, 0.28, 0.17], r: [0.25, 0, 0.05] },
  { p: [0.04, 1.9, -0.04], s: [0.34, 0.17, 0.5], r: [0, -0.35, 0.05] },
  { p: [0.34, 1.16, -0.05], s: [0.17, 0.22, 0.32], r: [0, 0, 0.35] },
  { p: [-0.34, 1.16, -0.05], s: [0.17, 0.22, 0.32], r: [0, 0, -0.35] },
  { p: [-0.03, 2.06, -0.06], s: [0.32, 0.15, 0.36], r: [0, 0.5, -0.06] },
  { p: [0.03, 2.21, -0.05], s: [0.28, 0.15, 0.42], r: [0, -0.1, 0.06] },
  { p: [0, 2.36, -0.07], s: [0.26, 0.16, 0.3], r: [0, 0.7, -0.05] },
  { p: [0.02, 2.51, -0.05], s: [0.22, 0.14, 0.32], r: [0, -0.4, 0.08] },
  { p: [0, 2.66, -0.06], s: [0.2, 0.17, 0.2], r: [0, 0.3, -0.1] },
];
/** The places in a pile on the floor. */
const PILE: readonly { p: Vec3; s: Vec3; r: Vec3 }[] = [
  { p: [-0.14, 0.17, 0], s: [0.2, 0.34, 0.4], r: [0, 1.4, 0] },
  { p: [0.2, 0.11, 0.08], s: [0.32, 0.2, 0.42], r: [0, 0.5, 0] },
  { p: [0.18, 0.31, 0.06], s: [0.28, 0.19, 0.36], r: [0, 1.0, 0] },
  { p: [-0.12, 0.42, 0], s: [0.24, 0.16, 0.36], r: [0, 1.7, 0.05] },
  { p: [0.04, 0.57, 0.03], s: [0.24, 0.16, 0.3], r: [0, 0.8, -0.05] },
];

interface Bag {
  look: number;
  /** The time since it came to its place. */
  age: number;
}
interface Hop {
  look: number;
  f: number;
  time: number;
  from: Matrix4;
  /** The desk it came from, or null for a bag on its way into the hatch. */
  who: Desk | null;
  slot: number;
}

/** A bag of size 1 in each direction. White parts take the color of the bag. */
function bagShape(kind: number): BufferGeometry {
  const k = kit();
  if (kind === 1) {
    // A travel bag: a roll with two straps.
    k.cyl(0.5, 0.94, [0, 0, 0], '#ffffff', [Math.PI / 2, 0, 0]);
    for (const s of [-0.24, 0.24]) k.box([1.04, 0.9, 0.1], [0, 0.03, s], '#4a4038');
    k.box([0.12, 0.12, 0.5], [0, 0.55, 0], '#4a4038');
  } else {
    k.box([1, 1, 0.92], [0, 0, 0], '#ffffff');
    k.box([0.9, 0.86, 1], [0, 0, 0], '#e4e4e4');
    if (kind === 0) for (const s of [-0.28, 0.28]) k.box([1.04, 1.04, 0.09], [0, 0, s], '#5a4636');
    else k.box([1.04, 0.1, 1.03], [0, 0.18, 0], '#f7e7c4');
    k.box([0.1, 0.12, 0.34], [0, 0.55, 0], '#33302e');
  }
  return k.fuse()[0]?.geometry ?? new BufferGeometry();
}

/** A small round sign with a number for a pile that is too big to show. */
function countTag(): { mesh: Mesh; show(n: number): void } {
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 96;
  const map: CanvasTexture = texture(canvas);
  const mesh = new Mesh(
    new PlaneGeometry(0.5, 0.3),
    new MeshBasicMaterial({ map, transparent: true }),
  );
  mesh.rotation.x = -EL * 0.8;
  mesh.visible = false;
  let shown = 0;
  return {
    mesh,
    show(n) {
      mesh.visible = n > 0;
      if (n === shown || n <= 0) return;
      shown = n;
      const x = canvas.getContext('2d');
      if (!x) return;
      x.clearRect(0, 0, 160, 96);
      x.fillStyle = TRIM;
      x.beginPath();
      x.roundRect(4, 4, 152, 88, 26);
      x.fill();
      x.fillStyle = '#2a1430';
      x.font = `800 ${n > 999 ? 46 : 60}px system-ui, sans-serif`;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(`×${n}`, 80, 52);
      map.needsUpdate = true;
    },
  };
}

function shape(): { rig: Group; torso: Group; neck: Group; head: Group; tail: Group } {
  const k = kit();
  const { box } = k;
  const torso = k.sub();
  box([0.4, 0.34, 0.92], [0, 0.74, 0], FUR, null, torso);
  box([0.46, 0.24, 0.78], [0, 0.75, -0.02], FUR, null, torso);
  box([0.34, 0.08, 0.72], [0, 0.55, 0], FUR_LOW, null, torso);
  // One big hump, round from steps.
  box([0.4, 0.14, 0.7], [0, 0.95, -0.06], FUR, null, torso);
  box([0.36, 0.13, 0.55], [0, 1.06, -0.06], FUR, null, torso);
  box([0.31, 0.12, 0.4], [0, 1.17, -0.06], FUR, null, torso);
  box([0.24, 0.08, 0.24], [0, 1.26, -0.06], FUR, null, torso);
  // The saddle cloth goes over the hump and hangs down on both sides.
  box([0.34, 0.04, 0.32], [0, 1.24, -0.06], CLOTH, null, torso);
  for (const s of [-1, 1]) {
    box([0.05, 0.2, 0.36], [s * 0.185, 1.13, -0.06], CLOTH, [0, 0, s * 0.22], torso);
    box([0.05, 0.34, 0.42], [s * 0.245, 0.88, -0.06], CLOTH, null, torso);
    box([0.06, 0.05, 0.44], [s * 0.247, 0.7, -0.06], TRIM, null, torso);
  }
  const neck = k.sub([0, 0.76, 0.4], torso);
  box([0.27, 0.27, 0.3], [0, -0.04, 0.08], FUR, [0.25, 0, 0], neck);
  box([0.23, 0.24, 0.24], [0, 0.03, 0.23], FUR, [-0.5, 0, 0], neck);
  box([0.2, 0.34, 0.2], [0, 0.2, 0.31], FUR, [-0.08, 0, 0], neck);
  // The skull: a round top, two big oval eye holes, a small nose, and two blocky teeth.
  const head = k.sub([0, 0.36, 0.3], neck);
  box([0.66, 0.26, 0.34], [0, 0.2, 0.08], BONE, null, head);
  box([0.58, 0.39, 0.36], [0, 0.21, 0.08], BONE, null, head);
  box([0.44, 0.49, 0.34], [0, 0.22, 0.08], BONE, null, head);
  box([0.28, 0.54, 0.28], [0, 0.22, 0.07], BONE, null, head);
  for (const s of [-1, 1]) {
    box([0.13, 0.14, 0.2], [s * 0.22, -0.02, 0.11], BONE, null, head);
    box([0.11, 0.2, 0.18], [s * 0.066, -0.06, 0.15], BONE, null, head);
    box([0.21, 0.1, 0.05], [s * 0.145, 0.23, 0.25], DARK, null, head);
    box([0.15, 0.16, 0.05], [s * 0.145, 0.23, 0.25], DARK, null, head);
    box([0.055, 0.045, 0.05], [s * 0.035, 0.075, 0.25], DARK, [0, 0, s * -0.5], head);
  }
  const tail = k.sub([0, 0.86, -0.46], torso);
  box([0.08, 0.32, 0.08], [0, -0.13, -0.05], FUR, [0.35, 0, 0], tail);
  box([0.12, 0.14, 0.11], [0, -0.32, -0.12], FUR_LOW, [0.2, 0, 0], tail);
  const material = boneMaterial();
  for (const mesh of k.fuse()) mesh.material = material;
  return { rig: k.g, torso, neck, head, tail };
}

/** A part of a leg: its top is at the origin and it hangs down. */
function limb(foot: boolean): BufferGeometry {
  const k = kit();
  if (foot) {
    k.box([0.09, SHIN, 0.1], [0, -SHIN / 2, 0], FUR_LOW);
    k.box([0.14, 0.12, 0.14], [0, -0.01, 0], FUR);
    k.box([0.15, 0.07, 0.19], [0, -SHIN + 0.02, 0.02], '#8f877b');
  } else {
    k.box([0.15, THIGH, 0.18], [0, -THIGH / 2, 0], FUR);
    k.box([0.18, 0.16, 0.24], [0, -0.05, 0], FUR);
  }
  return k.fuse()[0]?.geometry ?? new BufferGeometry();
}

const DESKS: readonly Desk[] = ['michael', 'freddy'];
const whole = (n: number): number => Math.max(0, Math.floor(n));

export function buildDidicamel(layout: Layout): Camel {
  const root = new Group();
  const { rig, torso, neck, head, tail } = shape();
  root.add(rig);
  const material = boneMaterial();
  const thighs = new InstancedMesh(limb(false), material, LEGS.length);
  const shins = new InstancedMesh(limb(true), material, LEGS.length);
  const bagMaterial = boneMaterial();
  const bags = [0, 1, 2].map((kind) => new InstancedMesh(bagShape(kind), bagMaterial, 48));
  for (const m of [thighs, shins, ...bags]) {
    m.castShadow = true;
    m.frustumCulled = false;
    root.add(m);
  }
  const colors = COLORS.map((c) => new Color(c));
  for (const m of bags) m.setColorAt(0, new Color());
  const tags = { hump: countTag(), michael: countTag(), freddy: countTag() };
  for (const who of DESKS) {
    const [u, v] = layout.bags[who];
    tags[who].mesh.position.set(u, 0.92, v);
  }
  root.add(tags.hump.mesh, tags.michael.mesh, tags.freddy.mesh);

  // The walk. s is the distance that he walked. A whole number of steps fits into one round.
  const walk = closedPath(layout.walk.points, { soften: 0.4 });
  const stride = walk.length / Math.round(walk.length / 0.68);
  const obstacles: FloorPoint[] = Object.values(layout.dead).map(([u, v]) => [u, v]);
  const hatchS = walk.nearest(layout.walk.hatch);
  // The opening in the side of the plane behind the hatch stop.
  const [hu] = layout.walk.hatch;
  const { nose, yaw: planeYaw } = layout.plane;
  const hatch = new Vector3(
    hu + 0.05,
    0.78 + 0.03 * (hu - nose[0]),
    nose[1] - (hu - nose[0]) * Math.tan(planeYaw) + 1.25,
  );

  let s = 0;
  let speed = PACE;
  let stopS: number | null = null;
  type Job = 'walk' | 'look' | 'pick' | 'unload';
  let job: Job = 'walk';
  let jobTime = 0;
  let next = 0;
  let desk: Desk = 'michael';
  let lookS = 3;
  let moveK = 1;
  let dip = 0;
  let toViewer = 0;
  let leanK = 0;
  let headYaw = 0;
  let clock = 0;

  // The counts. `load` and `waiting` are what the model was told. `moved` went from the pile of
  // this visit to the hump, but `onPickup` did not run yet. `leaving` goes to the hatch.
  let load = 0;
  const waiting: Waiting = { michael: 0, freddy: 0 };
  let moved = 0;
  let leaving = 0;
  let unloaded = 0;
  let looks = 0;
  let hump: Bag[] = [];
  const piles: Record<Desk, Bag[]> = { michael: [], freddy: [] };
  let hops: Hop[] = [];

  const a2 = [0, 0];
  const b2 = [0, 0];
  const pose = { x: 0, z: 0, yaw: 0 };
  /** The place of the body at the distance d. The front and the back both follow the path. */
  function poseAt(d: number): typeof pose {
    walk.at(d + 0.36, a2);
    walk.at(d - 0.36, b2);
    const dx = (a2[0] ?? 0) - (b2[0] ?? 0);
    const dz = (a2[1] ?? 0) - (b2[1] ?? 0);
    pose.x = ((a2[0] ?? 0) + (b2[0] ?? 0)) / 2;
    pose.z = ((a2[1] ?? 0) + (b2[1] ?? 0)) / 2;
    pose.yaw = Math.atan2(dx, dz);
    return pose;
  }
  /** The next place at or after d where all four feet stand. */
  function standAfter(d: number): number {
    const half = stride / 2;
    return (Math.ceil(d / half - STAND * 2) + STAND * 2) * half;
  }

  const F = new Vector3();
  const G = new Vector3();
  const H = new Vector3();
  const K = new Vector3();
  const X = new Vector3();
  const Y = new Vector3();
  const Z = new Vector3();
  const P = new Vector3();
  const Q = new Quaternion();
  const Q2 = new Quaternion();
  const SC = new Vector3();
  const M = new Matrix4();
  const N = new Matrix4();
  const E = new Group();

  /** The floor point of the foot of leg i for its step n. It depends on the walk only. */
  function plant(i: number, n: number, out: Vector3): void {
    const leg = LEGS[i] ?? LEGS[0];
    const { x, z, yaw } = poseAt((n + STANCE / 2 - leg.step) * stride);
    out.set(
      x + Math.cos(yaw) * leg.x + Math.sin(yaw) * leg.z,
      0.04,
      z - Math.sin(yaw) * leg.x + Math.cos(yaw) * leg.z,
    );
  }

  /** A leg part from `a` down to `b`. `ahead` is the front of the camel. */
  function setLimb(mesh: InstancedMesh, i: number, a: Vector3, b: Vector3, ahead: Vector3): void {
    Y.copy(a).sub(b).normalize();
    X.crossVectors(Y, ahead).normalize();
    Z.crossVectors(X, Y);
    M.makeBasis(X, Y, Z).setPosition(a);
    mesh.setMatrixAt(i, M);
  }

  const ahead = new Vector3();
  function setLegs(): void {
    torso.updateWorldMatrix(false, false);
    const yaw = rig.rotation.y;
    ahead.set(Math.sin(yaw), 0, Math.cos(yaw));
    for (let i = 0; i < LEGS.length; i++) {
      const leg = LEGS[i] ?? LEGS[0];
      const c = s / stride + leg.step;
      const n = Math.floor(c);
      const f = c - n;
      plant(i, n, F);
      if (f > STANCE) {
        plant(i, n + 1, G);
        const k = (f - STANCE) / (1 - STANCE);
        const mx = (F.x + G.x) / 2;
        const mz = (F.z + G.z) / 2;
        let near = 9;
        for (const [u, v] of obstacles) near = Math.min(near, Math.hypot(u - mx, v - mz));
        F.lerp(G, smooth(k));
        F.y += Math.sin(Math.PI * k) ** 1.3 * (0.09 + 0.2 * smooth((1 - near) / 0.45));
      }
      H.set(leg.x, HIP, leg.z).applyMatrix4(torso.matrix).applyMatrix4(rig.matrix);
      // The knee: two parts of a fixed length between the hip and the foot.
      K.copy(F).sub(H);
      const d = Math.min(K.length(), THIGH + SHIN - 0.005);
      K.normalize();
      const along = (d * d + THIGH * THIGH - SHIN * SHIN) / (2 * d);
      const out = Math.sqrt(Math.max(0, THIGH * THIGH - along * along));
      P.copy(ahead).addScaledVector(K, -ahead.dot(K)).normalize();
      G.copy(H)
        .addScaledVector(K, along)
        .addScaledVector(P, out * leg.knee);
      setLimb(thighs, i, H, G, ahead);
      setLimb(shins, i, G, F, ahead);
    }
    thighs.instanceMatrix.needsUpdate = true;
    shins.instanceMatrix.needsUpdate = true;
  }

  // The pile sways a little late, like a spring.
  const sway = { x: 0, z: 0, vx: 0, vz: 0 };
  function slotMatrix(i: number, out: Matrix4): Matrix4 {
    const {
      p,
      s: size,
      r,
    } = SLOTS[Math.min(i, SLOTS.length - 1)] ?? { p: [0, 0, 0], s: [1, 1, 1], r: [0, 0, 0] };
    const h = Math.max(0, p[1] - 1.2);
    const far = h ** 1.4;
    E.position.set(p[0] + sway.x * far, p[1], p[2] + sway.z * far);
    E.rotation.set(r[0] + sway.z * h * 0.7, r[1], r[2] - sway.x * h * 0.7);
    E.scale.set(...size);
    E.updateMatrix();
    return out.copy(E.matrix).premultiply(torso.matrix).premultiply(rig.matrix);
  }
  function pileMatrix(who: Desk, i: number, out: Matrix4): Matrix4 {
    const [u, v] = layout.bags[who];
    const {
      p,
      s: size,
      r,
    } = PILE[Math.min(i, PILE.length - 1)] ?? { p: [0, 0, 0], s: [1, 1, 1], r: [0, 0, 0] };
    E.position.set(u + p[0], p[1], v + p[2]);
    E.rotation.set(...r);
    E.scale.set(...size);
    E.updateMatrix();
    return out.copy(E.matrix);
  }

  const counts = [0, 0, 0];
  function drawBag(look: number, matrix: Matrix4): void {
    const kind = look % 3;
    const mesh = bags[kind];
    const i = counts[kind] ?? 0;
    const color = colors[(look * 3) % colors.length];
    if (!mesh || !color || i >= 48) return;
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color);
    counts[kind] = i + 1;
  }
  const inFlight = (): number => hops.reduce((n, h) => n + (h.who ? 1 : 0), 0);
  const onHump = (): number => load + leaving + moved - inFlight();
  const onFloor = (who: Desk): number =>
    Math.max(0, waiting[who] - (job === 'pick' && desk === who ? moved : 0));

  /** Makes the bags that show agree with the counts. */
  function fit(list: Bag[], n: number, age: number): void {
    while (list.length > n) list.pop();
    while (list.length < n) list.push({ look: looks++, age });
  }
  function fitAll(age: number): void {
    fit(hump, Math.min(SLOTS.length, onHump()), age);
    for (const who of DESKS) fit(piles[who], Math.min(PILE.length, onFloor(who)), age);
  }
  /** A new bag grows into its place, and a bag that lands gets flat for a moment. */
  function settle(m: Matrix4, age: number): Matrix4 {
    const grow = ease(age / 0.3);
    const flat = age < 0.6 ? Math.sin(age * 16) * 0.16 * (1 - age / 0.6) : 0;
    return m.scale(SC.set(grow * (1 + flat), grow * (1 - flat), grow * (1 + flat)));
  }

  function setBags(): void {
    counts.fill(0);
    hump.forEach((bag, i) => drawBag(bag.look, settle(slotMatrix(i, M), bag.age)));
    for (const who of DESKS) {
      piles[who].forEach((bag, i) => drawBag(bag.look, settle(pileMatrix(who, i, M), bag.age)));
    }
    for (const hop of hops) {
      const f = clamp01(hop.f);
      hop.from.decompose(F, Q, SC);
      if (hop.who) {
        slotMatrix(hop.slot, N).decompose(G, Q2, K);
        P.lerpVectors(F, G, smooth(f));
        P.y = F.y + (G.y - F.y) * ease(f) + Math.sin(Math.PI * f) * 0.45;
        SC.lerp(K, f);
      } else {
        // Down a slide in the air: slow at first, then quick into the opening.
        const k = f * f * (1.6 - 0.6 * f);
        P.lerpVectors(F, hatch, k);
        P.y = F.y + (hatch.y - F.y) * k ** 1.5 + Math.sin(Math.PI * k) * 0.22;
        P.z -= 0.5 * smooth((f - 0.7) / 0.3);
        SC.multiplyScalar(1 - 0.75 * smooth((f - 0.8) / 0.2));
        Q2.setFromAxisAngle(K.set(0, 0, 1), 0.5);
      }
      Q.slerp(Q2, f);
      Q2.setFromAxisAngle(K.set(1, 0, 0), hop.who ? smooth(f) * Math.PI * 2 : 0);
      Q.multiply(Q2);
      drawBag(hop.look, M.compose(P, Q, SC));
    }
    bags.forEach((mesh, kind) => {
      mesh.count = counts[kind] ?? 0;
      mesh.visible = mesh.count > 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
    const n = onHump();
    tags.hump.show(n > SLOTS.length ? n : 0);
    if (n > SLOTS.length) {
      slotMatrix(SLOTS.length - 1, M);
      tags.hump.mesh.position.setFromMatrixPosition(M);
      tags.hump.mesh.position.y += 0.32;
    }
    for (const who of DESKS) {
      const m = onFloor(who);
      tags[who].show(m > PILE.length ? m : 0);
    }
  }

  function walkOn(): void {
    job = 'walk';
    stopS = null;
    lookS = s + 5 + 3 * Math.abs(Math.sin(s * 1.7));
  }

  /** Chooses the next stop while he walks. */
  function plan(): void {
    if (stopS !== null) return;
    walk.at(s + 0.2, a2);
    for (const who of DESKS) {
      const [u, v] = layout.bags[who];
      if (waiting[who] < 1 || Math.hypot((a2[0] ?? 0) - u, (a2[1] ?? 0) - v) > NEAR) continue;
      desk = who;
      job = 'pick';
      stopS = standAfter(s + 0.12);
      return;
    }
    if (leaving > 0) {
      const ahead = (((hatchS - s) % walk.length) + walk.length) % walk.length;
      if (ahead > 0.9) return;
      job = 'unload';
      stopS = standAfter(s + ahead - stride / 4);
      return;
    }
    if (s > lookS && Math.cos(rig.rotation.y) > -0.2) {
      job = 'look';
      stopS = standAfter(s + 0.1);
    }
  }

  /** What he does when he stands at a stop. */
  function work(dt: number): void {
    jobTime += dt;
    if (job === 'look') {
      if (jobTime > 2.6 || leaving > 0) walkOn();
      return;
    }
    if (jobTime < next) return;
    if (job === 'pick') {
      const left = onFloor(desk);
      if (left > 0) {
        const bag = piles[desk].pop() ?? { look: looks++, age: 1 };
        const from = pileMatrix(desk, piles[desk].length, new Matrix4());
        const slot = Math.min(SLOTS.length - 1, onHump() + inFlight());
        hops.push({ look: bag.look, f: 0, time: 0.75, from, who: desk, slot });
        moved++;
        next = jobTime + Math.min(0.36, 4 / left);
        return;
      }
      if (hops.length) return;
      const n = moved;
      load += n;
      waiting[desk] -= n;
      moved = 0;
      walkOn();
      if (n > 0) camel.onPickup?.(desk, n);
      return;
    }
    if (leaving > 0) {
      const from = slotMatrix(Math.min(SLOTS.length, onHump()) - 1, new Matrix4());
      const look = onHump() > SLOTS.length ? looks++ : (hump.pop()?.look ?? looks++);
      leaving--;
      unloaded++;
      hops.push({ look, f: 0, time: 0.95, from, who: null, slot: 0 });
      next = jobTime + Math.min(0.42, 6 / (leaving + 1));
      return;
    }
    if (hops.length) return;
    const n = unloaded;
    unloaded = 0;
    walkOn();
    camel.onUnloaded?.(n);
  }

  /** The body, the neck, the legs, and the bags at the present place. `k` is the smoothing. */
  function draw(dt: number, still = false): void {
    const k = (rate: number): number => (still ? 1 : 1 - Math.exp(-dt * rate));
    const { x, z, yaw } = poseAt(s);
    rig.position.set(x, 0, z);
    rig.rotation.y = yaw;
    rig.updateMatrix();
    const standing = stopS !== null && s >= stopS;
    moveK += (clamp01(speed / PACE) - moveK) * k(6);
    dip += ((standing && job === 'pick' ? 1 : 0) - dip) * k(3.5);
    toViewer += ((job === 'look' ? 1 : 0) - toViewer) * k(3);
    leanK += ((standing && job === 'unload' ? 1 : 0) - leanK) * k(3);

    // Both legs of a side move together, so the body rolls from side to side.
    const turn = (s / stride) * 2 * Math.PI;
    const roll = 0.055 * Math.sin(turn + 0.6) * moveK;
    // At the hatch he leans to the plane. The plane is on the side of -v.
    const side = Math.sin(yaw) * 0.2 * leanK;
    torso.position.y =
      moveK * 0.018 * Math.cos(turn * 2 + 0.5) + 0.006 * Math.sin(clock * 1.7) - 0.035 * dip;
    torso.position.x = -roll * 0.35;
    torso.rotation.set(0.018 * Math.sin(turn * 2) * moveK + 0.05 * dip, 0, roll + side * -1);
    torso.updateMatrix();

    // The head likes to show its face. In a pause it turns to the viewer all the way.
    const off = Math.atan2(Math.sin(-yaw), Math.cos(-yaw));
    let want = 1.25 * Math.sin(off) * (1 - toViewer) + clamp(off, -1.55, 1.55) * toViewer;
    const [bu, bv] = layout.bags[desk];
    const pile = Math.atan2(bu - x, bv - z) - yaw;
    want = lerpAngle(want, clamp(Math.atan2(Math.sin(pile), Math.cos(pile)), -1.2, 1.2), dip);
    headYaw += (want - headYaw) * k(2.6);
    const face = 1 - Math.abs(off) / Math.PI;
    neck.rotation.set(
      0.1 * Math.sin(turn * 2 + 2.2) * moveK + 0.03 * Math.sin(clock * 0.9) + 0.75 * dip,
      headYaw * 0.4,
      -roll * 1.2,
      'YXZ',
    );
    head.rotation.set(
      -0.09 * Math.sin(turn * 2 + 1.7) * moveK - 0.26 * face * (1 - dip) - 0.3 * dip,
      headYaw * 0.6,
      0.07 * Math.sin(clock * 0.53) + 0.22 * toViewer * Math.sin(clock * 1.1),
      'YXZ',
    );
    tail.rotation.set(-0.12, 0, 0.3 * Math.sin(clock * 1.9) * (0.5 + 0.5 * Math.sin(clock * 0.37)));

    if (still) Object.assign(sway, { x: 0, z: 0, vx: 0, vz: 0 });
    else {
      const steps = Math.max(1, Math.ceil(dt * 120));
      const h = dt / steps;
      for (let i = 0; i < steps; i++) {
        sway.vx += ((-(roll + side * -1) * 1.6 - sway.x) * 55 - sway.vx * 4) * h;
        sway.vz += ((0.05 * Math.sin(turn * 2) * moveK - sway.z) * 55 - sway.vz * 4) * h;
        sway.x += sway.vx * h;
        sway.z += sway.vz * h;
      }
    }
    setLegs();
    setBags();
  }

  const camel: Camel = {
    root,
    height: 1.55,
    anchor: rig,
    onPickup: null,
    onUnloaded: null,
    setLoad(n) {
      load = whole(n);
    },
    setWaiting(told) {
      for (const who of DESKS) waiting[who] = whole(told[who]);
      if (job === 'pick') moved = Math.min(moved, waiting[desk]);
    },
    unload(n) {
      const count = Math.min(whole(n), load);
      load -= count;
      leaving += count;
    },
    still(state) {
      load = whole(state.load);
      for (const who of DESKS) waiting[who] = whole(state.waiting[who]);
      moved = leaving = unloaded = 0;
      hops = [];
      if (state.t !== undefined) s = (state.t * PACE) % walk.length;
      speed = PACE;
      walkOn();
      fitAll(9);
      for (const bag of [...hump, ...piles.michael, ...piles.freddy]) bag.age = 9;
      draw(0, true);
    },
    update(dt) {
      clock += dt;
      if (job === 'walk') plan();
      if (stopS !== null && s >= stopS) {
        speed = 0;
        work(dt);
      } else {
        const cruise = leaving > 0 ? HURRY : PACE;
        // Before a stop he slows down over the last part of the way.
        const want =
          stopS === null ? cruise : Math.min(cruise, Math.sqrt(0.9 * (stopS - s)) + 0.03);
        speed += clamp(want - speed, -1.6 * dt, 0.45 * dt);
        if (stopS !== null) speed = Math.min(speed, want);
        s += speed * dt;
        if (stopS !== null && s >= stopS) {
          s = stopS;
          jobTime = 0;
          next = 0.45;
        }
      }
      for (const hop of hops) hop.f += dt / hop.time;
      const landed = hops.filter((hop) => hop.f >= 1 && hop.who);
      if (hops.some((hop) => hop.f >= 1)) hops = hops.filter((hop) => hop.f < 1);
      for (const hop of landed) {
        if (hump.length < SLOTS.length) hump.push({ look: hop.look, age: 0.3 });
        sway.vz += 0.25;
        sway.vx += 0.3 * (hop.look % 2 ? 1 : -1);
      }
      for (const list of [hump, piles.michael, piles.freddy]) for (const bag of list) bag.age += dt;
      fitAll(0);
      draw(dt);
    },
  };
  camel.still({ load: 0, waiting: { michael: 0, freddy: 0 }, t: 0 });
  return camel;
}
