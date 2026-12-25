// The man, his blade, and his rubble. All versions share one skeleton with bent limbs and one set of
// poses. They differ in the proportions, the head, the hair, the cloth, the rubble, and the look.
//
// The whole man is one mesh with bones. The blade, the sheath, and the rubble are one mesh each.
import {
  BackSide,
  Bone,
  CatmullRomCurve3,
  Color,
  Euler,
  Float32BufferAttribute,
  BufferGeometry,
  Group,
  type Material,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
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
import { type Figure, INK, SIZE, type Versions } from './peerless-kit';

const { lerp } = MathUtils;

/** The blacks of one version: the haori, its edges, the trousers, and three tones of hair. */
interface Dye {
  haori: string;
  edge: string;
  trousers: string;
  hair: readonly [string, string, string];
}
/** For the light of the room. */
const CLOTH: Dye = {
  haori: '#262330',
  edge: '#4a4458',
  trousers: '#3a3546',
  hair: ['#14131b', '#1d1b26', '#2b2838'],
};
/** For the ink look, which shows a color as it is. */
const INKED: Dye = {
  haori: '#121018',
  edge: '#2b2735',
  trousers: '#1c1925',
  hair: ['#09080d', '#09080d', '#09080d'],
};
const JACKET = '#efeae0';
const SKIN = '#fff0ea';
const SKIN_LOW = '#e6cfc8';
const WRAP = '#8b8594';
const BOOT = '#141219';
/** Full black: no light of the room makes it grey, and the ink look puts no strokes on it. */
const EYE = '#000000';
const GOLD = '#c19a45';
const GOLD_LOW = '#8d6d2c';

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
  /** A second bone, and its share. */
  to?: Bone;
  k?: number;
}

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
  /** The triangles of small things. They throw no shadow and get no black line. */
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
    const k = ring.to ? (ring.k ?? 0.5) : 0;
    this.skin.push(own ? this.bones.indexOf(own) : 0, ring.to ? this.bones.indexOf(ring.to) : 0);
    this.skin.push(0, 0);
    this.weight.push(1 - k, k, 0, 0);
    return this.pos.length / 3 - 1;
  }

  /**
   * A skin over cross-sections. The points are in the space of `space` in the rest pose. `right`
   * is the direction of the width. A ring of width 0 is a point. `bright` can be above 1, for a
   * thing that glows in the dark room. `open`: the first end has no lid, because nobody sees it.
   */
  loft(
    space: Object3D | null,
    rings: readonly Ring[],
    sides: number,
    color: string,
    right: Vec3 = [1, 0, 0],
    bright = 1,
    open = false,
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
  box(on: Object3D | null, s: Vec3, p: Vec3, c: string, r: Vec3 = [0, 0, 0], bright = 1): void {
    const q = new Quaternion().setFromEuler(new Euler(...r));
    const up = new Vector3(0, s[1] / 2, 0).applyQuaternion(q);
    const right = new Vector3(1, 0, 0).applyQuaternion(q);
    const ring = (k: number): Ring => ({
      p: [p[0] + up.x * k, p[1] + up.y * k, p[2] + up.z * k],
      w: s[0] / 2,
      d: s[2] / 2,
    });
    this.loft(on, [ring(1), ring(-1)], 4, c, [right.x, right.y, right.z], bright);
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

// ---------------------------------------------------------------------------------------------
// The looks.

interface Look {
  body: Material;
  /** A black line around each shape. */
  line?: Material;
}

const flatLook = (): Look => ({
  // A little brighter than the colors, because the room is dark.
  body: new MeshLambertMaterial({
    color: new Color().setScalar(1.15),
    vertexColors: true,
    flatShading: true,
  }),
});

/**
 * The ink of a manga page. The light of the room does not touch it. A light shape stays paper white
 * and gets black strokes in its shade. A black shape stays black and gets pale strokes in its light.
 */
function inkLook(): Look {
  const body = new MeshLambertMaterial({ vertexColors: true });
  body.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest;')
      .replace(
        '#include <opaque_fragment>',
        `float lit = dot(normalize(vNormal), normalize(vec3(-0.55, 0.6, 0.5)));
        float tone = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
        float dark = 1.0 - smoothstep(0.05, 0.12, tone);
        float at = dot(vRest, vec3(34.0, 58.0, 21.0));
        float soft = fwidth(at);
        float stripe = abs(fract(at) - 0.5) * 2.0;
        float patchy = smoothstep(-0.1, 0.9, sin(dot(vRest, vec3(13.0, -7.0, 17.0))));
        float width = mix(
          smoothstep(-0.05, -0.9, lit) * 0.55,
          smoothstep(0.6, 1.0, lit) * 0.36 * patchy,
          dark
        );
        float stroke = smoothstep(-soft, soft, width - stripe) * step(0.02, width);
        stroke = mix(stroke, width, smoothstep(0.5, 1.2, soft)) * step(0.0005, tone);
        vec3 pen = mix(vec3(0.1, 0.09, 0.13), vec3(0.42, 0.4, 0.48), dark);
        outgoingLight = mix(diffuseColor.rgb, pen, stroke);
        #include <opaque_fragment>`,
      );
  };
  const line = new MeshBasicMaterial({ color: INK, side: BackSide });
  line.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      'vec3 transformed = position + normal * 0.0075;',
    );
  };
  return { body, line };
}

const noHit = (): void => undefined;

/** The mesh of the clay, and its black line if the look has one. */
function cast(clay: Clay, look: Look, parent: Object3D): void {
  const geometry = clay.geometry();
  const { bold } = clay;
  const onlyBold = (): void => geometry.setDrawRange(0, bold);
  const all = (): void => geometry.setDrawRange(0, Infinity);
  const skeleton = clay.bones.length > 0 ? new Skeleton(clay.bones) : null;
  for (const material of [look.body, look.line]) {
    if (!material) continue;
    const mesh = skeleton ? new SkinnedMesh(geometry, material) : new Mesh(geometry, material);
    if (mesh instanceof SkinnedMesh && skeleton) {
      mesh.bind(skeleton, new Matrix4());
      // The bones move the parts out of the box that Three.js would test.
      mesh.frustumCulled = false;
    }
    if (skeleton || material === look.line) mesh.raycast = noHit;
    mesh.onBeforeShadow = onlyBold;
    mesh.onAfterShadow = all;
    if (material === look.line) {
      mesh.onBeforeRender = onlyBold;
      mesh.onAfterRender = all;
    }
    mesh.castShadow = material === look.body;
    mesh.receiveShadow = material === look.body;
    parent.add(mesh);
  }
}

// ---------------------------------------------------------------------------------------------
// The skeleton.

