// The figures as data: rigid parts and the boxes on them. Node can load this file (no Three.js,
// no DOM), so the clash test reads the same data that the page builds.

export type Vec3 = readonly [number, number, number];

/** One box of a model, in the space of its part. */
export interface BoxSpec {
  /** The rigid part that holds the box. */
  readonly part: string;
  readonly size: Vec3;
  /** The center of the box. */
  readonly pos: Vec3;
  readonly color: string;
  /** Euler angles (order XYZ), in radians. */
  readonly rot?: Vec3;
  /** A name, for code that moves this one box and for `joined`. */
  readonly id?: string;
  /** The ids of boxes that this box may go into by a small depth. */
  readonly joined?: readonly string[];
}

/** A rigid part. It turns about its own origin. */
export interface PartSpec {
  readonly name: string;
  /** The parent part. null puts it on the model's root. */
  readonly parent: string | null;
  readonly pos: Vec3;
  readonly rot?: Vec3;
  /** A uniform scale of the part and its children. */
  readonly scale?: number;
}

export interface ModelSpec {
  readonly parts: readonly PartSpec[];
  readonly boxes: readonly BoxSpec[];
}

/** The name of the root part. Each model has it. Acts move it; the set never sees it move. */
export const ROOT = 'root';

export interface ModelDraft {
  readonly spec: ModelSpec;
  /** Adds a part. */
  part(name: string, parent: string | null, pos: Vec3, x?: Pick<PartSpec, 'rot' | 'scale'>): void;
  /** Adds a box to a part. */
  box(part: string, size: Vec3, pos: Vec3, color: string, x?: Partial<BoxSpec>): void;
}

/** An empty model with its root part. */
export function draft(): ModelDraft {
  const parts: PartSpec[] = [{ name: ROOT, parent: null, pos: [0, 0, 0] }];
  const boxes: BoxSpec[] = [];
  return {
    spec: { parts, boxes },
    part(name, parent, pos, x = {}) {
      parts.push({ name, parent: parent ?? ROOT, pos, ...x });
    },
    box(part, size, pos, color, x = {}) {
      boxes.push({ part, size, pos, color, ...x });
    },
  };
}

// The shared colors.
export const GOLD = '#e8ad2a';
export const GOLD_DARK = '#b8801a';
export const SKIN = '#f3c29a';
export const INK = '#1d1a22';
export const WOOD = '#7a4c27';
export const CREAM = '#fff4dc';

export interface PersonOptions {
  robe: string;
  /** A second robe color for the -x half (a motley). The arms swap the two colors. */
  robe2?: string;
  trim: string;
  skin?: string;
  hair?: string | null;
  /** A short tunic with legs, for a young or quick figure. */
  short?: boolean;
  eyes?: boolean;
  /** The place of the body on the root. */
  at?: Vec3;
  /** A uniform scale of the person. */
  scale?: number;
}

/** The sizes of the person, for the props that fit on it. */
export const PERSON = {
  /** The neck: the origin of the head part, above the body origin. */
  neck: 1.25,
  /** The head box: width, height, depth. Its bottom is at the neck. */
  head: [0.5, 0.48, 0.48] as Vec3,
  /** The shoulders: the origins of the arm parts. */
  shoulderX: 0.37,
  shoulderY: 1.2,
  /** The hand: its center below the shoulder. */
  hand: -0.52,
  /** Half the width of the upper body. */
  chest: 0.3,
} as const;

/**
 * A person of the cast: about 1.3 times the height of the eagle. Parts: body (with the legs),
 * head (on the body), armL (+x) and armR (-x) on the body. The arms hang down from the shoulder.
 */
export function person(m: ModelDraft, o: PersonOptions): void {
  const skin = o.skin ?? SKIN;
  const P = PERSON;
  m.part('body', null, o.at ?? [0, 0, 0], o.scale ? { scale: o.scale } : {});
  // A robe box, or two halves of it for a motley. The halves meet at x = 0.
  const robe = (size: Vec3, pos: Vec3): void => {
    const r2 = o.robe2;
    if (!r2) return m.box('body', size, pos, o.robe);
    const half: Vec3 = [size[0] / 2, size[1], size[2]];
    m.box('body', half, [size[0] / 4, pos[1], pos[2]], o.robe);
    m.box('body', half, [-size[0] / 4, pos[1], pos[2]], r2);
  };
  // A motley's halves share the plane x = 0, so the lower robe only meets the chest there.
  const top = o.robe2 ? 0.78 : 0.82;
  if (o.short) {
    for (const s of [-1, 1]) m.box('body', [0.2, 0.44, 0.22], [s * 0.15, 0.22, 0], skin);
    robe([0.66, top - 0.4, 0.5], [0, (top + 0.4) / 2, 0]);
    m.box('body', [0.7, 0.08, 0.54], [0, 0.42, 0], o.trim);
  } else {
    robe([0.7, top, 0.52], [0, top / 2, 0]);
    m.box('body', [0.74, 0.1, 0.56], [0, 0.07, 0], o.trim);
  }
  robe([0.6, 0.47, 0.44], [0, 1.015, 0]);
  m.box('body', [0.72, 0.08, 0.56], [0, 0.8, 0], o.trim);

  m.part('head', 'body', [0, P.neck, 0]);
  m.box('head', P.head, [0, 0.24, 0], skin);
  if (o.eyes ?? true) {
    for (const s of [-1, 1]) m.box('head', [0.07, 0.09, 0.04], [s * 0.11, 0.25, 0.25], INK);
  }
  if (o.hair) {
    m.box('head', [0.54, 0.14, 0.52], [0, 0.5, -0.01], o.hair);
    m.box('head', [0.52, 0.36, 0.16], [0, 0.31, -0.2], o.hair);
  }
  for (const [name, s] of [
    ['armL', 1],
    ['armR', -1],
  ] as const) {
    m.part(name, 'body', [s * P.shoulderX, P.shoulderY, 0]);
    m.box(name, [0.15, 0.48, 0.17], [0, -0.22, 0], s > 0 ? (o.robe2 ?? o.robe) : o.robe);
    m.box(name, [0.13, 0.12, 0.15], [0, P.hand, 0], skin);
  }
}

/** A ring of small boxes on the head: a laurel or a crown. y is the height in the head part. */
export function wreath(
  m: ModelDraft,
  part: string,
  color: string,
  n: number,
  y: number,
  size: Vec3,
  r = 0.29,
): void {
  for (let k = 0; k < n; k++) {
    const a = (k / n) * Math.PI * 2;
    m.box(part, size, [Math.sin(a) * r, y, Math.cos(a) * r], color, { rot: [0, a, 0] });
  }
}
