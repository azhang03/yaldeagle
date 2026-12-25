// The man, his blade, and his rubble. He has one skeleton with bent limbs and three stances: he sits,
// he floats, and he holds the bare blade before his face.
//
// The whole man is one mesh with bones. The blade, the sheath, and the rubble are one mesh each.
import {
  Bone,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Euler,
  Float32BufferAttribute,
  Group,
  type Material,
  MathUtils,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  type Object3D,
  Quaternion,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three';
import { type Vec3, clamp, smooth } from '../../lib/box-kit';
import { createRandom } from '../../lib/rng';
import { type Figure, SIZE } from './peerless-kit';

const { lerp } = MathUtils;

const HAORI = '#262330';
/** The belt, the collar, the cuffs, and the bracers. */
const EDGE = '#4a4458';
const TROUSERS = '#3a3546';
const JACKET = '#efeae0';
const HAIR = ['#14131b', '#1d1b26', '#2b2838'] as const;
const SKIN = '#fff0ea';
const SKIN_LOW = '#e6cfc8';
const WRAP = '#8b8594';
const BOOT = '#141219';
/** Full black, so no light of the room makes the eyes grey. */
const EYE = '#000000';
const GOLD = '#c19a45';
const GOLD_LOW = '#8d6d2c';
const PAPER = '#ece7dc';
const STONE = ['#a39bab', '#857e93', '#746d86', '#958da2'] as const;

/** The sizes of his body. It stands on y = 0 with its arms down. Widths and depths are halves. */
const BODY = {
  /** The x and the height of the hip joints. */
  hip: [0.085, 0.68],
  thigh: 0.31,
  shin: 0.3,
  /** The heights of the joints under the chest and under the head. */
  waist: 0.76,
  neck: 1.18,
  /** The joint of an arm, and the lengths of the upper and the lower arm. */
  shoulder: [0.2, 1.11, -0.01],
  upper: 0.255,
  fore: 0.24,
  /** The width and the depth of the chest, and the width of the waist. */
  chest: [0.15, 0.1],
  belly: 0.12,
  /** The neck itself, the sleeve at the shoulder and at its end, and the trousers at the knee. */
  throat: 0.055,
  sleeve: [0.085, 0.145],
  trousers: 0.135,
  /** The size of a hand. 1 is a slim one. */
  hand: 1.3,
  /** The width and the length of a boot. */
  boot: [0.052, 0.19],
} as const;
/** The number of sides of the trunk and of a limb. */
const ROUND = 6;

const SIDES = [0, 1] as const;
type Side = (typeof SIDES)[number];
/** Side 0 is his right hand: -x, the screen left. */
const signOf = (s: Side): number => (s === 0 ? -1 : 1);

// ---------------------------------------------------------------------------------------------
// The clay: it collects all parts of one mesh.

/** One cross-section: its middle, its half width and half depth, and the bones that move it. */
interface Ring {
  p: Vec3;
  w: number;
  d: number;
  on?: Bone;
  /** A second bone, which takes half of the ring. */
  to?: Bone;
}

interface LoftOptions {
  /** The direction of the width. */
  right?: Vec3;
  /** More than 1 is brighter than the color. */
  bright?: number;
  /** The first end has no lid, because nobody sees it. */
  open?: boolean;
}

// The frame of a cross-section: along the skin, along the width, along the depth. Then a point and
// its normal.
const T = new Vector3();
const R = new Vector3();
const F = new Vector3();
const V = new Vector3();
const W = new Vector3();

class Clay {
  readonly bones: Bone[] = [];
  private readonly pos: number[] = [];
  private readonly nor: number[] = [];
  private readonly col: number[] = [];
  private readonly index: number[] = [];
  /** The triangles of small things. They throw no shadow. */
  private readonly small: number[] = [];
  /** On: the next parts are small things. */
  fine = false;
  private readonly skin: number[] = [];
  private readonly weight: number[] = [];
  private readonly tint = new Color();

  /** A joint at p, in the space of its parent. `yaw` turns the space of the joint. */
  joint(p: Vec3, parent: Object3D | null, yaw = 0): Bone {
    const b = new Bone();
    b.position.set(...p);
    b.rotation.set(0, yaw, 0, 'YXZ');
    parent?.add(b);
    b.updateMatrixWorld(true);
    this.bones.push(b);
    return b;
  }

  private point(at: Vector3, normal: Vector3, ring: Ring, space: Object3D | null): number {
    this.pos.push(at.x, at.y, at.z);
    this.nor.push(normal.x, normal.y, normal.z);
    this.col.push(this.tint.r, this.tint.g, this.tint.b);
    const own = ring.on ?? (space instanceof Bone ? space : undefined);
    const k = ring.to ? 0.5 : 0;
    this.skin.push(own ? this.bones.indexOf(own) : 0, ring.to ? this.bones.indexOf(ring.to) : 0);
    this.skin.push(0, 0);
    this.weight.push(1 - k, k, 0, 0);
    return this.pos.length / 3 - 1;
  }

  /**
   * A skin over cross-sections. The points are in the space of `space` in the rest pose. A ring of
   * width 0 is a point.
   */
  loft(
    space: Object3D | null,
    rings: readonly Ring[],
    sides: number,
    color: string,
    { right = [1, 0, 0], bright = 1, open = false }: LoftOptions = {},
  ): void {
    this.tint.set(color).multiplyScalar(bright);
    const m = space ? space.matrixWorld : new Matrix4();
    const mid = rings.map((r) => new Vector3(...r.p).applyMatrix4(m));
    const wide = new Vector3(...right).transformDirection(m);
    const index = this.fine ? this.small : this.index;
    let before: number[] = [];
    rings.forEach((ring, i) => {
      const c = mid[i];
      if (!c) return;
      T.copy(mid[Math.min(i + 1, mid.length - 1)] ?? c)
        .sub(mid[Math.max(i - 1, 0)] ?? c)
        .normalize();
      R.copy(wide).addScaledVector(T, -wide.dot(T)).normalize();
      F.crossVectors(T, R);
      const now: number[] = [];
      if (ring.w === 0) {
        const tip = this.point(c, T, ring, space);
        for (let j = 0; j < sides; j++) now.push(tip);
      } else {
        const out = 1 / Math.cos(Math.PI / sides);
        for (let j = 0; j < sides; j++) {
          const a = ((j + 0.5) / sides) * Math.PI * 2;
          const x = Math.cos(a) * out;
          const y = Math.sin(a) * out;
          V.copy(c)
            .addScaledVector(R, x * ring.w)
            .addScaledVector(F, y * ring.d);
          W.set(0, 0, 0)
            .addScaledVector(R, x * ring.d)
            .addScaledVector(F, y * ring.w)
            .normalize();
          now.push(this.point(V, W, ring, space));
        }
      }
      const at = (list: number[], j: number): number => list[j % sides] ?? 0;
      if (i > 0)
        for (let j = 0; j < sides; j++) {
          if ((rings[i - 1]?.w ?? 0) > 0) index.push(at(before, j), at(before, j + 1), at(now, j));
          if (ring.w > 0) index.push(at(before, j + 1), at(now, j + 1), at(now, j));
        }
      const first = i === 0;
      if ((first ? !open : i === rings.length - 1) && ring.w > 0) {
        if (first) T.negate();
        const cap = this.point(c, T, ring, space);
        for (let j = 0; j < sides; j++)
          if (first) index.push(cap, at(now, j + 1), at(now, j));
          else index.push(cap, at(now, j), at(now, j + 1));
      }
      before = now;
    });
  }

  /** A box: size s, middle p, turn r, all in the space of `on`. */
  box(on: Object3D | null, s: Vec3, p: Vec3, c: string, r: Vec3 = [0, 0, 0]): void {
    const q = new Quaternion().setFromEuler(new Euler(...r));
    const up = new Vector3(0, s[1] / 2, 0).applyQuaternion(q);
    const right = new Vector3(1, 0, 0).applyQuaternion(q);
    const ring = (k: number): Ring => ({
      p: [p[0] + up.x * k, p[1] + up.y * k, p[2] + up.z * k],
      w: s[0] / 2,
      d: s[2] / 2,
    });
    this.loft(on, [ring(1), ring(-1)], 4, c, { right: [right.x, right.y, right.z] });
  }

  /** The number of indices before the small things. */
  get bold(): number {
    return this.index.length;
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new Float32BufferAttribute(this.col, 3));
    g.setIndex([...this.index, ...this.small]);
    if (this.bones.length > 0) {
      g.setAttribute('skinIndex', new Uint16BufferAttribute(this.skin, 4));
      g.setAttribute('skinWeight', new Float32BufferAttribute(this.weight, 4));
    }
    return g;
  }
}

