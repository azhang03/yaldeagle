// The poses of the dead staff. Each function builds one body around the origin of its group,
// on y = 0, for a viewer at +z.
import type { Object3D } from 'three';
import type { DeadName } from '../scene/layout';
import {
  type DeadKit,
  type Figure,
  HEAD,
  type Look,
  crosses,
  dice,
  fan,
  face,
  figure,
  legs,
  spring,
  turned,
} from './dead-kit';
import type { DeadText } from './dead-text';

type Build = (k: DeadKit, g: Object3D, text: DeadText) => void;

const PAPER = '#ffffff';
const BLACK = '#000000';

/** Lies on the back with the head away from the viewer. */
const ON_BACK = [-90, 0, 0] as const;

/** A cap with its peak. */
function cap(k: DeadKit, head: Object3D, c: string, back = false): void {
  k.box([HEAD + 0.05, 0.12, 0.46], [0, HEAD + 0.06, 0], c, head);
  k.box([HEAD * 0.85, 0.035, 0.2], [0, HEAD + 0.015, back ? -0.31 : 0.31], c, head);
}

/** The broken window, 0.15 behind the place: a dark hole, cracks, and glass teeth. */
function brokenWindow(k: DeadKit, g: Object3D, seed: number): void {
  const roll = dice(seed);
  const wall = k.sub([0, 0.98, -0.135], null, g);
  const n = 13;
  const rim: [number, number][] = [];
  const hole: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = ((i + roll(-0.22, 0.22)) / n) * Math.PI * 2;
    const long = i % 2 ? 1 : 0.76;
    const x = Math.cos(a) * 0.62 * long;
    const y = Math.max(-0.51, Math.sin(a) * 0.6 * long);
    hole.push([x, y]);
    rim.push([x * 1.13, Math.max(-0.53, y * 1.13)]);
  }
  k.geo(fan(rim), [0, 0, 0], '#d8e4ea', wall);
  k.geo(fan(hole), [0, 0, 0.008], BLACK, wall);
  // Cracks run out of the corners of the hole.
  for (let i = 1; i < n; i += 2) {
    const p = hole[i];
    if (!p || p[1] < -0.4) continue;
    const a = Math.atan2(p[1], p[0]);
    const long = roll(0.16, 0.3);
    const far = Math.hypot(p[0], p[1]) + long / 2;
    k.plate(long, 0.018, [Math.cos(a) * far, Math.sin(a) * far, 0.012], '#c8d4da', wall, [
      0,
      0,
      (a * 180) / Math.PI,
    ]);
  }
  // Teeth of glass point into the hole.
  for (let i = 0; i < n; i += 2) {
    const p = hole[i];
    if (!p) continue;
    const a = Math.atan2(p[1], p[0]);
    const t = roll(0.12, 0.2);
    const s = Math.sin(a);
    const c = Math.cos(a);
    k.geo(
      fan(
        [
          [p[0] * 1.08 - s * 0.07, p[1] * 1.08 + c * 0.07],
          [p[0] - c * t, p[1] - s * t],
          [p[0] * 1.08 + s * 0.07, p[1] * 1.08 - c * 0.07],
        ],
        [p[0], p[1]],
      ),
      [0, 0, 0.02],
      '#eef4f7',
      wall,
    );
  }
  // The broken frame: the sill holds, and two pieces hang loose.
  k.box([1.3, 0.05, 0.12], [0, -0.53, 0.04], '#4a525a', wall);
  k.box([0.05, 0.42, 0.06], [-0.66, 0.42, 0.03], '#4a525a', wall, [0, 0, 14]);
  k.box([0.05, 0.3, 0.06], [0.68, -0.26, 0.03], '#4a525a', wall, [0, 0, -9]);
  // Glass on the floor.
  for (let i = 0; i < 5; i++) {
    const s = roll(0.05, 0.11);
    k.geo(
      fan([
        [-s, -s * 0.6],
        [s, -s * 0.3],
        [0, s],
      ]),
      [roll(-0.6, 0.6), 0.02, roll(0.15, 0.65)],
      '#e4eef2',
      g,
      [-90, 0, roll(0, 360)],
    );
  }
}

/** The half of a figure that is still in the room: the seat, and two legs in the air. */
function halfOut(k: DeadKit, g: Object3D, look: Look, sway: number): ReturnType<typeof legs> {
  // The head side points out of the window. The belly rests on the sill, the knees are wide.
  const out = k.sub([0, 0.76, 0.2], [-72, 0, sway], g);
  out.scale.setScalar(1.3);
  const turn = k.sub([0, 0, 0], [0, 180, 0], out);
  const low = legs(k, turn, look, {
    legL: [22, 0, 52],
    kneeL: 70,
    legR: [30, 0, -44],
    kneeR: 46,
  });
  // The seat of the pants, and the shirt that goes out of the window.
  for (const s of [-1, 1])
    k.box([0.225, 0.25, 0.17], [s * 0.118, 0.0, -0.17], look.pants, low.hip, [0, 0, s * 4]);
  k.box([0.42, 0.12, 0.27], [0, 0.18, 0], look.shirt, low.hip);
  k.box([0.45, 0.05, 0.32], [0, 0.13, -0.02], BLACK, low.hip);
  return low;
}

const grandpa: Build = (k, g) => {
  brokenWindow(k, g, 11);
  const low = halfOut(
    k,
    g,
    { skin: '#f0c8a4', shirt: '#c8ccd2', pants: '#7b8088', shoes: 'none', leg: 0.58 },
    -5,
  );
  // One slipper is still on. The other foot has a sock with a hole and a big toe.
  k.box([0.19, 0.1, 0.3], [0, 0, 0.02], '#4a2c18', low.footL);
  k.box([0.2, 0.05, 0.1], [0, 0.06, -0.06], '#e8e0d0', low.footL);
  k.box([0.15, 0.09, 0.24], [0, 0, 0.02], '#ffffff', low.footR);
  k.box([0.07, 0.07, 0.07], [0.035, 0.0, 0.16], '#f0c8a4', low.footR);
  // A patch on the seat, sewn by hand.
  k.box([0.14, 0.13, 0.02], [0.115, 0.0, -0.262], '#e4d8c4', low.hip, [0, 0, 9]);
  for (const [x, y] of [
    [0.05, 0.05],
    [0.17, 0.06],
    [0.06, -0.06],
    [0.17, -0.05],
  ] as const)
    k.plate(0.05, 0.014, [x, y, -0.274], BLACK, low.hip, [0, 180, 40]);
  // The other slipper and the cane.
  const slip = k.sub([0.42, 0, 0.66], [0, 35, 0], g);
  k.box([0.19, 0.045, 0.34], [0, 0.023, 0], '#4a2c18', slip);
  k.box([0.19, 0.08, 0.17], [0, 0.085, 0.08], '#4a2c18', slip);
  k.box([0.2, 0.03, 0.05], [0, 0.125, 0.0], '#e8e0d0', slip);
  k.beam([-0.62, 0.03, 0.3], [-0.2, 0.03, 0.78], 0.045, '#2a1a10', g);
  k.beam([-0.62, 0.03, 0.3], [-0.52, 0.03, 0.2], 0.045, '#2a1a10', g);
};

