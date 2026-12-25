// Beast: a friendly caricature of MrBeast, the video maker who gives money away. He has a mountain
// of play money, and the mountain is the display: its height shows what is left of a weekly limit.
// He sits on a high pile, counts a middle one, hugs the last stacks, and keeps one note at the end.
import {
  BoxGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Sphere,
  Vector3,
} from 'three';
import { clamp01, smooth, texture } from '../../lib/box-kit';
import type { PcState } from '../data/contract';
import type { Model } from '../scene/types';
import {
  type Area,
  EYES,
  type Frame,
  LEFT,
  type LeadModel,
  type Moment,
  type Pose,
  RIGHT,
  SIDES,
  buildRig,
  createLead,
  drift,
  pulse,
  shop,
  signOf,
} from './lead-kit';

export interface Beast extends Model {
  readonly update: (dt: number, t: number) => void;
  /** What is left, 0 to 1. Null is no value: the cash turns grey at its last level. */
  setLevel(k: number | null): void;
  /** Nothing is left: the floor is bare and he has one last note. `still`: with no motion. */
  setEmpty(on: boolean, still?: boolean): void;
}

const SKIN = '#fdd0ac';
const SHADE = '#e3a981';
const HAIR = '#5a3820';
const HAIR_TOP = '#714a2b';
const BEARD = '#9c6a42';
const SKY = '#3fb8f5';
const SKY_DARK = '#2796d6';
const PINK = '#ff5fa8';
const JEANS = '#38588f';
const JEANS_LOW = '#4a6ca6';
const WHITE = '#f8f8f6';
const MOUTH = '#6b1720';

// ---------------------------------------------------------------------------------------------
// The cash.

/** The size of one bundle, and the space of one bundle in the pile. */
const BUNDLE = [0.36, 0.094, 0.2] as const;
const PITCH = [0.38, 0.1, 0.21] as const;
/** The middle of the first column of the pile: the back row, on the left. */
const CORNER = [-0.57, -0.5] as const;
/**
 * The bundles in each column of the pile at these levels. A column never has more at a lower
 * level. The two front columns in the middle are his seat, and later the last stacks.
 */
const LEVELS = [0, 0.05, 0.3, 0.7, 1] as const;
const PILE: readonly (readonly [x: number, z: number, ...bundles: number[]])[] = [
  [0, 0, 0, 0, 4, 10, 15],
  [1, 0, 0, 0, 5, 13, 21],
  [2, 0, 0, 0, 5, 12, 20],
  [3, 0, 0, 0, 4, 9, 14],
  [0, 1, 0, 0, 5, 11, 17],
  [1, 1, 0, 0, 0, 10, 17],
  [2, 1, 0, 0, 0, 10, 17],
  [3, 1, 0, 0, 4, 8, 13],
  [0, 2, 0, 1, 5, 9, 12],
  [1, 2, 0, 0, 0, 6, 9],
  [2, 2, 0, 0, 0, 6, 9],
  [3, 2, 0, 0, 3, 7, 10],
  [0, 3, 0, 0, 4, 7, 9],
  [1, 3, 0, 4, 5, 6, 9],
  [2, 3, 0, 4, 5, 6, 9],
  [3, 3, 0, 0, 1, 4, 7],
];
const SEAT = 13;
/** The least level that shows while something is left. */
const LEAST = 0.02;

/** The loose notes: some lie on the floor, some flutter, and the rest is the rain of a refill. */
const LYING: readonly (readonly [x: number, z: number, turn: number, from: number])[] = [
  [-0.62, 0.42, 0.4, 0.12],
  [0.7, 0.36, -0.5, 0.5],
  [-0.3, 0.56, 1.2, 0.35],
  [0.16, 0.6, -0.2, 0.75],
  [-0.82, 0.16, 1.4, 0.6],
];
const FLUTTER = 5;
const RAIN = 30;
const RAIN_TIME = 2;
const LOOSE = LYING.length + FLUTTER + RAIN;
/** The size of the note in his hand. A loose note is 1. */
const BIG = 1.75;

/** The sheet of the cash, 512 px square: a banded note, a plain note, a long side, a short side. */
const BANDED: Area = [0, 0, 512, 212];
const NOTE: Area = [0, 212, 512, 212];
const LONG: Area = [0, 424, 512, 44];
const SHORT: Area = [0, 468, 512, 44];

