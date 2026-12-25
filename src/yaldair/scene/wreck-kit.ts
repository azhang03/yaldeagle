// The tools that the crash set and the plane share: the palette, the materials, the small canvas
// textures, the light pools, the merge, and the drop of a toppled piece onto the floor.
import {
  AdditiveBlending,
  Box3,
  type BufferGeometry,
  DoubleSide,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  RepeatWrapping,
  type Texture,
} from 'three';
import { type Kit, type Paint, kit, painter, texture } from '../../lib/box-kit';
import { mergeParts, type Part } from '../../lib/fuse';
import { createRandom } from '../../lib/rng';

// Materials. A color that starts with '*' glows (it is not lit). A color that starts with
// '~' is glass. All other colors are lit, through one shared painter.
const lit = painter();
const glowMats = new Map<string, MeshBasicMaterial>();
const glassMats = new Map<string, MeshLambertMaterial>();
function paintFn(c: string, map?: Texture | null): Material {
  if (c[0] === '*') {
    const key = c + (map ? map.uuid : '');
    let m = glowMats.get(key);
    if (!m) {
      m = new MeshBasicMaterial({ color: c.slice(1), map: map ?? null });
      glowMats.set(key, m);
    }
    return m;
  }
  if (c[0] === '~') {
    let m = glassMats.get(c);
    if (!m) {
      m = new MeshLambertMaterial({
        color: c.slice(1),
        transparent: true,
        opacity: 0.24,
        depthWrite: false,
        side: DoubleSide,
      });
      glassMats.set(c, m);
    }
    return m;
  }
  return lit(c, map);
}
/** The shared paint of the crash set and the plane. */
export const paint: Paint = Object.assign(paintFn, {
  tone: (c: string): string => c.replace(/^[*~]/, ''),
  solid: (m: Material): Material | null => lit.solid(m),
});

/** The palette: the colors of the old firm, a little duller, with the dust of the crash. */
export const PAL = {
  night: '#0d1328',
  plinth: '#0a0f20',
  plinthEdge: '#1b2440',
  oak: '#a87c54',
  oak2: '#9b7049',
  concrete: '#7f7a76',
  concreteSeam: '#716c67',
  polished: '#66625f',
  polishedSeam: '#5a5653',
  slate: '#353d4a',
  slateLine: '#495362',
  carpet: '#2f4a3f',
  carpetEdge: '#284034',
  steel: '#555d68',
  steelLine: '#49515b',
  walnut: '#5a3825',
  walnutTop: '#6e4630',
  walnutDark: '#432a1c',
  black: '#17191d',
  frame: '#22252b',
  plaster: '#cbbfae',
  plasterDark: '#b5a998',
  concreteWall: '#7b7f88',
  rubble: '#77726d',
  rubble2: '#5f5b58',
  rubble3: '#8f8982',
  dirt: '#2b2522',
  pit: '#1b181b',
  paper: '#dcd8cf',
  glass: '~#cfeaf5',
  shard: '~#e4f6ff',
  lampGlow: '*#ffd9a0',
  lampOff: '#8d8270',
  sign: '#f2d7a6',
  signBg: '#2a2f3a',
} as const;

/** A seeded random, so the wreck looks the same on each load. `reset` starts it again. */
let random = createRandom(11);
export const resetRandom = (seed: number): void => {
  random = createRandom(seed);
};
export const rnd = (): number => random();
export const between = (a: number, b: number): number => a + (b - a) * random();
export function pickOf<T>(list: readonly [T, ...T[]]): T {
  return list[Math.floor(random() * list.length)] ?? list[0];
}

/** A canvas with its 2D context. */
export function sheet(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const x = cv.getContext('2d');
  if (!x) throw new Error('No 2D canvas context.');
  return [cv, x];
}

// Textures.

/**
 * The night behind the back windows: a navy sky, a moon, and hills with pines. It repeats. It has
 * no city, and it must stay so: the picture shows no towers near the plane.
 */