const claude: Build = (k, g) => {
  brokenWindow(k, g, 29);
  const low = halfOut(
    k,
    g,
    { skin: '#f6ede3', shirt: '#d97757', pants: '#a85438', shoes: '#4a2016', leg: 0.54 },
    7,
  );
  // The spark of eight rays, on the seat.
  for (let i = 0; i < 4; i++)
    k.box([0.3, 0.05, 0.02], [0, 0.0, -0.265], '#ffffff', low.hip, [0, 0, i * 45]);
  for (const f of [low.footL, low.footR]) k.box([0.2, 0.03, 0.28], [0, -0.04, 0.01], '#f6ede3', f);
  // A thigh plate with a bolt, so the legs are the legs of a robot.
  for (const f of [low.footL, low.footR]) k.box([0.19, 0.04, 0.2], [0, 0.09, -0.03], '#f6ede3', f);
  // The bulb of the antenna fell into the room.
  k.box([0.1, 0.1, 0.1], [0.38, 0.05, 0.62], '#f6ede3', g, [0, 30, 0]);
  k.beam([0.33, 0.03, 0.62], [0.12, 0.03, 0.7], 0.035, '#7a3b28', g);
};

const bouncer: Build = (k, g) => {
  const SKIN = '#ffe2cc';
  const SUIT = '#565a68';
  const LACE = '#0a0a0c';
  // A lump of wall under his shoulders turns his chest to the viewer.
  const lie = k.sub([0.08, 0.2, 0.0], [0, 10, 0], g);
  lie.scale.setScalar(1.16);
  k.box([0.62, 0.24, 0.42], [0.02, -0.04, -0.46], '#66666a', lie, [-14, 9, 4]);
  const man = k.sub([0, 0, 0], [-68, 0, 0], lie);
  const r = figure(
    k,
    man,
    {
      skin: SKIN,
      shirt: SKIN,
      pants: SKIN,
      pantsR: SUIT,
      shoes: BLACK,
      sleeve: SUIT,
      sleeveR: SKIN,
      w: 0.6,
      leg: 0.52,
    },
    {
      legL: [0, 0, 20],
      legR: [0, 0, -14],
      armL: [14, 0, 66],
      armR: [6, 0, -30],
      head: [14, 0, 8],
    },
  );
  // A bald head with sunglasses, ears, an earpiece, and a flat mouth.
  k.box([HEAD, HEAD, 0.4], [0, HEAD / 2, 0.01], SKIN, r.head);
  for (const s of [-1, 1]) k.box([0.05, 0.1, 0.1], [s * 0.24, 0.21, 0], '#a87f62', r.head);
  k.box([0.45, 0.13, 0.05], [0, 0.25, 0.225], BLACK, r.head);
  k.plate(0.1, 0.022, [-0.11, 0.275, 0.252], '#ffffff', r.head, [0, 0, 25]);
  k.plate(0.1, 0.022, [0.11, 0.275, 0.252], '#ffffff', r.head, [0, 0, 25]);
  k.box([0.14, 0.03, 0.02], [0, 0.09, 0.215], '#3a2418', r.head);
  // A big palm with four fingers and a thumb. The arm lies at his side: a straight arm in the
  // air looks like a salute.
  k.box([0.21, 0.17, 0.08], [0, -0.09, 0], SKIN, r.handR);
  for (let i = 0; i < 4; i++)
    k.box([0.042, 0.13, 0.06], [-0.081 + i * 0.054, -0.23, 0], SKIN, r.handR);
  k.box([0.11, 0.045, 0.06], [0.14, -0.08, 0], SKIN, r.handR, [0, 0, -35]);
  // His cuff is still on. The sleeve is not.
  k.box([0.145, 0.05, 0.16], [0, 0.075, 0], '#ffffff', r.handR);

  // The suit is open and lies under him. Its edge is torn.
  const { chest, hip } = r;
  for (const s of [-1, 1] as const) {
    k.box([0.3, 0.46, 0.03], [s * 0.36, 0.05, -0.13], SUIT, chest, [0, 0, s * 9]);
    k.box([0.09, 0.3, 0.03], [s * 0.285, 0.14, 0.155], '#6c707e', chest, [0, 0, s * 13]);
    for (let i = 0; i < 4; i++)
      k.geo(
        fan([
          [0, -0.06],
          [0.09, 0],
          [0, 0.06],
        ]),
        [s * 0.5, -0.12 + i * 0.12, -0.112],
        SUIT,
        chest,
        [0, 0, s > 0 ? 9 : 171],
      );
  }
  // The tie holds on to the bare neck.
  k.box([0.46, 0.05, 0.31], [0, 0.31, 0], '#ffffff', chest);
  k.box([0.08, 0.06, 0.03], [0, 0.29, 0.165], '#7a7f9a', chest);
  // Black lace: two cups, straps, a scalloped edge, and a bow.
  const f = 0.155;
  for (const s of [-1, 1] as const) {
    k.box([0.2, 0.14, 0.06], [s * 0.115, 0.15, f + 0.01], LACE, chest);
    k.box([0.03, 0.12, 0.015], [s * 0.17, 0.26, f], LACE, chest);
    for (let i = 0; i < 5; i++)
      k.plate(
        0.024,
        0.024,
        [s * 0.115 - 0.08 + i * 0.04, 0.215, f + 0.043],
        '#ffffff',
        chest,
        [0, 0, 45],
      );
    for (let i = 0; i < 4; i++)
      k.plate(
        0.02,
        0.02,
        [s * 0.115 - 0.06 + i * 0.04, 0.14, f + 0.043],
        '#8a8a90',
        chest,
        [0, 0, 45],
      );
    k.box([0.065, 0.05, 0.02], [s * 0.04, 0.16, f + 0.05], '#ffffff', chest, [0, 0, s * 22]);
  }
  k.box([0.615, 0.03, 0.312], [0, 0.095, 0], LACE, chest);
  // The thong: a band, a triangle, a row of lace, and its own bow.
  k.box([0.6, 0.045, 0.3], [0, 0.045, 0], LACE, hip);
  k.geo(
    fan(
      [
        [-0.17, 0.02],
        [0, -0.17],
        [0.17, 0.02],
      ],
      [0, -0.03],
    ),
    [0, 0.045, 0.153],
    LACE,
    hip,
  );
  for (let i = 0; i < 9; i++)
    k.plate(0.026, 0.026, [-0.24 + i * 0.06, 0.045, 0.156], '#ffffff', hip, [0, 0, 45]);
  for (const s of [-1, 1])
    k.box([0.05, 0.035, 0.02], [s * 0.03, 0.0, 0.16], '#ffffff', hip, [0, 0, s * 22]);
  // The bare leg: a garter strap, a stocking with a lace top.
  k.box([0.03, 0.2, 0.02], [0.17, -0.04, 0.12], LACE, hip, [0, 0, 14]);
  k.box([0.185, 0.24, 0.195], [0, 0.16, -0.03], LACE, r.footL);
  for (let i = 0; i < 4; i++)
    k.plate(0.026, 0.026, [-0.066 + i * 0.044, 0.265, 0.07], '#ffffff', r.footL, [0, 0, 45]);
  // The trouser leg ends in rags at the hip.
  for (let i = 0; i < 3; i++)
    k.box([0.05, 0.08, 0.02], [-0.18 + i * 0.06, -0.05 + (i % 2) * 0.03, 0.095], SUIT, hip);

  // The velvet rope: one post stands, one lies, and the rope is in his hand.
  const GOLD = '#d4b04c';
  const post = k.sub([-0.84, 0, 0.1], [0, 0, 5], g);
  k.cyl(0.13, 0.04, [0, 0.02, 0], GOLD, post);
  k.cyl(0.035, 0.66, [0, 0.35, 0], GOLD, post);
  k.cyl(0.07, 0.07, [0, 0.7, 0], GOLD, post);
  const ROPE = '#8a2a36';
  const rope = [
    [-0.89, 0.64, 0.1],
    [-0.78, 0.26, 0.24],
    [-0.6, 0.05, 0.42],
    [-0.32, 0.05, 0.66],
    [0.04, 0.05, 0.8],
    [0.42, 0.05, 0.72],
  ] as const;
  rope.forEach((a, i) => {
    const b = rope[i + 1];
    if (b) k.beam(a, b, 0.06, ROPE, g);
  });
  k.box([0.09, 0.09, 0.09], [0.45, 0.05, 0.7], GOLD, g, [0, 35, 0]);
};

