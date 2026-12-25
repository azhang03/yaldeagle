// The garden of the malediction, and the black butterflies around him.
//
// Each kind of plant is one InstancedMesh. A plant has two shapes in its geometry: the bud and the
// open flower. The vertex shader mixes them by the growth and adds the sway, so a frame writes two
// numbers for all plants. Only the animals get new matrices in a frame, because they fly.
import {
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Float32BufferAttribute,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  type Material,
  Matrix4,
  MeshBasicMaterial,
  MeshDepthMaterial,
  MeshLambertMaterial,
  Object3D,
  ShapeUtils,
  Vector2,
  Vector3,
} from 'three';
import { clamp, clamp01, lerpAngle, smooth, type Vec3 } from '../../lib/box-kit';
import { createRandom, type Random } from '../../lib/rng';
import { INK, SIZE, type AuraContext, type Bed, type Garden, type Wake } from './peerless-kit';

const TAU = Math.PI * 2;
/** The limit of the plants of one garden, in triangles. More beds get fewer plants each. */
const PLANT_TRIANGLES = 26500;

// The cutter.

/** A corner of a triangle: its place when open, its place as a bud, and its color. */
interface Corner {
  p: Vector3;
  bud: Vector3;
  color: string;
  /**
   * The place on the surface, for the fragment shaders. On a petal: -1 to 1 across, 0 to 1 along,
   * and 1 if the end is round. On a wing: out, to the head, and 1 for the front wing.
   */
  line: Vec3;
}

/** A petal or a leaf from its foot: how far out, how far up, and half the width. */
interface Profile {
  mid: Vec3;
  end: Vec3;
  /** How far the rims are above the middle line. */
  cup?: number;
}
/** The colors of a petal or a leaf. A flat one has no middle. */
interface PetalLook {
  foot: string;
  mid?: string;
  rim: string;
  end: string;
}

/** 1: a petal, which opens last. 0: green, which opens first. On an animal: how far it flaps. */
type Weight = number;

interface Cut {
  geometry: BufferGeometry;
  /** The corners that the camera sees. The ones after them make only the shadow. */
  seen: number;
  all: number;
}

/** The `line` of a surface that is not a petal or a wing. */
const PLAIN: Vec3 = [0, 0, 0];
const HERE = new Matrix4();
/** The corners of each face of a unit box, by the first letter of top, front, left, and right. */
const FACES: Record<string, readonly [Vec3, Vec3, Vec3, Vec3]> = {
  t: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]], // prettier-ignore
  f: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]], // prettier-ignore
  l: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]], // prettier-ignore
  r: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]], // prettier-ignore
};

/** Makes the geometry of a plant or an animal from triangles. */
class Cutter {
  private readonly open: number[] = [];
  private readonly bud: number[] = [];
  private readonly color: number[] = [];
  private readonly part: number[] = [];
  private readonly line: number[] = [];
  private seen = -1;

  tri(w: Weight, ...corners: [Corner, Corner, Corner]): void {
    for (const c of corners) {
      this.open.push(c.p.x, c.p.y, c.p.z);
      this.bud.push(c.bud.x, c.bud.y, c.bud.z);
      this.color.push(...new Color(c.color).toArray());
      this.line.push(...c.line);
      this.part.push(w);
    }
  }

  /**
   * A petal or a leaf that starts at the origin of m and goes out in the direction turn. A pointed
   * end has the width 0. flat: only two triangles with a fold between them, for small leaves.
   */
  petal(
    m: Matrix4,
    turn: number,
    shape: Profile,
    shut: Profile,
    look: PetalLook,
    w: Weight,
    flat = false,
  ): void {
    const place = (q: Profile, [out, up, half]: Vec3, side: number): Vector3 =>
      new Vector3(
        Math.sin(turn) * out + Math.cos(turn) * side * half,
        up + Math.abs(side) * (q.cup ?? 0),
        Math.cos(turn) * out - Math.sin(turn) * side * half,
      ).applyMatrix4(m);
    const corner = (at: 'mid' | 'end', side: number, color: string, line: Vec3): Corner => ({
      p: place(shape, shape[at], side),
      bud: place(shut, shut[at], side),
      color,
      line,
    });
    const o = new Vector3().applyMatrix4(m);
    const round = shape.end[2] > 0 ? 1 : 0;
    const foot: Corner = { p: o, bud: o, color: look.foot, line: [0, 0, round] };
    const left = corner('mid', -1, look.rim, [-1, 0.55, round]);
    const right = corner('mid', 1, look.rim, [1, 0.55, round]);
    const tip = corner('end', 0, look.end, [0, 1, round]);
    if (flat) {
      this.tri(w, foot, left, tip);
      this.tri(w, foot, tip, right);
      return;
    }
    const mid = corner('mid', 0, look.mid ?? look.rim, [0, 0.55, round]);
    this.tri(w, foot, left, mid);
    this.tri(w, foot, mid, right);
    if (round === 0) {
      this.tri(w, left, tip, mid);
      this.tri(w, mid, tip, right);
    } else {
      const a = corner('end', -1, look.end, [-1, 1, 1]);
      const b = corner('end', 1, look.end, [1, 1, 1]);
      this.tri(w, left, a, mid);
      this.tri(w, a, b, mid);
      this.tri(w, mid, b, right);
    }
  }

  /** One triangle from a foot of width t to a point: grass, stamens, feelers. */
  sliver(m: Matrix4, a: Vec3, b: Vec3, t: number, color: string, w: Weight, shut = b): void {
    const corner = (p: Vec3, q: Vec3, dx: number): Corner => ({
      p: new Vector3(p[0] + dx, p[1], p[2]).applyMatrix4(m),
      bud: new Vector3(q[0] + dx, q[1], q[2]).applyMatrix4(m),
      color,
      line: PLAIN,
    });
    this.tri(w, corner(a, a, -t / 2), corner(a, a, t / 2), corner(b, shut, 0));
  }

