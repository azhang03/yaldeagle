// The room after the malediction: flat rubble with a garden on it. One black stroke goes across the
// view, a white flash follows, and the room is down at once. The world is now a page of ink: pale
// paper, pen strokes, and a long black mark of the blade through the plane and the floor. The
// flowers bring the color.
//
// The build reads the large parts of the room as they stand: the height, the floor color, and the
// colors over each cell of the floor. The rubble takes its places, its shapes, and its tones from
// that, so it still says what stood where. The hull, the engine, the slide, and the walls come from
// the floor plan.
//
// The rubble is one mesh and its outlines are a second one. Their motion is in morph targets. So
// one number for each ring around him moves hundreds of pieces, and a frame allocates nothing.
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  RepeatWrapping,
  SRGBColorSpace,
  type Texture,
  Vector3,
} from 'three';
import { EL, type Vec3, clamp, clamp01, deg, ease, smooth, texture } from '../../lib/box-kit';
import { createRandom, type Random } from '../../lib/rng';
import type { Steps } from '../../lib/steps';
import type { FloorPoint, Layout } from '../scene/layout';
import { sheet } from '../scene/wreck-kit';
import { engineSpot } from '../scene/wreck-room';
import { buildGarden } from './peerless-garden';
import { INK, MALEDICTION_SECONDS, type Bed, type Ruin, type RuinContext } from './peerless-kit';

/** The circle around him that stays free, and the height that no piece passes. */
const CLEAR = 1.08;
const TOP = 0.5;
/** The second when the room is gone and the rubble shows, and when all of the rubble lies still. */
const GONE = 0.26;
const STILL = 0.96;

// Small helpers.

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
/** 0 before a, 1 after b, and soft between. */
const ramp = (x: number, a: number, b: number): number => smooth((x - a) / (b - a));

/** Soft noise over the floor, from 0 to 1, in patches of about one unit. */
function noise(u: number, v: number, seed: number): number {
  const iu = Math.floor(u);
  const iv = Math.floor(v);
  const fu = smooth(u - iu);
  const fv = smooth(v - iv);
  const h = (x: number, y: number): number => {
    let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 982451653);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  return mix(mix(h(iu, iv), h(iu + 1, iv), fu), mix(h(iu, iv + 1), h(iu + 1, iv + 1), fu), fv);
}

// The cut. The stroke on the screen and the mark on the floor are the same line through him.

/** The angle of the stroke on the screen. */
const STROKE = deg(-17);
/** The direction of the mark on the floor. */
const CUT = ((): FloorPoint => {
  const dv = -Math.sin(STROKE) / Math.sin(EL);
  const long = Math.hypot(Math.cos(STROKE), dv);
  return [Math.cos(STROKE) / long, dv / long];
})();
/** Half the width of the mark near him, and how far the two sides slide apart. */
const GAP = 0.2;
const SLIDE = 0.16;
/** The place of a floor point across the cut: 0 on the line, and below 0 on the far side. */
const across = (origin: FloorPoint, u: number, v: number): number =>
  (v - origin[1]) * CUT[0] - (u - origin[0]) * CUT[1];

/** A floor point in the space of the plane: from the nose to the tail, and toward the viewer. */
function onPlane({ plane: { nose, yaw } }: Layout, u: number, v: number): FloorPoint {
  const du = u - nose[0];
  const dv = v - nose[1];
  return [du * Math.cos(yaw) - dv * Math.sin(yaw), du * Math.sin(yaw) + dv * Math.cos(yaw)];
}

// A grid over the floor.

interface Grid {
  u0: number;
  v0: number;
  cell: number;
  nu: number;
  nv: number;
}
function gridOf({ bounds: B }: Layout, cell: number, pad: number): Grid {
  return {
    u0: B.u0 - pad,
    v0: B.v0 - pad,
    cell,
    nu: Math.ceil((B.u1 - B.u0 + 2 * pad) / cell),
    nv: Math.ceil((B.v1 - B.v0 + 2 * pad) / cell),
  };
}
/** The cell of a floor point, or -1 outside the grid. */
function cellOf(g: Grid, u: number, v: number): number {
  const iu = Math.floor((u - g.u0) / g.cell);
  const iv = Math.floor((v - g.v0) / g.cell);
  return iu < 0 || iv < 0 || iu >= g.nu || iv >= g.nv ? -1 : iv * g.nu + iu;
}
/** Calls `hit` for each cell with its middle under the triangle, with the height there. */
function raster(
  g: Grid,
  a: Vector3,
  b: Vector3,
  c: Vector3,
  hit: (cell: number, y: number) => void,
): void {
  const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
  if (Math.abs(area) < 1e-9) return;
  const lo = (x: number, from: number): number => Math.max(0, Math.ceil((x - from) / g.cell - 0.5));
  const hi = (x: number, from: number, n: number): number =>
    Math.min(n - 1, Math.floor((x - from) / g.cell - 0.5));
  const u1 = hi(Math.max(a.x, b.x, c.x), g.u0, g.nu);
  const v1 = hi(Math.max(a.z, b.z, c.z), g.v0, g.nv);
  for (let iv = lo(Math.min(a.z, b.z, c.z), g.v0); iv <= v1; iv++) {
    const z = g.v0 + (iv + 0.5) * g.cell;
    for (let iu = lo(Math.min(a.x, b.x, c.x), g.u0); iu <= u1; iu++) {
      const x = g.u0 + (iu + 0.5) * g.cell;
      const p = ((b.x - x) * (c.z - z) - (c.x - x) * (b.z - z)) / area;
      const q = ((c.x - x) * (a.z - z) - (a.x - x) * (c.z - z)) / area;
      if (p < 0 || q < 0 || p + q > 1) continue;
      hit(iv * g.nu + iu, p * a.y + q * b.y + (1 - p - q) * c.y);
    }
  }
}

// The survey of the room.

type Stuff = 'wood' | 'dark' | 'pale' | 'leaf' | 'bright' | 'stone';
const hsl = { h: 0, s: 0, l: 0 };
/** What a thing of this color was made of. */
function stuffOf(c: Color): Stuff {
  c.getHSL(hsl, SRGBColorSpace);
  if (hsl.l < 0.17) return 'dark';
  if (hsl.h > 0.03 && hsl.h < 0.11 && hsl.s > 0.2 && hsl.l < 0.55) return 'wood';
  if (hsl.h > 0.22 && hsl.h < 0.48 && hsl.s > 0.12) return 'leaf';
  if (hsl.l > 0.72) return 'pale';
  return hsl.s > 0.35 ? 'bright' : 'stone';
}

interface Survey {
  /** How high the rubble lies at a floor point: 0 to about 1, soft at the edges. */
  mass(u: number, v: number): number;
  /** The color of the floor that was here, or null outside the room. */
  floor(u: number, v: number): Color | null;
  /** The color of one of the things over a cell, or null for an empty cell. */
  thing(u: number, v: number): Color | null;
  /** Places of one stuff, at least `gap` apart. */
  spots(stuff: Stuff, gap: number, most: number): FloorPoint[];
}

/**
 * The smallest radius of a mesh that the survey reads. The set, the plane, and the dead are larger.
 * The living and all loose parts are smaller. They move, so the rubble must not depend on them.
 */
const LARGE = 1.8;
/** Reads the room from the large meshes that stand in it. */
function surveyOf(L: Layout, live: RuinContext['live']): Survey {
  // The survey draws a number for each small face. It has its own numbers, so the count of the
  // faces does not change where the rubble lies.
  const random = createRandom(5);
  const g = gridOf(L, 0.25, 1);
  const n = g.nu * g.nv;
  const high = new Float32Array(n);
  const weight = new Float32Array(n);
  const things = new Array<Color | undefined>(n);
  const floors = new Array<Color | undefined>(n);
  const floorY = new Float32Array(n).fill(-1);
  const toRoom = new Matrix4();
  const world = new Matrix4();
  const [a, b, d, ab, ad] = [0, 1, 2, 3, 4].map(() => new Vector3()) as [
    Vector3,
    Vector3,
    Vector3,
    Vector3,
    Vector3,
  ];
  for (const part of live) {
    if (!part.visible) continue;
    part.updateWorldMatrix(true, true);
    toRoom.identity();
    if (part.parent) toRoom.copy(part.parent.matrixWorld).invert();
    part.traverseVisible((o) => {
      // An instanced mesh is a thing that moves, or sparks. A see-through or glowing mesh is light.
      if (!(o instanceof Mesh) || o instanceof InstancedMesh) return;
      const material: unknown = o.material;
      if (!(material instanceof MeshLambertMaterial) || material.transparent) return;
      const geometry = o.geometry as BufferGeometry;
      const P = geometry.getAttribute('position');
      const C = material.vertexColors ? geometry.getAttribute('color') : undefined;
      const index = geometry.index;
      const count = index ? index.count : P.count;
      world.multiplyMatrices(toRoom, o.matrixWorld);
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      if ((geometry.boundingSphere?.radius ?? 0) * world.getMaxScaleOnAxis() < LARGE) return;
      let last: Color | null = null;
      for (let i = 0; i + 2 < count; i += 3) {
        const i0 = index ? index.getX(i) : i;
        a.fromBufferAttribute(P, i0).applyMatrix4(world);
        b.fromBufferAttribute(P, index ? index.getX(i + 1) : i + 1).applyMatrix4(world);
        d.fromBufferAttribute(P, index ? index.getX(i + 2) : i + 2).applyMatrix4(world);
        if (!C) last = material.color;
        else if (last?.r !== C.getX(i0) || last.g !== C.getY(i0) || last.b !== C.getZ(i0))
          last = new Color(C.getX(i0), C.getY(i0), C.getZ(i0));
        const color = last;
        const top = Math.max(a.y, b.y, d.y);
        if (top < 0.06) {
          raster(g, a, b, d, (cell, y) => {
            if (y <= (floorY[cell] ?? 0) || y < -0.02) return;
            floorY[cell] = y;
            floors[cell] = color;
          });
          continue;
        }
        raster(g, a, b, d, (cell, y) => (high[cell] = Math.max(high[cell] ?? 0, y)));
        // Each cell keeps one color, and a larger face has a better chance. Walls are too large.
        const area = ab.subVectors(b, a).cross(ad.subVectors(d, a)).length() / 2;
        const cell = cellOf(g, (a.x + b.x + d.x) / 3, (a.z + b.z + d.z) / 3);
        if (cell < 0 || area > 1.5 || area < 1e-5) continue;
        const sum = (weight[cell] ?? 0) + area;
        weight[cell] = sum;
        if (random() * sum < area) things[cell] = color;
      }
    });
  }
  // Soft edges for the piles.
  let soft = high.map((y) => Math.min(y, 2.2) / 2.2);
  for (let pass = 0; pass < 2; pass++) {
    const from = soft;
    soft = from.map((_, i) => {
      let sum = 0;
      for (let dv = -1; dv <= 1; dv++)
        for (let du = -1; du <= 1; du++) sum += from[i + dv * g.nu + du] ?? 0;
      return sum / 9;
    });
  }
  return {
    mass: (u, v) => soft[cellOf(g, u, v)] ?? 0,
    floor: (u, v) => floors[cellOf(g, u, v)] ?? null,
    thing: (u, v) => things[cellOf(g, u, v)] ?? null,
    spots(stuff, gap, most) {
      const out: FloorPoint[] = [];
      for (let tries = 0; tries < 900 && out.length < most; tries++) {
        const i = Math.floor(random() * n);
        const color = things[i];
        if (!color || stuffOf(color) !== stuff) continue;
        const u = g.u0 + ((i % g.nu) + 0.5) * g.cell;
        const v = g.v0 + (Math.floor(i / g.nu) + 0.5) * g.cell;
        if (out.every(([x, z]) => Math.hypot(x - u, z - v) > gap)) out.push([u, v]);
      }
      return out;
    },
  };
}