/** Puts the mesh of the clay into `parent`. The small things of it throw no shadow. */
function cast(clay: Clay, material: Material, parent: Object3D): void {
  const geometry = clay.geometry();
  let mesh: Mesh;
  if (clay.bones.length > 0) {
    const skinned = new SkinnedMesh(geometry, material);
    skinned.bind(new Skeleton(clay.bones), new Matrix4());
    // The bones move the parts out of the box that Three.js would test.
    skinned.frustumCulled = false;
    skinned.raycast = () => undefined;
    mesh = skinned;
  } else mesh = new Mesh(geometry, material);
  const { bold } = clay;
  mesh.onBeforeShadow = () => geometry.setDrawRange(0, bold);
  mesh.onAfterShadow = () => geometry.setDrawRange(0, Infinity);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
}

// ---------------------------------------------------------------------------------------------
// The skeleton.

interface Limb {
  a: Bone;
  b: Bone;
  end: Bone;
}
interface Hand extends Limb {
  knuckles: Bone;
  tips: Bone;
}

/** A lock of hair or a tail of cloth: a chain of bones that sways. */
interface Strand {
  bones: readonly Bone[];
  /** How far each bone lifts out, in radians: when he sits, and when he floats. */
  sit: readonly number[];
  fly: readonly number[];
  /** Its way out, as a turn from the front, and how far it turns from there when he floats. */
  yaw: number;
  veer: number;
  /** How far, how fast, and when it sways. */
  sway: number;
  rate: number;
  phase: number;
}

interface Body {
  clay: Clay;
  hips: Bone;
  chest: Bone;
  head: Bone;
  arms: readonly [Hand, Hand];
  legs: readonly [Limb, Limb];
  strands: Strand[];
  /** The joint of the black shadows over the eyes. It is between the eyes. */
  shade: Bone;
}

/**
 * A chain that hangs down from p. Its own +z is its way out, turned by `yaw` from the front.
 * The lists `sit` and `fly` have one number for each bone.
 */
function strand(
  b: Body,
  parent: Bone,
  p: Vec3,
  length: number,
  s: Omit<Strand, 'bones' | 'phase'>,
): Strand {
  const step = length / s.sit.length;
  const bones: Bone[] = [];
  s.sit.forEach((_, i) => {
    const up = bones[i - 1];
    bones.push(up ? b.clay.joint([0, -step, 0], up) : b.clay.joint(p, parent, s.yaw));
  });
  const made: Strand = { ...s, bones, phase: b.strands.length * 1.9 };
  b.strands.push(made);
  return made;
}

/** The cloth of a strand. Each row is [share of the length, half width, half depth]. */
function clothe(
  b: Body,
  s: Strand,
  length: number,
  rows: readonly (readonly [number, number, number])[],
  color: string,
): void {
  const n = s.bones.length;
  const rings = rows.map(([u, w, d]): Ring => {
    const i = clamp(Math.floor(u * n + 1e-6), 0, n - 1);
    const seam = i > 0 && u * n - i < 0.02;
    return { p: [0, -u * length, 0], w, d, on: s.bones[i], to: seam ? s.bones[i - 1] : undefined };
  });
  b.clay.loft(s.bones[0] ?? null, rings, 4, color, { open: true });
}

