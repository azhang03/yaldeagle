// The spider, an aura of the idle. A web and groups of eyes draw themselves onto the ground around
// him. A spider lifts off the drawing, crawls around him, climbs over his blade, and sits on the
// pommel for a while. Then it goes down and sinks into the ground, and the drawing pulls back.
//
// All versions share the walk. A version gives the drawing on the ground and the shape of the
// spider.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { type Vec3, UP, clamp, clamp01, smooth } from '../../lib/box-kit';
import { type Random, createRandom } from '../../lib/rng';
import { INK, SIZE, type Aura, type AuraContext, type Ground, type Versions } from './peerless-kit';

const { lerp } = MathUtils;
const BLACK = new Color(INK);
/** The facets of the black that face up. They give the body a form. */
const SHEEN = new Color('#2b2740');
/** The marks on the body, the small eyes, and the glint in the ovals. */
const PALE = new Color('#d9d3e6');

/** The show, in seconds. */
const LENGTH = 26;
const DRAW = [0, 2.6] as const;
const WIPE = [LENGTH - 2, LENGTH] as const;
const EMERGE = [1.2, 2.5] as const;
const CLIMB = [2.1, 14.4] as const;
const DESCEND = [18.9, 23.6] as const;
const SINK = [23.4, 24.7] as const;

const between = (s: number, [a, b]: readonly [number, number]): number =>
  clamp01((s - a) / (b - a));

// The materials. All of it takes no light, as the ink of the kit.
const mats: { body?: MeshBasicMaterial; ground?: MeshBasicMaterial } = {};
const bodyInk = (): MeshBasicMaterial =>
  (mats.body ??= new MeshBasicMaterial({ vertexColors: true }));
const groundInk = (): MeshBasicMaterial =>
  (mats.ground ??= new MeshBasicMaterial({
    vertexColors: true,
    side: DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  }));

// ---------------------------------------------------------------------------------------------
// The drawing on the ground.

type Spot = readonly [number, number];

/** The distance between two points of a line. The cells of the ground are 0.04 wide. */
const STEP = 0.04;
const LIFT = 0.014;

/** Collects triangles on the ground. Each one has a birth: 0 (drawn first) to 1 (drawn last). */
interface Pen {
  /**
   * A line of ink along the points. `width` takes the part of the way, 0 to 1.
   * `from` and `to` are the births of its two ends.
   */
  line(spots: readonly Spot[], width: (q: number) => number, from: number, to: number): void;
  /** A filled oval. `turn` is the direction of its long half `a`. It grows from its middle. */
  oval(
    p: Spot,
    a: number,
    b: number,
    turn: number,
    birth: number,
    corners?: number,
    color?: Color,
    lift?: number,
  ): void;
  /** `show(q)` shows the drawing as it is at the clock q, 0 to 1. */
  finish(): { mesh: Mesh; show(q: number): void };
}

function pen(ground: Ground): Pen {
  const tris: { birth: number; p: number[]; c: Color }[] = [];
  const quad = (birth: number, a: number[], b: number[], c: number[], d: number[]): void => {
    tris.push(
      { birth, p: [...a, ...b, ...c], c: BLACK },
      { birth, p: [...b, ...d, ...c], c: BLACK },
    );
  };
  return {
    line(spots, width, from, to) {
      const last = spots.length - 1;
      const way = [0];
      const along: Spot[] = [];
      for (let i = 0; i < last; i++) {
        const [a, b] = [spots[i]!, spots[i + 1]!];
        const len = Math.max(1e-6, Math.hypot(b[0] - a[0], b[1] - a[1]));
        way.push(way[i]! + len);
        along.push([(b[0] - a[0]) / len, (b[1] - a[1]) / len]);
      }
      /** The two sides of the line at a part of one segment. The corners join. */
      const cut = (seg: number, f: number) => {
        const q = lerp(way[seg]!, way[seg + 1]!, f) / way[last]!;
        const [a, b, d] = [spots[seg]!, spots[seg + 1]!, along[seg]!];
        const side = f === 0 ? along[seg - 1] : f === 1 ? along[seg + 1] : undefined;
        let [dx, dz] = side ? [d[0] + side[0], d[1] + side[1]] : d;
        const scale = width(q) / 2 / Math.max(1e-6, Math.hypot(dx, dz));
        dx *= scale;
        dz *= scale;
        const x = lerp(a[0], b[0], f);
        const z = lerp(a[1], b[1], f);
        // Both sides take the highest of the three heights. So a line along a step does not tilt
        // over the edge, and it does not go into the stone.
        const y =
          Math.max(
            ground.height(x, z),
            ground.height(x - dz, z + dx),
            ground.height(x + dz, z - dx),
          ) + LIFT;
        return { birth: lerp(from, to, q), x, y, z, dx, dz };
      };
      for (let seg = 0; seg < last; seg++) {
        const n = Math.ceil((way[seg + 1]! - way[seg]!) / STEP);
        const cuts = Array.from({ length: n + 1 }, (_, i) => cut(seg, i / n));
        // On even ground the two ends are enough.
        const even = cuts.every((c) => Math.abs(c.y - cuts[0]!.y) < 1e-3);
        const kept = even ? [cuts[0]!, cuts[n]!] : cuts;
        for (let i = 1; i < kept.length; i++) {
          const [a, b] = [kept[i - 1]!, kept[i]!];
          quad(
            b.birth,
            [a.x - a.dz, a.y, a.z + a.dx],
            [a.x + a.dz, a.y, a.z - a.dx],
            [b.x - b.dz, b.y, b.z + b.dx],
            [b.x + b.dz, b.y, b.z - b.dx],
          );
          // Where the line falls down a stone, its band can stand edge-on to the viewer. A second
          // band across the first one keeps it black from each side.
          if (Math.abs(a.y - b.y) > STEP * 1.5)
            quad(
              b.birth,
              [a.x - a.dx, a.y, a.z - a.dz],
              [a.x + a.dx, a.y, a.z + a.dz],
              [b.x - b.dx, b.y, b.z - b.dz],
              [b.x + b.dx, b.y, b.z + b.dz],
            );
        }
      }
    },
    oval(p, a, b, turn, birth, corners = 14, color = BLACK, lift = LIFT) {
      const rings = a > 0.1 ? 3 : 1;
      const point = (ring: number, i: number): number[] => {
        const t = ((i + 0.5) / corners) * Math.PI * 2;
        const u = Math.cos(t) * a * (ring / rings);
        const v = Math.sin(t) * b * (ring / rings);
        const x = p[0] + u * Math.cos(turn) - v * Math.sin(turn);
        const z = p[1] + u * Math.sin(turn) + v * Math.cos(turn);
        return [x, ground.height(x, z) + lift, z];
      };
      for (let ring = 1; ring <= rings; ring++) {
        const at = birth + (ring / rings) * 0.04;
        for (let i = 0; i < corners; i++) {
          const [c, d] = [point(ring, i), point(ring, i + 1)];
          const [e, f] = [point(ring - 1, i), point(ring - 1, i + 1)];
          tris.push({ birth: at, p: [...e, ...d, ...c], c: color });
          if (ring > 1) tris.push({ birth: at, p: [...e, ...f, ...d], c: color });
        }
      }
    },
    finish() {
      tris.sort((a, b) => a.birth - b.birth);
      const births = new Float32Array(tris.map((t) => t.birth));
      const geometry = new BufferGeometry();
      geometry.setAttribute(
        'position',
        new BufferAttribute(new Float32Array(tris.flatMap((t) => t.p)), 3),
      );
      geometry.setAttribute(
        'color',
        new BufferAttribute(
          new Float32Array(tris.flatMap(({ c: { r, g, b } }) => [r, g, b, r, g, b, r, g, b])),
          3,
        ),
      );
      geometry.computeBoundingSphere();
      const mesh = new Mesh(geometry, groundInk());
      return {
        mesh,
        // The triangles lie in the order of their births, so a part of the list is a moment.
        show(q) {
          let lo = 0;
          let hi = births.length;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (births[mid]! <= q) lo = mid + 1;
            else hi = mid;
          }
          mesh.visible = q > 0 && lo > 0;
          geometry.setDrawRange(0, lo * 3);
        },
      };
    },
  };
}