/** One note of play money: green, with the head of an eagle in the middle. */
function drawNote(x: CanvasRenderingContext2D, area: Area, band: boolean): void {
  const [ax, ay, aw, ah] = area;
  x.save();
  x.translate(ax, ay);
  x.scale(aw / 256, ah / 106);
  x.fillStyle = '#35a852';
  x.fillRect(0, 0, 256, 106);
  x.fillStyle = '#8af097';
  x.fillRect(9, 9, 238, 88);
  x.fillStyle = '#57d470';
  x.fillRect(18, 18, 220, 70);
  if (band) {
    x.fillStyle = '#fff1c4';
    x.fillRect(94, 0, 68, 106);
  }
  x.fillStyle = '#d9f7cf';
  x.beginPath();
  x.arc(128, 53, 42, 0, 7);
  x.fill();
  // The eagle looks to the right.
  x.fillStyle = '#6b4022';
  x.fillRect(100, 64, 48, 24);
  x.fillStyle = '#ffffff';
  x.fillRect(102, 24, 44, 42);
  x.fillStyle = '#ffb91f';
  x.fillRect(146, 42, 20, 13);
  x.fillRect(154, 55, 12, 8);
  x.fillStyle = '#20140e';
  x.fillRect(128, 36, 10, 11);
  x.restore();
}

function cashSheet(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d');
  if (!x) return c;
  drawNote(x, BANDED, true);
  drawNote(x, NOTE, false);
  for (const [ax, ay, aw, ah] of [LONG, SHORT]) {
    x.fillStyle = '#6be083';
    x.fillRect(ax, ay, aw, ah);
    x.fillStyle = '#35a852';
    x.fillRect(ax, ay + ah - 7, aw, 7);
    x.fillStyle = '#50c068';
    for (const y of [10, 23]) x.fillRect(ax, ay + y, aw, 4);
  }
  x.fillStyle = '#fff1c4';
  x.fillRect(LONG[0] + 188, LONG[1], 136, LONG[3] - 4);
  return c;
}

/** Puts four corners of a geometry, from corner `at` on, on an area of the cash sheet. */
function onSheet(geo: BoxGeometry | PlaneGeometry, at: number, [x, y, w, h]: Area): void {
  const uv = geo.getAttribute('uv');
  for (let i = at; i < at + 4; i++)
    uv.setXY(i, (x + uv.getX(i) * w) / 512, 1 - (y + (1 - uv.getY(i)) * h) / 512);
}

/** A fixed number from 0 to 1 for each i, so the pile is the same on each visit. */
const dice = (i: number): number => {
  const v = Math.sin(i * 127.1 + 3.7) * 43758.5453;
  return v - Math.floor(v);
};

/** The level at which a column gets its bundle number n (from 1). */
function levelOf(column: readonly number[], n: number): number {
  for (let i = 1; i < LEVELS.length; i++) {
    const low = column[i + 1] ?? 0;
    const high = column[i + 2] ?? 0;
    if (high >= n)
      return MathUtils.mapLinear(n, low, high, LEVELS[i - 1] ?? 0, LEVELS[i] ?? 1) - 1e-6;
  }
  return 2;
}

interface Cash {
  readonly root: Group;
  /** The height of the seat at a level. */
  seat(level: number): number;
  /** 1 green, 0 grey. */
  color(k: number): void;
  /** Shows a level. `rain` is the time since the refill. `still`: no bundle falls. */
  show(level: number, rain: number, dt: number, t: number, still: boolean): void;
  /** Puts the last note and the counted bundle in his hands. Call it after his bones moved. */
  hold(note: Object3D, bundle: Object3D): void;
}