/** The bones, the trunk, the sleeves with the hands, and the legs. */
function buildBody(): Body {
  const clay = new Clay();
  const hips = clay.joint([0, BODY.hip[1], 0], null);
  const chest = clay.joint([0, BODY.waist - BODY.hip[1], 0], hips);
  const head = clay.joint([0, BODY.neck - BODY.waist, 0], chest);

  const n = BODY.neck - BODY.waist;
  const low = BODY.hip[1] - BODY.waist;
  const [cw, cd] = BODY.chest;
  const sw = BODY.shoulder[0];

  // The light jacket is the body. The haori lies on it and stays open in front.
  clay.loft(
    chest,
    [
      { p: [0, low - 0.05, 0], w: BODY.belly, d: cd * 0.95, on: hips },
      { p: [0, 0, 0], w: BODY.belly * 0.95, d: cd * 0.9, to: hips },
      { p: [0, n * 0.55, 0], w: cw, d: cd },
      { p: [0, n * 0.86, 0], w: cw * 0.8, d: cd * 0.85 },
      { p: [0, n, -0.005], w: BODY.throat * 1.35, d: BODY.throat * 1.3 },
    ],
    ROUND,
    JACKET,
    { open: true },
  );
  clay.loft(
    chest,
    [
      { p: [0, n * 0.9, 0], w: BODY.throat, d: BODY.throat },
      { p: [0, n + 0.05, 0.01], w: BODY.throat, d: BODY.throat, to: head },
    ],
    ROUND,
    SKIN_LOW,
    { open: true },
  );
  clay.loft(
    chest,
    [
      { p: [0, 0.03, 0], w: BODY.belly * 1.06, d: cd * 1.04 },
      { p: [0, -0.035, 0], w: BODY.belly * 1.1, d: cd * 1.08, to: hips },
    ],
    ROUND,
    EDGE,
  );
  // The back of the haori.
  clay.loft(
    chest,
    [
      { p: [0, n * 0.98, -cd * 0.3], w: sw * 0.62, d: cd * 0.55 },
      { p: [0, n * 0.84, -cd * 0.3], w: sw * 0.98, d: cd * 0.85 },
      { p: [0, n * 0.45, -cd * 0.35], w: sw * 0.92, d: cd * 0.95 },
      { p: [0, 0, -cd * 0.35], w: BODY.belly * 1.22, d: cd * 0.95, to: hips },
      { p: [0, low - 0.07, -cd * 0.4], w: BODY.belly * 1.4, d: cd * 1.05, on: hips },
    ],
    ROUND,
    HAORI,
  );
  // Its two front edges make the white V.
  for (const k of [-1, 1]) {
    const edge = (y: number, inner: number, w: number, z: number, on?: Bone, to?: Bone): Ring => ({
      p: [k * (inner + w), y, z],
      w,
      d: 0.018,
      on,
      to,
    });
    clay.loft(
      chest,
      [
        edge(n * 1.02, BODY.throat * 1.15, 0.03, cd * 0.1),
        edge(n * 0.86, BODY.throat * 1.25, sw * 0.26, cd * 0.82),
        edge(n * 0.5, cw * 0.36, sw * 0.3, cd * 1.08),
        edge(0, cw * 0.14, sw * 0.32, cd * 1.08, undefined, hips),
        edge(low - 0.05, cw * 0.62, sw * 0.26, cd * 1.12, hips),
      ],
      4,
      HAORI,
    );
    // The high collar stands around the neck.
    clay.loft(
      chest,
      [
        { p: [k * BODY.throat * 0.7, n + 0.075, -cd * 0.62], w: 0.012, d: 0.055 },
        { p: [k * BODY.throat * 1.75, n + 0.055, -cd * 0.2], w: 0.012, d: 0.055 },
        { p: [k * BODY.throat * 1.6, n * 0.96, cd * 0.62], w: 0.012, d: 0.04 },
        { p: [k * cw * 0.42, n * 0.55, cd * 1.16], w: 0.012, d: 0.012 },
        { p: [k * cw * 0.16, 0.02, cd * 1.16], w: 0.012, d: 0.01 },
      ],
      4,
      EDGE,
    );
  }

  const arm = (s: Side): Hand => {
    const k = signOf(s);
    const a = clay.joint([k * sw, BODY.shoulder[1] - BODY.waist, BODY.shoulder[2]], chest);
    const b = clay.joint([0, -BODY.upper, 0], a);
    const end = clay.joint([0, -BODY.fore, 0], b);
    const h = BODY.hand;
    const knuckles = clay.joint([0, -0.062 * h, 0], end);
    const tips = clay.joint([0, -0.042 * h, 0], knuckles);
    const [s0, s1] = BODY.sleeve;
    // The sleeve is wide and ends on the lower arm.
    clay.loft(
      a,
      [
        { p: [-k * 0.02, 0.045, 0], w: s0 * 0.6, d: s0 * 0.7, on: a, to: chest },
        { p: [0, -0.03, 0], w: s0, d: s0 * 1.08 },
        { p: [0, -BODY.upper * 0.6, 0], w: s0 * 1.02, d: s0 * 1.15 },
        { p: [0, -BODY.upper, -0.01], w: lerp(s0, s1, 0.5), d: lerp(s0, s1, 0.6), to: b },
        { p: [0, -BODY.upper - BODY.fore * 0.42, -0.02], w: s1, d: s1 * 1.35, on: b },
      ],
      ROUND,
      HAORI,
      { open: true },
    );
    clay.loft(
      b,
      [
        { p: [0, -BODY.fore * 0.44, -0.02], w: s1 * 0.93, d: s1 * 1.28 },
        { p: [0, -BODY.fore * 0.46, -0.02], w: s1 * 0.85, d: s1 * 1.15 },
      ],
      ROUND,
      EDGE,
    );
    // The lower arm and its bracer.
    const r = 0.03 * h;
    clay.loft(
      b,
      [
        { p: [0, -BODY.fore * 0.35, 0], w: r * 1.05, d: r * 1.15 },
        { p: [0, -BODY.fore * 0.86, 0], w: r * 0.95, d: r * 1.1 },
        { p: [0, -BODY.fore * 0.88, 0], w: r * 0.7, d: r * 0.85 },
        { p: [0, -BODY.fore, 0], w: r * 0.62, d: r * 0.8 },
      ],
      ROUND,
      EDGE,
      { open: true },
    );
    clay.fine = true;
    for (const u of [0.6, 0.8])
      clay.loft(
        b,
        [
          { p: [0, -BODY.fore * (u - 0.035), 0], w: r * 1.12, d: r * 1.25 },
          { p: [0, -BODY.fore * (u + 0.035), 0], w: r * 1.12, d: r * 1.25 },
        ],
        ROUND,
        WRAP,
      );
    clay.fine = false;
    // The hand: a palm that faces the body, four fingers with two joints, and a thumb.
    clay.loft(
      end,
      [
        { p: [0, 0.012 * h, 0], w: 0.015 * h, d: 0.02 * h },
        { p: [0, -0.03 * h, 0], w: 0.017 * h, d: 0.036 * h },
        { p: [0, -0.068 * h, 0], w: 0.014 * h, d: 0.038 * h },
      ],
      4,
      SKIN,
    );
    for (let i = 0; i < 4; i++) {
      const z = (1.5 - i) * 0.0195 * h;
      const long = [1.04, 1.1, 1.02, 0.86][i] ?? 1;
      clay.loft(
        end,
        [
          { p: [0, -0.06 * h, z], w: 0.0105 * h, d: 0.0088 * h, on: end, to: knuckles },
          { p: [0, -0.104 * h, z], w: 0.0098 * h, d: 0.0086 * h, on: knuckles, to: tips },
          { p: [0, -0.104 * h - 0.05 * h * long, z], w: 0.0062 * h, d: 0.0062 * h, on: tips },
        ],
        3,
        SKIN,
        { open: true },
      );
    }
    clay.loft(
      end,
      [
        { p: [0, -0.012 * h, 0.022 * h], w: 0.012 * h, d: 0.012 * h },
        { p: [-k * 0.012 * h, -0.05 * h, 0.05 * h], w: 0.0105 * h, d: 0.0105 * h },
        { p: [-k * 0.026 * h, -0.09 * h, 0.054 * h], w: 0.007 * h, d: 0.007 * h },
      ],
      4,
      SKIN,
    );
    return { a, b, end, knuckles, tips };
  };

  const leg = (s: Side): Limb => {
    const k = signOf(s);
    const a = clay.joint([k * BODY.hip[0], 0, 0], hips);
    const b = clay.joint([0, -BODY.thigh, 0], a);
    const end = clay.joint([0, -BODY.shin, 0], b);
    const w = BODY.trousers;
    clay.loft(
      a,
      [
        { p: [0, 0.03, 0], w: w * 0.72, d: w * 0.85, on: hips, to: a },
        { p: [0, -BODY.thigh * 0.3, 0], w: w * 0.88, d: w * 0.98 },
        { p: [0, -BODY.thigh * 0.95, 0], w: w * 0.95, d: w * 1.02, to: b },
        { p: [0, -BODY.thigh - BODY.shin * 0.36, -0.012], w: w * 1.02, d: w * 1.12, on: b },
        { p: [0, -BODY.thigh - BODY.shin * 0.48, -0.005], w: w * 0.66, d: w * 0.74, on: b },
      ],
      ROUND,
      TROUSERS,
      { open: true },
    );
    // Two pleats down the front.
    clay.fine = true;
    for (const x of [-0.32, 0.34]) {
      const pleat = (y: number, d: number, on: Bone, to?: Bone): Ring => ({
        p: [w * x, y, d * w],
        w: 0.006,
        d: 0.004,
        on,
        to,
      });
      clay.loft(
        a,
        [
          pleat(-BODY.thigh * 0.3, 1.0, a),
          pleat(-BODY.thigh * 0.95, 1.04, a, b),
          pleat(-BODY.thigh - BODY.shin * 0.36, 1.03, b),
        ],
        4,
        EDGE,
      );
    }
    clay.fine = false;
    // The wraps on the shin, then the boot.
    const [bw, bl] = BODY.boot;
    clay.loft(
      b,
      [
        { p: [0, -BODY.shin * 0.42, 0], w: bw * 0.98, d: bw * 1.12 },
        { p: [0, -BODY.shin * 0.84, 0], w: bw * 0.8, d: bw * 0.95 },
      ],
      ROUND,
      WRAP,
    );
    clay.fine = true;
    clay.loft(
      b,
      [
        { p: [0, -BODY.shin * 0.62, 0], w: bw * 1.02, d: bw * 1.12 },
        { p: [0, -BODY.shin * 0.68, 0], w: bw * 0.98, d: bw * 1.1 },
      ],
      ROUND,
      HAORI,
    );
    clay.fine = false;
    clay.loft(
      b,
      [
        { p: [0, -BODY.shin * 0.8, 0], w: bw * 0.95, d: bw * 1.08 },
        { p: [0, -BODY.shin * 1.03, 0.004], w: bw * 0.78, d: bw * 0.95, to: end },
      ],
      ROUND,
      BOOT,
    );
    clay.loft(
      end,
      [
        { p: [0, -0.02, -bw * 1.1], w: bw * 0.62, d: 0.03 },
        { p: [0, -0.018, bw * 0.4], w: bw * 0.86, d: 0.036 },
        { p: [0, -0.034, bl * 0.6], w: bw * 0.92, d: 0.022 },
        { p: [0, -0.042, bl * 0.92], w: bw * 0.4, d: 0.013 },
      ],
      ROUND,
      BOOT,
    );
    clay.box(end, [bw * 1.2, 0.035, bw * 0.9], [0, -0.05, -bw * 0.6], BOOT);
    return { a, b, end };
  };

  return {
    clay,
    hips,
    chest,
    head,
    arms: [arm(0), arm(1)],
    legs: [leg(0), leg(1)],
    strands: [],
    shade: clay.joint([0, 0.175, 0.138], head),
  };
}

