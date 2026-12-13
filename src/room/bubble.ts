// The speech bubble over the eagle in Nick's room. It shows a line of Yaldidi, the eagle's mind.
// The firm's bubble (src/yaldaq/hud/tags.ts) is the model, but its module is tied to the firm.
import { Vector3, type Camera, type Object3D } from 'three';
import './bubble.css';

/** The bubble shows BASE seconds plus PER_CHAR seconds for each character, at most MAX. */
const BASE = 2.5;
const PER_CHAR = 0.06;
const MAX = 8;
/** The fade at the end (seconds). bubble.css has the same time. */
const FADE = 0.25;
/** The point of the tail is this far over the anchor (world units). It leaves room for a hat. */
const LIFT = 0.32;
/** The gap between the bubble and the screen edge, and the tail's distance from a corner (px). */
const EDGE = 6;
const TAIL_INSET = 14;
/** The tail sticks out this far under the bubble (px). */
const TAIL = 7;

/** The seconds that a line shows before it fades. */
export function bubbleSeconds(text: string): number {
  return Math.min(MAX, BASE + PER_CHAR * [...text].length);
}

export interface Bubble {
  /** Shows the text over the anchor. A new text replaces the old one. */
  say(text: string): void;
  /** Hides the bubble at once. */
  hide(): void;
  /** True while a line is on screen or waits off screen, its fade included. */
  showing(): boolean;
  /**
   * Counts the time and moves the bubble over the anchor. Call it each frame. While the anchor is
   * outside the screen or behind the camera, the bubble does not show, but its time goes on.
   */
  update(dt: number): void;
}

/**
 * A bubble in `host` over the world point of `anchor`. `viewport` gives the size of the canvas,
 * which fills the host.
 */
export function createBubble(
  host: HTMLElement,
  opts: {
    camera: Camera;
    anchor: Object3D;
    viewport: () => { width: number; height: number };
  },
): Bubble {
  const { camera, anchor, viewport } = opts;
  const el = document.createElement('div');
  el.className = 'nick-bubble';
  // A screen reader reads a new line once. The bubble is empty while it does not show.
  el.setAttribute('role', 'status');
  host.append(el);

  /** Seconds left until the fade ends. 0 or less: the bubble does not show. */
  let left = 0;
  let on = false;
  let w = 0;
  let h = 0;
  const p = new Vector3();

  function setOn(next: boolean): void {
    if (next === on) return;
    on = next;
    el.classList.toggle('on', on);
  }

  function hide(): void {
    left = 0;
    setOn(false);
    el.textContent = '';
  }

  return {
    say(text) {
      el.textContent = text;
      // Measure once for each line. It fades in at the first update, in its place.
      w = el.offsetWidth;
      h = el.offsetHeight;
      left = bubbleSeconds(text) + FADE;
    },
    hide,
    showing: () => left > 0,
    update(dt) {
      if (left <= 0) return;
      left -= dt;
      if (left <= 0) {
        hide();
        return;
      }

      anchor.getWorldPosition(p);
      p.y += LIFT;
      camera.updateMatrixWorld();
      p.project(camera);
      const { width, height } = viewport();
      const sx = ((p.x + 1) / 2) * width;
      const sy = ((1 - p.y) / 2) * height;
      const inside = p.z <= 1 && sx >= 0 && sx <= width && sy >= 0 && sy <= height;
      setOn(inside && left > FADE);
      if (!inside) return;
      // Centred over the point and kept inside the screen. The tail still points at the eagle.
      const x = Math.min(width - w - EDGE, Math.max(EDGE, sx - w / 2));
      const y = Math.min(height - h - EDGE, Math.max(EDGE, sy - h - TAIL));
      const tail = Math.min(w - TAIL_INSET, Math.max(TAIL_INSET, sx - x));
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      el.style.setProperty('--tail', `${tail.toFixed(1)}px`);
    },
  };
}