/** A gear: a disc with teeth. It lies flat. */
function gear(
  k: DeadKit,
  g: Object3D,
  r: number,
  p: readonly [number, number, number],
  c: string,
  turn: readonly [number, number, number],
): void {
  const a = k.sub(p, turn, g);
  k.cyl(r, 0.04, [0, 0, 0], c, a);
  for (let i = 0; i < 3; i++) k.box([r * 2.5, 0.036, r * 0.42], [0, 0, 0], c, a, [0, i * 60, 0]);
  k.cyl(r * 0.35, 0.05, [0, 0, 0], BLACK, a);
}

const clock: Build = (k, g) => {
  const AMB = '#d8b040';
  const DIM = '#9a7a28';
  const lean = k.sub([-0.12, 0.42, 0.2], [-26, 10, 0], g);
  // The top of the clock points to the right.
  const c = k.sub([0, 0, 0], [0, 0, -76], lean);
  const S = 1.4;
  c.scale.setScalar(S);
  // The case, with the upper corner gone: the lower part, and a narrow upper part.
  k.box([0.6, 0.06, 0.34], [0, -0.29, 0], DIM, c);
  k.box([0.56, 0.36, 0.32], [0, -0.08, 0], AMB, c);
  k.box([0.38, 0.18, 0.32], [0.09, 0.19, 0], AMB, c);
  k.box([0.2, 0.2, 0.26], [-0.16, 0.13, -0.02], BLACK, c);
  for (const [x, y, a] of [
    [-0.12, 0.23, 20],
    [-0.21, 0.12, 50],
    [-0.27, 0.12, 15],
  ] as const)
    k.box([0.06, 0.07, 0.3], [x, y, 0], AMB, c, [0, 0, a]);
  // The dial stopped at 11:52.
  k.geo(
    fan(
      Array.from({ length: 16 }, (_, i): [number, number] => {
        const a = (i / 16) * Math.PI * 2;
        return [Math.cos(a) * 0.225, Math.sin(a) * 0.225];
      }),
    ),
    [0, 0, 0.166],
    '#ffffff',
    c,
  );
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    const big = i % 3 === 0;
    k.plate(
      big ? 0.034 : 0.022,
      big ? 0.066 : 0.04,
      [Math.sin(a) * 0.182, Math.cos(a) * 0.182, 0.17],
      BLACK,
      c,
      [0, 0, -i * 30],
    );
  }
  const minute = k.sub([0, 0, 0.176], [0, 0, -312], c);
  k.box([0.026, 0.19, 0.012], [0, 0.085, 0], BLACK, minute);
  const hour = k.sub([0, 0, 0.184], [0, 0, -356], c);
  k.box([0.042, 0.12, 0.012], [0, 0.05, 0], BLACK, hour);
  k.cyl(0.026, 0.02, [0, 0, 0.19], BLACK, c, [90, 0, 0]);
  // One bell is still on.
  k.cyl(0.11, 0.09, [0.17, 0.35, 0], DIM, c, [0, 0, -26]);
  // Its small body, legs, and arms.
  const SOCK = '#4a3c2e';
  k.box([0.34, 0.2, 0.24], [0, -0.41, 0], DIM, c);
  for (const [s, a] of [
    [-1, -24],
    [1, 12],
  ] as const) {
    const leg = k.sub([s * 0.09, -0.49, 0], [s < 0 ? -28 : 6, 0, a], c);
    k.box([0.12, 0.2, 0.13], [0, -0.1, 0], SOCK, leg);
    k.box([0.14, 0.08, 0.22], [0, -0.23, 0.03], BLACK, leg);
  }
  // The lower arm lies on the floor.
  k.beam([0.2, -0.36, 0.08], [0.3, -0.42, 0.3], 0.08, DIM, c);
  k.box([0.12, 0.12, 0.1], [0.3, -0.44, 0.34], '#ffffff', c);
  // Three springs burst out of the hole.
  const hole = k.sub([0.36, 0.68, 0.13], null, g);
  k.geo(spring(0.09, 0.5, 4, 0.02), [-0.04, -0.1, 0], '#ffffff', hole, [16, 0, -8]);
  k.geo(spring(0.075, 0.56, 4, 0.018), [0.1, -0.14, 0.04], '#d0d0d0', hole, [30, 0, -46]);
  k.geo(spring(0.065, 0.42, 4, 0.017), [0.16, -0.2, 0.1], '#ffffff', hole, [54, 0, -76]);
  // The glove waves a white flag.
  const wave = k.sub([-0.5, 0.6, 0.17], [0, 0, 20], g);
  k.beam([0.06, -0.12, 0], [0, 0.18, 0], 0.1, DIM, wave);
  k.box([0.17, 0.17, 0.16], [0, 0.26, 0], '#ffffff', wave);
  k.box([0.05, 0.12, 0.07], [0.1, 0.27, 0.03], '#ffffff', wave, [0, 0, -40]);
  k.beam([0, 0.16, 0.05], [0, 0.82, 0.05], 0.035, '#5a3a22', wave);
  k.box([0.2, 0.27, 0.02], [-0.11, 0.67, 0.05], '#ffffff', wave, [0, 16, 0]);
  k.box([0.2, 0.27, 0.02], [-0.3, 0.64, 0.05], '#ffffff', wave, [0, -18, 0]);
  // The corner, the other bell, and gears lie on the floor.
  k.box([0.24, 0.22, 0.34], [0.82, 0.1, 0.5], AMB, g, [8, 40, 28]);
  k.cyl(0.14, 0.11, [0.86, 0.06, 0.02], DIM, g, [8, 0, 12]);
  gear(k, g, 0.1, [0.42, 0.03, 0.66], '#c8c8c8', [0, 10, 0]);
  gear(k, g, 0.075, [0.12, 0.03, 0.72], '#8a8a8a', [0, 25, 0]);
  gear(k, g, 0.085, [-0.32, 0.09, 0.62], '#c8c8c8', [70, 20, 0]);
};