// The printed parts: the side of the plane, screens, signs, and paper. One picture holds all.

/** A part of the picture, in px: left, top, width, height. */
type Cell = readonly [number, number, number, number];
const PRINT = { w: 2048, h: 640 } as const;
const CELL = {
  hull: [0, 0, 2048, 340],
  hatch: [0, 348, 2048, 140],
  plain: [24, 520, 8, 8],
  board: [80, 496, 330, 140],
  chart: [420, 496, 210, 140],
  oops: [640, 496, 210, 140],
  paper: [860, 496, 110, 140],
  lab: [980, 496, 400, 60],
  fill: [980, 566, 400, 60],
  vault: [1400, 496, 400, 60],
} as const satisfies Record<string, Cell>;

// The colors of the page. The rubble itself takes its tones from `toPage`.
const PAGE = '#fffdf6';
const DARK = '#17151d';
const LIGHT = '#f4f0e4';
const NIGHT = '#1b1a26';
const RED = '#c9553f';

/** Draws that picture. `tail` is the length of the plane. */
function prints(tail: number): Texture {
  const [cv, x] = sheet(PRINT.w, PRINT.h);
  const r = createRandom(77);
  x.fillStyle = '#ffffff';
  x.fillRect(0, 0, PRINT.w, PRINT.h);

  // The side of the body. The top edge is the crown, and the bottom edge is the belly.
  const s = PRINT.w / tail;
  const H = CELL.hull[3];
  x.fillStyle = PAGE;
  x.fillRect(0, 0, PRINT.w, H);
  x.fillStyle = '#b9b4a8';
  x.fillRect(0, H * 0.93, PRINT.w, H * 0.07);
  x.fillStyle = NIGHT;
  x.fillRect(0, H * 0.79, PRINT.w, H * 0.1);
  x.fillStyle = RED;
  x.fillRect(0, H * 0.89, PRINT.w, H * 0.04);
  x.fillStyle = 'rgba(40,45,60,0.22)';
  for (let px = 0.4; px < tail; px += 0.72) x.fillRect(px * s, 0, 3, H);
  for (let px = 3.4; px < tail; px += 0.46) {
    x.fillStyle = '#8d93a3';
    x.beginPath();
    x.arc(px * s, H * 0.695, 0.125 * s, 0, 7);
    x.fill();
    x.fillStyle = '#14131c';
    x.beginPath();
    x.arc(px * s, H * 0.695, 0.09 * s, 0, 7);
    x.fill();
  }
  x.fillStyle = '#8d93a3';
  x.fillRect(2.16 * s, H * 0.12, 0.94 * s, H * 0.74);
  x.fillStyle = '#14131c';
  x.fillRect(2.22 * s, H * 0.16, 0.82 * s, H * 0.7);
  x.textBaseline = 'alphabetic';
  let px = H * 0.5;
  const font = (): string => `italic 900 ${px}px "Arial Black", "Helvetica Neue", sans-serif`;
  x.font = font();
  const room = (tail - 3.6) * s;
  const full = x.measureText('YaldAir').width;
  px *= Math.min(1.2, room / full);
  x.font = font();
  x.fillStyle = NIGHT;
  x.fillText('Yald', 3.4 * s, H * 0.575);
  const half = x.measureText('Yald').width;
  x.fillStyle = RED;
  x.fillText('Air', 3.4 * s + half, H * 0.575);
  // Pen strokes on the belly and on the crown.
  x.strokeStyle = 'rgba(16,14,22,0.75)';
  x.lineWidth = 2;
  for (let i = 0; i < 46; i++) {
    const u = r() * PRINT.w;
    const v = r() < 0.6 ? H * (0.86 - r() * 0.1) : r() * 40;
    for (let j = 0; j < 9; j++) {
      x.beginPath();
      x.moveTo(u + j * 8, v);
      x.lineTo(u + j * 8 - 22, v + 26 + r() * 20);
      x.stroke();
    }
  }

  // The strokes for the sides of the pieces.
  const [, hy, , hh] = CELL.hatch;
  x.save();
  x.beginPath();
  x.rect(0, hy, PRINT.w, hh);
  x.clip();
  x.strokeStyle = '#14121a';
  for (let u = -hh; u < PRINT.w + hh; u += 11) {
    x.lineWidth = 3 + r() * 3.4;
    x.beginPath();
    x.moveTo(u + r() * 4, hy + hh);
    x.lineTo(u + hh * 0.5 + r() * 4, hy);
    x.stroke();
  }
  x.restore();

  const fill = (c: Cell, color: string): void => {
    x.fillStyle = color;
    x.fillRect(...c);
  };
  const [bx, by] = CELL.board;
  fill(CELL.board, DARK);
  for (let row = 0; row < 6; row++)
    for (let i = 0; i < 20; i++) {
      if (r() < 0.24 || i === 6 || i === 14) continue;
      x.fillStyle = i > 14 ? RED : LIGHT;
      x.fillRect(bx + 14 + i * 15, by + 12 + row * 20, 11, 12);
    }
  const [cx, cy] = CELL.chart;
  fill(CELL.chart, DARK);
  x.lineWidth = 7;
  x.strokeStyle = RED;
  x.beginPath();
  x.moveTo(cx + 8, cy + 58);
  for (const [u, v] of [
    [40, 44],
    [66, 60],
    [96, 30],
    [124, 38],
    [142, 116],
    [202, 118],
  ] as const)
    x.lineTo(cx + u, cy + v);
  x.stroke();
  fill(CELL.oops, DARK);
  x.fillStyle = '#ffffff';
  x.font = '800 62px system-ui, sans-serif';
  x.fillText('OOPS', CELL.oops[0] + 14, CELL.oops[1] + 92);
  fill(CELL.paper, '#ffffff');
  x.fillStyle = 'rgba(60,64,84,0.62)';
  for (let row = 0; row < 7; row++)
    x.fillRect(CELL.paper[0] + 14, CELL.paper[1] + 16 + row * 16, 40 + r() * 44, 6);
  for (const [cell, text] of [
    [CELL.lab, 'RESEARCH LAB'],
    [CELL.fill, 'FILL DESK'],
    [CELL.vault, 'DATA VAULT'],
  ] as const) {
    fill(cell, DARK);
    x.fillStyle = LIGHT;
    x.font = '800 44px system-ui, sans-serif';
    x.fillText(text, cell[0] + 20, cell[1] + 46);
  }
  return texture(cv);
}

// The heap: all pieces of the rubble in one shape.

/**
 * Changes the color of a thing to its tone on the page: dark things are black, and all others are
 * nearly white. Only a strong color leaves a trace.
 */
function toPage(color: Color): void {
  color.getHSL(hsl, SRGBColorSpace);
  if (hsl.l < 0.17) color.setHSL(0.7, 0.14, 0.09, SRGBColorSpace);
  else if (hsl.s > 0.45 && hsl.l > 0.3)
    color.setHSL(hsl.h, 0.3, 0.76 + hsl.l * 0.24, SRGBColorSpace);
  else color.setHSL(0.11, 0.1, 0.76 + hsl.l * 0.24, SRGBColorSpace);
}

/** The rings around him that move one after the other, and a last one for the paper. */
const RINGS = 3;
const ringOf = (d: number): number => (d < 4 ? 0 : d < 7.5 ? 1 : 2);

type Points = readonly [Vec3, Vec3, Vec3, Vec3];
interface BoxOptions {
  rot?: Vec3;
  /** How far the corners leave their place, as a part of the size: a broken thing. */
  rough?: number;
  /** The print on the top face. */
  cell?: Cell;
}
interface PieceOptions {
  paper?: boolean;
  /** A mark on the ground: the cut does not go through it, and it does not move. */
  mark?: boolean;
}

interface Heap {
  /** Adds one piece: all faces that `make` adds in the space of `frame` move as one. */
  piece(frame: Matrix4, make: () => void, o?: PieceOptions): void;
  /** Four corners against the clock, seen from outside. A print starts at the first corner. */
  quad(p: Points, color: string | Color, cell?: Cell): void;
  tri(a: Vec3, b: Vec3, c: Vec3, color: string | Color): void;
  box(size: Vec3, at: Vec3, color: string | Color, o?: BoxOptions): void;
  beam(a: Vec3, b: Vec3, t: number, color: string | Color): void;
  /** Calls `visit` with each triangle of the pieces so far. */
  each(visit: (a: Vector3, b: Vector3, c: Vector3) => void): void;
  /** The faces of all pieces, and their outlines. */
  build(): { solid: BufferGeometry; outlines: BufferGeometry };
}

