// The spider, an aura of the idle. A web and groups of eyes draw themselves onto the ground around
// him. A spider lifts off the drawing, crawls around him, climbs over his blade, and sits on the
// pommel for a while. Then it goes down and sinks into the ground, and the drawing pulls back.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DynamicDrawUsage,
  Euler,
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
import { SHOW } from './peerless-cycle';
import {
  INK,
  SIZE,
  inkOnGround,
  sheathBend,
  type Aura,
  type AuraContext,
  type Ground,
} from './peerless-kit';

const { lerp } = MathUtils;
const BLACK = new Color(INK);
/** The top of the head. It gives the black a form. */
const SHEEN = new Color('#2b2740');
/** The marks on the body and the small eyes. */
const PALE = new Color('#d9d3e6');

/** The parts of the show: the seconds at which each one starts and ends. */
const DRAW = [0, 2.6] as const;
const WIPE = [SHOW.spider - 2, SHOW.spider] as const;
const EMERGE = [1.2, 2.5] as const;
const CLIMB = [2.1, 14.4] as const;
const DESCEND = [18.9, 23.6] as const;
const SINK = [23.4, 24.7] as const;

const between = (s: number, [a, b]: readonly [number, number]): number =>
  clamp01((s - a) / (b - a));

// ---------------------------------------------------------------------------------------------
// The drawing on the ground.

type Spot = readonly [number, number];

/** The distance between two points of a line. A cell of the ground is as wide. */
const STEP = 0.04;
/** The height of the ink over the ground. */
const LIFT = 0.014;

/** Collects triangles on the ground. Each one has a birth: 0 (drawn first) to 1 (drawn last). */
interface Pen {
  /**
   * A line of ink along the points. `width` takes the part of the way, 0 to 1.
   * `from` and `to` are the births of its two ends.
   */
  line(spots: readonly Spot[], width: (q: number) => number, from: number, to: number): void;
  /** A filled oval. `turn` is the direction of its long half `a`. It grows from its middle. */
  oval(p: Spot, a: number, b: number, turn: number, birth: number, corners: number): void;
  /** `show(q)` shows the drawing as it is at the clock q, 0 to 1. */
  finish(): { mesh: Mesh; show(q: number): void };
}