/** The sizes of a body that stands on y = 0 with its arms down. Widths and depths are halves. */
interface Frame {
  /** The x and the height of the hip joints. */
  hip: readonly [number, number];
  thigh: number;
  shin: number;
  /** The heights of the joints under the chest and under the head. */
  waist: number;
  neck: number;
  shoulder: Vec3;
  upper: number;
  fore: number;
  /** The chest, and the waist. */
  chest: readonly [number, number];
  belly: number;
  /** The neck itself, the sleeve at the shoulder and at its end, and the trousers at the knee. */
  throat: number;
  sleeve: readonly [number, number];
  trousers: number;
  /** The size of a hand and of a boot. 1 is a long, slim one. */
  hand: number;
  boot: readonly [width: number, length: number];
  /** The number of sides of a limb. */
  sides: number;
}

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
  /** The way that it turns to when he floats, on top of its own way. */
  veer: number;
  yaw: number;
  sway: number;
  rate: number;
  phase: number;
}

interface Body {
  clay: Clay;
  f: Frame;
  dye: Dye;
  hips: Bone;
  chest: Bone;
  head: Bone;
  arms: readonly [Hand, Hand];
  legs: readonly [Limb, Limb];
  strands: Strand[];
  /** The black shadows over the eyes. */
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
  s: Partial<Strand> & Pick<Strand, 'sit' | 'yaw'>,
): Strand {
  const step = length / s.sit.length;
  const bones: Bone[] = [];
  s.sit.forEach((_, i) => {
    const up = bones[i - 1];
    bones.push(up ? b.clay.joint([0, -step, 0], up) : b.clay.joint(p, parent, s.yaw));
  });
  const made: Strand = {
    fly: s.sit,
    veer: 0,
    sway: 0.06,
    rate: 1.4,
    phase: b.strands.length * 1.9,
    ...s,
    bones,
  };
  b.strands.push(made);
  return made;
}

/** The skin of a strand. Each row is [share of the length, way out, half width, half depth]. */
function clothe(
  b: Body,
  s: Strand,
  length: number,
  rows: readonly (readonly [number, number, number, number])[],
  sides: number,
  color: string,
): void {
  const n = s.bones.length;
  const rings = rows.map(([u, z, w, d]): Ring => {
    const i = clamp(Math.floor(u * n + 1e-6), 0, n - 1);
    const seam = i > 0 && u * n - i < 0.02;
    return { p: [0, -u * length, z], w, d, on: s.bones[i], to: seam ? s.bones[i - 1] : undefined };
  });
  b.clay.loft(s.bones[0] ?? null, rings, sides, color, [1, 0, 0], 1, true);
}

/** The bones, and all that the versions have in common: the trunk, the sleeves, the legs. */
function buildBody(f: Frame, dye: Dye): Body {
  const clay = new Clay();
  const hips = clay.joint([0, f.hip[1], 0], null);
  const chest = clay.joint([0, f.waist - f.hip[1], 0], hips);
  const head = clay.joint([0, f.neck - f.waist, 0], chest);
  const { sides } = f;

  const n = f.neck - f.waist;
  const low = f.hip[1] - f.waist;
  const [cw, cd] = f.chest;
  const sw = f.shoulder[0];

  // The light jacket is the body. The haori lies on it and stays open in front.
  clay.loft(
    chest,
    [
      { p: [0, low - 0.05, 0], w: f.belly, d: cd * 0.95, on: hips },
      { p: [0, 0, 0], w: f.belly * 0.95, d: cd * 0.9, to: hips },
      { p: [0, n * 0.55, 0], w: cw, d: cd },
      { p: [0, n * 0.86, 0], w: cw * 0.8, d: cd * 0.85 },
      { p: [0, n, -0.005], w: f.throat * 1.35, d: f.throat * 1.3 },
    ],
    sides,
    JACKET,
    [1, 0, 0],
    1,
    true,
  );
  clay.loft(
    chest,
    [
      { p: [0, n * 0.9, 0], w: f.throat, d: f.throat },
      { p: [0, n + 0.05, 0.01], w: f.throat, d: f.throat, to: head },
    ],
    sides,
    SKIN_LOW,
    [1, 0, 0],
    1,
    true,
  );
  clay.loft(
    chest,
    [
      { p: [0, 0.03, 0], w: f.belly * 1.06, d: cd * 1.04 },
      { p: [0, -0.035, 0], w: f.belly * 1.1, d: cd * 1.08, to: hips },
    ],
    sides,
    dye.edge,
  );
  // The back of the haori.
  clay.loft(
    chest,
    [
      { p: [0, n * 0.98, -cd * 0.3], w: sw * 0.62, d: cd * 0.55 },
      { p: [0, n * 0.84, -cd * 0.3], w: sw * 0.98, d: cd * 0.85 },
      { p: [0, n * 0.45, -cd * 0.35], w: sw * 0.92, d: cd * 0.95 },
      { p: [0, 0, -cd * 0.35], w: f.belly * 1.22, d: cd * 0.95, to: hips },
      { p: [0, low - 0.07, -cd * 0.4], w: f.belly * 1.4, d: cd * 1.05, on: hips },
    ],
    sides,
    dye.haori,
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
        edge(n * 1.02, f.throat * 1.15, 0.03, cd * 0.1),
        edge(n * 0.86, f.throat * 1.25, sw * 0.26, cd * 0.82),
        edge(n * 0.5, cw * 0.36, sw * 0.3, cd * 1.08),
        edge(0, cw * 0.14, sw * 0.32, cd * 1.08, undefined, hips),
        edge(low - 0.05, cw * 0.62, sw * 0.26, cd * 1.12, hips),
      ],
      4,
      dye.haori,
    );
    // The high collar stands around the neck.
    clay.loft(
      chest,
      [
        { p: [k * f.throat * 0.7, n + 0.075, -cd * 0.62], w: 0.012, d: 0.055 },
        { p: [k * f.throat * 1.75, n + 0.055, -cd * 0.2], w: 0.012, d: 0.055 },
        { p: [k * f.throat * 1.6, n * 0.96, cd * 0.62], w: 0.012, d: 0.04 },
        { p: [k * cw * 0.42, n * 0.55, cd * 1.16], w: 0.012, d: 0.012 },
        { p: [k * cw * 0.16, 0.02, cd * 1.16], w: 0.012, d: 0.01 },
      ],
      4,
      dye.edge,
    );
  }

  const arm = (s: Side): Hand => {
    const k = signOf(s);
    const a = clay.joint([k * sw, f.shoulder[1] - f.waist, f.shoulder[2]], chest);
    const b = clay.joint([0, -f.upper, 0], a);
    const end = clay.joint([0, -f.fore, 0], b);
    const h = f.hand;
    const knuckles = clay.joint([0, -0.062 * h, 0], end);
    const tips = clay.joint([0, -0.042 * h, 0], knuckles);
    const [s0, s1] = f.sleeve;
    // The sleeve is wide and ends on the lower arm.
    clay.loft(
      a,
      [
        { p: [-k * 0.02, 0.045, 0], w: s0 * 0.6, d: s0 * 0.7, on: a, to: chest },
        { p: [0, -0.03, 0], w: s0, d: s0 * 1.08 },
        { p: [0, -f.upper * 0.6, 0], w: s0 * 1.02, d: s0 * 1.15 },
        { p: [0, -f.upper, -0.01], w: lerp(s0, s1, 0.5), d: lerp(s0, s1, 0.6), to: b },
        { p: [0, -f.upper - f.fore * 0.42, -0.02], w: s1, d: s1 * 1.35, on: b },
      ],
      sides,
      dye.haori,
      [1, 0, 0],
      1,
      true,
    );
    clay.loft(
      b,
      [
        { p: [0, -f.fore * 0.44, -0.02], w: s1 * 0.93, d: s1 * 1.28 },
        { p: [0, -f.fore * 0.46, -0.02], w: s1 * 0.85, d: s1 * 1.15 },
      ],
      sides,
      dye.edge,
    );
    // The lower arm and its bracer.
    const r = 0.03 * h;
    clay.loft(
      b,
      [
        { p: [0, -f.fore * 0.35, 0], w: r * 1.05, d: r * 1.15 },
        { p: [0, -f.fore * 0.86, 0], w: r * 0.95, d: r * 1.1 },
        { p: [0, -f.fore * 0.88, 0], w: r * 0.7, d: r * 0.85 },
        { p: [0, -f.fore, 0], w: r * 0.62, d: r * 0.8 },
      ],
      sides,
      dye.edge,
      [1, 0, 0],
      1,
      true,
    );
    clay.fine = true;
    for (const u of [0.6, 0.8])
      clay.loft(
        b,
        [
          { p: [0, -f.fore * (u - 0.035), 0], w: r * 1.12, d: r * 1.25 },
          { p: [0, -f.fore * (u + 0.035), 0], w: r * 1.12, d: r * 1.25 },
        ],
        sides,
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
        [1, 0, 0],
        1,
        true,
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
    const a = clay.joint([k * f.hip[0], 0, 0], hips);
    const b = clay.joint([0, -f.thigh, 0], a);
    const end = clay.joint([0, -f.shin, 0], b);
    const w = f.trousers;
    clay.loft(
      a,
      [
        { p: [0, 0.03, 0], w: w * 0.72, d: w * 0.85, on: hips, to: a },
        { p: [0, -f.thigh * 0.3, 0], w: w * 0.88, d: w * 0.98 },
        { p: [0, -f.thigh * 0.95, 0], w: w * 0.95, d: w * 1.02, to: b },
        { p: [0, -f.thigh - f.shin * 0.36, -0.012], w: w * 1.02, d: w * 1.12, on: b },
        { p: [0, -f.thigh - f.shin * 0.48, -0.005], w: w * 0.66, d: w * 0.74, on: b },
      ],
      sides,
      dye.trousers,
      [1, 0, 0],
      1,
      true,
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
          pleat(-f.thigh * 0.3, 1.0, a),
          pleat(-f.thigh * 0.95, 1.04, a, b),
          pleat(-f.thigh - f.shin * 0.36, 1.03, b),
        ],
        4,
        dye.edge,
      );
    }
    clay.fine = false;
    // The wraps on the shin, then the boot.
    const [bw, bl] = f.boot;
    clay.loft(
      b,
      [
        { p: [0, -f.shin * 0.42, 0], w: bw * 0.98, d: bw * 1.12 },
        { p: [0, -f.shin * 0.84, 0], w: bw * 0.8, d: bw * 0.95 },
      ],
      sides,
      WRAP,
    );
    clay.fine = true;
    clay.loft(
      b,
      [
        { p: [0, -f.shin * 0.62, 0], w: bw * 1.02, d: bw * 1.12 },
        { p: [0, -f.shin * 0.68, 0], w: bw * 0.98, d: bw * 1.1 },
      ],
      sides,
      dye.haori,
    );
    clay.fine = false;
    clay.loft(
      b,
      [
        { p: [0, -f.shin * 0.8, 0], w: bw * 0.95, d: bw * 1.08 },
        { p: [0, -f.shin * 1.03, 0.004], w: bw * 0.78, d: bw * 0.95, to: end },
      ],
      sides,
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
      sides === 4 ? 4 : 6,
      BOOT,
    );
    clay.box(end, [bw * 1.2, 0.035, bw * 0.9], [0, -0.05, -bw * 0.6], BOOT);
    return { a, b, end };
  };

  return {
    clay,
    f,
    dye,
    hips,
    chest,
    head,
    arms: [arm(0), arm(1)],
    legs: [leg(0), leg(1)],
    strands: [],
    shade: clay.joint([0, 0, 0], head),
  };
}