const treasurer: Build = (k, g) => {
  const low = k.sub([0, 0.15, -0.5], ON_BACK, g);
  const r = legs(
    k,
    low,
    { skin: '#f1c7a0', shirt: '#ffffff', pants: '#59645d', shoes: 'none', leg: 0.86, w: 0.5 },
    { legL: [0, 10, 9], legR: [0, -10, -10] },
  );
  // Good boots: the shaft, the foot, a pale sole, and a heel. The toes point up and out.
  for (const [foot, s] of [
    [r.footL, 1],
    [r.footR, -1],
  ] as const) {
    const b = k.sub([0, 0, 0], [0, s * 26, 0], foot);
    k.box([0.23, 0.26, 0.23], [0, 0.14, -0.02], '#2c2420', b);
    k.box([0.25, 0.05, 0.25], [0, 0.27, -0.02], '#a8a29a', b);
    k.box([0.23, 0.13, 0.4], [0, 0.0, 0.07], '#2c2420', b);
    k.box([0.24, 0.045, 0.42], [0, -0.08, 0.07], '#d8d0c0', b);
    k.box([0.2, 0.05, 0.12], [0, -0.115, -0.06], BLACK, b);
    // A hole in one sole: he saved on shoes too.
    if (s > 0) k.box([0.09, 0.012, 0.09], [0, -0.104, 0.15], BLACK, b, [0, 45, 0]);
  }
  // The eyeshade.
  const visor = k.sub([-0.62, 0.06, 0.62], [14, 24, 0], g);
  for (const s of [-1, 1]) k.box([0.03, 0.08, 0.34], [s * 0.2, 0.03, -0.12], '#e8e8e8', visor);
  k.box([0.43, 0.08, 0.03], [0, 0.03, -0.29], '#e8e8e8', visor);
  k.box([0.45, 0.09, 0.04], [0, 0.03, 0.05], '#1f4d33', visor);
  k.box([0.42, 0.025, 0.16], [0, 0.0, 0.14], '#4e8a66', visor, [10, 0, 0]);
  k.box([0.3, 0.025, 0.07], [0, -0.02, 0.24], '#4e8a66', visor, [10, 0, 0]);
  // The jar lies on its side. It is broken, and the money is out.
  const jar = k.sub([0.62, 0.17, 0.5], [0, -28, 90], g);
  k.geo(
    turned(
      [
        [0.01, 0.2],
        [0.17, 0.2],
        [0.17, -0.06],
        [0.15, -0.06],
        [0.15, 0.18],
        [0.01, 0.18],
      ],
      10,
    ),
    [0, 0, 0],
    '#dcecf2',
    jar,
  );
  for (let i = 0; i < 4; i++)
    k.box(
      [0.09, 0.12, 0.02],
      [Math.cos(i * 1.6) * 0.155, -0.09, Math.sin(i * 1.6) * 0.155],
      '#dcecf2',
      jar,
      [0, 90 - (i * 1.6 * 180) / Math.PI, 45],
    );
  const roll = dice(77);
  for (let i = 0; i < 9; i++)
    k.cyl(
      0.062,
      0.022,
      [0.22 + roll(-0.28, 0.34), 0.012 + (i % 3) * 0.022, 0.72 + roll(-0.18, 0.2)],
      i % 2 ? '#ffffff' : '#c0a860',
      g,
      [roll(-9, 9), 0, roll(-9, 9)],
    );
  for (let i = 0; i < 6; i++) {
    const bill = k.sub(
      [-0.3 + i * 0.2 + roll(-0.06, 0.06), 0.02 + (i % 2) * 0.012, roll(0.72, 1.12)],
      [-90, 0, roll(-60, 60)],
      g,
    );
    k.plate(0.27, 0.14, [0, 0, 0], '#a8c4b0', bill);
    k.plate(0.07, 0.07, [0, 0, 0.004], '#48604e', bill, [0, 0, 45]);
  }
};

interface ClerkLook {
  look: Look;
  vest: string;
  visor: string;
  tie: string;
  booth: string;
  board: string;
}

/** A clerk that hangs over its own counter like a towel, belly up. */
function clerkOver(
  k: DeadKit,
  g: Object3D,
  text: DeadText,
  o: ClerkLook,
  word: 'fills' | 'demo',
): void {
  k.box([0.98, 0.5, 0.3], [0, 0.25, -0.12], o.booth, g);
  k.box([1.06, 0.05, 0.4], [0, 0.525, -0.11], '#6a4628', g);
  for (const s of [-1, 1]) k.box([0.04, 0.4, 0.02], [s * 0.3, 0.25, 0.035], BLACK, g);
  // One post stands. The other one broke, and the sign hangs on.
  k.box([0.07, 0.95, 0.07], [-0.48, 1.0, -0.2], o.booth, g);
  k.box([0.07, 0.36, 0.07], [0.48, 0.7, -0.2], o.booth, g, [0, 0, -7]);
  k.box([0.05, 0.1, 0.05], [0.51, 0.92, -0.2], o.booth, g, [0, 0, 24]);
  const sign = k.sub([0.02, 1.2, -0.17], [0, 0, -24], g);
  k.box([1.16, 0.26, 0.07], [0, 0, 0], o.board, sign);
  text.word(word, 0.72, 0.21, [0, 0, 0.037], sign);

  const over = k.sub([0, 0.69, -0.16], [98, 0, 0], g);
  const man = k.sub([0, 0, 0], [0, 180, 0], over);
  const r = figure(
    k,
    man,
    { ...o.look, leg: 0.42 },
    {
      legL: [14, 0, 8],
      legR: [14, 0, -8],
      kneeL: 72,
      kneeR: 72,
      waist: [-22, 0, 0],
      head: [-58, 0, 0],
      armL: [-242, 0, 7],
      armR: [-242, 0, -7],
    },
  );
  const { chest, head } = r;
  // The vest, its buttons, and the bow tie.
  k.box([r.w + 0.012, 0.27, 0.312], [0, 0.1, 0], o.vest, chest);
  k.box([0.12, 0.12, 0.02], [0, 0.2, 0.155], '#ffffff', chest);
  for (const s of [-1, 1])
    k.box([0.08, 0.075, 0.03], [s * 0.05, 0.28, 0.17], o.tie, chest, [0, 0, s * 14]);
  for (let i = 0; i < 2; i++)
    k.box([0.035, 0.035, 0.02], [0, 0.03 + i * 0.09, 0.158], '#ffffff', chest);
  // The eyeshade still holds, and the tongue is out.
  k.box([HEAD + 0.05, 0.055, 0.44], [0, HEAD * 0.86, 0.01], o.visor, head);
  k.box([HEAD * 0.95, 0.025, 0.19], [0, HEAD * 0.84, 0.3], o.visor, head, [18, 0, 0]);
  k.box([0.15, 0.03, 0.02], [0, 0.1, 0.216], BLACK, head);
  k.box([0.075, 0.09, 0.03], [0.03, 0.13, 0.225], '#d08080', head);
}