  /** A stem with two sides. It goes on below the root, so a plant on an edge does not hang. */
  stem(top: Vec3, t: number, color: string): void {
    const corner = ([x, y, z]: Vec3, dx: number, dz: number): Corner => {
      const p = new Vector3(x + dx, y, z + dz);
      return { p, bud: p, color, line: PLAIN };
    };
    const low: Vec3 = [0, -0.3, 0];
    for (const s of [-1, 1]) {
      const a = corner(low, (s * t) / 2, 0);
      const c = corner(top, 0, t / 2);
      this.tri(0, a, corner(low, 0, t / 2), c);
      this.tri(0, a, c, corner(top, (s * t) / 2, 0));
    }
  }

  /** A box of size s with only the named faces. m puts the middle of its lower face. */
  slab(m: Matrix4, s: Vec3, color: string, w: Weight, faces = 'tflr'): void {
    const corner = ([x, y, z]: Vec3): Corner => {
      const p = new Vector3((x - 0.5) * s[0], y * s[1], (z - 0.5) * s[2]).applyMatrix4(m);
      return { p, bud: p, color, line: PLAIN };
    };
    for (const name of faces) {
      const face = FACES[name];
      if (!face) continue;
      const [a, b, c, d] = face;
      this.tri(w, corner(a), corner(b), corner(c));
      this.tri(w, corner(a), corner(c), corner(d));
    }
  }

  /** The triangles after this call make only the shadow. */
  shadow(): void {
    this.seen = this.part.length;
  }

  cut(): Cut {
    const geometry = new BufferGeometry();
    const add = (name: string, list: number[], size: number) =>
      geometry.setAttribute(name, new Float32BufferAttribute(list, size));
    add('position', this.open, 3);
    add('aBud', this.bud, 3);
    add('color', this.color, 3);
    add('aPart', this.part, 1);
    add('aLine', this.line, 3);
    // The light uses the flat faces. This direction is only for the bias of the shadow.
    add(
      'normal',
      this.part.flatMap(() => [0, 1, 0]),
      3,
    );
    const all = this.part.length;
    const seen = this.seen < 0 ? all : this.seen;
    geometry.setDrawRange(0, seen);
    return { geometry, seen, all };
  }
}

/** A place that is moved to p and then turned: rx forward, ry about up, rz to the side. */
function pose3(p: Vec3, rx = 0, ry = 0, rz = 0): Matrix4 {
  const o = new Object3D();
  o.position.set(...p);
  o.rotation.set(rx, ry, rz, 'YXZ');
  o.updateMatrix();
  return o.matrix;
}

// The plants.

/** One kind of plant. */
interface Species {
  cut: Cut;
  /** The place on the flower where a butterfly sits, when the flower is open. */
  head: Vec3;
  /** One of these colors multiplies the petals of a plant. */
  tints: readonly string[];
  size: readonly [number, number];
  /** How far a plant can turn from the viewer. */
  turn: number;
}

const LEAF: PetalLook = { foot: '#2f5d43', rim: '#3c7350', end: '#6fa566' };
const DEEP: PetalLook = { foot: '#274f3c', mid: '#3f7650', rim: '#32634a', end: '#578f5c' };
const STEM = '#4c8453';

/** The shadow of a plant: two plates, one for the flower and one for the leaves. */
function shade(c: Cutter, y: number, r: number): void {
  c.shadow();
  c.slab(pose3([0, y, 0], 0.3), [r * 1.7, 0.001, r * 1.7], INK, 1, 't');
  c.slab(pose3([0, 0.1, 0.02], 0.2, 0.7), [0.14, 0.001, 0.1], INK, 0, 't');
}

/** A lily: a wide star of six petals that bend back, long stamens, and a second bud. */
function lily(): Species {
  const outer: PetalLook = { foot: '#a3be76', mid: '#e6e6f3', rim: '#d5d4e8', end: '#f0effa' };
  const inner: PetalLook = { foot: '#b4cc80', mid: '#fafaff', rim: '#ebebf7', end: '#ffffff' };
  const c = new Cutter();
  const top: Vec3 = [0.02, 0.42, 0.03];
  c.stem(top, 0.02, STEM);
  const m = pose3(top, 0.72, 0.1);
  for (let i = 0; i < 6; i++) {
    const front = i % 2 === 0;
    c.petal(
      m,
      (i * TAU) / 6 + 0.1,
      front
        ? { mid: [0.085, 0.062, 0.054], end: [0.178, 0.05, 0], cup: 0.016 }
        : { mid: [0.09, 0.05, 0.037], end: [0.19, 0.012, 0], cup: 0.01 },
      { mid: [0.022, 0.075, front ? 0.024 : 0.018], end: [0.004, 0.17, 0] },
      front ? inner : outer,
      1,
    );
  }
  for (const a of [0.4, 2.5, 4.6]) {
    c.sliver(
      m,
      [0, 0.02, 0],
      [Math.sin(a) * 0.045, 0.12, Math.cos(a) * 0.045],
      0.016,
      '#b5652a',
      1,
      [0, 0.06, 0],
    );
  }
  // The bud on its own short stalk.
  const side = pose3([0.012, 0.3, 0.02], 0.2, 0, -0.75);
  c.petal(
    side,
    0,
    { mid: [0.018, 0.13, 0.026], end: [0, 0.21, 0] },
    { mid: [0.01, 0.1, 0.016], end: [0, 0.15, 0] },
    { ...outer, foot: LEAF.end },
    0,
    true,
  );
  for (let i = 0; i < 5; i++) {
    c.petal(
      pose3([0, 0.05 + i * 0.05, 0]),
      i * 2.4 + 0.5,
      { mid: [0.085, 0.055, 0.021], end: [0.19 - i * 0.012, 0.045, 0], cup: 0.012 },
      { mid: [0.012, 0.06, 0.01], end: [0.01, 0.15, 0] },
      LEAF,
      0,
      true,
    );
  }
  shade(c, 0.4, 0.11);
  return {
    cut: c.cut(),
    head: [0.02, 0.5, 0.1],
    tints: ['#ffffff', '#ffffff', '#fbf4e6', '#f1e8f6'],
    size: [0.66, 1.05],
    turn: 1.1,
  };
}