/** The tails of the haori, and the hem of the light jacket in front. */
function tails(b: Body, length: number, width: number, thick: number): void {
  const { f, dye } = b;
  const [, cd] = f.chest;
  const y = 0.02;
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
    const s = strand(b, b.hips, [x * f.belly, y, z * cd * 0.85], length * l, {
      yaw,
      sit,
      fly,
      veer,
      sway: 0.13,
      rate: 1.5,
    });
    const n: number = sit.length;
    const wide = width * w;
    clothe(
      b,
      s,
      length * l,
      n > 3
        ? [
            [0, 0, wide * 0.8, thick],
            [0.25, 0, wide * 1.1, thick],
            [0.5, 0, wide * 1.15, thick],
            [0.75, 0, wide * 0.85, thick],
            [1, 0, wide * 0.12, thick * 0.7],
          ]
        : [
            [0, 0, wide * 0.8, thick],
            [1 / 3, 0, wide, thick],
            [2 / 3, 0, wide * 1.1, thick],
            [1, 0, wide * 0.9, thick * 0.7],
          ],
      4,
      dye.haori,
    );
  }
  const hem = strand(b, b.hips, [0, 0, Math.max(cd * 1.14, f.trousers * 1.1)], length * 0.5, {
    yaw: 0,
    sit: [1.15, -0.2],
    fly: [0.2, 0.15],
    sway: 0.07,
  });
  clothe(
    b,
    hem,
    length * 0.5,
    [
      [0, 0, f.belly * 0.42, thick],
      [0.5, 0, f.belly * 0.7, thick],
      [1, 0, f.belly * 0.58, thick],
    ],
    4,
    JACKET,
  );
}

