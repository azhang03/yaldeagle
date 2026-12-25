// The body and the motion that Michael and Freddy share. A lead is one mesh on a skeleton: each
// box belongs to one bone, so a figure with many joints still costs one draw call. A pose sets
// where the hips, the head, the hands, and the feet are. The arms and legs find their own bend.
import {
  AdditiveBlending,
  BufferAttribute,
  Bone,
  BoxGeometry,
  CanvasTexture,
  Color,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Sphere,
  Vector3,
} from 'three';
import { type Vec3, clamp, clamp01, rand, smooth, unitBox, unitCyl } from '../../lib/box-kit';
import { type Part, mergeParts } from '../../lib/fuse';
import type { PcState } from '../data/contract';
import type { Lead, LeadAct } from '../scene/types';

/** A lead, and the point that it looks at when it sits and waits for the limit to end. */
export interface LeadModel extends Lead {
  readonly root: Group;
  /** A floor point in room coordinates. The root of the lead must lie directly in the scene root. */
  lookAt(u: number, v: number): void;
}

/** The length of each act, and the moment (in seconds) when the bag pops out or the hit lands. */
export const ACT_TIMES: Record<LeadAct, { length: number; hit: number }> = {
  step: { length: 1, hit: 0.42 },
  task: { length: 1.6, hit: 0.78 },
  batch: { length: 2.6, hit: 2.05 },
  restart: { length: 3.2, hit: 1.9 },
};

// ---------------------------------------------------------------------------------------------
// The build.

/** What a part does with light: it takes light, or it shines by itself. */
export const LIT = 0;
export const EYES = 1;
export const SCREEN = 2;
export const LAMP = 3;
export type Shine = 0 | 1 | 2 | 3;

/** An area of the picture sheet: left, top, width, height in px. */
export type Area = readonly [number, number, number, number];
/** The width and height of the picture sheet. Its first 8 px are white, for the plain boxes. */
export const SHEET = 1024;

interface Piece extends Part {
  bone: Object3D;
  shine: Shine;
  area: Area | null;
}

export interface Shop {
  readonly root: Group;
  joint(p: Vec3, parent?: Object3D): Bone;
  /** Size s, center p, color c, turn r. It throws a shadow. */
  box(on: Object3D, s: Vec3, p: Vec3, c: string, r?: Vec3 | null): void;
  /** Radius r, length h along y. It throws a shadow. */
  cyl(on: Object3D, r: number, h: number, p: Vec3, c: string, turn?: Vec3 | null): void;
  /** A small box with no shadow, such as an eye or a tooth. */
  chip(on: Object3D, s: Vec3, p: Vec3, c: string, r?: Vec3 | null, shine?: Shine): void;
  /** The same as `cyl`, with no shadow. */
  disc(on: Object3D, r: number, h: number, p: Vec3, c: string, turn?: Vec3 | null): void;
  /** A flat picture from an area of the sheet. It faces +z. */
  decal(
    on: Object3D,
    w: number,
    h: number,
    p: Vec3,
    area: Area,
    r?: Vec3 | null,
    shine?: Shine,
  ): void;
  /** Makes the meshes. Call it once, after the last part. */
  /** `draw` paints the picture sheet. A model with no pictures leaves it out. */
  finish(draw?: (x: CanvasRenderingContext2D) => void): Skin;
}

/** The parts of the look that change while it runs. */
export interface Skin {
  /** 0 color, 1 grey. */
  grey(k: number): void;
  /** The light of the eyes, the screen, and the lamp: 0 to 1. */
  shine(eyes: number, screen: number, lamp: number): void;
  /** The place and the color of the light that the screen throws on the figure. */
  glow(p: Vec3, color: string, power: number): void;
}

const plane = new PlaneGeometry(1, 1);

