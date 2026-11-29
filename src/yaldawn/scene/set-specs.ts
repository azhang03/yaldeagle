// The boxes of the set as data: the temple of Apollo, the omphalos, the hearth, the treasury,
// the stele of Delphi, and the plain plinth of an unknown god. Each list is in the space of its
// landmark, which faces +z and stands on the cloud floor at y = 0. The boxes go a little into
// the floor, so no bottom face lies on the floor. Node can load this file, so the flicker test
// reads the same boxes that the page builds.
import type { BoxSpec, Vec3 } from './cast/spec';

export const MARBLE = '#fffdf8';
export const MARBLE_2 = '#f8f3ea';
export const MARBLE_3 = '#efe7d8';
export const GOLD = '#e2aa2e';
export const LAPIS = '#3f6fc0';
const STONE = '#d9c7a1';
const WOOL = '#b99a64';
const EMBER = '#5b3627';
const WOOD = '#7a4c27';
const SHADE = '#a8876a';

/** The top of each plinth. A figure on a plinth stands at this height. */
export const PLINTH_TOP = 0.3;
/** The depth of each base into the cloud floor. */
const SINK = 0.05;

function list(part: string): {
  boxes: BoxSpec[];
  box(size: Vec3, pos: Vec3, color: string, x?: Partial<BoxSpec>): void;
} {
  const boxes: BoxSpec[] = [];
  return {
    boxes,
    box(size, pos, color, x = {}) {
      boxes.push({ part, size, pos, color, ...x });
    },
  };
}

/** A box from the bottom y0 to the top y1. */
const span = (y0: number, y1: number): { h: number; y: number } => ({
  h: y1 - y0,
  y: (y0 + y1) / 2,
});

// ---------------------------------------------------------------- the temple of Apollo
/** The top of the temple floor. The Pythia's tripod stands on it. */
export const TEMPLE_FLOOR = 0.75;
/** The temple's size on the floor: width along x, depth along z. */
export const TEMPLE_W = 7.4;
export const TEMPLE_D = 5.4;
/**
 * The top of the column shafts. The columns are tall enough that the front beam stays above
 * the Pythia's head from the home camera.
 */
const SHAFT_TOP = 4.4;
/** The top of the beams: the roof steps start here. */
const BEAM_TOP = SHAFT_TOP + 0.46;
/** The top of the roof steps, and the place of Apollo's sun on the gable. */
export const TEMPLE_SUN: Vec3 = [0, BEAM_TOP + 2.0, 2.2];