/** The eyes, the dry skin under them, the mouth, and the black shadows for the malediction. */
function face(
  b: Body,
  o: { x: number; y: number; z: number; w: number; h: number; mouth: Vec3; turn?: number },
): void {
  const { clay, head, shade, dye } = b;
  shade.position.set(0, o.y, o.z);
  shade.updateMatrixWorld(true);
  const turn = o.turn ?? 0;
  clay.fine = true;
  for (const k of [-1, 1]) {
    const at = (x: number, y: number, z: number): Vec3 => [
      k * (o.x + x),
      o.y + y,
      o.z + z - Math.max(0, x) * Math.tan(turn),
    ];
    const r: Vec3 = [0, k * turn, 0];
    clay.box(head, [o.w * 1.15, o.h * 0.5, 0.012], at(0, -o.h * 0.66, -0.004), '#c4a6b2', r);
    // The whole eye is black, with skin between it and the brow.
    const lid = (x: number, y: number, half: number): Ring => ({
      p: at(o.w * x, o.h * y, 0.002),
      w: o.h * half,
      d: 0.007,
    });
    if (b.f.sides === 4) clay.box(head, [o.w * 0.74, o.h * 1.08, 0.014], at(0, 0, 0.002), EYE, r);
    else
      clay.loft(
        head,
        [lid(-0.5, -0.2, 0), lid(-0.22, -0.02, 0.4), lid(0.2, 0.06, 0.48), lid(0.54, 0.12, 0)],
        4,
        EYE,
        [0, 1, 0],
      );
    clay.box(head, [o.w * 1.05, o.h * 0.2, 0.016], at(0, o.h * 0.98, 0.002), dye.hair[0], [
      0,
      k * turn,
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
        [o.w * 0.07, o.h * len, 0.012],
        at(o.w * x, -o.h * (0.95 + len / 2), -0.003),
        '#8a6474',
        [0, k * turn, k * tilt],
      );
    const over = (x: number, y: number, z: number): Vec3 => [
      k * (o.x + x),
      y,
      z - Math.max(0, x) * Math.tan(turn),
    ];
    // The shadow has the shape of the eye, only larger, so it still reads as an eye.
    if (b.f.sides === 4) clay.box(shade, [o.w * 0.94, o.h * 1.6, 0.02], over(0, 0, 0.01), EYE, r);
    else {
      const pool = (x: number, y: number, half: number): Ring => ({
        p: over(o.w * x, o.h * y, 0.012),
        w: o.h * half,
        d: 0.008,
      });
      clay.loft(
        shade,
        [pool(-0.62, -0.35, 0), pool(-0.26, -0.1, 0.72), pool(0.24, 0, 0.8), pool(0.7, 0.3, 0)],
        4,
        EYE,
        [0, 1, 0],
      );
    }
    for (const [x, len] of [
      [-0.27, 0.8],
      [0.04, 1.4],
      [0.3, 0.9],
    ] as const)
      clay.box(
        shade,
        [o.w * 0.11, o.h * len, 0.018],
        over(o.w * x, -o.h * (0.6 + len / 2), 0.008),
        EYE,
        r,
      );
  }
  clay.box(head, [o.w * 0.75, o.h * 0.16, 0.012], o.mouth, '#8a5a66', [0, 0, 0.09]);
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

const flat = (s: Stance): Float32Array =>
  new Float32Array([
    ...s.hips,
    ...s.hipTurn,
    ...s.chestTurn,
    ...s.headTurn,
    ...s.hands.flat(2),
    ...s.feet.flat(2),
  ]);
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
const qHips = new Quaternion();
const qChest = new Quaternion();
const qBack = new Quaternion();
const toHips = new Matrix4();
const toChest = new Matrix4();

function applyStance(b: Body, n: Float32Array, breath: number): void {
  const { f } = b;
  const at = (i: number): number => n[i] ?? 0;
  b.hips.position.set(at(0), at(1), at(2));
  qHips.setFromEuler(e1.set(at(3), at(4), at(5)));
  b.hips.quaternion.copy(qHips);
  qChest.setFromEuler(e1.set(at(6) - breath * 0.02, at(7), at(8)));
  b.chest.quaternion.copy(qBack.copy(qHips).invert()).multiply(qChest);
  b.head.quaternion
    .copy(qBack.copy(qChest).invert())
    .multiply(qHips.setFromEuler(e1.set(at(9), at(10), at(11))));
  b.hips.updateMatrix();
  b.chest.updateMatrix();
  toHips.copy(b.hips.matrix).invert();
  toChest.multiplyMatrices(b.hips.matrix, b.chest.matrix).invert();
  for (const s of SIDES) {
    const limb = b.arms[s];
    const i = HANDS + s * HAND_N;
    limb.a.position.y = f.shoulder[1] - f.waist + breath * 0.006;
    goal.set(at(i), at(i + 1), at(i + 2)).applyMatrix4(toChest);
    pole.set(at(i + 3), at(i + 4), at(i + 5)).transformDirection(toChest);
    bend(limb, f.upper, f.fore, goal, pole, true);
    qBack.copy(qChest).multiply(limb.a.quaternion).multiply(limb.b.quaternion).invert();
    qHips.setFromEuler(e1.set(at(i + 6), at(i + 7), at(i + 8)));
    limb.end.quaternion.multiplyQuaternions(qBack, qHips);
    const curl = -signOf(s) * at(i + 9);
    limb.knuckles.rotation.z = curl;
    limb.tips.rotation.z = curl * 1.1;
  }
  for (const s of SIDES) {
    const limb = b.legs[s];
    const i = FEET + s * FEET_N;
    goal.set(at(i), at(i + 1), at(i + 2)).applyMatrix4(toHips);
    pole.set(at(i + 3), at(i + 4), at(i + 5)).transformDirection(toHips);
    bend(limb, f.thigh, f.shin, goal, pole, false);
    qBack.copy(b.hips.quaternion).multiply(limb.a.quaternion).multiply(limb.b.quaternion).invert();
    qHips.setFromEuler(e1.set(at(i + 6), at(i + 7), at(i + 8)));
    limb.end.quaternion.multiplyQuaternions(qBack, qHips);
  }
}

/** He floats: upright and limp, the head a little down, the toes down. */
function floating(f: Frame): Stance {
  const hip = SIZE.float + f.hip[1] + 0.02;
  const sole = SIZE.float + f.boot[1] * 0.85;
  const sx = f.shoulder[0];
  const reach = f.upper + f.fore;
  const y = SIZE.float + f.shoulder[1] - reach * 0.93;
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
        [-f.hip[0] * 1.05, sole, -0.02],
        [-0.15, 0, 1],
        [1.05, -0.15, 0],
      ],
      [
        [f.hip[0] * 0.85, sole + f.shin * 0.13, -0.1],
        [0.15, 0, 1],
        [1.2, 0.12, 0],
      ],
    ],
  };
}

/** He holds the blade upright before his face. `guard`: where the guard is. */
function drawing(f: Frame, guard: Vec3, fat: number): Stance {
  const up = floating(f);
  const h = f.hand;
  // The palm is beside the grip, and the fingers go around it.
  const wrist = (k: number, along: number): Vec3 => [
    guard[0] + k * (0.017 * fat + 0.013 * h),
    guard[1] + along,
    guard[2] - 0.062 * h + 0.026 * fat,
  ];
  return {
    ...up,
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
const curve = (y: number): number => 0.05 * (y / SIZE.sheath) ** 2;

type Guard = (c: Clay, sides: number, fat: number) => void;

/** The guard: two open halves, and small lobes around them. */
const plainGuard: Guard = (c, sides, fat) => {
  const r = 0.056 + 0.012 * fat;
  for (const k of [-1, 1]) {
    const arc: Ring[] = [];
    const steps = sides === 4 ? 4 : 6;
    for (let i = 0; i <= steps; i++) {
      const a = (-0.47 + (0.94 * i) / steps) * Math.PI;
      arc.push({ p: [k * Math.cos(a) * r, 0, Math.sin(a) * r], w: 0.013, d: 0.011 });
    }
    c.loft(null, arc, 4, GOLD, [0, 1, 0]);
    c.box(null, [r * 0.9, 0.018, 0.018], [k * r * 0.5, 0, 0], GOLD_LOW);
    const lobes = 5;
    for (let i = 0; i < lobes; i++) {
      const a = (-0.4 + (0.8 * i) / (lobes - 1)) * Math.PI;
      const p = (out: number): Vec3 => [k * Math.cos(a) * out, 0, Math.sin(a) * out];
      const side: Vec3 = [-k * Math.sin(a), 0, Math.cos(a)];
      const lobe = 0.0165 + 0.002 * fat;
      c.loft(
        null,
        [
          { p: p(r * 0.98), w: lobe, d: 0.013 },
          { p: p(r + 0.04), w: lobe * 0.75, d: 0.01 },
        ],
        4,
        i % 2 ? GOLD : '#d6b35c',
        side,
        1,
        true,
      );
    }
  }
};

/**
 * The guard as in the drawings, seen along the blade: a row of nine ovals on each flat side of the
 * blade, and an open ring at its edge and at its back. The ovals make the soft outline.
 */
const petalGuard: Guard = (c) => {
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
        [0, 1, 0],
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
        [Math.cos(a), 0, -Math.sin(a)],
        1,
        true,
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
      [0, 1, 0],
    );
  }
};