const euler = new Quaternion();
const AXES = [new Vector3(1, 0, 0), new Vector3(0, 1, 0), new Vector3(0, 0, 1)] as const;
/** A frame on the floor: a place, the turn about y, then the tilts about x and z. */
function frameAt(u: number, y: number, v: number, turn = 0, rx = 0, rz = 0): Matrix4 {
  const q = new Quaternion()
    .setFromAxisAngle(AXES[1], turn)
    .multiply(euler.setFromAxisAngle(AXES[0], rx))
    .multiply(euler.setFromAxisAngle(AXES[2], rz));
  return new Matrix4().compose(new Vector3(u, y, v), q, new Vector3(1, 1, 1));
}

/**
 * The direction to the camera of the overview, in room space. The heap leaves out the faces that
 * this camera never sees. The close views have a different pitch, and they show at most a few such
 * faces.
 */
const TO_CAMERA = new Vector3(0, Math.sin(EL), Math.cos(EL));

/** The numbers of one corner: x, y, z, r, g, b, and its place in the picture. */
const STRIDE = 8;

/** Makes an empty heap. It cuts each piece at the stroke, and it keeps his circle free. */
function heapOf(origin: FloorPoint, random: Random): Heap {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const uvs: number[] = [];
  /** The way from rest to the air, and the ring, for each corner. */
  const off: number[] = [];
  const ring: number[] = [];
  const linePos: number[] = [];
  const lineOff: number[] = [];
  const lineRing: number[] = [];

  let frame = new Matrix4();
  let faces: number[] = [];
  let edges: number[] = [];
  const v = new Vector3();
  const w = new Vector3();
  const [A, B, C] = [new Vector3(), new Vector3(), new Vector3()];
  const tone = new Color();
  const colors = new Map<string, Color>();
  const white = new Color('#ffffff');
  function colorOf(c: string | Color, cell?: Cell): Color {
    if (cell && cell !== CELL.plain) return white;
    if (typeof c === 'string') {
      let known = colors.get(c);
      if (!known) {
        known = new Color(c);
        toPage(known);
        colors.set(c, known);
      }
      return known;
    }
    tone.copy(c);
    toPage(tone);
    return tone;
  }
  function corner(p: Vec3, c: Color, s: number, t: number): void {
    v.set(...p).applyMatrix4(frame);
    faces.push(v.x, v.y, v.z, c.r, c.g, c.b, s / PRINT.w, 1 - t / PRINT.h);
  }
  function edge(a: Vec3, b: Vec3): void {
    for (const p of [a, b]) {
      v.set(...p).applyMatrix4(frame);
      edges.push(v.x, v.y, v.z);
    }
  }
  /** True for a face that looks away from the camera of the overview. */
  function hidden([a, b, c]: Points): boolean {
    A.set(...a);
    B.set(...b);
    C.set(...c).sub(B);
    return B.sub(A).cross(C).transformDirection(frame).dot(TO_CAMERA) < -0.1;
  }
  function quad(p: Points, color: string | Color, cell: Cell = CELL.plain): void {
    if (hidden(p)) return;
    const [a, b, c, d] = p;
    const k = colorOf(color, cell);
    const [x, y, wide, high] = cell;
    corner(a, k, x, y + high);
    corner(b, k, x + wide, y + high);
    corner(c, k, x + wide, y);
    corner(a, k, x, y + high);
    corner(c, k, x + wide, y);
    corner(d, k, x, y);
  }
  /** A side face of a box. Its pen strokes have the same size on each piece. */
  function side(p: Points, color: string | Color): void {
    const wide = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]) * 150;
    const high = Math.hypot(p[2][0] - p[1][0], p[2][1] - p[1][1], p[2][2] - p[1][2]) * 150;
    const w1 = Math.min(wide, 1200);
    const [x, y, all, hh] = CELL.hatch;
    const k = colorOf(color);
    const s = x + random() * (all - w1);
    if (hidden(p)) return;
    const t = y + 3;
    const h1 = clamp(high, 6, hh - 6);
    corner(p[0], k, s, t + h1);
    corner(p[1], k, s + w1, t + h1);
    corner(p[2], k, s + w1, t);
    corner(p[0], k, s, t + h1);
    corner(p[2], k, s + w1, t);
    corner(p[3], k, s, t);
  }

  function box(size: Vec3, at: Vec3, color: string | Color, b: BoxOptions = {}): void {
    const outer = frame;
    if (b.rot) frame = outer.clone().multiply(frameAt(...at, b.rot[1], b.rot[0], b.rot[2]));
    const [cx, cy, cz] = b.rot ? [0, 0, 0] : at;
    const rough = b.rough ?? 0;
    const p = (sx: number, sy: number, sz: number): Vec3 => [
      cx + size[0] * (sx / 2 + (random() - 0.5) * rough),
      cy + size[1] * (sy / 2 + (random() - 0.5) * rough * 0.7),
      cz + size[2] * (sz / 2 + (random() - 0.5) * rough),
    ];
    const [a, c, d, e] = [p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), p(-1, 1, -1)];
    const [f, g, h, i] = [p(-1, -1, 1), p(1, -1, 1), p(1, -1, -1), p(-1, -1, -1)];
    quad([a, c, d, e], color, b.cell);
    side([f, g, c, a], color);
    side([g, h, d, c], color);
    side([h, i, e, d], color);
    side([i, f, a, e], color);
    for (const [q, r] of [
      [a, c],
      [c, d],
      [d, e],
      [e, a],
      [f, a],
      [g, c],
      [f, g],
    ] as const)
      edge(q, r);
    frame = outer;
  }

  /** Half the width of the mark at a point: it gets thin far from him. */
  const gapAt = (x: number, z: number): number =>
    GAP * clamp(1.15 - Math.abs((x - origin[0]) * CUT[0] + (z - origin[1]) * CUT[1]) / 13, 0, 1);

  /** Keeps the part of the polygons of `per` corners on one side of the cut. */
  function clip(from: number[], stride: number, per: number, s: number): number[] {
    const out: number[] = [];
    const poly: number[][] = [];
    for (let i = 0; i < from.length; i += stride * per) {
      poly.length = 0;
      for (let j = 0; j < per; j++) {
        const p = from.slice(i + j * stride, i + (j + 1) * stride);
        const q = from.slice(i + ((j + 1) % per) * stride, i + (((j + 1) % per) + 1) * stride);
        const fp = across(origin, p[0] ?? 0, p[2] ?? 0) * s - gapAt(p[0] ?? 0, p[2] ?? 0);
        const fq = across(origin, q[0] ?? 0, q[2] ?? 0) * s - gapAt(q[0] ?? 0, q[2] ?? 0);
        if (fp >= 0) poly.push(p);
        if (fp >= 0 !== fq >= 0 && (per > 2 || j === 0)) {
          const t = fp / (fp - fq);
          poly.push(p.map((x, k) => mix(x, q[k] ?? 0, t)));
        }
      }
      if (per === 2) {
        if (poly.length === 2) out.push(...(poly[0] ?? []), ...(poly[1] ?? []));
        continue;
      }
      for (let j = 2; j < poly.length; j++)
        out.push(...(poly[0] ?? []), ...(poly[j - 1] ?? []), ...(poly[j] ?? []));
    }
    return out;
  }

  /** Keeps a point out of his circle and under the top. */
  function settle(from: number[], i: number): void {
    const du = (from[i] ?? 0) - origin[0];
    const dv = (from[i + 2] ?? 0) - origin[1];
    const d = Math.hypot(du, dv);
    if (d < CLEAR) {
      const k = CLEAR / Math.max(d, 1e-3);
      from[i] = origin[0] + du * k;
      from[i + 2] = origin[1] + dv * k;
    }
    // At the cut the pieces are low, so they do not hide the mark behind them.
    const [x, z] = [from[i] ?? 0, from[i + 2] ?? 0];
    const bank = 0.03 + Math.max(0, Math.abs(across(origin, x, z)) - gapAt(x, z)) * 0.9;
    from[i + 1] = Math.min(TOP - 0.01, bank, from[i + 1] ?? 0);
  }

  // The toss of the pieces has its own numbers, so it does not change where they lie.
  const toss = createRandom(3);
  const thrown = new Vector3();
  const axis = new Vector3();
  const spin = new Quaternion();
  const mid = new Vector3();
  /** Adds the part of a piece on the side `s` of the cut. 0: a mark, which does not move. */
  function add(f: number[], l: number[], paper: boolean, s: number): void {
    if (!f.length) return;
    mid.set(0, 0, 0);
    for (let i = 0; i < f.length; i += STRIDE) {
      f[i] = (f[i] ?? 0) + CUT[0] * SLIDE * s;
      f[i + 2] = (f[i + 2] ?? 0) + CUT[1] * SLIDE * s;
      mid.x += f[i] ?? 0;
      mid.y += f[i + 1] ?? 0;
      mid.z += f[i + 2] ?? 0;
    }
    mid.multiplyScalar(STRIDE / f.length);
    const d = Math.hypot(mid.x - origin[0], mid.z - origin[1]);
    if (d < CLEAR * 0.92) return;
    // The piece starts in the air, away from the other side of the cut.
    thrown.set(
      CUT[0] * s * 1.1 + (toss() - 0.5) * 0.6,
      (paper ? 1.6 : 0.7) + toss() * 1.9,
      CUT[1] * s * 1.1 + (toss() - 0.5) * 0.6,
    );
    const turn = (toss() - 0.5) * (paper ? 5 : 2.2);
    axis.set(toss() - 0.5, (toss() - 0.5) * 0.8, toss() - 0.5).normalize();
    spin.setFromAxisAngle(axis, turn);
    const g = paper ? RINGS : ringOf(d);
    const away = (x: number, y: number, z: number, out: number[]): void => {
      w.set(x, y, z).sub(mid).applyQuaternion(spin).add(mid).add(thrown);
      if (!s) w.set(x, y, z);
      out.push(w.x - x, w.y - y, w.z - z);
    };
    for (let i = 0; i < f.length; i += STRIDE) settle(f, i);
    for (let i = 0; i < f.length; i += STRIDE * 3) {
      A.fromArray(f, i);
      B.fromArray(f, i + STRIDE);
      C.fromArray(f, i + 2 * STRIDE);
      v.subVectors(B, A).cross(w.subVectors(C, A));
      if (v.lengthSq() < 1e-10) continue;
      v.normalize();
      for (let j = i; j < i + 3 * STRIDE; j += STRIDE) {
        const [x = 0, y = 0, z = 0, r = 0, gr = 0, b = 0, tx = 0, ty = 0] = f.slice(j, j + STRIDE);
        pos.push(x, y, z);
        nor.push(v.x, v.y, v.z);
        col.push(r, gr, b);
        uvs.push(tx, ty);
        ring.push(g);
        away(x, y, z, off);
      }
    }
    for (let i = 0; i < l.length; i += 3) {
      l[i] = (l[i] ?? 0) + CUT[0] * SLIDE * s;
      l[i + 2] = (l[i + 2] ?? 0) + CUT[1] * SLIDE * s;
      settle(l, i);
      const [x = 0, y = 0, z = 0] = l.slice(i, i + 3);
      linePos.push(x, y + 0.004, z);
      lineRing.push(g);
      away(x, y, z, lineOff);
    }
  }

  /** One morph target for each ring: the way to the air for its own corners, zero for the rest. */
  function targets(geometry: BufferGeometry, way: number[], rings: number[]): void {
    geometry.morphTargetsRelative = true;
    geometry.morphAttributes.position = Array.from({ length: RINGS + 1 }, (_, g) => {
      const a = new Float32Array(way.length);
      rings.forEach((of, i) => {
        if (of !== g) return;
        for (let j = 0; j < 3; j++) a[i * 3 + j] = way[i * 3 + j] ?? 0;
      });
      return new BufferAttribute(a, 3);
    });
  }

  return {
    piece(at, make, { paper = false, mark = false } = {}) {
      frame = at;
      faces = [];
      edges = [];
      make();
      if (mark) return add(faces, edges, paper, 0);
      for (const s of [-1, 1]) add(clip(faces, STRIDE, 3, s), clip(edges, 3, 2, s), paper, s);
    },
    quad(p, color, cell) {
      quad(p, color, cell);
      for (let i = 0; i < 4; i++) edge(p[i] as Vec3, p[(i + 1) % 4] as Vec3);
    },
    tri(a, b, c, color) {
      const k = colorOf(color);
      const [x, y] = CELL.plain;
      for (const p of [a, b, c]) corner(p, k, x + 4, y + 4);
      edge(a, b);
      edge(b, c);
      edge(c, a);
    },
    box,
    beam(a, b, t, color) {
      const outer = frame;
      A.set(...a);
      B.set(...b);
      const long = A.distanceTo(B);
      spin.setFromUnitVectors(AXES[0], C.subVectors(B, A).normalize());
      frame = outer
        .clone()
        .multiply(
          new Matrix4().compose(A.clone().add(B).multiplyScalar(0.5), spin, new Vector3(1, 1, 1)),
        );
      box([long, t, t], [0, 0, 0], color);
      frame = outer;
    },
    each(visit) {
      for (let i = 0; i < pos.length; i += 9) {
        A.fromArray(pos, i);
        B.fromArray(pos, i + 3);
        C.fromArray(pos, i + 6);
        visit(A, B, C);
      }
    },
    build() {
      const solid = new BufferGeometry();
      solid.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      solid.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
      solid.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
      solid.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
      targets(solid, off, ring);
      const outlines = new BufferGeometry();
      outlines.setAttribute('position', new BufferAttribute(new Float32Array(linePos), 3));
      targets(outlines, lineOff, lineRing);
      return { solid, outlines };
    },
  };
}