let nightTex: Texture | null = null;
export function night(): Texture {
  if (nightTex) return nightTex;
  const W = 1024;
  const H = 512;
  const [cv, x] = sheet(W, H);
  const r = createRandom(7);
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#0b1230');
  g.addColorStop(0.65, '#1c2a5a');
  g.addColorStop(1, '#3a3a6a');
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    x.fillStyle = `rgba(255,255,255,${0.25 + r() * 0.5})`;
    x.fillRect(r() * W, r() * H * 0.45, 2, 2);
  }
  x.fillStyle = '#f4ecd2';
  x.beginPath();
  x.arc(W * 0.6, H * 0.17, 26, 0, Math.PI * 2);
  x.fill();
  for (const [color, base, swing, pines] of [
    ['#1b2550', 210, 44, 0],
    ['#131b3c', 150, 30, 46],
    ['#0b1128', 84, 18, 34],
  ] as const) {
    // Whole waves over the width, so the picture repeats with no edge.
    const top = (px: number): number =>
      H - base - swing * Math.sin(((px / W) * 2 + base / 90) * Math.PI * 2);
    x.fillStyle = color;
    for (let px = 0; px < W; px += 8) x.fillRect(px, top(px), 8, H);
    for (let i = 0; i < pines; i++) {
      const px = 20 + r() * (W - 40);
      const tall = 26 + r() * 34;
      for (let part = 0; part < 3; part++) {
        const wide = tall * (0.2 + part * 0.14);
        x.fillRect(px - wide / 2, top(px) - tall + (part * tall) / 3, wide, tall / 3 + 4);
      }
    }
  }
  const t = texture(cv);
  t.wrapS = RepeatWrapping;
  nightTex = t;
  return t;
}

/** The screens that survived: a chart, and a chart that fell off a cliff. Decor only: no data. */
const screenTexs = new Map<string, Texture>();
export function screenTex(kind: 'chart' | 'crash' | 'lost'): Texture {
  const cached = screenTexs.get(kind);
  if (cached) return cached;
  const W = 256;
  const H = 160;
  const [cv, x] = sheet(W, H);
  const r = createRandom(kind === 'chart' ? 3 : 5);
  if (kind === 'lost') {
    x.fillStyle = '#1d6f74';
    x.fillRect(0, 0, W, H);
    x.fillStyle = '#ffffff';
    x.font = '800 70px system-ui, sans-serif';
    x.fillText('OOPS', 28, 104);
  } else {
    x.fillStyle = '#0d1424';
    x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(120,150,200,0.16)';
    for (let i = 32; i < W; i += 32) x.strokeRect(i, -2, 0.5, H + 4);
    for (let i = 32; i < H; i += 32) x.strokeRect(-2, i, W + 4, 0.5);
    x.lineWidth = 7;
    x.lineJoin = 'round';
    x.strokeStyle = kind === 'crash' ? '#ff5a4d' : '#2fb8a6';
    x.beginPath();
    x.moveTo(10, 62);
    for (let px = 28; px < 160; px += 18) x.lineTo(px, 56 - (px - 28) * 0.14 + (r() - 0.5) * 22);
    if (kind === 'crash') {
      x.lineTo(172, 30);
      x.lineTo(186, 142);
      x.lineTo(246, 142);
    } else for (let px = 172; px < 250; px += 18) x.lineTo(px, 44 + (r() - 0.5) * 30);
    x.stroke();
  }
  const t = texture(cv);
  screenTexs.set(kind, t);
  return t;
}

// Light pools and beams. They add light on top of the picture, so they need no real lamp.