const clerk: Build = (k, g, text) =>
  clerkOver(
    k,
    g,
    text,
    {
      look: {
        skin: '#f1c7a0',
        shirt: '#ffffff',
        pants: '#3a3330',
        shoes: '#2b2420',
        hair: '#2a1a10',
      },
      vest: '#5a4028',
      visor: '#2e6e42',
      tie: '#301010',
      booth: '#4b6b5b',
      board: '#3a2c1c',
    },
    'fills',
  );

const twin: Build = (k, g, text) => {
  // The twin is a little smaller and paler, and copies the rest.
  const s = k.sub([0, 0, 0], null, g);
  s.scale.setScalar(0.92);
  clerkOver(
    k,
    s,
    text,
    {
      look: {
        skin: '#ffe4cc',
        shirt: '#ffffff',
        pants: '#6e6660',
        shoes: '#4b4440',
        hair: '#6a4e36',
      },
      vest: '#9a7c5e',
      visor: '#6aa380',
      tie: '#a05050',
      booth: '#97b3a3',
      board: '#5a4a3a',
    },
    'demo',
  );
};

const actuary: Build = (k, g, text) => {
  // The desk lost a front leg, so it tilts.
  const WOOD = '#6a4628';
  const desk = k.sub([0, 0.5, 0], [7, 0, -7], g);
  k.box([1.16, 0.06, 0.66], [0, 0, 0], WOOD, desk);
  k.box([1.0, 0.16, 0.04], [0, -0.1, 0.27], '#52341c', desk);
  for (const [x, z, h] of [
    [-0.5, 0.26, 0.5],
    [-0.5, -0.26, 0.5],
    [0.5, -0.26, 0.42],
  ] as const)
    k.box([0.07, h, 0.07], [x, h / 2, z], WOOD, g);
  k.box([0.07, 0.4, 0.07], [0.66, 0.04, 0.62], WOOD, g, [90, 0, 64]);
  k.box([0.34, 0.36, 0.26], [0.42, 0.18, 0.2], '#2f5494', g, [0, 12, 0]);
  // The adding machine: a sloped body, rows of keys, a roll, and a crank.
  const m = k.sub([0.05, 0.03, 0.06], null, desk);
  k.box([0.62, 0.16, 0.46], [0, 0.08, 0], '#3a3a40', m);
  k.box([0.62, 0.14, 0.17], [0, 0.22, -0.15], '#3a3a40', m);
  k.cyl(0.075, 0.5, [0, 0.31, -0.16], '#ffffff', m, [0, 0, 90]);
  for (let row = 0; row < 3; row++)
    for (let i = 0; i < 7; i++)
      k.plate(
        0.05,
        0.05,
        [-0.24 + i * 0.08, 0.166, 0.03 + row * 0.075],
        row === 1 ? '#a8a8a8' : '#ffffff',
        m,
        [-90, 0, 0],
      );
  k.beam([-0.32, 0.14, 0], [-0.42, 0.3, 0.02], 0.04, '#c0c0c0', m);
  k.box([0.07, 0.07, 0.07], [-0.43, 0.33, 0.02], BLACK, m);

  // He sits behind it. His cheek is on the keys, and his arms hang over the edges of the desk.
  const SHIRT = '#6f9ade';
  k.box([0.42, 0.42, 0.36], [0, 0.21, -0.62], '#7a5230', g);
  const back = k.sub([-0.04, 0.5, -0.5], [54, 0, 0], g);
  k.box([0.46, 0.2, 0.3], [0, 0, 0], '#2c3e66', back);
  k.box([0.5, 0.46, 0.32], [0, 0.32, 0], SHIRT, back);
  for (const [a, b, c] of [
    [
      [-0.3, 0.84, -0.12],
      [-0.55, 0.68, 0.24],
      [-0.57, 0.36, 0.44],
    ],
    [
      [0.24, 0.84, -0.16],
      [0.62, 0.66, -0.12],
      [0.72, 0.34, -0.04],
    ],
  ] as const) {
    k.beam(a, b, 0.15, SHIRT, g);
    k.beam(b, c, 0.14, SHIRT, g);
    k.box([0.15, 0.16, 0.13], [c[0], c[1] - 0.05, c[2]], '#ffe0c4', g);
  }
  // The head lies on its side and looks at the viewer.
  const head = k.sub([0.22, 0.86, 0.2], [-14, 6, 84], g);
  k.box([HEAD, HEAD, 0.4], [0, HEAD / 2, 0.01], '#ffe0c4', head);
  k.box([HEAD + 0.03, 0.09, 0.43], [0, HEAD + 0.03, 0], '#1a120c', head);
  k.box([HEAD + 0.03, 0.26, 0.06], [0, 0.3, -0.19], '#1a120c', head);
  for (const s of [-1, 1]) k.box([0.04, 0.16, 0.3], [s * 0.23, 0.35, -0.04], '#1a120c', head);
  k.box([0.28, 0.08, 0.06], [0.08, HEAD - 0.02, 0.2], '#1a120c', head);
  crosses(k, head, HEAD * 0.5, 0.216, BLACK, 0.8);
  // Thick glasses, one side up.
  const specs = k.sub([0, HEAD * 0.5, 0.235], [0, 0, 9], head);
  for (const s of [-1, 1]) {
    for (const y of [-0.075, 0.075])
      k.box([0.18, 0.028, 0.02], [s * 0.105, y, 0], '#1c1c1e', specs);
    for (const x of [-0.08, 0.08])
      k.box([0.028, 0.17, 0.02], [s * 0.105 + x, 0, 0], '#1c1c1e', specs);
  }
  // The paper: up from the roll, over the edge of the desk, and along the floor.
  text.strip(
    [
      [0.32, 0.86, 0.16],
      [0.44, 0.97, 0.2],
      [0.58, 0.94, 0.25],
      [0.7, 0.74, 0.34],
      [0.78, 0.42, 0.44],
      [0.85, 0.14, 0.54],
      [0.95, 0.03, 0.6],
      [1.1, 0.02, 0.63],
      [1.6, 0.05, 0.65],
      [2.1, 0.02, 0.65],
      [2.6, 0.06, 0.64],
      [3.0, 0.02, 0.63],
      [3.12, 0.05, 0.63],
    ],
    6,
    0.36,
    g,
  );
};

