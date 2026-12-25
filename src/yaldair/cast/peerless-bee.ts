// The bee, an aura of the idle. Five flat black rings lie on an egg that you cannot see, around
// him and his blade. They move down all the time. A small bee circles him. The rubble is gone,
// because the bee deleted it: he sits over a black hole.
//
// All versions share one clock, one path for the rings, and one path for the bee.
import {
  BoxGeometry,
  Box3,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Object3D,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  Vector3,
} from 'three';
import { clamp01, ease, smooth, texture, type Vec3 } from '../../lib/box-kit';
import { mergeParts, type Part } from '../../lib/fuse';
import { createRandom } from '../../lib/rng';
import { INK, inkOnGround, type Aura, type AuraContext, type Versions } from './peerless-kit';

const TAU = Math.PI * 2;
/** The seconds of one show. */
const LENGTH = 15;
/** The first ring comes in, and the last ring has its turn. */
const RINGS_IN = 1.3;
const RINGS_OUT = 12.3;
const RINGS = 5;
/** The part of the egg that a ring goes down in one second. */
const FLOW = 1 / 6.5;
/** The radius of the hole. The rubble fits in it. */
const HOLE = 0.98;

// The rings.

/** The egg that the rings lie on. */
interface Egg {
  /** Its half width and its half height. */
  r: number;
  h: number;
  /** The height of its middle. */
  y: number;
  /** How far its middle is toward the blade, as a part of the way there: along x and along z. */
  aside: readonly [number, number];
  /** Its turn about x and about z. */
  lean: readonly [number, number];
  /** Half the width of the tape at the middle of the egg. */
  tape: number;
}

/**
 * How far the flow of the rings is. Ring number i is at the part `flow - i / 5` of its way: 0 is
 * the top of the egg, 1 is the bottom. The first rings come in fast, and the last ones go fast.
 */
function flowAt(s: number): number {
  const u = Math.max(0, s - RINGS_IN);
  const out = clamp01((s - RINGS_OUT) / 1.9);
  return FLOW * u + 0.86 * ease(u / 1.7) + 0.8 * out * out;
}
const LAST = Math.floor(flowAt(RINGS_OUT) * RINGS);

/** The part of the way of the ring in this slot, or -1 when the slot has no ring. */
function ringAt(slot: number, flow: number): number {
  const way = flow - slot / RINGS;
  const part = way - Math.floor(way);
  const ring = Math.round((flow - part) * RINGS);
  return ring < 0 || ring > LAST || part <= 0 ? -1 : part;
}

/** Half the angle that the tape covers on the egg. It is less than `polar`, so no ring turns over. */
function tapeAngle(egg: Egg, polar: number): number {
  const sin = Math.sin(polar);
  const along = Math.hypot(egg.r * Math.cos(polar), egg.h * sin);
  return (egg.tape * sin * (2 - sin)) / along;
}

interface Rings {
  readonly mesh: Object3D;
  /** flow: see `flowAt`. spin: the turn of the tape about the long axis. */
  pose(flow: number, spin: number): void;
}

/**
 * Rings of smooth tape. The picture `map` goes along the tape once. `thick` gives the width of
 * the tape by the angle along it: 1 is full.
 */
