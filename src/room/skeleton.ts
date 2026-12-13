// The running skeleton, built from boxes. It faces +x, and its near side is +z (toward the
// viewer). To make it run to the left, the caller sets root.scale.x to a negative value.
import { Group, Matrix4, Quaternion, Vector3, type PerspectiveCamera } from 'three';
import { smoothstep } from '../lib/ease';
import { createKit, createPaint, type Kit, type Vec3 } from './kit';

export interface Skeleton {
  /** On the ground, below the hips. */
  readonly root: Group;
  /** The skull. Its pivot is at the top of the neck, and the face looks along its +x. */
  readonly head: Group;
  /**
   * Sets the run pose. `phase` is the stride, 0 to 1 for one stride. `progress` is the part
   * of the run that is done, 0 to 1. From 0.4 to 0.43 the skull snaps to the camera. It looks
   * at the lens up to 0.6 and then turns back to the front by 0.68. The camera position
   * must be in world space.
   */
  pose(phase: number, progress: number, camera: PerspectiveCamera): void;
}

const BONE = '#e9dcbf'; // near side, skull, ribs
const FAR = '#b9a582'; // far limbs, darker so the two sides stay apart
const SPINE = '#d4c19c';
const TEETH = '#f7f1e3';
const DARK = '#2b221d';

const THIGH = 0.46;
const SHIN = 0.44;
const UPPER_ARM = 0.34;
const FOREARM = 0.3;
const LEAN = 0.42; // forward lean of the spine, radians
const FINGER_TILT = 0.35;
const TAU = Math.PI * 2;

// Leg keys over one leg cycle t (0 = the leg reaches forward, 0.25 = under the body).
// Flat pairs: time, value. Angles in radians. A positive angle swings forward.
const HIP_KEYS = [
  0, 0.62, 0.12, 0.4, 0.25, 0.06, 0.42, -0.52, 0.55, -0.42, 0.7, 0.15, 0.85, 0.95, 0.94, 0.9,
];
const KNEE_KEYS = [
  0, -0.18, 0.12, -0.5, 0.25, -0.62, 0.4, -0.26, 0.52, -1.1, 0.64, -2.2, 0.76, -2.25, 0.86, -1.5,
  0.94, -0.6,
];
const ANKLE_KEYS = [
  0, -0.45, 0.12, -0.02, 0.25, 0.58, 0.38, 0.12, 0.46, -0.45, 0.56, -0.4, 0.7, 0.15, 0.85, 0.25,
  0.94, -0.1,
];

interface Leg {
  readonly hip: Group;
  readonly knee: Group;
  readonly ankle: Group;
  /** Distance from the ankle back to the heel. */
  readonly heel: number;
  /** Height of the ankle above the sole. */
  readonly sole: number;
}

interface Arm {
  readonly shoulder: Group;
  readonly elbow: Group;
  readonly wrist: Group;
}

/** Cyclic Catmull-Rom curve through [phase, angle, ...] keys. The first phase is 0. */
function sample(keys: readonly number[], phase: number): number {
  const t = phase - Math.floor(phase);
  const n = keys.length;
  let i = 0;
  while (i + 2 < n && keys[i + 2]! <= t) i += 2;
  const end = i + 2 === n ? 1 : keys[i + 2]!;
  const u = (t - keys[i]!) / (end - keys[i]!);
  const a = keys[(i + n - 1) % n]!;
  const b = keys[i + 1]!;
  const c = keys[(i + 3) % n]!;
  const d = keys[(i + 5) % n]!;
  return 0.5 * (2 * b + u * (c - a + u * (2 * a - 5 * b + 4 * c - d + u * (3 * (b - c) + d - a))));
}

/** A fast turn with a small overshoot, so the snap reads as a jolt. */
function snap(x: number): number {
  const v = Math.min(1, Math.max(0, x)) - 1;
  const c = 2.2;
  return 1 + (c + 1) * v * v * v + c * v * v;
}

function joint(parent: Group, x = 0, y = 0, z = 0): Group {
  const g = new Group();
  g.position.set(x, y, z);
  parent.add(g);
  return g;
}