/** An iris: three broad petals that stand, three that hang, and leaves like swords. */
function iris(): Species {
  const fall: PetalLook = { foot: '#f2bf4a', mid: '#c3b2ee', rim: '#5c3fb0', end: '#402a8c' };
  const standard: PetalLook = { foot: '#d8cbf6', mid: '#8a6fd0', rim: '#6b4dbd', end: '#5238a4' };
  const c = new Cutter();
  const top: Vec3 = [0, 0.4, 0.02];
  c.stem(top, 0.022, STEM);
  const m = pose3(top, 0.3);
  const bud: Profile = { mid: [0.012, 0.08, 0.02], end: [0.004, 0.16, 0.008] };
  for (let i = 0; i < 3; i++) {
    c.petal(
      m,
      (i * TAU) / 3 + TAU / 6,
      { mid: [0.056, 0.1, 0.066], end: [0.024, 0.205, 0.064], cup: 0.012 },
      bud,
      standard,
      1,
    );
    c.petal(
      m,
      (i * TAU) / 3,
      { mid: [0.1, 0.034, 0.056], end: [0.158, -0.088, 0.062], cup: -0.012 },
      bud,
      fall,
      1,
    );
  }
  for (const [a, h] of [
    [1.9, 0.42],
    [-1.6, 0.36],
    [0.5, 0.25],
  ] as const) {
    c.petal(
      pose3([0, -0.03, 0]),
      a,
      { mid: [0.055, h * 0.62, 0.022], end: [0.15, h, 0], cup: 0.012 },
      { mid: [0.01, h * 0.4, 0.012], end: [0.02, h * 0.7, 0] },
      DEEP,
      0,
      h < 0.3,
    );
  }
  shade(c, 0.4, 0.1);
  return {
    cut: c.cut(),
    head: [0, 0.6, 0.06],
    tints: ['#ffffff', '#ffffff', '#c3c8ff', '#f3b8e4'],
    size: [0.75, 1.1],
    turn: 1.2,
  };
}

/** A sweet pea: a tall thin stem with soft flowers one over the other. */
function pea(): Species {
  const petal: PetalLook = { foot: '#fff6f2', mid: '#fdf1f4', rim: '#f6dfe9', end: '#ffffff' };
  const keel: PetalLook = { foot: '#f3d3e0', rim: '#fff4f6', end: '#ffffff' };
  const c = new Cutter();
  const lean = 0.05;
  c.stem([lean, 0.66, 0], 0.016, STEM);
  const shut: Profile = { mid: [0.006, 0.03, 0.01], end: [0.01, 0.055, 0.004] };
  for (let i = 0; i < 5; i++) {
    const y = 0.32 + i * 0.075;
    const s = 1.2 - i * 0.17;
    const a = (i % 2 === 0 ? 0.75 : -0.75) + (i - 2) * 0.12;
    const m = pose3(
      [(lean * y) / 0.66 + Math.sin(a) * 0.04, y, Math.cos(a) * 0.04],
      -0.4,
      a,
    ).multiply(new Matrix4().makeScale(s, s, s));
    if (i < 3) {
      c.petal(
        m,
        0,
        { mid: [0.006, 0.05, 0.056], end: [0.012, 0.112, 0.058], cup: 0.008 },
        shut,
        petal,
        1,
      );
    }
    c.petal(
      m,
      0,
      { mid: [0.032, 0.022, 0.024], end: [0.05, 0.052, 0], cup: 0.008 },
      shut,
      i < 3 ? keel : petal,
      1,
      true,
    );
  }
  for (const [a, y] of [
    [1.3, 0.06],
    [-1.2, 0.13],
    [0.3, 0.2],
  ] as const) {
    c.petal(
      pose3([0, y, 0]),
      a,
      { mid: [0.07, 0.05, 0.03], end: [0.14, 0.035, 0], cup: 0.008 },
      { mid: [0.01, 0.05, 0.01], end: [0.01, 0.09, 0] },
      LEAF,
      0,
      true,
    );
  }
  shade(c, 0.44, 0.07);
  return {
    cut: c.cut(),
    head: [0.05, 0.7, 0.02],
    tints: ['#ffffff', '#f5d5e2', '#d9cbf6'],
    size: [0.75, 1.15],
    turn: 1.2,
  };
}