const polar = (a: number, r: number): Spot => [Math.cos(a) * r, Math.sin(a) * r];

/** A line with the shake of a hand: it leaves the straight way by up to `shake`, and by `sag`. */
function shaky(a: Spot, b: Spot, shake: number, sag: number, random: Random): Spot[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(3, Math.round(len / 0.1));
  const out: Spot[] = [];
  for (let i = 0; i <= n; i++) {
    const q = i / n;
    const off = i === 0 || i === n ? 0 : (random() - 0.5) * 2 * shake;
    const x = lerp(a[0], b[0], q);
    const z = lerp(a[1], b[1], q);
    // The sag pulls the line toward him, as the threads between two spokes hang.
    const pull = 1 - Math.sin(q * Math.PI) * sag;
    out.push([x * pull + (-(b[1] - a[1]) / len) * off, z * pull + ((b[0] - a[0]) / len) * off]);
  }
  return out;
}

/** The four groups of eyes: small, large, large, small. Their long sides point at him. */
function eyes(
  draw: (p: Spot, a: number, b: number, turn: number, birth: number) => void,
  random: Random,
  loose: number,
): void {
  // The angles leave the front free for the place where the spider comes up.
  for (const [group, middle] of [0.68, 2.42, 3.82, 5.55].entries()) {
    for (const [i, off, r, a, b] of [
      [0, -0.35, 1.2, 0.075, 0.045],
      [1, -0.13, 1.25, 0.18, 0.1],
      [2, 0.14, 1.27, 0.17, 0.1],
      [3, 0.36, 1.18, 0.085, 0.05],
    ] as const) {
      const at = middle + off + (random() - 0.5) * 0.06 * loose;
      const size = 1 + (random() - 0.5) * 0.25 * loose;
      const p = polar(at, r + (random() - 0.5) * 0.1 * loose);
      const turn = at + off * 0.5 + (random() - 0.5) * 0.4 * loose;
      draw(p, a * size, b * size, turn, 0.62 + group * 0.06 + i * 0.03);
    }
  }
}

/** Nine spokes and loose threads from one brush, with a drop of ink at each end. */
function brushWeb(p: Pen): void {
  const random = createRandom(11);
  const spokes: { a: number; r: number }[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.2 + (random() - 0.5) * 0.24;
    spokes.push({ a, r: i % 2 ? 1.04 + random() * 0.12 : 1.3 + random() * 0.15 });
  }
  for (const { a, r } of spokes) {
    const heavy = 0.036 + random() * 0.016;
    const wave = random() * 6;
    p.line(
      shaky(polar(a, 0.1), polar(a, r), 0.012, 0, random),
      (q) => heavy * (0.85 + 0.35 * Math.sin(q * 9 + wave)) * (1.15 - 0.5 * q),
      0,
      0.4,
    );
    p.oval(polar(a, r), 0.045, 0.03, a, 0.4, 8);
  }
  for (let ring = 0; ring < 5; ring++) {
    const r = 0.36 + ring * 0.165;
    for (let i = 0; i < spokes.length; i++) {
      const a = spokes[i]!;
      const b = spokes[(i + 1) % spokes.length]!;
      // The hand leaves out a thread here and there.
      if (ring > 1 && random() < 0.14) continue;
      const ra = r + (random() - 0.5) * 0.06;
      const rb = r + (random() - 0.5) * 0.06;
      const over = 0.015 + random() * 0.025;
      const heavy = 0.022 + random() * 0.014;
      const wave = random() * 6;
      const next = i === spokes.length - 1 ? b.a + Math.PI * 2 : b.a;
      const from = 0.16 + ring * 0.085 + (i / spokes.length) * 0.08;
      p.line(
        shaky(polar(a.a - over, ra), polar(next + over, rb), 0.011, 0.1, random),
        (q) =>
          heavy * (1 + 0.45 * Math.sin(q * 11 + wave)) * (0.6 + 1.1 * Math.abs(q - 0.5) ** 0.7),
        from,
        from + 0.08,
      );
    }
  }
  eyes(
    (at, a, b, turn, birth) => {
      p.oval(at, a * 0.9, b * 0.88, turn, birth, 12);
      // Loose loops around the oval, as from a pen that does not stop.
      const loops: Spot[] = [];
      const n = a > 0.1 ? 34 : 14;
      const turns = a > 0.1 ? 2.3 : 1.2;
      const lean = random() * 6;
      for (let i = 0; i <= n; i++) {
        const t = (i / n) * turns * Math.PI * 2 + lean;
        const wide = 0.95 + 0.13 * Math.sin(t * 0.43 + lean);
        const u = Math.cos(t) * a * wide;
        const v = Math.sin(t) * b * (1.9 - wide * 0.85);
        loops.push([
          at[0] + u * Math.cos(turn) - v * Math.sin(turn),
          at[1] + u * Math.sin(turn) + v * Math.cos(turn),
        ]);
      }
      p.line(loops, () => 0.013, birth, birth + 0.09);
    },
    random,
    1,
  );
}

