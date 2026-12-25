// The visit of the crash view: a tap on a character flies the camera close and opens its card
// beside it. Esc, the close button, or a tap on nothing goes back to the overview.
import { AZ, RIGHT, at, clamp, deg } from '../lib/box-kit';
import type { BoxStage, CameraState } from '../lib/box-stage';

/** Where a subject stands and how much of the scene its close view shows. */
export interface Place {
  u: number;
  v: number;
  /** The height that the camera looks at. */
  y: number;
  /** The width of the scene in the free part of the screen. */
  span: number;
}
interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface Visit<S extends string> {
  readonly subject: S | null;
  open(subject: S): void;
  leave(): void;
  /** The screen or the floor plan changed. */
  resized(): void;
}

/**
 * The camera of a close view: lower than the overview, but it still looks over the rubble. On a
 * tall screen the room is deep, and the ones in front would hide the ones behind. So it is higher.
 */
const POV = { fov: 28, wide: deg(24), tall: deg(40) };
const FLY_S = 1.2;
const BACK_S = 1.0;

export function createVisit<S extends string>(deps: {
  stage: BoxStage;
  /** null: the subject is not in the scene now. The place can move, so it is read each frame. */
  place(subject: S): Place | null;
  show(subject: S): void;
  hide(): void;
  /** The place of the card in the stage. It can change while the card is open. */
  box(): Box | null;
  onChange(visiting: boolean): void;
}): Visit<S> {
  const { stage } = deps;
  let subject: S | null = null;
  function closeView(s: S): CameraState {
    const { width, height } = stage.size();
    const p = deps.place(s) ?? { u: 0, v: 0, y: 0.8, span: 3 };
    const a = width / height;
    const box = deps.box();
    const target = at(p.u, p.v, p.y);
    let h: number;
    let fx = 0;
    let fy = 0;
    if (a >= 1) {
      // The card stands at the right. The subject takes the middle of the free part.
      const free = box ? clamp(box.left / width, 0.35, 0.9) : 1;
      h = Math.max(p.span / (2 * free) / a, 0.8);
      fx = free - 1;
    } else {
      // The card is a sheet from the bottom. The subject takes the part above it.
      const bottom = box ? clamp(box.top / height, 0.3, 1) : 1;
      const top = Math.min(0.16, bottom - 0.2);
      h = Math.max(p.span / 2 / a, 0.8 / (bottom - top));
      fy = 1 - (top + bottom);
    }
    target.addScaledVector(RIGHT, -fx * h * a);
    target.y -= fy * h;
    return { target, az: AZ, el: a >= 1 ? POV.wide : POV.tall, fov: POV.fov, h };
  }

  function open(s: S): void {
    if (subject === s || !deps.place(s)) return;
    const was = subject !== null;
    subject = s;
    // The size of the card sets the close view, so the card opens first.
    deps.show(s);
    if (!was) deps.onChange(true);
    void stage.flyTo(() => closeView(s), FLY_S);
  }
  function leave(): void {
    if (subject === null) return;
    subject = null;
    deps.hide();
    deps.onChange(false);
    void stage.flyTo(stage.overview, BACK_S);
  }

  return {
    get subject() {
      return subject;
    },
    open,
    leave,
    resized() {
      const s = subject;
      if (s === null) return;
      if (!deps.place(s)) {
        leave();
        return;
      }
      void stage.flyTo(() => closeView(s), 0.4);
    },
  };
}