/** The low plants: grass, two broad leaves, and very small flowers. */
function tuft(): Species {
  const small: PetalLook = { foot: '#e9d58c', rim: '#ffffff', end: '#ffffff' };
  const c = new Cutter();
  for (let i = 0; i < 6; i++) {
    const a = i * 1.13 + 0.4;
    const h = 0.15 + ((i * 5) % 6) * 0.027;
    const out = 0.05 + (i % 3) * 0.035;
    const x = Math.sin(a) * out;
    const z = Math.cos(a) * out;
    c.sliver(
      HERE,
      [x * 0.4, -0.05, z * 0.4],
      [x * 1.7, h, z * 1.5],
      0.022,
      i % 2 === 0 ? '#4b8652' : '#6d9f5c',
      0,
      [x * 0.5, h * 0.7, z * 0.5],
    );
  }
  for (const a of [0.9, -1.5]) {
    c.petal(
      pose3([0, -0.01, 0]),
      a,
      { mid: [0.085, 0.06, 0.036], end: [0.17, 0.05, 0], cup: 0.014 },
      { mid: [0.02, 0.06, 0.012], end: [0.02, 0.12, 0] },
      DEEP,
      0,
      true,
    );
  }
  for (const [x, y, z] of [
    [0.05, 0.17, 0.05],
    [-0.07, 0.13, 0.03],
  ] as const) {
    c.petal(
      pose3([x, y - 0.02, z + 0.02], -0.9),
      0,
      { mid: [0.022, 0.024, 0.024], end: [0.044, 0.048, 0] },
      { mid: [0.004, 0.01, 0.004], end: [0.004, 0.02, 0] },
      small,
      1,
      true,
    );
  }
  return {
    cut: c.cut(),
    head: [0, 0.2, 0],
    tints: ['#ffffff', '#e2d6ff', '#fff0c8'],
    size: [0.7, 1.3],
    turn: Math.PI,
  };
}

// The light and the growth of the plants.

/** The two numbers of a garden that its shaders read. */
interface Clock {
  uGrow: { value: number };
  uTime: { value: number };
}

/** How far the top of a plant swings, for each unit of height squared. */
const SWAY = 0.16;
const GROWTH_HEAD = /* glsl */ `#include <common>
uniform float uGrow;
uniform float uTime;
attribute vec3 aBud;
attribute float aPart;
attribute vec2 aLife;`;
// The stem goes up first, then the leaves open, then the petals.
const GROWTH = /* glsl */ `
float g = clamp((uGrow - aLife.x) / 0.3, 0.0, 1.0);
float rise = smoothstep(0.0, 0.75, g);
float wide = sqrt(rise);
float bloom = mix(smoothstep(0.15, 0.8, g), smoothstep(0.6, 1.0, g), aPart);
vec3 transformed = mix(aBud, position, bloom) * vec3(wide, rise, wide);
float high = max(transformed.y, 0.0);
transformed.xz += high * high * ${SWAY} * vec2(sin(uTime * 1.1 + aLife.y), sin(uTime * 0.83 + aLife.y * 1.7));`;

