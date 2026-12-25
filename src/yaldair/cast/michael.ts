// Michael: the baseball bodysuit, the hair, and a smile that never ends. He works on a laptop on
// an airline drinks trolley that lost a wheel.
import { type Vec3, clamp, clamp01, smooth } from '../../lib/box-kit';
import {
  ACT_TIMES,
  type Area,
  EYES,
  type Frame,
  LAMP,
  LEFT,
  type LeadModel,
  type Moment,
  type Pose,
  RIGHT,
  SCREEN,
  SIDES,
  buildRig,
  createLead,
  drift,
  floorGlow,
  pulse,
  ramp,
  ring,
  shop,
  signOf,
} from './lead-kit';

const SKIN = '#f3c19c';
const SHADE = '#dfa57f';
const HAIR = ['#3b2416', '#4a2d1b', '#593823'] as const;
const DARK = '#2e1b10';
const SUIT = '#d2d6dc';
const SUIT_LOW = '#c3c8d0';
const BLUE = '#1f55b5';
const MOUTH = '#5b1418';
const WHITE = '#f6f7f9';
const METAL = '#a9b1ba';

const FRAME: Frame = {
  hip: [0.1, 0.5],
  thigh: 0.205,
  shin: 0.205,
  waist: 0.585,
  neck: 0.95,
  shoulder: [0.295, 0.88, 0.01],
  upper: 0.235,
  fore: 0.225,
};
const BROW = 0.437;
const ANKLE = 0.1;
/** The hips are a bit lower than the straight legs, so the knees are never locked. */
const HIPS = 0.502;

// The free numbers of the pose.
const CUP = 0;
const HAMMER = 1;
const CRATE = 2;
const SHAKE = 3;

/** Where the hands type, and the top of the trolley. */
const KEYS: Vec3 = [-0.66, 0.665, 0.17];
const TROLLEY: Vec3 = [-0.84, 0, 0.02];
const CRATE_AT: Vec3 = [0.47, 0, 0.43];

const CHEST_ART: Area = [16, 16, 576, 432];
const WAIST_ART: Area = [86, 270, 436, 178];
const SCREEN_ART: Area = [620, 16, 380, 250];
const LOGO_ART: Area = [620, 290, 380, 110];

// The letters of the shirt as pen strokes: x to the right, y down, 10 units for a small letter.
// The page draws them itself, so they look the same on each device.
const PEN: Record<string, readonly [width: number, path: string]> = {
  L: [15, 'M14 -17 C12 -23 5 -21 5.5 -13 C6 -6 4 -1 0 -1 C1 -5 8 2 15 -2'],
  o: [11, 'M6 -10 C-1 -10 -1 0 4.5 0 C10 0 10 -9 5.5 -10 C6 -7 9 -7 11 -9'],
  s: [10, 'M0 -2 C4 -4 6 -8 6 -11 C6 -7 10 -5 8.5 -1.5 C7 1 2 0.5 1 -2 M8 -1 L10.5 -3'],
  A: [18, 'M0 -1 C1 2 5 -1 8 -7 C11 -13 13 -19 16 -21 L15.5 0 M4 -7.5 C8 -9 14 -8 18 -9'],
  n: [12, 'M0 -9 C2 -11 3.5 -9 2 0 C3 -7 6 -11 8 -9 C10 -7 5.5 1 12 -2'],
  g: [11, 'M8 -8 C4 -12 -1 -8 0 -4 C1 1 7 -1 8 -9 L6.5 5 C5 11 -1 10 0 6 C2 3 7 1 11 -3'],
  e: [9, 'M0 -4 C7 -4 8 -10 4 -10 C-1 -10 -1 0 4 0 C6.500 0 8 -2 9 -3'],
  l: [7.5, 'M0 -3 C6 -9 8 -19 5 -20 C1.500 -20 1 -6 2.500 -1.500 C3.500 1 6 -1 7.500 -3'],
};

function drawShirt(x: CanvasRenderingContext2D): void {
  const [ax, ay, aw, ah] = CHEST_ART;
  x.fillStyle = SUIT;
  x.fillRect(ax - 6, ay - 6, aw + 12, ah + 12);
  x.save();
  x.beginPath();
  x.rect(ax - 6, ay - 6, aw + 12, ah + 12);
  x.clip();
  x.translate(ax, ay);
  x.lineCap = 'round';
  x.lineJoin = 'round';
  // Two dark lines run from the collar down.
  x.strokeStyle = '#2a3040';
  x.lineWidth = 11;
  for (const s of [-1, 1]) {
    x.beginPath();
    x.moveTo(aw / 2 + s * 250, -8);
    x.bezierCurveTo(aw / 2 + s * 130, 24, aw / 2 + s * 92, 50, aw / 2 + s * 88, 150);
    x.lineTo(aw / 2 + s * 78, ah + 10);
    x.stroke();
  }
  x.translate(28, 190);
  x.rotate(-0.07);
  const scale = 4.55;
  x.transform(scale, 0, -0.22 * scale, scale * 1.18, 0, 0);
  // A pale edge keeps the letters clear of the lines.
  for (const [color, width] of [
    [SUIT, 6.4],
    [BLUE, 3.7],
  ] as const) {
    x.strokeStyle = color;
    x.fillStyle = color;
    x.lineWidth = width;
    let at = 0;
    for (const letter of 'Los Angeles') {
      const pen = PEN[letter];
      if (!pen) {
        at += 4;
        continue;
      }
      x.save();
      x.translate(at, 0);
      x.stroke(new Path2D(pen[1]));
      x.restore();
      at += pen[0] - 0.6;
    }
    // The tail goes back under the word and gets wide at its end.
    x.lineWidth = width - 2.7;
    const tail = new Path2D(
      'M112 -2 C114 6 106 10 92 10 C62 10 34 12 8 19 L12 14 L6 10 C36 5 64 6 92 6 C104 6 110 4 112 -2 Z',
    );
    x.fill(tail);
    x.stroke(tail);
  }
  x.restore();
}

