// Freddy: the brown bear robot with the hat, the bow tie, and the microphone. He works on an old
// computer that sits in an airplane seat with its belt on. He is almost still. Now and then his
// head goes to a new angle too fast.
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
  floorGlow,
  pulse,
  ramp,
  ring,
  shop,
  signOf,
} from './lead-kit';

const FUR = '#a25c26';
const FUR_LOW = '#8a4c1e';
const PALE = '#dd9a4e';
const STEEL = '#4a4e55';
const DARK = '#24262b';
const BLACK = '#15161a';
const TOOTH = '#f3efdf';
const SEAT = '#3c5f8f';
const SEAT_LOW = '#2c476d';
const CASE = '#d9cfb6';

const FRAME: Frame = {
  hip: [0.165, 0.6],
  thigh: 0.235,
  shin: 0.235,
  waist: 0.68,
  neck: 1.17,
  shoulder: [0.42, 1.07, 0],
  upper: 0.27,
  fore: 0.25,
};
const ANKLE = 0.14;
const HIPS = 0.6;

// The free numbers of the pose.
const CUP = 0;
const BOXES = 1;
const LIFT = 2;
const SHAKE = 3;
const REST = 4;
const TRAY = 5;

/** Where the hand types, in the room of the figure. */
const KEYS: Vec3 = [0.66, 0.56, 0.24];
const SEATS: Vec3 = [0.88, 0, -0.1];
const BOX_AT: Vec3 = [-0.42, 0, 0.5];
/** The height of the lower carton of the stack. */
const LOW = 0.36;
const REST_AT: Vec3 = [0.6, 0, 0.62];

const SCREEN_ART: Area = [16, 16, 400, 300];
const LOGO_ART: Area = [440, 16, 300, 110];

function drawScreen(x: CanvasRenderingContext2D): void {
  const [ax, ay, aw, ah] = SCREEN_ART;
  x.fillStyle = '#06281a';
  x.fillRect(ax, ay, aw, ah);
  const rows = [0.7, 0.45, 0.82, 0.3, 0.6, 0.2];
  rows.forEach((w, i) => {
    x.fillStyle = i === 2 ? '#ffe27a' : '#53f59a';
    x.fillRect(ax + 34, ay + 34 + i * 40, w * 330, 20);
  });
  x.fillStyle = '#d8ffe6';
  x.fillRect(ax + 112, ay + 230, 24, 28);
}

function drawLogo(x: CanvasRenderingContext2D): void {
  const [ax, ay, aw, ah] = LOGO_ART;
  x.fillStyle = '#efeae0';
  x.fillRect(ax, ay, aw, ah);
  x.font = '900 italic 68px system-ui, sans-serif';
  x.textBaseline = 'middle';
  const w = x.measureText('Yald').width;
  const left = ax + (aw - w - x.measureText('Air').width) / 2;
  x.fillStyle = '#1d3f86';
  x.fillText('Yald', left, ay + ah / 2 + 4);
  x.fillStyle = '#e8622c';
  x.fillText('Air', left + w, ay + ah / 2 + 4);
}