function buildCash(): Cash {
  const root = new Group();
  const alive = { value: 1 };
  const material = new MeshLambertMaterial({ map: texture(cashSheet()), side: DoubleSide });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uAlive = alive;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uAlive;')
      .replace(
        '#include <opaque_fragment>',
        `outgoingLight = mix(vec3(dot(outgoingLight, vec3(0.3, 0.59, 0.11))), outgoingLight, uAlive);
        #include <opaque_fragment>`,
      );
  };

  const keys: number[] = [];
  const places: number[] = [];
  const seatKeys: number[] = [];
  PILE.forEach((column, c) => {
    const most = column[column.length - 1] ?? 0;
    for (let n = 1; n <= most; n++) {
      const key = levelOf(column, n);
      const i = keys.length;
      keys.push(key);
      if (c === SEAT) seatKeys.push(key);
      places.push(
        CORNER[0] + column[0] * PITCH[0] + (dice(i) - 0.5) * 0.035,
        (n - 0.5) * PITCH[1],
        CORNER[1] + column[1] * PITCH[2] + (dice(i + 500) - 0.5) * 0.025,
        (dice(i + 900) - 0.5) * 0.16,
      );
    }
  });

  const block = new BoxGeometry(...BUNDLE);
  onSheet(block, 0, SHORT);
  onSheet(block, 4, SHORT);
  onSheet(block, 8, BANDED);
  onSheet(block, 12, BANDED);
  onSheet(block, 16, LONG);
  onSheet(block, 20, LONG);
  const pile = new InstancedMesh(block, material, keys.length + 1);
  pile.castShadow = pile.receiveShadow = true;
  const tone = new Color();
  keys.forEach((_, i) => pile.setColorAt(i, tone.setScalar(0.86 + 0.14 * dice(i + 77))));
  pile.setColorAt(keys.length, tone.setScalar(1));

  const leaf = new PlaneGeometry(0.25, 0.115);
  onSheet(leaf, 0, NOTE);
  leaf.rotateX(-Math.PI / 2);
  const loose = new InstancedMesh(leaf, material, LOOSE + 1);
  loose.raycast = () => undefined;
  // With the same kind of colors as the pile, both share one shader in each frame.
  for (let i = 0; i <= LOOSE; i++) loose.setColorAt(i, tone);
  // The bundles and notes move, so Three.js gets one fixed sphere for all of them.
  for (const mesh of [pile, loose]) mesh.boundingSphere = new Sphere(new Vector3(0, 1.3, 0), 2.2);
  root.add(pile, loose);

  // The last bundle of the pile and the first loose note are the ones in his hands.
  const inHand = new Matrix4();
  const flat = new Matrix4().makeRotationX(Math.PI / 2);
  let counted = true;
  // How much of each bundle is there, 0 to 1.
  const there = new Float32Array(keys.length);
  const dummy = new Object3D();

  function stack(level: number, dt: number, still: boolean): void {
    let moved = still;
    for (let i = 0; i < keys.length; i++) {
      const goal = level >= (keys[i] ?? 2) ? 1 : 0;
      const old = there[i] ?? 0;
      if (old === goal && !still) continue;
      const k = still ? goal : clamp01(old + (goal ? dt * 3.2 : -dt * 4));
      there[i] = k;
      moved = true;
      // A new bundle falls on the pile. An old one shrinks where it lies.
      const fall = goal ? (1 - k) * (1 - k) * 0.7 : 0;
      const size = goal ? Math.min(1, k * 4) : k;
      dummy.position.set(
        places[i * 4] ?? 0,
        (places[i * 4 + 1] ?? 0) + fall,
        places[i * 4 + 2] ?? 0,
      );
      dummy.rotation.set(0, (places[i * 4 + 3] ?? 0) + fall, 0);
      dummy.scale.setScalar(Math.max(size, 1e-4));
      dummy.updateMatrix();
      pile.setMatrixAt(i, dummy.matrix);
    }
    if (moved) pile.instanceMatrix.needsUpdate = true;
  }

  function leaves(level: number, rain: number, t: number): void {
    for (let i = 0; i < LOOSE; i++) {
      let size = 0;
      const air = i - LYING.length;
      const lying = LYING[i];
      if (lying) {
        size = level >= lying[3] ? 1 : 0;
        dummy.position.set(lying[0], 0.012 + i * 0.002, lying[1]);
        dummy.rotation.set(0, lying[2], 0);
      } else if (air < FLUTTER) {
        // One note after the other comes down in front of the pile.
        const u = (t / 5.5 + air / FLUTTER) % 1;
        const turn = t * (1.4 + dice(air)) + air * 2;
        size = level >= 0.68 ? smooth(u * 9) * smooth((1 - u) * 9) : 0;
        dummy.position.set(
          (air % 2 ? 1 : -1) * (0.42 + 0.3 * dice(air + 40)) + Math.sin(turn) * 0.1,
          2.1 - 2.05 * u,
          0.34 + 0.2 * dice(air + 60),
        );
        dummy.rotation.set(0.5 + 0.5 * Math.sin(turn), turn * 0.4, 0.5 * Math.cos(turn));
      } else {
        const n = air - FLUTTER;
        const u = (rain - 1.05 * dice(n + 20)) / 0.95;
        size = u > 0 && u < 1 ? smooth(u * 8) * smooth((1 - u) * 8) * 1.15 : 0;
        const turn = rain * (5 + 3 * dice(n)) + n;
        dummy.position.set(
          (dice(n + 200) - 0.5) * 1.6 + Math.sin(turn) * 0.05,
          2.75 - 2.4 * u,
          (dice(n + 300) - 0.5) * 1.1 + 0.15,
        );
        dummy.rotation.set(0.6 + 0.7 * Math.sin(turn), turn * 0.5, 0.8 * Math.cos(turn));
      }
      dummy.scale.setScalar(Math.max(size, 1e-4));
      dummy.updateMatrix();
      loose.setMatrixAt(i + 1, dummy.matrix);
    }
    loose.count = 1 + (rain < RAIN_TIME ? LOOSE : LYING.length + FLUTTER);
    loose.instanceMatrix.needsUpdate = true;
  }

  /** Puts an instance on a joint of his hand, with its picture to the viewer. */
  function put(mesh: InstancedMesh, i: number, held: Object3D, size: number): void {
    held.updateWorldMatrix(true, false);
    dummy.position.set(0.08, 0.1, 0);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(size);
    dummy.updateMatrix();
    inHand.copy(root.matrixWorld).invert().multiply(held.matrixWorld).multiply(dummy.matrix);
    mesh.setMatrixAt(i, inHand.multiply(flat));
  }

  return {
    root,
    seat(level) {
      let n = 0;
      while (n < seatKeys.length && level >= (seatKeys[n] ?? 2)) n++;
      return n * PITCH[1];
    },
    color(k) {
      alive.value = k;
    },
    show(level, rain, dt, t, still) {
      stack(level, dt, still);
      leaves(level, rain, t);
    },
    hold(note, bundle) {
      root.updateWorldMatrix(true, false);
      put(loose, 0, note, BIG);
      const counts = bundle.scale.x > 0.01;
      if (counts || counted) {
        put(pile, keys.length, bundle, 0.95);
        pile.instanceMatrix.needsUpdate = true;
      }
      counted = counts;
    },
  };
}