function plantMaterial(clock: Clock): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ vertexColors: true, flatShading: true, side: DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clock);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `${GROWTH_HEAD}
        attribute vec3 aLine;
        varying vec3 vLine;
        varying float vPart;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
        vPart = aPart;
        vLine = aLine;
        vColor.rgb = color * mix(vec3(0.8 + 0.4 * fract(aLife.y * 7.13)), instanceColor.rgb, aPart);`,
      )
      .replace('#include <begin_vertex>', GROWTH);
    // The petals let some light through. A round petal gets a wavy end.
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLine;\nvarying float vPart;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        if (vLine.z > 0.99 && vLine.y > 0.55) {
          // The end of the petal is straight. This cuts it round, with a wave.
          float along = (vLine.y - 0.55) / 0.45;
          float wave = 0.05 * sin(vLine.x * 11.0 + vLine.y * 5.0);
          if (pow(pow(along, 2.4) + pow(abs(vLine.x), 2.4), 1.0 / 2.4) + wave * along > 1.0) discard;
        }`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance += diffuseColor.rgb * mix(0.1, 0.24, vPart);',
      );
  };
  return m;
}

function plantShadow(clock: Clock): MeshDepthMaterial {
  const m = new MeshDepthMaterial({ side: DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clock);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', GROWTH_HEAD)
      .replace('#include <begin_vertex>', GROWTH);
  };
  return m;
}

/** One plant that stands in a bed. */
interface Plant {
  at: Vec3;
  turn: number;
  size: number;
  /** When its growth starts, and its own part of the sway. */
  from: number;
  phase: number;
  tint: string;
}

const dummy = new Object3D();
dummy.rotation.order = 'YXZ';

function placed(plant: Plant, m: Matrix4): Matrix4 {
  dummy.position.set(...plant.at);
  dummy.rotation.set(0, plant.turn, 0);
  dummy.scale.setScalar(plant.size);
  dummy.updateMatrix();
  return m.copy(dummy.matrix);
}

function sow(species: Species, plants: readonly Plant[], look: Material): InstancedMesh {
  const { geometry, seen, all } = species.cut;
  const mesh = new InstancedMesh(geometry, look, plants.length);
  const life = new Float32Array(plants.length * 2);
  const m = new Matrix4();
  const tint = new Color();
  plants.forEach((plant, i) => {
    mesh.setMatrixAt(i, placed(plant, m));
    mesh.setColorAt(i, tint.set(plant.tint));
    life[i * 2] = plant.from;
    life[i * 2 + 1] = plant.phase;
  });
  geometry.setAttribute('aLife', new InstancedBufferAttribute(life, 2));
  if (all > seen) {
    mesh.castShadow = true;
    mesh.onBeforeShadow = () => geometry.setDrawRange(seen, all - seen);
    mesh.onAfterShadow = () => geometry.setDrawRange(0, seen);
  } else {
    mesh.receiveShadow = true;
  }
  return mesh;
}

// The animals.

/** The outline of one half of a swallowtail: x goes out along the wing, y goes to the head. */
const FORE_WING = [
  [0.03, 0.12],
  [0.44, 0.62],
  [0.8, 0.84],
  [0.98, 0.82],
  [0.95, 0.52],
  [0.76, 0.12],
  [0.68, -0.03],
  [0.03, -0.1],
] as const;
const HIND_WING = [
  [0.03, 0.04],
  [0.66, 0.02],
  [0.78, -0.2],
  [0.7, -0.4],
  [0.57, -0.52],
  [0.58, -0.78],
  [0.68, -1.04],
  [0.58, -1.14],
  [0.45, -0.86],
  [0.38, -0.58],
  [0.2, -0.52],
  [0.05, -0.28],
] as const;

/** A swallowtail with a cut outline. Half its span is 1. Its head points to +z. */
function swallowtail(): Cut {
  const c = new Cutter();
  for (const [wing, y, flap] of [
    [FORE_WING, 0.02, 1],
    [HIND_WING, -0.02, 0.86],
  ] as const) {
    const outline = wing.map(([x, z]) => new Vector2(x, z));
    for (const face of ShapeUtils.triangulateShape(outline, [])) {
      for (const side of [-1, 1]) {
        const [p, q, r] = face.map((i): Corner => {
          const { x, y: z } = outline[i] ?? { x: 0, y: 0 };
          const at = new Vector3(x * side, y, z);
          return { p: at, bud: at, color: INK, line: [x, z, y > 0 ? 1 : 0] };
        });
        if (p && q && r) c.tri(flap, p, q, r);
      }
    }
  }
  c.slab(pose3([0, -0.05, -0.02]), [0.08, 0.09, 0.62], INK, 0);
  for (const s of [-1, 1]) {
    c.sliver(HERE, [s * 0.02, 0.03, 0.28], [s * 0.16, 0.12, 0.66], 0.03, INK, 0);
  }
  return c.cut();
}

/** A dragonfly: a long thin body and four narrow wings. */
function dragonfly(): Cut {
  const c = new Cutter();
  c.slab(pose3([0, -0.07, 0.24]), [0.15, 0.15, 0.4], '#2f7f86', 0);
  c.slab(pose3([0, -0.04, -0.5]), [0.07, 0.07, 1.1], '#49a7a4', 0, 'tlr');
  c.slab(pose3([0, -0.07, 0.5]), [0.2, 0.13, 0.13], '#1b4a55', 0);
  const pane: PetalLook = { foot: '#8fb4c4', rim: '#b7d3de', end: '#e6f2f6' };
  for (const [z, turn, flap] of [
    [0.3, 1.36, 0.5],
    [0.12, 1.75, 0.4],
  ] as const) {
    for (const s of [-1, 1]) {
      const wing: Profile = { mid: [0.62, 0, 0.12], end: [1, 0, 0] };
      c.petal(pose3([0, 0.05, z]), turn * s, wing, wing, pane, flap, true);
    }
  }
  return c.cut();
}

/** Flat colors that take no light. veins: fine pale lines on the wings. */
function wingMaterial(veins: boolean): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
  if (veins) m.defines = { VEINS: '' };
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aFlap;
        attribute float aPart;
        attribute vec3 aLine;
        varying vec3 vLine;
        varying float vPart;`,
      )
      .replace(
        '#include <begin_vertex>',
        `vPart = aPart;
        vLine = aLine;
        vec3 transformed = position;
        if (aPart > 0.0) {
          float lift = aFlap * aPart;
          transformed.x = position.x * cos(lift);
          transformed.y = position.y + abs(position.x) * sin(lift);
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLine;\nvarying float vPart;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        #ifdef VEINS
          if (vPart > 0.0) {
            vec2 way = vLine.xy - vec2(-0.12, mix(0.2, -0.05, vLine.z));
            float ray = atan(way.y, way.x) * mix(4.2, 5.2, vLine.z);
            float haze = fwidth(ray);
            float vein = 1.0 - smoothstep(0.2 - haze, 0.2 + haze, abs(fract(ray) - 0.5) * 2.0);
            float from = length(way);
            vein *= smoothstep(0.3, 0.42, from) * (1.0 - smoothstep(0.85, 1.12, from)) * clamp(1.2 - haze * 1.5, 0.0, 1.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.13, 0.12, 0.19), vein * 0.9);
          }
        #endif`,
      );
  };
  return m;
}

/** A group of the same animals. Each one has its own place, turn, and wing angle. */
class Flock {
  readonly mesh: InstancedMesh;
  private readonly flap: InstancedBufferAttribute;

  constructor(cut: Cut, look: Material, n: number) {
    this.mesh = new InstancedMesh(cut.geometry, look, n);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.flap = new InstancedBufferAttribute(new Float32Array(n), 1).setUsage(DynamicDrawUsage);
    cut.geometry.setAttribute('aFlap', this.flap);
  }

  put(
    i: number,
    at: Vector3,
    turn: number,
    pitch: number,
    roll: number,
    size: number,
    flap: number,
  ) {
    dummy.position.copy(at);
    dummy.rotation.set(pitch, turn, roll);
    dummy.scale.setScalar(size);
    dummy.updateMatrix();
    this.mesh.setMatrixAt(i, dummy.matrix);
    this.flap.setX(i, flap);
  }

  /** Sends the new places to the screen. Call it once after the last put. */
  done(): void {
    this.mesh.instanceMatrix.needsUpdate = true;
    this.flap.needsUpdate = true;
  }
}

/** The top of a flower, where an animal can sit. */
interface Perch {
  m: Matrix4;
  head: Vec3;
  phase: number;
  /** The growth at which the flower is open. */
  open: number;
}

/** The top of a flower now. It uses the same sway as the shader. */
function topOf(perch: Perch, t: number, out: Vector3): Vector3 {
  const { head, phase } = perch;
  const b = head[1] * head[1] * SWAY;
  return out
    .set(
      head[0] + b * Math.sin(t * 1.1 + phase),
      head[1],
      head[2] + b * Math.sin(t * 0.83 + phase * 1.7),
    )
    .applyMatrix4(perch.m);
}