/** Freddy. He stands on y = 0 and faces +z. His seats are on his +x side. */
export function buildFreddy(): LeadModel {
  const S = shop();
  const rig = buildRig(S, FRAME);
  const { hips, chest, breath, head } = rig;

  // The trunk: a wide belly on a low pelvis, with steel in the gap between them.
  S.box(hips, [0.5, 0.11, 0.35], [0, 0.0, 0], FUR_LOW);
  S.box(hips, [0.32, 0.09, 0.31], [0, -0.06, 0], FUR_LOW);
  S.box(hips, [0.2, 0.08, 0.2], [0, 0.08, 0], DARK);
  S.box(breath, [0.66, 0.24, 0.45], [0, -0.075, 0], FUR);
  S.box(breath, [0.6, 0.36, 0.41], [0, 0.0, 0], FUR);
  S.box(breath, [0.5, 0.07, 0.36], [0, 0.205, 0], FUR);
  S.box(breath, [0.48, 0.24, 0.05], [0, -0.07, 0.222], PALE);
  S.box(breath, [0.39, 0.34, 0.05], [0, -0.025, 0.215], PALE);
  S.cyl(chest, 0.075, 0.12, [0, 0.49, 0], STEEL);
  // The bow tie.
  for (const k of [-1, 1]) {
    S.box(chest, [0.15, 0.115, 0.06], [k * 0.105, 0.35, 0.265], BLACK, [0, 0, k * 0.16]);
    S.box(chest, [0.06, 0.155, 0.06], [k * 0.165, 0.36, 0.265], BLACK, [0, 0, k * 0.16]);
  }
  S.box(chest, [0.07, 0.08, 0.08], [0, 0.345, 0.27], '#2d2f36');

  for (const s of SIDES) {
    const k = signOf(s);
    const arm = rig.arms[s];
    // Each limb is a steel rod with brown shells on it. The rod shows at the joints.
    S.cyl(arm.a, 0.055, 0.17, [-k * 0.05, 0, 0], STEEL, [0, 0, Math.PI / 2]);
    S.box(arm.a, [0.07, 0.3, 0.07], [0, -0.13, 0], STEEL);
    S.box(arm.a, [0.215, 0.15, 0.23], [0, -0.1, 0], FUR);
    S.box(arm.a, [0.165, 0.205, 0.18], [0, -0.115, 0], FUR);
    S.cyl(arm.b, 0.045, 0.16, [0, 0, 0], DARK, [0, 0, Math.PI / 2]);
    S.box(arm.b, [0.065, 0.27, 0.065], [0, -0.12, 0], STEEL);
    S.box(arm.b, [0.2, 0.12, 0.215], [0, -0.125, 0], FUR);
    S.box(arm.b, [0.16, 0.17, 0.17], [0, -0.125, 0], FUR);
    S.box(arm.end, [0.13, 0.13, 0.2], [0, -0.075, 0], FUR);
    for (let i = 0; i < 3; i++)
      S.box(arm.end, [0.085, 0.1, 0.058], [-k * 0.02, -0.175, (i - 1) * 0.066], FUR_LOW);
    S.box(arm.end, [0.07, 0.11, 0.065], [-k * 0.02, -0.1, 0.125], FUR_LOW, [-0.5, 0, 0]);

    const leg = rig.legs[s];
    S.cyl(leg.a, 0.06, 0.2, [0, -0.01, 0], DARK, [0, 0, Math.PI / 2]);
    S.box(leg.a, [0.08, 0.25, 0.08], [0, -0.12, 0], STEEL);
    S.box(leg.a, [0.255, 0.13, 0.28], [0, -0.115, 0], FUR);
    S.box(leg.a, [0.21, 0.17, 0.23], [0, -0.115, 0], FUR);
    S.cyl(leg.b, 0.05, 0.19, [0, 0, 0], DARK, [0, 0, Math.PI / 2]);
    S.box(leg.b, [0.075, 0.26, 0.075], [0, -0.12, 0], STEEL);
    S.box(leg.b, [0.24, 0.11, 0.265], [0, -0.125, 0], FUR);
    S.box(leg.b, [0.2, 0.155, 0.22], [0, -0.12, 0], FUR);
    S.box(leg.end, [0.27, 0.1, 0.3], [0, -0.085, 0.03], FUR);
    for (let i = 0; i < 3; i++)
      S.box(
        leg.end,
        [0.088, 0.085, 0.13],
        [(i - 1) * 0.096, -0.097, 0.225 - Math.abs(i - 1) * 0.02],
        FUR_LOW,
      );
  }

  // The head. The front of the face is at z 0.25.
  S.box(head, [0.62, 0.36, 0.48], [0, 0.31, 0.005], FUR);
  S.box(head, [0.7, 0.17, 0.44], [0, 0.2, 0], FUR);
  S.box(head, [0.5, 0.07, 0.4], [0, 0.51, 0], FUR);
  for (const k of [-1, 1]) {
    S.box(head, [0.215, 0.16, 0.17], [k * 0.112, 0.205, 0.3], PALE);
    S.box(head, [0.26, 0.09, 0.14], [k * 0.12, 0.185, 0.3], PALE);
    for (const [x, y] of [
      [0.12, 0.235],
      [0.175, 0.215],
      [0.13, 0.185],
    ] as const)
      S.chip(head, [0.02, 0.02, 0.01], [k * x, y, 0.386], '#5a2f10');
    // The eyes: a black ring, a white ball, a blue ring.
    S.chip(head, [0.175, 0.15, 0.03], [k * 0.145, 0.365, 0.238], BLACK);
    S.chip(head, [0.13, 0.115, 0.03], [k * 0.143, 0.365, 0.246], '#eef3f8', null, EYES);
    S.box(head, [0.19, 0.05, 0.06], [k * 0.15, 0.468, 0.25], BLACK, [0, 0, k * -0.12]);
    // The ears stand on steel pins.
    S.box(head, [0.16, 0.045, 0.045], [k * 0.32, 0.49, 0], STEEL, [0, 0, k * 0.7]);
    S.cyl(head, 0.118, 0.075, [k * 0.4, 0.57, 0], FUR, [Math.PI / 2, 0, 0]);
    S.disc(head, 0.076, 0.02, [k * 0.4, 0.57, 0.036], PALE, [Math.PI / 2, 0, 0]);
  }
  S.box(head, [0.14, 0.075, 0.08], [0, 0.29, 0.372], BLACK);
  S.chip(head, [0.04, 0.016, 0.01], [-0.03, 0.31, 0.413], '#70747e');
  S.chip(head, [0.4, 0.05, 0.26], [0, 0.11, 0.22], '#2a120c');
  for (let i = 0; i < 6; i++)
    S.chip(head, [0.052, 0.058, 0.035], [(i - 2.5) * 0.066, 0.108, 0.352], TOOTH, null, EYES);
  // The hat sits a little to one side.
  const hat = S.joint([0.01, 0.54, 0], head);
  hat.rotation.z = -0.07;
  S.cyl(hat, 0.215, 0.032, [0, 0.016, 0], BLACK);
  S.cyl(hat, 0.14, 0.21, [0, 0.13, 0], BLACK);
  S.cyl(hat, 0.146, 0.05, [0, 0.062, 0], '#4a5c9a');
  S.cyl(hat, 0.153, 0.022, [0, 0.235, 0], '#23252c');

  const jaw = S.joint([0, 0.13, 0.02], head);
  S.box(jaw, [0.46, 0.08, 0.33], [0, -0.085, 0.175], FUR);
  S.box(jaw, [0.38, 0.06, 0.04], [0, -0.075, 0.345], PALE);
  S.chip(jaw, [0.38, 0.02, 0.28], [0, -0.042, 0.18], '#2a120c');
  for (let i = 0; i < 5; i++)
    S.chip(jaw, [0.052, 0.045, 0.035], [(i - 2) * 0.069, -0.026, 0.335], TOOTH);

  const gaze = S.joint([0, 0, 0], head);
  for (const k of [-1, 1]) {
    const x = k * 0.135;
    S.chip(gaze, [0.075, 0.085, 0.014], [x, 0.362, 0.257], '#2f86ea', null, EYES);
    S.chip(gaze, [0.038, 0.045, 0.014], [x, 0.362, 0.261], '#0a0d14', null, EYES);
    S.chip(gaze, [0.02, 0.022, 0.014], [x - 0.018, 0.384, 0.264], '#ffffff', null, EYES);
  }
  const lids = S.joint([0, 0.442, 0], head);
  for (const k of [-1, 1]) S.chip(lids, [0.178, 0.156, 0.05], [k * 0.145, -0.078, 0.25], FUR_LOW);

  // The microphone stays in his hand. The cup comes only when he sits on the floor.
  const mic = S.joint([0.02, -0.12, 0.02], rig.arms[LEFT].end);
  S.cyl(mic, 0.034, 0.2, [0, 0, 0.1], BLACK, [Math.PI / 2, 0, 0]);
  S.cyl(mic, 0.045, 0.03, [0, 0, 0.2], '#3a3d45', [Math.PI / 2, 0, 0]);
  S.cyl(mic, 0.066, 0.075, [0, 0, 0.25], '#c3c9d1', [Math.PI / 2, 0, 0]);
  S.cyl(mic, 0.045, 0.02, [0, 0, 0.295], '#dfe4ea', [Math.PI / 2, 0, 0]);
  const cup = S.joint([-0.02, -0.17, 0.02], rig.arms[RIGHT].end);
  S.cyl(cup, 0.055, 0.12, [0, 0, 0.09], '#f4f1ea', [Math.PI / 2, 0, 0]);
  S.disc(cup, 0.057, 0.045, [0, 0, 0.09], '#e8622c', [Math.PI / 2, 0, 0]);
  S.disc(cup, 0.045, 0.01, [0, 0, 0.15], '#8a8378', [Math.PI / 2, 0, 0]);

  // Two cartons to stack, and one for his feet.
  const carton = (on: ReturnType<typeof S.joint>, w: number, h: number, d: number): void => {
    S.box(on, [w, h, d], [0, h / 2, 0], '#bd9160');
    S.chip(on, [0.06, h + 0.004, d + 0.006], [0, h / 2, 0], '#dcc08f');
    S.chip(on, [w * 0.26, h * 0.3, 0.006], [w * 0.3, h * 0.34, d / 2 + 0.001], '#efe9dc');
  };
  const low = S.joint([...BOX_AT]);
  carton(low, 0.42, LOW, 0.3);
  const high = S.joint([...BOX_AT]);
  carton(high, 0.32, 0.2, 0.26);
  const rest = S.joint([...REST_AT]);
  carton(rest, 0.44, 0.26, 0.28);

  // The seats: two in a row, torn out of the plane with their rail.
  const seats = S.joint([...SEATS]);
  S.box(seats, [0.8, 0.05, 0.06], [0, 0.05, 0.12], '#7d858f');
  S.box(seats, [0.8, 0.05, 0.06], [0, 0.05, -0.14], '#7d858f');
  for (const k of [-1, 1]) {
    S.box(seats, [0.05, 0.24, 0.34], [k * 0.2, 0.15, -0.01], '#69717b');
    S.box(seats, [0.37, 0.1, 0.42], [k * 0.2, 0.3, 0.02], SEAT);
    S.box(seats, [0.33, 0.03, 0.3], [k * 0.2, 0.355, 0.05], SEAT_LOW);
    S.box(seats, [0.37, 0.42, 0.1], [k * 0.2, 0.52, -0.2], SEAT, [-0.12, 0, 0]);
    S.box(seats, [0.3, 0.16, 0.1], [k * 0.2, 0.78, -0.235], SEAT, [-0.12, 0, 0]);
    S.box(seats, [0.27, 0.12, 0.03], [k * 0.2, 0.795, -0.183], '#efeae0', [-0.12, 0, 0]);
    S.decal(seats, 0.24, 0.088, [k * 0.2, 0.795, -0.1665], LOGO_ART, [-0.12, 0, 0]);
  }
  for (const x of [-0.39, 0, 0.39]) {
    S.box(seats, [0.045, 0.045, 0.34], [x, 0.485, 0.0], '#8f98a3');
    S.box(seats, [0.035, 0.14, 0.05], [x, 0.4, -0.1], '#69717b');
  }
  // The computer has its belt on.
  const pc = S.joint([0.2, 0.37, 0.03], seats);
  S.box(pc, [0.315, 0.3, 0.2], [0, 0.15, 0.03], CASE);
  S.box(pc, [0.23, 0.22, 0.12], [0, 0.15, -0.1], '#bdb399');
  S.chip(pc, [0.27, 0.205, 0.012], [0, 0.18, 0.129], '#3a3c40');
  S.decal(pc, 0.245, 0.18, [0, 0.18, 0.137], SCREEN_ART, null, SCREEN);
  S.box(pc, [0.345, 0.042, 0.23], [0, 0.045, 0.03], '#2b2e34');
  S.chip(pc, [0.07, 0.055, 0.02], [-0.05, 0.045, 0.15], '#d5dae0');
  S.chip(pc, [0.03, 0.025, 0.024], [-0.05, 0.045, 0.152], '#e8622c');
  S.box(pc, [0.08, 0.025, 0.08], [0.08, 0.31, 0.04], '#3c434c');
  S.chip(pc, [0.085, 0.08, 0.085], [0.08, 0.355, 0.04], '#ff2a1f', null, LAMP);
  // The tray table holds the keys. It turns down when he sits in the seat.
  const tray = S.joint([-0.03, 0.515, 0.3], seats);
  S.box(tray, [0.38, 0.022, 0.2], [-0.19, 0, 0], '#c5ccd4');
  S.box(tray, [0.3, 0.028, 0.125], [-0.19, 0.022, 0.01], CASE);
  for (let i = 0; i < 3; i++)
    S.chip(tray, [0.26, 0.012, 0.022], [-0.19, 0.04, -0.025 + i * 0.034], '#8d8672');

  const skin = S.finish((x) => {
    drawScreen(x);
    drawLogo(x);
  });
  skin.glow([0.95, 0.65, 0.35], '#5dffa8', 0.9);
  const pool = floorGlow(1.7, 1.2, [0.85, 0.015, 0.55], '#2fbf78');
  S.root.add(pool);

  return createLead({
    shop: S,
    rig,
    frame: FRAME,
    skin,
    height: 1.95,
    states: { working, building, waiting, limit, tuning, stopped, finished },
    acts: { step, task, batch, restart },
    springs: { body: [15, 0.85], head: [46, 0.42], hands: [30, 0.85], extras: [26, 0.7] },
    blinks: [3.5, 9],
    breath: 5.5,
    hit: { size: [1.75, 1.95, 0.9], at: [0.35, 0.975, 0.1] },
    glows: [pool],
    after(face, extra, m, _state, act) {
      jaw.rotation.x = 0.04 + 0.42 * Math.max(0, face.jaw);
      lids.scale.set(1, Math.max(0.001, face.lid), 1);
      lids.position.z = face.lid > 0.02 ? 0 : -0.08;
      gaze.position.set(face.gx * 0.026, face.gy * 0.018, 0);
      // In the dance his head goes around once. He is a robot, so he can.
      if (act === 'batch') head.rotation.y += 2 * Math.PI * smooth((m.act - 1.3) / 0.55);
      const show = (i: number): number => Math.max(0.001, extra(i));
      cup.scale.setScalar(show(CUP));
      low.scale.setScalar(show(BOXES));
      high.scale.setScalar(show(BOXES));
      const lift = extra(LIFT);
      high.position.set(
        BOX_AT[0] + 0.34 * lift,
        LOW + (1.22 - LOW) * lift,
        BOX_AT[2] - 0.06 * lift,
      );
      high.rotation.set(0, 0.2 - 0.2 * lift, 0);
      rest.scale.setScalar(show(REST));
      const shake = extra(SHAKE);
      seats.position.y = Math.abs(shake) * 0.05;
      seats.rotation.set(0, -0.06, shake * 0.05);
      pc.rotation.z = shake * 0.12;
      tray.rotation.z = 1.5 * extra(TRAY);
    },
    light(state, act, s) {
      if (act === 'restart') {
        const on =
          s < 0.35 ? 1 : s < ACT_TIMES.restart.hit ? 0 : flicker(s - ACT_TIMES.restart.hit);
        return { eyes: on, screen: on };
      }
      switch (state) {
        case 'working':
          return { eyes: 1, screen: 1 };
        case 'building':
          return { eyes: 1, screen: 0.8 };
        case 'waiting':
          return { eyes: 1, screen: 0.55 };
        case 'tuning':
          return { eyes: 1, screen: 0.7 };
        case 'finished':
          return { eyes: 1, screen: 0.6 };
        case 'limit':
          return { eyes: 0.8, screen: 0.12 };
        case 'stopped':
          return { eyes: 1, screen: 0 };
        case 'silent':
          return { eyes: 0, screen: 0 };
      }
    },
  });
}