function drawScreen(x: CanvasRenderingContext2D): void {
  const [ax, ay, aw, ah] = SCREEN_ART;
  x.fillStyle = '#0c2a55';
  x.fillRect(ax, ay, aw, ah);
  x.fillStyle = '#e9f4ff';
  x.fillRect(ax, ay, aw, 30);
  const rows = [0.62, 0.4, 0.75, 0.3, 0.55, 0.48];
  rows.forEach((w, i) => {
    x.fillStyle = i % 3 === 1 ? '#ffd45c' : '#7fd0ff';
    x.fillRect(ax + 26 + (i % 2) * 34, ay + 54 + i * 32, w * 290, 17);
  });
}

function drawLogo(x: CanvasRenderingContext2D): void {
  const [ax, ay, aw, ah] = LOGO_ART;
  x.fillStyle = '#e8ebef';
  x.fillRect(ax, ay, aw, ah);
  x.font = '900 italic 88px system-ui, sans-serif';
  x.textBaseline = 'middle';
  const w = x.measureText('Yald').width;
  const all = w + x.measureText('Air').width;
  const left = ax + (aw - all) / 2;
  x.fillStyle = '#1d3f86';
  x.fillText('Yald', left, ay + ah / 2 + 4);
  x.fillStyle = '#e8622c';
  x.fillText('Air', left + w, ay + ah / 2 + 4);
}

/** A fixed row of numbers from 0 to 1, so the hair is the same on each visit. */
function dice(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a * 16807) % 2147483647;
    return a / 2147483647;
  };
}

