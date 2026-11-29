// The small labels that rise from a figure during an act ("Sealed 17:08 ET", "3 buys, 1 sell"),
// and the banner of a read. A chip sits right above its figure's name tag, rises, holds, and
// fades. A figure has at most one chip: a newer one replaces the older. A chip never covers
// another tag or chip: it moves up above them. When its figure's tag is hidden, the chip hides
// too. Style: day.css (.yd-chip).
//
// The frame loop calls position() after the tags are placed. It writes a style only when it
// changed, and it reads a size only when a chip gets a new text.
import { type Object3D, Vector3 } from 'three';
import type { Box } from './hud';

export interface ChipFrame {
  toScreen(p: Vector3, out: Vector3): Vector3;
  width: number;
  height: number;
  /** True during a visit or a lift: the chips hide. */
  hidden: boolean;
  /** The boxes of the HUD: a chip that would cover one hides. */
  blockers: readonly Box[];
}

/** The tags of this frame. */
export interface ChipTags {
  /** The placed box of a tag, or null when it is hidden. */
  box(key: string): Box | null;
  /** The boxes of the tags shown this frame. */
  boxes(): readonly Box[];
}

export interface Chips {
  /**
   * Shows `text` for `hold` seconds. `key` is the key of the figure's tag (`arm:R`, `themis`);
   * a chip with no tag (the temple) sits `y` above `anchor`.
   */
  show(key: string, anchor: Object3D, y: number, text: string, hold: number): void;
  /** The banner of a read. It holds for a few seconds. */
  banner(text: string): void;
  /** Places the chips for this frame and steps their time (dt in wall seconds). */
  position(dt: number, f: ChipFrame, tags: ChipTags): void;
  /** Removes each chip and the banner at once (a jump). */
  clear(): void;
  dispose(): void;
}

interface Chip {
  /** The key of the figure's tag. */
  key: string;
  /** True for a chip with no tag (the temple, the eagle): it sits over its anchor. */
  free: boolean;
  el: HTMLElement;
  anchor: Object3D | null;
  y: number;
  /** Age in seconds; -1 when the chip is free. */
  t: number;
  hold: number;
  w: number;
  h: number;
  last: string;
}

/** The chip's rise and fade (s). */
const IN_S = 0.3;
const OUT_S = 0.5;
const GAP = 3;
const BANNER_S = 6;
const overlaps = (x: number, y: number, w: number, h: number, b: Box): boolean =>
  x < b.x + b.w + GAP && b.x < x + w + GAP && y < b.y + b.h + GAP && b.y < y + h + GAP;

export function createChips(layer: HTMLElement): Chips {
  const chips = new Map<string, Chip>();
  const world = new Vector3();
  const scr = new Vector3();
  const banner = document.createElement('p');
  banner.className = 'yd-banner';
  banner.setAttribute('role', 'status');
  layer.appendChild(banner);
  let bannerT = -1;
  /** The chip boxes placed this frame: the first `nPlaced` of a pool that only grows. */
  const placed: Box[] = [];
  let nPlaced = 0;

  function write(c: Chip, transform: string | null, opacity: string): void {
    const style = transform === null ? 'none' : `${transform}|${opacity}`;
    if (style === c.last) return;
    c.last = style;
    if (transform === null) {
      c.el.style.display = 'none';
      return;
    }
    c.el.style.display = '';
    c.el.style.transform = transform;
    c.el.style.opacity = opacity;
  }

  /** True when the box at (x, y) covers a tag other than `own`, or a chip placed before. */
  function covers(
    x: number,
    y: number,
    c: Chip,
    own: Box | null,
    tagBoxes: readonly Box[],
  ): Box | null {
    for (const b of tagBoxes) if (b !== own && overlaps(x, y, c.w, c.h, b)) return b;
    for (let i = 0; i < nPlaced; i++) {
      const b = placed[i]!;
      if (overlaps(x, y, c.w, c.h, b)) return b;
    }
    return null;
  }

  return {
    show(key, anchor, y, text, hold) {
      let c = chips.get(key);
      if (!c) {
        const el = document.createElement('div');
        el.className = 'yd-chip';
        el.style.display = 'none';
        layer.appendChild(el);
        const free = key === 'temple' || key === 'eagle';
        c = { key, free, el, anchor: null, y: 0, t: -1, hold: 0, w: 0, h: 0, last: '' };
        chips.set(key, c);
      }
      c.anchor = anchor;
      c.y = y;
      c.t = 0;
      c.hold = hold;
      if (c.el.textContent !== text) {
        c.el.textContent = text;
        c.el.style.display = '';
        c.w = c.el.offsetWidth;
        c.h = c.el.offsetHeight;
        c.last = '';
      }
    },
    banner(text) {
      banner.textContent = text;
      banner.classList.add('yd-on');
      bannerT = 0;
    },
    position(dt, f, tags) {
      if (bannerT >= 0) {
        bannerT += dt;
        if (bannerT > BANNER_S) {
          bannerT = -1;
          banner.classList.remove('yd-on');
        }
      }
      nPlaced = 0;
      const tagBoxes = tags.boxes();
      for (const c of chips.values()) {
        if (c.t < 0 || !c.anchor) continue;
        c.t += dt;
        const end = IN_S + c.hold + OUT_S;
        if (c.t >= end || !c.anchor.parent) {
          c.t = -1;
          write(c, null, '');
          continue;
        }
        if (f.hidden) {
          write(c, null, '');
          continue;
        }
        // Over its own tag; a chip with no tag sits over its anchor.
        let own: Box | null = null;
        let cx: number;
        let top: number;
        if (c.free) {
          c.anchor.getWorldPosition(world);
          world.y += c.y;
          f.toScreen(world, scr);
          if (scr.z > 1 || scr.x < 0 || scr.x > f.width || scr.y < 0 || scr.y > f.height) {
            write(c, null, '');
            continue;
          }
          cx = scr.x;
          top = scr.y;
        } else {
          own = tags.box(c.key);
          if (!own) {
            write(c, null, '');
            continue;
          }
          cx = own.x + own.w / 2;
          top = own.y;
        }
        const k = c.t < IN_S ? c.t / IN_S : c.t > IN_S + c.hold ? (end - c.t) / OUT_S : 1;
        const x = Math.min(f.width - 4 - c.w, Math.max(4, cx - c.w / 2));
        let y = top - c.h - GAP;
        // A chip that would cover another tag or a chip moves up above it.
        for (let n = 0; n < 10; n++) {
          const hit = covers(x, y, c, own, tagBoxes);
          if (!hit) break;
          y = hit.y - c.h - GAP;
        }
        let free = y >= 4 && !covers(x, y, c, own, tagBoxes);
        for (const b of f.blockers) if (free && overlaps(x, y, c.w, c.h, b)) free = false;
        if (!free) {
          write(c, null, '');
          continue;
        }
        const box = (placed[nPlaced++] ??= { x: 0, y: 0, w: 0, h: 0 });
        box.x = x;
        box.y = y;
        box.w = c.w;
        box.h = c.h;
        const rise = (1 - k) * 8;
        write(c, `translate(${x.toFixed(0)}px, ${(y + rise).toFixed(0)}px)`, k.toFixed(2));
      }
    },
    clear() {
      for (const c of chips.values()) {
        c.t = -1;
        write(c, null, '');
      }
      bannerT = -1;
      banner.classList.remove('yd-on');
    },
    dispose() {
      for (const c of chips.values()) c.el.remove();
      chips.clear();
      banner.remove();
    },
  };
}