/** How one kind of animal lives on the flowers. */
interface Visitor {
  cut: () => Cut;
  /** One animal for this number of beds, and the most of them. */
  beds: number;
  most: number;
  size: readonly [number, number];
  /** The seconds from one flower to the next, and the part of them that it sits. */
  round: readonly [number, number];
  sit: number;
  /** How high it stays over the flower, and how high it goes on the way. */
  over: number;
  lift: number;
  /** The wings always beat fast. If not, they open and close slowly while it sits. */
  buzz: boolean;
}

const BUTTERFLY: Visitor = {
  cut: swallowtail,
  beds: 4,
  most: 20,
  size: [0.13, 0.17],
  round: [6, 10],
  sit: 0.72,
  over: 0.02,
  lift: 0.4,
  buzz: false,
};
const DRAGONFLY: Visitor = {
  cut: dragonfly,
  beds: 14,
  most: 7,
  size: [0.13, 0.16],
  round: [3, 5],
  sit: 0.6,
  over: 0.22,
  lift: 0.12,
  buzz: true,
};

/** One animal: its flowers, the growth at which it comes, and its own clock. */
interface Guest {
  route: Perch[];
  from: number;
  round: number;
  offset: number;
  size: number;
  /** The way that it looks on each flower. */
  turns: number[];
}

/** Gives each animal a few flowers that are near each other. */
function invite(v: Visitor, n: number, perches: readonly Perch[], random: Random): Guest[] {
  const taken = new Set<Perch>();
  const a = new Vector3();
  const b = new Vector3();
  const guests: Guest[] = [];
  for (let i = 0; i < n; i++) {
    const free = perches.filter((p) => !taken.has(p));
    const home = free[Math.floor(random() * free.length)];
    if (!home) break;
    topOf(home, 0, a);
    const near = free
      .map((p) => ({ p, d: topOf(p, 0, b).distanceTo(a) }))
      .filter(({ p, d }) => p !== home && d > 0.3)
      .sort((x, y) => x.d - y.d);
    const route = [home, ...near.slice(0, 3).map(({ p }) => p)];
    for (const p of route) taken.add(p);
    guests.push({
      route,
      from: Math.min(0.9, Math.max(...route.map((p) => p.open))),
      round: v.round[0] + random() * (v.round[1] - v.round[0]),
      offset: random() * 8,
      size: v.size[0] + random() * (v.size[1] - v.size[0]),
      turns: route.map(() => (random() - 0.5) * 3),
    });
  }
  return guests;
}

const pA = new Vector3();
const pB = new Vector3();

/** Puts one animal: it sits on a flower, then it flies a short hop to the next one. */
function live(flock: Flock, i: number, v: Visitor, guest: Guest, k: number, t: number): void {
  const here = smooth((k - guest.from) / 0.1);
  const beat = t / guest.round + guest.offset;
  const n = Math.floor(beat);
  const count = guest.route.length;
  const one = guest.route[n % count];
  const two = guest.route[(n + 1) % count];
  if (!one || !two) return;
  const way = clamp01((beat - n - v.sit) / (1 - v.sit));
  const hop = smooth(way);
  const air = Math.max(Math.sin(Math.PI * hop), 1 - here);
  topOf(one, t, pA);
  topOf(two, t, pB);
  const heading = Math.atan2(pB.x - pA.x, pB.z - pA.z);
  pA.lerp(pB, hop);
  const wild = t * 5.3 + i * 2.7;
  const lift = v.lift * (0.75 + 0.25 * Math.sin(i * 4.1));
  pA.y += v.over + air * lift + air * 0.035 * Math.sin(wild * 1.9) + (1 - here) * 0.8;
  pA.x += air * 0.05 * Math.sin(wild) + (1 - here) * 0.9 * Math.sin(i * 2.1);
  pA.z += air * 0.05 * Math.cos(wild * 0.8) + (1 - here) * 0.6 * Math.cos(i * 1.3);
  const from = guest.turns[n % count] ?? 0;
  const to = guest.turns[(n + 1) % count] ?? 0;
  const turn = lerpAngle(lerpAngle(from, heading, smooth(way * 6)), to, smooth((way - 0.8) * 5));
  let flap: number;
  let pitch = 0;
  if (v.buzz) {
    flap = 0.7 * Math.sin(t * 41 + i * 2);
    pA.y += 0.03 * Math.sin(t * 1.7 + i);
  } else {
    const rest = 0.75 + 0.55 * Math.sin(t * 1.3 + i * 1.9);
    flap = rest + (0.35 + Math.sin(t * 17 + i) * 0.95 - rest) * smooth(air * 4);
    pitch = 0.25 - 0.7 * (1 - air);
  }
  flock.put(i, pA, turn, pitch, 0, guest.size * smooth(here * 4), flap);
}

// White petals that fall slowly through the air over the beds.