/** Michael. He stands on y = 0 and faces +z. His trolley is on his -x side. */
export function buildMichael(): LeadModel {
  const S = shop();
  const rig = buildRig(S, FRAME);
  const { hips, chest, breath, head } = rig;

  // The trunk.
  S.box(hips, [0.35, 0.13, 0.22], [0, 0.02, 0], SUIT_LOW);
  S.box(hips, [0.37, 0.055, 0.24], [0, 0.085, 0], BLUE);
  S.chip(hips, [0.085, 0.066, 0.02], [0, 0.085, 0.122], '#e4e8ee');
  S.chip(hips, [0.045, 0.03, 0.024], [0, 0.085, 0.123], BLUE);
  S.box(breath, [0.36, 0.17, 0.225], [0, -0.095, 0.005], SUIT);
  S.box(breath, [0.47, 0.215, 0.27], [0, 0.085, 0.015], SUIT);
  S.box(breath, [0.36, 0.05, 0.22], [0, 0.2, 0], SUIT);
  S.decal(breath, 0.47, 0.215, [0, 0.085, 0.152], [16, 16, 576, 263]);
  S.decal(breath, 0.36, 0.15, [0, -0.1, 0.119], WAIST_ART);
  S.box(chest, [0.25, 0.05, 0.23], [0, 0.375, 0.01], BLUE);
  S.box(chest, [0.17, 0.08, 0.16], [0, 0.38, 0], SHADE);

  for (const s of SIDES) {
    const k = signOf(s);
    const arm = rig.arms[s];
    S.box(arm.a, [0.15, 0.13, 0.175], [-k * 0.005, -0.035, 0], SUIT);
    S.box(arm.a, [0.125, 0.18, 0.14], [0, -0.13, 0], SUIT);
    S.box(arm.a, [0.133, 0.026, 0.148], [0, -0.185, 0], BLUE);
    S.box(arm.b, [0.118, 0.06, 0.13], [0, -0.005, 0], SUIT);
    S.box(arm.b, [0.128, 0.17, 0.138], [0, -0.115, 0], BLUE);
    S.box(arm.end, [0.085, 0.1, 0.13], [0, -0.045, 0], WHITE);
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * 0.033;
      S.box(
        arm.end,
        [0.045, 0.075, 0.027],
        [-k * 0.008, -0.125 + Math.abs(i - 1.4) * 0.008, z],
        WHITE,
      );
    }
    S.box(arm.end, [0.04, 0.085, 0.038], [-k * 0.012, -0.055, 0.082], WHITE, [-0.55, 0, 0]);

    const leg = rig.legs[s];
    S.box(leg.a, [0.168, 0.21, 0.19], [0, -0.09, 0], SUIT_LOW);
    S.box(leg.b, [0.142, 0.1, 0.16], [0, -0.035, 0], SUIT_LOW);
    S.box(leg.b, [0.15, 0.12, 0.165], [0, -0.135, 0], BLUE);
    S.box(leg.end, [0.145, 0.1, 0.2], [0, -0.05, 0.015], WHITE);
    S.box(leg.end, [0.155, 0.07, 0.12], [0, -0.065, 0.125], WHITE);
  }

  // The face. The front of the head is at z 0.21.
  S.box(head, [0.46, 0.29, 0.42], [0, 0.345, 0], SKIN);
  S.box(head, [0.43, 0.12, 0.415], [0, 0.15, 0.001], SKIN);
  for (const k of [-1, 1]) {
    S.box(head, [0.05, 0.12, 0.09], [k * 0.25, 0.25, 0.02], SKIN);
    // Round eyes: a wide block and a tall block.
    S.chip(head, [0.155, 0.1, 0.016], [k * 0.107, 0.315, 0.212], '#e6eaf0', null, EYES);
    S.chip(head, [0.115, 0.138, 0.016], [k * 0.107, 0.315, 0.212], '#e6eaf0', null, EYES);
    S.chip(head, [0.1, 0.045, 0.026], [k * 0.168, 0.205, 0.206], '#f6b08f', [0, 0, k * 0.3]);
  }
  S.box(head, [0.07, 0.12, 0.055], [0, 0.265, 0.222], '#efb48d');
  S.box(head, [0.105, 0.05, 0.075], [0, 0.215, 0.23], '#efb48d');
  S.chip(head, [0.3, 0.05, 0.012], [0, 0.165, 0.208], SHADE);
  // The upper half of the mouth stays: it goes up at both ends. The lower half moves with the jaw.
  S.chip(head, [0.2, 0.05, 0.022], [0, 0.118, 0.212], MOUTH);
  S.chip(head, [0.15, 0.036, 0.034], [0, 0.124, 0.212], '#f4f4f2', null, EYES);
  for (const k of [-1, 1]) {
    S.chip(head, [0.115, 0.022, 0.03], [k * 0.056, 0.176, 0.216], '#4a2d1b', [0, 0, k * -0.13]);
    S.chip(head, [0.05, 0.022, 0.026], [k * 0.128, 0.16, 0.214], '#4a2d1b', [0, 0, k * -0.55]);
    S.chip(head, [0.1, 0.062, 0.022], [k * 0.118, 0.127, 0.212], MOUTH, [0, 0, k * 0.36]);
    S.chip(
      head,
      [0.075, 0.034, 0.034],
      [k * 0.104, 0.134, 0.212],
      '#f4f4f2',
      [0, 0, k * 0.36],
      EYES,
    );
    S.chip(head, [0.026, 0.05, 0.026], [k * 0.171, 0.158, 0.21], '#b06a4f', [0, 0, k * -0.35]);
  }

  const jaw = S.joint([0, 0.1, 0], head);
  S.box(jaw, [0.4, 0.07, 0.405], [0, -0.03, 0.001], SHADE);
  S.box(jaw, [0.32, 0.07, 0.39], [0, -0.085, 0.004], SHADE);
  S.chip(jaw, [0.3, 0.036, 0.02], [0, -0.012, 0.211], MOUTH);
  S.chip(jaw, [0.25, 0.034, 0.02], [0, -0.042, 0.211], MOUTH);
  S.chip(jaw, [0.17, 0.026, 0.02], [0, -0.068, 0.211], MOUTH);
  S.chip(jaw, [0.17, 0.034, 0.028], [0, -0.044, 0.211], '#ee7c84');
  S.chip(jaw, [0.12, 0.022, 0.028], [0, -0.068, 0.211], '#ee7c84');
  S.chip(jaw, [0.14, 0.014, 0.034], [0, -0.088, 0.208], '#c9705f');

  const gaze = S.joint([0, 0, 0], head);
  for (const k of [-1, 1]) {
    const x = k * 0.103;
    S.chip(gaze, [0.078, 0.06, 0.012], [x, 0.312, 0.217], '#6b3c1c', null, EYES);
    S.chip(gaze, [0.056, 0.084, 0.012], [x, 0.312, 0.217], '#6b3c1c', null, EYES);
    S.chip(gaze, [0.04, 0.046, 0.012], [x, 0.312, 0.22], '#120a06', null, EYES);
    S.chip(gaze, [0.022, 0.024, 0.012], [x - 0.016, 0.33, 0.223], '#ffffff', null, EYES);
  }
  const lids = S.joint([0, 0.386, 0], head);
  const lashes = S.joint([0, 0.389, 0], head);
  const brows = S.joint([0, BROW, 0], head);
  for (const k of [-1, 1]) {
    S.chip(lids, [0.158, 0.145, 0.036], [k * 0.107, -0.0725, 0.214], SKIN);
    S.chip(lashes, [0.13, 0.018, 0.044], [k * 0.107, 0, 0.21], DARK);
    S.box(brows, [0.11, 0.034, 0.034], [k * 0.085, 0.004, 0.214], DARK, [0, 0, k * 0.2]);
    S.box(brows, [0.07, 0.028, 0.034], [k * 0.165, 0.004, 0.212], DARK, [0, 0, k * -0.32]);
  }

  // The hair: a dark cap with many small blocks around it.
  const mop = S.joint([0, 0.42, -0.02], head);
  S.box(mop, [0.5, 0.15, 0.4], [0, 0.1, -0.02], HAIR[0]);
  S.box(mop, [0.52, 0.32, 0.27], [0, -0.05, -0.1], HAIR[0]);
  const roll = dice(4711);
  // Rings from the ears up to the crown. A ring is open at the face until it is above it.
  const rings: readonly [y: number, rx: number, rz: number, n: number, open: number][] = [
    [-0.17, 0.27, 0.24, 11, 1.85],
    [-0.09, 0.305, 0.265, 13, 1.7],
    [-0.01, 0.325, 0.28, 15, 1.5],
    [0.07, 0.325, 0.28, 16, 1.12],
    [0.135, 0.3, 0.27, 19, 0],
    [0.195, 0.22, 0.2, 13, 0],
    [0.23, 0.1, 0.1, 6, 0],
  ];
  for (const [y, rx, rz, n, open] of rings) {
    for (let i = 0; i < n; i++) {
      const a = open + ((2 * Math.PI - 2 * open) * i) / (open ? n - 1 : n);
      const out = (roll() - 0.5) * 0.045;
      const front = Math.max(0, Math.cos(a));
      const w = 0.09 + roll() * 0.045;
      const turn = (): number => (roll() - 0.5) * 0.9;
      S.box(
        mop,
        [w, 0.085 + roll() * 0.05, w],
        [
          Math.sin(a) * (rx + out),
          y + (roll() - 0.5) * 0.04 + front * 0.012,
          Math.cos(a) * (rz + out) - front * 0.05,
        ],
        HAIR[Math.floor(roll() * HAIR.length)] ?? HAIR[0],
        [turn(), turn(), turn()],
      );
    }
  }

  // The tools: a paper cup for the floor, a hammer, and a crate to hit.
  const cup = S.joint([0, -0.13, 0.02], rig.arms[RIGHT].end);
  S.cyl(cup, 0.05, 0.1, [0, 0, 0.05], '#f4f1ea', [Math.PI / 2, 0, 0]);
  S.disc(cup, 0.052, 0.04, [0, 0, 0.05], '#e8622c', [Math.PI / 2, 0, 0]);
  S.disc(cup, 0.042, 0.01, [0, 0, 0.1], '#8a8378', [Math.PI / 2, 0, 0]);
  const hammer = S.joint([0, -0.08, 0], rig.arms[RIGHT].end);
  S.box(hammer, [0.034, 0.034, 0.36], [0, 0, 0.13], '#a8713f');
  S.box(hammer, [0.075, 0.17, 0.085], [0, -0.01, 0.3], '#5d666f');
  const crate = S.joint([...CRATE_AT]);
  S.box(crate, [0.3, 0.24, 0.26], [0, 0.13, 0], '#b98a55');
  for (const y of [0.045, 0.215]) S.box(crate, [0.33, 0.05, 0.29], [0, y, 0], '#d3a468');
  for (const k of [-1, 1]) S.box(crate, [0.045, 0.2, 0.29], [k * 0.145, 0.13, 0], '#c4955c');
  const nail = S.joint([CRATE_AT[0], 0.24, CRATE_AT[2]]);
  S.cyl(nail, 0.012, 0.1, [0, 0.04, 0], '#8c959e');
  S.cyl(nail, 0.03, 0.014, [0, 0.092, 0], '#aab3bb');

  // The trolley. One wheel is gone, and a bag of peanuts holds that corner.
  const cart = S.joint([...TROLLEY]);
  S.box(cart, [0.4, 0.46, 0.4], [0, 0.32, 0], METAL);
  S.box(cart, [0.43, 0.035, 0.43], [0, 0.565, 0], '#c9d0d7');
  S.box(cart, [0.43, 0.05, 0.43], [0, 0.095, 0], '#7c8590');
  S.chip(cart, [0.36, 0.27, 0.012], [0, 0.26, 0.202], '#bcc4cc');
  S.chip(cart, [0.012, 0.26, 0.016], [0.0, 0.26, 0.203], '#6d7680');
  S.chip(cart, [0.03, 0.075, 0.03], [0.04, 0.27, 0.21], '#e8622c');
  S.decal(cart, 0.37, 0.107, [0, 0.47, 0.203], LOGO_ART);
  S.chip(cart, [0.012, 0.05, 0.4], [0.2, 0.42, 0], BLUE);
  for (const [x, z] of [
    [0.15, 0.15],
    [0.15, -0.15],
    [-0.15, -0.15],
  ] as const)
    S.cyl(cart, 0.04, 0.04, [x, 0.04, z], '#2b2f35', [0, 0, Math.PI / 2]);
  S.box(cart, [0.13, 0.06, 0.11], [-0.15, 0.035, 0.15], '#c9483a', [0, 0.4, 0]);

  // The laptop turns half to the viewer and half to him.
  const desk = S.joint([0.04, 0.585, 0.03], cart);
  desk.rotation.y = 0.62;
  S.box(desk, [0.34, 0.02, 0.22], [0, 0.012, 0.03], '#39404a');
  S.chip(desk, [0.29, 0.008, 0.11], [0, 0.024, 0.01], '#161a20');
  S.box(desk, [0.34, 0.23, 0.016], [0, 0.13, -0.115], '#39404a', [-0.28, 0, 0]);
  S.decal(desk, 0.315, 0.205, [0, 0.133, -0.1055], SCREEN_ART, [-0.28, 0, 0], SCREEN);
  // The stacked cups, a bit out of line.
  for (let i = 0; i < 5; i++)
    S.cyl(
      cart,
      0.035 + (i % 2) * 0.004,
      0.036,
      [-0.165 + i * 0.004, 0.6 + i * 0.036, 0.155],
      i % 2 ? '#dcd8cf' : WHITE,
    );
  // The red lamp for help.
  S.box(cart, [0.075, 0.03, 0.075], [-0.15, 0.595, -0.13], '#3c434c');
  S.cyl(cart, 0.03, 0.2, [-0.15, 0.69, -0.13], '#7c8590');
  S.chip(cart, [0.095, 0.085, 0.095], [-0.15, 0.82, -0.13], '#ff2a1f', null, LAMP);

  const skin = S.finish((x) => {
    drawShirt(x);
    drawScreen(x);
    drawLogo(x);
  });
  skin.glow([-0.62, 0.8, 0.2], '#6fc3ff', 0.9);
  const pool = floorGlow(1.7, 1.2, [-0.45, 0.015, 0.45], '#3f8fe0');
  S.root.add(pool);

  return createLead({
    shop: S,
    rig,
    frame: FRAME,
    skin,
    height: 1.66,
    states: { working, building, waiting, limit, tuning, stopped, finished },
    acts: { step, task, batch, restart },
    springs: { body: [17, 0.62], head: [15, 0.5], hands: [34, 0.72], extras: [26, 0.62] },
    blinks: [1.8, 4.8],
    breath: 3.1,
    hit: { size: [1.5, 1.7, 0.8], at: [-0.35, 0.85, 0.05] },
    glows: [pool],
    after(face, extra, m) {
      jaw.scale.set(1, 1 + 0.34 * face.jaw, 1);
      // An open lid goes into the head, so it leaves no line above the eye.
      lids.scale.set(1, Math.max(0.001, face.lid), 1);
      lids.position.z = face.lid > 0.02 ? 0 : -0.06;
      lashes.position.y = 0.389 - 0.143 * face.lid;
      brows.position.y = BROW + face.brow * 0.016;
      gaze.position.set(face.gx * 0.028, face.gy * 0.02, 0);
      const show = (i: number): number => Math.max(0.001, extra(i));
      cup.scale.setScalar(show(CUP));
      hammer.scale.setScalar(show(HAMMER));
      crate.scale.setScalar(show(CRATE));
      const hits = strokes(m.s);
      crate.scale.y *= 1 - 0.12 * Math.max(0, hits.shock);
      nail.scale.setScalar(show(CRATE));
      nail.position.y = 0.24 - 0.07 * hits.nail;
      const shake = extra(SHAKE);
      cart.position.y = Math.abs(shake) * 0.05;
      cart.rotation.set(0, 0, 0.03 + shake * 0.09);
    },
    light(state, act, s) {
      if (act === 'restart') return { eyes: 1, screen: s > 0.35 && s < 1.9 ? 0 : flicker(s - 1.9) };
      const on = { working: 1, building: 0.8, waiting: 0.55, limit: 0.12, tuning: 0.7 } as const;
      return {
        eyes: 1,
        screen: state in on ? on[state as keyof typeof on] : state === 'finished' ? 0.6 : 0,
      };
    },
    spin: (act, s) => (act === 'batch' ? smooth((s - 1.35) / 0.62) : 0),
  });
}