/** Many thin threads, pulled tight, with a knot at each crossing. */
function threadWeb(p: Pen): void {
  const random = createRandom(5);
  const count = 12;
  const reach = (i: number): number => (i % 2 ? 1.12 : 1.42);
  const angle = (i: number): number => (i / count) * Math.PI * 2 + 0.16;
  for (let i = 0; i < count; i++) {
    p.line(
      shaky(polar(angle(i), 0.1), polar(angle(i), reach(i)), 0, 0, random),
      (q) => 0.026 - 0.012 * q,
      0,
      0.45,
    );
  }
  for (let ring = 0; ring < 6; ring++) {
    const r = 0.36 + ring * 0.135 + ring * ring * 0.002;
    for (let i = 0; i < count; i++) {
      const from = 0.1 + ring * 0.065 + (i / count) * 0.1;
      p.line(
        shaky(polar(angle(i), r), polar(angle(i + 1), r), 0, 0.07, random),
        () => 0.015,
        from,
        from + 0.02,
      );
      if (ring % 2) p.oval(polar(angle(i), r), 0.024, 0.024, 0, from, 6);
    }
  }
  eyes(
    (at, a, b, turn, birth) => {
      // An open ring around a black oval, as an iris.
      p.oval(at, a * 0.7, b * 0.64, turn, birth + 0.04, 12);
      const ring: Spot[] = [];
      for (let i = 0; i <= 16; i++) {
        const t = (i / 16) * Math.PI * 2;
        const u = Math.cos(t) * a * 1.05;
        const v = Math.sin(t) * b * 1.05;
        ring.push([
          at[0] + u * Math.cos(turn) - v * Math.sin(turn),
          at[1] + u * Math.sin(turn) + v * Math.cos(turn),
        ]);
      }
      p.line(ring, () => 0.016, birth, birth + 0.08);
    },
    random,
    0,
  );
}

/** Eight straight bars and four square-cut rings, as tape. The eyes have a square glint. */
function barWeb(p: Pen): void {
  const random = createRandom(3);
  const angle = (i: number): number => (i / 8) * Math.PI * 2 + Math.PI / 8;
  for (let i = 0; i < 8; i++) {
    p.line(shaky(polar(angle(i), 0.1), polar(angle(i), 1.24), 0, 0, random), () => 0.062, 0, 0.42);
    p.oval(polar(angle(i), 1.24), 0.075, 0.075, angle(i), 0.4, 4);
  }
  for (let ring = 0; ring < 4; ring++) {
    const r = 0.42 + ring * 0.21;
    for (let i = 0; i < 8; i++) {
      const from = 0.18 + ring * 0.1 + (i / 8) * 0.06;
      p.line([polar(angle(i), r), polar(angle(i + 1), r)], () => 0.05, from, from + 0.05);
    }
  }
  eyes(
    (at, a, b, turn, birth) => {
      p.oval(at, a, b * 1.12, turn, birth, 8);
      if (a > 0.1) {
        const glint: Spot = [
          at[0] - Math.cos(turn) * a * 0.45 + 0.012,
          at[1] - Math.sin(turn) * a * 0.45 - 0.012,
        ];
        p.oval(glint, 0.032, 0.032, turn, birth + 0.05, 4, PALE, LIFT + 0.006);
      }
    },
    random,
    0,
  );
}

// ---------------------------------------------------------------------------------------------
// The shape of the spider.

/** Collects painted triangles. */
interface Clay {
  /** Adds a shape. `tone` gives the color of a face from the direction that it faces. */
  solid(shape: BufferGeometry, m: Matrix4, tone: (normal: Vector3, middle: Vector3) => Color): void;
  /** A black shell around a smooth shape. It shows only as a line around the shape. */
  contour(shape: BufferGeometry, m: Matrix4, size: number): void;
  /** A painted line on an egg. The points are directions from its middle. */
  mark(m: Matrix4, dirs: readonly Vector3[], width: (q: number) => number, color: Color): void;
  finish(): BufferGeometry;
}

const place = (p: Vec3, s: Vec3 = [1, 1, 1], r: Vec3 = [0, 0, 0]): Matrix4 => {
  const q = new Quaternion()
    .setFromAxisAngle(new Vector3(0, 1, 0), r[1])
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), r[0]))
    .multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), r[2]));
  return new Matrix4().compose(new Vector3(...p), q, new Vector3(...s));
};