let poolTex: Texture | null = null;
function poolMap(): Texture {
  if (poolTex) return poolTex;
  const [cv, x] = sheet(128, 128);
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  poolTex = texture(cv);
  return poolTex;
}
const poolMats = new Map<string, MeshBasicMaterial>();
/** A material that adds light. `own` gives a new one, so its opacity can change alone. */
export function poolMat(color: string, opacity: number, own = false): MeshBasicMaterial {
  const key = color + opacity;
  const cached = own ? undefined : poolMats.get(key);
  if (cached) return cached;
  const m = new MeshBasicMaterial({
    map: poolMap(),
    color,
    transparent: true,
    opacity,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  if (!own) poolMats.set(key, m);
  return m;
}
/** A light pool on the floor, ru by rv. */
export function pool(
  u: number,
  v: number,
  ru: number,
  rv: number,
  mat: MeshBasicMaterial,
  y = 0.03,
): Mesh {
  const m = new Mesh(new PlaneGeometry(2 * ru, 2 * rv), mat);
  m.rotation.x = -Math.PI / 2;
  m.position.set(u, y, v);
  m.renderOrder = 2;
  return m;
}

// Merging.

/**
 * Merges all meshes under g into few meshes in the space of g: one mesh with vertex colors for
 * the plain lit materials, and one for each other material. Parts that cast a shadow and parts
 * that do not stay apart.
 */
export function bake(g: Group): Group {
  g.updateMatrixWorld(true);
  const inv = new Matrix4().copy(g.matrixWorld).invert();
  const by = new Map<
    string,
    { mat: Material; colored: boolean; parts: Part[]; cast: boolean; order: number }
  >();
  g.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    const own: unknown = o.material;
    if (Array.isArray(own) || !own) return;
    const mat = own as Material;
    const solid = mat.transparent ? null : paint.solid(mat);
    const flat = mat.transparent || mat instanceof MeshBasicMaterial;
    const cast = o.castShadow && !flat;
    const target = solid ?? mat;
    const key = `${target.uuid} ${cast} ${o.renderOrder}`;
    let e = by.get(key);
    if (!e) {
      e = { mat: target, colored: !!solid, parts: [], cast, order: o.renderOrder };
      by.set(key, e);
    }
    e.parts.push({
      geometry: o.geometry as BufferGeometry,
      matrix: inv.clone().multiply(o.matrixWorld),
      color: solid && mat instanceof MeshLambertMaterial ? mat.color : undefined,
    });
  });
  const out = new Group();
  for (const { mat, colored, parts, cast, order } of by.values()) {
    const mesh = new Mesh(mergeParts(parts, colored), mat);
    mesh.castShadow = cast;
    mesh.receiveShadow = !(mat instanceof MeshBasicMaterial);
    mesh.renderOrder = order;
    out.add(mesh);
  }
  return out;
}

export interface DropOptions {
  /** The turn about y, before the tilt. */
  yaw?: number;
  /** The tilt: about x (positive falls toward the viewer), and about z (positive falls left). */
  rx?: number;
  rz?: number;
  /** The height of the lowest corner over the floor. A negative value sinks the piece. */
  y?: number;
  shadow?: boolean;
}
/**
 * Builds a piece, tilts it, and puts it on the floor at (u, v), so its lowest corner touches the
 * floor. The middle of its footprint lies on (u, v).
 */
export function drop(
  parent: Group,
  u: number,
  v: number,
  { yaw = 0, rx = 0, rz = 0, y = 0, shadow = true }: DropOptions,
  build: (k: Kit) => void,
): Group {
  const k = kit(paint, shadow);
  build(k);
  k.g.rotation.set(rx, 0, rz);
  const holder = new Group();
  holder.rotation.y = yaw;
  holder.add(k.g);
  if (rx || rz) {
    const box = new Box3().setFromObject(holder, true);
    holder.position.set(
      u - (box.min.x + box.max.x) / 2,
      y - box.min.y,
      v - (box.min.z + box.max.z) / 2,
    );
  } else holder.position.set(u, y, v);
  parent.add(holder);
  return holder;
}