/** The tails of the haori, and the hem of the light jacket in front. */
function buildTails(b: Body): void {
  const cd = BODY.chest[1];
  const length = 0.72;
  const thick = 0.012;
  // Two long ones behind him and two short ones at his sides. In the air the long ones stream away
  // to the left and to the right: one narrow with a wave, one wide.
  for (const [x, z, yaw, sit, fly, veer, w, l] of [
    [
      -0.5,
      -1.15,
      Math.PI + 0.2,
      [1.05, -0.55, -0.15, 0.85],
      [1.25, 0.35, -1.0, 0.35],
      1.0,
      0.72,
      1.45,
    ],
    [
      0.5,
      -1.15,
      Math.PI - 0.2,
      [1.05, -0.55, -0.15, 0.85],
      [1.0, 0.5, 0.35, -1.1],
      -0.85,
      1.12,
      1.3,
    ],
    [-1.1, -0.45, -Math.PI * 0.6, [1.25, -0.35, -0.5], [0.32, 0.22, 0.3], 0, 0.72, 0.72],
    [1.1, -0.45, Math.PI * 0.6, [1.25, -0.35, -0.5], [0.4, 0.2, 0.2], 0, 0.72, 0.72],
  ] as const) {
    const s = strand(b, b.hips, [x * BODY.belly, 0.02, z * cd * 0.85], length * l, {
      yaw,
      sit,
      fly,
      veer,
      sway: 0.13,
      rate: 1.5,
    });
    const n: number = sit.length;
    const wide = 0.2 * w;
    clothe(
      b,
      s,
      length * l,
      n > 3
        ? [
            [0, wide * 0.8, thick],
            [0.25, wide * 1.1, thick],
            [0.5, wide * 1.15, thick],
            [0.75, wide * 0.85, thick],
            [1, wide * 0.12, thick * 0.7],
          ]
        : [
            [0, wide * 0.8, thick],
            [1 / 3, wide, thick],
            [2 / 3, wide * 1.1, thick],
            [1, wide * 0.9, thick * 0.7],
          ],
      HAORI,
    );
  }
  const hem = strand(b, b.hips, [0, 0, BODY.trousers * 1.1], length * 0.5, {
    yaw: 0,
    sit: [1.15, -0.2],
    fly: [0.2, 0.15],
    veer: 0,
    sway: 0.07,
    rate: 1.4,
  });
  clothe(
    b,
    hem,
    length * 0.5,
    [
      [0, BODY.belly * 0.42, thick],
      [0.5, BODY.belly * 0.7, thick],
      [1, BODY.belly * 0.58, thick],
    ],
    JACKET,
  );
}

/** The skull, the nose, the eyes, the dry skin under them, the mouth, and the black shadows. */
function buildFace({ clay, head, shade }: Body): void {
  clay.loft(
    head,
    [
      { p: [0, 0.01, 0.075], w: 0.045, d: 0.04 },
      { p: [0, 0.075, 0.03], w: 0.105, d: 0.1 },
      { p: [0, 0.17, 0.0], w: 0.13, d: 0.135 },
      { p: [0, 0.3, 0.0], w: 0.124, d: 0.132 },
      { p: [0, 0.37, -0.01], w: 0.08, d: 0.085 },
    ],
    8,
    SKIN,
  );
  clay.loft(
    head,
    [
      { p: [0, 0.18, 0.135], w: 0.01, d: 0.008 },
      { p: [0, 0.112, 0.16], w: 0.022, d: 0.018 },
      { p: [0, 0.098, 0.13], w: 0.014, d: 0.008 },
    ],
    4,
    SKIN_LOW,
  );
  // One eye: its middle, its width and height, and how far it turns to the side of the face.
  const eye = { x: 0.057, y: 0.175, z: 0.138, w: 0.072, h: 0.044, turn: 0.3 };
  const back = Math.tan(eye.turn);
  clay.fine = true;
  for (const k of [-1, 1]) {
    const at = (x: number, y: number, z: number): Vec3 => [
      k * (eye.x + x),
      eye.y + y,
      eye.z + z - Math.max(0, x) * back,
    ];
    const r: Vec3 = [0, k * eye.turn, 0];
    clay.box(head, [eye.w * 1.15, eye.h * 0.5, 0.012], at(0, -eye.h * 0.66, -0.004), '#c4a6b2', r);
    // The whole eye is black, with skin between it and the brow.
    const lid = (x: number, y: number, half: number): Ring => ({
      p: at(eye.w * x, eye.h * y, 0.002),
      w: eye.h * half,
      d: 0.007,
    });
    clay.loft(
      head,
      [lid(-0.5, -0.2, 0), lid(-0.22, -0.02, 0.4), lid(0.2, 0.06, 0.48), lid(0.54, 0.12, 0)],
      4,
      EYE,
      { right: [0, 1, 0] },
    );
    clay.box(head, [eye.w * 1.05, eye.h * 0.2, 0.016], at(0, eye.h * 0.98, 0.002), HAIR[0], [
      0,
      k * eye.turn,
      -k * 0.16,
    ]);
    // The cracks run down from the eye.
    for (const [x, len, tilt] of [
      [-0.42, 0.75, 0.25],
      [0.02, 1.15, -0.1],
      [0.44, 0.8, -0.35],
    ] as const)
      clay.box(
        head,
        [eye.w * 0.07, eye.h * len, 0.012],
        at(eye.w * x, -eye.h * (0.95 + len / 2), -0.003),
        '#8a6474',
        [0, k * eye.turn, k * tilt],
      );
    const over = (x: number, y: number, z: number): Vec3 => [
      k * (eye.x + x),
      y,
      z - Math.max(0, x) * back,
    ];
    // The shadow has the shape of the eye, only larger, so it still reads as an eye.
    const pool = (x: number, y: number, half: number): Ring => ({
      p: over(eye.w * x, eye.h * y, 0.012),
      w: eye.h * half,
      d: 0.008,
    });
    clay.loft(
      shade,
      [pool(-0.62, -0.35, 0), pool(-0.26, -0.1, 0.72), pool(0.24, 0, 0.8), pool(0.7, 0.3, 0)],
      4,
      EYE,
      { right: [0, 1, 0] },
    );
    for (const [x, len] of [
      [-0.27, 0.8],
      [0.04, 1.4],
      [0.3, 0.9],
    ] as const)
      clay.box(
        shade,
        [eye.w * 0.11, eye.h * len, 0.018],
        over(eye.w * x, -eye.h * (0.6 + len / 2), 0.008),
        EYE,
        r,
      );
  }
  clay.box(
    head,
    [eye.w * 0.75, eye.h * 0.16, 0.012],
    [0.005, 0.06, 0.125],
    '#8a5a66',
    [0, 0, 0.09],
  );
  clay.fine = false;
}

