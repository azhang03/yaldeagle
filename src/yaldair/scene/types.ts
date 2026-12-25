// The shapes that the models of the crash share, so the view can run each of them.
import type { Object3D } from 'three';
import type { PcState } from '../data/contract';

/** A model of the scene. It stands on y = 0 and faces +z. */
export interface Model {
  readonly root: Object3D;
  /** The height, for its name tag and the close view. */
  readonly height: number;
  /** Runs each frame. dt is in seconds. t is the running time. A model with no motion has none. */
  update?(dt: number, t: number): void;
}

/** A short motion for an event of the feed. */
export type LeadAct = 'step' | 'task' | 'batch' | 'restart';

/** Michael or Freddy: one PC. */
export interface Lead extends Model {
  readonly update: (dt: number, t: number) => void;
  /** The pose of a state. `still`: take the end pose at once, with no motion (a jump in time). */
  setState(state: PcState, still?: boolean): void;
  /** How fast the lead types: 0 (rests) to 1. */
  setPace(k: number): void;
  /** Plays a motion for an event. The state's pose goes on after it. */
  act(act: LeadAct): void;
}

/** One entry of the dev gallery (`?crash=<file name>`). It lives in a file `<name>.demo.ts`. */
export interface Demo {
  readonly root: Object3D;
  update?(dt: number, t: number): void;
  /** Buttons of the page, by label. */
  buttons?: Record<string, () => void>;
  /** The floor place that the camera looks at, and the width that it shows. */
  focus?: { u: number; v: number; span: number };
}