/** `fat`: how thick it is. 1 is true to life. */
function buildSword(
  look: Look,
  sides: number,
  fat: number,
  guard: Guard,
): { sword: Group; sheath: Group } {
  const sword = new Group();
  const sheath = new Group();
  sword.add(sheath);
  const c = new Clay();
  const g = SIZE.grip;
  const w = 0.017 * fat;

  // The grip: gold below, black wrap above. The gold shows as diamonds between the bands.
  c.loft(
    null,
    [
      { p: [0, 0.02, 0], w, d: w * 1.25 },
      { p: [0, g - 0.03, 0], w: w * 0.94, d: w * 1.18 },
    ],
    sides === 4 ? 4 : 6,
    '#17151c',
  );
  const n = fat > 1.3 ? 4 : 5;
  c.fine = true;
  for (let i = 0; i < n; i++) {
    const y = 0.052 + ((g - 0.1) * (i + 0.5)) / n;
    const s = ((g - 0.1) / n) * 0.52;
    c.box(null, [s, s, w * 2.62], [0, y, 0], GOLD, [0, 0, Math.PI / 4]);
    c.box(null, [w * 2.12, s, s], [0, y, 0], GOLD, [Math.PI / 4, 0, 0]);
  }
  c.fine = false;
  c.box(null, [w * 2.5, 0.042, w * 3.0], [0, g - 0.02, 0], '#8f8577');
  c.box(null, [w * 2.4, 0.04, w * 2.9], [0, 0.03, 0], GOLD_LOW);

  guard(c, sides, fat);

  // The bare blade. The edge is brighter than the back.
  const long = SIZE.sheath - 0.045;
  const row = (z: number, wide: number, thick: number): Ring[] =>
    [0, 0.3, 0.62, 0.92].map((u) => ({
      p: [z, -u * long, -curve(u * long)] as Vec3,
      w: wide,
      d: thick,
    }));
  const steel = (x: number, wide: number, thick: number, tip: number): Ring[] => [
    ...row(x, wide, thick),
    { p: [tip, -long, -curve(long)], w: 0, d: 0 },
  ];
  const b = 0.0125 * fat;
  c.loft(null, steel(-b * 0.55, b * 0.8, b * 0.42, b * 0.6), 4, '#8f99a6');
  c.loft(null, steel(b * 0.75, b * 0.75, b * 0.24, b * 0.6), 4, '#f1f5fa', [1, 0, 0], 1.25);
  c.box(null, [b * 3.6, 0.03, b * 1.6], [0, -0.03, 0], GOLD);
  cast(c, look, sword);

  // The lacquered sheath, with a line of light and two rings of cord.
  const l = new Clay();
  const lacquer = (x: number, z: number, wide: number, thick: number, y0: number): Ring[] =>
    [y0, 0.25, 0.5, 0.75, 1].map((u) => ({
      p: [x, -0.018 - u * (SIZE.sheath - 0.018), z - curve(u * SIZE.sheath)] as Vec3,
      w: wide * (u === 1 ? 0.8 : 1),
      d: thick * (u === 1 ? 0.8 : 1),
    }));
  l.loft(null, lacquer(0, 0, b * 2.25, b * 1.5, 0), sides === 4 ? 4 : 6, '#1d1219');
  l.fine = true;
  l.loft(null, lacquer(-b * 1.1, b * 1.42, b * 0.24, b * 0.16, 0.12).slice(0, 4), 4, '#6b3a46');
  l.fine = false;
  l.box(null, [b * 5, 0.05, b * 3.5], [0, -0.05, 0], GOLD_LOW);
  l.box(null, [b * 5.1, 0.03, b * 3.6], [0, -0.17, -0.002], '#4a4056');
  l.box(null, [b * 5.1, 0.03, b * 3.6], [0, -0.23, -0.003], '#4a4056');
  l.box(null, [b * 4.4, 0.05, b * 3], [0, -SIZE.sheath + 0.02, -0.048], GOLD_LOW);
  cast(l, look, sheath);
  return { sword, sheath };
}

// ---------------------------------------------------------------------------------------------
// The figure.

interface Setup {
  body: Body;
  look: Look;
  /** The rubble. */
  seat: Clay;
  sitting: Stance;
  /** The guard: in the idle, beside him in the air, and before his face. */
  idle: Vec3;
  beside: Vec3;
  ready: Vec3;
  fat: number;
  guard?: Guard;
  /** The size of the head, on top of its built size. */
  headSize?: number;
  marks: Omit<Figure['marks'], 'sword' | 'seat'>;
}

function assemble(o: Setup): Figure {
  const { body, look } = o;
  const root = new Group();
  const seat = new Group();
  root.add(seat, body.hips);
  cast(o.seat, look, seat);
  cast(body.clay, look, root);
  const { sword, sheath } = buildSword(look, body.f.sides, o.fat, o.guard ?? plainGuard);
  root.add(sword);
  body.head.scale.setScalar(o.headSize ?? 1);

  const sit = flat(o.sitting);
  const fly = flat(floating(body.f));
  const hold = flat(drawing(body.f, o.ready, o.fat));
  const now = new Float32Array(sit.length);
  const idle = new Vector3(...o.idle);
  const beside = new Vector3(...o.beside);
  const ready = new Vector3(...o.ready);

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
    marks: { seat: [0, SIZE.seatTop, 0], sword: o.idle, ...o.marks },
    pose,
  };
}

// ---------------------------------------------------------------------------------------------
// The rubble.

const STONE = ['#8a837b', '#9d958b', '#766f6a', '#aba397'] as const;
const PAPER = '#ece7dc';

/** A broken stone with a flat top. Its middle is at x, z, and its top is at `top`. */
function stone(
  c: Clay,
  [x, z]: readonly [number, number],
  [w, top, d]: Vec3,
  color: string,
  turn: number,
  sides: number,
  slope = 0.88,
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
    [Math.cos(turn), 0, -Math.sin(turn)],
    1,
    true,
  );
}