function leadMaterial(map: CanvasTexture): {
  material: MeshLambertMaterial;
  uniforms: {
    uGrey: { value: number };
    uShine: { value: Vector3 };
    uGlowAt: { value: Vector3 };
    uGlow: { value: Color };
  };
} {
  const uniforms = {
    uGrey: { value: 0 },
    uShine: { value: new Vector3(1, 1, 0) },
    uGlowAt: { value: new Vector3() },
    uGlow: { value: new Color(0, 0, 0) },
  };
  const material = new MeshLambertMaterial({ vertexColors: true, map });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float shine;
        uniform vec3 uShine;
        varying float vShine;
        varying vec3 vSpot;
        varying vec3 vFace;`,
      )
      .replace(
        '#include <skinning_vertex>',
        `#include <skinning_vertex>
        vShine = shine < 0.5 ? -1.0 : shine < 1.5 ? uShine.x : shine < 2.5 ? uShine.y : uShine.z;
        vSpot = transformed;
        vFace = objectNormal;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGrey;
        uniform vec3 uGlowAt;
        uniform vec3 uGlow;
        varying float vShine;
        varying vec3 vSpot;
        varying vec3 vFace;`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (vShine >= 0.0) {
          outgoingLight = mix(outgoingLight * 0.3, diffuseColor.rgb, vShine);
        } else {
          vec3 way = uGlowAt - vSpot;
          float near = 1.0 / (1.0 + 7.0 * dot(way, way));
          outgoingLight += diffuseColor.rgb * uGlow * near * max(dot(normalize(vFace), normalize(way)), 0.0);
        }
        outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight, vec3(0.3, 0.59, 0.11)) * 0.72), uGrey);
        #include <opaque_fragment>`,
      );
  };
  return { material, uniforms };
}

