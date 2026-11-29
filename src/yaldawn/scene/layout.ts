// Where things stand on the cloud floor: the landmarks, the fixed places of Themis and Tyche,
// and the arc of plinths for the arms. Plain numbers, so Vitest tests the arc in Node.
// World axes: +z comes toward the home camera, +x goes to the screen right.

export interface Spot {
  readonly x: number;
  readonly z: number;
  /** The turn about y. A model faces +z before the turn. */
  readonly face: number;
}

/** No cloud box rises above the floor inside this radius: the set and the cast stand there. */
export const CLEAR_R = 15;

/** The point that the figures and the landmarks face: in front, where the home camera stands. */
export const FRONT = { x: 0, z: 22 } as const;

export function faceFront(x: number, z: number): number {
  return Math.atan2(FRONT.x - x, FRONT.z - z);
}

const spot = (x: number, z: number, face = faceFront(x, z)): Spot => ({ x, z, face });

export const TEMPLE_AT = spot(0, -5.6, 0);
/** The Pythia stands on the temple floor, in front of the inner room. */
export const PYTHIA_AT = spot(0, -4.8, 0);
export const OMPHALOS_AT = spot(0, 0.6, 0);
export const HEARTH_AT = spot(-2.7, -1.4);
export const TREASURY_AT = spot(11.2, -5.4);
export const STELE_AT = spot(-11.2, -4.0);
export const THEMIS_AT = spot(-5.4, -9.8, 0.3);
export const TYCHE_AT = spot(5.4, -9.8, -0.3);

/** The radius of a round plinth for a figure with this footprint radius. */
export function plinthRadius(figureRadius: number): number {
  return Math.max(0.72, figureRadius + 0.14);
}

/** The wide arc suits a wide screen, the tall arc a screen that is taller than wide. */
export type ArcShape = 'wide' | 'tall';

type XZ = readonly [number, number];

/**
 * The arc of the arms. Each side is a curve on the left half (the right side is its mirror),
 * from the back, beside the temple, to the front. The curve opens toward the camera: seen from
 * the home camera, each place is further out to the side than the place behind it, so no
 * figure stands behind another. A roster that needs more room than the curve has goes on past
 * the front end, along the curve's last direction.
 */
export const ARC: {
  readonly cx: number;
  /** The free space between two plinths on the arc. */
  readonly gap: number;
  /**
   * How far every second plinth of a crowded side steps in or out of the curve. The tall arc
   * is narrow, so its crowded sides need it; the wide arc spreads them enough.
   */
  readonly zig: Readonly<Record<ArcShape, number>>;
  /** A quadratic curve for the left side: the back end, the control point, the front end. */
  readonly shapes: Readonly<Record<ArcShape, readonly [XZ, XZ, XZ]>>;
} = {
  cx: OMPHALOS_AT.x,
  gap: 0.4,
  zig: { wide: 0, tall: 0.55 },
  shapes: {
    wide: [
      [-5.4, -2.6],
      [-8.6, 0.6],
      [-9.4, 5.6],
    ],
    tall: [
      [-4.6, -2.5],
      [-4.6, 3.0],
      [-3.0, 11.0],
    ],
  },
};

const STEPS = 48;

/** The points of the left curve of a shape, STEPS + 1 of them, with the length up to each one. */
function sideCurve(shape: ArcShape): { x: number[]; z: number[]; len: number[] } {
  const [b, c, f] = ARC.shapes[shape];
  const x: number[] = [];
  const z: number[] = [];
  const len: number[] = [];
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const u = 1 - t;
    x.push(u * u * b[0] + 2 * u * t * c[0] + t * t * f[0]);
    z.push(u * u * b[1] + 2 * u * t * c[1] + t * t * f[1]);
    len.push(i ? len[i - 1]! + Math.hypot(x[i]! - x[i - 1]!, z[i]! - z[i - 1]!) : 0);
  }
  return { x, z, len };
}

/** The point at length s along a side curve. Past the end, the curve goes on straight. */
function along(curve: { x: number[]; z: number[]; len: number[] }, s: number): XZ {
  const { x, z, len } = curve;
  const total = len[STEPS]!;
  if (s >= total) {
    const dx = x[STEPS]! - x[STEPS - 1]!;
    const dz = z[STEPS]! - z[STEPS - 1]!;
    const k = (s - total) / Math.hypot(dx, dz);
    return [x[STEPS]! + dx * k, z[STEPS]! + dz * k];
  }
  let i = 1;
  while (len[i]! < s) i++;
  const k = (s - len[i - 1]!) / (len[i]! - len[i - 1]!);
  return [x[i - 1]! + (x[i]! - x[i - 1]!) * k, z[i - 1]! + (z[i]! - z[i - 1]!) * k];
}

/**
 * The places on the arc for plinths of the given radii, in the order of the roster: the first
 * half goes along the left side from the back to the front, the rest comes back along the right
 * side from the front to the back.
 */
export function arcSpots(radii: readonly number[], shape: ArcShape = 'wide'): Spot[] {
  const nLeft = Math.ceil(radii.length / 2);
  const sides = [radii.slice(0, nLeft), radii.slice(nLeft).reverse()];
  const curve = sideCurve(shape);
  const total = curve.len[STEPS]!;
  const out: Spot[][] = [];
  for (const [k, rs] of sides.entries()) {
    const need = rs.reduce((s, r) => s + 2 * r + ARC.gap, 0);
    // The free length is shared out evenly, so each plinth sits in the middle of its slot.
    const extra = Math.max(0, total - need) / Math.max(1, rs.length);
    // A crowded side zigzags: every second plinth steps out from the curve, so a figure does
    // not stand right behind its neighbor.
    const zig = rs.length > 3 ? ARC.zig[shape] : 0;
    const side: Spot[] = [];
    let s = 0;
    for (const [i, r] of rs.entries()) {
      const slot = 2 * r + ARC.gap + extra;
      const mid = s + slot / 2;
      const [x0, z0] = along(curve, mid);
      const [x1, z1] = along(curve, mid + 0.05);
      const t = Math.hypot(x1 - x0, z1 - z0);
      // Out of the arc is to -x on the left side: the tangent turned a quarter.
      const step = i % 2 ? -zig : zig;
      const x = x0 - ((z1 - z0) / t) * step;
      const z = z0 + ((x1 - x0) / t) * step;
      s += slot;
      side.push(k === 0 ? spot(ARC.cx + x, z) : spot(ARC.cx - x, z));
    }
    out.push(k === 0 ? side : side.reverse());
  }
  return out.flat();
}

/** The round areas that a plinth on the arc must stay out of. */
export const KEEP_OUT: readonly { name: string; x: number; z: number; r: number }[] = [
  { name: 'omphalos', x: OMPHALOS_AT.x, z: OMPHALOS_AT.z, r: 1.2 },
  { name: 'hearth', x: HEARTH_AT.x, z: HEARTH_AT.z, r: 1.0 },
  { name: 'treasury', x: TREASURY_AT.x, z: TREASURY_AT.z, r: 2.25 },
  { name: 'stele', x: STELE_AT.x, z: STELE_AT.z, r: 1.0 },
  { name: 'themis', x: THEMIS_AT.x, z: THEMIS_AT.z, r: 1.5 },
  { name: 'tyche', x: TYCHE_AT.x, z: TYCHE_AT.z, r: 1.5 },
];

/** The temple's rectangle on the floor. */
export const TEMPLE_RECT = { x0: -3.7, x1: 3.7, z0: TEMPLE_AT.z - 2.7, z1: TEMPLE_AT.z + 2.7 };