const librarian: Build = (k, g, text) => {
  const WOOD = '#8a6238';
  const INNER = '#3a2a18';
  // The bookcase fell back on a lump of wall, so the shelves face the viewer.
  k.box([0.8, 0.5, 0.4], [0.1, 0.24, -0.78], '#77777a', g, [0, 14, 8]);
  const c = k.sub([0, 0.03, -0.18], [-36, 0, 4], g);
  const W = 1.16;
  const D = 0.36;
  const H = 1.32;
  k.box([W, H, 0.03], [0, H / 2, -D / 2], INNER, c);
  // The sides are broken where she sticks out.
  for (const s of [-1, 1]) {
    k.box([0.06, 0.42, D], [(s * W) / 2, 0.21, 0], WOOD, c);
    k.box([0.06, 0.34, D], [(s * W) / 2, H - 0.17, 0], WOOD, c);
  }
  for (const y of [0.03, 0.4, 0.95, H]) k.box([W, 0.05, D], [0, y, 0], WOOD, c);
  const roll = dice(5);
  const covers = ['#b05048', '#3f64a9', '#ffffff', '#4f8d5d', '#c0982b', '#30303a'];
  let n = 0;
  const stand = (x0: number, x1: number, y: number, hMax: number): void => {
    for (let x = x0; x < x1 - 0.04;) {
      const w = roll(0.06, 0.1);
      const h = roll(hMax * 0.75, hMax);
      const color = covers[n++ % covers.length] ?? '#ffffff';
      k.box([w - 0.008, h, 0.24], [x + w / 2, y + h / 2, 0.02], color, c, [0, 0, roll(-3, 3)]);
      k.plate(w * 0.6, 0.03, [x + w / 2, y + h * 0.72, 0.143], n % 2 ? BLACK : '#ffffff', c);
      x += w;
    }
  };
  stand(-0.54, 0.2, 0.055, 0.29);
  stand(-0.2, 0.54, 0.975, 0.27);
  k.box([0.09, 0.28, 0.24], [0.32, 0.18, 0.02], '#b05048', c, [0, 0, 32]);
  // She lies on the middle shelf like a book: the head out on the left, the feet on the right.
  const row = k.sub([0.18, 0.585, 0.05], [0, 0, 90], c);
  const r = figure(
    k,
    row,
    {
      skin: '#ffe0c4',
      shirt: '#8e5bb5',
      pants: '#4a3b5c',
      shoes: '#2a1c30',
      hair: '#4a2a14',
      w: 0.3,
      leg: 0.52,
    },
    { armL: [0, 0, 0], armR: [0, 0, 0] },
  );
  k.box([0.19, 0.17, 0.19], [0, HEAD + 0.14, -0.06], '#4a2a14', r.head);
  k.box([0.2, 0.05, 0.03], [0, 0.29, 0.155], '#ffffff', r.chest);
  k.box([0.12, 0.028, 0.02], [0, 0.11, 0.216], BLACK, r.head);
  // The label of the library, on her spine.
  text.word('overdue', 0.34, 0.12, [-0.04, 0.6, 0.24], c);
  // Books above her and at both sides of her waist hold her in place.
  k.box([0.52, 0.075, 0.27], [0.08, 0.87, 0.02], '#3f64a9', c, [0, 0, -2]);
  k.box([0.075, 0.46, 0.13], [0.235, 0.66, 0.24], '#ffffff', c, [0, 0, -6]);
  k.box([0.07, 0.42, 0.13], [0.325, 0.64, 0.24], '#b05048', c, [0, 0, -8]);
  // Books on the floor.
  k.box([0.3, 0.08, 0.22], [-0.42, 0.04, 0.5], '#b05048', g, [0, 24, 0]);
  k.box([0.27, 0.07, 0.2], [-0.38, 0.115, 0.5], '#ffffff', g, [0, -12, 0]);
  for (const s of [-1, 1]) {
    k.box([0.17, 0.02, 0.24], [0.4 + s * 0.08, 0.05, 0.56], '#3f64a9', g, [0, 0, s * 14]);
    k.box([0.155, 0.02, 0.21], [0.4 + s * 0.075, 0.07, 0.56], '#ffffff', g, [0, 0, s * 14]);
  }
};

const mechanic: Build = (k, g) => {
  const RAIL = '#e0e6ea';
  const lad = k.sub([0.05, 0, -0.05], [0, -62, 0], g);
  const H = 1.62;
  const half = (y: number): number => 0.36 - 0.1 * (y / H);
  const at = (y: number): number => 0.26 - 0.26 * (y / H);
  for (const s of [-1, 1]) {
    k.beam([s * half(0), 0, at(0)], [s * half(H), H, at(H)], 0.07, RAIL, lad);
    k.beam([s * half(0), 0, -0.5], [s * half(H), H - 0.03, -0.05], 0.05, '#8a9096', lad);
  }
  for (const y of [0.27, 0.62, 1.3])
    k.box([half(y) * 2, 0.05, 0.13], [0, y, at(y)], '#b4babf', lad);
  k.box([half(H) * 2 + 0.1, 0.07, 0.24], [0, H, -0.02], '#e08a1e', lad);

  // He hangs through the gap over the second step.
  const BIB = '#d88a2e';
  const hang = k.sub([0, 0.8, 0.12], [100, 0, 0], lad);
  const r = figure(
    k,
    hang,
    {
      skin: '#c68a5e',
      shirt: '#a4c8ea',
      pants: BIB,
      shoes: '#2a1c12',
      leg: 0.56,
    },
    {
      legL: [-66, 0, 7],
      legR: [-52, 0, -9],
      kneeL: 18,
      kneeR: 8,
      waist: [32, 0, 0],
      armL: [-128, 0, 4],
      armR: [-140, 0, -6],
    },
  );
  // The head hangs down, with the face to the viewer.
  const head = k.sub([-0.4, 0.62, 0.2], [0, -18, 172], g);
  face(k, head, '#e0a47a', '#24160c');
  k.box([0.14, 0.03, 0.02], [0, 0.1, 0.216], BLACK, head);
  // The overalls: the back, and two straps.
  k.box([r.w + 0.012, 0.12, 0.312], [0, 0.0, 0], BIB, r.chest);
  for (const s of [-1, 1]) k.box([0.06, 0.3, 0.02], [s * 0.12, 0.15, -0.155], BIB, r.chest);
  k.box([0.16, 0.13, 0.02], [0.09, 0.02, -0.15], '#a8641a', r.hip);
  // The wrench stays in his hand.
  k.box([0.05, 0.3, 0.035], [0, -0.13, 0.02], '#ffffff', r.handR);
  k.box([0.13, 0.05, 0.035], [0, -0.28, 0.02], '#ffffff', r.handR);
  for (const s of [-1, 1]) k.box([0.04, 0.07, 0.035], [s * 0.045, -0.33, 0.02], '#ffffff', r.handR);
  // The cap fell off.
  const hat = k.sub([-0.98, 0, 0.3], [0, 48, 0], g);
  k.box([0.46, 0.13, 0.42], [0, 0.065, 0], '#f0a040', hat);
  k.box([0.38, 0.03, 0.18], [0, 0.02, 0.29], '#f0a040', hat);
};

