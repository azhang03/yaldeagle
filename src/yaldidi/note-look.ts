// The fixed look of a pinned note, from its ID: the paper colour, the turn, the small offset, the
// turn of the tape, and the corner of the stickers. The open board and the small board in the
// room use it, so a note has one colour in both places, for every visitor and at each visit.
// No DOM, no Three.js.

/** The colours of the torn paper. */
export const NOTE_PAPERS = ['#ecd6b0', '#f7e9cb', '#f4cbbb', '#d2e2c4', '#f3dc92', '#dcd5ec'];

/** The largest turn of a note (degrees) and the largest offset in its place (px). */
const TURN_MAX = 5;
const JITTER = 9;

export interface NoteLook {
  readonly paper: string;
  /** Degrees, from -5 to 5. */
  readonly turn: number;
  /** Px, from -9 to 9 and from -5.4 to 5.4. */
  readonly dx: number;
  readonly dy: number;
  /** Degrees, from -9 to 9. */
  readonly tapeTurn: number;
  readonly corner: 'tl' | 'tr';
}

/** A number from a note ID that never changes (FNV-1a, 32 bits). */
export function idHash(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export function noteLook(id: string): NoteLook {
  const h = idHash(id);
  /** A value from -1 to 1 from 8 bits of the hash at `shift`. */
  const signed = (shift: number): number => (((h >>> shift) & 255) / 255) * 2 - 1;
  return {
    paper: NOTE_PAPERS[h % NOTE_PAPERS.length] ?? '#ecd6b0',
    turn: signed(8) * TURN_MAX,
    dx: signed(16) * JITTER,
    dy: signed(24) * JITTER * 0.6,
    tapeTurn: signed(4) * 9,
    corner: (h >>> 3) & 1 ? 'tr' : 'tl',
  };
}