/** A light that comes on: two flashes, then it stays. */
function flicker(s: number): number {
  return (s > 0.08 && s < 0.16) || (s > 0.26 && s < 0.4) ? 0.1 : 1;
}

// ---------------------------------------------------------------------------------------------
// The poses.

/** A number from 0 to 1 for a slot of time. It looks random, and the same slot gives the same number. */
function chance(slot: number, n: number): number {
  const x = Math.sin(slot * 127.1 + n * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

/** The angle that the head holds now. It changes at once, in about four of ten slots of 1.7 s. */
function twitch(t: number): { rx: number; ry: number; rz: number } {
  let slot = Math.floor(t / 1.7);
  for (let i = 0; i < 6 && chance(slot, 1) > 0.4; i++) slot--;
  const kind = chance(slot, 2);
  if (kind < 0.35) return { rx: 0, ry: 0, rz: 0 };
  return {
    rx: (chance(slot, 3) - 0.5) * 0.16,
    ry: (chance(slot, 4) - 0.5) * 0.9,
    rz: kind > 0.7 ? (chance(slot, 5) - 0.5) * 0.75 : 0,
  };
}

/** The microphone at the chest and the other arm down, as on his stage. Each pose starts from this one. */
function stand(p: Pose, m: Moment): void {
  const look = twitch(m.t);
  p.hips(0, HIPS, 0);
  p.chest(-0.04, 0, 0);
  p.head(-0.14 + look.rx, look.ry, look.rz);
  p.face(0.22, 0.12, 0, look.ry * 0.6, 0);
  p.arm(LEFT, -0.34, 0.86, 0.36, -1, -0.5, -0.5, -0.1, 0, 0.1);
  p.arm(RIGHT, 0.5, 0.585, 0.06, 0.5, 0, -1, 0, 0, 0);
  for (const s of SIDES) p.leg(s, signOf(s) * 0.185, ANKLE, 0, signOf(s) * 0.2);
  for (let i = 0; i < 6; i++) p.extra(i, 0);
}

function working(p: Pose, m: Moment): void {
  stand(p, m);
  const { s, pace, beat } = m;
  // He looks at the viewer while he types. Now and then the head goes to the screen and back.
  const u = (s / 7.5) % 1;
  const screen = u > 0.12 && u < 0.44 ? 1 : 0;
  const hit = smooth(pace * 8) * (0.75 + 0.4 * pace);
  const tap = Math.max(0, Math.sin(beat * Math.PI * 2)) * hit;
  // The hand goes along the keys in steps.
  const key = chance(Math.floor(beat), 7) - 0.5;
  p.hips(0.05, HIPS - 0.01, 0, 0.02, 0.16, 0);
  p.chest(0.02, 0.1, -0.07 - 0.012 * tap);
  if (screen) p.head(0.16, 0.62, 0.06);
  else {
    const look = twitch(m.t);
    p.head(-0.14 + look.rx, -0.26 + look.ry * 0.35, look.rz * 0.8);
  }
  p.face(0.16 + 0.12 * tap, 0.14, 0, screen ? 0.8 : 0, screen ? -0.5 : 0);
  p.arm(
    RIGHT,
    KEYS[0] + key * 0.16,
    KEYS[1] + 0.12 + 0.07 * tap,
    KEYS[2] - 0.04,
    1,
    0.1,
    -0.9,
    0.5 + 0.3 * tap,
    0,
    0,
    1,
  );
  p.extra(SHAKE, 0.04 * tap * pace);
}

/** The way of the upper carton: up over the head, a look at it, and back on the same place. */
function lifted(s: number): number {
  const u = (s / 4.4) % 1;
  return ramp(u, 0.12, 0.36) - ramp(u, 0.68, 0.9);
}

function building(p: Pose, m: Moment): void {
  stand(p, m);
  const lift = lifted(m.s);
  const u = (m.s / 4.4) % 1;
  // The hands let go of the carton for a short time after each loop.
  const open = 1 - smooth(u / 0.08) + smooth((u - 0.94) / 0.06);
  const down = 1 - lift;
  const x = BOX_AT[0] + 0.34 * lift;
  const y = LOW + (1.22 - LOW) * lift + 0.14;
  const z = BOX_AT[2] - 0.06 * lift;
  p.hips(-0.08 * down, HIPS - 0.1 * down, -0.03, 0.1 * down, -0.4 * down, 0);
  p.chest(0.34 * down - 0.1 * lift, -0.14 * down, 0);
  p.head(
    -0.18 - 0.12 * lift,
    lift > 0.95 ? (u > 0.52 ? 0.35 : -0.35) : 0.3 * down,
    lift > 0.95 ? 0.18 : 0,
  );
  p.face(0.2 + 0.5 * lift, 0.1, 0, 0, down * -0.5 + 0.6 * lift);
  for (const s of SIDES) {
    const k = signOf(s);
    p.arm(s, x + k * (0.23 + 0.1 * open), y, z - 0.1, k, -0.4 + 0.4 * down, -0.4, -0.2, 0, 0, 1);
    p.leg(s, k * 0.23, ANKLE, 0, k * 0.35);
  }
  p.extra(BOXES, 1).extra(LIFT, lift);
}

function waiting(p: Pose, m: Moment): void {
  stand(p, m);
  const { s } = m;
  const tap = pulse(s * 1.25, 0.05, 0.35, 0.1) * pulse(s / 8, 0.05, 0.8, 0.02);
  const look = twitch(m.t);
  p.head(-0.48, look.ry * 0.9, look.rz * 0.5);
  p.face(0.1, 0.05, 0, look.ry, 0.8);
  p.arm(LEFT, -0.52, 0.62, 0.1, -0.5, 0, -1, -0.2, 0, 0);
  p.leg(LEFT, -0.2, ANKLE, 0.05, -0.3, -0.42 * tap);
}

function limit(p: Pose, m: Moment): void {
  stand(p, m);
  const { s, yaw, pitch } = m;
  const u = (s / 7) % 1;
  const check = u > 0.45 && u < 0.7 ? 1 : 0;
  const soft = pulse(s / 7, 0.44, 0.7, 0.05);
  const turn = clamp(yaw * 0.3, -0.5, 0.5);
  // He sits as a plush toy: legs straight, arms down, head to one side.
  p.hips(0, 0.17, -0.12, -0.08, turn, 0);
  p.chest(0.08, 0, 0);
  if (check) p.head(0.06, 0.34, -0.14);
  else p.head(-0.1 + pitch * 0.4, clamp(yaw, -1.05, 1.05) - turn, 0.2);
  p.face(0.5, 0.36, 0, check ? 0.5 : 0, check ? -0.8 : 0);
  const c = Math.cos(turn);
  const w = Math.sin(turn);
  for (const side of SIDES) {
    const x = signOf(side) * 0.23;
    const z = 0.34;
    p.leg(
      side,
      x * c + z * w,
      0.15,
      z * c - x * w,
      signOf(side) * 0.25 + turn,
      -1.35,
      turn + signOf(side) * 0.25,
    );
  }
  p.arm(LEFT, -0.52, 0.72, 0.2, -1, 0, -0.8, -0.3, 0, 0);
  p.arm(
    RIGHT,
    0.36,
    0.9 + 0.12 * soft,
    0.42,
    1,
    -0.5,
    -0.6,
    0.2 - 0.5 * soft,
    0,
    0.2 * soft * Math.sin(s * 15),
  );
  p.extra(CUP, 1);
}

function tuning(p: Pose, m: Moment): void {
  stand(p, m);
  const { s } = m;
  // He sings: a line, a breath, a line. The free arm goes up on the long note.
  const line = pulse(s / 4.8, 0.04, 0.86, 0.04);
  const long = pulse(s / 4.8, 0.5, 0.84, 0.08);
  const word = 0.5 + 0.5 * Math.sin(s * 9.5) * Math.sin(s * 3.1);
  const sway = Math.sin(s * 2.1);
  p.hips(0.035 * sway, HIPS - 0.008, 0, 0, 0, 0.045 * sway);
  p.chest(-0.06 - 0.12 * long, 0.08 * sway, -0.03 * sway);
  p.head(-0.12 - 0.2 * long, -0.12 + 0.12 * sway, 0.12 * sway);
  p.face(line * (0.35 + 0.55 * word * (1 - long) + 0.65 * long), 0.1 + 0.6 * long, 0);
  p.arm(LEFT, -0.3, 0.98 + 0.03 * long, 0.46, -1, -0.45, -0.5, -0.1, -0.8, 0);
  p.arm(
    RIGHT,
    0.6 + 0.16 * long,
    0.86 + 0.4 * long + 0.03 * sway,
    0.3,
    0.7,
    -0.6,
    -0.5,
    -0.3,
    0,
    0.5 * long,
  );
}

function stopped(p: Pose, m: Moment): void {
  stand(p, m);
  const wave = Math.sin(m.s * 2.7);
  p.chest(-0.05, 0, 0.06);
  p.face(0.55, 0.02, 0);
  p.arm(RIGHT, 0.7 + 0.1 * wave, 1.52 - 0.03 * wave, 0.1, 1, -0.3, -0.2, 0, 0, 0.1 - 0.3 * wave, 1);
}

function finished(p: Pose, m: Moment): void {
  stand(p, m);
  const { s } = m;
  const bob = Math.sin(s * 2.2);
  // He takes the free seat and puts his feet on a carton.
  p.hips(0.6, 0.45, 0.08, -0.5, -0.08, 0);
  p.chest(-0.06, 0, 0.0);
  p.head(0.2 + 0.03 * bob, twitch(m.t).ry * 0.5 - 0.1, 0.12 * bob);
  p.face(0.6 + 0.2 * bob, 0.5, 0);
  for (const side of SIDES) {
    const k = signOf(side);
    p.leg(
      side,
      REST_AT[0] + k * 0.14,
      0.4 + (side === LEFT ? 0.02 : 0),
      0.5,
      k * 0.2,
      -0.95 + 0.14 * bob * k,
    );
  }
  p.arm(RIGHT, 0.24, 1.46, -0.24, 1, 0.3, 0, -0.2, 0, 1.1);
  p.arm(LEFT, -0.5, 0.72, 0.28, -1, -0.2, -0.6, 0, 0, 0);
  p.extra(REST, 1).extra(TRAY, 1);
}

/** One heavy stamp and a slap on the seat. The bag comes out at the hit. */
function step(p: Pose, m: Moment): void {
  const { s } = m;
  stand(p, m);
  const { hit } = ACT_TIMES.step;
  const up = ramp(s, 0, 0.26) - (s > 0.3 ? clamp01((s - 0.3) / 0.11) ** 2 : 0);
  const after = s - hit;
  const shock = ring(after, 34, 9);
  p.hips(-0.05 * up, HIPS + 0.02 * up - 0.05 * Math.max(0, shock), 0, 0, 0.1, -0.09 * up);
  p.chest(-0.04 - 0.08 * up, 0.12, -0.12 * up);
  p.head(-0.14 + 0.06 * shock, s > hit ? 0 : 0.5, s > hit ? -0.16 : 0);
  p.face(s > hit ? 0.8 : 0.2, 0, 0);
  p.arm(RIGHT, 0.7, 0.86 + 0.62 * up, 0.0 + 0.1 * up, 1, 0.2, -0.4, 0.3, 0, -0.6 + 0.7 * up, 1);
  p.leg(LEFT, -0.2, ANKLE + 0.22 * up, 0.06 + 0.1 * up, -0.2);
  p.extra(SHAKE, after > 0 ? shock : 0);
}

/** Both arms go up, he drops with all his weight, and then he points at the bag. */
function task(p: Pose, m: Moment): void {
  const { s } = m;
  stand(p, m);
  const { hit } = ACT_TIMES.task;
  const air = clamp01((s - 0.42) / (hit - 0.42));
  const high = 4 * air * (1 - air);
  const crouch = ramp(s, 0, 0.28) - ramp(s, 0.36, 0.46);
  const after = s - hit;
  const shock = ring(after, 26, 6);
  const land = after > 0 ? Math.max(0, shock) : 0;
  const up = ramp(s, 0.26, 0.46) - ramp(s, hit - 0.08, hit + 0.08);
  const show = ramp(s, hit + 0.08, hit + 0.26);
  p.hips(0, HIPS - 0.14 * crouch + 0.2 * high - 0.13 * land, 0, 0.1 * crouch, 0, 0);
  p.chest(0.18 * crouch - 0.14 * up + 0.14 * land, 0.2 * show, 0);
  p.head(-0.14 - 0.12 * up + 0.1 * shock, s > hit + 0.3 ? 0.4 : 0, s > hit + 0.3 ? 0.14 : 0);
  p.face(0.3 + 0.7 * up + 0.4 * show, 0, 0);
  const mix = (a: number, b: number, c: number): number => a + (b - a) * up + (c - a) * show;
  p.arm(
    LEFT,
    mix(-0.5, -0.56, -0.34),
    mix(0.62, 1.52, 0.86),
    mix(0.1, 0.1, 0.36),
    -1,
    -0.3,
    -0.5,
    -0.1,
    0,
    0.1,
  );
  p.arm(
    RIGHT,
    mix(0.5, 0.56, 0.74),
    mix(0.62, 1.52, 0.86),
    mix(0.1, 0.1, 0.34),
    1,
    -0.2,
    -0.5,
    0,
    0,
    0,
  );
  for (const side of SIDES) {
    const k = signOf(side);
    p.leg(side, k * (0.19 + 0.05 * high), ANKLE + 0.2 * high, 0, k * 0.25, 0.25 * high);
  }
  p.extra(SHAKE, after > 0 ? shock * 1.6 : 0);
}

/** A robot dance: hard stops on each beat, one full turn of the head, and both arms up. */
function batch(p: Pose, m: Moment): void {
  const { s } = m;
  stand(p, m);
  const beat = s / 0.32;
  const n = Math.floor(beat);
  const go = smooth((beat - n) / 0.45);
  const at = (i: number): number => (i % 2 === 0 ? -1 : 1);
  const side = at(n - 1) + (at(n) - at(n - 1)) * go;
  const dance = 1 - ramp(s, 1.2, 1.32);
  const win = ramp(s, 1.86, ACT_TIMES.batch.hit);
  const wait = 1 - dance - win;
  p.hips(
    0.07 * side * dance,
    HIPS - 0.03 * (1 - Math.abs(side)) * dance - 0.02 * win,
    0,
    0,
    0,
    0.05 * side * dance,
  );
  p.chest(-0.04 - 0.1 * win, 0.3 * side * dance, -0.08 * side * dance);
  p.head(-0.14 - 0.1 * win, -0.4 * side * dance, 0.2 * side * dance);
  p.face(0.4 + 0.6 * win + 0.3 * dance * Math.abs(side), 0, 0);
  for (const a of SIDES) {
    const k = signOf(a);
    // One forearm points up and the other one down, like a robot of the eighties.
    const high = 0.5 + 0.5 * side * k;
    p.arm(
      a,
      k * (0.64 * dance + 0.5 * wait + 0.6 * win),
      (0.8 + 0.5 * high) * dance + 0.6 * wait + 1.53 * win,
      0.2 * dance + 0.06 * wait + 0.1 * win,
      k,
      -0.1 * dance - 0.3 * win,
      -0.5,
      0,
      0,
      0,
    );
    p.leg(
      a,
      k * (0.2 + 0.03 * win),
      ANKLE + 0.06 * dance * Math.max(0, -side * k) * (1 - go),
      0,
      k * 0.25,
    );
  }
}

/** The eyes go out, the jaw falls, and the head hangs. Then he starts with three hard looks. */
function restart(p: Pose, m: Moment): void {
  const { s } = m;
  const boot = ACT_TIMES.restart.hit;
  const off = ramp(s, 0.05, 0.5) - ramp(s, boot, boot + 0.2);
  const after = s - boot;
  stand(p, m);
  p.hips(0, HIPS - 0.05 * off, 0, 0.08 * off, 0, 0);
  p.chest(-0.04 + 0.24 * off, 0, 0.04 * off);
  if (after < 0) p.head(-0.14 + 0.24 * off, 0.1 * off, 0.34 * off);
  else if (after < 0.28) p.head(-0.2, -0.7, 0);
  else if (after < 0.56) p.head(-0.1, 0.7, 0);
  else p.head(-0.14, 0, after < 0.85 ? 0.35 : 0);
  p.face(0.2 + 0.9 * off, 0.12 + 0.2 * off, 0);
  const near = (a: number, b: number): number => a + (b - a) * off;
  p.arm(
    LEFT,
    near(-0.34, -0.46),
    near(0.86, 0.62),
    near(0.36, 0.26),
    near(-1, -0.5),
    near(-0.5, 0),
    near(-0.5, -1),
    -0.1,
    0,
    0.1,
  );
  p.arm(RIGHT, near(0.5, 0.46), near(0.585, 0.6), near(0.06, 0.28), 0.5, 0, -1);
  p.extra(SHAKE, 0.4 * ring(after, 30, 7));
}