// ---------------------------------------------------------------------------------------------
// The man.

const FRAME: Frame = {
  hip: [0.105, 0.5],
  thigh: 0.205,
  shin: 0.205,
  waist: 0.585,
  neck: 0.95,
  shoulder: [0.3, 0.88, 0.01],
  upper: 0.235,
  fore: 0.225,
};
const ANKLE = 0.1;
const BROW = 0.468;

// The free numbers of the pose: the note and the bundle in his hands, and a brow that is not sure.
const LAST = 0;
const COUNTS = 1;
const DOUBT = 2;

/** Him, and the places in his hands for the last note and for the bundle that he counts. */
function buildMan(): { model: LeadModel; last: Object3D; counts: Object3D } {
  const S = shop();
  const rig = buildRig(S, FRAME);
  const { hips, chest, breath, head } = rig;

  // The jeans and the hoodie: sky blue with one pink stripe and a pink pocket.
  S.box(hips, [0.36, 0.13, 0.235], [0, 0.01, 0], JEANS);
  S.box(hips, [0.4, 0.07, 0.27], [0, 0.085, 0], SKY_DARK);
  S.box(breath, [0.41, 0.17, 0.26], [0, -0.095, 0.005], SKY);
  S.box(breath, [0.49, 0.21, 0.285], [0, 0.085, 0.01], SKY);
  S.box(breath, [0.5, 0.075, 0.295], [0, 0.06, 0.01], PINK);
  S.box(breath, [0.38, 0.05, 0.24], [0, 0.2, 0], SKY);
  S.box(breath, [0.27, 0.1, 0.03], [0, -0.105, 0.135], SKY_DARK);
  S.box(chest, [0.17, 0.08, 0.16], [0, 0.38, 0], SHADE);
  // The hood lies on his back, and its edge goes around the neck.
  S.box(chest, [0.4, 0.17, 0.12], [0, 0.35, -0.16], SKY_DARK);
  S.box(chest, [0.34, 0.07, 0.24], [0, 0.375, 0.02], SKY_DARK);
  for (const k of [-1, 1]) {
    S.chip(chest, [0.024, 0.13, 0.02], [k * 0.07, 0.3, 0.165], WHITE);
    S.chip(chest, [0.032, 0.03, 0.026], [k * 0.07, 0.235, 0.165], WHITE);
  }

  for (const s of SIDES) {
    const k = signOf(s);
    const arm = rig.arms[s];
    S.box(arm.a, [0.16, 0.14, 0.185], [-k * 0.005, -0.035, 0], SKY);
    S.box(arm.a, [0.145, 0.17, 0.16], [0, -0.14, 0], SKY);
    S.box(arm.b, [0.142, 0.17, 0.155], [0, -0.075, 0], SKY);
    S.box(arm.b, [0.15, 0.045, 0.162], [0, -0.185, 0], SKY_DARK);
    S.box(arm.end, [0.095, 0.1, 0.13], [0, -0.045, 0], SKIN);
    for (let i = 0; i < 4; i++)
      S.box(arm.end, [0.05, 0.075, 0.028], [-k * 0.008, -0.12, (i - 1.5) * 0.034], SKIN);
    S.box(arm.end, [0.042, 0.085, 0.04], [-k * 0.012, -0.055, 0.082], SKIN, [-0.55, 0, 0]);

    const leg = rig.legs[s];
    S.box(leg.a, [0.175, 0.22, 0.2], [0, -0.095, 0], JEANS);
    S.box(leg.b, [0.155, 0.15, 0.17], [0, -0.07, 0], JEANS);
    S.box(leg.b, [0.17, 0.045, 0.185], [0, -0.15, 0], JEANS_LOW);
    S.box(leg.end, [0.15, 0.07, 0.29], [0, -0.035, 0.05], WHITE);
    S.box(leg.end, [0.14, 0.05, 0.16], [0, 0.015, 0.0], WHITE);
    S.box(leg.end, [0.165, 0.032, 0.31], [0, -0.084, 0.05], '#c7ccd4');
  }

  // The face. The front of the head is at z 0.21.
  S.box(head, [0.46, 0.38, 0.42], [0, 0.385, 0], SKIN);
  S.box(head, [0.43, 0.13, 0.415], [0, 0.145, 0], SKIN);
  for (const k of [-1, 1]) {
    S.box(head, [0.05, 0.115, 0.09], [k * 0.25, 0.27, 0.0], SKIN);
    S.chip(head, [0.158, 0.12, 0.016], [k * 0.11, 0.345, 0.212], '#ffffff', null, EYES);
    S.chip(head, [0.12, 0.158, 0.016], [k * 0.11, 0.345, 0.212], '#ffffff', null, EYES);
    // The smile pushes the cheeks up, over the lower edge of the eyes.
    S.box(head, [0.135, 0.05, 0.04], [k * 0.135, 0.255, 0.206], '#fbb796', [0, 0, k * 0.2]);
    // The beard: a short strip from the ear down to the chin.
    S.box(head, [0.02, 0.19, 0.1], [k * 0.218, 0.15, 0.09], BEARD);
    S.box(head, [0.032, 0.12, 0.03], [k * 0.203, 0.105, 0.198], BEARD);
    S.chip(head, [0.09, 0.026, 0.03], [k * 0.042, 0.214, 0.212], BEARD, [0, 0, k * -0.12]);
    S.chip(head, [0.07, 0.022, 0.028], [k * 0.112, 0.216, 0.211], BEARD, [0, 0, k * 0.3]);
    // The mouth goes up at both ends.
    S.chip(head, [0.1, 0.066, 0.022], [k * 0.112, 0.162, 0.211], MOUTH, [0, 0, k * 0.42]);
    S.chip(head, [0.085, 0.04, 0.032], [k * 0.1, 0.174, 0.211], '#ffffff', [0, 0, k * 0.4], EYES);
  }
  S.box(head, [0.075, 0.1, 0.06], [0, 0.28, 0.222], '#f4bb95');
  // The top of the mouth, with one wide row of teeth. The rest moves with the jaw.
  S.chip(head, [0.2, 0.05, 0.022], [0, 0.15, 0.211], MOUTH);
  S.chip(head, [0.14, 0.044, 0.032], [0, 0.159, 0.211], '#ffffff', null, EYES);

  const jaw = S.joint([0, 0.142, 0], head);
  S.chip(jaw, [0.262, 0.034, 0.02], [0, -0.012, 0.211], MOUTH);
  S.chip(jaw, [0.22, 0.034, 0.02], [0, -0.042, 0.211], MOUTH);
  S.chip(jaw, [0.15, 0.028, 0.02], [0, -0.07, 0.211], MOUTH);
  S.chip(jaw, [0.15, 0.03, 0.028], [0, -0.048, 0.211], '#f2808c');
  S.chip(jaw, [0.1, 0.02, 0.028], [0, -0.07, 0.211], '#f2808c');
  const chin = S.joint([0, 0.142, 0], head);
  S.box(chin, [0.4, 0.05, 0.2], [0, -0.108, 0.105], BEARD);
  S.box(chin, [0.38, 0.05, 0.22], [0, -0.095, -0.08], SHADE);
  S.box(chin, [0.28, 0.035, 0.18], [0, -0.142, 0.11], BEARD);

  const gaze = S.joint([0, 0, 0], head);
  for (const k of [-1, 1]) {
    const x = k * 0.106;
    S.chip(gaze, [0.1, 0.076, 0.012], [x, 0.345, 0.217], '#7b7a35', null, EYES);
    S.chip(gaze, [0.076, 0.1, 0.012], [x, 0.345, 0.217], '#7b7a35', null, EYES);
    S.chip(gaze, [0.056, 0.062, 0.012], [x, 0.345, 0.22], '#120a06', null, EYES);
    S.chip(gaze, [0.032, 0.034, 0.012], [x - 0.02, 0.37, 0.223], '#ffffff', null, EYES);
  }
  const lids = S.joint([0, 0.424, 0], head);
  const brows = SIDES.map((s) => {
    const k = signOf(s);
    S.chip(lids, [0.172, 0.17, 0.034], [k * 0.112, -0.085, 0.214], SKIN);
    const brow = S.joint([k * 0.12, BROW, 0], head);
    S.box(brow, [0.1, 0.034, 0.034], [k * -0.032, 0, 0.216], HAIR, [0, 0, k * 0.26]);
    S.box(brow, [0.08, 0.03, 0.034], [k * 0.044, 0, 0.214], HAIR, [0, 0, k * -0.4]);
    return brow;
  });

  // The hair: short at the sides, with a fringe that a comb pulled to one side.
  S.box(head, [0.49, 0.24, 0.3], [0, 0.46, -0.08], HAIR);
  S.box(head, [0.47, 0.2, 0.12], [0, 0.27, -0.17], HAIR);
  for (const k of [-1, 1]) S.box(head, [0.03, 0.19, 0.12], [k * 0.236, 0.45, 0.1], HAIR);
  S.box(head, [0.5, 0.07, 0.43], [0, 0.6, -0.015], HAIR);
  S.box(head, [0.4, 0.05, 0.34], [0.02, 0.65, -0.02], HAIR_TOP);
  const fringe: readonly (readonly [x: number, y: number, w: number, h: number, r: number])[] = [
    [-0.2, 0.585, 0.12, 0.09, 0.55],
    [-0.1, 0.622, 0.14, 0.09, 0.25],
    [0.01, 0.622, 0.15, 0.1, -0.12],
    [0.115, 0.594, 0.15, 0.11, -0.36],
    [0.205, 0.545, 0.1, 0.14, -0.56],
  ];
  fringe.forEach(([x, y, w, h, r], i) => {
    S.box(head, [w, h, 0.09], [x, y, 0.19 + i * 0.004], i % 2 ? HAIR : HAIR_TOP, [-0.2, 0, r]);
    S.box(head, [w, 0.05, 0.2], [x + 0.02, y + 0.05, 0.07], i % 2 ? HAIR_TOP : HAIR, [0, 0, r]);
  });

  // The hands hold cash here. The cash has its own mesh, so it can turn grey without him.
  const last = S.joint([0, -0.12, 0.03], rig.arms[RIGHT].end);
  const counts = S.joint([0, -0.1, 0.04], rig.arms[LEFT].end);
  const skin = S.finish();

  const viewer = new Quaternion();
  const inHands = [last, counts];
  const model = createLead({
    shop: S,
    rig,
    frame: FRAME,
    skin,
    height: 1.66,
    // The lead kit knows the states of a PC. He uses four of them for his four moods.
    states: {
      finished: joy,
      working: count,
      tuning: hug,
      limit: bare,
      waiting: count,
      building: count,
      stopped: bare,
    },
    acts: { batch: shower, step: shower, task: shower, restart: shower },
    springs: { body: [16, 0.6], head: [15, 0.5], hands: [26, 0.62], extras: [24, 0.8] },
    blinks: [2, 5],
    breath: 2.8,
    hit: { size: [0.9, 1.6, 0.6], at: [0, 0.8, 0] },
    glows: [],
    after(face, extra) {
      const open = 0.3 + 0.85 * face.jaw;
      jaw.scale.y = open;
      chin.position.y = 0.142 + (1 - open) * 0.055;
      lids.scale.y = Math.max(0.001, face.lid);
      lids.position.z = face.lid > 0.02 ? 0 : -0.06;
      gaze.position.set(face.gx * 0.026, face.gy * 0.022, 0);
      const doubt = extra(DOUBT);
      for (const s of SIDES) {
        const brow = brows[s];
        if (!brow) continue;
        brow.position.y = BROW + face.brow * 0.02 + doubt * (s ? 0.012 : -0.006);
        brow.rotation.z = signOf(s) * -0.32 * doubt;
      }
      last.scale.setScalar(Math.max(0.001, extra(LAST)));
      counts.scale.setScalar(Math.max(0.001, extra(COUNTS)));
      // Both keep their picture to the viewer while the hand turns.
      S.root.getWorldQuaternion(viewer);
      for (const held of inHands)
        held.parent?.getWorldQuaternion(held.quaternion).invert().multiply(viewer);
    },
    light: () => ({ eyes: 1, screen: 0 }),
  });
  return { model, last, counts };
}