const auditor: Build = (k, g) => {
  const roll = dice(41);
  // The hill: stacks of paper under a layer of loose sheets.
  for (const [w, h, d, x, z, a] of [
    [1.0, 0.2, 0.74, 0, 0, 8],
    [0.72, 0.2, 0.56, -0.06, -0.04, -14],
    [0.46, 0.18, 0.4, 0.02, -0.04, 24],
  ] as const) {
    const y = w === 1 ? 0.1 : w > 0.6 ? 0.29 : 0.46;
    k.box([w, h, d], [x, y, z], w === 1 ? '#b8b8b8' : '#d0d0d0', g, [0, a, 0]);
  }
  for (let i = 0; i < 34; i++) {
    const a = roll(0, 360);
    const rad = (a * Math.PI) / 180;
    const far = roll(0.14, 0.74);
    const y = Math.max(0.03, 0.62 - far * 0.92) + roll(0, 0.05);
    const s = k.sub([Math.sin(rad) * far * 1.1, y, Math.cos(rad) * far * 0.86], [0, a, 0], g);
    // Each sheet lies down the side of the hill.
    const page = k.sub([0, 0, 0], [y < 0.08 ? -88 : roll(-62, -36), 0, 0], s);
    const spin = k.sub([0, 0, 0], [0, 0, roll(-40, 40)], page);
    k.plate(0.27, 0.35, [0, 0, 0.004], i % 3 ? PAPER : '#c4c4c4', spin);
    for (let j = 0; j < 3; j++)
      k.plate(
        j === 2 ? 0.1 : 0.18,
        0.022,
        [j === 2 ? -0.04 : 0, 0.09 - j * 0.07, 0.01],
        '#686868',
        spin,
      );
  }
  // One arm, straight up.
  const SKIN = '#d9a27a';
  const arm = k.sub([0.04, 0.42, -0.02], [0, 0, -4], g);
  k.box([0.17, 0.5, 0.18], [0, 0.22, 0], '#f4f1ea', arm);
  k.box([0.21, 0.14, 0.22], [0, 0.03, 0], '#2f7fb0', arm);
  k.box([0.19, 0.06, 0.2], [0, 0.46, 0], '#ffffff', arm);
  k.box([0.03, 0.03, 0.02], [0.05, 0.46, 0.11], BLACK, arm);
  k.box([0.16, 0.16, 0.16], [0, 0.56, 0], SKIN, arm);
  // The clipboard: all boxes checked but one.
  const cb = k.sub([0.05, 0.82, 0.06], [-14, 0, -9], arm);
  k.box([0.42, 0.52, 0.03], [0, 0, 0], '#7a4e28', cb);
  k.box([0.36, 0.44, 0.012], [0, -0.02, 0.02], PAPER, cb);
  k.box([0.17, 0.07, 0.05], [0, 0.25, 0.02], '#c8ccd0', cb);
  for (let i = 0; i < 4; i++) {
    const y = 0.13 - i * 0.095;
    k.plate(0.045, 0.045, [-0.12, y, 0.028], BLACK, cb);
    k.plate(0.18, 0.026, [0.03, y, 0.028], '#585858', cb);
  }
  for (let i = 0; i < 4; i++)
    k.box([0.045, 0.045, 0.1], [-0.066 + i * 0.047, -0.2, 0.03], SKIN, cb);
  // One shoe sticks out at the bottom.
  const shoe = k.sub([0.5, 0.12, 0.42], [-72, 0, -24], g);
  k.box([0.17, 0.24, 0.17], [0, 0.1, 0], '#3a3a44', shoe);
  k.box([0.19, 0.09, 0.28], [0, -0.05, 0.05], BLACK, shoe);
  k.box([0.195, 0.025, 0.29], [0, -0.1, 0.05], '#a8a8a8', shoe);
};

const scout: Build = (k, g) => {
  // The dish is a bowl now. The stand is under it.
  k.box([0.36, 0.08, 0.36], [0, 0.04, -0.02], '#5c6470', g, [0, 20, 0]);
  k.cyl(0.06, 0.18, [0, 0.13, 0], '#7c8794', g);
  const bowl = k.sub([0, 0.16, 0], [8, 0, -7], g);
  k.geo(
    turned([
      [0.62, 0.36],
      [0.5, 0.15],
      [0.2, 0.05],
      [0.01, 0.05],
    ]),
    [0, 0, 0],
    '#6c7680',
    bowl,
  );
  k.geo(
    turned([
      [0.01, 0],
      [0.26, 0],
      [0.56, 0.12],
      [0.69, 0.36],
      [0.62, 0.36],
    ]),
    [0, 0, 0],
    '#ffffff',
    bowl,
  );
  // The feed of the dish is bent.
  k.beam([-0.6, 0.34, 0.1], [-0.76, 0.66, 0.2], 0.035, '#a0a8b0', bowl);
  k.box([0.1, 0.1, 0.1], [-0.77, 0.7, 0.2], '#e9edf1', bowl, [20, 0, 20]);
  // He sits in it like soup: arms up, legs up.
  const sit = k.sub([0, 0.52, -0.02], [-34, 8, 4], g);
  const r = figure(
    k,
    sit,
    {
      skin: '#e8b48a',
      shirt: '#c9b27c',
      pants: '#a89470',
      shoes: '#3a2518',
      hair: '#3a2010',
      hairStyle: 'sides',
      leg: 0.6,
    },
    {
      legL: [-134, 0, 44],
      legR: [-142, 0, -40],
      kneeL: 8,
      kneeR: 4,
      waist: [18, 0, 0],
      head: [8, 0, -9],
      armL: [-168, 0, 38],
      armR: [-150, 0, -44],
    },
  );
  const TEAL = '#1f7a6f';
  cap(k, r.head, TEAL);
  k.box([0.11, 0.09, 0.02], [0, 0.09, 0.216], BLACK, r.head);
  k.box([0.28, 0.09, 0.03], [0, 0.28, 0.16], TEAL, r.chest);
  k.box([0.09, 0.12, 0.03], [0, 0.19, 0.165], TEAL, r.chest);
  for (const f of [r.footL, r.footR]) {
    k.box([0.18, 0.07, 0.19], [0, 0.1, -0.03], '#ffffff', f);
    k.box([0.18, 0.02, 0.255], [0, -0.045, 0.01], '#c0b090', f);
  }
};

