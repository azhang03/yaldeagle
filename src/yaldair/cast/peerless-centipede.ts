// The centipede of Peerless: an aura of the idle, and the four tendrils of the wake. It is a string
// of separate black ovals along a path that coils, with pincers at its head.
//
// A path is measured once at the build, with the place, the turn, and the ground for each step. In
// a frame, each segment only reads its own point of the path. So a pose needs no memory.
import {
  BoxGeometry,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshBasicMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { type Vec3, clamp, clamp01, deg, ease, smooth } from '../../lib/box-kit';
import { createRandom } from '../../lib/rng';
import {
  INK,
  SIZE,
  inkOnGround,
  type Aura,
  type AuraContext,
  type Ground,
  type Versions,
  type Wake,
} from './peerless-kit';

// The path.

/** The distance between two measured points of a path. */
const STEP = 0.02;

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
function around(
  draft: Draft,
  knots: readonly Vec3[],
  { straight = false, lean = 0.5 }: { straight?: boolean; lean?: number } = {},
): void {
  // An angle counts as a length here, so the curve does not go too far between two near knots.
  const curve = new CatmullRomCurve3(knots.map(([a, r, y]) => new Vector3(deg(a), r, y)));
  const steps = (knots.length - 1) * 40;
  for (let i = 0; i <= steps; i++) {
    let p: Vector3;
    if (straight) {
      const j = Math.min(knots.length - 2, Math.floor(i / 40));
      p = onCircle(knots[j]).lerp(onCircle(knots[j + 1]), i / 40 - j);
    } else {
      const n = curve.getPoint(i / steps);
      p = onCircle([n.x / deg(1), n.y, n.z]);
    }
    draft.p.push(p);
    // The belly looks at him, so the ovals stand upright and the legs go up and down.
    draft.back.push(new Vector3(p.x, 0, p.z).normalize().setY(lean));
  }
}
function onCircle([a, r, y]: Vec3 = [0, 0, 0]): Vector3 {
  return new Vector3(Math.cos(deg(a)) * r, y, Math.sin(deg(a)) * r);
}

/** Adds a curve that winds up around an upright line, for example the blade. */
function wind(
  draft: Draft,
  [x, , z]: Vec3,
  [y0, y1]: readonly [number, number],
  [a0, a1]: readonly [number, number],
  radius: (u: number) => number,
): void {
  for (let i = 0; i <= 120; i++) {
    const u = i / 120;
    const a = deg(a0 + (a1 - a0) * u);
    const out = new Vector3(Math.cos(a), 0, Math.sin(a));
    draft.p.push(new Vector3(x, y0 + (y1 - y0) * u, z).addScaledVector(out, radius(u)));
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
  if (reach < 1) return row;
  return row.map((_, i) => {
    // Near an end the reach gets small, so the end stays where it is.
    const r = Math.min(reach, i, row.length - 1 - i);
    const sum = new Vector3();
    for (let j = i - r; j <= i + r; j++) sum.add(row[j] ?? sum);
    return sum.multiplyScalar(1 / (2 * r + 1));
  });
}

interface Fit {
  /** The ground that the path stays above, or null for a path in the air. */
  ground: Ground | null;
  /** The height of the middle of the body over the ground. */
  lift: number;
  /** Half the width of the body: how far to each side it feels the ground. */
  half: number;
  /** How soft the bends are, in model units. */
  bend: number;
  /** The path starts inside the ground, for this distance. */
  buried?: number;
}

function rail(draft: Draft, { ground, lift, half, bend, buried = 0 }: Fit): Rail {
  let { p, back } = even(draft);
  p = soften(p, Math.round(bend / STEP));
  back = soften(back, Math.round(bend / STEP));

  const near: number[] = p.map(() => 0);
  if (ground) {
    const side = new Vector3();
    const low: number[] = [];
    const tilt: Vector3[] = [];
    p.forEach((q, i) => {
      side.subVectors(p[i + 1] ?? q, p[i - 1] ?? q).setY(0);
      side.set(side.z, 0, -side.x).normalize();
      const mid = ground.height(q.x, q.z);
      const l = ground.height(q.x + side.x * half, q.z + side.z * half);
      const r = ground.height(q.x - side.x * half, q.z - side.z * half);
      low.push(Math.max(mid, (l + r) / 2) + lift);
      // The side to side slope of the ground, with a limit at the edge of a stone.
      tilt.push(new Vector3(0, 1, 0).addScaledVector(side, clamp((r - l) / (2 * half), -1.1, 1.1)));
    });
    // The path starts to climb a little before a step, so no segment goes into the stone.
    const reach = Math.round(half / STEP / 2);
    const top = low.map((_, i) =>
      low.slice(Math.max(0, i - reach), i + reach + 1).reduce((a, b) => Math.max(a, b), 0),
    );
    const flat = soften(
      top.map((y) => new Vector3(0, y, 0)),
      reach,
    );
    const lean = soften(tilt, reach * 2);
    p.forEach((q, i) => {
      const y = flat[i]?.y ?? lift;
      if (i * STEP >= buried) q.y = Math.max(q.y, y);
      near[i] = i * STEP < buried ? 0 : smooth(1 - (q.y - y) / 0.3);
      const b = back[i]?.normalize();
      if (b) b.lerp(lean[i] ?? b, near[i] ?? 0);
    });
    // The climb up a stone makes the path longer, so the points move to equal distances again.
    const again = even({ p, back });
    const marks = even({ p, back: near.map((g) => new Vector3(g, 0, 0)) });
    p = again.p;
    back = again.back;
    near.length = 0;
    for (const m of marks.back) near.push(m.x);
  }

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

/** A thin horn along a line, with a point at its end. `up` is not parallel to the line. */
function horn(line: readonly Vec3[], thick: readonly number[], sides: number, up: Vec3) {
  const points = line.map((p) => new Vector3(...p));
  const rings = points.map((p, i) => {
    const ahead = new Vector3().subVectors(points[i + 1] ?? p, points[i - 1] ?? p).normalize();
    const a = new Vector3().crossVectors(new Vector3(...up), ahead).normalize();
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
function oval(size: Vec3, p: Vec3 = [0, 0, 0], around = 6, along = 4): BufferGeometry {
  const shape = new SphereGeometry(1, around, along);
  shape.rotateZ(Math.PI / 2);
  shape.scale(...size);
  shape.translate(...p);
  return shape;
}

function box(size: Vec3, p: Vec3, turn = 0): BufferGeometry {
  const shape = new BoxGeometry(...size);
  shape.rotateY(turn);
  shape.translate(...p);
  return shape;
}

/** The colors of the faces that look up, to the side, and down. */
type Tones = readonly [up: string, side: string, down: string];
const FLAT: Tones = [INK, INK, INK];

/** Joins shapes, and paints each face by its direction. No light changes these colors. */
function join(shapes: BufferGeometry[], tones: Tones): BufferGeometry {
  const colors = tones.map((c) => new Color(c));
  const [a, b, c] = [new Vector3(), new Vector3(), new Vector3()];
  const all = shapes.map((shape) => {
    const s = shape.index ? shape.toNonIndexed() : shape;
    s.deleteAttribute('normal');
    s.deleteAttribute('uv');
    const p = s.getAttribute('position');
    const rgb = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1).sub(a);
      c.fromBufferAttribute(p, i + 2).sub(a);
      const y = b.cross(c).normalize().y;
      const tone = colors[y > 0.55 ? 0 : y > -0.3 ? 1 : 2];
      for (let j = 0; j < 3; j++) tone?.toArray(rgb, (i + j) * 3);
    }
    s.setAttribute('color', new Float32BufferAttribute(rgb, 3));
    return s;
  });
  return mergeGeometries(all);
}

let paintedInk: MeshBasicMaterial | null = null;
/** Ink with a few dark tones, so the faces of a solid shape show. */
function painted(): Material {
  return (paintedInk ??= new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
}

/** How one kind of centipede looks. */
interface Look {
  material: Material;
  segment: BufferGeometry;
  /** The leg on the +x side. The other one is its mirror. */
  leg: BufferGeometry;
  head: BufferGeometry;
  /** The pincer on the +x side, from its own joint. */
  pincer: BufferGeometry;
  /** The joint of the pincer in the space of the head. */
  joint: Vec3;
  /** The distance between two segments. */
  gap: number;
  /** How far a leg swings, and how high it lifts, in radians. */
  swing: number;
  raise: number;
  /** The thickness of a segment that lies on the ground, as a part of its thickness in the air. */
  press: number;
}

/** Flat black ovals with a short stroke at both ends, as a pen draws them. */
function inkLook(sides: number): Look {
  return {
    material: inkOnGround(),
    segment: join([oval([0.1, 0.036, 0.033], [0, 0, 0], sides)], FLAT),
    leg: join(
      [
        horn(
          [
            [0.112, 0, 0.006],
            [0.168, 0, -0.02],
          ],
          [0.009, 0],
          3,
          [0, 1, 0],
        ),
      ],
      FLAT,
    ),
    head: join([oval([0.1, 0.05, 0.07], [0, 0, 0.02], 8, 6)], FLAT),
    pincer: join(
      [
        horn(
          [
            [-0.02, 0, 0],
            [0.06, 0, 0.07],
            [0.055, 0, 0.15],
            [-0.01, 0, 0.215],
            [-0.06, 0, 0.22],
          ],
          [0.02, 0.034, 0.03, 0.016, 0],
          4,
          [0, 1, 0],
        ),
      ],
      FLAT,
    ),
    joint: [0.05, 0, 0.04],
    gap: 0.138,
    swing: 0.3,
    raise: 0,
    press: 0.2,
  };
}

/** Ovals made of boxes, with box legs and square pincers. The top faces are a little lighter. */
function blockLook(): Look {
  const tones: Tones = ['#26222f', '#131119', INK];
  return {
    material: painted(),
    segment: join([box([0.3, 0.08, 0.07], [0, 0, 0]), box([0.19, 0.1, 0.13], [0, 0.01, 0])], tones),
    leg: join([box([0.085, 0.05, 0.05], [0.205, -0.02, 0])], tones),
    head: join(
      [
        box([0.26, 0.14, 0.16], [0, 0.02, 0.02]),
        box([0.05, 0.05, 0.02], [0.075, 0.05, 0.11]),
        box([0.05, 0.05, 0.02], [-0.075, 0.05, 0.11]),
      ],
      tones,
    ),
    pincer: join(
      [
        box([0.12, 0.06, 0.06], [0.04, 0, 0.02]),
        box([0.06, 0.06, 0.16], [0.075, 0, 0.1]),
        box([0.1, 0.05, 0.05], [0.03, 0, 0.19]),
      ],
      tones,
    ),
    joint: [0.08, 0, 0.09],
    gap: 0.215,
    swing: 0.4,
    raise: 0.45,
    press: 1,
  };
}

/** Round beads with long thin legs that bend, feelers, and very large pincers. */
function beadLook(sides: number): Look {
  const tones: Tones = ['#272331', '#121018', INK];
  const feeler = (s: number) =>
    horn(
      [
        [s * 0.03, 0.03, 0.05],
        [s * 0.12, 0.12, 0.17],
        [s * 0.25, 0.1, 0.25],
      ],
      [0.012, 0.01, 0],
      3,
      [0, 1, 0],
    );
  return {
    material: painted(),
    segment: join([oval([0.085, 0.06, 0.06], [0, 0, 0], sides)], tones),
    leg: join(
      [
        horn(
          [
            [0.06, 0, 0],
            [0.17, 0.06, 0],
            [0.27, -0.09, 0],
          ],
          [0.016, 0.017, 0],
          3,
          [0, 0, 1],
        ),
      ],
      tones,
    ),
    head: join([oval([0.105, 0.07, 0.095], [0, 0.01, 0.02], 8, 4), feeler(1), feeler(-1)], tones),
    pincer: join(
      [
        horn(
          [
            [-0.02, 0, 0],
            [0.1, 0, 0.06],
            [0.125, 0, 0.16],
            [0.06, 0, 0.26],
            [-0.05, 0, 0.3],
          ],
          [0.03, 0.045, 0.042, 0.025, 0],
          4,
          [0, 1, 0],
        ),
      ],
      tones,
    ),
    joint: [0.05, 0, 0.07],
    gap: 0.125,
    swing: 0.5,
    raise: 0.5,
    press: 1,
  };
}

// The body.

const place = new Vector3();
const placeB = new Vector3();
const turn = new Quaternion();
const turnB = new Quaternion();
const size = new Vector3();
const base = new Matrix4();
const own = new Matrix4();
const limb = new Matrix4();
const AT = new Vector3();
const spinY = new Quaternion();
const spinZ = new Quaternion();
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

/** All segments of one or more centipedes of one look, in four draw calls. */
interface Bodies {
  readonly root: Group;
  begin(): void;
  /**
   * Draws one centipede on a path. head: how far its head is. clock: the beat of the legs.
   * scale: its size. k: how much of it is there, 1 to 0. It goes from the tail to the head.
   * other, mix: a second path, and how far it is over to that path.
   * only: the number of its segments. tip: a branch has no head, and gets thin over this distance.
   */
  draw(
    path: Rail,
    head: number,
    clock: number,
    scale: number,
    k: number,
    other?: Rail,
    mix?: number,
    only?: number,
    tip?: number,
  ): void;
  end(): void;
}

function bodies(look: Look, count: number, total = 1): Bodies {
  const root = new Group();
  const make = (shape: BufferGeometry, n: number): InstancedMesh => {
    const mesh = new InstancedMesh(shape, look.material, n);
    // It moves all the time, so a bounding sphere from one frame is wrong in the next.
    mesh.frustumCulled = false;
    root.add(mesh);
    return mesh;
  };
  const segments = make(look.segment, count * total);
  const legs = make(look.leg, count * total * 2);
  const heads = make(look.head, total);
  const pincers = make(look.pincer, total * 2);
  const all = [segments, legs, heads, pincers];
  const put = (mesh: InstancedMesh, m: Matrix4): void => {
    mesh.setMatrixAt(mesh.count++, m);
  };

  return {
    root,
    begin() {
      for (const mesh of all) mesh.count = 0;
    },
    draw(path, head, clock, scale, k, other, mix = 0, only = count, tip = 0) {
      const gap = look.gap * scale;
      for (let i = 0; i < only; i++) {
        const d = head - i * gap;
        if (d <= 0 || d >= path.length) continue;
        const u = i / (only - 1);
        const there = clamp01(k * 1.7 - u * 0.7) * Math.min(1, d / 0.16, (path.length - d) / 0.16);
        if (there <= 0) continue;
        const near = read(path, d, place, turn);
        if (other && mix !== 0) {
          read(other, Math.min(d, other.length), placeB, turnB);
          place.lerp(placeB, mix);
          turn.slerp(turnB, clamp01(mix));
        }
        // Slim at the neck, full in the front half, thin at the tail.
        const wide =
          tip > 0
            ? 0.35 + 0.65 * smooth((head - d) / tip)
            : i === 0
              ? 1
              : (0.45 + 0.55 * smooth((1 - u) * 1.8)) * (i === 1 ? 0.8 : 1);
        const s = scale * wide * there;
        size.set(s, s * (1 + (look.press - 1) * near), s);
        base.compose(place, turn, size);
        if (i === 0 && tip === 0) {
          put(heads, base);
          const bite = 0.12 + 0.3 * Math.max(0, Math.sin(clock * 0.37)) ** 2;
          for (const side of SIDES) {
            const [x, y, z] = look.joint;
            own.compose(
              AT.set(x * side, y, z),
              spinY.setFromAxisAngle(Y, bite * side),
              MIRROR[side],
            );
            put(pincers, limb.multiplyMatrices(base, own));
          }
          continue;
        }
        put(segments, base);
        for (const side of SIDES) {
          // The legs move one after the other along the body, and the two sides take turns.
          const beat = clock - i * 0.95 + (side > 0 ? 0 : Math.PI);
          spinY.setFromAxisAngle(Y, Math.sin(beat) * look.swing * side);
          spinZ.setFromAxisAngle(Z, Math.max(0, Math.cos(beat)) * look.raise * side);
          own.compose(AT.set(0, 0, 0), spinY.multiply(spinZ), MIRROR[side]);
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
const SIDES = [1, -1] as const;
const MIRROR = { [1]: new Vector3(1, 1, 1), [-1]: new Vector3(-1, 1, 1) } as const;

// The idle.

/**
 * The circle on the ground. It goes over the edge of the rubble at his sides and behind him, and
 * it stays outside of the rubble in front of him, where his feet are.
 */
function circle(ground: Ground, half: number): (a: number) => number {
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
    return clamp(r, 0.62, SIZE.reach - half);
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

/** The angle of the blade around him, in degrees, and its distance from him. */
function bladeAt([x, , z]: Vec3): [angle: number, radius: number] {
  return [(Math.atan2(z, x) * 180) / Math.PI, Math.hypot(x, z)];
}

/** The versions that Andrew chose. */
export function buildCentipede(c: AuraContext): Aura {
  return CENTIPEDES.ink!(c);
}
export function buildTendrils(c: AuraContext): Wake {
  return TENDRILS.ink!(c);
}

export const CENTIPEDES: Versions<(c: AuraContext) => Aura> = {
  // The manga. A long string of flat black ovals comes out of the guard of the blade. It winds
  // down around him, lies down flat, and is a drawing on the ground that crawls. Then it dries up.
  ink(c) {
    const look = inkLook(6);
    const [b] = bladeAt(c.marks.sword);
    const [x, y, z] = c.marks.sword;
    const ring = circle(c.ground, 0.15);
    const draft: Draft = { p: [], back: [] };
    wind(draft, [x, y, z], [y - 0.1, y + 0.3], [b + 200, b - 150], (u) => 0.05 + 0.09 * u);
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
    const path = rail(draft, { ground: c.ground, lift: 0.022, half: 0.09, bend: 0.14 });
    const count = 54;
    const body = bodies(look, count);
    const length = 17;
    const dry = 1.8;
    return {
      root: body.root,
      length,
      pose(s, _t, k) {
        body.begin();
        const head = path.length * Math.min(1, s / (length - dry * 0.6));
        body.draw(path, head, head * 7, 1, Math.min(k, (length - s) / dry));
        body.end();
      },
    };
  },

  // The house style. One thick centipede of boxes breaks out of the ground at the foot of the
  // blade, goes up around him, comes down, marches over the rubble, and goes into the ground.
  blocks(c) {
    const look = blockLook();
    const [b, r] = bladeAt(c.marks.sword);
    const ring = circle(c.ground, 0.24);
    const draft: Draft = { p: [], back: [] };
    around(draft, [
      [b, r + 0.02, -0.25],
      [b - 4, r + 0.02, 0.05],
      [b - 45, 0.76, 0.55],
      [b - 120, 0.74, 0.95],
      [b - 210, 0.76, 1.1],
      [b - 300, 0.78, 0.98],
      [b - 390, 0.74, 1.4],
      [b - 480, 0.68, 1.85],
      [b - 570, 0.74, 1.5],
      [b - 655, 0.82, 0.75],
      [b - 720, ring(b - 720), 0.25],
      ...lap(ring, b - 765, b - 1290),
    ]);
    const path = rail(draft, {
      ground: c.ground,
      lift: 0.085,
      half: 0.13,
      bend: 0.12,
      buried: 0.35,
    });
    const count = 21;
    const body = bodies(look, count);
    const length = 17;
    return {
      root: body.root,
      length,
      pose(s, _t, k) {
        body.begin();
        const far = path.length + count * look.gap;
        const head = (far * s) / length + Math.sin(s * 2.4) * 0.12;
        body.draw(path, head, head * 9, 1, k);
        body.end();
      },
    };
  },

  // The animal. A centipede of beads with long legs, feelers, and very large pincers. It climbs up
  // the blade, goes over to him, winds down around him, and crawls. It leaves into the ground.
  beads(c) {
    const look = beadLook(8);
    const [x, y, z] = c.marks.sword;
    const [b, r] = bladeAt(c.marks.sword);
    const ring = circle(c.ground, 0.24);
    const draft: Draft = { p: [], back: [] };
    wind(draft, [x, y, z], [-0.15, y + 0.12], [b, b - 1010], (u) => 0.09 + 0.02 * u);
    around(draft, [
      [b - 35, r + 0.02, y + 0.38],
      [b - 120, 0.7, y + 0.5],
      [b - 210, 0.72, y + 0.2],
      [b - 300, 0.8, y - 0.4],
      [b - 390, 0.78, y - 0.5],
      [b - 480, 0.76, y - 0.45],
      [b - 540, ring(b - 540), 0.35],
      ...lap(ring, b - 585, b - 1190),
    ]);
    const path = rail(draft, {
      ground: c.ground,
      lift: 0.075,
      half: 0.11,
      bend: 0.08,
      buried: 0.3,
    });
    const count = 37;
    const scale = 0.9;
    const body = bodies(look, count);
    const length = 18;
    return {
      root: body.root,
      length,
      pose(s, _t, k) {
        body.begin();
        const far = path.length + count * look.gap * scale;
        const head = (far * s) / length + Math.sin(s * 2.1) * 0.14;
        body.draw(path, head, head * 11, scale, k);
        body.end();
      },
    };
  },
};

// The wake.

/**
 * One arm of the ink tendrils. It leaves him in its own direction, in its own flat plane, so its
 * loops show from the front.
 */
interface Arm {
  /** Its direction in the plane, in radians: 0 is his left hand side, up is positive. */
  readonly aim: number;
  /** The way that its end curls: 1 or -1. */
  readonly curl: number;
  /** The part of the round when its lash starts. */
  readonly start: number;
  /** The plane: across, up, and toward the viewer. */
  readonly across: Vector3;
  readonly up: Vector3;
  readonly front: Vector3;
}
function arm(aim: number, curl: number, start: number, turn: number, lean: number): Arm {
  const across = new Vector3(Math.cos(deg(turn)), 0, Math.sin(deg(turn)));
  const front = new Vector3(-across.z, 0, across.x);
  const up = new Vector3(0, Math.cos(deg(lean)), 0).addScaledVector(front, -Math.sin(deg(lean)));
  front.crossVectors(across, up);
  return { aim: deg(aim), curl, start, across, up, front };
}
/** The four directions. The lashes start one after the other, and change sides. */
const ARMS: readonly Arm[] = [
  arm(27, -1, 0, -16, 16),
  arm(153, 1, 0.5, 16, 16),
  arm(-20, -1, 0.75, 8, 12),
  arm(200, 1, 0.25, -8, 12),
];
/** The seconds from one lash of an arm to its next lash. */
const LASH = 4;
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
 * The lash of arm j at one moment. All parts of it start and stop slowly, so nothing jumps.
 * out: 0 (drawn back) to 1 (thrown out). whip: 0 to 1, the end swings past its aim. aim: where it
 * points, -1 to 1. It turns to its next aim while it draws back.
 */
const lash = { out: 0, whip: 0, aim: 0 };
function lashAt(t: number, start: number, j: number): void {
  const round = t / LASH + start + 8;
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
/** Writes point i of a live path at `stepPlace`, and moves `stepPlace` one step ahead. */
function lay(path: Live, i: number, { across, up, front }: Arm, heading: number, deep: number) {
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
/** How near the largest distance from him is: 0 to 1. There, the end of an arm curls up. */
function far(): number {
  return smooth((Math.hypot(stepPlace.x, stepPlace.z) - 1.75) / 0.6);
}

/** Four arms of ink that lash out from him, each with two branches. */
function lashing(look: Look, [x, y, z]: Vec3): Wake {
  const scale = 1.35;
  const count = 17;
  const gap = look.gap * scale;
  /** The branches: the segment of the arm where each one starts, its side, scale, and length. */
  const forks = [
    { at: 6, side: 1, scale: 0.9, count: 9, long: 1.05 },
    { at: 10, side: -1, scale: 0.8, count: 8, long: 0.85 },
  ] as const;
  const body = bodies(look, count + forks[0].count + forks[1].count, 4);
  const main = live();
  const twig = live();

  function pose(k: number, t: number): void {
    body.begin();
    ARMS.forEach((a, j) => {
      lashAt(t, a.start, j);
      // The two low arms start lower on his back. They are straighter, so they are shorter.
      const low = Math.sin(a.aim) < 0;
      const head = (ARM + THROW * lash.out) * (low ? 0.88 : 0.97) * ease(k);
      main.length = head + 0.2;
      stepPlace.set(x, low ? y - 0.4 : y, z);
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
      body.draw(main, head, t * 5 + j, scale, k > 0 ? 1 : 0, undefined, 0, count);

      for (const fork of forks) {
        // A branch holds on to one segment of the arm and goes out with it.
        const root = head - fork.at * gap;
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
        const s = fork.scale * there;
        body.draw(twig, long, t * 5 + j, s, 1, undefined, 0, fork.count, 0.8);
      }
    });
    body.end();
  }
  return { root: body.root, pose };
}

/** The number of coils that each tendril has. It snaps from one to the next. */
const COILS = 4;
/** The seconds of one round of the jerks, and when each jerk of the round starts. */
const ROUND = 1.9;
const JERKS = [0, 0.75, 1.05] as const;
/** The seconds that one picture of a jerk stays. The motion is not smooth, on purpose. */
const HOLD = 0.07;

/**
 * Where a tendril is between its coils at time t: `n` counts the jerks. `mix` is how far it is from
 * the coil before to coil n. It takes three pictures, goes too far, comes back, and then holds.
 */
const jerk = { n: 0, mix: 1 };
function jerkAt(t: number): void {
  const round = Math.floor(t / ROUND);
  const f = t - round * ROUND;
  const i = f >= JERKS[2] ? 2 : f >= JERKS[1] ? 1 : 0;
  const picture = Math.floor((f - JERKS[i]) / HOLD);
  jerk.n = round * JERKS.length + i;
  jerk.mix = picture === 0 ? 0.45 : picture === 1 ? 1.12 : picture === 2 ? 0.94 : 1;
}

/** Four tendrils of one look. `coil` gives the path of tendril j in its coil m. */
function tendrils(
  look: Look,
  count: number,
  scale: number,
  coil: (j: number, m: number) => Rail,
): Wake {
  const body = bodies(look, count, 4);
  const paths = [0, 1, 2, 3].map((j) => Array.from({ length: COILS }, (_, m) => coil(j, m)));
  const long = count * look.gap * scale;
  return {
    root: body.root,
    pose(k, t) {
      body.begin();
      // The ovals move on in small steps, six for each second.
      const tick = Math.floor(t * 6);
      for (let j = 0; j < 4; j++) {
        // Each tendril has its own time, so one of them jerks while the others hold.
        jerkAt(t + 10 + j * 0.53);
        const coils = paths[j];
        const from = coils?.[(jerk.n - 1) % COILS];
        const to = coils?.[jerk.n % COILS];
        if (!from || !to) continue;
        const creep = ((tick * (j % 2 ? 1 : 2) + j) % 4) * 0.25 * look.gap * scale;
        const head = Math.min(from.length, to.length) - 0.2 - look.gap * scale + creep;
        body.draw(
          from,
          ease(k) * Math.min(head, long),
          tick * 1.9 + j,
          scale,
          k > 0 ? 1 : 0,
          to,
          jerk.mix,
        );
      }
      body.end();
    },
  };
}

/**
 * The four tendrils: [angle, radius, height over the floor]. They leave him at his back, two to
 * each side, and they turn around on their way. In front of him they are low, and only behind him
 * they are high, so they never hide him.
 */
type Courses = readonly (readonly Vec3[])[];
const BENDS: Courses = [
  [
    [225, 0.85, 2.6],
    [188, 1.4, 2.9],
    [152, 1.45, 2.75],
    [147, 1.45, 2.2],
    [175, 1.4, 1.85],
    [207, 1.45, 1.7],
    [211, 1.45, 1.15],
    [175, 1.5, 0.75],
    [130, 1.45, 0.6],
    [90, 1.45, 0.5],
  ],
  [
    [318, 0.85, 1.9],
    [350, 1.4, 1.85],
    [375, 1.45, 2.05],
    [377, 1.45, 2.6],
    [350, 1.4, 2.9],
    [312, 1.45, 2.95],
    [272, 1.5, 2.6],
    [235, 1.45, 2.9],
    [205, 1.4, 2.4],
    [190, 1.4, 2],
  ],
  [
    [302, 0.8, 1.2],
    [345, 1.35, 0.6],
    [390, 1.5, 0.95],
    [425, 1.35, 0.5],
    [462, 1.5, 0.9],
    [498, 1.35, 0.5],
    [535, 1.5, 0.95],
    [570, 1.4, 0.6],
    [600, 1.45, 1],
  ],
  [
    [262, 0.9, 1.4],
    [232, 1.4, 1.45],
    [221, 1.45, 1.95],
    [248, 1.45, 2.35],
    [285, 1.45, 2.4],
    [313, 1.45, 2.15],
    [315, 1.4, 1.5],
    [285, 1.4, 1.15],
    [250, 1.45, 1],
    [212, 1.4, 0.7],
  ],
];
/** The same for the straight tendrils: at each of these points the height changes. */
const CORNERS: Courses = [
  [
    [212, 1.3, 3],
    [168, 1.45, 1.55],
    [128, 1.45, 0.6],
    [75, 1.45, 1],
  ],
  [
    [306, 1.25, 3],
    [346, 1.45, 2.1],
    [388, 1.45, 1.3],
    [345, 1.4, 0.8],
  ],
  [
    [328, 1.1, 0.7],
    [402, 1.5, 0.45],
    [442, 1.45, 1.1],
    [492, 1.45, 0.5],
  ],
  [
    [264, 1.35, 3],
    [222, 1.45, 2.2],
    [302, 1.45, 1.45],
    [235, 1.4, 0.9],
  ],
];

/**
 * The knots of tendril j in its coil m. Each coil turns and bends in its own way.
 * wild: how much the coils differ. room: the space that the legs and the head need at the limits.
 */
function course(
  courses: Courses,
  j: number,
  m: number,
  [, y]: Vec3,
  wild: number,
  room: number,
): Vec3[] {
  const random = createRandom(100 + j * 10 + m);
  const any = (most: number): number => (random() * 2 - 1) * most;
  const turned = (m % 2 ? 16 : -16) + any(8);
  const knots: Vec3[] = [[270 + (j === 1 || j === 2 ? 20 : -20), 0.05, y]];
  (courses[j] ?? []).forEach(([a, r, h], i) => {
    knots.push([
      a + turned * Math.min(1, i / 2) + any(10) * wild,
      Math.min(SIZE.burst - room, r + any(0.14) * wild),
      clamp(h + any(0.18) * wild, room + 0.15, SIZE.burstTop - 0.1 - room),
    ]);
  });
  return knots;
}

/** A path in the air through the knots. */
function coiled(knots: readonly Vec3[], bend: number, straight = false): Rail {
  const draft: Draft = { p: [], back: [] };
  around(draft, knots, { straight, lean: 0.2 });
  return rail(draft, { ground: null, lift: 0, half: 0, bend });
}

export const TENDRILS: Versions<(c: AuraContext) => Wake> = {
  // The manga. Four strings of black ovals reach away from him, fork, and curl at their ends. Each
  // one lashes out fast, swings past its aim, and draws back slowly. The motion is smooth.
  ink(c) {
    const [x, y, z] = c.marks.floatChest;
    return lashing(inkLook(5), [x, y, z - 0.12]);
  },

  // The house style. The strings are boxes, and the coils are straight lines with hard corners.
  blocks(c) {
    return tendrils(blockLook(), 25, 1.2, (j, m) => {
      const knots: Vec3[] = [];
      for (const [a, r, h] of course(CORNERS, j, m, c.marks.floatChest, 0.7, 0.32)) {
        // Along at one height, then straight up or down to the next height.
        const before = knots[knots.length - 1];
        if (before) knots.push([a, r, before[2]]);
        knots.push([a, r, h]);
      }
      return coiled(knots, 0, true);
    });
  },

  // The animal. Four centipedes with long legs. Their heads strike out with large pincers.
  beads(c) {
    return tendrils(beadLook(6), 26, 1.6, (j, m) => {
      const knots = course(BENDS, j, m, c.marks.floatChest, 1.2, 0.5).slice(0, 7);
      // The head turns back and up, ready to strike.
      const [a, r, h] = knots[6] ?? [0, 0, 0];
      const [last] = knots[5] ?? [0];
      knots.push([a + Math.sign(a - last) * 22, r - 0.1, Math.min(2.6, h + 0.35)]);
      return coiled(knots, 0.15);
    });
  },
};