// ---------------------------------------------------------------------------------------------
// The poses.

/** He sits on the pile with both arms low and wide, and his feet swing. */
function joy(p: Pose, m: Moment): void {
  const { s, t } = m;
  const beat = Math.sin(s * 3.2);
  p.hips(0, 0.12, 0, -0.05, 0.05 * drift(t, 0.7), 0.03 * beat);
  p.chest(-0.08, 0.04 * drift(t, 0.9), 0.05 * beat);
  p.head(-0.06 + 0.03 * beat, 0.16 * drift(t, 0.6), 0.09 * drift(t, 0.8));
  p.face(0.9 + 0.1 * beat, 0, 1, 0.2 * drift(t, 0.9), 0.1);
  for (const side of SIDES) {
    const k = signOf(side);
    const wave = Math.sin(s * 3.2 + side * 0.7);
    p.arm(side, k * 0.67, 0.78 + 0.05 * wave, 0.16, k * 0.2, -1, -0.5, -0.3, 0, k * 0.9);
    const kick = Math.sin(s * 3.2 + side * Math.PI);
    p.leg(side, k * 0.17, -0.07 + 0.03 * kick, 0.31 + 0.05 * kick, k * 0.25, -0.25 - 0.2 * kick);
  }
  p.extra(LAST, 0).extra(COUNTS, 0).extra(DOUBT, 0);
}

