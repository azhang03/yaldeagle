// Jensen, the man of the graphics cards, in front of his two server racks. He holds a huge card up
// like a trophy. The hotter the racks get, the wider he smiles, but the leather jacket stays on.
// Next to him, cockpit dials hang on a broken stand. One mesh on a skeleton holds all the boxes, so
// the man, the card, the racks, and the stand cost two draw calls.
import {
  AdditiveBlending,
  type Bone,
  CanvasTexture,
  Color,
  Euler,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three';
import { type Vec3, clamp, clamp01, smooth, unitBox, unitCyl } from '../../lib/box-kit';
import { mergeParts } from '../../lib/fuse';
import type { Model } from '../scene/types';
import { type Area, EYES, shop } from './lead-kit';

export interface Jensen extends Model {
  readonly update: (dt: number, t: number) => void;
  /** The heat of the machines, 0 to 1. null: not known, and the lights are grey. */
  setHeat(k: number | null): void;
  /** The load of the machines, 0 to 1. null: not known, and the fans stand still. */
  setLoad(k: number | null): void;
  /** The needles of the dials, from the left. A share is 0 to 1. Null is no value. */
  setDials(values: { share: number | null }[]): void;
  /** Shows the last values at once, for a jump in time. */
  settle(): void;
}

const SKIN = '#f4cba6';
const SHADE = '#dda981';
const HAIR = ['#c4d0e2', '#dce6f4', '#a3afc3', '#f2f7ff'] as const;
const HAIR_LOW = '#808ca0';
// The leather: the base, the panels that catch light, and the lines of shine.
const LEATHER = '#292d38';
const PANEL = '#454d5e';
const SOFT = '#626e84';
const SHINE = '#8592a9';
const GLOSS = '#c2cede';
const ZIP = '#c9d0da';
const TEE = '#0f1014';
const TROUSERS = '#2b3145';
const SHOE = '#17191f';
const FRAME = '#343945';
const GREEN = '#58d02f';
const RACK = '#39414f';

/** Where he stands, and the joints of his arms from there. */
const PLACE: Vec3 = [-0.18, 0, 0.16];
const SHOULDER: Vec3 = [0.285, 0.875, 0.01];
const UPPER = 0.26;
const FORE = 0.25;
const NECK = 0.965;
/** The middle of the card from his place, its size, and the point of its lower edge that he holds. */
const CARD: Vec3 = [0.785, 1.29, 0.25];
const CARD_SIZE: Vec3 = [0.88, 0.56, 0.13];
const GRIP: Vec3 = [-0.24, -0.33, -0.01];
const CARD_FANS = [-0.21, 0.21] as const;

/** The middle of each dial in the space of its board. */
const DIALS: readonly (readonly [number, number])[] = [
  [-0.24, 0.24],
  [0.24, 0.24],
  [0, 0.66],
];
const LED_ROWS = 6;
const LED_COLS = 3;
const LEDS = LED_ROWS * LED_COLS;
const DROPS = 6;
/** The seconds from one tug at the collar to the next. */
const TUG = 8;

const WORD_ART: Area = [16, 16, 640, 150];
const MARK_ART: Area = [680, 16, 160, 160];
const SIGN_ART: Area = [16, 190, 760, 170];

/** The word in white, as wide as the area lets. */
function drawWord(x: CanvasRenderingContext2D, left: number, mid: number, w: number, h: number) {
  x.font = `900 ${h}px system-ui, sans-serif`;
  x.textAlign = 'left';
  x.textBaseline = 'alphabetic';
  const k = w / x.measureText('YLDIDIA').width;
  x.save();
  x.translate(left, mid + h * 0.36);
  x.scale(k, 1);
  x.fillStyle = '#ffffff';
  x.fillText('YLDIDIA', 0, 0);
  x.restore();
}

/** The mark: a blocky eagle from the side, with one big green eye. The unit is 1/16 of the size. */
function drawMark(x: CanvasRenderingContext2D, left: number, top: number, size: number): void {
  const q = size / 16;
  const r = (c: string, a: number, b: number, w: number, h: number): void => {
    x.fillStyle = c;
    x.fillRect(left + a * q, top + b * q, w * q, h * q);
  };
  r('#7a4a28', 1, 12, 11, 4);
  r('#7a4a28', 0, 14, 13, 2);
  r('#f7f4ec', 1, 2, 10, 11);
  r('#f7f4ec', 0, 4, 2, 8);
  r('#f7f4ec', 3, 0.6, 6, 2);
  r('#f6b92f', 11, 6, 4, 3);
  r('#d98d15', 13, 9, 2.4, 2.4);
  r('#f6b92f', 11, 9, 2, 1.2);
  r('#1f7d1c', 4, 4, 6, 6);
  r('#5fe03a', 4.7, 4.7, 4.6, 4.6);
  r('#0d1a0c', 6.6, 5.6, 2.2, 2.8);
  r('#ffffff', 6.9, 5.8, 0.9, 0.9);
}

function drawSheet(x: CanvasRenderingContext2D): void {
  const [wx, wy, ww, wh] = WORD_ART;
  x.fillStyle = '#14181d';
  x.fillRect(wx - 6, wy - 6, ww + 12, wh + 12);
  drawWord(x, wx + 8, wy + wh / 2, ww - 16, 150);
  const [mx, my, mw, mh] = MARK_ART;
  x.fillStyle = '#14181d';
  x.fillRect(mx - 6, my - 6, mw + 12, mh + 12);
  drawMark(x, mx, my, mw);
  const [sx, sy, sw, sh] = SIGN_ART;
  x.fillStyle = '#1d5a1a';
  x.fillRect(sx - 6, sy - 6, sw + 12, sh + 12);
  drawMark(x, sx + 18, sy + 15, sh - 30);
  drawWord(x, sx + 186, sy + sh / 2, sw - 210, 130);
}

/** A soft round spot of light. */
function glowTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d');
  if (x) {
    const g = x.createRadialGradient(32, 32, 2, 32, 32, 32);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(1, '#000000');
    x.fillStyle = g;
    x.fillRect(0, 0, 64, 64);
  }
  return new CanvasTexture(c);
}