/** A screen that comes on: two flashes, then it stays. */
const flicker = (s: number): number =>
  s < 0 ? 1 : (s > 0.08 && s < 0.16) || (s > 0.26 && s < 0.4) ? 0.1 : 1;

// ---------------------------------------------------------------------------------------------
// The poses.

/** Hands on the hips, chest out, chin up. Each pose starts from this one. */
function stand(p: Pose, m: Moment): void {
  const sway = drift(m.t, 0.9);
  p.hips(sway * 0.018, HIPS - 0.004 * Math.abs(sway), 0, 0, 0, -sway * 0.02);
  p.chest(-0.1, sway * 0.03, sway * 0.035);
  p.head(-0.16 + 0.02 * drift(m.t, 1.3), 0.05 * drift(m.t, 0.53), 0.05 * drift(m.t, 0.7));
  p.face(0.25 + 0.12 * drift(m.t, 2.1), 0, 0.5, 0, 0);
  for (const s of SIDES) {
    const k = signOf(s);
    p.arm(s, k * 0.262, 0.625, 0.07, k, 0.1, -0.35, 0.15, 0, k * 0.55);
    p.leg(s, k * 0.155, ANKLE, 0, k * 0.32);
  }
  for (let i = 0; i < 4; i++) p.extra(i, 0);
}