/** The refill: he leans back, looks up, and catches the notes. */
function shower(p: Pose, m: Moment): void {
  joy(p, m);
  const { s } = m;
  const beat = Math.sin(s * 9);
  p.hips(0, 0.13 + 0.025 * Math.abs(beat), 0, -0.08, 0, 0.05 * beat);
  p.chest(-0.16, 0, 0.06 * beat);
  p.head(-0.26, 0.2 * Math.sin(s * 3), 0.08 * beat);
  p.face(1.15, 0, 1.3, 0.3 * Math.sin(s * 3), 0.7);
  for (const side of SIDES) {
    const k = signOf(side);
    p.arm(side, k * 0.68, 0.9 + 0.06 * beat * k, 0.12, k * 0.2, -1, -0.4, -0.3, 0, k * 1.2);
  }
}

/** He stands beside the pile and counts a bundle. Now and then he shows it to the viewer. */
function count(p: Pose, m: Moment): void {
  const { s, t } = m;
  const show = pulse(s / 7, 0.5, 0.88, 0.06);
  const flick = Math.max(0, Math.sin(s * 9)) * (1 - show);
  const sway = drift(t, 0.9);
  p.hips(sway * 0.015, 0.498, 0, 0, -0.08, -sway * 0.02);
  p.chest(0.02 - 0.1 * show, 0.02 * sway, 0.03 * sway);
  p.head(
    0.12 * (1 - show) - 0.1 * show + 0.03 * flick,
    -0.12 * (1 - show),
    0.05 * drift(t, 0.7) + 0.07 * show,
  );
  p.face(0.55 + 0.45 * show, 0, 0.6 + 0.5 * show, -0.4 * (1 - show), -0.7 * (1 - show));
  p.arm(LEFT, -0.15 - 0.23 * show, 0.62 + 0.12 * show, 0.28, -1, -0.5, -0.2, -0.9, 0, 0);
  p.arm(
    RIGHT,
    0.13 + 0.36 * show,
    0.69 + 0.05 * flick + 0.05 * show,
    0.29 - 0.08 * show,
    1,
    -0.5,
    -0.2,
    -0.8 + 0.5 * flick,
    0,
    0.6 * show,
  );
  for (const side of SIDES) p.leg(side, signOf(side) * 0.16, ANKLE, 0, signOf(side) * 0.32);
  p.extra(LAST, 0).extra(COUNTS, 1).extra(DOUBT, 0);
}