function clay(): Clay {
  const pos: number[] = [];
  const col: number[] = [];
  const tri = (a: Vector3, b: Vector3, c: Vector3, { r, g, b: blue }: Color): void => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    col.push(r, g, blue, r, g, blue, r, g, blue);
  };
  return {
    solid(shape, m, tone) {
      const flat = shape.index ? shape.toNonIndexed() : shape;
      const P = flat.getAttribute('position');
      for (let i = 0; i < P.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((j) =>
          new Vector3().fromBufferAttribute(P, i + j).applyMatrix4(m),
        ) as [Vector3, Vector3, Vector3];
        const normal = b.clone().sub(a).cross(c.clone().sub(a));
        if (normal.lengthSq() < 1e-14) continue;
        const middle = a.clone().add(b).add(c).divideScalar(3);
        tri(a, b, c, tone(normal.normalize(), middle));
      }
    },
    contour(shape, m, size) {
      const flat = shape.index ? shape.toNonIndexed() : shape;
      const P = flat.getAttribute('position');
      const N = flat.getAttribute('normal');
      const turn = m.clone().invert().transpose();
      for (let i = 0; i < P.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((j) => {
          const n = new Vector3().fromBufferAttribute(N, i + j).transformDirection(turn);
          return new Vector3()
            .fromBufferAttribute(P, i + j)
            .applyMatrix4(m)
            .addScaledVector(n, size);
        }) as [Vector3, Vector3, Vector3];
        tri(a, c, b, BLACK);
      }
    },
    mark(m, dirs, width, color) {
      const p = dirs.map((d) => d.clone().normalize().multiplyScalar(1.015).applyMatrix4(m));
      const middle = new Vector3().setFromMatrixPosition(m);
      let left: Vector3 | null = null;
      let right: Vector3 | null = null;
      for (let i = 0; i < p.length; i++) {
        const way = p[Math.min(p.length - 1, i + 1)]!.clone().sub(p[Math.max(0, i - 1)]!);
        const out = p[i]!.clone().sub(middle);
        const side = way.cross(out).normalize();
        const w = width(i / (p.length - 1)) / 2;
        const l = p[i]!.clone().addScaledVector(side, w);
        const r = p[i]!.clone().addScaledVector(side, -w);
        if (left && right) {
          tri(left, l, right, color);
          tri(right, l, r, color);
        }
        left = l;
        right = r;
      }
    },
    finish() {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
      return g;
    },
  };
}

/** The curl on the back of the body: directions around `up`, from its middle to its tail. */
function curl(turns: number, wide: number): Vector3[] {
  const up = new Vector3(0, 1, 0.06).normalize();
  const side = new Vector3(1, 0, 0);
  const front = new Vector3().crossVectors(side, up).negate();
  const out: Vector3[] = [];
  const n = 30;
  for (let i = 0; i <= n; i++) {
    const q = i / n;
    const a = -q * turns * Math.PI * 2 - 0.4;
    const r = 0.1 + wide * q ** 1.25;
    out.push(
      up
        .clone()
        .multiplyScalar(Math.cos(r))
        .addScaledVector(side, Math.cos(a) * Math.sin(r))
        .addScaledVector(front, Math.sin(a) * Math.sin(r)),
    );
  }
  return out;
}

/** A leg part from y = 0 to y = 1. `radii` go from the start to the end. `bow` bends it to +z. */
function limb(radii: readonly number[], bow: number, sides: number): BufferGeometry {
  const rows = radii.length - 1;
  const g = new CylinderGeometry(1, 1, 1, sides, rows);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) + 0.5;
    const r = radii[Math.round(y * rows)]!;
    p.setXYZ(i, p.getX(i) * r, y, p.getZ(i) * r + bow * 4 * y * (1 - y));
  }
  return g;
}

/** Where a leg starts on the body, and where its foot rests: x (to the side) and z (forward). */
interface LegPlan {
  readonly hip: Vec3;
  readonly foot: readonly [number, number];
  /** The step begins at this part of the stride. */
  readonly beat: number;
  /** Length of the leg from hip to knee, and from knee to foot. */
  readonly upper: number;
  readonly lower: number;
}

interface Shape {
  /** The front body with the head. Its middle is the origin, and it faces +z. */
  readonly front: BufferGeometry;
  /** The round back body. Its origin is the waist. */
  readonly back: BufferGeometry;
  /** The part of a leg from hip to knee, and from knee to ankle. y goes from 0 to 1. */
  readonly limb: BufferGeometry;
  /** The part of a leg from ankle to foot. */
  readonly tip: BufferGeometry;
  readonly legs: readonly LegPlan[];
  /** The waist, from the middle of the front body. */
  readonly waist: Vec3;
  /** The height of the front body over the ground. */
  readonly high: number;
  /** How far the lower leg bends out at the ankle. */
  readonly ankle: number;
}

/** Eight legs. `long` stretches them, `spread` moves the feet out. */
function legs(long: number, spread: number, hipX: number, hipZ: number): LegPlan[] {
  const out: LegPlan[] = [];
  for (const [row, x, z, size] of [
    [0, 0.19, 0.34, 1],
    [1, 0.345, 0.15, 0.96],
    [2, 0.345, -0.1, 0.96],
    [3, 0.24, -0.34, 1.12],
  ] as const) {
    for (const side of [-1, 1] as const) {
      out.push({
        hip: [side * hipX * (row === 0 || row === 3 ? 0.8 : 1), 0, hipZ * (1 - row * 0.62)],
        foot: [side * x * spread, z * spread],
        beat: ((row + (side > 0 ? 1 : 0)) % 2) * 0.5 + row * 0.02,
        upper: 0.23 * long * size,
        lower: 0.35 * long * size,
      });
    }
  }
  return out;
}

const upLight = (from: number) => (n: Vector3) => (n.y > from ? SHEEN : BLACK);
const black = (): Color => BLACK;

/** Two bent fangs and two feelers at the head. */
function mouth(c: Clay, z: number, tone: (n: Vector3) => Color, contour: number): void {
  const fang = limb([0.017, 0.016, 0.011, 0.002], 0.016, 5);
  const feeler = limb([0.012, 0.011, 0.008, 0.002], 0.03, 4);
  for (const side of [-1, 1]) {
    const f = place([side * 0.026, -0.02, z], [1, 0.1, 1], [2.75, side * 0.2, 0]);
    const g = place([side * 0.05, -0.01, z - 0.015], [1, 0.14, 1], [2.0, side * 0.35, 0]);
    c.solid(fang, f, tone);
    c.solid(feeler, g, tone);
    if (contour)
      for (const [s, m] of [
        [fang, f],
        [feeler, g],
      ] as const)
        c.contour(s, m, contour);
  }
}