function pen(ground: Ground): Pen {
  const tris: { birth: number; p: number[] }[] = [];
  const quad = (birth: number, a: number[], b: number[], c: number[], d: number[]): void => {
    tris.push({ birth, p: [...a, ...b, ...c] }, { birth, p: [...b, ...d, ...c] });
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
    oval(p, a, b, turn, birth, corners) {
      const rings = a > 0.1 ? 3 : 1;
      const point = (ring: number, i: number): number[] => {
        const t = ((i + 0.5) / corners) * Math.PI * 2;
        const u = Math.cos(t) * a * (ring / rings);
        const v = Math.sin(t) * b * (ring / rings);
        const x = p[0] + u * Math.cos(turn) - v * Math.sin(turn);
        const z = p[1] + u * Math.sin(turn) + v * Math.cos(turn);
        return [x, ground.height(x, z) + LIFT, z];
      };
      for (let ring = 1; ring <= rings; ring++) {
        const at = birth + (ring / rings) * 0.04;
        for (let i = 0; i < corners; i++) {
          const [c, d] = [point(ring, i), point(ring, i + 1)];
          const [e, f] = [point(ring - 1, i), point(ring - 1, i + 1)];
          tris.push({ birth: at, p: [...e, ...d, ...c] });
          if (ring > 1) tris.push({ birth: at, p: [...e, ...f, ...d] });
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
      geometry.computeBoundingSphere();
      const mesh = new Mesh(geometry, inkOnGround());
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

/** An oval that a pen fills, with loose loops around it from a pen that does not stop. */
function eye(
  p: Pen,
  at: Spot,
  a: number,
  b: number,
  turn: number,
  birth: number,
  random: Random,
): void {
  p.oval(at, a * 0.9, b * 0.88, turn, birth, 12);
  const large = a > 0.1;
  const n = large ? 34 : 14;
  const turns = large ? 2.3 : 1.2;
  const lean = random() * 6;
  const loops: Spot[] = [];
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
}

/** The four groups of eyes: small, large, large, small. Their long sides point at him. */
function eyes(p: Pen, random: Random): void {
  // The angles leave the front free for the place where the spider comes up.
  for (const [group, middle] of [0.68, 2.42, 3.82, 5.55].entries()) {
    for (const [i, off, r, a, b] of [
      [0, -0.35, 1.2, 0.075, 0.045],
      [1, -0.13, 1.25, 0.18, 0.1],
      [2, 0.14, 1.27, 0.17, 0.1],
      [3, 0.36, 1.18, 0.085, 0.05],
    ] as const) {
      const angle = middle + off + (random() - 0.5) * 0.06;
      const size = 1 + (random() - 0.5) * 0.25;
      const at = polar(angle, r + (random() - 0.5) * 0.1);
      const turn = angle + off * 0.5 + (random() - 0.5) * 0.4;
      eye(p, at, a * size, b * size, turn, 0.62 + group * 0.06 + i * 0.03, random);
    }
  }
}

/** Nine spokes with a drop of ink at each end, loose threads between them, and the eyes. */
function web(p: Pen): void {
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
  eyes(p, random);
}

// ---------------------------------------------------------------------------------------------
// The shape of the spider.

/** Collects painted triangles. */
interface Clay {
  /** Adds a shape. `crown` is the color of the faces that look up. */
  solid(shape: BufferGeometry, m: Matrix4, color: Color, crown?: Color): void;
  /** A pale line on an egg. The points are directions from its middle. */
  mark(m: Matrix4, dirs: readonly Vector3[], width: (q: number) => number): void;
  finish(): BufferGeometry;
}

/** A place for a shape: its middle, its size, and its turn about x and then about y. */
const place = (p: Vec3, s: Vec3, rx = 0, ry = 0): Matrix4 =>
  new Matrix4().compose(
    new Vector3(...p),
    new Quaternion().setFromEuler(new Euler(rx, ry, 0, 'YXZ')),
    new Vector3(...s),
  );

function clay(): Clay {
  const pos: number[] = [];
  const col: number[] = [];
  const tri = (a: Vector3, b: Vector3, c: Vector3, { r, g, b: blue }: Color): void => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    col.push(r, g, blue, r, g, blue, r, g, blue);
  };
  return {
    solid(shape, m, color, crown = color) {
      const flat = shape.index ? shape.toNonIndexed() : shape;
      const P = flat.getAttribute('position');
      for (let i = 0; i < P.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((j) =>
          new Vector3().fromBufferAttribute(P, i + j).applyMatrix4(m),
        ) as [Vector3, Vector3, Vector3];
        const normal = b.clone().sub(a).cross(c.clone().sub(a));
        if (normal.lengthSq() < 1e-14) continue;
        tri(a, b, c, normal.normalize().y > 0.8 ? crown : color);
      }
    },
    mark(m, dirs, width) {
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
          tri(left, l, right, PALE);
          tri(right, l, r, PALE);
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
function curl(): Vector3[] {
  const up = new Vector3(0, 1, 0.06).normalize();
  const side = new Vector3(1, 0, 0);
  const front = new Vector3().crossVectors(side, up).negate();
  const out: Vector3[] = [];
  const n = 30;
  for (let i = 0; i <= n; i++) {
    const q = i / n;
    const a = -q * 1.35 * Math.PI * 2 - 0.4;
    const r = 0.1 + 1.02 * q ** 1.25;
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
  readonly hip: Vector3;
  readonly foot: readonly [number, number];
  /** The step begins at this part of the stride. */
  readonly beat: number;
  /** The length of the leg from hip to knee, and from knee to foot. */
  readonly upper: number;
  readonly lower: number;
}

/** The eight legs. The first two are the front legs. */
const LEGS: readonly LegPlan[] = (
  [
    [0, 0.036, 0.2052, 0.3672, 1],
    [1, 0.045, 0.3726, 0.162, 0.96],
    [2, 0.045, 0.3726, -0.108, 0.96],
    [3, 0.036, 0.2592, -0.3672, 1.12],
  ] as const
).flatMap(([row, hip, x, z, size]) =>
  [-1, 1].map((side) => ({
    hip: new Vector3(side * hip, 0, 0.06 * (1 - row * 0.62)),
    foot: [side * x, z] as const,
    beat: ((row + (side > 0 ? 1 : 0)) % 2) * 0.5 + row * 0.02,
    upper: 0.253 * size,
    lower: 0.385 * size,
  })),
);
/** The height of the front body over the ground. */
const HIGH = 0.17;
/** How far the lower leg bends out at the ankle. */
const ANKLE = 0.045;

/** The front body with the head. Its middle is the origin, and it faces +z. */
function frontBody(): BufferGeometry {
  const c = clay();
  c.solid(new SphereGeometry(1, 22, 14), place([0, 0, 0.01], [0.062, 0.05, 0.085]), BLACK, SHEEN);
  // Two bent fangs, two feelers, and six small eyes.
  const fang = limb([0.017, 0.016, 0.011, 0.002], 0.016, 5);
  const feeler = limb([0.012, 0.011, 0.008, 0.002], 0.03, 4);
  const eyeball = new SphereGeometry(1, 6, 4);
  for (const side of [-1, 1]) {
    c.solid(fang, place([side * 0.026, -0.02, 0.08], [1, 0.1, 1], 2.75, side * 0.2), BLACK);
    c.solid(feeler, place([side * 0.05, -0.01, 0.065], [1, 0.14, 1], 2, side * 0.35), BLACK);
    for (const [x, y, z, r] of [
      [0.022, 0.0275, 0.0714, 0.011],
      [0.05, 0.021, 0.073, 0.007],
      [0.012, 0.04, 0.0684, 0.006],
    ] as const)
      c.solid(eyeball, place([side * x, y, z], [r, r, r]), PALE);
  }
  return c.finish();
}

/** The large round back body with its curl. Its origin is the waist. */
function backBody(): BufferGeometry {
  const c = clay();
  const egg = place([0, 0.062, -0.15], [0.148, 0.143, 0.168]);
  c.solid(new SphereGeometry(1, 22, 14), egg, BLACK);
  c.mark(egg, curl(), (q) => 0.004 + 0.033 * Math.sin(q ** 0.75 * Math.PI));
  return c.finish();
}

/** The part of a leg from hip to knee, and from knee to ankle, with a streak of light on top. */
function legPart(): BufferGeometry {
  const c = clay();
  c.solid(limb([0.016, 0.024, 0.015, 0.019], 0.02, 5), new Matrix4(), BLACK);
  for (const [y0, z0, y1, z1, wide] of [
    [0.13, 0.029, 0.333, 0.044, 0.008],
    [0.333, 0.044, 0.667, 0.035, 0.012],
    [0.667, 0.035, 0.9, 0.027, 0.008],
  ] as const)
    c.solid(
      new PlaneGeometry(wide, Math.hypot(y1 - y0, z1 - z0)),
      place([0, (y0 + y1) / 2, (z0 + z1) / 2 + 0.001], [1, 1, 1], Math.atan2(z1 - z0, y1 - y0)),
      PALE,
    );
  return c.finish();
}

/** The part of a leg from ankle to foot. */
function legTip(): BufferGeometry {
  const c = clay();
  c.solid(limb([0.017, 0.012, 0.007, 0.001], 0.022, 5), new Matrix4(), BLACK);
  return c.finish();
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

function way(c: AuraContext): Way {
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
        p: new Vector3(x, under(x, z) + HIGH, z),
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
  const foot1 = under(...polar(after, near)) + HIGH;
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
      root.updateWorldMatrix(true, false);
      c.sword.updateWorldMatrix(true, false);
      now.multiplyMatrices(inverse.copy(root.matrixWorld).invert(), c.sword.matrixWorld);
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
      // The height over the guard.
      const y =
        (rising
          ? lerp(upAt, length, (at - up) / (summit - up))
          : lerp(length, downAt, (at - summit) / (down - summit))) - SIZE.sheath;
      const back = y < 0 ? sheathBend(y) : 0;
      const t = rising ? -0.026 : 0.026;
      const s = Math.sign(x) * 0.026;
      out
        .set(tx * t + tz * s, y, tz * t - tx * s - back)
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
// The show.

export function buildSpider(c: AuraContext): Aura {
  const root = new Group();
  const p = pen(c.ground);
  web(p);
  const drawing = p.finish();
  const bug = new Group();
  root.add(drawing.mesh, bug);

  // It takes no light, as the ink of the kit. The legs have their own material, because Three.js
  // sets up a material again each time it goes from a plain mesh to an instanced one.
  const paint = new MeshBasicMaterial({ vertexColors: true });
  const legPaint = new MeshBasicMaterial({ vertexColors: true });
  const front = new Mesh(frontBody(), paint);
  const back = new Mesh(backBody(), paint);
  const limbs = new InstancedMesh(legPart(), legPaint, 16);
  const tips = new InstancedMesh(legTip(), legPaint, 8);
  for (const m of [limbs, tips]) {
    m.instanceMatrix.setUsage(DynamicDrawUsage);
    m.frustumCulled = false;
  }
  back.position.set(0, 0.01, -0.07);
  front.add(back);
  bug.add(front, limbs, tips);

  const path = way(c);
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
    length: SHOW.spider,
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

      // On the pommel it feels the air with one front leg, and then with the other.
      const sit = s - CLIMB[1];
      const rest = DESCEND[0] - CLIMB[1];
      for (let i = 0; i < 8; i++) {
        const leg = LEGS[i]!;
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

        hip.copy(leg.hip).applyMatrix4(basis).add(frame.p);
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
        const a = leg.upper * long;
        const b = leg.lower * long;
        const cos = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
        knee
          .copy(hip)
          .addScaledVector(reach, a * cos)
          .addScaledVector(bend, a * Math.sqrt(1 - cos * cos));
        ankle.lerpVectors(knee, foot, 0.48).addScaledVector(bend, ANKLE);
        bone(limbs, i * 2, hip, knee, 1);
        bone(limbs, i * 2 + 1, knee, ankle, 0.85);
        bone(tips, i, ankle, foot, 1);
      }
      limbs.instanceMatrix.needsUpdate = true;
      tips.instanceMatrix.needsUpdate = true;
    },
  };
}