/** Sheets of paper on the stones: [x, top, z, turn]. */
function sheets(c: Clay, list: readonly (readonly [number, number, number, number])[]): void {
  for (const [x, y, z, r] of list) {
    c.box(null, [0.15, 0.012, 0.2], [x, y + 0.008, z], PAPER, [0, r, 0]);
    c.fine = true;
    c.box(null, [0.1, 0.004, 0.012], [x, y + 0.016, z], '#8d8a94', [0, r, 0]);
    c.fine = false;
  }
}

/** What is left of a desk: a dead screen, a keyboard, a folder, and small broken stones. */
function office(
  c: Clay,
  tone: { shell: string; glass: string; keys: string; folder: string; stones: readonly string[] },
  seed: number,
): void {
  c.box(null, [0.36, 0.26, 0.05], [-0.5, 0.26, 0.37], tone.shell, [-0.5, 0.45, 0.12]);
  c.fine = true;
  c.box(null, [0.31, 0.2, 0.03], [-0.492, 0.273, 0.387], tone.glass, [-0.5, 0.45, 0.12]);
  c.box(null, [0.27, 0.02, 0.09], [0.5, 0.208, 0.5], tone.shell, [0, 0.35, 0.04]);
  c.fine = false;
  c.box(null, [0.32, 0.04, 0.13], [0.5, 0.19, 0.5], tone.keys, [0, 0.35, 0.04]);
  c.box(null, [0.2, 0.06, 0.26], [0.53, 0.38, -0.24], tone.folder, [0, -0.3, 0]);
  c.fine = true;
  const roll = createRandom(seed);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + roll() * 0.3;
    const s = 0.07 + roll() * 0.08;
    c.box(
      null,
      [s * 1.3, s, s],
      [Math.sin(a) * 0.62, 0.13 + roll() * 0.06, Math.cos(a) * 0.53],
      tone.stones[i % tone.stones.length] ?? PAPER,
      [roll() * 0.6, roll() * 3, roll() * 0.6],
    );
  }
  c.fine = false;
}

/** The version that Andrew chose. */
export function buildFigure(): Figure {
  return FIGURES.folds!();
}

export const FIGURES: Versions<() => Figure> = {
  // Slim and long, near the manga page: no light of the room, black lines around each shape, pen
  // strokes in the shade, and curved locks of hair.
  ink: buildInk,
  // The big head and the straight blocks of the rest of the cast.
  blocks: buildBlocks,
  // Between them: sharp folded faces, flat hair with a parting and loose strands, and a wide haori.
  folds: buildFolds,
};

function buildInk(): Figure {
  const f: Frame = {
    hip: [0.075, 0.82],
    thigh: 0.38,
    shin: 0.37,
    waist: 0.9,
    neck: 1.33,
    shoulder: [0.165, 1.275, -0.01],
    upper: 0.265,
    fore: 0.25,
    chest: [0.125, 0.085],
    belly: 0.1,
    throat: 0.042,
    sleeve: [0.062, 0.088],
    trousers: 0.105,
    hand: 1.12,
    boot: [0.044, 0.19],
    sides: 6,
  };
  const b = buildBody(f, INKED);
  tails(b, 0.74, 0.14, 0.008);
  const { clay, head } = b;
  // The face: a narrow jaw.
  clay.loft(
    head,
    [
      { p: [0, 0.008, 0.062], w: 0.028, d: 0.03 },
      { p: [0, 0.055, 0.035], w: 0.066, d: 0.07 },
      { p: [0, 0.12, 0.012], w: 0.088, d: 0.098 },
      { p: [0, 0.2, 0.0], w: 0.092, d: 0.108 },
      { p: [0, 0.28, -0.01], w: 0.07, d: 0.09 },
    ],
    8,
    SKIN,
  );
  clay.fine = true;
  clay.loft(
    head,
    [
      { p: [0, 0.125, 0.108], w: 0.007, d: 0.006 },
      { p: [0, 0.075, 0.126], w: 0.013, d: 0.012 },
      { p: [0, 0.066, 0.11], w: 0.01, d: 0.006 },
    ],
    4,
    SKIN_LOW,
  );
  clay.fine = false;
  face(b, {
    x: 0.043,
    y: 0.128,
    z: 0.11,
    w: 0.05,
    h: 0.032,
    mouth: [0.004, 0.038, 0.1],
    turn: 0.32,
  });
  const hair = INKED.hair[0];
  clay.loft(
    head,
    [
      { p: [0, 0.335, -0.03], w: 0.04, d: 0.05 },
      { p: [0, 0.3, -0.02], w: 0.092, d: 0.108 },
      { p: [0, 0.225, -0.02], w: 0.112, d: 0.122 },
      { p: [0, 0.12, -0.055], w: 0.108, d: 0.09 },
      { p: [0, 0.0, -0.075], w: 0.08, d: 0.05 },
    ],
    8,
    hair,
  );
  const lock = (
    yaw: number,
    y: number,
    out: number,
    length: number,
    w: number,
    bulge: number,
    flick: number,
    lift: number,
  ): void => {
    const s = strand(b, head, [Math.sin(yaw) * out * 0.92, y, Math.cos(yaw) * out - 0.02], length, {
      yaw,
      sit: [lift, 0],
      fly: [lift + 0.08, 0.14],
      sway: 0.07,
      rate: 1.3,
    });
    clothe(
      b,
      s,
      length,
      [
        [0, -0.012, w * 0.75, 0.014],
        [0.3, bulge, w, 0.018],
        [0.65, bulge * 0.95, w * 0.75, 0.013],
        [1, bulge * 0.7 + flick, 0, 0],
      ],
      3,
      hair,
    );
  };
  const roll = createRandom(8);
  // Long locks to the shoulders, all around but not in front of the face.
  for (let i = 0; i < 15; i++) {
    const a = 1.3 + ((2 * Math.PI - 2.6) * i) / 14;
    lock(
      a,
      0.24 + roll() * 0.05,
      0.1,
      0.28 + roll() * 0.1,
      0.03 + roll() * 0.012,
      0.03 + roll() * 0.02,
      0.015 + roll() * 0.07,
      0.1 + roll() * 0.12,
    );
  }
  // Short ones on the crown make it wild.
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + roll();
    lock(
      a,
      0.315,
      0.055,
      0.17 + roll() * 0.06,
      0.028,
      0.035,
      0.05 + roll() * 0.04,
      0.55 + roll() * 0.35,
    );
  }
  // The fringe: it falls over the nose and over his left eye. His right eye stays free.
  for (const [x, len, w, yaw] of [
    [-0.112, 0.23, 0.02, -1.1],
    [-0.062, 0.1, 0.018, -0.35],
    [-0.022, 0.09, 0.017, -0.1],
    [0.012, 0.2, 0.014, 0.05],
    [0.04, 0.1, 0.019, 0.15],
    [0.068, 0.11, 0.019, 0.3],
    [0.112, 0.25, 0.02, 1.1],
  ] as const) {
    const s = strand(b, head, [x * 0.8, 0.268, 0.085 - Math.abs(x) * 0.25], len, {
      yaw,
      sit: [0.12, -0.12],
      fly: [0.16, 0.0],
      sway: 0.05,
      rate: 1.2,
    });
    clothe(
      b,
      s,
      len,
      [
        [0, -0.01, w * 1.1, 0.012],
        [0.4, 0.024, w, 0.012],
        [1, 0.024, 0, 0],
      ],
      3,
      hair,
    );
  }

  const c = new Clay();
  const grey = ['#b9b3ae', '#a09a99', '#c8c2bb', '#8f898b'] as const;
  stone(c, [-0.26, 0.08], [0.86, 0.13, 0.98], grey[3], 0.1, 6, 0.94);
  stone(c, [0.31, 0.06], [0.73, 0.17, 1.02], grey[1], -0.25, 6, 0.94);
  stone(c, [-0.03, -0.24], [1.12, 0.3, 0.72], grey[1], 0.1, 6, 0.92);
  stone(c, [0.0, -0.16], [0.64, SIZE.seatTop, 0.54], grey[0], 0.15, 6, 0.95);
  stone(c, [-0.23, 0.3], [0.34, 0.37, 0.34], grey[2], 0.4, 5, 0.95);
  stone(c, [0.22, 0.38], [0.36, 0.23, 0.36], grey[0], -0.3, 6, 0.95);
  stone(c, [-0.55, -0.1], [0.28, 0.36, 0.34], grey[2], 0.7, 5);
  office(
    c,
    { shell: '#2a2731', glass: '#8d8a96', keys: '#e4dfd6', folder: '#4b4757', stones: grey },
    3,
  );
  sheets(c, [
    [0.6, 0.17, 0.2, -0.3],
    [0.02, 0.17, 0.5, 0.2],
    [-0.38, 0.3, -0.3, 0.9],
  ]);

  return assemble({
    body: b,
    look: inkLook(),
    seat: c,
    fat: 1.15,
    idle: [0.6, 1.25, 0.36],
    beside: [0.58, 2.0, 0.32],
    ready: [0.05, 2.12, 0.27],
    headSize: 1.16,
    marks: { chest: [0, 0.95, 0], head: [-0.04, 1.29, 0.03], floatChest: [0, 2.05, 0] },
    sitting: {
      hips: [0, 0.63, -0.14],
      hipTurn: [0.15, 0, 0],
      chestTurn: [0.42, 0.06, 0.04],
      headTurn: [-0.1, -0.1, 0.14],
      hands: [
        [[-0.13, 0.86, 0.42], [-1, -0.15, -0.2], [0.05, 0.9, 0.0], 0.45],
        [[0.25, 0.68, 0.34], [1, 0, -0.4], [-0.1, -0.5, 0.05], 0.4],
      ],
      feet: [
        [
          [-0.24, 0.41, 0.3],
          [-0.45, 0.6, 0.6],
          [0, -0.35, 0],
        ],
        [
          [0.23, 0.29, 0.4],
          [0.5, 0.6, 0.5],
          [0, 0.35, 0],
        ],
      ],
    },
  });
}

