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

/** The point that the figures and the landmarks face: in front, near the home camera. */
export const FRONT = { x: 0, z: 14 } as const;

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
export const THEMIS_AT = spot(-7.0, -8.2, 0.35);
export const TYCHE_AT = spot(7.0, -8.2, -0.35);

/** The radius of a round plinth for a figure with this footprint radius. */
export function plinthRadius(figureRadius: number): number {
  return Math.max(0.72, figureRadius + 0.14);
}

/** The arc of the arms: around the omphalos, with a gap in front for the view and one at the back for the temple. */
export const ARC = {
  cx: OMPHALOS_AT.x,
  cz: OMPHALOS_AT.z,
  minR: 6.6,
  /** The free space between two plinths on the arc. */
  gap: 0.4,
  /** Each side spans these angles (degrees, from +x toward +z), from the first place to the last. */
  left: [215, 130],
  right: [50, -35],
} as const;

const RAD = Math.PI / 180;

/**
 * The places on the arc for plinths of the given radii, in the order of the roster: the first
 * half goes up the left side from the back, the rest goes down the right side to the back. The
 * arc grows when the plinths need more room.
 */
export function arcSpots(radii: readonly number[]): Spot[] {
  const nLeft = Math.ceil(radii.length / 2);
  const sides = [radii.slice(0, nLeft), radii.slice(nLeft)];
  const span = (ARC.left[0] - ARC.left[1]) * RAD;
  const need = (rs: readonly number[]): number => rs.reduce((s, r) => s + 2 * r + ARC.gap, 0);
  const R = Math.max(ARC.minR, ...sides.map((rs) => need(rs) / span));
  const out: Spot[] = [];
  for (const [k, rs] of sides.entries()) {
    if (!rs.length) continue;
    const start = (k === 0 ? ARC.left[0] : ARC.right[0]) * RAD;
    // The free angle is shared out evenly, so each plinth sits in the middle of its slot.
    const extra = (span - need(rs) / R) / rs.length;
    let a = start;
    for (const r of rs) {
      const slot = (2 * r + ARC.gap) / R + extra;
      const mid = a - slot / 2;
      a -= slot;
      const x = ARC.cx + Math.cos(mid) * R;
      const z = ARC.cz + Math.sin(mid) * R;
      out.push(spot(x, z));
    }
  }
  return out;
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