function working(p: Pose, m: Moment): void {
  stand(p, m);
  const { s, pace, beat } = m;
  // He looks at the viewer for a third of the time. Sometimes he stops, proud of his work.
  const viewer = pulse(s / 6.4, 0.55, 0.9, 0.07);
  const proud = pulse(s / 21, 0.74, 0.86, 0.02);
  const busy = 1 - proud;
  const both = smooth((pace - 0.45) / 0.2) * busy;
  const hit = smooth(pace * 8) * (0.7 + 0.5 * pace);
  const tapL = Math.max(0, Math.sin(beat * Math.PI * 2)) * hit;
  const tapR = Math.max(0, -Math.sin(beat * Math.PI * 2 + 0.4)) * hit;
  const turn = busy * (0.28 + 0.72 * both);
  p.hips(
    -0.03 * busy - 0.1 * both,
    HIPS - 0.02 * both,
    0.02 * both,
    0.04 * both,
    -0.5 * turn,
    0.02,
  );
  p.chest(-0.08 + 0.16 * both, -0.52 * turn, 0.05 * busy + 0.012 * (tapL - tapR));
  // The eyes do the rest of the way, so his face never turns away from the viewer.
  const down = 0.06 * busy;
  p.head(
    -0.16 * viewer + (1 - viewer) * down + 0.05 * tapL * (1 - viewer),
    (1 - viewer) * (-0.42 + 0.8 * both) * busy +
      viewer * 0.92 * turn +
      0.12 * viewer * drift(s, 0.7),
    (1 - viewer) * 0.06 - viewer * 0.08 * busy,
  );
  p.face(
    0.2 + 0.55 * viewer * busy + 0.4 * proud,
    0,
    viewer > 0.5 ? 0.9 : 0.35,
    -0.9 * (1 - viewer) * busy,
    -0.5 * (1 - viewer) * busy,
  );
  if (busy > 0) {
    const k = busy;
    const near = (a: number, b: number): number => a + (b - a) * k;
    p.arm(
      LEFT,
      near(-0.262, KEYS[0] - 0.02),
      near(0.625, KEYS[1] + 0.05 + 0.05 * tapL),
      near(0.07, KEYS[2] - 0.02),
      -1,
      near(0.1, 0.2),
      near(-0.35, -0.8),
      near(0.15, 0.25 + 0.3 * tapL),
      0,
      near(-0.55, 0),
      k,
    );
  }
  if (both > 0) {
    const k = both;
    const near = (a: number, b: number): number => a + (b - a) * k;
    p.arm(
      RIGHT,
      near(0.262, KEYS[0] + 0.14),
      near(0.625, KEYS[1] + 0.05 + 0.05 * tapR),
      near(0.07, KEYS[2] + 0.12),
      near(1, 0.8),
      near(0.1, -0.2),
      near(-0.35, -0.7),
      near(0.15, 0.25 + 0.3 * tapR),
      0,
      near(0.55, 0),
      k,
    );
  }
  p.extra(SHAKE, 0.05 * (tapL - tapR) * pace);
}