export function shop(): Shop {
  const root = new Group();
  const bones: Bone[] = [];
  const solid: Piece[] = [];
  const small: Piece[] = [];
  const dummy = new Object3D();
  const add = (
    list: Piece[],
    geometry: Part['geometry'],
    bone: Object3D,
    s: Vec3,
    p: Vec3,
    c: string,
    r: Vec3 | null | undefined,
    shine: Shine = LIT,
    area: Area | null = null,
  ): void => {
    dummy.position.set(...p);
    dummy.rotation.set(...(r ?? [0, 0, 0]));
    dummy.scale.set(...s);
    dummy.updateMatrix();
    list.push({
      geometry,
      bone,
      matrix: dummy.matrix.clone(),
      color: new Color(c),
      shine,
      area,
    });
  };
  function joint(p: Vec3, parent: Object3D = root): Bone {
    const b = new Bone();
    b.position.set(...p);
    b.rotation.order = 'YXZ';
    parent.add(b);
    bones.push(b);
    return b;
  }
  return {
    root,
    joint,
    box: (on, s, p, c, r) => add(solid, unitBox, on, s, p, c, r),
    cyl: (on, r, h, p, c, turn) => add(solid, unitCyl, on, [r, h, r], p, c, turn),
    chip: (on, s, p, c, r, shine) => add(small, unitBox, on, s, p, c, r, shine),
    disc: (on, r, h, p, c, turn) => add(small, unitCyl, on, [r, h, r], p, c, turn),
    decal: (on, w, h, p, area, r, shine) =>
      add(small, plane, on, [w, h, 1], p, '#ffffff', r, shine, area),
    finish(draw) {
      const canvas = document.createElement('canvas');
      const side = draw ? SHEET : 8;
      canvas.width = canvas.height = side;
      const x = canvas.getContext('2d');
      if (x) {
        x.fillStyle = '#ffffff';
        x.fillRect(0, 0, side, side);
        draw?.(x);
        x.fillStyle = '#ffffff';
        x.fillRect(0, 0, 8, 8);
      }
      const map = new CanvasTexture(canvas);
      map.colorSpace = 'srgb';
      map.anisotropy = 4;
      const { material, uniforms } = leadMaterial(map);
      root.updateMatrixWorld(true);
      const skeleton = new Skeleton(bones);
      for (const list of [solid, small]) {
        const parts = list.map((q) => ({
          geometry: q.geometry,
          matrix: new Matrix4().multiplyMatrices(q.bone.matrixWorld, q.matrix),
          color: q.color,
        }));
        const geo = mergeParts(parts, true);
        const n = geo.getAttribute('position').count;
        const index = new Uint16Array(n * 4);
        const weight = new Float32Array(n * 4);
        const shine = new Float32Array(n);
        const uv = new Float32Array(n * 2);
        let o = 0;
        for (const q of list) {
          const bone = bones.findIndex((b) => b === q.bone);
          const U = q.geometry.getAttribute('uv');
          const count = q.geometry.getAttribute('position').count;
          for (let i = 0; i < count; i++, o++) {
            index[o * 4] = bone;
            weight[o * 4] = 1;
            shine[o] = q.shine;
            const [ax, ay, aw, ah] = q.area ?? [4, 4, 0, 0];
            uv[o * 2] = (ax + U.getX(i) * aw) / SHEET;
            uv[o * 2 + 1] = 1 - (ay + (1 - U.getY(i)) * ah) / SHEET;
          }
        }
        geo.setAttribute('skinIndex', new BufferAttribute(index, 4));
        geo.setAttribute('skinWeight', new BufferAttribute(weight, 4));
        geo.setAttribute('shine', new BufferAttribute(shine, 1));
        geo.setAttribute('uv', new BufferAttribute(uv, 2));
        const mesh = new SkinnedMesh(geo, material);
        mesh.bind(skeleton, new Matrix4());
        mesh.castShadow = list === solid;
        mesh.receiveShadow = true;
        // The bones move the boxes out of the box that Three.js would test.
        mesh.frustumCulled = false;
        mesh.boundingSphere = new Sphere(new Vector3(0, 0.9, 0), 2);
        mesh.raycast = () => undefined;
        root.add(mesh);
      }
      const glowColor = new Color();
      let power = 0;
      return {
        grey(k) {
          uniforms.uGrey.value = k;
        },
        shine(eyes, screen, lamp) {
          uniforms.uShine.value.set(eyes, screen, lamp);
          uniforms.uGlow.value.copy(glowColor).multiplyScalar(screen * power);
        },
        glow(p, color, k) {
          uniforms.uGlowAt.value.set(...p);
          glowColor.set(color);
          power = k;
        },
      };
    },
  };
}