// The ground.

/** The share of a ring at the distance r from him. The three shares add up to 1. */
function share(g: number, r: number): number {
  const a = ramp(r, 3, 6);
  const b = ramp(r, 7, 11);
  return g === 0 ? 1 - a : g === 1 ? a * (1 - b) : a * b;
}

/**
 * The ground to the end of the view: small facets in the room and large ones far out. It has one
 * target for each ring: the darker tone before the garden comes.
 */
function groundMesh(
  L: Layout,
  origin: FloorPoint,
  height: (u: number, v: number) => number,
  mass: (u: number, v: number) => number,
  random: Random,
): BufferGeometry {
  const B = L.bounds;
  function lines(a: number, b: number): number[] {
    const n = Math.round((b - a + 4) / 0.74);
    const mid = Array.from({ length: n + 1 }, (_, i) => a - 2 + ((b - a + 4) * i) / n);
    // No view reaches more than 25 units past the room.
    const out: number[] = [];
    for (let step = 1, x = 0; x < 25; step *= 1.6) out.push((x += step));
    return [...out.map((x) => a - 2 - x).reverse(), ...mid, ...out.map((x) => b + 2 + x)];
  }
  const us = lines(B.u0, B.u1);
  const vs = lines(B.v0, B.v1);
  const points = vs.map((v, j) =>
    us.map((u, i) => {
      const du = ((us[i + 1] ?? u) - u) * 0.5 * (random() - 0.5);
      const dv = ((vs[j + 1] ?? v) - v) * 0.5 * (random() - 0.5);
      return new Vector3(u + du, height(u + du, v + dv), v + dv);
    }),
  );
  const pos: number[] = [];
  const col: number[] = [];
  const dry = [[], [], []] as [number[], number[], number[]];
  // Two tones that change in patches: in flower, and bare. And one tone far out.
  const grown = [new Color('#e9e7df'), new Color('#f6f4ec')] as const;
  const bare = [new Color('#dedbd0'), new Color('#efece2')] as const;
  const far = new Color('#ecebe4');
  const [full, start] = [new Color(), new Color()];
  function face(a: Vector3, b: Vector3, c: Vector3): void {
    const u = (a.x + b.x + c.x) / 3;
    const v = (a.z + b.z + c.z) / 3;
    const n = clamp01(noise(u * 0.7, v * 0.7, 3) * 0.75 + random() * 0.32);
    full.lerpColors(grown[0], grown[1], n);
    start.lerpColors(bare[0], bare[1], n);
    // The ground under the piles stays bare.
    const stony = clamp01(mass(u, v) * 1.36 + (n - 0.55) * 0.4);
    full.lerp(start, stony);
    for (const p of [a, b, c]) {
      const away = ramp(Math.max(B.u0 - p.x, p.x - B.u1, B.v0 - p.z, p.z - B.v1, 0), 2, 9);
      const green = full.clone().lerp(far, away);
      const earth = start.clone().lerp(far, away);
      pos.push(p.x, p.y, p.z);
      col.push(green.r, green.g, green.b);
      const r = Math.hypot(p.x - origin[0], p.z - origin[1]);
      for (let g = 0; g < RINGS; g++) {
        const s = share(g, r);
        dry[g as 0].push((earth.r - green.r) * s, (earth.g - green.g) * s, (earth.b - green.b) * s);
      }
    }
  }
  for (let j = 0; j + 1 < vs.length; j++)
    for (let i = 0; i + 1 < us.length; i++) {
      const [a, b, c, d] = [
        points[j + 1]?.[i],
        points[j + 1]?.[i + 1],
        points[j]?.[i + 1],
        points[j]?.[i],
      ];
      if (!a || !b || !c || !d) continue;
      if ((i + j) % 2) {
        face(a, b, c);
        face(a, c, d);
      } else {
        face(a, b, d);
        face(b, c, d);
      }
    }
  const g = new BufferGeometry();
  const attribute = (list: number[]): BufferAttribute =>
    new BufferAttribute(new Float32Array(list), 3);
  g.setAttribute('position', attribute(pos));
  g.setAttribute('color', attribute(col));
  // The strokes of the pen lie flat on the floor, and they repeat after 6 units.
  const uv = new Float32Array((pos.length / 3) * 2);
  for (let i = 0; i < uv.length / 2; i++) {
    uv[i * 2] = (pos[i * 3] ?? 0) / 6;
    uv[i * 2 + 1] = -(pos[i * 3 + 2] ?? 0) / 6;
  }
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const none = attribute(new Array<number>(pos.length).fill(0));
  g.morphTargetsRelative = true;
  // Three.js needs a target of the position for each target of the color.
  g.morphAttributes.position = [none, none, none];
  g.morphAttributes.color = dry.map(attribute);
  return g;
}