/** The strokes of the hammer: how high the arm is, the shock of the hit, and how deep the nail is. */
function strokes(s: number): { lift: number; shock: number; nail: number } {
  const beat = 0.95;
  const n = Math.floor(s / beat);
  const u = s / beat - n;
  const lift = u < 0.62 ? smooth(u / 0.55) : 1 - ((u - 0.62) / 0.16) ** 2;
  const since = u >= 0.78 ? (u - 0.78) * beat : (u + 0.22) * beat;
  const done = (n % 4) + (u >= 0.78 ? 1 : 0);
  // After the fourth hit a new nail comes up while the arm is high.
  const nail = done >= 4 ? 1 : done / 4 + (n % 4 === 0 && n > 0 ? 1 - smooth(u / 0.3) : 0);
  return { lift: Math.max(0, lift), shock: ring(since, 30, 9), nail };
}

function building(p: Pose, m: Moment): void {
  stand(p, m);
  const { lift, shock } = strokes(m.s);
  p.hips(0.06, HIPS - 0.07 + 0.05 * lift, 0, 0.05, 0.22, 0);
  p.chest(0.2 - 0.3 * lift + 0.05 * shock, 0.12 + 0.12 * lift, -0.1 + 0.12 * lift);
  p.head(
    0.0 - 0.18 * lift + 0.08 * shock,
    -0.12 - 0.35 * lift * pulse(m.s / 7.6, 0.5, 0.95, 0.05),
    -0.08 + 0.1 * lift,
  );
  p.face(0.2 + 0.6 * lift, 0, 0.3 + 0.6 * lift, 0.7 * (1 - lift), -0.8 + 1.2 * lift);
  p.arm(
    RIGHT,
    0.47 + 0.07 * lift,
    0.4 + 0.64 * lift,
    0.12 + 0.03 * lift,
    0.45,
    -0.2,
    -1,
    0.4 - 0.4 * lift,
    1.6 * lift,
    0,
    1,
  );
  p.leg(RIGHT, 0.22, ANKLE, 0.02, 0.5);
  p.leg(LEFT, -0.17, ANKLE, 0, -0.2);
  p.extra(HAMMER, 1).extra(CRATE, 1);
}

function waiting(p: Pose, m: Moment): void {
  stand(p, m);
  const { s } = m;
  const tap = pulse(s * 1.7, 0.05, 0.4, 0.14) * pulse(s / 7, 0.02, 0.86, 0.03);
  p.hips(-0.035, HIPS - 0.006, 0, 0, -0.05, 0.03);
  p.chest(-0.12, 0.02, 0.03);
  p.head(-0.5 + 0.06 * drift(s, 0.8), 0.42 * drift(s, 0.55), 0.1 * drift(s, 0.4) + 0.05);
  p.face(0.08, 0, 0.8, 0.5 * drift(s, 0.9), 0.7);
  p.leg(RIGHT, 0.2, ANKLE, 0.06, 0.45, -0.45 * tap);
}

function limit(p: Pose, m: Moment): void {
  stand(p, m);
  const { s, yaw, pitch } = m;
  const sway = drift(m.t, 0.7);
  // Now and then he turns the cup over. It is still empty.
  const check = pulse(s / 6.5, 0.42, 0.72, 0.07);
  const turn = clamp(yaw * 0.3, -0.4, 0.4);
  p.hips(0, 0.12, -0.08, -0.12, turn, 0);
  p.chest(-0.02 + 0.06 * check, turn * 0.2, 0.03 * sway);
  p.head(
    (1 - check) * (-0.12 + pitch * 0.5) + check * 0.12,
    (1 - check) * (clamp(yaw, -0.95, 0.95) - turn * 1.2) + check * 0.3,
    0.07 * sway + 0.08,
  );
  p.face(0.12 + 0.3 * check, 0.12, 0.6, (1 - check) * 0.5 * yaw, -0.6 * check);
  const c = Math.cos(turn);
  const w = Math.sin(turn);
  for (const side of SIDES) {
    const k = signOf(side);
    const x = k * 0.21;
    const z = 0.27;
    p.leg(
      side,
      x * c + z * w,
      0.09,
      z * c - x * w,
      k * 0.35 + turn,
      -1.25 + 0.1 * drift(s + side, 1.9),
      turn + k * 0.3,
    );
  }
  p.arm(LEFT, -0.33, 0.62, -0.1, -1, 0.1, -0.7, -0.4, 0, 0, 0);
  p.arm(
    RIGHT,
    0.27,
    0.84 + 0.08 * check,
    0.3,
    1,
    -0.5,
    -0.4,
    0.25 + 0.1 * check,
    0,
    0.1 - 2.3 * check + 0.12 * check * Math.sin(s * 17),
  );
  p.extra(CUP, 1);
}

