import type * as THREE from 'three';
import { makeFigure, type FigureInfo } from './core';
import { EAGLE } from './eagle';
import { ACOLYTE, HERMES, PYTHIA, TIRESIAS } from './figures-a';
import { DODONA, HESPERUS, MOMUS, unknownInfo } from './figures-b';
import { THEMIS, TYCHE } from './figures-c';

export { unknownTint } from './figures-b';

export type FigureId =
  | 'pythia'
  | 'acolyte'
  | 'tiresias'
  | 'hermes'
  | 'dodona'
  | 'momus'
  | 'hesperus' // the arms
  | 'themis'
  | 'tyche'
  | 'eagle'
  | 'unknown';

export interface Figure {
  readonly id: FigureId;
  /** The arm it stands for. null for Themis, Tyche, and the eagle. */
  readonly arm: string | null;
  /** The name on the tag: "Pythia", "Tiresias", "Unknown god". */
  readonly name: string;
  /** One line on who this is and why it stands for the arm. */
  readonly line: string;
  /** Feet at y = 0, front to +z. The set places and turns this group. */
  readonly group: THREE.Group;
  /** Local height for the name tag, above the head and the props. */
  readonly tagY: number;
  /** The radius of the footprint, props included. The set sizes the plinth from it. */
  readonly radius: number;
  /** The idle motion. t is the scene time in seconds. */
  update(dt: number, t: number): void;
  /** The faint divine glow, eased on and off. */
  setGlow(on: boolean): void;
  /** At rest (night): the idle slows, the head drops. Eased. */
  setRest(on: boolean): void;
  /**
   * Starts a one-shot act. An act name the figure does not know does nothing. With
   * `{ instant: true }` the act's end state shows at once, with no motion (after a jump).
   */
  play(act: string, opts?: Readonly<Record<string, unknown>>): void;
  /**
   * Merges the still boxes of each part into one mesh. Call it once after the build. The clash
   * test reads the boxes, so it does not call it.
   */
  fuse(): void;
  /** Frees the figure's own geometry and materials. */
  dispose(): void;
}

/** The arm of each arm figure. */
const ARMS: Readonly<Record<string, FigureId>> = {
  R: 'pythia',
  R20: 'acolyte',
  'A-nosearch': 'tiresias',
  'A-headline': 'hermes',
  'A-opus': 'dodona',
  'A-critic': 'momus',
  'R-late': 'hesperus',
};

/** The figures with a fixed build. The unknown god depends on the arm's name. */
export const KNOWN: Readonly<Record<Exclude<FigureId, 'unknown'>, FigureInfo>> = {
  pythia: PYTHIA,
  acolyte: ACOLYTE,
  tiresias: TIRESIAS,
  hermes: HERMES,
  dodona: DODONA,
  momus: MOMUS,
  hesperus: HESPERUS,
  themis: THEMIS,
  tyche: TYCHE,
  eagle: EAGLE,
};

/** The figure of a known arm. Any other arm gives 'unknown'. */
export function figureFor(arm: string): FigureId {
  return Object.hasOwn(ARMS, arm) ? ARMS[arm]! : 'unknown';
}

/** The arm of an arm figure, or null. */
function armOf(id: FigureId): string | null {
  for (const [arm, fig] of Object.entries(ARMS)) if (fig === id) return arm;
  return null;
}

export function buildFigure(id: FigureId, arm: string | null): Figure {
  if (id === 'unknown') return makeFigure(unknownInfo(arm ?? 'unknown'), arm);
  const own = armOf(id);
  return makeFigure(KNOWN[id], own ? (arm ?? own) : null);
}