/** A black spider with long bowed legs and one pale curl on a large round back. */
function brushSpider(): Shape {
  const ball = new SphereGeometry(1, 22, 14);
  const front = clay();
  const head = place([0, 0, 0.01], [0.062, 0.05, 0.085]);
  front.solid(ball, head, upLight(0.8));
  mouth(front, 0.08, black, 0);
  for (const [x, y, r] of [
    [0.022, 0.55, 0.011],
    [0.05, 0.42, 0.007],
    [0.012, 0.8, 0.006],
  ] as const)
    for (const side of [-1, 1])
      front.solid(
        new SphereGeometry(1, 6, 4),
        place([side * x, y * 0.05, 0.078 - y * 0.012], [r, r, r]),
        () => PALE,
      );
  const back = clay();
  const egg = place([0, 0.062, -0.15], [0.148, 0.143, 0.168]);
  back.solid(ball, egg, upLight(2));
  const spin = curl(1.35, 1.02);
  back.mark(egg, spin, (q) => 0.004 + 0.033 * Math.sin(q ** 0.75 * Math.PI), PALE);
  const leg = clay();
  leg.solid(limb([0.016, 0.024, 0.015, 0.019], 0.02, 5), new Matrix4(), black);
  // A streak of light along the upper side.
  const ridge = [
    [0.13, 0.029],
    [0.333, 0.044],
    [0.667, 0.035],
    [0.9, 0.027],
  ] as const;
  for (let i = 0; i < 3; i++) {
    const [y0, z0] = ridge[i]!;
    const [y1, z1] = ridge[i + 1]!;
    leg.solid(
      new PlaneGeometry(i === 1 ? 0.012 : 0.008, Math.hypot(y1 - y0, z1 - z0)),
      place(
        [0, (y0 + y1) / 2, (z0 + z1) / 2 + 0.001],
        [1, 1, 1],
        [Math.atan2(z1 - z0, y1 - y0), 0, 0],
      ),
      () => PALE,
    );
  }
  const tip = clay();
  tip.solid(limb([0.017, 0.012, 0.007, 0.001], 0.022, 5), new Matrix4(), black);
  return {
    front: front.finish(),
    back: back.finish(),
    limb: leg.finish(),
    tip: tip.finish(),
    legs: legs(1.1, 1.08, 0.045, 0.06),
    waist: [0, 0.01, -0.07],
    high: 0.17,
    ankle: 0.045,
  };
}

/** The spider of the page: pale paper inside a heavy black line, with a black curl. */
function paperSpider(): Shape {
  const ball = new SphereGeometry(1, 16, 9);
  const line = 0.014;
  const lit = (from: number) => (n: Vector3) => (n.y > from ? PALE : BLACK);
  const front = clay();
  const head = place([0, 0, 0.01], [0.055, 0.047, 0.08]);
  const skull = new SphereGeometry(1, 12, 7);
  front.solid(skull, head, lit(0.35));
  front.contour(skull, head, line);
  mouth(front, 0.08, lit(-0.2), 0.006);
  for (const side of [-1, 1])
    front.solid(
      new SphereGeometry(1, 6, 4),
      place([side * 0.02, 0.03, 0.065], [0.012, 0.012, 0.012]),
      black,
    );
  const back = clay();
  const egg = place([0, 0.065, -0.155], [0.145, 0.14, 0.165]);
  back.solid(ball, egg, lit(-0.1));
  back.contour(ball, egg, line * 1.25);
  back.mark(egg, curl(1.2, 0.95), (q) => 0.005 + 0.022 * Math.sin(q ** 0.75 * Math.PI), BLACK);
  // The ink runs down from the edge at the waist, and there are a few drops.
  const random = createRandom(8);
  for (let i = 0; i < 9; i++) {
    const a = (i / 8 - 0.5) * 2.6;
    const dirs: Vector3[] = [];
    const l = 0.25 + random() * 0.35;
    for (let j = 0; j <= 4; j++) {
      const t = 1.62 - (j / 4) * l;
      dirs.push(new Vector3(Math.sin(a) * Math.sin(t), Math.cos(t), Math.cos(a) * Math.sin(t)));
    }
    back.mark(egg, dirs, (q) => 0.04 * (1 - q) + 0.003, BLACK);
  }
  const leg = clay();
  const bone = limb([0.012, 0.02, 0.014, 0.017], 0.02, 5);
  // +z of a leg part is its upper side.
  const top = (n: Vector3): Color => (n.z > 0.1 ? PALE : BLACK);
  leg.solid(bone, new Matrix4(), top);
  leg.contour(bone, new Matrix4(), 0.01);
  const tip = clay();
  const claw = limb([0.015, 0.009, 0.004, 0.001], 0.022, 5);
  tip.solid(claw, new Matrix4(), (n) => (n.z > 0.1 ? PALE : BLACK));
  tip.contour(claw, new Matrix4(), 0.009);
  return {
    front: front.finish(),
    back: back.finish(),
    limb: leg.finish(),
    tip: tip.finish(),
    legs: legs(1.08, 1.06, 0.045, 0.06),
    waist: [0, 0.01, -0.07],
    high: 0.17,
    ankle: 0.045,
  };
}

