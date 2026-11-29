// The name tags over the figures: the name over the arm ("PYTHIA" over "R"), in the look of the
// mockup. Each frame the tags follow their figures. The rule for a crowded screen: the tags of
// far figures shrink, the nearest figure places its tag first, and a tag that would cover a
// placed tag moves up above it. A tag that would then cover the toggle or a card hides.
import { type Object3D, Vector3 } from 'three';
import type { Box } from './hud';

export interface TagSpec {
  readonly key: string;
  readonly name: string;
  /** The second line: the arm, or what the figure holds. */
  readonly sub: string;
  /** 'god' for Themis and Tyche, 'unknown' for an unknown god, 'place' for a landmark. */
  readonly kind: 'arm' | 'god' | 'unknown' | 'place';
  /** The color of the band of an unknown god's tag. */
  readonly tint?: string;
  /** The tag sits `y` above this object's origin. */
  readonly anchor: Object3D;
  readonly y: number;
  onTap(): void;
  /** The pointer went onto the tag (true) or off it (false). */
  onHover?(on: boolean): void;
}

export interface Tags {
  add(spec: TagSpec): void;
  remove(key: string): void;
  /** Marks the tag of this key as the one under the mouse, or none (null). */
  setHot(key: string | null): void;
  /**
   * Sets the small fact line under the arm of this key's tag, or removes it (null). The text
   * goes in as text. A change measures the tag again.
   */
  setFact(key: string, text: string | null): void;
  /**
   * Places the tags for this frame. `toScreen` writes the canvas px of a world point (z above
   * 1: behind the camera). `camera` gives the distance for the shrink.
   */
  position(f: {
    toScreen(p: Vector3, out: Vector3): Vector3;
    camera: Vector3;
    width: number;
    height: number;
    hidden: boolean;
    blockers: readonly Box[];
    top: number;
  }): void;
  /**
   * The box (canvas px, after the shrink) that the last position() placed for this key's tag,
   * or null when the tag is hidden, off the screen, or there is no tag. The object is reused.
   */
  box(key: string): Box | null;
  /** The boxes of the tags shown this frame. The array and its boxes are reused. */
  boxes(): readonly Box[];
  /** Moves the keyboard focus to this key's tag, so a closed document returns it there. */
  focus(key: string): boolean;
  /** Measures the tag sizes again (after a resize or a font load). */
  measure(): void;
  dispose(): void;
}

interface Tag {
  spec: TagSpec;
  el: HTMLButtonElement;
  w: number;
  h: number;
  /** This frame: the screen box, the depth, and the scale. */
  x: number;
  y: number;
  sw: number;
  sh: number;
  depth: number;
  scale: number;
  show: boolean;
  /** The last style written, so a still tag writes nothing. */
  last: string;
  /** The fact line, made on the first fact. */
  fact: HTMLElement | null;
  /** The box placed this frame, or null. */
  box: Box | null;
}

const GAP = 3;
/** Tags shrink from full size at NEAR_D to the smallest size at FAR_D (world units). */
const NEAR_D = 16;
const FAR_D = 42;
const MIN_SCALE = 0.72;

const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.w + GAP && b.x < a.x + a.w + GAP && a.y < b.y + b.h + GAP && b.y < a.y + a.h + GAP;

/**
 * `grab` hands a press on a tag to the stage, so a drag or a pinch that starts on a tag still
 * turns or zooms the scene. A tap on the tag runs its onTap.
 */