function buildBlocks(): Figure {
  const f: Frame = {
    hip: [0.1, 0.47],
    thigh: 0.205,
    shin: 0.2,
    waist: 0.54,
    neck: 0.9,
    shoulder: [0.25, 0.82, 0],
    upper: 0.24,
    fore: 0.23,
    chest: [0.19, 0.125],
    belly: 0.165,
    throat: 0.075,
    sleeve: [0.082, 0.1],
    trousers: 0.105,
    hand: 1.55,
    boot: [0.062, 0.17],
    sides: 4,
  };
  const b = buildBody(f, CLOTH);
  tails(b, 0.5, 0.16, 0.014);
  const { clay, head } = b;
  const { hair } = CLOTH;
  clay.box(head, [0.42, 0.3, 0.38], [0, 0.31, 0], SKIN);
  clay.box(head, [0.36, 0.12, 0.37], [0, 0.11, 0.005], SKIN);
  clay.box(head, [0.24, 0.05, 0.34], [0, 0.04, 0.01], SKIN_LOW);
  clay.box(head, [0.05, 0.1, 0.05], [0, 0.2, 0.205], SKIN_LOW);
  face(b, { x: 0.103, y: 0.27, z: 0.19, w: 0.12, h: 0.075, mouth: [0.01, 0.095, 0.19] });
  // A cap of blocks, and straight locks in groups that sway.
  clay.box(head, [0.48, 0.14, 0.44], [0, 0.5, -0.02], hair[0]);
  clay.box(head, [0.34, 0.09, 0.32], [0.01, 0.6, -0.03], hair[1], [0, 0.12, 0]);
  clay.box(head, [0.46, 0.4, 0.2], [0, 0.27, -0.14], hair[0]);
  const roll = createRandom(5);
  const lock = (
    x: number,
    y: number,
    z: number,
    w: number,
    len: number,
    yaw: number,
    lift: number,
  ): void => {
    const s = strand(b, head, [x, y, z], len, {
      yaw,
      sit: [lift],
      fly: [lift + 0.1],
      sway: 0.05,
      rate: 1.3,
    });
    const color = hair[Math.floor(roll() * hair.length)] ?? hair[0];
    clothe(
      b,
      s,
      len,
      [
        [0, 0, w / 2, 0.035],
        [0.72, 0, w / 2, 0.035],
        [1, 0, w * 0.24, 0.02],
      ],
      4,
      color,
    );
  };
  for (const k of [-1, 1])
    for (const [z, len] of [
      [0.13, 0.42],
      [0.03, 0.5],
      [-0.08, 0.46],
      [-0.18, 0.52],
    ] as const)
      lock(k * 0.235, 0.54, z, 0.11, len + roll() * 0.05, (k * Math.PI) / 2, 0.06 + roll() * 0.14);
  for (const x of [-0.17, -0.06, 0.06, 0.17])
    lock(x, 0.54, -0.23, 0.12, 0.5 + roll() * 0.08, Math.PI, 0.08 + roll() * 0.1);
  // The fringe. The free eye is his right one.
  for (const [x, w, len] of [
    [-0.18, 0.085, 0.2],
    [-0.095, 0.075, 0.13],
    [-0.015, 0.08, 0.27],
    [0.065, 0.08, 0.17],
    [0.145, 0.08, 0.14],
    [0.2, 0.07, 0.36],
  ] as const)
    lock(x, 0.51, 0.2, w, len, 0, 0.04);
  // Turned blocks on the crown break its straight edges.
  for (let i = 0; i < 13; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    const out = i < 9 ? 1 : 0.4;
    clay.box(
      head,
      [0.12 + roll() * 0.05, 0.09 + roll() * 0.05, 0.12 + roll() * 0.05],
      [
        Math.sin(a) * 0.19 * out,
        (i < 9 ? 0.57 : 0.64) + roll() * 0.02,
        Math.cos(a) * 0.17 * out - 0.02,
      ],
      hair[i % 3] ?? hair[0],
      [roll() - 0.5, roll() * 1.5, roll() - 0.5],
    );
  }

  const c = new Clay();
  stone(c, [-0.24, 0.08], [0.88, 0.12, 0.96], STONE[2], 0.1, 4, 0.97);
  stone(c, [0.33, 0.04], [0.68, 0.17, 1.04], STONE[0], -0.12, 4, 0.97);
  stone(c, [-0.02, -0.26], [1.1, 0.31, 0.62], STONE[2], -0.07, 4, 0.97);
  stone(c, [0.0, -0.13], [0.62, SIZE.seatTop, 0.52], STONE[1], 0.1, 4, 0.98);
  stone(c, [-0.2, 0.23], [0.3, 0.44, 0.28], STONE[3], 0.25, 4, 0.98);
  stone(c, [0.2, 0.28], [0.32, 0.27, 0.32], STONE[1], -0.2, 4, 0.98);
  stone(c, [-0.54, -0.1], [0.26, 0.37, 0.3], STONE[3], 0.5, 4, 0.98);
  office(
    c,
    { shell: '#23262e', glass: '#3b5570', keys: '#c9c6bd', folder: '#a63d35', stones: STONE },
    7,
  );
  sheets(c, [
    [0.02, 0.17, 0.5, 0.3],
    [-0.4, 0.31, -0.36, 0.8],
    [0.6, 0.17, 0.2, -0.5],
  ]);

  return assemble({
    body: b,
    look: flatLook(),
    seat: c,
    fat: 1.7,
    idle: [0.62, 1.25, 0.3],
    beside: [0.62, 1.95, 0.32],
    headSize: 0.89,
    ready: [0.07, 1.75, 0.34],
    marks: { chest: [0, 0.83, 0], head: [-0.04, 1.22, 0], floatChest: [0, 1.64, 0] },
    sitting: {
      hips: [0, 0.56, -0.12],
      hipTurn: [0.15, 0, 0],
      chestTurn: [0.42, 0.05, 0.03],
      headTurn: [-0.12, -0.08, 0.1],
      hands: [
        [[-0.22, 0.79, 0.3], [-1, -0.1, -0.3], [0.1, 0.7, 0], 0.4],
        [[0.33, 0.62, 0.2], [1, 0, -0.5], [-0.1, -0.4, 0.1], 0.4],
      ],
      feet: [
        [
          [-0.2, 0.51, 0.2],
          [-0.3, 0.9, 0.4],
          [0, -0.25, 0],
        ],
        [
          [0.2, 0.34, 0.26],
          [0.4, 0.7, 0.6],
          [0, 0.3, 0],
        ],
      ],
    },
  });
}