/** A spider of boxes with thick square legs and a square curl on its back. */
function blockSpider(): Shape {
  const box = new BoxGeometry(1, 1, 1);
  const tone = upLight(0.5);
  const front = clay();
  front.solid(box, place([0, 0, 0.02], [0.13, 0.1, 0.15]), tone);
  for (const side of [-1, 1]) {
    front.solid(box, place([side * 0.034, -0.055, 0.1], [0.036, 0.075, 0.036]), black);
    front.solid(box, place([side * 0.034, 0.018, 0.096], [0.034, 0.034, 0.012]), () => PALE);
    front.solid(box, place([side * 0.034, 0.051, 0.072], [0.024, 0.01, 0.024]), () => PALE);
  }
  const back = clay();
  back.solid(box, place([0, 0.06, -0.14], [0.27, 0.19, 0.22]), tone);
  back.solid(box, place([0, 0.065, -0.14], [0.21, 0.26, 0.21]), tone);
  back.solid(box, place([0, 0.06, -0.14], [0.2, 0.18, 0.29]), tone);
  // The square curl, on the top.
  const t = 0.022;
  for (const [x0, z0, x1, z1] of [
    [-0.082, 0.082, 0.082, 0.082],
    [0.082, 0.082, 0.082, -0.082],
    [0.082, -0.082, -0.05, -0.082],
    [-0.05, -0.082, -0.05, 0.03],
    [-0.05, 0.03, 0.03, 0.03],
    [0.03, 0.03, 0.03, -0.03],
  ] as const)
    back.solid(
      box,
      place(
        [(x0 + x1) / 2, 0.196, -0.14 + (z0 + z1) / 2],
        [Math.abs(x1 - x0) + t, 0.008, Math.abs(z1 - z0) + t],
      ),
      () => PALE,
    );
  const leg = clay();
  leg.solid(box, place([0, 0.5, 0], [0.045, 1.08, 0.045]), (n) => (n.z > 0.5 ? SHEEN : BLACK));
  const tip = clay();
  tip.solid(box, place([0, 0.5, 0], [0.034, 1, 0.034]), black);
  return {
    front: front.finish(),
    back: back.finish(),
    limb: leg.finish(),
    tip: tip.finish(),
    legs: legs(1, 0.98, 0.065, 0.06),
    waist: [0, 0.01, -0.06],
    high: 0.165,
    ankle: 0.035,
  };
}

// ---------------------------------------------------------------------------------------------
// The way of the spider: once around him, up one side of the blade, over the pommel, and down the
// other side.

/** The distance from the middle at which it circles him. */
const ROUND = 1.12;
/** How far its body is from the middle of the blade. */
const OFF = 0.12;
/** The distance between two samples of the way. */
const DU = 0.02;
/** The way goes on past the first and the last place of the body, because the legs reach out. */
const MARGIN = 0.5;

interface Frame {
  readonly p: Vector3;
  readonly forward: Vector3;
  readonly side: Vector3;
}

interface Way {
  /** The distance from the start of the way to the perch, and to its end, for the body. */
  readonly start: number;
  readonly perch: number;
  readonly end: number;
  /** Reads where the blade is now. Call it before the others in each frame. */
  follow(root: Object3D): void;
  /** The body at a distance. */
  body(u: number, out: Frame): void;
  /** The place for a foot that rests at x to the side and z forward of the body. */
  foot(u: number, x: number, z: number, out: Vector3): void;
}