/** Strokes of the pen for the open ground: small groups of lines on white. It repeats. */
function strokes(): Texture {
  const S = 1024;
  const [cv, x] = sheet(S, S);
  const r = createRandom(12);
  x.fillStyle = '#ffffff';
  x.fillRect(0, 0, S, S);
  x.strokeStyle = 'rgba(20,18,28,0.62)';
  x.lineCap = 'round';
  for (let i = 0; i < 40; i++) {
    const u = 60 + r() * (S - 220);
    const v = 40 + r() * (S - 120);
    const lines = 3 + Math.floor(r() * 5);
    const long = 40 + r() * 90;
    for (let j = 0; j < lines; j++) {
      x.lineWidth = 2 + r() * 2;
      x.beginPath();
      const from = u + j * 9 + r() * 14;
      x.moveTo(from, v + j * 9);
      x.lineTo(from + long * (0.6 + r() * 0.5), v + j * 9 + (r() - 0.5) * 6);
      x.stroke();
    }
  }
  const t = texture(cv);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** A leaf of a creeper: a small flat diamond that points along `turn`. */
interface Leaf {
  p: Vec3;
  turn: number;
  size: number;
}

/**
 * Low grass in tufts of three blades, and creepers. Its targets lay the plants of each ring back
 * into the soil.
 */
function grassMesh(
  tufts: readonly { p: Vec3; size: number }[],
  leaves: readonly Leaf[],
  origin: FloorPoint,
  random: Random,
): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const nor: number[] = [];
  const lay = [[], [], []] as [number[], number[], number[]];
  const list = ['#1a1822', '#3c5a3a', '#6d8f52'].map((c) => new Color(c));
  /** One corner. It comes out of the soil at `from`. */
  function corner([x, y, z]: Vec3, from: Vec3, g: number, c: Color, light: number): void {
    pos.push(x, y, z);
    nor.push(0, 1, 0);
    col.push(c.r * light, c.g * light, c.b * light);
    for (let k = 0; k < RINGS; k++)
      lay[k as 0].push(...(k === g ? [from[0] - x, from[1] - 0.03 - y, from[2] - z] : [0, 0, 0]));
  }
  const colorAt = (): Color => list[Math.floor(random() * list.length)] ?? new Color();
  for (const { p, size } of tufts) {
    const g = ringOf(Math.hypot(p[0] - origin[0], p[2] - origin[1]));
    for (let i = 0; i < 3; i++) {
      // The blades show their face to the viewer.
      const a = (random() - 0.5) * 2.4;
      const lean = random() * Math.PI * 2;
      const h = size * (0.6 + random() * 0.6);
      const [du, dv] = [Math.cos(a) * size * 0.13, -Math.sin(a) * size * 0.13];
      const c = colorAt();
      const u = p[0] + (random() - 0.5) * size * 0.6;
      const v = p[2] + (random() - 0.5) * size * 0.6;
      const root: Vec3 = [u, p[1], v];
      corner([u - du, p[1] - 0.01, v - dv], root, g, c, 0.62);
      corner([u + du, p[1] - 0.01, v + dv], root, g, c, 0.62);
      corner(
        [u + Math.cos(lean) * h * 0.4, p[1] + h, v + Math.sin(lean) * h * 0.4],
        root,
        g,
        c,
        1.1,
      );
    }
  }
  for (const { p, turn, size } of leaves) {
    const g = ringOf(Math.hypot(p[0] - origin[0], p[2] - origin[1]));
    const [du, dv] = [Math.sin(turn) * size, Math.cos(turn) * size];
    const c = colorAt();
    const tip: Vec3 = [p[0] + du * 2, p[1] + 0.015, p[2] + dv * 2];
    const left: Vec3 = [p[0] + du - dv * 0.62, p[1] + 0.022, p[2] + dv + du * 0.62];
    const right: Vec3 = [p[0] + du + dv * 0.62, p[1] + 0.022, p[2] + dv - du * 0.62];
    for (const q of [p, tip, right]) corner(q, p, g, c, 1);
    for (const q of [p, left, tip]) corner(q, p, g, c, 0.78);
  }
  const out = new BufferGeometry();
  const attribute = (l: number[]): BufferAttribute => new BufferAttribute(new Float32Array(l), 3);
  out.setAttribute('position', attribute(pos));
  out.setAttribute('normal', attribute(nor));
  out.setAttribute('color', attribute(col));
  out.morphTargetsRelative = true;
  out.morphAttributes.position = lay.map(attribute);
  return out;
}

// The things of the room, broken.

interface Yard {
  heap: Heap;
  L: Layout;
  origin: FloorPoint;
  survey: Survey;
  random: Random;
  between(a: number, b: number): number;
  /** The height of the ground, and the height with the pieces on it. */
  ground(u: number, v: number): number;
  top(u: number, v: number): number;
}

const WHITE = '#f1efe9';
const NAVY = '#223a78';
const CORAL = '#ee5f3b';
const METAL = '#a9adb5';

/** The body of the plane: it lies open and flat, with its two sides next to each other. */
function layHull({ heap, L, between, ground }: Yard): void {
  const { nose, yaw, tail } = L.plane;
  const R = 1.25;
  const cos = Math.cos(yaw);
  const sin = Math.sin(yaw);
  const on = (x: number, z: number): FloorPoint => [
    nose[0] + x * cos + z * sin,
    nose[1] - x * sin + z * cos,
  ];
  const FACETS = 5;

  /**
   * One sheet of the skin from x0 to x1. It arches over its middle line at z. `print`: it is a part
   * of the side with the name.
   */
  function skin(x0: number, x1: number, z: number, arc: number, print: boolean): void {
    const xm = (x0 + x1) / 2;
    const [u, v] = on(xm, z);
    const long = (x1 - x0) / 2;
    const y = Math.max(0, ground(u, v)) + (print ? 0.08 : 0);
    const frame = frameAt(
      u,
      y,
      v,
      yaw + between(-0.09, 0.09),
      (print ? 0.12 : 0) + between(-0.04, 0.04),
      between(-0.05, 0.05),
    );
    const edge = (): number[] => Array.from({ length: FACETS + 1 }, () => between(-1, 1) * 0.03);
    const e0 = edge();
    const e1 = edge();
    const at = (j: number, end: 0 | 1, y1?: number): Vec3 => {
      const a = mix(-arc, arc, j / FACETS);
      return [
        end ? long + (e1[j] ?? 0) : -long + (e0[j] ?? 0),
        y1 ?? R * (Math.cos(a) - Math.cos(arc)) * 0.6 + 0.05,
        R * Math.sin(a),
      ];
    };
    heap.piece(frame, () => {
      const s = PRINT.w / tail;
      for (let j = 0; j < FACETS; j++) {
        const t0 = (j / FACETS) * CELL.hull[3];
        const cell: Cell | undefined = print
          ? [x0 * s, t0, (x1 - x0) * s, CELL.hull[3] / FACETS]
          : undefined;
        heap.quad([at(j + 1, 0), at(j + 1, 1), at(j, 1), at(j, 0)], WHITE, cell);
        // The torn ends show the frame below the skin.
        heap.quad([at(j, 0, -0.08), at(j + 1, 0, -0.08), at(j + 1, 0), at(j, 0)], METAL);
        heap.quad([at(j + 1, 1, -0.08), at(j, 1, -0.08), at(j, 1), at(j + 1, 1)], METAL);
      }
      heap.quad(
        [at(FACETS, 0, -0.08), at(FACETS, 1, -0.08), at(FACETS, 1), at(FACETS, 0)],
        '#8b909b',
      );
      heap.quad([at(0, 1, -0.08), at(0, 0, -0.08), at(0, 0), at(0, 1)], '#8b909b');
      if (!print)
        for (const x of [-0.45, 0.45])
          heap.box(
            [0.03, 0.02, 1.3],
            [x * long * 2, R * (1 - Math.cos(arc)) * 0.6 + 0.05, 0],
            METAL,
          );
    });
    // A rib sticks out of the torn end.
    heap.piece(frame, () => {
      for (const x of [long + 0.14, -long - 0.1]) {
        const p = Array.from({ length: 5 }, (_, i): Vec3 => {
          const a = mix(-arc, arc, i / 4) * 1.02;
          return [
            x + (i % 2) * 0.03,
            R * (Math.cos(a) - Math.cos(arc)) * 0.6 + 0.02,
            R * Math.sin(a),
          ];
        });
        for (let i = 0; i < 4; i++) heap.beam(p[i] as Vec3, p[i + 1] as Vec3, 0.05, METAL);
      }
    });
  }

  // The side with the name, toward the viewer, and the other side behind it.
  const rows = [
    { z: 0.72, arc: 0.72, print: true, from: 1.7 },
    { z: -0.84, arc: 0.56, print: false, from: 1.35 },
  ];
  for (const row of rows) {
    let x = row.from;
    while (x < tail - 0.5) {
      let next = x + between(1.35, 2.1);
      if (tail - next < 0.8) next = tail;
      skin(x + 0.07, next - 0.07, row.z + between(-0.1, 0.1), row.arc, row.print);
      x = next + between(0, 0.1);
    }
  }

  // The nose: a cone that is pressed flat, with the dark windows of the cockpit.
  const nosePoint = on(0, 0);
  const rings = [
    [0.02, 0.1],
    [0.22, 0.5],
    [0.66, 0.9],
    [1.12, 1.12],
    [1.5, 1.2],
  ] as const;
  heap.piece(frameAt(nosePoint[0], 0, nosePoint[1], yaw), () => {
    const SIDES = 8;
    const p = rings.map(([x, r], i) =>
      Array.from({ length: SIDES + 1 }, (_, k): Vec3 => {
        const a = mix(Math.PI, 0, k / SIDES);
        const dent = i > 0 ? between(0.92, 1.06) : 1;
        return [x + between(-0.04, 0.04), r * Math.sin(a) * 0.33 * dent, r * Math.cos(a)];
      }),
    );
    for (let i = 0; i + 1 < rings.length; i++)
      for (let k = 0; k < SIDES; k++) {
        const window = i === 2 && k > 0 && k < SIDES - 1;
        const [a, b, c, d] = [p[i]?.[k + 1], p[i + 1]?.[k + 1], p[i + 1]?.[k], p[i]?.[k]];
        if (a && b && c && d) heap.quad([a, b, c, d], window ? '#1d2947' : i ? WHITE : '#c9ccd2');
      }
  });

  // Seats and bags that fell out of the body, on the side of the viewer.
  const out = (n: number, make: (i: number) => void): void => {
    for (let i = 0; i < n; i++) {
      const [u, v] = on(between(2, tail - 0.4), between(1.5, 2.15));
      const y = ground(u, v);
      const tilt = between(-0.3, 0.3);
      heap.piece(frameAt(u, y, v, between(0, 6), tilt, between(-0.25, 0.25)), () => make(i));
    }
  };
  out(7, (i) => {
    const c = i % 3 ? '#2f56b0' : '#3f69c8';
    heap.box([0.34, 0.12, 0.32], [0, 0.08, 0], c);
    heap.box([0.34, 0.1, 0.36], [0, 0.09, -0.32], c, { rot: [0.2, 0, 0] });
    heap.box([0.2, 0.05, 0.1], [0, 0.17, -0.42], '#f4efe2');
  });
  const bags = ['#ee5f3b', '#1f8f86', '#f0b429', '#6d4c9e'];
  out(7, (i) => {
    heap.box([0.36, 0.16, 0.26], [0, 0.09, 0], bags[i % 4] ?? CORAL);
    heap.box([0.05, 0.17, 0.27], [0.09, 0.09, 0], '#f4efe2');
  });

  // The slide: no air is left in it.
  const [du, dv] = on(2.63, 1.35);
  const [fu, fv] = L.slideFoot;
  const turn = Math.atan2(fu - du, fv - dv);
  const reach = Math.hypot(fu - du, fv - dv) + 0.75;
  const STEPS = 8;
  heap.piece(frameAt(du, ground(du, dv) * 0.5, dv, turn), () => {
    const y = (i: number): number => 0.07 + 0.05 * Math.sin(i * 1.9);
    const x = (i: number): number => 0.09 * Math.sin(i * 1.1);
    for (let i = 0; i < STEPS; i++) {
      const [z0, z1] = [(i / STEPS) * reach, ((i + 1) / STEPS) * reach];
      heap.quad(
        [
          [x(i + 1) - 0.42, y(i + 1), z1],
          [x(i + 1) + 0.42, y(i + 1), z1],
          [x(i) + 0.42, y(i), z0],
          [x(i) - 0.42, y(i), z0],
        ],
        '#ffc629',
      );
      for (const s of [-1, 1])
        heap.beam(
          [x(i) + s * 0.45, y(i) + 0.02, z0],
          [x(i + 1) + s * 0.45, y(i + 1) + 0.02, z1],
          i % 2 ? 0.14 : 0.18,
          i % 2 ? '#e3a512' : '#f4b71c',
        );
      if (i % 3 === 1)
        for (const s of [-1, 1])
          heap.quad(
            [
              [x(i) + (s < 0 ? -0.27 : 0), y(i) + (s < 0 ? 0.03 : 0.04), (s < 0 ? z0 : z1) + 0.12],
              [x(i) + (s < 0 ? 0 : 0.27), y(i) + (s < 0 ? 0.04 : 0.03), (s < 0 ? z1 : z0) + 0.12],
              [x(i) + (s < 0 ? 0 : 0.27), y(i) + 0.04, (s < 0 ? z1 : z0) - 0.04],
              [x(i) + (s < 0 ? -0.27 : 0), y(i) + 0.04, (s < 0 ? z0 : z1) - 0.04],
            ],
            CORAL,
          );
    }
  });

  // The engine on its back, with its fan.
  const [eu, , ev] = engineSpot(L);
  heap.piece(frameAt(eu, Math.max(0, ground(eu, ev) * 0.4), ev, 0.3, 0.1, -0.06), () => {
    const N = 12;
    const p = (i: number, r: number, y: number): Vec3 => {
      const a = (-i / N) * Math.PI * 2;
      return [Math.cos(a) * r, y, Math.sin(a) * r];
    };
    for (let i = 0; i < N; i++) {
      const [y, r0] = [i % 5 === 3 ? 0.24 : 0.34, 0.78];
      heap.quad(
        [p(i, 0.95, 0), p(i + 1, 0.95, 0), p(i + 1, 0.9, y - 0.13), p(i, 0.9, y - 0.13)],
        WHITE,
      );
      heap.quad(
        [p(i, 0.9, y - 0.13), p(i + 1, 0.9, y - 0.13), p(i + 1, 0.87, y), p(i, 0.87, y)],
        NAVY,
      );
      heap.quad([p(i, 0.87, y), p(i + 1, 0.87, y), p(i + 1, r0, y), p(i, r0, y)], '#dfe2e6');
      heap.quad([p(i + 1, r0, 0.02), p(i, r0, 0.02), p(i, r0, y), p(i + 1, r0, y)], '#6d7380');
      heap.tri([0, 0.06, 0], p(i, r0, 0.06), p(i + 1, r0, 0.06), '#23262e');
      if (i !== 4 && i !== 9)
        heap.quad(
          [p(i, 0.16, 0.14), p(i, r0, 0.12), p(i + 0.62, r0, 0.2), p(i + 0.7, 0.16, 0.18)],
          METAL,
        );
      heap.tri([0, 0.3, 0], p(i, 0.2, 0.14), p(i + 1, 0.2, 0.14), i % 3 ? '#f1efe9' : CORAL);
    }
  });
}

