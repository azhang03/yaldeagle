// The small labels that rise from a figure during an act ("Sealed 17:08 ET", "3 buys, 1 sell"),
// and the banner of a read. A chip sits over its figure's tag place, rises, holds, and fades. A
// figure has at most one chip: a newer one replaces the older. Style: day.css (.yd-chip).
//
// The frame loop calls position(). It writes a style only when it changed, and it reads a size
// only when a chip gets a new text.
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

export interface Chips {
  /** Shows `text` over `anchor`, `y` above its origin, for `hold` seconds. */
  show(key: string, anchor: Object3D, y: number, text: string, hold: number): void;
  /** The banner of a read. It holds for a few seconds. */
  banner(text: string): void;
  /** Places the chips for this frame and steps their time (dt in wall seconds). */
  position(dt: number, f: ChipFrame): void;
  /** Removes each chip and the banner at once (a jump). */
  clear(): void;
  dispose(): void;
}

interface Chip {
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
/** The room for the name tag under a chip (px). */
const TAG_ROOM = 56;
const BANNER_S = 6;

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
  const placed: { x: number; y: number; w: number; h: number }[] = [];
  let nPlaced = 0;

  function write(c: Chip, style: string): void {
    if (style === c.last) return;
    c.last = style;
    if (style === 'none') {
      c.el.style.display = 'none';
      return;
    }
    const [transform, opacity] = style.split('|');
    c.el.style.display = '';
    c.el.style.transform = transform ?? '';
    c.el.style.opacity = opacity ?? '1';
  }

  return {
    show(key, anchor, y, text, hold) {
      let c = chips.get(key);
      if (!c) {
        const el = document.createElement('div');
        el.className = 'yd-chip';
        el.style.display = 'none';
        layer.appendChild(el);
        c = { el, anchor: null, y: 0, t: -1, hold: 0, w: 0, h: 0, last: '' };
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
    position(dt, f) {
      if (bannerT >= 0) {
        bannerT += dt;
        if (bannerT > BANNER_S) {
          bannerT = -1;
          banner.classList.remove('yd-on');
        }
      }
      nPlaced = 0;
      for (const c of chips.values()) {
        if (c.t < 0 || !c.anchor) continue;
        c.t += dt;
        const end = IN_S + c.hold + OUT_S;
        if (c.t >= end || !c.anchor.parent) {
          c.t = -1;
          write(c, 'none');
          continue;
        }
        if (f.hidden) {
          write(c, 'none');
          continue;
        }
        c.anchor.getWorldPosition(world);
        world.y += c.y;
        f.toScreen(world, scr);
        if (scr.z > 1 || scr.x < 0 || scr.x > f.width || scr.y < 0 || scr.y > f.height) {
          write(c, 'none');
          continue;
        }
        const k = c.t < IN_S ? c.t / IN_S : c.t > IN_S + c.hold ? (end - c.t) / OUT_S : 1;
        const rise = (1 - k) * 10;
        let x = Math.min(f.width - 4 - c.w, Math.max(4, scr.x - c.w / 2));
        let y = Math.max(4, scr.y - TAG_ROOM - c.h + rise);
        // A chip whose figure is beside a card slides along, clear of the card.
        for (const b of f.blockers) {
          if (!(x < b.x + b.w && b.x < x + c.w && y < b.y + b.h && b.y < y + c.h)) continue;
          if (scr.x >= b.x + b.w) x = b.x + b.w + 4;
          else if (scr.x <= b.x) x = b.x - c.w - 4;
        }
        // A chip that would cover a chip placed before it moves up above it.
        for (let n = 0, moved = true; moved && n < 8; n++) {
          moved = false;
          for (let i = 0; i < nPlaced; i++) {
            const o = placed[i]!;
            if (x < o.x + o.w && o.x < x + c.w && y < o.y + o.h + 3 && o.y < y + c.h + 3) {
              y = o.y - c.h - 3;
              moved = true;
            }
          }
        }
        let free = y >= 4;
        for (const b of f.blockers) {
          if (x < b.x + b.w && b.x < x + c.w && y < b.y + b.h && b.y < y + c.h) free = false;
        }
        if (!free) {
          write(c, 'none');
          continue;
        }
        const box = (placed[nPlaced++] ??= { x: 0, y: 0, w: 0, h: 0 });
        box.x = x;
        box.y = y;
        box.w = c.w;
        box.h = c.h;
        write(c, `translate(${x.toFixed(0)}px, ${y.toFixed(0)}px)|${k.toFixed(2)}`);
      }
    },
    clear() {
      for (const c of chips.values()) {
        c.t = -1;
        write(c, 'none');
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