export function buildSkeleton(): Skeleton {
  const paint = createPaint();
  const kits: Kit[] = [];

  /** The kit for the rigid parts of one joint. */
  function parts(parent: Group): Kit {
    const kit = createKit(paint);
    parent.add(kit.group);
    kits.push(kit);
    return kit;
  }

  // A cartoon bone that hangs down -y from its joint: a shaft with a knob at each end.
  // The gaps at both ends keep the joints open.
  function bone(kit: Kit, color: string, len: number, t: number): void {
    const a = 0.035;
    const b = len - 0.035;
    kit.box([t, b - a - t * 1.4, t], [0, -(a + b) / 2, 0], color);
    kit.box([t * 1.6, t * 0.75, t * 1.45], [0, -a - t * 0.38, 0], color);
    kit.box([t * 1.6, t * 0.75, t * 1.45], [0, -b + t * 0.38, 0], color);
  }

  function makeLeg(parent: Group, z: number, color: string): Leg {
    const hip = joint(parent, 0, -0.02, z);
    bone(parts(hip), color, THIGH, 0.085);
    const knee = joint(hip, 0, -THIGH, 0);
    bone(parts(knee), color, SHIN, 0.072);
    const ankle = joint(knee, 0, -SHIN, 0);
    const foot = parts(ankle);
    foot.box([0.13, 0.05, 0.09], [0, -0.035, 0], color);
    for (let i = -1; i <= 1; i++) foot.box([0.12, 0.035, 0.022], [0.14, -0.04, i * 0.032], color);
    return { hip, knee, ankle, heel: 0.065, sole: 0.06 };
  }

  function makeArm(parent: Group, z: number, color: string): Arm {
    const shoulder = joint(parent, 0.02, 0.54, z);
    bone(parts(shoulder), color, UPPER_ARM, 0.065);
    const elbow = joint(shoulder, 0, -UPPER_ARM, 0);
    bone(parts(elbow), color, FOREARM, 0.055);
    const wrist = joint(elbow, 0, -FOREARM, 0);
    const hand = parts(wrist);
    hand.box([0.08, 0.08, 0.06], [0, -0.05, 0], color);
    // The fingers hang 0.1 below the wrist and curl forward.
    const cos = Math.cos(FINGER_TILT);
    const sin = Math.sin(FINGER_TILT);
    const curl: Vec3 = [0, 0, FINGER_TILT];
    for (let i = -1; i <= 1; i++) {
      const x = i * 0.028;
      const y = -0.05;
      hand.box([0.018, 0.1, 0.03], [x * cos - y * sin, -0.1 + x * sin + y * cos, 0], color, curl);
    }
    return { shoulder, elbow, wrist };
  }

  const root = new Group();
  const body = joint(root);
  const pelvis = joint(body);
  const hips = parts(pelvis);
  for (const s of [-1, 1]) hips.box([0.18, 0.15, 0.07], [0.01, 0.04, s * 0.13], BONE);
  hips.box([0.1, 0.13, 0.1], [-0.06, 0.05, 0], SPINE);
  hips.box([0.06, 0.05, 0.32], [0.08, -0.03, 0], BONE);
  const legF = makeLeg(pelvis, -0.12, FAR);
  const legN = makeLeg(pelvis, 0.12, BONE);

  const spine = joint(body, -0.04, 0.08, 0);
  const back = parts(spine);
  for (let i = 0; i < 6; i++) back.box([0.075, 0.06, 0.08], [-0.05, 0.04 + i * 0.085, 0], SPINE);
  const chest = joint(spine);
  const ribs = parts(chest);
  for (let i = 0; i < 4; i++) {
    const y = 0.26 + i * 0.07;
    const w = 0.17 + i * 0.012;
    ribs.box([0.26, 0.04, 0.035], [0.05, y, w], BONE);
    ribs.box([0.26, 0.04, 0.035], [0.05, y, -w], FAR);
    ribs.box([0.035, 0.04, 2 * w - 0.12], [0.175, y, 0], BONE);
  }
  ribs.box([0.045, 0.25, 0.06], [0.19, 0.38, 0], BONE); // breastbone
  ribs.box([0.06, 0.045, 0.54], [0.07, 0.55, 0], BONE); // collar bone
  const armF = makeArm(chest, -0.29, FAR);
  const armN = makeArm(chest, 0.29, BONE);
  const neck = joint(chest, -0.02, 0.57, 0);
  const neckBones = parts(neck);
  neckBones.box([0.07, 0.04, 0.07], [0, 0.02, 0], SPINE);
  neckBones.box([0.07, 0.04, 0.07], [0, 0.07, 0], SPINE);
  const headPitch = joint(neck, 0.02, 0.1, 0);

  // The skull. The face looks along +x.
  const head = joint(headPitch);
  const skull = parts(head);
  skull.box([0.4, 0.3, 0.38], [0.02, 0.23, 0], BONE); // cranium
  skull.box([0.07, 0.045, 0.36], [0.215, 0.36, 0], BONE); // brow ridge
  skull.box([0.2, 0.08, 0.3], [-0.07, 0.06, 0], BONE); // back of the skull
  skull.box([0.1, 0.09, 0.3], [0.17, 0.045, 0], BONE); // upper jaw
  for (const s of [-1, 1]) skull.box([0.035, 0.13, 0.13], [0.222, 0.235, s * 0.092], DARK);
  skull.box([0.03, 0.065, 0.05], [0.222, 0.125, 0], DARK); // nose
  // A dark mouth behind the teeth, so the open jaw reads as a hole.
  skull.box([0.12, 0.12, 0.26], [0.12, -0.02, 0], DARK);
  for (let i = -2; i <= 2; i++) skull.box([0.04, 0.05, 0.036], [0.205, -0.02, i * 0.052], TEETH);
  for (const s of [-1, 1]) skull.box([0.036, 0.05, 0.03], [0.17, -0.02, s * 0.145], TEETH);

  // A long lower jaw, with the hinge near the back of the skull.
  const jaw = joint(head, -0.04, 0.03, 0);
  const chin = parts(jaw);
  chin.box([0.09, 0.07, 0.3], [0.24, -0.13, 0], BONE);
  for (const s of [-1, 1]) {
    chin.box([0.24, 0.05, 0.035], [0.11, -0.13, s * 0.14], BONE); // body of the jaw
    chin.box([0.05, 0.1, 0.035], [0, -0.06, s * 0.14], BONE); // up to the hinge
    chin.box([0.036, 0.045, 0.03], [0.15, -0.085, s * 0.135], TEETH);
  }
  for (let i = -2; i <= 2; i++) chin.box([0.04, 0.045, 0.034], [0.245, -0.075, i * 0.052], TEETH);

  for (const kit of kits) kit.fuse();

  /** Sets the joint angles of one leg and gives the height of its lowest point below the hip joint. */
  function setLeg(leg: Leg, t: number): number {
    const h = sample(HIP_KEYS, t);
    const k = sample(KNEE_KEYS, t);
    const a = sample(ANKLE_KEYS, t);
    leg.hip.rotation.z = h;
    leg.knee.rotation.z = k;
    leg.ankle.rotation.z = a;
    const s = h + k;
    const f = s + a;
    const ankleY =
      leg.hip.position.y + leg.knee.position.y * Math.cos(h) + leg.ankle.position.y * Math.cos(s);
    const tilt = Math.sin(f);
    return ankleY - leg.sole * Math.cos(f) + Math.min(-leg.heel * tilt, 0.2 * tilt);
  }

  function setArm(arm: Arm, t: number): void {
    const c = Math.cos(TAU * (t + 0.03));
    arm.shoulder.rotation.z = 0.35 + 0.95 * c;
    arm.elbow.rotation.z = 1.55 + 0.35 * c;
    arm.wrist.rotation.z = -0.15 - 0.1 * c;
  }

  // The sprint: a strong forward lean, the skull pushed out, the elbows pumping, and big
  // scissor legs with a high heel lift.
  function run(phase: number): void {
    const opposite = (phase + 0.5) % 1;
    const ground = -Math.min(setLeg(legN, phase), setLeg(legF, opposite));
    setArm(armN, opposite);
    setArm(armF, phase);

    // The sprint curve was drawn for a 1.04-unit leg. Scale it to keep each footfall.
    const air = (1.03 + 0.05 * Math.cos(TAU * 2 * (phase - 0.02))) * ((THIGH + SHIN) / 1.04);
    body.position.y = Math.max(ground, air - legN.hip.position.y);
    const swing = Math.cos(TAU * phase);
    pelvis.rotation.y = 0.1 * swing;
    spine.rotation.z = -LEAN - 0.03 * Math.cos(TAU * 2 * phase);
    chest.rotation.y = -0.16 * swing;
    neck.rotation.z = -0.32;
    headPitch.rotation.z = 0.1 - spine.rotation.z - neck.rotation.z;
    head.rotation.set(0, -0.64 + 0.16 * swing, 0);
  }

  function chatter(phase: number, look: number): void {
    const bob = 0.5 + 0.5 * Math.sin(2 * TAU * phase - 1.2);
    jaw.rotation.z = -(0.32 + 0.22 * bob) * (1 - look) - 0.62 * look;
  }

  const forward = new Vector3();
  const up = new Vector3();
  const side = new Vector3();
  const basis = new Matrix4();
  const gaze = new Quaternion();

  function pose(phase: number, progress: number, camera: PerspectiveCamera): void {
    run(phase);
    const look =
      progress < 0.6 ? snap((progress - 0.4) / 0.03) : 1 - smoothstep((progress - 0.6) / 0.08);
    if (look > 0) {
      // Move the lens into neck space. This includes the reflection for a run to the left and
      // cancels the twist of the shoulders on each stride.
      headPitch.updateWorldMatrix(true, false);
      basis.copy(headPitch.matrixWorld).invert();
      forward.copy(camera.position).applyMatrix4(basis).normalize();
      up.set(0, 1, 0).transformDirection(basis);
      side.crossVectors(forward, up).normalize();
      up.crossVectors(side, forward);
      gaze.setFromRotationMatrix(basis.makeBasis(forward, up, side));
      head.quaternion.slerp(gaze, look);
    }
    chatter(phase, look);
  }

  run(0);
  chatter(0, 0);
  return { root, head, pose };
}