export function createTags(
  layer: HTMLElement,
  grab: (ev: PointerEvent, tap: () => void) => void,
): Tags {
  const tags = new Map<string, Tag>();
  const order: Tag[] = [];
  /** The boxes placed this frame: the first `nPlaced` of a pool that only grows. */
  const placed: Box[] = [];
  let nPlaced = 0;
  const world = new Vector3();
  const scr = new Vector3();
  const probe: Box = { x: 0, y: 0, w: 0, h: 0 };
  /** The boxes shown this frame, for box() and boxes(). */
  const shown: Box[] = [];

  function measureTag(t: Tag): void {
    t.w = t.el.offsetWidth;
    t.h = t.el.offsetHeight;
  }

  function write(t: Tag, style: string): void {
    if (style === t.last) return;
    t.last = style;
    if (style === 'none') {
      t.el.style.display = 'none';
      return;
    }
    t.el.style.display = '';
    t.el.style.transform = style;
  }

  return {
    add(spec) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `yd-tag yd-tag-${spec.kind}`;
      const b = document.createElement('b');
      b.textContent = spec.name;
      const s = document.createElement('span');
      s.textContent = spec.sub;
      el.append(b, s);
      if (spec.tint) el.style.setProperty('--yd-tint', spec.tint);
      el.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        grab(ev, () => spec.onTap());
      });
      // The right button moves the view (stage.ts), so it opens no menu over a tag.
      el.addEventListener('contextmenu', (ev) => ev.preventDefault());
      // A click with no pointer (detail 0) comes from the keyboard.
      el.addEventListener('click', (ev) => {
        if (ev.detail === 0) spec.onTap();
      });
      el.addEventListener('pointerenter', () => spec.onHover?.(true));
      el.addEventListener('pointerleave', () => spec.onHover?.(false));
      layer.appendChild(el);
      const t: Tag = {
        spec,
        el,
        w: 0,
        h: 0,
        x: 0,
        y: 0,
        sw: 0,
        sh: 0,
        depth: 0,
        scale: 1,
        show: false,
        last: '',
        fact: null,
        box: null,
      };
      measureTag(t);
      tags.set(spec.key, t);
      order.push(t);
    },
    remove(key) {
      const t = tags.get(key);
      if (!t) return;
      t.el.remove();
      tags.delete(key);
      order.splice(order.indexOf(t), 1);
    },
    setHot(key) {
      for (const t of order) t.el.classList.toggle('yd-tag-hot', t.spec.key === key);
    },
    setFact(key, text) {
      const t = tags.get(key);
      if (!t || (t.fact?.textContent ?? null) === text) return;
      if (text === null) {
        t.fact?.remove();
        t.fact = null;
      } else {
        if (!t.fact) {
          t.fact = document.createElement('i');
          t.fact.className = 'yd-tag-fact';
          t.el.appendChild(t.fact);
        }
        t.fact.textContent = text;
      }
      const shown = t.el.style.display !== 'none';
      if (!shown) t.el.style.display = '';
      measureTag(t);
      if (!shown) t.el.style.display = 'none';
    },
    position({ toScreen, camera, width, height, hidden, blockers, top }) {
      // A tall screen (a phone) keeps each tag at full size: its text is small already.
      const shrink = width >= height;
      for (const t of order) {
        t.show = false;
        t.box = null;
        if (hidden) continue;
        if (!t.w) measureTag(t);
        t.spec.anchor.getWorldPosition(world);
        world.y += t.spec.y;
        t.depth = world.distanceTo(camera);
        toScreen(world, scr);
        if (scr.z > 1 || scr.x < -20 || scr.x > width + 20 || scr.y < 0 || scr.y > height + 40)
          continue;
        // A landmark at the screen's edge (the treasury and the stele on a phone) shows no tag:
        // the tag would stand beside the landmark, not over it.
        if (t.spec.kind === 'place' && (scr.x < t.w / 2 || scr.x > width - t.w / 2)) continue;
        const k = Math.min(1, Math.max(0, (t.depth - NEAR_D) / (FAR_D - NEAR_D)));
        t.scale = shrink ? 1 - (1 - MIN_SCALE) * k : 1;
        t.sw = t.w * t.scale;
        t.sh = t.h * t.scale;
        t.x = Math.min(width - 4 - t.sw, Math.max(4, scr.x - t.sw / 2));
        t.y = scr.y - t.sh - 4;
        t.show = true;
      }
      // The nearest figure places its tag first.
      order.sort((a, b) => a.depth - b.depth);
      nPlaced = 0;
      shown.length = 0;
      for (const t of order) {
        if (!t.show) {
          write(t, 'none');
          continue;
        }
        probe.x = t.x;
        probe.y = t.y;
        probe.w = t.sw;
        probe.h = t.sh;
        for (let n = 0, moved = true; moved && n < 12; n++) {
          moved = false;
          for (let i = 0; i < nPlaced; i++) {
            const o = placed[i]!;
            if (overlaps(probe, o)) {
              probe.y = o.y - probe.h - GAP;
              moved = true;
            }
          }
        }
        let free = probe.y >= top;
        for (const b of blockers) if (free && overlaps(probe, b)) free = false;
        if (!free) {
          write(t, 'none');
          continue;
        }
        const box = (placed[nPlaced++] ??= { x: 0, y: 0, w: 0, h: 0 });
        Object.assign(box, probe);
        t.box = box;
        shown.push(box);
        write(
          t,
          `translate(${probe.x.toFixed(1)}px, ${probe.y.toFixed(1)}px) scale(${t.scale.toFixed(3)})`,
        );
      }
    },
    box: (key) => tags.get(key)?.box ?? null,
    boxes: () => shown,
    focus(key) {
      const t = tags.get(key);
      if (!t || t.el.style.display === 'none') return false;
      t.el.focus({ preventScroll: true });
      return true;
    },
    measure() {
      for (const t of order) {
        const shown = t.el.style.display !== 'none';
        if (!shown) t.el.style.display = '';
        measureTag(t);
        if (!shown) t.el.style.display = 'none';
      }
    },
    dispose() {
      for (const t of order) t.el.remove();
      tags.clear();
      order.length = 0;
    },
  };
}