function fallMaterial(clock: Clock): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ side: DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, clock);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uGrow;
        uniform float uTime;
        attribute vec2 aLife;`,
      )
      .replace(
        '#include <begin_vertex>',
        `float turn = uTime * 0.075 + aLife.y;
        float down = fract(turn);
        float spin = uTime * 1.3 + aLife.y * 40.0;
        vec3 transformed = position * smoothstep(0.0, 0.12, down) * (1.0 - smoothstep(0.9, 1.0, down))
          * smoothstep(aLife.x + 0.2, aLife.x + 0.3, uGrow);
        transformed.yz = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * transformed.yz;
        transformed.xy = mat2(cos(spin * 0.6), sin(spin * 0.6), -sin(spin * 0.6), cos(spin * 0.6)) * transformed.xy;
        transformed += vec3(0.22 * sin(turn * 11.0), 1.35 * (1.0 - down), 0.16 * cos(turn * 9.0));`,
      );
  };
  return m;
}

function falling(beds: readonly Bed[], clock: Clock, random: Random): InstancedMesh {
  const colors = ['#e9e2dc', '#d9d2d6', '#cdbce6'];
  const geometry = new BufferGeometry();
  // One petal: a long diamond with a fold.
  const corners = [0, 0, -1, -0.55, 0.25, 0.1, 0, 0, 1, 0, 0, -1, 0, 0, 1, 0.55, 0.25, 0.1];
  geometry.setAttribute(
    'position',
    new Float32BufferAttribute(
      corners.map((x) => x * 0.035),
      3,
    ),
  );
  const n = Math.min(60, Math.ceil(beds.length * 0.8));
  const mesh = new InstancedMesh(geometry, fallMaterial(clock), n);
  const life = new Float32Array(n * 2);
  const m = new Matrix4();
  const tint = new Color();
  for (let i = 0; i < n; i++) {
    const bed = beds[Math.floor((i * beds.length) / n)];
    if (!bed) continue;
    const [x, y, z] = bed.p;
    m.makeTranslation(x + (random() - 0.5) * bed.r * 2, y, z + (random() - 0.5) * bed.r * 2);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, tint.set(colors[i % colors.length] ?? '#ffffff'));
    life[i * 2] = Math.min(0.7, bed.at);
    life[i * 2 + 1] = random();
  }
  geometry.setAttribute('aLife', new InstancedBufferAttribute(life, 2));
  mesh.frustumCulled = false;
  return mesh;
}

// The garden.

/**
 * The plants and the small animals of some beds. White lilies lead, with purple irises and pale
 * sweet peas between them.
 */
export function buildGarden(beds: readonly Bed[]): Garden {
  const random = createRandom(2207);
  const root = new Group();
  const clock: Clock = { uGrow: { value: 0 }, uTime: { value: 0 } };

  // share: how much of a kind there is. drift: how much this changes across the room.
  const flowers = [
    { species: lily(), share: 1, drift: -0.5 },
    { species: iris(), share: 0.55, drift: 0.9 },
    { species: pea(), share: 0.45, drift: 0.2 },
  ];
  const low = tuft();
  /** The low plants for each flower. */
  const lowEach = 1.7;

  // How many flowers the beds want, and how many of them the limit lets in.
  const shares = flowers.reduce((sum, { share }) => sum + share, 0);
  const cost =
    flowers.reduce((sum, { species, share }) => sum + ((species.cut.all / 3) * share) / shares, 0) +
    (lowEach * low.cut.all) / 3;
  const wanted = (bed: Bed): number => 1.6 + 15 * bed.r * bed.r;
  const total = beds.reduce((sum, bed) => sum + wanted(bed), 0);
  const fit = Math.min(1, PLANT_TRIANGLES / (total * cost));

  const plants = new Map<Species, Plant[]>();
  const perches: Perch[] = [];
  function add(species: Species, bed: Bed, x: number, z: number, late: number): Plant {
    const plant: Plant = {
      at: [bed.p[0] + x, bed.p[1], bed.p[2] + z],
      turn: (random() * 2 - 1) * species.turn,
      size: species.size[0] + random() * (species.size[1] - species.size[0]),
      from: clamp(bed.at + late, 0, 0.7),
      phase: (bed.p[0] + x) * 0.8 + (bed.p[2] + z) * 0.5 + random() * 1.4,
      tint: species.tints[Math.floor(random() * species.tints.length)] ?? '#ffffff',
    };
    const list = plants.get(species);
    if (list) list.push(plant);
    else plants.set(species, [plant]);
    return plant;
  }

  for (const bed of beds) {
    const n = Math.floor(wanted(bed) * fit + random());
    // The kinds grow in drifts: one part of the room has more of one kind.
    const here = Math.sin(bed.p[0] * 0.9 - 0.4) * Math.cos(bed.p[2] * 1.1 - 0.6);
    const spots: [number, number][] = [];
    for (let i = 0; i < n; i++) {
      // Of a few places, take the one with the most room.
      let best: [number, number] = [0, 0];
      let room = -1;
      for (let j = 0; j < 5; j++) {
        const a = random() * TAU;
        const r = Math.sqrt(random()) * bed.r * 0.75;
        const spot: [number, number] = [Math.cos(a) * r, Math.sin(a) * r];
        const free = Math.min(9, ...spots.map((s) => Math.hypot(s[0] - spot[0], s[1] - spot[1])));
        if (free > room) {
          room = free;
          best = spot;
        }
      }
      spots.push(best);
      const weights = flowers.map(({ share, drift }) => share * (1 + drift * here));
      let roll = random() * weights.reduce((sum, w) => sum + w, 0);
      const kind = weights.findIndex((w) => (roll -= w) < 0);
      const species = flowers[Math.max(0, kind)]?.species;
      if (!species) continue;
      const plant = add(species, bed, best[0], best[1], random() * 0.05);
      perches.push({
        m: placed(plant, new Matrix4()),
        head: species.head,
        phase: plant.phase,
        open: plant.from + 0.28,
      });
    }
    const lows = Math.floor(wanted(bed) * fit * lowEach + random());
    for (let i = 0; i < lows; i++) {
      const a = random() * TAU;
      const r = Math.sqrt(random()) * bed.r * 0.8;
      add(low, bed, Math.cos(a) * r, Math.sin(a) * r, 0);
    }
  }

  const look = plantMaterial(clock);
  const shadow = plantShadow(clock);
  for (const [species, list] of plants) {
    const mesh = sow(species, list, look);
    mesh.customDepthMaterial = shadow;
    root.add(mesh);
  }
  root.add(falling(beds, clock, random));

  const groups = [BUTTERFLY, DRAGONFLY].map((v) => {
    const guests = invite(v, clamp(Math.round(beds.length / v.beds), 1, v.most), perches, random);
    const flock = new Flock(v.cut(), wingMaterial(!v.buzz), guests.length);
    root.add(flock.mesh);
    return { v, guests, flock };
  });

  return {
    root,
    pose(k, t) {
      clock.uGrow.value = k;
      clock.uTime.value = t;
      for (const { v, guests, flock } of groups) {
        for (let i = 0; i < guests.length; i++) {
          const guest = guests[i];
          if (guest) live(flock, i, v, guest, k, t);
        }
        flock.done();
      }
    },
  };
}

// The butterflies around him.

const FLIERS = 14;
const DROPS = 20;

/** One butterfly of the swarm. */
interface Flier {
  /** Its orbit: where it starts, which way it goes, how fast, how far out, and how high. */
  phase: number;
  way: 1 | -1;
  speed: number;
  radius: number;
  /** Over his chest. */
  height: number;
  size: number;
  /** The speed of its wings. */
  beat: number;
  /** Its own part of all the small motions. */
  wild: number;
}

const pC = new Vector3();
const pD = new Vector3();

/**
 * Black swallowtails that pour out of the blade and fly around him. Each one has its own loose
 * orbit, and ink drips from them.
 */
export function buildSwarm(c: AuraContext): Wake {
  const random = createRandom(911);
  const root = new Group();
  const [cx, cy, cz] = c.marks.floatChest;
  // They come from the blade before his face.
  const from = new Vector3(cx, cy + 0.35, cz + 0.32);
  const flock = new Flock(swallowtail(), wingMaterial(true), FLIERS);
  root.add(flock.mesh);
  const top = SIZE.burstTop - cy - 0.35;
  const fliers = Array.from({ length: FLIERS }, (_, i): Flier => ({
    // The angles and the heights are even, in an order that looks free.
    phase: (((i * 5) % FLIERS) / FLIERS) * TAU,
    way: i % 5 === 3 ? -1 : 1,
    speed: 0.5 + random() * 0.12,
    radius: 0.92 + random() * 0.55,
    height: -1.05 + (((i * 3) % FLIERS) / FLIERS) * (top + 1.05),
    size: 0.16 + random() ** 1.3 * 0.11,
    beat: 11 + random() * 5,
    wild: random() * TAU,
  }));

  /** Moves `out` to the place of flier f. e: 0 (on the blade) to 1 (on its path). */
  function place(f: Flier, e: number, t: number, out: Vector3): Vector3 {
    const a =
      f.phase + f.way * f.speed * t + 0.5 * Math.sin(t * 0.7 + f.wild) - (1 - e) * 2.6 * f.way;
    const wide = f.radius + 0.17 * Math.sin(t * 0.9 + f.wild * 2);
    const r = Math.min(SIZE.burst - f.size * 0.6, wide) * e;
    const high =
      f.height + 0.22 * Math.sin(t * 0.63 + f.wild * 3) + 0.05 * Math.sin(t * 2.9 + f.wild);
    const y = cy + Math.min(top, high);
    return out.set(
      from.x + (cx - from.x) * e + Math.sin(a) * r,
      from.y + (y - from.y) * e,
      from.z + (cz - from.z) * e + Math.cos(a) * r,
    );
  }

  // Drops of ink that fall from the butterflies.
  const drop = new Cutter();
  drop.sliver(HERE, [0, 0, 0], [0, 2.4, 0], 1, INK, 0);
  drop.sliver(HERE, [0, 0, 0], [0, -0.7, 0], 1, INK, 0);
  const drops = new InstancedMesh(
    drop.cut().geometry,
    new MeshBasicMaterial({ color: INK, side: DoubleSide }),
    DROPS,
  );
  drops.instanceMatrix.setUsage(DynamicDrawUsage);
  drops.frustumCulled = false;
  root.add(drops);

  return {
    root,
    pose(k, t) {
      for (let i = 0; i < FLIERS; i++) {
        const f = fliers[i];
        if (!f) continue;
        const own = clamp01(k * 2 - i / FLIERS);
        const e = 1 - (1 - own) ** 2;
        // It beats its wings for some seconds, with a small jump at each beat, then it glides.
        const wing = t * f.beat + f.wild;
        const glide = smooth(Math.sin(t * 0.9 + f.wild * 5) * 3 - 1.6) * own;
        const flap = (0.3 + 0.95 * Math.sin(wing)) * (1 - glide) + 0.5 * glide;
        place(f, e, t, pC);
        place(f, e, t + 0.06, pD).sub(pC);
        const turn = Math.atan2(pD.x, pD.z);
        const climb = clamp(pD.y / (Math.hypot(pD.x, pD.z) + 0.02), -0.8, 0.8);
        pC.y -= 0.035 * Math.sin(wing) * (1 - glide);
        flock.put(
          i,
          pC,
          turn + 0.3 * Math.sin(t * 2.3 + f.wild),
          -0.35 - climb * 0.6,
          0.35 * f.way * Math.sin(t * 1.4 + f.wild),
          f.size * smooth(own * 2.5),
          flap,
        );
      }
      flock.done();
      for (let i = 0; i < DROPS; i++) {
        const f = fliers[i % FLIERS];
        if (!f) continue;
        // A drop starts where its butterfly was and falls for 1.1 seconds.
        const beat = t / 1.7 + i * 0.37;
        const age = (beat - Math.floor(beat)) * 1.7;
        place(f, 1, t - age, pC);
        pC.y -= 0.12 + 0.75 * age * age;
        const size = age < 1.1 && pC.y > 0.02 ? 0.02 * smooth(k * 3 - 2) * (1 - age * 0.5) : 0;
        dummy.position.copy(pC);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(size);
        dummy.updateMatrix();
        drops.setMatrixAt(i, dummy.matrix);
      }
      drops.instanceMatrix.needsUpdate = true;
    },
  };
}