function buildFolds(): Figure {
  const f: Frame = {
    hip: [0.085, 0.68],
    thigh: 0.31,
    shin: 0.3,
    waist: 0.76,
    neck: 1.18,
    shoulder: [0.2, 1.11, -0.01],
    upper: 0.255,
    fore: 0.24,
    chest: [0.15, 0.1],
    belly: 0.12,
    throat: 0.055,
    sleeve: [0.085, 0.145],
    trousers: 0.135,
    hand: 1.3,
    boot: [0.052, 0.19],
    sides: 6,
  };
  const b = buildBody(f, CLOTH);
  tails(b, 0.72, 0.2, 0.012);
  const { clay, head } = b;
  const { hair } = CLOTH;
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
  face(b, {
    x: 0.057,
    y: 0.175,
    z: 0.138,
    w: 0.072,
    h: 0.044,
    mouth: [0.005, 0.06, 0.125],
    turn: 0.3,
  });
  // The hair lies close to the skull. All of it starts at a parting on the crown and falls down.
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
    hair[0],
  );
  /**
   * A flat strand along a soft curve through the points. The part after the share `root` hangs
   * free and sways.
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
    const curve3 = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
    const at = (u: number): Vec3 => {
      const p = curve3.getPoint(u);
      return [p.x, p.y, p.z];
    };
    const s = strand(b, head, at(root), 1, { yaw, sit: [0], fly: [lift], sway, rate: 1.25 });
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
    clay.loft(head, rings, 4, color, [Math.cos(yaw), 0, -Math.sin(yaw)], 1, true);
  };
  /** A point on the parting: a line on the crown from the front to the back. */
  const parting = (z: number, side: number): Vec3 => [
    0.012 + side * 0.01,
    0.274 + 0.152 * Math.sqrt(1 - ((z + 0.02) / 0.162) ** 2),
    z,
  ];
  const tone = (i: number): string => hair[i % 3] ?? hair[0];
  // The line of the parting closes the gap between the two sides.
  clay.loft(
    head,
    [0.07, 0.03, -0.02, -0.07, -0.115, -0.15].map((z): Ring => {
      const [x, y] = parting(z, 0);
      return { p: [x, y, z], w: 0.016, d: 0.009 };
    }),
    4,
    hair[0],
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
        [x * 1.0 + wave * Math.cos(a), 0.14, z - wave * Math.sin(a)],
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
    tress(a, [scalp(a, e + 0.25, 0.98), from, ...out], 0.0065, hair[0], 0.2, {
      rows: 7,
      lift: 0.2,
      sway: 0.09,
      blunt: 0.4,
    });
  }

  clay.fine = false;

  const c = new Clay();
  const dusk = ['#a39bab', '#857e93', '#746d86', '#958da2'] as const;
  stone(c, [-0.26, 0.08], [0.86, 0.13, 0.98], dusk[2], 0.1, 6, 0.9);
  stone(c, [0.3, 0.06], [0.73, 0.17, 1.02], dusk[1], -0.25, 5, 0.9);
  stone(c, [-0.03, -0.24], [1.12, 0.32, 0.72], dusk[1], 0.1, 6, 0.9);
  stone(c, [0.0, -0.14], [0.66, SIZE.seatTop, 0.52], dusk[0], 0.1, 6, 0.94);
  stone(c, [-0.24, 0.26], [0.34, 0.39, 0.32], dusk[3], 0.5, 5, 0.94);
  stone(c, [0.23, 0.36], [0.36, 0.23, 0.36], dusk[0], -0.2, 6, 0.94);
  stone(c, [-0.55, -0.1], [0.28, 0.36, 0.34], dusk[0], 0.7, 5);
  office(
    c,
    { shell: '#2a2634', glass: '#4d5f86', keys: '#c5bfcc', folder: '#5d3f77', stones: dusk },
    5,
  );
  sheets(c, [
    [0.6, 0.17, 0.2, -0.3],
    [0.02, 0.17, 0.5, 0.2],
    [-0.38, 0.32, -0.32, 0.9],
  ]);

  return assemble({
    body: b,
    look: flatLook(),
    seat: c,
    fat: 1.4,
    guard: petalGuard,
    idle: [0.63, 1.25, 0.34],
    beside: [0.62, 1.98, 0.32],
    ready: [0.05, 1.98, 0.32],
    marks: { chest: [0, 0.93, 0], head: [-0.03, 1.29, 0.01], floatChest: [0, 1.9, 0] },
    sitting: {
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
    },
  });
}