/** He kneels behind the last stacks and holds them with both arms. */
function hug(p: Pose, m: Moment): void {
  const { s, t } = m;
  const rock = Math.sin(s * 1.9);
  const squeeze = 0.5 + 0.5 * Math.sin(s * 3.8);
  p.hips(0.012 * rock, 0.27, 0, 0.1, 0, 0.03 * rock);
  p.chest(0.12, 0, 0.05 * rock);
  p.head(-0.12, 0.1 * rock, 0.17 + 0.05 * rock);
  p.face(0.6 + 0.15 * drift(t, 1.3), 0.12, 0.7, 0.25 * drift(t, 0.8), 0);
  for (const side of SIDES) {
    const k = signOf(side);
    p.arm(side, k * (0.33 - 0.02 * squeeze), 0.4, 0.36, k, 0.1, -0.3, -0.5, k * -0.5, k * -0.5, 1);
    p.leg(side, k * 0.16, 0.09, -0.2, k * 0.2, 1);
  }
  p.extra(LAST, 0).extra(COUNTS, 0).extra(DOUBT, 0.35);
}

/** He sits on the bare floor with one last note, and he is not quite sure about it. */
function bare(p: Pose, m: Moment): void {
  const { s, t } = m;
  const look = pulse(s / 6, 0.35, 0.72, 0.07);
  const sway = drift(t, 0.8);
  p.hips(0, 0.12, -0.08, -0.06, 0, 0);
  p.chest(0.02, 0.05 * look, 0.03 * sway);
  p.head(0.02 - 0.05 * (1 - look), 0.28 * look, 0.12 + 0.04 * sway);
  p.face(0.12 + 0.08 * (1 - look), 0, 0.7, 0.7 * look, -0.4 * look);
  p.arm(LEFT, -0.56, 0.72 + 0.03 * (1 - look), 0.16, -0.3, -1, -0.5, -0.4, 0, -1.1);
  p.arm(RIGHT, 0.36, 0.78 + 0.02 * sway, 0.27, 1, -0.6, -0.2, -0.9, 0, 0.1 * sway);
  for (const side of SIDES) {
    const k = signOf(side);
    p.leg(side, k * 0.21, 0.09, 0.27, k * 0.35, -1.1 + 0.08 * drift(s + side, 1.9), k * 0.35);
  }
  p.extra(LAST, 1).extra(COUNTS, 0).extra(DOUBT, 1);
}