function smoothRings(
  egg: Egg,
  map: CanvasTexture,
  thick: (angle: number) => number,
  segments = 80,
): Rings {
  const row = segments + 1;
  const position = new BufferAttribute(new Float32Array(RINGS * row * 2 * 3), 3);
  position.setUsage(DynamicDrawUsage);
  const uv = new Float32Array(RINGS * row * 2 * 2);
  const index: number[] = [];
  const cos = new Float32Array(row);
  const sin = new Float32Array(row);
  const wide = new Float32Array(row);
  for (let i = 0; i < row; i++) {
    wide[i] = thick((i / segments) * TAU);
    cos[i] = Math.cos((i / segments) * TAU);
    sin[i] = Math.sin((i / segments) * TAU);
  }
  for (let ring = 0; ring < RINGS; ring++) {
    for (let i = 0; i < row; i++) {
      const v = (ring * row + i) * 2;
      const u = i / segments + ring * 0.37;
      uv.set([u, 1, u, 0], v * 2);
      if (i < segments) index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
    }
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', position);
  shape.setAttribute('uv', new BufferAttribute(uv, 2));
  shape.setIndex(index);
  const mesh = new Mesh(shape, new MeshBasicMaterial({ map, side: DoubleSide, alphaTest: 0.5 }));
  mesh.frustumCulled = false;
  return {
    mesh,
    pose(flow, spin) {
      const cs = Math.cos(spin);
      const sn = Math.sin(spin);
      let v = 0;
      for (let slot = 0; slot < RINGS; slot++) {
        const part = ringAt(slot, flow);
        // A slot with no ring lies on the top point of the egg and has no area.
        const polar = Math.max(0, part) * Math.PI;
        const half = part < 0 ? 0 : tapeAngle(egg, polar);
        for (let i = 0; i < row; i++) {
          const c = cos[i] ?? 0;
          const n = sin[i] ?? 0;
          const x = c * cs - n * sn;
          const z = n * cs + c * sn;
          const reach = half * (wide[i] ?? 1);
          for (let side = -1; side <= 1; side += 2) {
            const a = polar + side * reach;
            const r = egg.r * Math.sin(a);
            position.setXYZ(v++, x * r, egg.h * Math.cos(a), z * r);
          }
        }
      }
      position.needsUpdate = true;
    },
  };
}

/** Rings of straight plates. The faces are black, and the cut edges are a little lighter. */
function plateRings(egg: Egg, plates = 12, thickness = 0.035): Rings {
  const shape = new BoxGeometry(1, 1, 1);
  const color = new Float32Array(24 * 3);
  // The faces of a box, four corners each: +x, -x, +y, -y, +z, -z.
  ['#1d1a29', '#1d1a29', '#4a4562', '#34304a', INK, INK].forEach((hex, face) => {
    const c = new Color(hex);
    for (let i = 0; i < 4; i++) color.set([c.r, c.g, c.b], (face * 4 + i) * 3);
  });
  shape.setAttribute('color', new BufferAttribute(color, 3));
  const mesh = new InstancedMesh(
    shape,
    new MeshBasicMaterial({ vertexColors: true }),
    RINGS * plates,
  );
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  const m = new Matrix4();
  const x = new Vector3();
  const y = new Vector3();
  const z = new Vector3();
  return {
    mesh,
    pose(flow, spin) {
      let n = 0;
      for (let slot = 0; slot < RINGS; slot++) {
        const part = ringAt(slot, flow);
        const polar = Math.max(0, part) * Math.PI;
        const r = egg.r * Math.sin(polar);
        const half = part < 0 ? 0 : tapeAngle(egg, polar);
        const wide = 2 * half * Math.hypot(egg.r * Math.cos(polar), egg.h * Math.sin(polar));
        for (let i = 0; i < plates; i++) {
          // Each second ring is half a plate farther and turns the other way.
          const way = slot % 2 === 0 ? 1 : -1;
          const a = ((i + (slot % 2) / 2) / plates) * TAU + spin * way;
          const c = Math.cos(a);
          const w = Math.sin(a);
          // The axes of the plate: along the ring, up the egg, and out of the egg.
          x.set(-w, 0, c);
          y.set(
            -egg.r * Math.cos(polar) * c,
            egg.h * Math.sin(polar),
            -egg.r * Math.cos(polar) * w,
          );
          y.normalize();
          z.crossVectors(x, y);
          const thin = part < 0 ? 0 : thickness * Math.min(1, r * 4);
          x.multiplyScalar(part < 0 ? 0 : 2 * r * Math.tan(Math.PI / plates) * 0.96);
          y.multiplyScalar(wide);
          z.multiplyScalar(thin);
          m.makeBasis(x, y, z).setPosition(c * r, egg.h * Math.cos(polar), w * r);
          mesh.setMatrixAt(n++, m);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// The pictures of the tape and of the wings.

function canvas(w: number, h: number, draw: (x: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const x = c.getContext('2d');
  if (x) draw(x);
  return texture(c);
}

/** Clean black tape. A thin line on each edge keeps it apart from the hole and from his coat. */
function cleanTape(): CanvasTexture {
  return canvas(8, 64, (x) => {
    x.fillStyle = '#57526f';
    x.fillRect(0, 0, 8, 64);
    x.fillStyle = INK;
    x.fillRect(0, 5, 8, 54);
  });
}

/** Tape from a dry brush: ragged edges, and pale scratches along it. It has no seam. */
function brushTape(): CanvasTexture {
  const w = 2048;
  const h = 96;
  const random = createRandom(77);
  const map = canvas(w, h, (x) => {
    x.lineCap = 'round';
    // Each stroke has a second copy one turn away, so it can go over the seam.
    const stroke = (from: number, y: number, long: number, wide: number, color: string): void => {
      x.strokeStyle = color;
      x.lineWidth = wide;
      const bend = (random() - 0.5) * 5;
      for (const turn of [0, -w]) {
        x.beginPath();
        x.moveTo(from + turn, y);
        x.quadraticCurveTo(from + long / 2 + turn, y + bend, from + long + turn, y);
        x.stroke();
      }
    };
    x.fillStyle = INK;
    x.fillRect(0, 19, w, h - 38);
    for (let i = 0; i < 84; i++) {
      const y = 4 + random() * 17;
      stroke(random() * w, i % 2 ? y : h - y, 120 + random() * 420, 3 + random() * 3, INK);
    }
    // A long scratch near each edge, with breaks. It keeps a ring apart from the hole behind it.
    for (let from = 0; from < w; from += 256) {
      for (const y of [23, h - 23])
        stroke(from + random() * 60, y, 200 + random() * 60, 3, '#5d5774');
    }
    // The other scratches come in groups, more of them near the edges.
    for (let group = 0; group < 12; group++) {
      const from = random() * w;
      const edge = random() < 0.5 ? 1 : -1;
      const middle = h / 2 + edge * random() * 30;
      for (let i = 0; i < 7; i++) {
        const y = middle + (random() - 0.5) * 22;
        if (y < 12 || y > h - 12) continue;
        const tone = random() < 0.25 ? '#8f899f' : '#4f4a62';
        stroke(from + random() * 90, y, 50 + random() * 200, 1 + random() * 1.4, tone);
      }
    }
  });
  map.wrapS = RepeatWrapping;
  return map;
}

/**
 * The left pair of wings: a long one and a short one, with veins. The root is at the left edge
 * of the picture, at the middle of its height.
 */
function wingPicture(fill: string, line: string): CanvasTexture {
  return canvas(256, 256, (x) => {
    x.lineJoin = 'round';
    x.lineCap = 'round';
    x.strokeStyle = line;
    x.fillStyle = fill;
    const wing = (edge: () => void, veins: readonly (readonly number[])[]): void => {
      x.beginPath();
      edge();
      x.closePath();
      x.fill();
      x.lineWidth = 6;
      for (const vein of veins) {
        x.beginPath();
        for (let i = 0; i < vein.length; i += 2) x.lineTo(vein[i] ?? 0, vein[i + 1] ?? 0);
        x.stroke();
      }
      x.lineWidth = 12;
      x.beginPath();
      edge();
      x.closePath();
      x.stroke();
    };
    // The short one is behind. The front of the bee is at the top of the picture.
    wing(() => {
      x.moveTo(8, 132);
      x.bezierCurveTo(60, 130, 150, 160, 158, 200);
      x.bezierCurveTo(158, 236, 110, 246, 84, 222);
      x.bezierCurveTo(50, 194, 24, 160, 8, 132);
    }, [
      [8, 132, 84, 176, 150, 200],
      [84, 176, 88, 224],
      [112, 187, 134, 156],
    ]);
    wing(() => {
      x.moveTo(8, 128);
      x.bezierCurveTo(60, 60, 170, 8, 238, 14);
      x.bezierCurveTo(258, 40, 238, 104, 196, 128);
      x.bezierCurveTo(140, 152, 60, 146, 8, 128);
    }, [
      [8, 128, 90, 88, 170, 62, 244, 44],
      [8, 128, 100, 118, 180, 100, 238, 78],
      [90, 88, 100, 118, 108, 146],
      [140, 72, 150, 108, 166, 140],
      [196, 56, 196, 94, 214, 112],
      [120, 78, 130, 38],
      [186, 58, 184, 18],
    ]);
  });
}

// The bee. It faces +z. Its middle is the middle of its chest.

interface Bug {
  readonly root: Group;
  /** The left wing and the right wing. Each one turns about its own origin. */
  readonly wings: readonly [Object3D, Object3D];
}

/** One solid with one color for each part. */
interface Bit {
  shape: BufferGeometry;
  p: Vec3;
  s?: Vec3;
  r?: Vec3;
  color: string;
}

function solid(bits: readonly Bit[], material: Material): Mesh {
  const parts = bits.map(({ shape, p, s = [1, 1, 1], r = [0, 0, 0], color }): Part => ({
    geometry: shape,
    matrix: new Matrix4().compose(
      new Vector3(...p),
      new Quaternion().setFromEuler(new Euler(...r)),
      new Vector3(...s),
    ),
    color: new Color(color),
  }));
  return new Mesh(mergeParts(parts, true), material);
}

/** The colors and the shape of a round bee. */
interface BeeLook {
  pale: string;
  dark: string;
  wing: string;
  vein: string;
  /** Flat paper colors that take no light, as in a drawing. */
  drawn: boolean;
  /** How far the abdomen hangs down, in radians. */
  hang: number;
  sting: number;
}

function roundBee(look: BeeLook): Bug {
  const root = new Group();
  const bits: Bit[] = [];
  // The chest is a ball of rough hair, and the head is a smaller one.
  const hair = new IcosahedronGeometry(0.056, 1);
  const p = hair.getAttribute('position');
  const v = new Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // The same corner of two faces gets the same push.
    const push = 1 + 0.14 * Math.sin(v.x * 210 + v.y * 330 + v.z * 170);
    p.setXYZ(i, v.x * push, v.y * push, v.z * push);
  }
  hair.computeVertexNormals();
  bits.push({ shape: hair, p: [0, 0, 0], color: look.dark });
  bits.push({
    shape: new SphereGeometry(0.036, 10, 8),
    p: [0, -0.008, 0.07],
    s: [1.15, 1, 0.9],
    color: look.dark,
  });
  for (const side of [-1, 1]) {
    bits.push({
      shape: new SphereGeometry(0.014, 8, 6),
      p: [side * 0.032, 0.004, 0.084],
      color: look.pale,
    });
    bits.push({
      shape: new CylinderGeometry(0.004, 0.006, 0.07, 5),
      p: [side * 0.022, 0.04, 0.1],
      r: [0.7, 0, -side * 0.35],
      color: look.dark,
    });
  }
  // The abdomen: slices of an egg, dark and pale in turn. It hangs from the chest.
  const turn = new Quaternion().setFromEuler(new Euler(Math.PI / 2 - look.hang, 0, 0));
  const egg = (u: number): number => 0.066 * Math.sin(Math.PI * (0.16 + 0.72 * u)) ** 0.8;
  const slices = 6;
  const slice = 0.027;
  const place = (down: number): Vec3 => {
    v.set(0, -down, 0).applyQuaternion(turn);
    return [v.x, v.y, v.z];
  };
  const angle: Vec3 = [Math.PI / 2 - look.hang, 0, 0];
  for (let i = 0; i < slices; i++) {
    bits.push({
      shape: new CylinderGeometry(egg(i / slices), egg((i + 1) / slices), slice, 14),
      p: place(0.05 + (i + 0.5) * slice),
      r: angle,
      color: i % 2 === 0 ? look.pale : look.dark,
    });
  }
  const tail = 0.05 + slices * slice;
  bits.push({
    shape: new ConeGeometry(0.015, look.sting, 8),
    p: place(tail + look.sting / 2 - 0.004),
    r: [angle[0] + Math.PI, 0, 0],
    color: look.dark,
  });
  root.add(
    solid(
      bits,
      look.drawn
        ? new MeshBasicMaterial({ vertexColors: true })
        : new MeshLambertMaterial({ vertexColors: true }),
    ),
  );

  const map = wingPicture(look.wing, look.vein);
  const paper = new MeshBasicMaterial({ map, side: DoubleSide, alphaTest: 0.5 });
  const wing = (side: 1 | -1): Mesh => {
    const size = 0.2;
    const shape = new BufferGeometry();
    const x = side * size;
    const z = size / 2;
    const corners = new Float32Array([0, 0, z, x, 0, z, 0, 0, -z, x, 0, -z]);
    shape.setAttribute('position', new BufferAttribute(corners, 3));
    shape.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 0, 0, 1, 0]), 2));
    shape.setIndex([0, 1, 2, 2, 1, 3]);
    const mesh = new Mesh(shape, paper);
    mesh.position.set(side * 0.03, 0.04, 0);
    root.add(mesh);
    return mesh;
  };
  return { root, wings: [wing(1), wing(-1)] };
}

/** A bee of boxes, as the rest of the cast. */
function boxBee(): Bug {
  const root = new Group();
  const cube = new BoxGeometry(1, 1, 1);
  const box = (s: Vec3, p: Vec3, color: string, r?: Vec3): Bit => ({ shape: cube, s, p, r, color });
  const honey = '#ffc22e';
  const dark = '#1b1720';
  const bits = [
    box([0.1, 0.095, 0.08], [0, 0, 0], honey),
    box([0.085, 0.08, 0.06], [0, -0.004, 0.07], dark),
    box([0.03, 0.036, 0.02], [0.03, 0.006, 0.096], '#ffffff'),
    box([0.03, 0.036, 0.02], [-0.03, 0.006, 0.096], '#ffffff'),
    box([0.012, 0.05, 0.012], [0.024, 0.055, 0.09], dark, [0.5, 0, 0]),
    box([0.012, 0.05, 0.012], [-0.024, 0.055, 0.09], dark, [0.5, 0, 0]),
    box([0.115, 0.11, 0.04], [0, -0.008, -0.06], dark),
    box([0.13, 0.125, 0.04], [0, -0.018, -0.1], honey),
    box([0.115, 0.11, 0.04], [0, -0.03, -0.14], dark),
    box([0.085, 0.085, 0.034], [0, -0.042, -0.177], honey),
    box([0.022, 0.022, 0.1], [0, -0.066, -0.23], dark, [-0.3, 0, 0]),
  ];
  const lit = new MeshLambertMaterial({ vertexColors: true });
  root.add(solid(bits, lit));
  const wing = (side: 1 | -1): Mesh => {
    const mesh = solid(
      [
        box([0.15, 0.012, 0.08], [side * 0.085, 0, 0.012], '#f4f6ff'),
        box([0.095, 0.01, 0.055], [side * 0.06, -0.004, -0.055], '#d5dcf2'),
        // Three veins that spread from the root.
        box([0.13, 0.016, 0.009], [side * 0.09, 0.002, 0.012], '#6d7391'),
        box([0.1, 0.016, 0.009], [side * 0.1, 0.002, 0.03], '#6d7391', [0, side * -0.2, 0]),
        box([0.1, 0.016, 0.009], [side * 0.1, 0.002, -0.006], '#6d7391', [0, side * 0.2, 0]),
      ],
      lit,
    );
    mesh.position.set(side * 0.03, 0.055, 0);
    root.add(mesh);
    return mesh;
  };
  return { root, wings: [wing(1), wing(-1)] };
}

// The hole and the rubble.

/** A black disc as a fan that starts at the angle `from`. Its draw range can show a part of it. */
const FAN = 144;
function disc(from: number): Mesh<BufferGeometry> {
  const points = new Float32Array((FAN + 2) * 3);
  const index: number[] = [];
  for (let i = 0; i <= FAN; i++) {
    const a = from + (i / FAN) * TAU;
    points.set([Math.cos(a), 0, Math.sin(a)], (i + 1) * 3);
    if (i < FAN) index.push(0, i + 2, i + 1);
  }
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(points, 3));
  shape.setIndex(index);
  const mesh = new Mesh(shape, inkOnGround());
  mesh.position.y = 0.012;
  return mesh;
}

/**
 * How the rubble goes. gone: 0 (all of it is there, as before) to 1 (it is in the hole).
 * `drop`: straight down. `steps`: down in jolts. `drain`: it turns and gets small, as water.
 */
type Going = 'drop' | 'steps' | 'drain';
function rubble(seat: Object3D, going: Going): (gone: number) => void {
  const deep = new Box3().setFromObject(seat).max.y + 0.12;
  const from = seat.position.clone();
  const scale = seat.scale.clone();
  const turn = seat.rotation.y;
  const shown = seat.visible;
  return (gone) => {
    let down = gone;
    if (going === 'steps') {
      const step = gone * 4;
      const whole = Math.floor(step);
      down = (whole + smooth((step - whole) * 2.2)) / 4;
    }
    const drain = going === 'drain' ? 1 : 0;
    const wide = 1 - down * (drain ? 0.75 : 0.12);
    seat.position.set(from.x, from.y - deep * (drain ? down * down : down), from.z);
    seat.scale.set(scale.x * wide, scale.y, scale.z * wide);
    seat.rotation.y = turn + drain * down * down * 2.6;
    seat.visible = shown && gone < 1;
  };
}

// The show.

interface Version {
  egg: Egg;
  rings: Rings;
  /** The turns of the tape about the long axis, in radians for each second. */
  spin: number;
  bug: Bug;
  /** The path of the bee on the egg: its height over the middle, its radius, seconds for a circle. */
  orbit: readonly [number, number, number];
  going: Going;
  /** The bee cuts the hole: it flies one circle on the ground, and the hole follows it. */
  cut: boolean;
}

/** The angle of the bee when the show starts: in front of him, to the left of the picture. */
const START = 2.2;
/** The size of the bee: about 0.3 long with its sting. */
const SMALL = 0.8;
const CUT = [0.15, 1.35] as const;

function show(c: AuraContext, version: Version): Aura {
  const { egg, rings, bug, cut } = version;
  const [high, radius, circle] = version.orbit;
  const root = new Group();
  const shell = new Group();
  const lean = new Quaternion().setFromEuler(new Euler(egg.lean[0], 0, egg.lean[1]));
  // The egg and the hole are a little toward the blade, so the sheath stays inside the rings.
  const [bladeX, , bladeZ] = c.marks.sword;
  const center = new Vector3(bladeX * egg.aside[0], egg.y, bladeZ * egg.aside[1]);
  shell.quaternion.copy(lean);
  shell.add(rings.mesh);
  const hole = disc(START);
  hole.position.x = center.x;
  hole.position.z = center.z;
  root.add(hole, shell, bug.root);
  const goes = rubble(c.seat, version.going);

  /** The angle of the bee around him. */
  const angle = (s: number): number =>
    START + (s / circle) * TAU + (cut ? 4.6 * smooth((s - CUT[0]) / (CUT[1] - CUT[0])) : 0);
  const low = new Vector3();
  function fly(s: number, out: Vector3): Vector3 {
    const a = angle(s);
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    out
      .set(cos * radius, high + Math.sin(s * 5.2) * 0.035, sin * radius)
      .applyQuaternion(lean)
      .add(center);
    // It comes from the hole and goes back into it. The bee that cuts starts on the edge.
    const up = cut ? smooth((s - CUT[1] + 0.1) / 1.2) : smooth((s - 0.9) / 1.6);
    const back = smooth((s - 12.9) / 1.4);
    if (back > 0) out.lerp(low.set(cos * 0.6, -0.5, sin * 0.6), back);
    else if (up < 1) {
      if (cut) low.set(cos * HOLE * 0.97, 0.2, sin * HOLE * 0.97);
      else low.set(cos * 0.7, -0.5, sin * 0.7);
      out.lerp(low, 1 - up);
    }
    return out;
  }
  const here = new Vector3();
  const next = new Vector3();

  return {
    root,
    length: LENGTH,
    pose(s, t, k) {
      // Back to nothing: the rings and the bee go into the hole, the rubble rises, the hole shuts.
      const pull = smooth(k);
      const there = pull > 0.001 && s > 0 && s < LENGTH;

      const lap = cut ? clamp01((angle(s) - START) / TAU) : 1;
      const open = (cut ? 1 : ease(s / 1.1)) * (1 - smooth((s - 14.2) / 0.75));
      const wide = HOLE * open * smooth(k * 1.4);
      hole.visible = there && wide > 0.001 && lap > 0;
      hole.scale.set(Math.max(0.001, wide), 1, Math.max(0.001, wide));
      hole.geometry.setDrawRange(0, 3 * Math.ceil(FAN * lap));

      const sink = cut ? (s - 1.05) / 1.1 : (s - 0.45) / 1.25;
      const rise = (s - 13.1) / 1.2;
      const gone = Math.min(clamp01(sink), 1 - clamp01(rise));
      goes(there ? (version.going === 'steps' ? gone : smooth(gone)) * smooth((k - 0.3) / 0.7) : 0);

      const flow = flowAt(s);
      shell.visible = there && s > RINGS_IN;
      shell.position.copy(center).multiplyScalar(pull);
      shell.scale.setScalar(Math.max(0.001, pull));
      if (shell.visible) rings.pose(flow, s * version.spin);

      const size = pull * (cut ? smooth((s - 0.02) / 0.25) : 1);
      bug.root.visible = there && size > 0.01 && (cut || s > 0.9) && s < 14.3;
      if (!bug.root.visible) return;
      fly(s, here);
      fly(s + 0.04, next).sub(here);
      bug.root.position.copy(here).multiplyScalar(pull);
      bug.root.scale.setScalar(size * SMALL);
      // It looks where it flies, and it leans into the turn.
      const pitch = -Math.atan2(next.y, Math.hypot(next.x, next.z)) * 0.7;
      bug.root.rotation.set(pitch, Math.atan2(next.x, next.z), -0.22, 'YXZ');
      const beat = 0.25 + Math.sin(t * 74) * 0.6;
      bug.wings[0].rotation.z = beat;
      bug.wings[1].rotation.z = -beat;
    },
  };
}

/** The version that Andrew chose. */
export function buildBee(c: AuraContext): Aura {
  return BEES.brush!(c);
}

export const BEES: Versions<(c: AuraContext) => Aura> = {
  // The ink of the manga. The egg stands upright and each ring is level, so they go straight down.
  // A dry brush paints them, with ragged edges and pale scratches. The bee is a drawing in black
  // and bone white. It cuts the hole in one circle, and the rubble turns down into it as water
  // down a drain.
  brush(c) {
    const egg: Egg = { r: 0.9, h: 1.2, y: 1.11, aside: [0.15, 0.15], lean: [0, 0], tape: 0.085 };
    // The brush presses a little harder at three places. They are even around the ring and turn
    // with the tape, so no side of a ring is heavier and it does not look tilted.
    const thick = (angle: number): number => 0.88 + 0.12 * Math.cos(angle * 3);
    return show(c, {
      egg,
      rings: smoothRings(egg, brushTape(), thick),
      spin: -0.5,
      bug: roundBee({
        pale: '#f3eee2',
        dark: INK,
        wing: '#f3eee2',
        vein: INK,
        drawn: true,
        hang: 0.75,
        sting: 0.13,
      }),
      // Above the pommel and outside the small rings.
      orbit: [0.8, 0.78, 3.6],
      going: 'drain',
      cut: true,
    });
  },

  // Clean tape. The egg stands almost upright, and each ring is a perfect smooth band with one
  // width and a thin bright edge. The bee is smooth, in black and old gold as the guard of the
  // blade. The hole opens from the middle, and the rubble goes straight down.
  tape(c) {
    const egg: Egg = {
      r: 0.88,
      h: 1.16,
      y: 1.06,
      aside: [0.08, 0.14],
      lean: [0, 0.09],
      tape: 0.078,
    };
    return show(c, {
      egg,
      rings: smoothRings(egg, cleanTape(), () => 1),
      spin: 0,
      bug: roundBee({
        pale: '#d9a93a',
        dark: '#15131b',
        wing: '#e9e4f5',
        vein: '#4b4660',
        drawn: false,
        hang: 0.4,
        sting: 0.09,
      }),
      orbit: [0.72, 0.78, 3.6],
      going: 'drop',
      cut: false,
    });
  },

  // The toy style of the cast. Each ring is twelve straight plates with a cut edge, and the rings
  // turn against each other. The bee is made of boxes, in honey yellow. The rubble goes down in
  // four jolts.
  blocks(c) {
    const egg: Egg = {
      r: 0.88,
      h: 1.16,
      y: 1.06,
      aside: [0.08, 0.14],
      lean: [0.04, 0.17],
      tape: 0.08,
    };
    return show(c, {
      egg,
      rings: plateRings(egg),
      spin: 0.35,
      bug: boxBee(),
      orbit: [0.72, 0.78, 3.6],
      going: 'steps',
      cut: false,
    });
  },
};