function way(c: AuraContext, high: number): Way {
  const { ground } = c;
  const [sx, sy, sz] = c.marks.sword;
  const blade = Math.atan2(sz, sx);
  const near = Math.hypot(sx, sz);
  // It goes around him in the direction that brings it to the blade with its face to the front.
  const turn = Math.cos(blade) >= 0 ? 1 : -1;
  const [tx, tz] = [-Math.sin(blade) * turn, Math.cos(blade) * turn];
  const top = sy + SIZE.grip;
  const tip = sy - SIZE.sheath;

  // The ground under its body, wide enough that no stone goes through the body.
  const under = (x: number, z: number): number => {
    let sum = 0;
    let most = 0;
    for (let i = 0; i < 9; i++) {
      const [ox, oz] = i ? polar((i / 8) * Math.PI * 2, 0.13) : [0, 0];
      const h = ground.height(x + ox, z + oz);
      sum += h;
      most = Math.max(most, h);
    }
    return (sum / 9 + most) / 2;
  };

  // The rough way. The heading stays level, also on the blade.
  const rough: { p: Vector3; h: Vector3 }[] = [];
  const land = (from: number, to: number): void => {
    const n = Math.ceil((Math.abs(to - from) * ROUND) / DU);
    for (let i = 0; i <= n; i++) {
      const off = lerp(from, to, i / n);
      const r = lerp(near, ROUND, smooth(Math.abs(off) / 1.15));
      const a = blade + off * turn;
      const [x, z] = polar(a, r);
      rough.push({
        p: new Vector3(x, under(x, z) + high, z),
        h: new Vector3(-Math.sin(a) * turn, 0, Math.cos(a) * turn),
      });
    }
  };
  const air = (t: number, y: number): void => {
    rough.push({ p: new Vector3(sx + tx * t, y, sz + tz * t), h: new Vector3(tx, 0, tz) });
  };
  const gap = OFF / near;
  land(-5.2 - MARGIN / ROUND, -gap);
  const foot0 = rough[rough.length - 1]!.p.y;
  for (let y = foot0 + DU; y < top; y += DU) air(-OFF, y);
  for (let i = 0; i <= 18; i++) {
    const a = (i / 18) * Math.PI;
    air(-Math.cos(a) * OFF, top + Math.sin(a) * OFF * 0.85);
  }
  const after = blade + gap * turn;
  const foot1 = under(...polar(after, near)) + high;
  for (let y = top - DU; y > foot1; y -= DU) air(OFF, y);
  land(gap, 1.12 + MARGIN / ROUND);

  // Two passes of a moving mean make the corners and the steps of the rubble round.
  const soft = (list: typeof rough): typeof rough =>
    list.map((_, i) => {
      const p = new Vector3();
      const h = new Vector3();
      const w = Math.min(5, i, list.length - 1 - i);
      for (let j = i - w; j <= i + w; j++) {
        p.add(list[j]!.p);
        h.add(list[j]!.h);
      }
      return { p: p.divideScalar(2 * w + 1), h: h.normalize() };
    });
  const round = soft(soft(rough));

  // The same way with a sample at each DU.
  const P: Vector3[] = [];
  const H: Vector3[] = [];
  let walked = 0;
  for (let i = 0; i < round.length - 1; i++) {
    const [a, b] = [round[i]!, round[i + 1]!];
    const len = a.p.distanceTo(b.p);
    while (P.length * DU <= walked + len) {
      const f = len > 0 ? (P.length * DU - walked) / len : 0;
      P.push(a.p.clone().lerp(b.p, f));
      H.push(a.h.clone().lerp(b.h, f).normalize());
    }
    walked += len;
  }
  const last = P.length - 1;
  const F = P.map((_, i) =>
    P[Math.min(last, i + 2)]!.clone()
      .sub(P[Math.max(0, i - 2)]!)
      .normalize(),
  );

  // The part of the way where a foot holds the blade.
  const summit = P.reduce((best, p, i) => (p.y > P[best]!.y ? i : best), 0);
  let up = summit;
  while (up > 0 && P[up - 1]!.y > tip + 0.05) up--;
  while (H[up]!.x * tx + H[up]!.z * tz < 0.98) up++;
  let down = summit;
  while (down < last && P[down + 1]!.y > tip + 0.05) down++;
  while (H[down]!.x * tx + H[down]!.z * tz < 0.98) down--;
  const length = SIZE.grip + SIZE.sheath;
  const upAt = clamp(P[up]!.y - tip, 0, length);
  const downAt = clamp(P[down]!.y - tip, 0, length);

  const guard = new Vector3();
  const lean = new Quaternion();
  const inverse = new Matrix4();
  const now = new Matrix4();
  const axis = new Vector3();
  const spare = new Vector3();
  const hold = (i: number): number =>
    Math.min(smooth((i - up + 14) / 14), smooth((down + 14 - i) / 14));

  return {
    start: MARGIN,
    perch: summit * DU,
    end: last * DU - MARGIN,
    follow(root) {
      const parent = root.parent;
      if (!parent) {
        guard.set(sx, sy, sz);
        lean.identity();
        return;
      }
      parent.updateWorldMatrix(true, false);
      c.sword.updateWorldMatrix(true, false);
      now.multiplyMatrices(inverse.copy(parent.matrixWorld).invert(), c.sword.matrixWorld);
      guard.setFromMatrixPosition(now);
      // The turn of the blade about its own length does not move the spider.
      lean.setFromUnitVectors(UP, axis.setFromMatrixColumn(now, 1).normalize());
    },
    body(u, out) {
      const x = clamp(u / DU, 0, last - 0.001);
      const i = Math.floor(x);
      const f = x - i;
      out.p.copy(P[i]!).lerp(P[i + 1]!, f);
      out.forward.copy(F[i]!).lerp(F[i + 1]!, f);
      const h = spare.copy(H[i]!).lerp(H[i + 1]!, f);
      out.side.set(h.z, 0, -h.x);
      // On the blade it rides with the blade.
      const w = hold(x);
      if (w > 0) {
        spare.copy(out.p);
        spare.x -= sx;
        spare.y -= sy;
        spare.z -= sz;
        out.p.lerp(spare.applyQuaternion(lean).add(guard), w);
        out.forward.lerp(spare.copy(out.forward).applyQuaternion(lean), w);
        out.side.lerp(spare.copy(out.side).applyQuaternion(lean), w);
      }
      out.side.normalize();
      out.forward.addScaledVector(out.side, -out.forward.dot(out.side)).normalize();
    },
    foot(u, x, z, out) {
      const at = clamp((u + z) / DU, 0, last);
      const i = Math.round(at);
      if (at < up || at > down) {
        out.set(P[i]!.x + H[i]!.z * x, 0, P[i]!.z - H[i]!.x * x);
        out.y = ground.height(out.x, out.z) + 0.01;
        return;
      }
      const rising = at < summit;
      const y = rising
        ? lerp(upAt, length, (at - up) / (summit - up))
        : lerp(length, downAt, (at - summit) / (down - summit));
      const t = rising ? -0.026 : 0.026;
      const s = Math.sign(x) * 0.026;
      out
        .set(tx * t + tz * s, y - SIZE.sheath, tz * t - tx * s)
        .applyQuaternion(lean)
        .add(guard);
    },
  };
}

/** The part of a walk that is done at q, with a soft start and stop. */
function stroll(q: number): number {
  const r = 0.07;
  const v = 1 / (1 - r);
  const x = clamp01(q);
  if (x < r) return (v * x * x) / (2 * r);
  if (x > 1 - r) return 1 - (v * (1 - x) ** 2) / (2 * r);
  return v * (x - r / 2);
}

/** The part of a stride during which a foot stays on the ground. */
const STAND = 0.6;

// ---------------------------------------------------------------------------------------------