interface Arm {
  a: Bone;
  b: Bone;
  hand: Bone;
}

const way = new Vector3();
const out = new Vector3();
const ax = new Vector3();
const ay = new Vector3();
const az = new Vector3();
const basis = new Matrix4();
const turn = new Quaternion();
const want = new Quaternion();
const angles = new Euler();

/** Bends an arm, so its wrist is at `goal`. The elbow points to `pole`. Both are in his space. */
function reach(arm: Arm, goal: Vector3, pole: Vector3): void {
  way.copy(goal).sub(arm.a.position);
  const d = clamp(way.length(), 0.02, (UPPER + FORE) * 0.999);
  way.normalize();
  out.copy(pole).addScaledVector(way, -pole.dot(way)).normalize();
  const cosA = clamp((UPPER * UPPER + d * d - FORE * FORE) / (2 * UPPER * d), -1, 1);
  ay.copy(way)
    .multiplyScalar(-cosA)
    .addScaledVector(out, -Math.sqrt(1 - cosA * cosA));
  ax.crossVectors(way, out);
  az.crossVectors(ax, ay);
  arm.a.quaternion.setFromRotationMatrix(basis.makeBasis(ax, ay, az));
  const cosE = clamp((UPPER * UPPER + FORE * FORE - d * d) / (2 * UPPER * FORE), -1, 1);
  arm.b.rotation.set(Math.acos(cosE) - Math.PI, 0, 0);
}