/** The walls: their stumps stay in the ground, and the rest lies flat. */
function layWalls({ heap, L, random, between, ground }: Yard): void {
  const B = L.bounds;
  const glassEnd = B.u1 * 0.3;
  const stump = (u: number, v: number, along: boolean, color: string): void => {
    const h = between(0.1, 0.42);
    const size: Vec3 = along ? [0.54, h, 0.16] : [0.16, h, 0.54];
    heap.piece(frameAt(u, h / 2 - 0.02, v), () =>
      heap.box(size, [0, 0, 0], color, { rough: 0.16 }),
    );
  };
  for (let u = B.u0; u <= B.u1; u += 0.56) {
    if (random() < 0.8) stump(u, B.v0, true, u < glassEnd ? '#cbbfae' : '#7b7f88');
    if (random() < 0.45) stump(u, B.v1, true, '#b5a998');
  }
  for (let v = B.v0 + 0.5; v < B.v1; v += 0.56) {
    if (random() < 0.7) stump(B.u0, v, false, '#cbbfae');
    if (random() < 0.7) stump(B.u1, v, false, '#878b93');
  }
  // The back wall fell away from the viewer: window frames on the left, concrete on the right.
  for (let u = B.u0 + 0.9; u < B.u1; u += 1.95) {
    const v = B.v0 - between(1.15, 1.5);
    const y = ground(u, v);
    const frame = frameAt(u, y + 0.03, v, between(-0.1, 0.1), 0, between(-0.03, 0.03));
    if (u < glassEnd - 0.4) {
      heap.piece(frame, () => {
        const bar = '#22252b';
        for (const x of [-0.85, 0, 0.85])
          heap.box([0.07, 0.07, 1.7], [x, 0.03, 0], bar, { rot: [0, between(-0.05, 0.05), 0] });
        for (const z of [-0.8, -0.1, 0.8])
          heap.box([1.76, 0.06, 0.07], [0, 0.03, z], bar, { rot: [0, between(-0.03, 0.03), 0] });
        // Glass that stayed in the corners of the frame.
        for (let i = 0; i < 6; i++) {
          const [x, z] = [i % 2 ? -0.82 : 0.03, i < 2 ? -0.76 : i < 4 ? -0.06 : 0.1];
          const [w, d] = [between(0.35, 0.78), between(0.25, 0.6)];
          heap.tri([x, 0.05, z], [x, 0.05, z + d], [x + w, 0.05, z], i % 3 ? '#86a9c9' : '#a9c6dd');
        }
        heap.box([1.8, 0.1, 0.26], [0, 0.04, 1.02], '#cbbfae', { rough: 0.1 });
      });
    } else slab(u, v, 1.8, 1.9, '#7b7f88', frame);
  }
  /** A flat part of a wall, broken in three. */
  function slab(u: number, v: number, w: number, d: number, color: string, at?: Matrix4): void {
    const frame = at ?? frameAt(u, ground(u, v) + 0.04, v, between(-0.15, 0.15), 0, 0);
    const split = between(-0.2, 0.25) * w;
    for (const [x0, x1, z0, z1] of [
      [-w / 2, split - 0.04, -d / 2, d / 2],
      [split + 0.04, w / 2, -d / 2, -0.06],
      [split + 0.04, w / 2, 0.06, d / 2],
    ] as const)
      heap.piece(frame, () =>
        heap.box([x1 - x0, 0.11, z1 - z0], [(x0 + x1) / 2, 0, (z0 + z1) / 2], color, {
          rough: 0.09,
          rot: [between(-0.06, 0.06), between(-0.06, 0.06), between(-0.05, 0.05)],
        }),
      );
  }
  for (let v = B.v0 + 1.1; v < B.v1 - 0.8; v += 2.1) {
    if (random() < 0.8) slab(B.u0 - 0.75, v, 1.3, 1.8, '#cbbfae');
    if (random() < 0.8) slab(B.u1 + 0.75, v, 1.3, 1.8, '#878b93');
  }
  // The signs of the rooms, and the departures board on its back.
  const signs: readonly [number, number, Cell][] = [
    [mix(B.u0, B.u1, 0.13), B.v0 + 0.75, CELL.lab],
    [mix(B.u0, B.u1, 0.52), B.v0 + 0.55, CELL.fill],
    [mix(B.u0, B.u1, 0.72), B.v0 - 2.6, CELL.vault],
  ];
  for (const [u, v, cell] of signs)
    heap.piece(frameAt(u, ground(u, v) + 0.16, v, between(-0.3, 0.3), 0.12, 0.05), () =>
      heap.box([1.5, 0.06, 0.26], [0, 0, 0], '#2a2f3a', { cell }),
    );
  const { u, w, h } = L.board;
  const v = B.v0 + 0.5;
  const crack = 0.62;
  const [x, y, cw, ch] = CELL.board;
  for (const [s, part, cell] of [
    [-1, crack, [x, y, cw * crack, ch]],
    [1, 1 - crack, [x + cw * crack, y, cw * (1 - crack), ch]],
  ] as const) {
    const mid = u + (s < 0 ? -(w * (1 - crack)) / 2 : (w * crack) / 2) + s * 0.06;
    heap.piece(
      frameAt(mid, ground(u, v) + 0.16, v + s * 0.07, -0.05 + s * 0.05, 0.16, s * 0.045),
      () => {
        heap.box([w * part + 0.1, 0.06, h + 0.12], [0, -0.03, 0], '#3c424d');
        heap.box([w * part, 0.03, h], [0, 0.02, 0], '#141a26', { cell });
      },
    );
  }
}

/** The floor: plates in the color of the room that they come from. Between them the soil shows. */
function layFloor({ heap, L, random, between, ground, survey }: Yard): void {
  const B = L.bounds;
  const S = 0.62;
  for (let v = B.v0 + S / 2; v < B.v1; v += S)
    for (let u = B.u0 + S / 2; u < B.u1; u += S) {
      const color = survey.floor(u, v);
      const keep = 0.4 + (noise(u * 0.55, v * 0.55, 41) - 0.5) * 1.1;
      if (!color || random() > keep) continue;
      const e = S * 0.8;
      const y = ground(u, v);
      const rx = Math.atan2(ground(u, v + e) - ground(u, v - e), 2 * e);
      const rz = Math.atan2(ground(u + e, v) - ground(u - e, v), 2 * e);
      const tilt = random() < 0.14 ? 0.3 : 0.05;
      const frame = frameAt(
        u + between(-0.04, 0.04),
        y + 0.012 + tilt * 0.12,
        v + between(-0.04, 0.04),
        between(-0.1, 0.1),
        -rx + between(-tilt, tilt),
        rz + between(-tilt, tilt),
      );
      const wood = stuffOf(color) === 'wood';
      heap.piece(frame, () => {
        if (wood)
          for (const z of [-0.2, 0, 0.2]) {
            if (random() < 0.2) continue;
            heap.box([S * between(0.8, 1.25), 0.05, 0.18], [between(-0.1, 0.1), 0, z], color, {
              rough: 0.08,
            });
          }
        else {
          const w = S * between(0.72, 0.97);
          heap.box([w, 0.05, S * between(0.72, 0.97)], [0, 0, 0], color, { rough: 0.14 });
        }
      });
    }
}