// ---------------------------------------------------------------------------------------------
// The two together.

type Mood = Extract<PcState, 'finished' | 'working' | 'tuning' | 'limit'>;
/** Where he is in each mood: x and z. In joy his height is the height of the seat. */
const SPOTS: Readonly<Record<Mood, readonly [number, number]>> = {
  finished: [0, 0.07],
  working: [0.48, 0.46],
  tuning: [0, -0.11],
  limit: [0, 0.05],
};
/** The seconds of the jump from one place to the next one. */
const JUMP = 0.65;
/** A rise of the level that is a refill. */
const REFILL = 0.3;

export function buildBeast(): Beast {
  const root = new Group();
  const cash = buildCash();
  const { model: man, last: note, counts } = buildMan();
  root.add(cash.root, man.root);

  let last = 0;
  let known = false;
  let green = 0;
  let empty = false;
  let goal = 0;
  let level = 0;
  let mood: Mood = 'limit';
  let jump = JUMP;
  let seat = 0;
  let rain = RAIN_TIME;
  let still = true;
  const from = new Vector3();

  /** Finds the new goal and the new mood. `at`: with no motion. */
  function aim(at: boolean): void {
    // Nothing left, or nothing known yet: no pile. A last small rest still shows.
    const next = empty || last === 0 ? 0 : Math.max(LEAST, last);
    if (!at && next - goal > REFILL) {
      rain = 0;
      man.act('batch');
    }
    goal = next;
    const to: Mood = !next
      ? 'limit'
      : goal >= 0.7
        ? 'finished'
        : goal >= 0.3
          ? 'working'
          : 'tuning';
    if (at) {
      still = true;
      level = goal;
      rain = RAIN_TIME;
      jump = JUMP;
      seat = cash.seat(level);
      mood = to;
      man.setState(to, true);
    } else if (to !== mood) {
      mood = to;
      jump = 0;
      from.copy(man.root.position);
      man.setState(to);
    }
  }

  function update(dt: number, t: number): void {
    level = Math.abs(goal - level) < 0.002 ? goal : MathUtils.damp(level, goal, 2.6, dt);
    const color = known ? 1 : 0;
    green = still ? color : MathUtils.damp(green, color, 4, dt);
    rain = Math.min(RAIN_TIME, rain + dt);
    cash.color(green);
    cash.show(level, rain, dt, t, still);
    still = false;

    seat = MathUtils.damp(seat, cash.seat(level), 9, dt);
    jump = Math.min(JUMP, jump + dt);
    const k = jump / JUMP;
    const [x, z] = SPOTS[mood];
    man.root.position.set(
      MathUtils.lerp(from.x, x, smooth(k)),
      MathUtils.lerp(from.y, mood === 'finished' ? seat : 0, smooth(k)) +
        0.4 * Math.sin(Math.PI * k),
      MathUtils.lerp(from.z, z, smooth(k)),
    );
    man.update(dt, t);
    cash.hold(note, counts);
  }
  aim(true);
  update(0, 0);
  // The first real value comes with no motion, too.
  let fresh = true;

  return {
    root,
    height: 2.15,
    update,
    setLevel(k) {
      known = k !== null;
      if (k === null) return;
      last = clamp01(k);
      aim(fresh);
      fresh = false;
    },
    setEmpty(on, at = false) {
      if (on === empty && !at) return;
      empty = on;
      aim(at);
    },
  };
}
