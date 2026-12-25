// The name tags over the living and their speech bubbles. They follow the 3D points on the
// screen each frame. Style: tags.css. All text goes in as text, never as HTML.
import type { Vector3 } from 'three';
import type { BoxStage } from '../../lib/box-stage';
import type { Tone } from '../director';

export interface Tags<K extends string> {
  /** The line under the name: a plain word for the state, and more detail. */
  setLine(key: K, line: string | null, detail: string | null, tone: Tone): void;
  /** Shows a bubble for some seconds (Infinity: until the next one). null hides it. */
  say(key: K, text: string | null, secs?: number): void;
  clearBubbles(): void;
  /** Places everything for this frame. `top`: no tag goes above this (px). */
  position(dt: number, f: { visiting: boolean; top: number }): void;
}

interface Item {
  /** The place on the screen that the element has now. */
  x: number;
  y: number;
  root: HTMLElement;
  line: HTMLElement;
  detail: HTMLElement;
  bubble: HTMLElement;
  /** The seconds that the bubble still shows. */
  left: number;
  shown: string;
}

export function createTags<K extends string>(
  layer: HTMLElement,
  deps: {
    stage: BoxStage;
    keys: readonly K[];
    name(key: K): string;
    /** The point over the head, or null when the character is not in the scene. */
    anchor(key: K): Vector3 | null;
    /** A big tag that always shows. The other names hide on a tall screen. */
    lead(key: K): boolean;
    onTap(key: K): void;
  },
): Tags<K> {
  const items = new Map<K, Item>();
  for (const key of deps.keys) {
    const root = document.createElement('div');
    root.className = `ya-name${deps.lead(key) ? ' ya-name-lead' : ''}`;
    const bubble = document.createElement('div');
    bubble.className = 'ya-bubble';
    bubble.hidden = true;
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'ya-name-chip';
    const name = document.createElement('b');
    name.textContent = deps.name(key);
    const line = document.createElement('span');
    const detail = document.createElement('span');
    line.hidden = detail.hidden = true;
    chip.append(name, line, detail);
    chip.addEventListener('click', () => deps.onTap(key));
    root.append(bubble, chip);
    layer.append(root);
    items.set(key, { x: NaN, y: NaN, root, line, detail, bubble, left: 0, shown: '' });
  }

  return {
    setLine(key, line, detail, tone) {
      const it = items.get(key);
      if (!it) return;
      const shown = `${tone}|${line ?? ''}|${detail ?? ''}`;
      if (it.shown === shown) return;
      it.shown = shown;
      it.line.textContent = line;
      it.line.hidden = !line;
      it.detail.textContent = detail;
      it.detail.hidden = !detail;
      it.root.dataset.tone = tone;
    },
    say(key, text, secs = 3.2) {
      const it = items.get(key);
      if (!it) return;
      it.left = text === null ? 0 : secs;
      if (text !== null && it.bubble.textContent !== text) it.bubble.textContent = text;
      if (it.bubble.hidden !== (text === null)) it.bubble.hidden = text === null;
    },
    clearBubbles() {
      for (const it of items.values()) {
        it.left = 0;
        it.bubble.hidden = true;
      }
    },
    position(dt, { visiting, top }) {
      const { width } = deps.stage.size();
      for (const [key, it] of items) {
        if (it.left > 0) {
          it.left -= dt;
          if (it.left <= 0) it.bubble.hidden = true;
        }
        const p = visiting ? null : deps.anchor(key);
        const s = p ? deps.stage.toScreen(p) : null;
        const on = s !== null && !s.behind && s.x > -40 && s.x < width + 40;
        if (it.root.hidden === on) it.root.hidden = !on;
        if (!s || !on) continue;
        const y = Math.max(s.y, top);
        // Half a pixel shows no difference, and most of the characters stand still.
        if (Math.abs(s.x - it.x) < 0.5 && Math.abs(y - it.y) < 0.5) continue;
        it.x = s.x;
        it.y = y;
        it.root.style.transform = `translate(${s.x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      }
    },
  };
}
