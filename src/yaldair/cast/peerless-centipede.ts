// The centipede of Peerless: an aura of the idle, and the four tendrils of the wake. It is a string
// of separate black ovals along a path that bends, with pincers at its head.
//
// The build measures the path of the idle one time, with the place, the turn, and the ground at
// each step. The tendrils make their paths new in each pose, from the time alone. In both, each
// segment only reads its own point of the path, so a pose needs no memory.
import {
  BufferGeometry,
  CatmullRomCurve3,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { type Vec3, clamp, clamp01, deg, ease, smooth } from '../../lib/box-kit';
import { SHOW } from './peerless-cycle';
import {
  SIZE,
  inkOnGround,
  type Aura,
  type AuraContext,
  type Ground,
  type Wake,
} from './peerless-kit';

// The path.

/** The distance between two measured points of the path of the idle. */
const STEP = 0.02;
/** The height of the middle of the body over the ground. */
const LIFT = 0.022;
/** Half the width of the body: how far to each side it feels the ground. */
const HALF = 0.09;
/** How soft the bends are, in model units. */
const BEND = 0.14;

/** A path that is ready to read. Each point has its place, its turn, and how near the ground is. */
interface Rail {
  readonly length: number;
  /** The distance between two of its points. */
  readonly step: number;
  readonly place: Float32Array;
  /** Quaternions. +z goes ahead, +y is the back of the centipede, x goes out to its legs. */
  readonly turn: Float32Array;
  /** 0 in the air, 1 on the ground. */
  readonly near: Float32Array;
}

/** A path while it is made: the points, and the direction of the back at each point. */
interface Draft {
  p: Vector3[];
  back: Vector3[];
}

/** Adds a curve around him. A knot is [angle in degrees, radius, height]. 90 degrees is his front. */
function around(draft: Draft, knots: readonly Vec3[]): void {
  // An angle counts as a length here, so the curve does not go too far between two near knots.
  const curve = new CatmullRomCurve3(knots.map(([a, r, y]) => new Vector3(deg(a), r, y)));
  const steps = (knots.length - 1) * 40;
  for (let i = 0; i <= steps; i++) {
    const { x: a, y: r, z: y } = curve.getPoint(i / steps);
    const p = new Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
    draft.p.push(p);
    // The belly looks at him, so the ovals stand upright.
    draft.back.push(new Vector3(p.x, 0, p.z).normalize().setY(0.5));
  }
}

/** Adds a curve that winds up around the grip of the blade. `angle` is the place of the blade. */
function wind(draft: Draft, [x, y, z]: Vec3, angle: number): void {
  for (let i = 0; i <= 120; i++) {
    const u = i / 120;
    const a = deg(angle + 200 - 350 * u);
    const out = new Vector3(Math.cos(a), 0, Math.sin(a));
    draft.p.push(new Vector3(x, y - 0.1 + 0.4 * u, z).addScaledVector(out, 0.05 + 0.09 * u));
    draft.back.push(out);
  }
}

/** Puts points at equal distances along the draft. */
function even({ p, back }: Draft): Draft {
  const out: Draft = { p: [], back: [] };
  let left = 0;
  for (let i = 1; i < p.length; i++) {
    const [a, b, m, n] = [p[i - 1], p[i], back[i - 1], back[i]];
    if (!a || !b || !m || !n) continue;
    const long = a.distanceTo(b);
    for (; left < long; left += STEP) {
      out.p.push(a.clone().lerp(b, left / long));
      out.back.push(m.clone().lerp(n, left / long));
    }
    left -= long;
  }
  return out;
}

/** Makes a row of points soft. `reach` is the number of neighbors on each side. */
function soften(row: Vector3[], reach: number): Vector3[] {
  return row.map((_, i) => {
    // Near an end the reach gets small, so the end stays where it is.
    const r = Math.min(reach, i, row.length - 1 - i);
    const sum = new Vector3();
    for (let j = i - r; j <= i + r; j++) sum.add(row[j] ?? sum);
    return sum.multiplyScalar(1 / (2 * r + 1));
  });
}

/** Measures a draft. The path stays above the ground and tilts with it. */
function rail(draft: Draft, ground: Ground): Rail {
  let { p, back } = even(draft);
  p = soften(p, Math.round(BEND / STEP));
  back = soften(back, Math.round(BEND / STEP));

  const side = new Vector3();
  const low: number[] = [];
  const tilt: Vector3[] = [];
  p.forEach((q, i) => {
    side.subVectors(p[i + 1] ?? q, p[i - 1] ?? q).setY(0);
    side.set(side.z, 0, -side.x).normalize();
    const mid = ground.height(q.x, q.z);
    const l = ground.height(q.x + side.x * HALF, q.z + side.z * HALF);
    const r = ground.height(q.x - side.x * HALF, q.z - side.z * HALF);
    low.push(Math.max(mid, (l + r) / 2) + LIFT);
    // The side to side slope of the ground, with a limit at the edge of a stone.
    tilt.push(new Vector3(0, 1, 0).addScaledVector(side, clamp((r - l) / (2 * HALF), -1.1, 1.1)));
  });
  // The path starts to climb a little before a step, so no segment goes into the stone.
  const reach = Math.round(HALF / STEP / 2);
  const top = low.map((_, i) =>
    low.slice(Math.max(0, i - reach), i + reach + 1).reduce((a, b) => Math.max(a, b), 0),
  );
  const flat = soften(
    top.map((y) => new Vector3(0, y, 0)),
    reach,
  );
  const lean = soften(tilt, reach * 2);
  const close = p.map((q, i) => {
    const y = flat[i]?.y ?? LIFT;
    q.y = Math.max(q.y, y);
    const g = smooth(1 - (q.y - y) / 0.3);
    const b = back[i]?.normalize();
    if (b) b.lerp(lean[i] ?? b, g);
    return new Vector3(g, 0, 0);
  });
  // The climb up a stone makes the path longer, so the points move to equal distances again.
  const near = even({ p, back: close }).back.map((g) => g.x);
  ({ p, back } = even({ p, back }));

  const n = p.length;
  const place = new Float32Array(n * 3);
  const turn = new Float32Array(n * 4);
  const [ahead, x, y] = [new Vector3(), new Vector3(), new Vector3()];
  const m = new Matrix4();
  const q = new Quaternion();
  const last = new Quaternion();
  for (let i = 0; i < n; i++) {
    const here = p[i] ?? ahead;
    here.toArray(place, i * 3);
    ahead.subVectors(p[Math.min(n - 1, i + 2)] ?? here, p[Math.max(0, i - 2)] ?? here).normalize();
    x.crossVectors(back[i] ?? here, ahead).normalize();
    y.crossVectors(ahead, x);
    q.setFromRotationMatrix(m.makeBasis(x, y, ahead));
    // The same turn has two signs. Neighbors take the same one, so a mix of two is correct.
    if (q.dot(last) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
    last.copy(q).toArray(turn, i * 4);
  }
  return { length: (n - 1) * STEP, step: STEP, place, turn, near: Float32Array.from(near) };
}

const spot = new Vector3();
const face = new Quaternion();
/** Reads a point of the path into `p` and `q`. Gives how near the ground is. */
function read(r: Rail, d: number, p: Vector3, q: Quaternion): number {
  const f = clamp(d, 0, r.length - r.step * 0.01) / r.step;
  const i = Math.floor(f);
  const u = f - i;
  p.fromArray(r.place, i * 3).lerp(spot.fromArray(r.place, i * 3 + 3), u);
  q.fromArray(r.turn, i * 4);
  face.fromArray(r.turn, i * 4 + 4);
  q.slerp(face, u);
  const g = r.near[i] ?? 0;
  return g + ((r.near[i + 1] ?? g) - g) * u;
}

// The shapes. x goes out to the legs, y is the back, z goes ahead.

/** A thin horn along a line in the flat plane of x and z, with a point at its end. */
function horn(line: readonly Vec3[], thick: readonly number[], sides: number): BufferGeometry {
  const points = line.map((p) => new Vector3(...p));
  const rings = points.map((p, i) => {
    const ahead = new Vector3().subVectors(points[i + 1] ?? p, points[i - 1] ?? p).normalize();
    const a = new Vector3().crossVectors(Y, ahead).normalize();
    const b = new Vector3().crossVectors(ahead, a);
    return Array.from({ length: sides }, (_, j) => {
      const w = (j / sides) * Math.PI * 2;
      const t = thick[i] ?? 0;
      return p
        .clone()
        .addScaledVector(a, Math.cos(w) * t)
        .addScaledVector(b, Math.sin(w) * t);
    });
  });
  const xyz: number[] = [];
  for (let i = 0; i + 1 < rings.length; i++) {
    for (let j = 0; j < sides; j++) {
      const [a, b] = [rings[i]?.[j], rings[i]?.[(j + 1) % sides]];
      const [c, d] = [rings[i + 1]?.[j], rings[i + 1]?.[(j + 1) % sides]];
      if (!a || !b || !c || !d) continue;
      for (const v of [a, b, c]) xyz.push(v.x, v.y, v.z);
      if ((thick[i + 1] ?? 0) > 0) for (const v of [b, d, c]) xyz.push(v.x, v.y, v.z);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  return shape;
}

/** An oval with its points at both ends of x. */
function oval(size: Vec3, around: number, along: number): BufferGeometry {
  return new SphereGeometry(1, around, along).rotateZ(Math.PI / 2).scale(...size);
}

/** The distance between two segments. */
const GAP = 0.138;
/** The joint of the pincer on the +x side, in the space of the head. */
const JOINT = { x: 0.05, z: 0.04 } as const;
/** How far a leg swings, in radians. */
const SWING = 0.3;
/** The thickness of an oval that lies on the ground, as a part of its thickness in the air. */
const PRESS = 0.2;

// The body.

const place = new Vector3();
const turn = new Quaternion();
const size = new Vector3();
const base = new Matrix4();
const own = new Matrix4();
const limb = new Matrix4();
const joint = new Vector3();
const spin = new Quaternion();
const Y = new Vector3(0, 1, 0);
const ZERO = new Vector3();
/** The two sides of the body. The -x side is the mirror of the +x side. */
const SIDES = [
  { sign: 1, mirror: new Vector3(1, 1, 1) },
  { sign: -1, mirror: new Vector3(-1, 1, 1) },
] as const;

/** The ovals, legs, heads, and pincers of one or more centipedes, in four draw calls. */
interface Bodies {
  readonly root: Group;
  begin(): void;
  /**
   * Draws one centipede on a path. head: how far its head is. count: the number of its segments.
   * scale: its size. clock: the beat of the legs. k: how much of it is there, 1 to 0. It goes from
   * the tail to the head. tip: a branch has no head, and gets thin over this distance.
   */
  draw(
    path: Rail,
    head: number,
    count: number,
    scale: number,
    clock: number,
    k: number,
    tip?: number,
  ): void;
  end(): void;
}

/** most: the largest number of segments. heads: the number of heads. sides: the sides of an oval. */
function bodies(most: number, heads: number, sides: number): Bodies {
  const root = new Group();
  const make = (shape: BufferGeometry, n: number): InstancedMesh => {
    const mesh = new InstancedMesh(shape, inkOnGround(), n);
    // It moves all the time, so a bounding sphere from one frame is wrong in the next.
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  };
  const ovals = make(oval([0.1, 0.036, 0.033], sides, 4), most);
  // A leg is a short stroke beside the oval, as a pen draws it.
  const stroke: Vec3[] = [
    [0.112, 0, 0.006],
    [0.168, 0, -0.02],
  ];
  const legs = make(horn(stroke, [0.009, 0], 3), most * 2);
  const headOvals = make(oval([0.1, 0.05, 0.07], 8, 6).translate(0, 0, 0.02), heads);
  const hook: Vec3[] = [
    [-0.02, 0, 0],
    [0.06, 0, 0.07],
    [0.055, 0, 0.15],
    [-0.01, 0, 0.215],
    [-0.06, 0, 0.22],
  ];
  const pincers = make(horn(hook, [0.02, 0.034, 0.03, 0.016, 0], 4), heads * 2);
  const all = [ovals, legs, headOvals, pincers];
  const put = (mesh: InstancedMesh, m: Matrix4): void => {
    mesh.setMatrixAt(mesh.count++, m);
  };

  return {
    root,
    begin() {
      for (const mesh of all) mesh.count = 0;
    },
    draw(path, head, count, scale, clock, k, tip = 0) {
      for (let i = 0; i < count; i++) {
        const d = head - i * GAP * scale;
        if (d <= 0 || d >= path.length) continue;
        const u = i / (count - 1);
        const there = clamp01(k * 1.7 - u * 0.7) * Math.min(1, d / 0.16, (path.length - d) / 0.16);
        if (there <= 0) continue;
        const near = read(path, d, place, turn);
        // Slim at the neck, full in the front half, thin at the tail. A branch is thin at its tip.
        const wide =
          tip > 0
            ? 0.35 + 0.65 * smooth((head - d) / tip)
            : i === 0
              ? 1
              : (0.45 + 0.55 * smooth((1 - u) * 1.8)) * (i === 1 ? 0.8 : 1);
        const s = scale * wide * there;
        size.set(s, s * (1 + (PRESS - 1) * near), s);
        base.compose(place, turn, size);
        if (i === 0 && tip === 0) {
          put(headOvals, base);
          const bite = 0.12 + 0.3 * Math.max(0, Math.sin(clock * 0.37)) ** 2;
          for (const { sign, mirror } of SIDES) {
            joint.set(JOINT.x * sign, 0, JOINT.z);
            own.compose(joint, spin.setFromAxisAngle(Y, bite * sign), mirror);
            put(pincers, limb.multiplyMatrices(base, own));
          }
          continue;
        }
        put(ovals, base);
        for (const { sign, mirror } of SIDES) {
          // The legs move one after the other along the body, and the two sides take turns.
          const beat = clock - i * 0.95 + (sign > 0 ? 0 : Math.PI);
          own.compose(ZERO, spin.setFromAxisAngle(Y, Math.sin(beat) * SWING * sign), mirror);
          put(legs, limb.multiplyMatrices(base, own));
        }
      }
    },
    end() {
      for (const mesh of all) {
        mesh.visible = mesh.count > 0;
        mesh.instanceMatrix.needsUpdate = true;
      }
    },
  };
}

// The idle.

/**
 * The circle on the ground. It goes over the edge of the rubble at his sides and behind him, and
 * it stays outside of the rubble in front of him, where his feet are.
 */
function circle(ground: Ground): (a: number) => number {
  const edges: number[] = [];
  for (let i = 0; i < 72; i++) {
    let r: number = SIZE.reach;
    while (r > 0.4 && ground.height(Math.cos(deg(i * 5)) * r, Math.sin(deg(i * 5)) * r) < 0.05)
      r -= 0.02;
    edges.push(r);
  }
  const soft = edges.map((_, i) => {
    let sum = 0;
    for (let j = -5; j <= 5; j++) sum += edges[(i + j + 72) % 72] ?? 0;
    return sum / 11;
  });
  return (a) => {
    const f = (((a % 360) + 360) % 360) / 5;
    const i = Math.floor(f);
    const [r0, r1] = [soft[i % 72] ?? 1, soft[(i + 1) % 72] ?? 1];
    const front = Math.max(0, Math.sin(deg(a))) ** 2;
    const r = r0 + (r1 - r0) * (f - i) - 0.13 + 0.36 * front + 0.035 * Math.sin(deg(a * 7));
    return clamp(r, 0.62, SIZE.reach - 0.15);
  };
}

/** The knots of the circle from one angle to another. They are far below, so the ground wins. */
function lap(ring: (a: number) => number, from: number, to: number): Vec3[] {
  const n = Math.ceil(Math.abs(to - from) / 12);
  return Array.from({ length: n + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / n;
    return [a, ring(a), -0.3];
  });
}

/** The seconds that it needs to dry up at the end of its show. */
const DRY = 1.8;

/**
 * The aura of the idle. A long string of flat black ovals comes out of the guard of the blade. It
 * winds down around him and lies down flat. On the ground it crawls as a drawing, over the rubble
 * and the floor. Then it dries up.
 */
export function buildCentipede({ ground, marks }: AuraContext): Aura {
  const [x, y, z] = marks.sword;
  /** The angle of the blade around him, in degrees. */
  const b = (Math.atan2(z, x) * 180) / Math.PI;
  const ring = circle(ground);
  const draft: Draft = { p: [], back: [] };
  wind(draft, marks.sword, b);
  around(draft, [
    [b - 50, 0.76, y + 0.44],
    [b - 120, 0.78, y + 0.52],
    [b - 210, 0.8, y + 0.28],
    [b - 300, 0.84, y - 0.3],
    [b - 390, 0.82, y - 0.28],
    [b - 480, 0.8, y - 0.1],
    [b - 570, 0.82, y - 0.45],
    [b - 660, 0.88, y - 0.82],
    [b - 720, ring(b - 720), 0.25],
    ...lap(ring, b - 765, b - 1390),
  ]);
  const path = rail(draft, ground);
  const count = 54;
  const body = bodies(count, 1, 6);
  const length = SHOW.centipede;
  return {
    root: body.root,
    length,
    pose(s, _t, k) {
      const head = path.length * Math.min(1, s / (length - DRY * 0.6));
      body.begin();
      body.draw(path, head, count, 1, head * 7, Math.min(k, (length - s) / DRY));
      body.end();
    },
  };
}

// The wake.

/**
 * One tendril. It leaves him in its own direction, in its own flat plane, so its loops show from
 * the front.
 */
interface Arm {
  /** Its direction in the plane, in radians: 0 is his left hand side, up is positive. */
  readonly aim: number;
  /** The way that its end curls: 1 or -1. */
  readonly curl: number;
  /** How far it is in its round at t = 0, so the four do not lash at the same time. */
  readonly start: number;
  /** The plane: across, up, and toward the viewer. */
  readonly across: Vector3;
  readonly up: Vector3;
  readonly front: Vector3;
}
/** aim, turn, lean: in degrees. The plane turns about the upright line, and it leans back. */
function arm(aim: number, curl: number, start: number, turn: number, lean: number): Arm {
  const across = new Vector3(Math.cos(deg(turn)), 0, Math.sin(deg(turn)));
  const front = new Vector3(-across.z, 0, across.x);
  const up = new Vector3(0, Math.cos(deg(lean)), 0).addScaledVector(front, -Math.sin(deg(lean)));
  front.crossVectors(across, up);
  return { aim: deg(aim), curl, start, across, up, front };
}
/** The four directions: two high, two low. One of them starts a lash in each second. */
const ARMS: readonly Arm[] = [
  arm(27, -1, 0, -16, 16),
  arm(153, 1, 0.5, 16, 16),
  arm(-20, -1, 0.75, 8, 12),
  arm(200, 1, 0.25, -8, 12),
];
/** The seconds from one lash of an arm to its next lash. */
const ROUND = 4;
/** The part of the round that the strike takes. The rest is the slow way back. */
const STRIKE = 0.22;
/** The length of an arm at rest, and how much longer the strike makes it. */
const ARM = 2.35;
const THROW = 0.65;

/** A path that a pose makes new each time, with the heading in the plane at each point. */
interface Live extends Rail {
  length: number;
  readonly heading: Float32Array;
}
/** The largest number of points of a live path. */
const NODES = 72;
function live(): Live {
  return {
    length: 0,
    step: 0.06,
    place: new Float32Array(NODES * 3),
    turn: new Float32Array(NODES * 4),
    near: new Float32Array(NODES),
    heading: new Float32Array(NODES),
  };
}

/** A number from -1 to 1 that belongs to lash n of arm j. */
function chance(n: number, j: number): number {
  const x = Math.sin(n * 12.9898 + j * 78.233) * 43758.5453;
  return (x - Math.floor(x)) * 2 - 1;
}

/**
 * The state of a lash. out: 0 (drawn back) to 1 (thrown out). whip: 0 to 1, the end swings past its
 * aim. aim: where it points, -1 to 1.
 */
const lash = { out: 0, whip: 0, aim: 0 };
/**
 * Sets `lash` for arm j at time t. All parts of it start and stop slowly, so nothing jumps. The arm
 * turns to its next aim while it draws back.
 */
function lashAt(t: number, start: number, j: number): void {
  const round = t / ROUND + start + 8;
  const n = Math.floor(round);
  const x = round - n;
  lash.out = x < STRIKE ? smooth(x / STRIKE) : 1 - smooth((x - STRIKE) / (1 - STRIKE));
  lash.whip = x < 0.28 ? smooth((x - 0.1) / 0.18) : 1 - smooth((x - 0.28) / 0.4);
  lash.aim = chance(n, j) + (chance(n + 1, j) - chance(n, j)) * smooth((x - 0.35) / 0.65);
}

const stepAhead = new Vector3();
const stepSide = new Vector3();
const stepBack = new Vector3();
const stepPlace = new Vector3();
const stepTurn = new Quaternion();
const lastTurn = new Quaternion();
const stepBasis = new Matrix4();
/**
 * Writes point i of a live path at `stepPlace`, and moves `stepPlace` one step ahead. heading: the
 * direction in the plane of the arm. deep: how much it also goes toward the viewer.
 */
function lay(
  path: Live,
  i: number,
  { across, up, front }: Arm,
  heading: number,
  deep: number,
): void {
  stepAhead
    .copy(across)
    .multiplyScalar(Math.cos(heading))
    .addScaledVector(up, Math.sin(heading))
    .addScaledVector(front, deep)
    .normalize();
  stepSide.crossVectors(front, stepAhead).normalize();
  stepBack.crossVectors(stepAhead, stepSide);
  stepTurn.setFromRotationMatrix(stepBasis.makeBasis(stepSide, stepBack, stepAhead));
  if (i > 0 && stepTurn.dot(lastTurn) < 0)
    stepTurn.set(-stepTurn.x, -stepTurn.y, -stepTurn.z, -stepTurn.w);
  lastTurn.copy(stepTurn).toArray(path.turn, i * 4);
  stepPlace.toArray(path.place, i * 3);
  path.heading[i] = heading;
  stepPlace.addScaledVector(stepAhead, path.step);
}

/** How much a path must turn at `stepPlace` to stay over the flowers and under the top. */
function steer(a: Arm): number {
  const low = smooth((1.35 - stepPlace.y) / 0.85);
  const high = smooth((stepPlace.y - 2.4) / 0.6);
  return (low * 7.5 - high * 3.8) * Math.sign(Math.cos(a.aim));
}
/** How near the largest distance from him is: 0 to 1. There, an arm curls in. */
function far(): number {
  return smooth((Math.hypot(stepPlace.x, stepPlace.z) - 1.75) / 0.6);
}

/** The size of an arm, and the number of its segments. */
const ARM_SCALE = 1.35;
const ARM_COUNT = 17;
/** The branches of an arm: the segment where each one starts, its side, size, count, and length. */
const FORKS = [
  { at: 6, side: 1, scale: 0.9, count: 9, long: 1.05 },
  { at: 10, side: -1, scale: 0.8, count: 8, long: 0.85 },
] as const;

/**
 * The tendrils of the wake. Four strings of black ovals reach away from his back, fork, and curl at
 * their ends. Each one lashes out fast, swings past its aim, and draws back slowly.
 */
export function buildTendrils({ marks }: AuraContext): Wake {
  const [x, y, z] = marks.floatChest;
  const most = ARM_COUNT + FORKS[0].count + FORKS[1].count;
  const body = bodies(most * ARMS.length, ARMS.length, 5);
  const main = live();
  const twig = live();

  function drawArm(a: Arm, j: number, k: number, t: number): void {
    lashAt(t, a.start, j);
    // The two low arms start lower on his back. They are straighter, so they are shorter.
    const low = Math.sin(a.aim) < 0;
    const head = (ARM + THROW * lash.out) * (low ? 0.88 : 0.97) * ease(k);
    main.length = head + 0.2;
    stepPlace.set(x, low ? y - 0.4 : y, z - 0.12);
    let turned = 0;
    const nodes = Math.min(NODES, Math.ceil(main.length / main.step) + 2);
    for (let i = 0; i < nodes; i++) {
      const l = i * main.step;
      // The lash runs along the arm: a point far from him moves later than a near one.
      lashAt(t - l * 0.05, a.start, j);
      const end = smooth((l - (head - 1.55)) / 0.8);
      turned += (3.1 - 2.4 * lash.out - 2.2 * lash.whip) * end * main.step;
      turned += (3 * far() + a.curl * steer(a)) * main.step;
      const wave = Math.sin(l * 2.6 - t * 1.6 + j * 2) * smooth(l / 0.8) * (1 - 0.6 * end);
      const heading =
        a.aim +
        lash.aim * 0.22 +
        wave * (0.62 - 0.27 * lash.out) +
        a.curl * (turned - 0.45 * (1 - smooth(l / 1.5)));
      lay(main, i, a, heading, 0.3 * Math.sin(l * 1.9 - t * 0.9 + j));
    }
    body.draw(main, head, ARM_COUNT, ARM_SCALE, t * 5 + j, 1);

    for (const fork of FORKS) {
      // A branch holds on to one segment of the arm and goes out with it.
      const root = head - fork.at * GAP * ARM_SCALE;
      const there = smooth((root - 0.1) / 0.6);
      if (there <= 0) continue;
      read(main, root, stepPlace, stepTurn);
      const node = Math.floor(root / main.step);
      const near = main.heading[node] ?? 0;
      const from = near + ((main.heading[node + 1] ?? near) - near) * (root / main.step - node);
      const side = fork.side * a.curl;
      lashAt(t - 0.25 - fork.at * 0.03, a.start, j);
      const open = lash.out;
      const long = fork.long * (0.95 - 0.2 * open);
      twig.length = long + 0.2;
      const twigs = Math.min(NODES, Math.ceil(twig.length / twig.step) + 2);
      let bent = 0.75 - 0.2 * open;
      for (let i = 0; i < twigs; i++) {
        const l = i * twig.step;
        const curl = (3.4 - 2 * open) * smooth(l / 0.9);
        bent += (0.6 + curl + 2 * far() + side * steer(a)) * twig.step;
        const wave = 0.25 * Math.sin(l * 2.5 - t * 1.9 + j + fork.at) * smooth(l / 0.6);
        lay(twig, i, a, from + side * bent + wave, 0.35 * side);
      }
      body.draw(twig, long, fork.count, fork.scale * there, t * 5 + j, 1, 0.8);
    }
  }

  return {
    root: body.root,
    pose(k, t) {
      body.begin();
      // At k = 0 the arms have no length, so nothing shows.
      for (let j = 0; j < ARMS.length; j++) {
        const a = ARMS[j];
        if (a) drawArm(a, j, k, t);
      }
      body.end();
    },
  };
}