/** Jensen. He stands on y = 0 and faces +z. The card is on his +x side, the dials on his -x side. */
export function buildJensen(): Jensen {
  const S = shop();

  // The racks lean away from each other and frame him.
  const racks: Bone[] = [];
  for (const s of [-1, 1]) {
    const r = S.joint([0.24 + s * 0.46, 0, -0.62]);
    r.rotation.set(-0.04, s * -0.08, s * -0.045);
    S.box(r, [0.62, 1.75, 0.5], [0, 0.875, 0], RACK);
    S.chip(r, [0.5, 1.6, 0.02], [0, 0.88, 0.255], '#1a1f29');
    for (let i = 0; i < LED_ROWS; i++)
      S.chip(r, [0.46, 0.17, 0.02], [0, 0.42 + i * 0.215, 0.27], '#2b3240');
    racks.push(r);
  }
  const signRack = racks[0];
  if (signRack) {
    // The sign on top of the left rack.
    S.box(signRack, [0.62, 0.17, 0.05], [0, 1.86, 0.16], '#1d5a1a', [-0.25, 0, 0]);
    S.decal(signRack, 0.59, 0.132, [0, 1.867, 0.187], SIGN_ART, [-0.25, 0, 0], EYES);
  }

  // The dials on their broken stand.
  const stand = S.joint([-0.86, 0, 0.42]);
  const beam = (a: Vec3, b: Vec3, w: number, c: string): void => {
    const A = new Vector3(...a);
    const B = new Vector3(...b);
    const mid = A.clone().add(B).multiplyScalar(0.5);
    const e = new Euler().setFromQuaternion(
      new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), B.clone().sub(A).normalize()),
    );
    S.box(stand, [w, A.distanceTo(B), w], [mid.x, mid.y, mid.z], c, [e.x, e.y, e.z]);
  };
  beam([0.1, 0, -0.1], [0, 0.5, -0.04], 0.07, '#8b8f98');
  beam([-0.28, 0, -0.2], [0, 0.42, -0.06], 0.05, '#6f737c');
  S.box(stand, [0.34, 0.05, 0.26], [0.1, 0.025, -0.08], '#6f737c', [0, 0.3, 0]);
  const board = S.joint([0, 0.32, 0], stand);
  board.rotation.set(-0.3, 0, 0.13);
  S.box(board, [0.96, 0.46, 0.07], [0, 0.24, -0.05], '#59606e');
  S.box(board, [0.5, 0.42, 0.07], [0, 0.66, -0.05], '#59606e');
  for (const [x, y] of DIALS) {
    S.disc(board, 0.215, 0.06, [x, y, 0], '#e9edf2', [Math.PI / 2, 0, 0]);
    S.disc(board, 0.18, 0.02, [x, y, 0.03], '#12161f', [Math.PI / 2, 0, 0]);
    for (let i = 0; i <= 6; i++) {
      const a = dialAngle(i / 6);
      const c = i > 4 ? '#ff4538' : i > 3 ? '#ffb52e' : '#5fe08a';
      const at: Vec3 = [x - Math.sin(a) * 0.145, y + Math.cos(a) * 0.145, 0.044];
      S.chip(board, [0.035, 0.055, 0.01], at, c, [0, 0, a]);
    }
    // The grey rest pin.
    S.chip(board, [0.045, 0.045, 0.02], [x, y - 0.14, 0.045], '#8a8f99');
  }

  // The legs stand still. The rest of him bounces.
  const body = S.joint([...PLACE]);
  for (const s of [-1, 1]) {
    S.box(body, [0.175, 0.44, 0.2], [s * 0.105, 0.3, 0], TROUSERS);
    S.box(body, [0.185, 0.1, 0.31], [s * 0.115, 0.05, 0.05], SHOE);
    S.chip(body, [0.1, 0.012, 0.09], [s * 0.115, 0.102, 0.13], SHINE);
  }
  const trunk = S.joint([0, 0, 0], body);
  S.box(trunk, [0.37, 0.14, 0.23], [0, 0.54, 0], TROUSERS);

  // The biker jacket: a black shirt in the open neck, wide lapels, a zip at a slant, and shine on
  // each edge that faces the light.
  S.box(trunk, [0.44, 0.34, 0.27], [0, 0.73, 0], LEATHER);
  S.box(trunk, [0.52, 0.2, 0.29], [0, 0.82, 0], LEATHER);
  S.box(trunk, [0.46, 0.065, 0.29], [0, 0.575, 0], PANEL);
  S.chip(trunk, [0.44, 0.012, 0.01], [0, 0.604, 0.147], SHINE);
  S.chip(trunk, [0.07, 0.05, 0.02], [0.05, 0.575, 0.15], ZIP);
  S.chip(trunk, [0.17, 0.26, 0.012], [0, 0.83, 0.147], TEE);
  for (const s of [-1, 1]) {
    S.box(trunk, [0.105, 0.24, 0.03], [s * 0.115, 0.815, 0.155], PANEL, [0, 0, s * 0.3]);
    S.chip(trunk, [0.014, 0.23, 0.012], [s * 0.078, 0.8, 0.173], GLOSS, [0, 0, s * 0.3]);
    S.chip(trunk, [0.045, 0.012, 0.012], [s * 0.16, 0.87, 0.173], ZIP, [0, 0, s * -0.5]);
    // The shine on the side of the chest, and the zip of a pocket.
    S.chip(trunk, [0.07, 0.17, 0.012], [s * 0.215, 0.82, 0.143], SOFT);
    S.chip(trunk, [0.022, 0.12, 0.012], [s * 0.225, 0.83, 0.146], GLOSS);
    S.chip(trunk, [0.05, 0.1, 0.01], [s * 0.18, 0.67, 0.133], SOFT);
    S.chip(trunk, [0.1, 0.018, 0.014], [s * 0.145, 0.675, 0.14], ZIP, [0, 0, s * 0.6]);
    // The stiff collar stands up around the neck.
    S.box(trunk, [0.06, 0.13, 0.24], [s * 0.165, 0.965, -0.01], PANEL, [0, 0, s * -0.3]);
    S.chip(trunk, [0.064, 0.014, 0.23], [s * 0.185, 1.03, -0.01], GLOSS, [0, 0, s * -0.3]);
    // The shoulder with its two seams.
    S.box(trunk, [0.17, 0.08, 0.25], [s * 0.21, 0.92, 0], SOFT, [0, 0, s * -0.15]);
    for (const z of [0.03, 0.09])
      S.chip(trunk, [0.13, 0.01, 0.024], [s * 0.225, 0.96, z], SHINE, [0, 0, s * -0.15]);
  }
  S.box(trunk, [0.34, 0.13, 0.06], [0, 0.97, -0.12], PANEL);
  S.chip(trunk, [0.02, 0.17, 0.016], [0.015, 0.655, 0.142], ZIP, [0, 0, -0.16]);
  S.box(trunk, [0.18, 0.12, 0.17], [0, 0.96, 0], SHADE);

  // The arms. The seams at the elbow are quilted.
  const buildArm = (s: number): Arm => {
    const a = S.joint([s * SHOULDER[0], SHOULDER[1], SHOULDER[2]], trunk);
    S.box(a, [0.165, 0.16, 0.19], [0, -0.03, 0], PANEL);
    S.box(a, [0.145, 0.22, 0.165], [0, -0.15, 0], LEATHER);
    S.chip(a, [0.075, 0.15, 0.012], [0, -0.16, 0.081], SOFT);
    S.chip(a, [0.025, 0.2, 0.012], [s * 0.015, -0.1, 0.093], GLOSS);
    const b = S.joint([0, -UPPER, 0], a);
    S.box(b, [0.15, 0.1, 0.165], [0, -0.01, 0], PANEL);
    S.box(b, [0.135, 0.2, 0.145], [0, -0.13, 0], LEATHER);
    for (const y of [0.02, -0.015]) S.chip(b, [0.152, 0.01, 0.168], [0, y, 0], SHINE);
    S.chip(b, [0.07, 0.13, 0.012], [0, -0.125, 0.071], SOFT);
    S.chip(b, [0.024, 0.11, 0.012], [s * 0.015, -0.12, 0.075], GLOSS);
    S.box(b, [0.148, 0.035, 0.158], [0, -0.215, 0], PANEL);
    S.chip(b, [0.15, 0.01, 0.16], [0, -0.2, 0], ZIP);
    return { a, b, hand: S.joint([0, -FORE, 0], b) };
  };
  const free = buildArm(-1);
  const hold = buildArm(1);
  // The free hand is open: the fingers go up, and the palm is at +z.
  S.box(free.hand, [0.14, 0.13, 0.055], [0, 0.05, 0], SKIN);
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.04;
    S.box(free.hand, [0.031, 0.1, 0.04], [x * 1.2, 0.155 - Math.abs(i - 1.4) * 0.008, 0], SKIN, [
      0,
      0,
      -x * 3,
    ]);
  }
  S.box(free.hand, [0.036, 0.09, 0.042], [0.088, 0.075, 0.01], SKIN, [0, 0, -0.75]);

  // The graphics card. It has our own design: two fans, green edges, and a metal bracket.
  const card = S.joint([...CARD], body);
  const [cw, ch, cd] = CARD_SIZE;
  S.box(card, [cw, ch, cd], [0, 0, 0], '#262c33');
  for (const s of [-1, 1]) {
    S.box(card, [cw + 0.02, 0.032, cd + 0.025], [0, s * (ch / 2 - 0.004), 0], GREEN);
    S.box(card, [0.032, ch, cd + 0.02], [s * (cw / 2 - 0.004), 0, 0], GREEN);
  }
  S.box(card, [0.022, ch + 0.12, cd + 0.03], [cw / 2 + 0.022, -0.02, 0], '#b9c1cc');
  S.box(card, [0.42, 0.05, 0.03], [0.14, -ch / 2 - 0.035, -0.02], '#f0bf45');
  const face = cd / 2;
  S.chip(card, [cw - 0.05, 0.19, 0.012], [0, 0.165, face], '#14181d');
  S.decal(card, 0.64, 0.15, [0.095, 0.165, face + 0.008], WORD_ART, null, EYES);
  S.decal(card, 0.165, 0.165, [-0.325, 0.165, face + 0.008], MARK_ART, null, EYES);
  const spins: Bone[] = [];
  for (const x of CARD_FANS) {
    S.disc(card, 0.172, 0.03, [x, -0.095, face], '#4a545f', [Math.PI / 2, 0, 0]);
    S.disc(card, 0.155, 0.03, [x, -0.095, face + 0.004], '#0d1013', [Math.PI / 2, 0, 0]);
    const f = S.joint([x, -0.095, face + 0.026], card);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      S.chip(
        f,
        [0.062, 0.115, 0.012],
        [-Math.sin(a) * 0.088, Math.cos(a) * 0.088, 0],
        i ? '#8d99a8' : '#b5c0cd',
        [0, 0.35, a],
      );
    }
    S.disc(f, 0.045, 0.03, [0, 0, 0.004], GREEN, [Math.PI / 2, 0, 0]);
    spins.push(f);
  }
  // The hand that holds it: the palm below, the fingers in front of the edge.
  S.box(card, [0.17, 0.085, 0.17], [GRIP[0], -ch / 2 - 0.045, 0], SKIN);
  for (let i = 0; i < 4; i++)
    S.box(
      card,
      [0.036, 0.095, 0.035],
      [GRIP[0] + (i - 1.5) * 0.042, -ch / 2 + 0.005, face + 0.03],
      i % 2 ? SKIN : '#e6b58b',
    );

  // The head. The front of the face is at z 0.21.
  const head = S.joint([0, NECK, 0.02], trunk);
  S.box(head, [0.48, 0.3, 0.42], [0, 0.37, 0], SKIN);
  S.box(head, [0.45, 0.17, 0.415], [0, 0.16, 0.001], SKIN);
  S.box(head, [0.34, 0.07, 0.39], [0, 0.055, 0.004], SKIN);
  for (const s of [-1, 1]) {
    S.box(head, [0.05, 0.13, 0.09], [s * 0.255, 0.27, 0.0], SHADE);
    // Friendly eyes behind the glasses, and grey brows above them.
    S.chip(head, [0.11, 0.07, 0.012], [s * 0.112, 0.312, 0.21], '#f4f3ee');
    S.chip(head, [0.058, 0.074, 0.014], [s * 0.106, 0.308, 0.212], '#2a1a12');
    S.chip(head, [0.02, 0.022, 0.012], [s * 0.106 - 0.012, 0.325, 0.216], '#ffffff', null, EYES);
    S.chip(head, [0.13, 0.02, 0.02], [s * 0.112, 0.352, 0.21], SHADE, [0, 0, s * -0.12]);
    S.chip(head, [0.14, 0.03, 0.026], [s * 0.118, 0.428, 0.212], '#6f737c', [0, 0, s * -0.14]);
    // The thin frames.
    for (const y of [-0.068, 0.068])
      S.chip(head, [0.172, 0.011, 0.014], [s * 0.118, 0.312 + y, 0.236], FRAME);
    for (const x of [-0.09, 0.09])
      S.chip(head, [0.011, 0.13, 0.014], [s * 0.118 + x, 0.312, 0.236], FRAME);
    S.chip(head, [0.014, 0.018, 0.25], [s * 0.247, 0.34, 0.11], FRAME);
    S.chip(head, [0.05, 0.014, 0.016], [s * 0.225, 0.34, 0.232], FRAME);
  }
  S.chip(head, [0.06, 0.014, 0.018], [0, 0.325, 0.238], FRAME);
  S.box(head, [0.07, 0.1, 0.05], [0, 0.265, 0.222], SHADE);
  S.box(head, [0.115, 0.05, 0.07], [0, 0.222, 0.23], '#e8b790');

  // The smile gets wider with the heat, so it has its own bone. So do the red cheeks.
  const grin = S.joint([0, 0.125, 0.212], head);
  S.chip(grin, [0.2, 0.082, 0.014], [0, -0.004, 0], '#5b1a1c');
  S.chip(grin, [0.2, 0.046, 0.024], [0, 0.01, 0], '#fdfcf6', null, EYES);
  for (const s of [-1, 1]) {
    S.chip(grin, [0.07, 0.07, 0.014], [s * 0.112, 0.022, 0], '#5b1a1c', [0, 0, s * 0.5]);
    S.chip(grin, [0.066, 0.04, 0.024], [s * 0.112, 0.03, 0], '#fdfcf6', [0, 0, s * 0.5], EYES);
    S.chip(grin, [0.018, 0.085, 0.022], [s * 0.158, 0.062, 0], SHADE, [0, 0, s * -0.3]);
  }
  S.chip(grin, [0.12, 0.016, 0.022], [0, -0.052, 0], '#c4785f');
  const cheeks = S.joint([0, 0.225, 0.2], head);
  for (const s of [-1, 1])
    S.chip(cheeks, [0.07, 0.036, 0.026], [s * 0.18, 0, 0], '#f08f74', [0, 0, s * 0.2]);

  // The hair goes up and back from a high forehead in thick strands, a bit to one side. It is
  // short and darker at the sides.
  S.box(head, [0.47, 0.36, 0.1], [0, 0.37, -0.215], HAIR_LOW);
  S.box(head, [0.48, 0.11, 0.34], [0, 0.555, -0.05], HAIR[2]);
  for (const s of [-1, 1]) {
    S.box(head, [0.045, 0.2, 0.25], [s * 0.253, 0.43, -0.095], HAIR_LOW);
    S.box(head, [0.03, 0.09, 0.05], [s * 0.248, 0.36, 0.055], HAIR_LOW);
    S.box(head, [0.06, 0.13, 0.33], [s * 0.232, 0.56, -0.055], HAIR[2], [0.12, 0, s * 0.12]);
  }
  for (let i = 0; i < 7; i++) {
    const x = (i - 3) * 0.069;
    const side = Math.abs(i - 3) / 3;
    const y = 0.615 - side * side * 0.045 + (i % 2) * 0.008;
    // Each strand starts at the hairline and rises. The hairline goes back over the temples. The
    // back of the strand falls to the neck.
    S.box(
      head,
      [0.074, 0.075, 0.17],
      [x, y - 0.012 + side * 0.012, 0.135 - side * 0.045],
      HAIR[i % 2 ? 1 : 3],
      [0.55, x * 0.4, -x * 0.7],
    );
    S.box(head, [0.074, 0.085, 0.24], [x, y + 0.034, -0.03], HAIR[i % 2 ? 0 : 1], [0.03, 0, -x]);
    S.box(head, [0.076, 0.08, 0.2], [x, y - 0.03, -0.2], HAIR[i % 2 ? 2 : 0], [-0.7, 0, 0]);
  }
  head.scale.setScalar(1.05);

  const skin = S.finish(drawSheet);
  skin.shine(1, 1, 0);

  // The fog on the glasses.
  const lens = new PlaneGeometry(0.168, 0.124);
  const fogMat = new MeshBasicMaterial({
    color: '#e8f1f6',
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const fog = new Mesh(
    mergeParts(
      [-1, 1].map((s) => ({
        geometry: lens,
        matrix: new Matrix4().makeTranslation(s * 0.118, 0.312, 0.234),
      })),
    ),
    fogMat,
  );
  fog.raycast = () => undefined;
  fog.visible = false;
  head.add(fog);

  // The lights on the racks. Each rack has its own set, so they lean with it.
  const place = new Object3D();
  const color = new Color();
  const ledMat = new MeshBasicMaterial();
  const leds = racks.map((r) => {
    const m = new InstancedMesh(unitBox, ledMat, LEDS);
    for (let i = 0; i < LEDS; i++) {
      place.position.set(
        -0.15 + (i % LED_COLS) * 0.15,
        0.42 + Math.floor(i / LED_COLS) * 0.215,
        0.285,
      );
      place.scale.set(0.1, 0.075, 0.02);
      place.updateMatrix();
      m.setMatrixAt(i, place.matrix);
      m.setColorAt(i, color.set('#46e07c'));
    }
    r.add(m);
    return m;
  });

  const needles = new InstancedMesh(unitBox, new MeshBasicMaterial(), DIALS.length);
  board.add(needles);
  const dials = DIALS.map(() => ({ a: Math.PI, to: Math.PI, live: false }));

  const drops = new InstancedMesh(
    unitCyl,
    new MeshLambertMaterial({ color: '#58c4ff', emissive: '#1b5f93' }),
    DROPS,
  );
  drops.frustumCulled = false;
  drops.raycast = () => undefined;
  drops.visible = false;
  head.add(drops);

  const glowMat = new MeshBasicMaterial({
    map: glowTexture(),
    color: '#000000',
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const glow = new Mesh(new PlaneGeometry(3.4, 2.8), glowMat);
  glow.rotation.x = -Math.PI / 2;
  glow.position.set(0, 0.03, 0.1);
  S.root.add(glow);

  // The unseen boxes that a tap hits: the racks, the man, his card, and the dials. One big box
  // would also take the taps for the ones who stand behind him. The skeleton takes no taps.
  const unseen = new MeshBasicMaterial();
  const cardAt: Vec3 = [PLACE[0] + CARD[0], PLACE[1] + CARD[1], PLACE[2] + CARD[2]];
  const taps: readonly (readonly [Vec3, Vec3])[] = [
    [
      [0.62, 1.95, 0.5],
      [-0.22, 0.97, -0.62],
    ],
    [
      [0.62, 1.95, 0.5],
      [0.7, 0.97, -0.62],
    ],
    [
      [0.62, 1.75, 0.45],
      [PLACE[0], 0.87, PLACE[2]],
    ],
    [[0.85, 0.65, 0.2], cardAt],
    [
      [0.95, 1.15, 0.2],
      [-0.86, 0.75, 0.42],
    ],
  ];
  for (const [size, at] of taps) {
    const hit = new Mesh(unitBox, unseen);
    hit.scale.set(...size);
    hit.position.set(...at);
    hit.visible = false;
    S.root.add(hit);
  }

  const COOL = new Color('#46e07c');
  const WARM = new Color('#ffa32b');
  const HOT = new Color('#ff3b2a');
  const DULL = new Color('#6b7484');
  const LIVE = new Color('#ffffff');
  const REST = new Color('#7b808a');
  const heatColor = new Color();
  const goal = new Vector3();
  const pole = new Vector3();
  let heat = 0;
  let heatTo = 0;
  let known = false;
  let load = 0;
  let loadTo = 0;
  let loadKnown = false;
  // 0 to 1: how much the machines run. It is 0 while the load is not known.
  let run = 0;
  // The blink and the bounce run on their own clocks, so a new load does not make them jump.
  let blink = 0;
  let beat = 0;

  /** Turns the free hand. The angles are in the space of the trunk. */
  function turnHand(x: number, y: number, z: number): void {
    turn.copy(free.a.quaternion).multiply(free.b.quaternion).invert();
    free.hand.quaternion.multiplyQuaternions(turn, want.setFromEuler(angles.set(x, y, z)));
  }

  function moveMan(t: number): void {
    const hop = Math.abs(Math.sin(beat));
    const lift = run * hop * (0.012 + 0.03 * load);
    trunk.position.y = lift - 0.012 * run;
    trunk.rotation.z = Math.sin(t * 0.7) * 0.012;
    const hot = smooth((heat - 0.35) / 0.35);

    // The chin is up and the face is to the viewer. Now and then he looks at the card.
    const admire = smooth(Math.sin(t * 0.45) * 5 - 3.6) * (1 - hot * 0.7);
    head.rotation.set(
      -0.17 + Math.sin(beat * 2) * 0.012 * run,
      0.06 + Math.sin(t * 0.6) * 0.06 + admire * 0.35,
      Math.sin(t * 0.83) * 0.03 + admire * 0.05,
    );
    const wide = smooth(heat);
    grin.scale.set(1 + wide * 0.32, 1 + wide * 0.24, 1);
    cheeks.scale.set(0.95 + hot * 0.12, 0.7 + hot * 0.9, 1);

    // The card follows the bounce a little late.
    card.position.set(
      CARD[0],
      CARD[1] +
        Math.sin(t * 1.1) * 0.01 +
        run * Math.abs(Math.sin(beat - 0.5)) * (0.015 + 0.03 * load),
      CARD[2],
    );
    card.rotation.set(-0.22, -0.06 + Math.sin(t * 0.8) * 0.07, 0.05 + Math.sin(t * 1.1 + 1) * 0.02);
    goal.set(GRIP[0], GRIP[1], GRIP[2]);
    goal.applyEuler(card.rotation).add(card.position).sub(trunk.position);
    pole.set(0.5, -1, -0.25);
    reach(hold, goal, pole);

    // The free hand is open beside him. When it is hot, he fans himself, then tugs at his collar.
    const phase = t % TUG;
    const tug = hot * smooth((phase - 4.6) / 0.5) * (1 - smooth((phase - 7.3) / 0.5));
    const fan = hot - tug;
    const calm = 1 - hot;
    const flap = Math.sin(t * 13);
    const pull = Math.sin(t * 7);
    goal.set(
      -0.395 * calm - 0.39 * fan - (0.235 + pull * 0.02) * tug,
      1.03 * calm + 1.12 * fan + 0.845 * tug + Math.sin(t * 1.3) * 0.012,
      0.3 * calm + 0.31 * fan + (0.27 + pull * 0.025) * tug,
    );
    pole.set(-0.45 + 0.4 * tug, -1, -0.35 - 0.3 * tug);
    reach(free, goal, pole);
    turnHand(
      -0.55 * calm - 0.1 * fan - 0.2 * tug,
      0.25 * calm + (0.7 + flap * 0.55) * fan,
      0.42 * calm - (0.1 + flap * 0.12) * fan - 0.95 * tug,
    );
  }

  function update(dt: number, t: number): void {
    heat = MathUtils.damp(heat, heatTo, 2.5, dt);
    load = MathUtils.damp(load, loadTo, 2.5, dt);
    run = MathUtils.damp(run, loadKnown ? 1 : 0, 2.5, dt);
    if (!known) heatColor.copy(DULL);
    else if (heat < 0.5) heatColor.lerpColors(COOL, WARM, heat * 2);
    else heatColor.lerpColors(WARM, HOT, heat * 2 - 1);

    blink += dt * run * (0.7 + load * 7);
    beat += dt * run * (1.6 + load * 5);
    for (let n = 0; n < leds.length; n++) {
      const m = leds[n];
      if (!m) continue;
      for (let i = 0; i < LEDS; i++) {
        const on = Math.sin(blink * (1 + ((i * 7) % 5) * 0.23) + i * 2.1 + n) > -0.35;
        m.setColorAt(i, color.copy(heatColor).multiplyScalar(on ? 1 : 0.22));
      }
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    for (let i = 0; i < spins.length; i++) {
      const f = spins[i];
      if (f) f.rotation.z -= dt * run * (1 + load * 17);
    }
    glowMat.color.copy(heatColor).multiplyScalar(known ? 0.12 + heat * 0.6 : 0.04);

    moveMan(t);

    const steam = smooth((heat - 0.45) / 0.45);
    fog.visible = steam > 0.01;
    fogMat.opacity = steam * (0.42 + 0.1 * Math.sin(t * 1.7));

    const sweat = clamp01((heat - 0.35) / 0.5);
    drops.visible = sweat > 0;
    if (drops.visible) {
      place.rotation.set(0, 0, 0);
      for (let i = 0; i < DROPS; i++) {
        const f = (t * 0.5 + i * 0.37) % 1;
        const side = i % 2 ? 1 : -1;
        const size = sweat * Math.sin(Math.PI * f) ** 0.5;
        const inner = i % 3 === 0;
        place.position.set(
          side * (inner ? 0.16 : 0.215 + (i % 3) * 0.01),
          (inner ? 0.5 : 0.42) - f * f * (inner ? 0.1 : 0.34),
          0.23,
        );
        place.scale.set(0.024 * size + 1e-4, 0.065 * size + 1e-4, 0.024 * size + 1e-4);
        place.updateMatrix();
        drops.setMatrixAt(i, place.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
    }

    for (let i = 0; i < dials.length; i++) {
      const n = dials[i];
      const at = DIALS[i];
      if (!n || !at) continue;
      n.a = MathUtils.damp(n.a, n.to, 4, dt);
      const a = n.a + (n.live ? Math.sin(t * 5 + i * 2) * 0.02 : 0);
      place.position.set(at[0] - Math.sin(a) * 0.05, at[1] + Math.cos(a) * 0.05, 0.058);
      place.rotation.set(0, 0, a);
      place.scale.set(0.035, 0.17, 0.012);
      place.updateMatrix();
      needles.setMatrixAt(i, place.matrix);
      needles.setColorAt(i, n.live ? LIVE : REST);
    }
    needles.instanceMatrix.needsUpdate = true;
    if (needles.instanceColor) needles.instanceColor.needsUpdate = true;
  }
  update(0, 0);

  return {
    root: S.root,
    height: 2.1,
    update,
    // The first known value comes with no motion: before it, there was nothing to move from.
    setHeat(v) {
      heatTo = clamp01(v ?? 0);
      if (!known) heat = heatTo;
      known = v !== null;
    },
    setLoad(v) {
      loadTo = clamp01(v ?? 0);
      if (!loadKnown) load = loadTo;
      loadKnown = v !== null;
    },
    setDials(values) {
      dials.forEach((n, i) => {
        const share = values[i]?.share ?? null;
        const first = !n.live && share !== null;
        n.live = share !== null;
        n.to = share === null ? Math.PI : dialAngle(share);
        if (first) n.a = n.to;
      });
    },
    settle() {
      heat = heatTo;
      load = loadTo;
      run = loadKnown ? 1 : 0;
      for (const n of dials) n.a = n.to;
    },
  };
}

/** The turn of a needle: 0 is at the lower left, 1 at the lower right. */
function dialAngle(share: number): number {
  return (0.5 - clamp01(share)) * Math.PI * 1.5;
}