/** The desks and the screens: their places come from the wood and the dark things of the room. */
function layDesks({ heap, L, between, ground, survey }: Yard): void {
  /** Not on the hull. */
  const away = (u: number, v: number): boolean => {
    const [x, z] = onPlane(L, u, v);
    return x < -0.4 || x > L.plane.tail + 0.4 || z < -1.8 || z > 1.7;
  };
  for (const [u, v] of survey.spots('wood', 1.7, 7)) {
    if (!away(u, v)) continue;
    const y = ground(u, v) + 0.1;
    const turn = between(-0.6, 0.6);
    for (const s of [-1, 1])
      heap.piece(frameAt(u + s * 0.4, y, v + s * 0.05, turn + s * 0.1, 0.05, s * 0.2), () => {
        heap.box([0.74, 0.07, 0.62], [0, 0, 0], '#7a4d33', { rough: 0.05 });
        heap.box([0.07, 0.06, 0.66], [s * 0.2, 0.05, 0], '#5a3825');
        if (s > 0) {
          heap.box([0.36, 0.16, 0.3], [0.45, -0.02, 0.42], '#6e4630', { rot: [0, 0.5, 0] });
          heap.box([0.12, 0.02, 0.03], [0.5, 0.06, 0.5], '#c9a227', { rot: [0, 0.5, 0] });
        }
      });
  }
  survey.spots('dark', 1.5, 9).forEach(([u, v], i) => {
    if (!away(u, v)) return;
    const cell = i % 2 ? CELL.oops : CELL.chart;
    heap.piece(
      frameAt(u, ground(u, v) + 0.16, v, between(-0.5, 0.5), 0.28, between(-0.1, 0.1)),
      () => {
        heap.box([0.66, 0.06, 0.46], [0, 0, 0], '#17191d');
        heap.box([0.58, 0.02, 0.38], [0, 0.035, 0], '#17191d', { cell });
        heap.beam([-0.2, 0.05, -0.17], [0.12, 0.05, 0.05], 0.014, '#dfe8f2');
        heap.beam([0.12, 0.05, 0.05], [0.26, 0.05, 0.16], 0.014, '#dfe8f2');
      },
    );
    // The keys of its keyboard lie in front of it.
    heap.piece(frameAt(u + 0.1, ground(u, v) + 0.05, v + 0.5, between(-0.4, 0.4)), () => {
      heap.box([0.5, 0.04, 0.18], [0, 0, 0], '#3a3f46');
      for (let k = 0; k < 3; k++)
        heap.box([0.44, 0.02, 0.04], [0, 0.025, -0.055 + k * 0.055], '#cfd2d8');
    });
  });
}

/** Loose pieces of all that stood here. The color says what the piece is. */
function layChunks({ heap, L, random, between, ground, survey }: Yard): void {
  const B = L.bounds;
  let left = 200;
  for (let tries = 0; tries < 2800 && left > 0; tries++) {
    const u = between(B.u0 - 0.2, B.u1 + 0.2);
    const v = between(B.v0 - 0.2, B.v1 + 0.2);
    const color = survey.thing(u, v);
    const mass = survey.mass(u, v);
    if (!color || random() > 0.25 + mass) continue;
    left--;
    // It fell a little away from its place.
    const x = u + between(-0.45, 0.45);
    const z = v + between(-0.45, 0.45);
    const y = ground(x, z) + between(0, 0.12) * (0.4 + mass);
    const frame = frameAt(x, y, z, between(0, 6.3), between(-0.3, 0.3), between(-0.3, 0.3));
    const big = 0.75 + random() ** 3 * 1.1;
    heap.piece(frame, () => {
      switch (stuffOf(color)) {
        case 'wood':
          heap.box([between(0.4, 0.85), 0.05, between(0.09, 0.17)], [0, 0.03, 0], color, {
            rough: 0.1,
          });
          break;
        case 'dark':
          heap.box([between(0.2, 0.36), 0.05, between(0.14, 0.26)], [0, 0.03, 0], color, {
            rough: 0.12,
          });
          break;
        case 'pale':
          heap.box([0.36 * big, 0.04, 0.26 * big], [0, 0.03, 0], color, { rough: 0.3 });
          break;
        case 'leaf':
          for (let i = 0; i < 3; i++)
            heap.box([0.3, 0.03, 0.1], [0, 0.04 + i * 0.02, 0], color, { rot: [0, i * 1.1, 0.25] });
          break;
        case 'bright':
          heap.box([0.2 * big, 0.14 * big, 0.17 * big], [0, 0.05, 0], color, { rough: 0.08 });
          break;
        default:
          heap.box([0.27 * big, 0.17 * big, 0.23 * big], [0, 0.05, 0], color, { rough: 0.32 });
      }
    });
  }
  // Pipes and steel bars that stick out of the piles.
  for (let i = 0; i < 22; i++) {
    const u = between(B.u0, B.u1);
    const v = between(B.v0, B.v1);
    if (survey.mass(u, v) < 0.18) continue;
    heap.piece(frameAt(u, ground(u, v) + 0.02, v, between(0, 6.3)), () => {
      const c = i % 2 ? '#8a5a40' : '#8a8f98';
      heap.beam([0, 0, 0], [0.42, 0.14, 0], 0.04, c);
      heap.beam([0.42, 0.14, 0], [0.62, between(0.2, 0.34), 0.12], 0.04, c);
    });
  }
}

/** Paper on top of all, and some of it out in the grass. */
function layPaper({ heap, L, random, top }: Yard): void {
  const B = L.bounds;
  for (let i = 0; i < 150; i++) {
    const a = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * 1.16;
    const u = mix(B.u0, B.u1, 0.5 + (Math.cos(a) * r) / 2);
    const v = mix(B.v0, B.v1, 0.5 + (Math.sin(a) * r) / 2);
    const s = 0.8 + random() * 0.45;
    const [w, d] = [0.12 * s, 0.155 * s];
    const y = top(u, v) + 0.025;
    const bend = random() * 0.05;
    const paper = random() < 0.12 ? '#e9c46a' : '#ffffff';
    heap.piece(
      frameAt(u, y, v, random() * 6.3, (random() - 0.5) * 0.3, (random() - 0.5) * 0.3),
      () => {
        const p: Points = [
          [-w, bend, d],
          [w, 0, d],
          [w, bend, -d],
          [-w, 0, -d],
        ];
        heap.quad(p, paper, paper === '#ffffff' && i % 2 ? CELL.paper : undefined);
      },
      { paper: true },
    );
  }
}

/** The places for the garden: thick near him and along the piles, thin far out. */
function bedsOf({ L, origin, random, between, top, survey }: Yard): Bed[] {
  const B = L.bounds;
  const beds: Bed[] = [];
  const reach = Math.max(
    Math.hypot(B.u0 - origin[0], B.v1 - origin[1]),
    Math.hypot(B.u1 - origin[0], B.v1 - origin[1]),
  );
  function put(u: number, v: number, r: number): void {
    const d = Math.hypot(u - origin[0], v - origin[1]);
    if (d < CLEAR + r * 0.9) return;
    // Not in the cut, and not on the name of the plane.
    if (Math.abs(across(origin, u, v)) < 0.12 + r * 0.6) return;
    const [x, z] = onPlane(L, u, v);
    if (x > 3.2 && x < L.plane.tail && z > -0.15 && z < 0.95 && random() < 0.93) return;
    for (const b of beds) if (Math.hypot(u - b.p[0], v - b.p[2]) < (r + b.r) * 0.62) return;
    // A patch lies on one surface, so it gets small where the rubble is steep.
    const y = top(u, v);
    let steep = 0;
    for (let i = 0; i < 6; i++) {
      const a = i * 1.05;
      steep = Math.max(steep, Math.abs(top(u + Math.cos(a) * r, v + Math.sin(a) * r) - y));
    }
    const size = steep > 0.14 ? Math.max(0.14, r * 0.6) : r;
    beds.push({ p: [u, y, v], r: size, at: 0.7 * clamp01((d - 1) / reach) ** 0.85 });
  }
  const fill = (n: number, spot: () => void): void => {
    const end = beds.length + n;
    for (let tries = 0; tries < n * 25 && beds.length < end; tries++) spot();
  };
  fill(78, () => {
    const a = random() * Math.PI * 2;
    const d = 1.25 + random() ** 1.5 * 2.9;
    const u = origin[0] + Math.cos(a) * d;
    const v = origin[1] + Math.sin(a) * d;
    if (u > B.u0 - 1.5 && u < B.u1 + 1.5) put(u, v, between(0.18, 0.38));
  });
  fill(96, () => {
    const u = between(B.u0, B.u1);
    const v = between(B.v0, B.v1);
    if (survey.mass(u, v) > 0.16) put(u, v, between(0.18, 0.4));
  });
  fill(42, () => put(between(B.u0, B.u1), between(B.v0, B.v1), between(0.22, 0.44)));
  fill(34, () => {
    const u = between(B.u0 - 3, B.u1 + 3);
    const v = between(B.v0 - 4, B.v1 + 3);
    if (u < B.u0 || u > B.u1 || v < B.v0 || v > B.v1) put(u, v, between(0.3, 0.5));
  });
  return beds;
}