/** The hair lies close to the skull. All of it starts at a parting on the crown and falls down. */
function buildHair(b: Body): void {
  const { clay, head } = b;
  /** A point on the hair of the skull. a: the way out from the front. e: the angle over the ears. */
  const scalp = (a: number, e: number, out = 1): Vec3 => [
    Math.sin(a) * Math.cos(e) * 0.156 * out,
    0.275 + Math.sin(e) * 0.152 * out,
    -0.02 + Math.cos(a) * Math.cos(e) * 0.162 * out,
  ];
  clay.loft(
    head,
    [
      ...[1.5, 1.15, 0.8, 0.45, 0.1].map((e): Ring => {
        const [, y] = scalp(0, e);
        return { p: [0, y, -0.02], w: Math.cos(e) * 0.155, d: Math.cos(e) * 0.161 };
      }),
      { p: [0, 0.19, -0.05], w: 0.143, d: 0.12 },
      { p: [0, 0.09, -0.08], w: 0.125, d: 0.085 },
      { p: [0, 0.01, -0.085], w: 0.085, d: 0.055 },
    ],
    12,
    HAIR[0],
  );
  /**
   * A flat strand along a soft curve through the points. The part after the share `root` hangs
   * free: it sways, and it lifts by `lift` when he floats. `blunt` keeps its end wide.
   */
  const tress = (
    yaw: number,
    points: readonly Vec3[],
    w: number,
    color: string,
    root: number,
    o: { rows?: number; lift?: number; sway?: number; blunt?: number } = {},
  ): void => {
    const { rows = 6, lift = 0.1, sway = 0.05, blunt = 0 } = o;
    const path = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
    const at = (u: number): Vec3 => {
      const p = path.getPoint(u);
      return [p.x, p.y, p.z];
    };
    const s = strand(b, head, at(root), 1, {
      yaw,
      sit: [0],
      fly: [lift],
      veer: 0,
      sway,
      rate: 1.25,
    });
    const rings = Array.from({ length: rows + 1 }, (_, i): Ring => {
      const u = i / rows;
      const wide = w * (0.3 + 2.5 * u * (1 - u)) * Math.min(1, (1 - u) * 2.4 + blunt);
      return {
        p: at(u),
        w: i === rows ? 0 : wide,
        d: Math.min(0.012, wide * 0.8),
        on: u <= root ? head : s.bones[0],
      };
    });
    clay.loft(head, rings, 4, color, { right: [Math.cos(yaw), 0, -Math.sin(yaw)], open: true });
  };
  /** A point on the parting: a line on the crown from the front to the back. */
  const parting = (z: number, side: number): Vec3 => [
    0.012 + side * 0.01,
    0.274 + 0.152 * Math.sqrt(1 - ((z + 0.02) / 0.162) ** 2),
    z,
  ];
  const tone = (i: number): string => HAIR[i % 3] ?? HAIR[0];
  // The line of the parting closes the gap between the two sides.
  clay.loft(
    head,
    [0.07, 0.03, -0.02, -0.07, -0.115, -0.15].map((z): Ring => {
      const [x, y] = parting(z, 0);
      return { p: [x, y, z], w: 0.016, d: 0.009 };
    }),
    4,
    HAIR[0],
  );
  const roll = createRandom(12);
  // The sides and the back: compact locks to the jaw and the shoulders.
  for (let i = 0; i < 13; i++) {
    const a = 1.12 + ((2 * Math.PI - 2.24) * i) / 12;
    const end = [-0.045, 0.02, -0.01, 0.045][i % 4] ?? 0;
    const [x, , z] = scalp(a, 0);
    const wave = (i % 2 ? 1 : -1) * (0.012 + roll() * 0.014);
    const tip = 0.93 + roll() * 0.16;
    tress(
      a,
      [
        parting(-0.03 + Math.cos(a) * 0.07, Math.sin(a) > 0 ? 1 : -1),
        scalp(a, 0.85, 1.02),
        scalp(a, 0.2, 1.02),
        [x + wave * Math.cos(a), 0.14, z - wave * Math.sin(a)],
        [x * tip - wave * Math.cos(a), end, z * tip + wave * Math.sin(a)],
      ],
      0.042,
      tone(i),
      0.5,
    );
  }
  // The bangs. They leave skin between them, so both eyes stay free. The longest one falls between
  // the eyes and turns to his left cheek.
  for (const [start, brow, x, y, w, i] of [
    [-0.02, -0.03, -0.03, 0.185, 0.026, 1],
    [-0.05, -0.072, -0.092, 0.196, 0.028, 0],
    [-0.08, -0.12, -0.132, 0.12, 0.024, 2],
    [0.0, 0.0, 0.03, 0.085, 0.03, 0],
    [0.02, 0.025, 0.012, 0.14, 0.018, 2],
    [0.05, 0.068, 0.082, 0.2, 0.026, 1],
    [0.08, 0.115, 0.13, 0.11, 0.024, 0],
  ] as const) {
    const bow = (v: number): number => Math.sqrt(1 - (v / 0.19) ** 2);
    tress(
      x * 5,
      [
        parting(0.05, Math.sign(start)),
        [start * 0.9 + 0.006, 0.378, -0.02 + 0.136 * bow(start)],
        [brow, 0.285, -0.02 + 0.178 * bow(brow)],
        [(brow + x) / 2 + (x - brow) * 0.1, (0.27 + y) / 2, -0.02 + 0.187 * bow(brow)],
        [x, y, -0.02 + 0.182 * bow(x)],
      ],
      w,
      tone(i),
      0.45,
      { lift: 0.06, sway: 0.035 },
    );
  }
  // A few thin strays lift away: two at the crown, the others near the ears and at the tips.
  clay.fine = true;
  for (const [a, e, points] of [
    [
      -1.45,
      0.05,
      [
        [0.028, -0.012],
        [0.05, -0.06],
        [0.03, -0.12],
        [0.05, -0.165],
      ],
    ],
    [
      -1.8,
      -0.2,
      [
        [0.03, 0.0],
        [0.052, -0.035],
        [0.05, -0.08],
      ],
    ],
    [
      -1.1,
      -0.6,
      [
        [0.016, -0.05],
        [0.036, -0.09],
        [0.02, -0.12],
      ],
    ],
    [
      1.5,
      0.2,
      [
        [0.03, 0.008],
        [0.066, -0.02],
        [0.074, -0.075],
        [0.055, -0.11],
      ],
    ],
    [
      1.2,
      -0.45,
      [
        [0.022, -0.045],
        [0.044, -0.09],
        [0.03, -0.125],
      ],
    ],
    [
      1.95,
      -0.3,
      [
        [0.03, -0.05],
        [0.028, -0.1],
        [0.056, -0.13],
      ],
    ],
    [
      -2.3,
      1.0,
      [
        [0.022, 0.02],
        [0.05, 0.012],
      ],
    ],
    [
      2.6,
      0.7,
      [
        [0.03, 0.012],
        [0.055, -0.02],
        [0.05, -0.05],
      ],
    ],
  ] as const) {
    const from = scalp(a, e);
    const out = points.map(([r, y]): Vec3 => [
      from[0] + Math.sin(a) * r,
      from[1] + y,
      from[2] + Math.cos(a) * r,
    ]);
    tress(a, [scalp(a, e + 0.25, 0.98), from, ...out], 0.0065, HAIR[0], 0.2, {
      rows: 7,
      lift: 0.2,
      sway: 0.09,
      blunt: 0.4,
    });
  }
  clay.fine = false;
}