function temple(): BoxSpec[] {
  const { boxes, box } = list('temple');
  // Three steps.
  let s = span(-SINK, 0.25);
  box([TEMPLE_W, s.h, TEMPLE_D], [0, s.y, 0], MARBLE_3);
  s = span(0.25, 0.5);
  box([6.8, s.h, 4.8], [0, s.y, 0], MARBLE_2);
  s = span(0.5, TEMPLE_FLOOR);
  box([6.2, s.h, 4.2], [0, s.y, 0], MARBLE);
  // The columns: a base, a shaft with a flute on each side, and a capital.
  const cols: [number, number][] = [];
  for (const x of [-2.65, -1.35, 1.35, 2.65]) cols.push([x, 1.75], [x, -1.75]);
  cols.push([-2.65, 0], [2.65, 0]);
  for (const [x, z] of cols) {
    const id = `shaft ${x} ${z}`;
    box([0.62, 0.14, 0.62], [x, span(0.75, 0.89).y, z], MARBLE_3);
    box([0.42, SHAFT_TOP - 0.89, 0.42], [x, span(0.89, SHAFT_TOP).y, z], MARBLE, { id });
    box([0.48, SHAFT_TOP - 1.09, 0.2], [x, span(0.99, SHAFT_TOP - 0.1).y, z], MARBLE_2, {
      joined: [id],
    });
    box([0.72, 0.16, 0.72], [x, span(SHAFT_TOP, SHAFT_TOP + 0.16).y, z], MARBLE_3);
  }
  // The back wall of the inner room, behind the Pythia.
  s = span(0.75, SHAFT_TOP - 0.24);
  box([4.0, s.h, 0.3], [0, s.y, -1.2], MARBLE_3);
  // The beams on the capitals. The side beams meet the front and back beams end to end.
  s = span(SHAFT_TOP + 0.16, BEAM_TOP);
  box([6.3, s.h, 0.72], [0, s.y, 1.75], MARBLE_2);
  box([6.3, s.h, 0.72], [0, s.y, -1.75], MARBLE_2);
  box([0.72, s.h, 2.78], [-2.65, s.y, 0], MARBLE_2);
  box([0.72, s.h, 2.78], [2.65, s.y, 0], MARBLE_2);
  // The frieze on the front beam: a lapis band and a gold line above it.
  box([6.0, 0.13, 0.05], [0, span(SHAFT_TOP + 0.2, SHAFT_TOP + 0.33).y, 2.135], LAPIS);
  box([6.0, 0.06, 0.05], [0, span(SHAFT_TOP + 0.36, SHAFT_TOP + 0.42).y, 2.135], GOLD);
  // The roof: steps that make the gable, in the blocky style.
  const widths = [6.9, 5.6, 4.3, 3.0, 1.7];
  let y = BEAM_TOP;
  for (const [k, w] of widths.entries()) {
    box([w, 0.3, 4.7], [0, y + 0.15, 0], k % 2 ? MARBLE_2 : MARBLE);
    y += 0.3;
  }
  // Gold ends on the corners of the lowest roof step.
  for (const x of [-3.2, 3.2])
    for (const z of [-2.1, 2.1])
      box([0.3, 0.3, 0.3], [x, span(BEAM_TOP + 0.3, BEAM_TOP + 0.6).y, z], GOLD);
  return boxes;
}

// ---------------------------------------------------------------- the omphalos
/** The top of the omphalos. The eagle stands on it. */
export const OMPHALOS_TOP = 1.22;

function omphalos(): BoxSpec[] {
  const { boxes, box } = list('omphalos');
  box([1.6, 0.41, 1.6], [0, span(-SINK, 0.36).y, 0], MARBLE_2);
  box([1.2, 0.36, 1.2], [0, span(0.36, 0.72).y, 0], STONE, { id: 'stone1' });
  box([0.98, 0.3, 0.98], [0, span(0.72, 1.02).y, 0], STONE, { id: 'stone2' });
  box([0.7, 0.2, 0.7], [0, span(1.02, OMPHALOS_TOP).y, 0], STONE);
  // The net of wool on the stone. The bands across sit one step higher than the bands along.
  for (const sz of [-1, 1]) {
    box([1.26, 0.06, 0.1], [0, 0.6, sz * 0.3], WOOL, { joined: ['stone1'] });
    box([0.1, 0.06, 1.26], [sz * 0.3, 0.66, 0], WOOL, { joined: ['stone1'] });
    box([1.04, 0.05, 0.08], [0, 0.9, sz * 0.25], WOOL, { joined: ['stone2'] });
  }
  return boxes;
}

/**
 * The id of the gold boxes that pulse slowly on a landmark, so it reads as a thing to tap. The
 * set builds them apart from the still boxes.
 */
export const GLINT = 'glint';

// ---------------------------------------------------------------- the hearth
/** The top of the coals: the flame starts here. */
export const HEARTH_COALS = 0.35;

function hearth(): BoxSpec[] {
  const { boxes, box } = list('hearth');
  box([1.3, 0.3, 1.3], [0, span(-SINK, 0.25).y, 0], MARBLE_3);
  const r = span(0.25, 0.47);
  for (const sz of [-1, 1]) {
    box([1.1, r.h, 0.18], [0, r.y, sz * 0.46], MARBLE);
    box([0.18, r.h, 0.74], [sz * 0.46, r.y, 0], MARBLE);
  }
  box([0.7, 0.1, 0.7], [0, span(0.25, HEARTH_COALS).y, 0], EMBER);
  box([0.62, 0.1, 0.12], [0, 0.4, 0], WOOD, { rot: [0, 0.6, 0] });
  box([0.62, 0.1, 0.12], [0, 0.46, 0], WOOD, { rot: [0, -0.6, 0] });
  // The glint: a gold band around the curb, which pulses slowly (set.ts). Each band goes into
  // the curb, and no two faces share a plane.
  for (const sz of [-1, 1]) {
    box([1.11, 0.05, 0.22], [0, 0.4, sz * 0.46], GOLD, { id: GLINT });
    box([0.22, 0.05, 1.17], [sz * 0.46, 0.41, 0], GOLD, { id: GLINT });
  }
  return boxes;
}