function tuning(p: Pose, m: Moment): void {
  stand(p, m);
  // One slow swing of a bat that is not there: ready, swing, and a long look after the ball.
  const u = (m.s / 4.6) % 1;
  const swing = ramp(u, 0.3, 0.5) - ramp(u, 0.86, 1);
  const load = ramp(u, 0.12, 0.27) - ramp(u, 0.3, 0.4);
  const watch = ramp(u, 0.46, 0.56) - ramp(u, 0.84, 0.95);
  const wag = Math.sin(m.s * 7) * (1 - swing) * 0.02;
  p.hips(
    0.06 - 0.12 * swing + 0.04 * load,
    HIPS - 0.05,
    0,
    0.02,
    0.35 - 0.75 * swing + 0.15 * load,
    0,
  );
  p.chest(0.02 - 0.12 * watch, 0.35 - 0.85 * swing + 0.2 * load, 0.06 * swing);
  p.head(
    -0.05 - 0.34 * watch,
    -0.85 + 1.3 * swing + 0.05 * watch - 0.5 * watch - 0.3 * load,
    -0.05,
  );
  p.face(0.2 + 0.7 * watch, 0, 0.3 + 0.7 * watch, -0.3 * (1 - watch), 0.3 * watch);
  // The two hands stay one above the other on the grip.
  const hx = 0.2 - 0.42 * swing + 0.05 * load;
  const hy = 0.86 + 0.08 * load - 0.12 * Math.sin(Math.PI * swing) + 0.12 * swing + wag;
  const hz = 0.25 + 0.06 * Math.sin(Math.PI * swing);
  p.arm(LEFT, hx - 0.04, hy - 0.045, hz, -0.8, -0.6, 0.1, 0.1, 0, -0.2);
  p.arm(RIGHT, hx + 0.035, hy + 0.045, hz, 0.8, -0.6, 0.1, 0.1, 0, 0.2);
  p.leg(
    LEFT,
    -0.23 - 0.05 * swing,
    ANKLE + 0.07 * Math.sin(Math.PI * clamp01(load)),
    0.03,
    -0.55 * swing - 0.1,
  );
  p.leg(RIGHT, 0.22, ANKLE, 0, 0.35 - 0.3 * swing);
}

function stopped(p: Pose, m: Moment): void {
  stand(p, m);
  const wave = Math.sin(m.s * 3.4);
  p.hips(0.03, HIPS + 0.008, 0, 0, 0, 0.03 * wave);
  p.chest(-0.08, 0, 0.09 + 0.05 * wave);
  p.head(-0.2, 0.06 * wave, 0.07 * wave + 0.03);
  p.face(0.5 + 0.3 * wave, 0, 1);
  p.arm(RIGHT, 0.6 + 0.09 * wave, 1.24 - 0.05 * wave, 0.1, 1, -0.4, 0, 0, 0, 0.12 - 0.3 * wave, 1);
}

function finished(p: Pose, m: Moment): void {
  stand(p, m);
  const { s } = m;
  const bob = Math.sin(s * 2.6);
  // He leans on the trolley as in a deck chair, with one leg over the other.
  p.hips(-0.03, 0.115, 0.16, -0.62, 0.72, 0);
  p.chest(-0.12, 0.05, 0.04 * drift(s, 0.8));
  p.head(0.36 + 0.04 * drift(s, 0.9), -0.42 + 0.08 * drift(s, 0.4), 0.12 + 0.05 * drift(s, 0.7));
  p.face(0.45 + 0.2 * drift(s, 1.7), 0.62 * pulse(s / 9, 0.1, 0.7, 0.04), 0.7);
  for (const side of SIDES) {
    const k = signOf(side);
    p.arm(side, k * 0.17, 1.13, -0.19, k, 0.35, -0.1, -0.2, 0, k * 1.0);
  }
  p.leg(LEFT, 0.25, 0.1, 0.48, 0.72, -0.1, 0.72);
  p.leg(RIGHT, 0.38, 0.36, 0.43, 0.72, -0.85 + 0.16 * bob, 0.72 + 0.1 * bob);
}

/** A stamp and a slap on the trolley. The bag comes out at the hit. */
function step(p: Pose, m: Moment): void {
  const { s } = m;
  stand(p, m);
  const { hit } = ACT_TIMES.step;
  const up = ramp(s, 0, 0.26) - (s > 0.3 ? clamp01((s - 0.3) / 0.11) ** 2 : 0);
  const after = s - hit;
  const shock = ring(after, 32, 8);
  p.hips(0.03 * up, HIPS + 0.03 * up - 0.05 * Math.max(0, shock), 0, 0, -0.12, 0.08 * up);
  p.chest(-0.12 - 0.08 * up, -0.2, 0.14 * up - 0.08);
  p.head(-0.16 + 0.1 * shock, -0.1, -0.1 + 0.1 * up);
  p.face(0.4 + 0.6 * smooth(after / 0.1), 0, 1);
  p.arm(LEFT, -0.62 + 0.1 * up, 0.66 + 0.5 * up, 0.16, -1, 0.5, -0.4, 0.2, 0, 1.0 - 0.9 * up, 1);
  p.leg(RIGHT, 0.2, ANKLE + 0.2 * up, 0.07 + 0.06 * up, 0.35);
  p.extra(SHAKE, after > 0 ? shock : 0);
}