function spider(c: AuraContext, web: (p: Pen) => void, shape: Shape): Aura {
  const root = new Group();
  const p = pen(c.ground);
  web(p);
  const drawing = p.finish();
  const bug = new Group();
  root.add(drawing.mesh, bug);

  const front = new Mesh(shape.front, bodyInk());
  const back = new Mesh(shape.back, bodyInk());
  const limbs = new InstancedMesh(shape.limb, bodyInk(), 16);
  const tips = new InstancedMesh(shape.tip, bodyInk(), 8);
  for (const m of [limbs, tips]) {
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.frustumCulled = false;
  }
  back.position.set(...shape.waist);
  front.add(back);
  bug.add(front, limbs, tips);

  const path = way(c, shape.high);
  // All feet stand when it gets to the perch.
  const stride = path.perch / (Math.round(path.perch / 0.27) + 0.03);
  const travel = (s: number): number =>
    s < DESCEND[0]
      ? lerp(path.start, path.perch, stroll(between(s, CLIMB)))
      : lerp(path.perch, path.end, stroll(between(s, DESCEND)));

  const frame: Frame = { p: new Vector3(), forward: new Vector3(), side: new Vector3() };
  const up = new Vector3();
  const basis = new Matrix4();
  const hip = new Vector3();
  const foot = new Vector3();
  const next = new Vector3();
  const reach = new Vector3();
  const bend = new Vector3();
  const knee = new Vector3();
  const ankle = new Vector3();
  const [ax, ay, az] = [new Vector3(), new Vector3(), new Vector3()];
  const m = new Matrix4();

  /** Puts a leg part between two points. `bend` is its upper side. */
  function bone(mesh: InstancedMesh, i: number, a: Vector3, b: Vector3, thick: number): void {
    ay.subVectors(b, a);
    const len = Math.max(1e-4, ay.length());
    ay.divideScalar(len);
    az.copy(bend).addScaledVector(ay, -bend.dot(ay)).normalize();
    ax.crossVectors(ay, az);
    m.makeBasis(ax.multiplyScalar(thick), ay.multiplyScalar(len), az.multiplyScalar(thick));
    mesh.setMatrixAt(i, m.setPosition(a));
  }

  return {
    root,
    length: LENGTH,
    pose(s, t, k) {
      drawing.show(Math.min(between(s, DRAW), 1 - between(s, WIPE)) * k);

      const there = Math.min(between(s, EMERGE), 1 - between(s, SINK));
      bug.visible = there > 0 && k > 0;
      if (!bug.visible) return;
      const u = travel(s);
      const pace = clamp01((travel(s + 0.08) - travel(s - 0.08)) / 0.05);
      path.follow(root);
      path.body(u, frame);
      up.crossVectors(frame.forward, frame.side);
      // The body goes up and down with the steps, and it breathes.
      const beat = (u / stride) * Math.PI * 2;
      const breath = Math.sin(t * 2.1);
      frame.p.addScaledVector(up, Math.sin(beat * 2) * 0.006 * pace + breath * 0.004);

      // It lies flat on the ground as ink first, and then it lifts off.
      const size = smooth(there * 1.7) * k;
      const lift = Math.max(0.03, smooth(there * 1.8 - 0.8)) * k;
      const floor = lerp(c.ground.height(frame.p.x, frame.p.z) + 0.02, frame.p.y, smooth(there));
      bug.scale.set(size, lift, size);
      bug.position.set(frame.p.x * (1 - size), floor * (1 - lift), frame.p.z * (1 - size));

      basis.makeBasis(frame.side, up, frame.forward);
      front.quaternion.setFromRotationMatrix(basis);
      front.position.copy(frame.p);
      back.rotation.set(
        breath * 0.03 + Math.sin(beat * 2 + 1) * 0.03 * pace,
        Math.sin(beat) * 0.05 * pace,
        0,
      );
      back.scale.setScalar(1 + breath * 0.012);

      // On the pommel it feels the air with a front leg, two times.
      const sit = s - CLIMB[1];
      const rest = DESCEND[0] - CLIMB[1];
      for (let i = 0; i < 8; i++) {
        const leg = shape.legs[i]!;
        const step = u / stride + leg.beat;
        const n = Math.floor(step);
        const swing = smooth((step - n - STAND) / (1 - STAND));
        const plant = (n - leg.beat + STAND / 2) * stride;
        path.foot(plant, leg.foot[0], leg.foot[1], foot);
        if (swing > 0) {
          path.foot(plant + stride, leg.foot[0], leg.foot[1], next);
          foot.lerp(next, swing);
          foot.y = Math.max(foot.y, c.ground.height(foot.x, foot.z) + 0.01);
          foot.addScaledVector(up, Math.sin(swing * Math.PI) * 0.075 * pace);
        }
        if (i < 2) {
          const wave = clamp01(Math.sin(clamp01((sit / rest) * 2 - i * 0.9) * Math.PI) * 1.8);
          if (sit > 0 && wave > 0) {
            next
              .copy(frame.p)
              .addScaledVector(frame.side, leg.foot[0] * 0.95)
              .addScaledVector(frame.forward, 0.33)
              .addScaledVector(up, 0.17 + 0.05 * Math.sin(t * 5 + i));
            foot.lerp(next, smooth(wave));
          }
        }

        hip
          .set(...leg.hip)
          .applyMatrix4(basis)
          .add(frame.p);
        reach.subVectors(foot, hip);
        const d = Math.max(0.02, reach.length());
        reach.divideScalar(d);
        // The knee goes up and out.
        bend
          .copy(up)
          .addScaledVector(frame.side, Math.sign(leg.foot[0]) * 0.55)
          .addScaledVector(frame.forward, leg.foot[1] * 0.9);
        bend.addScaledVector(reach, -bend.dot(reach)).normalize();
        const long = Math.max(1, d / ((leg.upper + leg.lower) * 0.985));
        const [a, b] = [leg.upper * long, leg.lower * long];
        const cos = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
        knee
          .copy(hip)
          .addScaledVector(reach, a * cos)
          .addScaledVector(bend, a * Math.sqrt(1 - cos * cos));
        ankle.lerpVectors(knee, foot, 0.48).addScaledVector(bend, shape.ankle);
        bone(limbs, i * 2, hip, knee, 1);
        bone(limbs, i * 2 + 1, knee, ankle, 0.85);
        bone(tips, i, ankle, foot, 1);
      }
      limbs.instanceMatrix.needsUpdate = true;
      tips.instanceMatrix.needsUpdate = true;
    },
  };
}

/** The version that Andrew chose. */
export function buildSpider(c: AuraContext): Aura {
  return SPIDERS.brush!(c);
}

export const SPIDERS: Versions<(c: AuraContext) => Aura> = {
  // Closest to the ink. A loose web from a brush, with drops of ink at its ends, and ovals that a
  // pen fills with loops. The spider is black, with long bowed legs and one pale curl.
  brush: (c) => spider(c, brushWeb, brushSpider()),
  // The spider as on the page: pale paper inside a heavy black line, with a black curl. The web is
  // thin, dense, and tight, with a knot at each crossing. The eyes are ovals inside open rings.
  paper: (c) => spider(c, threadWeb, paperSpider()),
  // The house style. Eight straight bars and square-cut rings, eyes with a square glint, and a
  // spider of boxes with thick legs and a square curl.
  blocks: (c) => spider(c, barWeb, blockSpider()),
};