// ---------------------------------------------------------------------------------------------
// The poses.

/** One stance. Side 0 is his right side. Turns are in the space of the model. */
interface Stance {
  hips: Vec3;
  hipTurn: Vec3;
  chestTurn: Vec3;
  headTurn: Vec3;
  /** For each side: the wrist, the way of the elbow, the turn of the hand, and the curl. */
  hands: readonly [readonly [Vec3, Vec3, Vec3, number], readonly [Vec3, Vec3, Vec3, number]];
  /** For each side: the ankle, the way of the knee, and the turn of the foot. */
  feet: readonly [readonly [Vec3, Vec3, Vec3], readonly [Vec3, Vec3, Vec3]];
}

/** A stance as a list of numbers, so a blend of two stances is one loop. */
const flat = (s: Stance): Float32Array =>
  new Float32Array([
    ...s.hips,
    ...s.hipTurn,
    ...s.chestTurn,
    ...s.headTurn,
    ...s.hands.flat(2),
    ...s.feet.flat(2),
  ]);
// Where the hands and the feet start in the list, and how many numbers each one has.
const HANDS = 12;
const HAND_N = 10;
const FEET = HANDS + 2 * HAND_N;
const FEET_N = 9;

// Bends a limb of two bones, so its end is at `goal`. All points are in the space of the parent.
const u1 = new Vector3();
const p1 = new Vector3();
const x1 = new Vector3();
const y1 = new Vector3();
const z1 = new Vector3();
const m1 = new Matrix4();
function bend(limb: Limb, a: number, b: number, goal: Vector3, pole: Vector3, arm: boolean): void {
  u1.copy(goal).sub(limb.a.position);
  const d = clamp(u1.length(), Math.abs(a - b) + 0.01, (a + b) * 0.999);
  u1.normalize();
  p1.copy(pole).addScaledVector(u1, -pole.dot(u1)).normalize();
  const cosA = clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1);
  const sinA = Math.sqrt(1 - cosA * cosA);
  // y goes up the bone. z is the way that the knee points, and the way that the elbow does not.
  y1.copy(u1).multiplyScalar(-cosA).addScaledVector(p1, -sinA);
  x1.crossVectors(p1, u1);
  if (arm) x1.negate();
  z1.crossVectors(x1, y1);
  limb.a.quaternion.setFromRotationMatrix(m1.makeBasis(x1, y1, z1));
  const cosE = clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1);
  limb.b.rotation.set((arm ? -1 : 1) * (Math.PI - Math.acos(cosE)), 0, 0);
}

const goal = new Vector3();
const pole = new Vector3();
const e1 = new Euler(0, 0, 0, 'YXZ');
const qChest = new Quaternion();
const qBack = new Quaternion();
const qEnd = new Quaternion();
const toHips = new Matrix4();
const toChest = new Matrix4();

/** The turn that starts at i in the list. */
function turnAt(n: Float32Array, i: number, out: Quaternion): Quaternion {
  return out.setFromEuler(e1.set(n[i] ?? 0, n[i + 1] ?? 0, n[i + 2] ?? 0));
}

/** Moves the bones to a stance. */
function applyStance(b: Body, n: Float32Array, breath: number): void {
  b.hips.position.fromArray(n, 0);
  turnAt(n, 3, b.hips.quaternion);
  turnAt(n, 6, qChest);
  b.chest.quaternion.copy(qBack.copy(b.hips.quaternion).invert()).multiply(qChest);
  b.head.quaternion.copy(qBack.copy(qChest).invert()).multiply(turnAt(n, 9, qEnd));
  b.hips.updateMatrix();
  b.chest.updateMatrix();
  toHips.copy(b.hips.matrix).invert();
  toChest.multiplyMatrices(b.hips.matrix, b.chest.matrix).invert();
  for (const s of SIDES) {
    const limb = b.arms[s];
    const i = HANDS + s * HAND_N;
    limb.a.position.y = BODY.shoulder[1] - BODY.waist + breath * 0.006;
    goal.fromArray(n, i).applyMatrix4(toChest);
    pole.fromArray(n, i + 3).transformDirection(toChest);
    bend(limb, BODY.upper, BODY.fore, goal, pole, true);
    qBack.copy(qChest).multiply(limb.a.quaternion).multiply(limb.b.quaternion).invert();
    limb.end.quaternion.multiplyQuaternions(qBack, turnAt(n, i + 6, qEnd));
    const curl = -signOf(s) * (n[i + 9] ?? 0);
    limb.knuckles.rotation.z = curl;
    limb.tips.rotation.z = curl * 1.1;
  }
  for (const s of SIDES) {
    const limb = b.legs[s];
    const i = FEET + s * FEET_N;
    goal.fromArray(n, i).applyMatrix4(toHips);
    pole.fromArray(n, i + 3).transformDirection(toHips);
    bend(limb, BODY.thigh, BODY.shin, goal, pole, false);
    qBack.copy(b.hips.quaternion).multiply(limb.a.quaternion).multiply(limb.b.quaternion).invert();
    limb.end.quaternion.multiplyQuaternions(qBack, turnAt(n, i + 6, qEnd));
  }
}

// Where the guard of the blade is: in the idle, beside him in the air, and before his face.
const IDLE: Vec3 = [0.63, 1.25, 0.34];
const BESIDE: Vec3 = [0.62, 1.98, 0.32];
const READY: Vec3 = [0.05, 1.98, 0.32];
/** Half the thickness of the grip. The hands close around it. */
const GRIP_HALF = 0.0238;

/** He sits: he leans forward, one knee is up, and his hands hang. */
const SITTING: Stance = {
  hips: [0, 0.62, -0.13],
  hipTurn: [0.15, 0, 0],
  chestTurn: [0.38, 0.05, 0.03],
  headTurn: [-0.14, -0.1, 0.13],
  hands: [
    [[-0.17, 0.85, 0.38], [-1, -0.15, -0.2], [0.05, 0.8, 0], 0.45],
    [[0.31, 0.66, 0.28], [1, 0, -0.4], [-0.1, -0.5, 0.05], 0.4],
  ],
  feet: [
    [
      [-0.24, 0.45, 0.26],
      [-0.45, 0.7, 0.5],
      [0, -0.35, 0],
    ],
    [
      [0.24, 0.29, 0.36],
      [0.5, 0.6, 0.5],
      [0, 0.35, 0],
    ],
  ],
};

/** He floats: upright and limp, the head a little down, the toes down. */
function floating(): Stance {
  const hip = SIZE.float + BODY.hip[1] + 0.02;
  const sole = SIZE.float + BODY.boot[1] * 0.85;
  const sx = BODY.shoulder[0];
  const reach = BODY.upper + BODY.fore;
  const y = SIZE.float + BODY.shoulder[1] - reach * 0.93;
  return {
    hips: [0, hip, 0],
    hipTurn: [0.02, 0, 0],
    chestTurn: [0.08, 0, 0.03],
    headTurn: [-0.08, -0.12, 0.12],
    hands: [
      [[-sx - reach * 0.2, y, 0.09], [-0.6, 0, -1], [-0.15, 0.25, -0.12], 0.3],
      [[sx + reach * 0.17, y - 0.01, 0.05], [0.6, 0, -1], [-0.1, -0.25, 0.1], 0.38],
    ],
    feet: [
      [
        [-BODY.hip[0] * 1.05, sole, -0.02],
        [-0.15, 0, 1],
        [1.05, -0.15, 0],
      ],
      [
        [BODY.hip[0] * 0.85, sole + BODY.shin * 0.13, -0.1],
        [0.15, 0, 1],
        [1.2, 0.12, 0],
      ],
    ],
  };
}