/** The hard hat. Not a scratch. */
function hardHat(k: DeadKit, g: Object3D): void {
  const c = '#ffffff';
  k.box([0.6, 0.045, 0.62], [0, 0.03, 0.03], c, g);
  k.box([0.5, 0.18, 0.48], [0, 0.13, 0], c, g);
  k.box([0.4, 0.08, 0.38], [0, 0.25, 0], c, g);
  k.box([0.1, 0.07, 0.5], [0, 0.265, 0], '#b8b8b8', g);
  k.box([0.14, 0.1, 0.02], [0, 0.14, 0.246], '#707070', g);
}

const foreman: Build = (k, g) => {
  // The bin, with ribs and a dark inside.
  k.geo(
    turned([
      [0.01, 0.03],
      [0.28, 0.0],
      [0.36, 0.6],
      [0.4, 0.6],
      [0.4, 0.66],
      [0.33, 0.66],
      [0.31, 0.5],
      [0.01, 0.5],
    ]),
    [0, 0, 0],
    '#767c84',
    g,
  );
  for (let i = 0; i < 5; i++) {
    const a = -60 + i * 30;
    const s = Math.sin((a * Math.PI) / 180);
    const z = Math.cos((a * Math.PI) / 180);
    k.box([0.05, 0.46, 0.03], [s * 0.315, 0.31, z * 0.315], '#4a4e54', g, [-7, a, 0]);
  }
  // Head first. The legs are straight up.
  const down = k.sub([0, 0.82, 0], [4, 0, 180], g);
  const r = legs(
    k,
    down,
    {
      skin: '#c68a5e',
      shirt: '#4a6fa5',
      pants: '#5a748e',
      shoes: '#3a2412',
      leg: 0.66,
    },
    { legL: [3, 0, 9], legR: [-4, 0, -5] },
  );
  k.box([0.45, 0.05, 0.3], [0, 0.1, 0], BLACK, r.hip);
  k.box([0.09, 0.07, 0.02], [0, 0.1, 0.155], '#ffffff', r.hip);
  // The safety vest, with its stripe.
  k.box([0.47, 0.22, 0.3], [0, 0.23, 0], '#cddc39', r.hip);
  k.box([0.48, 0.05, 0.31], [0, 0.18, 0], '#606060', r.hip);
  for (const f of [r.footL, r.footR]) {
    k.box([0.19, 0.12, 0.2], [0, 0.09, -0.03], '#3a2412', f);
    k.box([0.19, 0.035, 0.28], [0, -0.05, 0.01], '#d0c0a0', f);
  }
  // Two hands still hold the edge.
  for (const s of [-1, 1]) {
    k.box([0.12, 0.13, 0.12], [s * 0.38, 0.68, 0.08], '#d89a6a', g, [0, 0, s * 10]);
    k.beam([s * 0.27, 0.78, 0.04], [s * 0.38, 0.72, 0.07], 0.1, '#4a6fa5', g);
  }
  // The lid, a ball of paper, and a banana peel.
  const lid = k.sub([-0.42, 0.3, 0.26], [62, -38, 0], g);
  k.cyl(0.34, 0.04, [0, 0, 0], '#8a9098', lid);
  k.box([0.16, 0.05, 0.05], [0, 0.05, 0], '#4a4e54', lid);
  k.box([0.14, 0.13, 0.14], [0.06, 0.065, 0.6], PAPER, g, [20, 30, 15]);
  // The hat, with a shine on it.
  const hat = k.sub([0.6, 0, 0.46], [0, -16, 0], g);
  hat.scale.setScalar(0.86);
  hardHat(k, hat);
  for (const [x, y, s] of [
    [0.27, 0.44, 0.13],
    [-0.27, 0.36, 0.08],
  ] as const)
    k.geo(
      fan([
        [s, 0],
        [s * 0.16, s * 0.16],
        [0, s],
        [-s * 0.16, s * 0.16],
        [-s, 0],
        [-s * 0.16, -s * 0.16],
        [0, -s],
        [s * 0.16, -s * 0.16],
      ]),
      [x, y, 0.24],
      '#ffffff',
      hat,
      [-30, 16, 0],
    );
};

export const BODIES: Record<Exclude<DeadName, 'pricer'>, Build> = {
  grandpa,
  claude,
  librarian,
  actuary,
  mechanic,
  clerk,
  twin,
  bouncer,
  clock,
  auditor,
  scout,
  foreman,
  treasurer,
};

/** The pricer, flat on a window like a bug. The glass is at z = 0, and the viewer is at +z. */
export function pricerOnGlass(k: DeadKit, g: Object3D): void {
  const PINK = '#e08ab4';
  // Cracks in the glass around him.
  const roll = dice(63);
  for (let i = 0; i < 11; i++) {
    const a = i * 32.7 + roll(-8, 8);
    const rad = (a * Math.PI) / 180;
    const long = roll(0.5, 0.85);
    const mid = 0.2 + long / 2;
    k.plate(long, 0.022, [Math.cos(rad) * mid, 0.1 + Math.sin(rad) * mid, 0.004], '#ffffff', g, [
      0,
      0,
      a,
    ]);
  }
  // He faces the glass. The figure is flat, because he hit it hard.
  const flat = k.sub([0, -0.06, 0.1], [0, 180, 0], g);
  flat.scale.set(1.08, 1, 0.62);
  const r: Figure = figure(
    k,
    flat,
    {
      skin: '#e8b48a',
      shirt: '#f4f1ea',
      pants: '#4d4a55',
      shoes: BLACK,
      hair: '#2e1f16',
      leg: 0.46,
    },
    {
      legL: [0, 0, 44],
      legR: [0, 0, -58],
      kneeL: 0,
      kneeR: 0,
      armL: [0, 0, 128],
      armR: [0, 0, -112],
      head: [0, 0, 14],
    },
  );
  cap(k, r.head, PINK);
  k.box([0.09, 0.03, 0.09], [0, HEAD + 0.13, 0], '#ffffff', r.head);
  // The strings of the apron cross on his back and end in a bow.
  for (const a of [40, -40]) k.box([0.05, 0.42, 0.02], [0, 0.14, -0.155], PINK, r.chest, [0, 0, a]);
  k.box([0.475, 0.05, 0.31], [0, 0.09, 0], PINK, r.hip);
  for (const s of [-1, 1])
    k.box([0.13, 0.08, 0.03], [s * 0.08, 0.08, -0.165], PINK, r.hip, [0, 0, s * 22]);
  for (const s of [-1, 1])
    k.box([0.2, 0.15, 0.15], [s * 0.25, 0.24, 0], '#f4f1ea', r.chest, [0, 0, s * 30]);
  // Flat hands with the fingers wide.
  for (const h of [r.handL, r.handR])
    for (const [x, a] of [
      [-0.07, -28],
      [-0.025, -9],
      [0.025, 9],
      [0.07, 28],
    ] as const)
      k.box([0.035, 0.12, 0.05], [x * 1.3, -0.1, 0.04], '#e8b48a', h, [0, 0, a]);
}