// ---------------------------------------------------------------- the treasury
function treasury(): BoxSpec[] {
  const { boxes, box } = list('treasury');
  box([2.8, 0.3, 3.4], [0, span(-SINK, 0.25).y, 0], MARBLE_3);
  box([2.5, 0.2, 3.1], [0, span(0.25, 0.45).y, 0], MARBLE_2);
  const wall = span(0.45, 2.35);
  box([0.3, wall.h, 2.5], [-1.0, wall.y, -0.25], MARBLE);
  box([0.3, wall.h, 2.5], [1.0, wall.y, -0.25], MARBLE);
  box([1.7, wall.h, 0.3], [0, wall.y, -1.35], MARBLE);
  for (const x of [-0.45, 0.45]) box([0.26, wall.h, 0.26], [x, wall.y, 0.85], MARBLE);
  // The door, the chest of gold inside, and the beam over all.
  box([0.7, 1.2, 0.04], [0, span(0.45, 1.65).y, -1.18], SHADE);
  box([0.6, 0.35, 0.4], [0, span(0.45, 0.8).y, -0.6], GOLD);
  box([2.5, 0.25, 2.9], [0, span(2.35, 2.6).y, -0.1], MARBLE_2);
  // The gold beam over the front pulses with the door's frame (the glint), so the hint shows
  // from the front too.
  box([2.3, 0.1, 0.04], [0, 2.475, 1.37], GOLD, { id: GLINT });
  let y = 2.6;
  for (const [k, w] of [2.7, 2.0, 1.3, 0.6].entries()) {
    box([w, 0.18, 3.1], [0, y + 0.09, -0.1], k % 2 ? MARBLE_2 : MARBLE);
    y += 0.18;
  }
  // The glint: a gold frame around the door, which pulses slowly (set.ts).
  for (const x of [-0.41, 0.41]) box([0.1, 1.32, 0.08], [x, 1.1, -1.17], GOLD, { id: GLINT });
  box([1.0, 0.1, 0.08], [0, 1.73, -1.175], GOLD, { id: GLINT });
  return boxes;
}

// ---------------------------------------------------------------- the stele of Delphi
/** The slab's id: its front face carries the words. */
export const STELE_SLAB = 'slab';

function stele(): BoxSpec[] {
  const { boxes, box } = list('stele');
  box([1.6, 0.35, 0.8], [0, span(-SINK, 0.3).y, 0], MARBLE_3);
  box([1.2, 2.6, 0.26], [0, span(0.3, 2.9).y, 0], MARBLE, { id: STELE_SLAB });
  box([1.36, 0.16, 0.36], [0, span(2.9, 3.06).y, 0], MARBLE_2);
  return boxes;
}

// ---------------------------------------------------------------- the plinth of an unknown god
/** The plinth's id: its front face carries the words ΑΓΝΩΣΤΩ ΘΕΩ. */
export const ALTAR_BLOCK = 'block';

/** A plain square plinth with side `side`. */
export function altar(side: number): BoxSpec[] {
  const { boxes, box } = list('altar');
  const s = span(-SINK, PLINTH_TOP);
  box([side, s.h, side], [0, s.y, 0], MARBLE_2, { id: ALTAR_BLOCK });
  return boxes;
}

export const SET_SPECS = {
  temple: temple(),
  omphalos: omphalos(),
  hearth: hearth(),
  treasury: treasury(),
  stele: stele(),
} as const;