/** A jump with both fists up, a hard landing, and a finger at the bag. */
function task(p: Pose, m: Moment): void {
  const { s } = m;
  stand(p, m);
  const { hit } = ACT_TIMES.task;
  const crouch = ramp(s, 0, 0.2) - ramp(s, 0.24, 0.34);
  const air = clamp01((s - 0.3) / (hit - 0.3));
  const high = 4 * air * (1 - air);
  const after = s - hit;
  const shock = ring(after, 24, 6);
  const land = after > 0 ? Math.max(0, shock) : 0;
  const up = ramp(s, 0.2, 0.36) - ramp(s, hit - 0.1, hit + 0.08);
  const show = ramp(s, hit + 0.06, hit + 0.26);
  p.hips(0, HIPS - 0.13 * crouch + 0.34 * high - 0.12 * land, 0, 0.12 * crouch, 0, 0);
  p.chest(0.2 * crouch - 0.18 * up + 0.14 * land - 0.05, -0.25 * show, -0.1 * show);
  p.head(-0.2 + 0.2 * crouch - 0.1 * up + 0.15 * land, -0.35 * show, -0.08 * show);
  p.face(0.4 + 0.6 * up + 0.5 * show, 0, 1);
  const mix = (a: number, b: number, c: number): number => a + (b - a) * up + (c - a) * show;
  p.arm(
    LEFT,
    mix(-0.36, -0.53, -0.6),
    mix(0.58, 1.2, 0.74),
    mix(0.05, 0.06, 0.32),
    -1,
    0.1,
    -0.3,
    0.1 * up,
    0,
    -0.1,
  );
  p.arm(
    RIGHT,
    mix(0.36, 0.53, 0.262),
    mix(0.58, 1.2, 0.625),
    mix(0.05, 0.06, 0.07),
    1,
    0.1,
    -0.3,
    0.1,
    0,
    0.1 + 0.45 * show,
  );
  for (const side of SIDES) {
    const k = signOf(side);
    p.leg(side, k * (0.17 + 0.07 * high), ANKLE + 0.32 * high, -0.06 * high, k * 0.35, 0.5 * high);
  }
  p.extra(SHAKE, after > 0 ? shock * 1.5 : 0);
}

/** Four beats of a dance, one full turn, and both arms up. */
function batch(p: Pose, m: Moment): void {
  const { s } = m;
  stand(p, m);
  const beat = s / 0.36;
  const side = Math.sin((beat * Math.PI) / 1);
  const dance = 1 - ramp(s, 1.25, 1.4);
  const spin = ramp(s, 1.28, 1.42) - ramp(s, 1.85, 2.0);
  const win = ramp(s, 1.9, ACT_TIMES.batch.hit);
  const bounce = Math.abs(Math.cos(beat * Math.PI));
  p.hips(
    0.075 * side * dance,
    HIPS - 0.05 * bounce * dance + 0.03 * spin - 0.03 * win,
    0,
    0,
    0,
    0.13 * side * dance,
  );
  p.chest(-0.08 - 0.1 * win, 0.2 * side * dance, -0.2 * side * dance);
  p.head(-0.18 - 0.08 * win, 0.1 * side * dance, 0.18 * side * dance);
  p.face(0.7 + 0.3 * side, 0, 1);
  for (const at of SIDES) {
    const k = signOf(at);
    // One arm points up while the other one points down, and they change on each beat.
    const up = smooth(0.5 + 0.8 * side * k);
    const x = k * (0.42 - 0.02 * up) * dance + k * 0.14 * spin + k * 0.47 * win;
    const y = (0.62 + 0.62 * up) * dance + 0.8 * spin + 1.2 * win;
    p.arm(
      at,
      x,
      y,
      0.12 * dance + 0.26 * spin + 0.05 * win,
      k,
      -0.3 + 0.2 * win,
      -0.4,
      0.1,
      0,
      k * 0.1,
    );
    p.leg(
      at,
      k * (0.17 + 0.06 * win),
      ANKLE + 0.07 * dance * Math.max(0, -side * k) + 0.02 * spin,
      0,
      k * 0.35,
    );
  }
}

/** He goes out like a machine, hangs there, and starts again. */
function restart(p: Pose, m: Moment): void {
  const { s } = m;
  const boot = ACT_TIMES.restart.hit;
  const off = ramp(s, 0.05, 0.6) - ramp(s, boot, boot + 0.16);
  const jolt = ring(s - boot, 38, 5);
  stand(p, m);
  const hang = off * 0.03 * Math.sin(s * 2.2);
  p.hips(hang, HIPS - 0.055 * off, 0, 0.1 * off, 0, 0);
  p.chest(-0.1 + 0.24 * off, 0.05 * jolt, hang);
  p.head(-0.16 + 0.12 * off - 0.12 * jolt, 0.1 * jolt, 0.42 * off + 0.12 * jolt);
  p.face(0.2 + 0.5 * (s > boot ? 1 : 0), off, 1 - off);
  if (off > 0)
    for (const side of SIDES) {
      const k = signOf(side);
      const near = (a: number, b: number): number => a + (b - a) * off;
      p.arm(
        side,
        near(k * 0.262, k * 0.3),
        near(0.625, 0.45),
        near(0.07, 0.2 + hang),
        k,
        near(0.1, 0),
        near(-0.35, -1),
        0.1,
        0,
        near(k * 0.55, 0),
      );
    }
}