/** The grass and the creepers, on all that lies there. */
function plant({ L, origin, random, ground, top }: Yard): BufferGeometry {
  const B = L.bounds;
  const tufts: { p: Vec3; size: number }[] = [];
  for (let tries = 0; tries < 3360 && tufts.length < 560; tries++) {
    const u = mix(B.u0 - 3.5, B.u1 + 3.5, random());
    const v = mix(B.v0 - 4.3, B.v1 + 4, random());
    if (Math.hypot(u - origin[0], v - origin[1]) < CLEAR) continue;
    const y = top(u, v);
    // Most grass grows in the open soil, and some of it on the rubble.
    if (y > ground(u, v) + 0.03 && random() < 0.8) continue;
    if (noise(u * 0.8, v * 0.8, 21) < random() * 0.8) continue;
    tufts.push({ p: [u, y, v], size: 0.25 * (0.6 + random() * 0.8) });
  }
  const leaves: Leaf[] = [];
  for (let i = 0; i < 26; i++) {
    let u = mix(B.u0 - 0.5, B.u1 + 0.5, random());
    let v = mix(B.v0 - 1.5, B.v1 + 0.3, random());
    let turn = random() * 6.3;
    for (let n = 0; n < 30; n++) {
      turn += (random() - 0.5) * 0.7;
      u += Math.sin(turn) * 0.1;
      v += Math.cos(turn) * 0.1;
      if (Math.hypot(u - origin[0], v - origin[1]) < CLEAR + 0.2) break;
      leaves.push({
        p: [u, top(u, v) + 0.012, v],
        turn: turn + (n % 2 ? 0.95 : -0.95) + (random() - 0.5) * 0.4,
        size: 0.045 + random() ** 2 * 0.075,
      });
    }
  }
  return grassMesh(tufts, leaves, origin, random);
}

// The stroke.

/** The mark of the stroke in the ground: two long black points that start at his circle. */
function layScar({ heap, origin }: Yard): void {
  const [du, dv] = CUT;
  const steps = 14;
  for (const s of [-1, 1])
    for (let i = 0; i < steps; i++) {
      const at = (j: number, side: number): Vec3 => {
        const r = CLEAR + 0.02 + (j / steps) * 13;
        const w = GAP * clamp01(1.15 - r / 14) * (j === 0 ? 0.3 : 1) * side;
        return [origin[0] + du * r * s - dv * w, 0.012, origin[1] + dv * r * s + du * w];
      };
      heap.piece(
        frameAt(0, 0, 0),
        () => heap.quad([at(i, s), at(i + 1, s), at(i + 1, -s), at(i, -s)], INK),
        { mark: true },
      );
    }
}

/** The stroke of the blade across the whole view, and the white flash that follows it. */
function slash(origin: FloorPoint): { root: Group; play(s: number): void } {
  const HALF = 34;
  const lens = (thick: number, color: string): Mesh => {
    const g = new BufferGeometry();
    const p: number[] = [];
    const N = 24;
    const y = (i: number): number => thick * Math.sin((i / N) * Math.PI) ** 0.6;
    for (let i = 0; i < N; i++) {
      const [x0, x1, y0, y1] = [i / N, (i + 1) / N, y(i), y(i + 1)];
      p.push(x0, -y0, 0, x1, -y1, 0, x1, y1, 0, x0, -y0, 0, x1, y1, 0, x0, y0, 0);
    }
    g.setAttribute('position', new BufferAttribute(new Float32Array(p), 3));
    return new Mesh(g, over(color));
  };
  // It lies over the whole picture, so it goes last and does not look at the depth.
  const over = (color: string): MeshBasicMaterial =>
    new MeshBasicMaterial({
      color,
      transparent: true,
      depthTest: false,
      depthWrite: false,
      side: DoubleSide,
    });
  const root = new Group();
  root.position.set(origin[0], 0.55, origin[1]);
  root.rotation.set(-EL, 0, 0);
  const page = new Mesh(new BufferGeometry(), over(PAGE));
  page.geometry.setAttribute(
    'position',
    new BufferAttribute(
      new Float32Array([-60, -60, 0, 60, -60, 0, 60, 60, 0, -60, -60, 0, 60, 60, 0, -60, 60, 0]),
      3,
    ),
  );
  const rim = lens(0.24, '#ffffff');
  const line = lens(0.15, INK);
  [page, rim, line].forEach((m, i) => {
    m.renderOrder = 40 + i;
    m.frustumCulled = false;
    root.add(m);
    if (i) m.rotation.z = STROKE;
  });
  // The line starts at its far left end.
  for (const m of [rim, line])
    m.position.set(-HALF * Math.cos(STROKE), -HALF * Math.sin(STROKE), 0);
  root.visible = false;
  return {
    root,
    play(s) {
      root.visible = s > 0 && s < 0.5;
      if (!root.visible) return;
      const drawn = Math.max(0.001, mix(0.3, 1, ease(s / 0.16)));
      const thick = 1 + 1.6 * ramp(s, 0.16, 0.28);
      const out = Math.max(0.001, 1 - ramp(s, 0.32, 0.46));
      rim.scale.set(2 * HALF * drawn, thick * out, 1);
      line.scale.set(2 * HALF * drawn, thick * out, 1);
      page.visible = s >= 0.24;
      page.material.opacity = 1 - ramp(s, 0.3, 0.48);
    },
  };
}

// The whole.

/**
 * Builds the ruin of a room. All of `live` must stand at its place, because the build reads it.
 * The numbers have a fixed seed, so the ruin is the same on each load.
 */
export function* buildRuin({ layout: L, live, origin }: RuinContext): Steps<Ruin> {
  // With these numbers most of the name on the plane stays clear of the cut and the pieces.
  const random = createRandom(L.name === 'wide' ? 47 : 141);
  const survey = surveyOf(L, live);
  yield;
  const B = L.bounds;

  /** The shape of the ground: low piles where things stood, and small bumps in the open. */
  function rise(u: number, v: number): number {
    const d = Math.hypot(u - origin[0], v - origin[1]);
    const out = Math.max(B.u0 - u, u - B.u1, B.v0 - v, v - B.v1, 0);
    const y =
      survey.mass(u, v) * 0.24 + noise(u * 0.9, v * 0.9, 5) * mix(0.04, 0.22, ramp(out, 0.5, 4));
    // It is flat along the cut and around him.
    const flat = ramp(Math.abs(across(origin, u, v)), 0.35, 1.1);
    return y * flat * ramp(d, CLEAR + 0.35, CLEAR + 1.2) - 0.012;
  }
  const land = groundMesh(L, origin, rise, survey.mass, random);

  // The heights that the pieces and the beds stand on.
  const grid = gridOf(L, 0.125, 4.5);
  const base = new Float32Array(grid.nu * grid.nv);
  const P = land.getAttribute('position');
  const [a, b, d] = [new Vector3(), new Vector3(), new Vector3()];
  for (let i = 0; i < P.count; i += 3)
    raster(
      grid,
      a.fromBufferAttribute(P, i),
      b.fromBufferAttribute(P, i + 1),
      d.fromBufferAttribute(P, i + 2),
      (cell, y) => (base[cell] = y),
    );
  yield;
  const high = base.slice();
  const heap = heapOf(origin, random);
  const yard: Yard = {
    heap,
    L,
    origin,
    survey,
    random,
    between: (from, to) => mix(from, to, random()),
    ground: (u, v) => base[cellOf(grid, u, v)] ?? 0,
    top: (u, v) => high[cellOf(grid, u, v)] ?? 0,
  };
  layFloor(yard);
  layWalls(yard);
  yield;
  layHull(yard);
  layDesks(yard);
  layChunks(yard);
  yield;
  // The paper and the plants lie on top of the pieces.
  heap.each((x, y, z) =>
    raster(grid, x, y, z, (cell, h) => (high[cell] = Math.max(high[cell] ?? 0, h))),
  );
  layPaper(yard);
  layScar(yard);
  const beds = bedsOf(yard);
  yield;

  // The meshes.
  const root = new Group();
  const body = new Group();
  const ground = new Mesh(land, new MeshLambertMaterial({ vertexColors: true, map: strokes() }));
  const { solid, outlines } = heap.build();
  yield;
  const pieces = new Mesh(
    solid,
    new MeshLambertMaterial({ vertexColors: true, map: prints(L.plane.tail), side: DoubleSide }),
  );
  pieces.castShadow = true;
  const lines = new LineSegments(outlines, new LineBasicMaterial({ color: INK }));
  const grass = new Mesh(
    plant(yard),
    new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }),
  );
  ground.receiveShadow = pieces.receiveShadow = grass.receiveShadow = true;
  for (const mesh of [ground, pieces, lines, grass]) mesh.frustumCulled = false;
  yield;
  const garden = buildGarden(beds);
  yield;
  body.add(ground, pieces, lines, grass, garden.root);
  body.visible = false;
  const stroke = slash(origin);
  // The light stays in the scene with no strength while the room stands. So the count of the lights
  // never changes, and no shader compiles again.
  const light = new HemisphereLight('#e6efff', '#d5d8de', 0);
  root.add(body, light, stroke.root);

  const bare = ground.morphTargetInfluences ?? [];
  const low = grass.morphTargetInfluences ?? [];
  const faces = pieces.morphTargetInfluences ?? [];
  const edges = lines.morphTargetInfluences ?? [];
  const shown = live.map((part) => part.visible);

  return {
    root,
    get flat() {
      return body.visible;
    },
    pose(k, t) {
      const s = k * MALEDICTION_SECONDS;
      const gone = s >= GONE;
      for (let i = 0; i < live.length; i++) {
        const part = live[i];
        if (part) part.visible = !gone && shown[i] === true;
      }
      body.visible = gone;
      stroke.play(s);
      const grown = clamp01((s - STILL) / (MALEDICTION_SECONDS - STILL));
      light.intensity =
        1.35 * (0.45 * ramp(s, GONE * 0.6, GONE + 0.2) + 0.55 * smooth(grown * 1.6));
      if (!gone) return;
      // The pieces fall, the nearest first. The paper needs more time.
      faces[RINGS] = edges[RINGS] = 1 - ease((s - 0.34) / 2.6);
      for (let g = 0; g < RINGS; g++) {
        const x = clamp01((s - 0.34) / (0.4 + g * 0.1));
        faces[g] = edges[g] = 1 - x * x;
        // The growth goes out from him, and the flowers follow it.
        bare[g] = 1 - smooth((grown - g * 0.16) / 0.42);
        low[g] = 1 - smooth((grown - 0.04 - g * 0.17) / 0.4);
      }
      grass.visible = garden.root.visible = grown > 0;
      if (grown > 0) garden.pose(grown, t);
    },
  };
}