/** A soft round light on the floor. It adds to the color under it. */
export function floorGlow(w: number, d: number, p: Vec3, color: string): Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.45, '#6b6b6b');
    g.addColorStop(1, '#000000');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
  }
  const m = new Mesh(
    plane,
    new MeshBasicMaterial({
      map: new CanvasTexture(c),
      color,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.scale.set(w, d, 1);
  m.position.set(...p);
  m.raycast = () => undefined;
  return m;
}

// ---------------------------------------------------------------------------------------------
// The skeleton.

/** The sizes of a figure. The arms hang down and the legs are straight in the rest pose. */
export interface Frame {
  /** The x of a hip joint, and the height of both. */
  hip: readonly [number, number];
  thigh: number;
  shin: number;
  /** The height of the joint between the hips and the chest, and of the joint under the head. */
  waist: number;
  neck: number;
  shoulder: Vec3;
  upper: number;
  fore: number;
}

/** The screen left (-x) and the screen right (+x) of a figure that faces the viewer. */
export const LEFT = 0;
export const RIGHT = 1;
export type Side = 0 | 1;
export const SIDES: readonly Side[] = [LEFT, RIGHT];
export const signOf = (s: Side): number => (s === LEFT ? -1 : 1);

export interface Limb {
  /** The upper bone, the lower bone, and the hand or foot. */
  a: Bone;
  b: Bone;
  end: Bone;
}
export interface Rig {
  body: Bone;
  hips: Bone;
  chest: Bone;
  /** The parts of the trunk that swell with each breath. */
  breath: Bone;
  head: Bone;
  arms: readonly [Limb, Limb];
  legs: readonly [Limb, Limb];
}

export function buildRig(S: Shop, f: Frame): Rig {
  const body = S.joint([0, 0, 0]);
  const hips = S.joint([0, f.hip[1], 0], body);
  const chest = S.joint([0, f.waist - f.hip[1], 0], hips);
  const breath = S.joint([0, (f.neck - f.waist) / 2, 0], chest);
  const head = S.joint([0, f.neck - f.waist, 0], chest);
  const arm = (s: Side): Limb => {
    const a = S.joint([signOf(s) * f.shoulder[0], f.shoulder[1] - f.waist, f.shoulder[2]], chest);
    const b = S.joint([0, -f.upper, 0], a);
    return { a, b, end: S.joint([0, -f.fore, 0], b) };
  };
  const leg = (s: Side): Limb => {
    const a = S.joint([signOf(s) * f.hip[0], 0, 0], hips);
    const b = S.joint([0, -f.thigh, 0], a);
    return { a, b, end: S.joint([0, -f.shin, 0], b) };
  };
  return {
    body,
    hips,
    chest,
    breath,
    head,
    arms: [arm(LEFT), arm(RIGHT)],
    legs: [leg(LEFT), leg(RIGHT)],
  };
}

// ---------------------------------------------------------------------------------------------
// The pose: a flat list of numbers, so a blend of two poses is one loop.

const HIPS = 0;
const CHEST = 6;
const HEAD = 9;
const FACE = 12;
const ARM = 17;
const ARM_N = 10;
const LEG = ARM + 2 * ARM_N;
const LEG_N = 6;
const SET = LEG + 2 * LEG_N;
/** The free numbers of a model: its tools and boxes. */
export const EXTRAS = 16;
const SIZE = SET + EXTRAS;

export class Pose {
  readonly n = new Float32Array(SIZE);
  /** The place of the hips and their turn. */
  hips(x: number, y: number, z: number, rx = 0, ry = 0, rz = 0): this {
    return this.put(HIPS, x, y, z, rx, ry, rz);
  }
  chest(rx: number, ry: number, rz: number): this {
    return this.put(CHEST, rx, ry, rz);
  }
  head(rx: number, ry: number, rz: number): this {
    return this.put(HEAD, rx, ry, rz);
  }
  /** jaw 0 to 1, lid 0 (open) to 1 (shut), brow -1 to 1, and where the eyes look, -1 to 1. */
  face(jaw: number, lid: number, brow: number, gx = 0, gy = 0): this {
    return this.put(FACE, jaw, lid, brow, gx, gy);
  }
  /**
   * The wrist is at x, y, z. The elbow points to px, py, pz. The hand turns by wx, wy, wz.
   * `floor` 0: the place moves with the chest, as if the figure stands straight. 1: it is a
   * place in the room, seen from the figure.
   */
  arm(
    s: Side,
    x: number,
    y: number,
    z: number,
    px: number,
    py: number,
    pz: number,
    wx = 0,
    wy = 0,
    wz = 0,
    floor = 0,
  ): this {
    return this.put(ARM + s * ARM_N, x, y, z, px, py, pz, wx, wy, wz, floor);
  }
  /** The ankle is at x, y, z. The knee and the toes turn out by `out`. The toes go up with a negative pitch. */
  leg(s: Side, x: number, y: number, z: number, out = 0, pitch = 0, yaw = out): this {
    return this.put(LEG + s * LEG_N, x, y, z, out, pitch, yaw);
  }
  extra(i: number, v: number): this {
    this.n[SET + i] = v;
    return this;
  }
  /** Moves the pose toward another one by k. */
  toward(b: Pose, k: number): this {
    for (let i = 0; i < SIZE; i++) {
      const a = this.n[i] ?? 0;
      this.n[i] = a + ((b.n[i] ?? 0) - a) * k;
    }
    return this;
  }
  copy(b: Pose): this {
    this.n.set(b.n);
    return this;
  }
  /** Up to 10 numbers from `at` on. It makes no array: each lead calls it many times a frame. */
  private put(
    at: number,
    a: number,
    b: number,
    c: number,
    d?: number,
    e?: number,
    f?: number,
    g?: number,
    h?: number,
    i?: number,
    j?: number,
  ): this {
    const { n } = this;
    n[at] = a;
    n[at + 1] = b;
    n[at + 2] = c;
    if (d !== undefined) n[at + 3] = d;
    if (e !== undefined) n[at + 4] = e;
    if (f !== undefined) n[at + 5] = f;
    if (g !== undefined) n[at + 6] = g;
    if (h !== undefined) n[at + 7] = h;
    if (i !== undefined) n[at + 8] = i;
    if (j !== undefined) n[at + 9] = j;
    return this;
  }
}

/** What a pose can read. */
export interface Moment {
  /** Seconds in the state or in the act. */
  s: number;
  /** Seconds in the act that runs, in `after`. */
  act: number;
  /** The running time. */
  t: number;
  /** 0 to 1. `beat` counts the strokes of the keys, so a change of pace makes no jump. */
  pace: number;
  beat: number;
  /** The way to the point of `lookAt`, as a turn of the head. */
  yaw: number;
  pitch: number;
}
export type PoseFn = (p: Pose, m: Moment) => void;

/** 0 to 1 and back in a loop: it rises at `a`, falls at `b` (shares of the period), with soft edges. */
export function pulse(x: number, a: number, b: number, edge: number): number {
  const u = x - Math.floor(x);
  return smooth((u - a) / edge) * (1 - smooth((u - b) / edge));
}
/** The way from a to b when x goes from x0 to x1, with a soft start and end. */
export const ramp = (x: number, x0: number, x1: number, a = 0, b = 1): number =>
  a + (b - a) * smooth((x - x0) / (x1 - x0));
/** A hit at 0 that shakes and dies out. */
export const ring = (x: number, rate: number, fade: number): number =>
  x < 0 ? 0 : Math.exp(-x * fade) * Math.cos(x * rate);
/** A small walk that does not repeat soon, -1 to 1. */
export const drift = (t: number, a: number): number =>
  Math.sin(t * a) * 0.6 + Math.sin(t * a * 0.618 + 1.7) * 0.4;

// Bends a limb of two bones, so its end is at `goal`. All points are in the space of the parent.
const u1 = new Vector3();
const p1 = new Vector3();
const x1 = new Vector3();
const y1 = new Vector3();
const z1 = new Vector3();
const m1 = new Matrix4();
function bend(limb: Limb, a: number, b: number, goal: Vector3, pole: Vector3, arm: boolean): void {
  u1.copy(goal).sub(limb.a.position);
  const d = clamp(u1.length(), Math.abs(a - b) + 0.01, (a + b) * 0.9995);
  u1.normalize();
  p1.copy(pole).addScaledVector(u1, -pole.dot(u1));
  if (p1.lengthSq() < 1e-6) p1.set(0, 0, arm ? -1 : 1).addScaledVector(u1, -u1.z);
  p1.normalize();
  const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  // y goes up the bone. z is the way that the knee points, and the way that the elbow does not.
  y1.copy(u1).multiplyScalar(-cosA).addScaledVector(p1, -sinA);
  x1.crossVectors(p1, u1);
  if (arm) x1.negate();
  z1.crossVectors(x1, y1);
  limb.a.quaternion.setFromRotationMatrix(m1.makeBasis(x1, y1, z1));
  const cosE = clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1);
  limb.b.rotation.set((arm ? -1 : 1) * (Math.PI - Math.acos(cosE)), 0, 0);
}

const goal = new Vector3();
const goal2 = new Vector3();
const pole = new Vector3();
const toChest = new Matrix4();
const hipsUp = new Matrix4();
const q1 = new Quaternion();
const q2 = new Quaternion();
const e1 = new Euler(0, 0, 0, 'YXZ');

function applyPose(rig: Rig, f: Frame, p: Pose, breath: number): void {
  const n = p.n;
  const at = (i: number): number => n[i] ?? 0;
  rig.hips.position.set(at(0), at(1), at(2));
  rig.hips.rotation.set(at(3), at(4), at(5));
  rig.chest.rotation.set(at(CHEST), at(CHEST + 1), at(CHEST + 2));
  rig.breath.scale.set(1 + breath * 0.014, 1 + breath * 0.012, 1 + breath * 0.035);
  rig.head.rotation.set(at(HEAD), at(HEAD + 1), at(HEAD + 2));
  rig.head.position.y = f.neck - f.waist + breath * 0.006;
  rig.hips.updateMatrix();
  rig.chest.updateMatrix();
  hipsUp.copy(rig.hips.matrix).invert();
  toChest.multiplyMatrices(rig.hips.matrix, rig.chest.matrix).invert();
  for (const s of SIDES) {
    const limb = rig.arms[s];
    const i = ARM + s * ARM_N;
    limb.a.position.y = f.shoulder[1] - f.waist + breath * 0.006;
    goal.set(at(i), at(i + 1) - f.waist, at(i + 2));
    goal2.set(at(i), at(i + 1), at(i + 2)).applyMatrix4(toChest);
    goal.lerp(goal2, clamp01(at(i + 9)));
    pole.set(at(i + 3), at(i + 4), at(i + 5));
    bend(limb, f.upper, f.fore, goal, pole, true);
    limb.end.rotation.set(at(i + 6), at(i + 7), at(i + 8));
  }
  for (const s of SIDES) {
    const limb = rig.legs[s];
    const i = LEG + s * LEG_N;
    const out = at(i + 3);
    goal.set(at(i), at(i + 1), at(i + 2)).applyMatrix4(hipsUp);
    pole.set(Math.sin(out), 0.15, Math.cos(out)).transformDirection(hipsUp);
    bend(limb, f.thigh, f.shin, goal, pole, false);
    // The foot keeps its own turn in the room, so a flat foot stays flat.
    q1.copy(rig.hips.quaternion).multiply(limb.a.quaternion).multiply(limb.b.quaternion).invert();
    q2.setFromEuler(e1.set(at(i + 4), at(i + 5), 0, 'YXZ'));
    limb.end.quaternion.multiplyQuaternions(q1, q2);
  }
}

// ---------------------------------------------------------------------------------------------
// The motion.

/** A spring: how fast it goes to its goal, and how much it swings past it (1: not at all). */
export type Spring = readonly [rate: number, damp: number];

export interface LeadParts {
  shop: Shop;
  rig: Rig;
  frame: Frame;
  skin: Skin;
  height: number;
  states: Record<Exclude<PcState, 'silent'>, PoseFn>;
  acts: Record<LeadAct, PoseFn>;
  springs: { body: Spring; head: Spring; hands: Spring; extras: Spring };
  /** Seconds between two blinks: the least and the most. */
  blinks: readonly [number, number];
  /** Seconds for one breath. */
  breath: number;
  /** The invisible box that a tap hits. */
  hit: { size: Vec3; at: Vec3 };
  /** Runs after the bones have their places. `extra` reads the free numbers of the model. */
  after(
    face: { jaw: number; lid: number; brow: number; gx: number; gy: number },
    extra: (i: number) => number,
    m: Moment,
    state: PcState,
    act: LeadAct | null,
  ): void;
  /** How bright the screen is in a state or an act. */
  light(state: PcState, act: LeadAct | null, s: number): { screen: number; eyes: number };
  glows: readonly Mesh[];
  /** The part of a full turn of the figure at this moment of an act: 0 to 1. */
  spin?(act: LeadAct, s: number): number;
}

const FADE = 0.7;

export function createLead(L: LeadParts): LeadModel {
  const { rig, frame, skin } = L;
  const root = L.shop.root;
  let state: PcState = 'waiting';
  let inState = 0;
  let fade = 1;
  let fadeTime = FADE;
  let act: LeadAct | null = null;
  let grey = 0;
  let pace = 0.5;
  let aim: { u: number; v: number } | null = null;
  let blinkIn = 1.5;
  let blinkAt = -1;
  let screen = 1;
  let eyes = 1;
  const from = new Pose();
  const goalPose = new Pose();
  const actPose = new Pose();
  const now = new Pose();
  const speed = new Float32Array(SIZE);
  const m: Moment = { s: 0, act: 0, t: rand(0, 20), pace, beat: 0, yaw: 0, pitch: 0 };
  let actTime = 0;
  let actGain = 0;

  const hit = new Mesh(new BoxGeometry(...L.hit.size), new MeshBasicMaterial());
  hit.position.set(...L.hit.at);
  hit.visible = false;
  root.add(hit);

  const springOf = (i: number): Spring =>
    i < HEAD
      ? L.springs.body
      : i < ARM
        ? L.springs.head
        : i < LEG
          ? L.springs.hands
          : i < SET
            ? L.springs.body
            : L.springs.extras;

  // The exact path of a damped spring over dt, so the frame rate does not change the motion.
  function follow(dt: number): void {
    for (let i = 0; i < SIZE;) {
      const [w, z] = springOf(i);
      const end = i < HEAD ? HEAD : i < ARM ? ARM : i < LEG ? LEG : i < SET ? SET : SIZE;
      const wd = w * Math.sqrt(1 - z * z);
      const e = Math.exp(-z * w * dt);
      const cos = Math.cos(wd * dt) * e;
      const sin = Math.sin(wd * dt) * e;
      const k = (z * w) / wd;
      for (; i < end; i++) {
        const g = goalPose.n[i] ?? 0;
        const x0 = (now.n[i] ?? 0) - g;
        const v0 = speed[i] ?? 0;
        now.n[i] = g + x0 * (cos + k * sin) + (v0 / wd) * sin;
        speed[i] = v0 * (cos - k * sin) - x0 * ((w * w) / wd) * sin;
      }
    }
  }

  function aimHead(): void {
    if (!aim) {
      m.yaw = 0;
      m.pitch = 0.1;
      return;
    }
    const du = aim.u - root.position.x;
    const dv = aim.v - root.position.z;
    const turn = Math.atan2(du, dv) - root.rotation.y;
    m.yaw = clamp(Math.atan2(Math.sin(turn), Math.cos(turn)), -1.9, 1.9);
    m.pitch = clamp(0.5 - 0.1 * Math.hypot(du, dv), -0.1, 0.4);
  }

  function think(): void {
    if (state === 'silent') return;
    aimHead();
    m.s = inState;
    L.states[state](goalPose, m);
    if (fade < 1) {
      const k = smooth(fade);
      // A foot that moves to a new place goes there in the air, so it does not slide.
      for (const s of SIDES) {
        const i = LEG + s * LEG_N;
        const dx = (goalPose.n[i] ?? 0) - (from.n[i] ?? 0);
        const dz = (goalPose.n[i + 2] ?? 0) - (from.n[i + 2] ?? 0);
        const lift = Math.min(0.1, Math.hypot(dx, dz) * 0.4) * Math.sin(Math.PI * k);
        goalPose.n[i + 1] = (goalPose.n[i + 1] ?? 0) + lift;
        goalPose.n[1] = (goalPose.n[1] ?? 0) + lift * 0.45;
      }
      actPose.copy(from).toward(goalPose, k);
      goalPose.copy(actPose);
    }
    if (act) {
      actPose.copy(goalPose);
      m.s = actTime;
      L.acts[act](actPose, m);
      goalPose.toward(actPose, actGain);
      m.s = inState;
    }
  }

  function show(dt: number): void {
    const b = blinkAt < 0 ? 0 : Math.sin(Math.PI * clamp01(blinkAt / 0.17));
    const breath = state === 'silent' ? 0 : Math.sin((m.t * 2 * Math.PI) / L.breath);
    applyPose(rig, frame, now, breath);
    rig.body.rotation.y = act && L.spin ? L.spin(act, actTime) * 2 * Math.PI : 0;
    m.act = actTime;
    const at = (i: number): number => now.n[i] ?? 0;
    L.after(
      {
        jaw: at(FACE),
        lid: clamp01(Math.max(at(FACE + 1), b)),
        brow: at(FACE + 2),
        gx: at(FACE + 3),
        gy: at(FACE + 4),
      },
      (i) => at(SET + i),
      m,
      state,
      act,
    );
    const want = L.light(state, act, act ? actTime : inState);
    const k = dt > 0 ? 1 - Math.exp(-dt * 14) : 1;
    screen += (want.screen - screen) * k;
    eyes += (want.eyes - eyes) * k;
    // The lamp blinks once in a second while a person must come.
    const lamp = state === 'stopped' ? smooth(Math.sin(m.t * 2 * Math.PI) * 2 + 0.5) : 0;
    skin.shine(eyes, screen, lamp);
    skin.grey(smooth(grey));
    for (const g of L.glows) {
      const mat = g.material;
      if (mat instanceof MeshBasicMaterial) mat.opacity = screen * 0.34;
      g.visible = screen > 0.01;
    }
  }

  function setState(next: PcState, still = false): void {
    if (next === state && !still) return;
    from.copy(goalPose);
    if (still) {
      act = null;
      actGain = 0;
      fade = 1;
      inState = 3;
      // A lead that was silent from the start stands as if it waits, with no color.
      state = next === 'silent' ? 'waiting' : next;
      think();
      state = next;
      now.copy(goalPose);
      speed.fill(0);
      grey = next === 'silent' ? 1 : 0;
      blinkAt = -1;
      show(0);
      return;
    }
    state = next;
    fade = 0;
    fadeTime = FADE;
    inState = 0;
  }

  setState('waiting', true);

  return {
    root,
    height: L.height,
    update(dt) {
      grey = clamp01(grey + (state === 'silent' ? dt : -dt));
      if (state !== 'silent') {
        m.t += dt;
        m.pace += (pace - m.pace) * (1 - Math.exp(-dt * 2));
        m.beat += dt * (m.pace < 0.02 ? 0 : 1.6 + 4.4 * m.pace);
        inState += dt;
        fade = Math.min(1, fade + dt / fadeTime);
        if (act) {
          actTime += dt;
          const { length } = ACT_TIMES[act];
          actGain = Math.min(smooth(actTime / 0.14), 1 - smooth((actTime - length + 0.4) / 0.4));
          if (actTime >= length) {
            act = null;
            actGain = 0;
          }
        }
        if (blinkAt >= 0) {
          blinkAt += dt;
          if (blinkAt > 0.17) blinkAt = -1;
        } else {
          blinkIn -= dt;
          if (blinkIn <= 0) {
            blinkAt = 0;
            blinkIn = rand(...L.blinks);
          }
        }
        think();
        follow(dt);
      }
      show(dt);
    },
    setState,
    setPace(k) {
      pace = clamp01(k);
    },
    act(next) {
      // A silent lead does not move. For a restart, set the new state first.
      if (state === 'silent') return;
      if (act) {
        // The new act starts from the pose of the old one.
        from.copy(goalPose);
        fade = 0;
        fadeTime = 0.3;
      }
      act = next;
      actTime = 0;
      actGain = 0;
    },
    lookAt(u, v) {
      aim = { u, v };
    },
  };
}