/** He holds the blade upright before his face, with the guard at READY. */
function drawing(): Stance {
  const h = BODY.hand;
  // The palm is beside the grip, and the fingers go around it.
  const wrist = (k: number, along: number): Vec3 => [
    READY[0] + k * (GRIP_HALF + 0.013 * h),
    READY[1] + along,
    READY[2] - 0.062 * h + 0.0364,
  ];
  return {
    ...floating(),
    chestTurn: [-0.06, 0, 0],
    headTurn: [-0.2, -0.05, 0.1],
    hands: [
      [wrist(-1, 0.075), [-1, 0.15, -0.1], [-Math.PI / 2, 0.12, 0], 1.4],
      [wrist(1, 0.175), [1, 0.35, -0.1], [-Math.PI / 2, -0.12, 0], 1.4],
    ],
  };
}

// ---------------------------------------------------------------------------------------------
// The blade.

/** The blade and the sheath bend a little to the back, both on the same line. */
const curve = (y: number): number => SIZE.sheathBend * (y / SIZE.sheath) ** 2;

/**
 * The guard, seen along the blade: a row of nine ovals on each flat side of the blade, and an open
 * ring at its edge and at its back. The ovals make the soft outline.
 */
function buildGuard(c: Clay): void {
  const span = 0.285 * Math.PI;
  const around = (a: number, r: number, y = 0): Vec3 => [Math.sin(a) * r, y, Math.cos(a) * r];
  for (const k of [0, Math.PI]) {
    // The plate below the ovals, and the rim on its inner side.
    for (const [r, reach, high, deep, color] of [
      [0.092, 1, 0.007, 0.02, GOLD_LOW],
      [0.069, 0.95, 0.0125, 0.0055, GOLD],
    ] as const)
      c.loft(
        null,
        Array.from({ length: 7 }, (_, i): Ring => ({
          p: around(k + span * reach * (i / 3 - 1), r),
          w: high,
          d: deep,
        })),
        4,
        color,
        { right: [0, 1, 0] },
      );
    c.fine = true;
    for (let i = 0; i < 9; i++) {
      const a = k + span * (i / 4 - 1);
      c.loft(
        null,
        [
          { p: around(a, 0.075), w: 0.0095, d: 0.0115 },
          { p: around(a, 0.112), w: 0.0135, d: 0.0145 },
          { p: around(a, 0.125), w: 0.0085, d: 0.0095 },
        ],
        6,
        '#d0a850',
        { right: [Math.cos(a), 0, -Math.sin(a)], open: true },
      );
    }
    c.fine = false;
    // The arched bridge from the collar to the row.
    c.loft(
      null,
      [
        { p: around(k, 0.03, 0.006), w: 0.007, d: 0.006 },
        { p: around(k, 0.05, 0.013), w: 0.006, d: 0.005 },
        { p: around(k, 0.07, 0.006), w: 0.007, d: 0.006 },
      ],
      4,
      GOLD,
    );
  }
  // The two open rings. They join the ends of the rows.
  for (const k of [-1, 1]) {
    c.loft(
      null,
      Array.from({ length: 13 }, (_, i): Ring => {
        const a = (i / 12) * Math.PI * 2;
        return {
          p: [k * (0.074 - Math.cos(a) * 0.044), 0, Math.sin(a) * 0.05],
          w: 0.0125,
          d: 0.0065,
        };
      }),
      4,
      GOLD,
      { right: [0, 1, 0] },
    );
  }
}

/** The blade, and its sheath as a child that can slide off. */
function buildSword(material: Material): { sword: Group; sheath: Group } {
  const sword = new Group();
  const sheath = new Group();
  sword.add(sheath);
  const c = new Clay();
  const g = SIZE.grip;
  const w = GRIP_HALF;

  // The grip: a black wrap over gold. The gold shows as diamonds between the bands.
  c.loft(
    null,
    [
      { p: [0, 0.02, 0], w, d: w * 1.25 },
      { p: [0, g - 0.03, 0], w: w * 0.94, d: w * 1.18 },
    ],
    ROUND,
    '#17151c',
  );
  c.fine = true;
  for (let i = 0; i < 4; i++) {
    const y = 0.052 + ((g - 0.1) * (i + 0.5)) / 4;
    const s = ((g - 0.1) / 4) * 0.52;
    c.box(null, [s, s, w * 2.62], [0, y, 0], GOLD, [0, 0, Math.PI / 4]);
    c.box(null, [w * 2.12, s, s], [0, y, 0], GOLD, [Math.PI / 4, 0, 0]);
  }
  c.fine = false;
  c.box(null, [w * 2.5, 0.042, w * 3.0], [0, g - 0.02, 0], '#8f8577');
  c.box(null, [w * 2.4, 0.04, w * 2.9], [0, 0.03, 0], GOLD_LOW);

  buildGuard(c);

  // The bare blade. The edge is brighter than the back.
  const long = SIZE.sheath - 0.045;
  const steel = (x: number, wide: number, thick: number, tip: number): Ring[] => [
    ...[0, 0.3, 0.62, 0.92].map((u): Ring => ({
      p: [x, -u * long, -curve(u * long)],
      w: wide,
      d: thick,
    })),
    { p: [tip, -long, -curve(long)], w: 0, d: 0 },
  ];
  const b = 0.0175;
  c.loft(null, steel(-b * 0.55, b * 0.8, b * 0.42, b * 0.6), 4, '#8f99a6');
  c.loft(null, steel(b * 0.75, b * 0.75, b * 0.24, b * 0.6), 4, '#f1f5fa', { bright: 1.25 });
  c.box(null, [b * 3.6, 0.03, b * 1.6], [0, -0.03, 0], GOLD);
  cast(c, material, sword);

  // The lacquered sheath, with a line of light and two rings of cord.
  const l = new Clay();
  const lacquer = (x: number, z: number, wide: number, thick: number, y0: number): Ring[] =>
    [y0, 0.25, 0.5, 0.75, 1].map((u): Ring => ({
      p: [x, -0.018 - u * (SIZE.sheath - 0.018), z - curve(u * SIZE.sheath)],
      w: wide * (u === 1 ? 0.8 : 1),
      d: thick * (u === 1 ? 0.8 : 1),
    }));
  l.loft(null, lacquer(0, 0, b * 2.25, b * 1.5, 0), ROUND, '#1d1219');
  l.fine = true;
  l.loft(null, lacquer(-b * 1.1, b * 1.42, b * 0.24, b * 0.16, 0.12).slice(0, 4), 4, '#6b3a46');
  l.fine = false;
  l.box(null, [b * 5, 0.05, b * 3.5], [0, -0.05, 0], GOLD_LOW);
  l.box(null, [b * 5.1, 0.03, b * 3.6], [0, -0.17, -0.002], '#4a4056');
  l.box(null, [b * 5.1, 0.03, b * 3.6], [0, -0.23, -0.003], '#4a4056');
  l.box(null, [b * 4.4, 0.05, b * 3], [0, -SIZE.sheath + 0.02, -0.048], GOLD_LOW);
  cast(l, material, sheath);
  return { sword, sheath };
}

// ---------------------------------------------------------------------------------------------
// The rubble.

/**
 * A broken stone with a flat top. Its middle is at x, z, and its top is at `top`. `slope` is the
 * size of the top as a part of the size below it.
 */
function stone(
  c: Clay,
  [x, z]: readonly [number, number],
  [w, top, d]: Vec3,
  color: string,
  turn: number,
  sides: number,
  slope: number,
): void {
  c.loft(
    null,
    [
      { p: [x, 0, z], w: (w / 2) * 0.98, d: (d / 2) * 0.98 },
      { p: [x, top * 0.72, z], w: w / 2, d: d / 2 },
      { p: [x, top, z], w: (w / 2) * slope, d: (d / 2) * slope },
    ],
    sides,
    color,
    { right: [Math.cos(turn), 0, -Math.sin(turn)], open: true },
  );
}

/** The rubble that he sits on: stones, and what is left of a desk. */
function buildRubble(): Clay {
  const c = new Clay();
  stone(c, [-0.26, 0.08], [0.86, 0.13, 0.98], STONE[2], 0.1, 6, 0.9);
  stone(c, [0.3, 0.06], [0.73, 0.17, 1.02], STONE[1], -0.25, 5, 0.9);
  stone(c, [-0.03, -0.24], [1.12, 0.32, 0.72], STONE[1], 0.1, 6, 0.9);
  stone(c, [0, -0.14], [0.66, SIZE.seatTop, 0.52], STONE[0], 0.1, 6, 0.94);
  stone(c, [-0.24, 0.26], [0.34, 0.39, 0.32], STONE[3], 0.5, 5, 0.94);
  stone(c, [0.23, 0.36], [0.36, 0.23, 0.36], STONE[0], -0.2, 6, 0.94);
  stone(c, [-0.55, -0.1], [0.28, 0.36, 0.34], STONE[0], 0.7, 5, 0.88);
  // A dead screen, a keyboard, a folder, and small broken stones.
  c.box(null, [0.36, 0.26, 0.05], [-0.5, 0.26, 0.37], '#2a2634', [-0.5, 0.45, 0.12]);
  c.fine = true;
  c.box(null, [0.31, 0.2, 0.03], [-0.492, 0.273, 0.387], '#4d5f86', [-0.5, 0.45, 0.12]);
  c.box(null, [0.27, 0.02, 0.09], [0.5, 0.208, 0.5], '#2a2634', [0, 0.35, 0.04]);
  c.fine = false;
  c.box(null, [0.32, 0.04, 0.13], [0.5, 0.19, 0.5], '#c5bfcc', [0, 0.35, 0.04]);
  c.box(null, [0.2, 0.06, 0.26], [0.53, 0.38, -0.24], '#5d3f77', [0, -0.3, 0]);
  c.fine = true;
  const roll = createRandom(5);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + roll() * 0.3;
    const s = 0.07 + roll() * 0.08;
    c.box(
      null,
      [s * 1.3, s, s],
      [Math.sin(a) * 0.62, 0.13 + roll() * 0.06, Math.cos(a) * 0.53],
      STONE[i % 4] ?? STONE[0],
      [roll() * 0.6, roll() * 3, roll() * 0.6],
    );
  }
  c.fine = false;
  // Sheets of paper: the place, the height of the stone below, and the turn.
  for (const [x, y, z, r] of [
    [0.6, 0.17, 0.2, -0.3],
    [0.02, 0.17, 0.5, 0.2],
    [-0.38, 0.32, -0.32, 0.9],
  ] as const) {
    c.box(null, [0.15, 0.012, 0.2], [x, y + 0.008, z], PAPER, [0, r, 0]);
    c.fine = true;
    c.box(null, [0.1, 0.004, 0.012], [x, y + 0.016, z], '#8d8a94', [0, r, 0]);
    c.fine = false;
  }
  return c;
}

// ---------------------------------------------------------------------------------------------
// The figure.

export function buildFigure(): Figure {
  const body = buildBody();
  buildTails(body);
  buildFace(body);
  buildHair(body);
  // A little brighter than the colors, because the room is dark.
  const material = new MeshLambertMaterial({
    color: new Color().setScalar(1.15),
    vertexColors: true,
    flatShading: true,
  });
  const root = new Group();
  const seat = new Group();
  root.add(seat, body.hips);
  cast(buildRubble(), material, seat);
  cast(body.clay, material, root);
  const { sword, sheath } = buildSword(material);
  root.add(sword);

  const sit = flat(SITTING);
  const fly = flat(floating());
  const hold = flat(drawing());
  /** The stance of this frame. Each call of `pose` fills all of it again. */
  const now = new Float32Array(sit.length);
  const idle = new Vector3(...IDLE);
  const beside = new Vector3(...BESIDE);
  const ready = new Vector3(...READY);

  function pose(rise: number, draw: number, t: number): void {
    // His feet stay on the stones a moment longer than his body. He rises a little too far, above 1.
    const feet = rise > 1 ? rise : smooth((rise - 0.22) / 0.78);
    // First the blade and the hands meet. Then the sheath comes off.
    const meet = smooth(draw / 0.5);
    const off = smooth((draw - 0.45) / 0.45);
    const away = smooth((draw - 0.72) / 0.28);
    for (let i = 0; i < now.length; i++) {
      const k = i >= FEET ? feet : rise;
      const a = sit[i] ?? 0;
      const b = a + ((fly[i] ?? 0) - a) * k;
      now[i] = b + ((hold[i] ?? 0) - b) * meet;
    }
    const breath = Math.sin(t * 1.7);
    const hover = Math.sin(t * 1.15) * 0.022 * clamp(rise, 0, 1);
    now[1] = (now[1] ?? 0) + hover;
    for (const s of SIDES) {
      const hand = HANDS + s * HAND_N + 1;
      now[hand] = (now[hand] ?? 0) + hover + breath * 0.004;
      now[FEET + s * FEET_N + 1] = (now[FEET + s * FEET_N + 1] ?? 0) + hover * feet;
    }
    now[6] = (now[6] ?? 0) - breath * 0.02;
    now[9] = (now[9] ?? 0) + Math.sin(t * 0.8) * 0.025;
    now[11] = (now[11] ?? 0) + Math.sin(t * 0.53 + 1) * 0.03;
    applyStance(body, now, breath);

    for (const s of body.strands) {
      const wind = s.sway * (0.45 + 0.75 * clamp(rise, 0, 1));
      for (let i = 0; i < s.bones.length; i++) {
        const bone = s.bones[i];
        if (!bone) continue;
        const lift = lerp(s.sit[i] ?? 0, s.fly[i] ?? 0, rise);
        bone.rotation.x = -lift - wind * Math.sin(t * s.rate + s.phase - i * 0.9);
        if (i === 0)
          bone.rotation.y = s.yaw + s.veer * rise + wind * 0.6 * Math.sin(t * 0.7 + s.phase);
      }
    }
    const dark = smooth((draw - 0.35) / 0.4);
    body.shade.scale.set(0.8 + 0.2 * dark, Math.max(0.001, dark), dark > 0 ? 1 : 0.001);

    const bob = Math.sin(t * 1.1) * 0.024;
    sword.position.lerpVectors(idle, beside, rise).lerp(ready, meet);
    sword.position.y += lerp(bob, hover, meet);
    sword.rotation.y = Math.sin(t * 0.45) * 0.12 * (1 - meet);
    sheath.position.set(0.34 * away, -off * (SIZE.sheath - 0.02) + 0.12 * away, 0.03 * away);
    sheath.rotation.z = 0.2 * away;
  }
  pose(0, 0, 0);
  return {
    root,
    seat,
    sword,
    marks: {
      seat: [0, SIZE.seatTop, 0],
      chest: [0, 0.93, 0],
      head: [-0.03, 1.29, 0.01],
      sword: IDLE,
      floatChest: [0, 1.9, 0],
    },
    pose,
  };
}
