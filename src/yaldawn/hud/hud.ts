// The HUD of the sky: the title card with the read card, the status line, and the menu "The
// record"; the hint; and the card of a visit. The DOM sits over the canvas. The HUD also tells
// the camera which part of the screen is free, and tells the tags where they must not go.
//
// Feed text goes in with textContent only. A setter writes the DOM only when its text changes.
import type { PageTarget } from '../pages/shell';
import type { Free } from '../scene/stage';
import type { MenuGroup, ReadCard, StatusCard } from './lines';

/** The text of a visit card. */
export interface CardContent {
  /** The small line above the name: the arm, or what the landmark holds. */
  kicker: string;
  name: string;
  line: string;
  /** The color of the band at the top of the card, or null for gold. */
  tint?: string | null;
}

/** A screen rectangle in px. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Hud {
  /** Opens the card with this content, or closes it (null). It eases in and out. */
  showCard(content: CardContent | null): void;
  /** Runs when the visitor closes the card with its button. */
  onClose(fn: () => void): void;
  /**
   * The free part of the screen for the camera, for the home view or a visit. `side` is the
   * width (px) that a document covers on the right of a wide screen, or 0 for the visit card.
   */
  free(visiting: boolean, side?: number): Free;
  /** The boxes that the tags must not cover: the toggle, the cards, the menu, and the dock. */
  readonly blockers: readonly Box[];
  /** The top edge for the tags (px): under the view toggle. */
  readonly top: number;
  /** Measures the HUD again. Call it after a resize. */
  measure(): void;
  /** The read card in the title card. */
  setRead(card: ReadCard): void;
  /** The status line under the read card, or null to hide it. */
  setStatus(card: StatusCard | null): void;
  /** The entries of the menu "The record". */
  setMenu(groups: readonly MenuGroup[]): void;
  /** Runs when the visitor picks a document: the read card or an entry of the menu. */
  onOpenPage(fn: (target: PageTarget) => void): void;
  closeMenu(): void;
  /**
   * The dock at the bottom of the screen (the replay bar), or null. free() leaves room above
   * it, and the tags keep off it.
   */
  setDock(el: HTMLElement | null): void;
}

/** The view toggle is 40 px high, 10 px from the top. */
const TOGGLE_BOTTOM = 56;

const HTML = `
<header class="yd-title yd-stone">
  <h1>YALDAWN</h1>
  <p class="yd-sub">The oracle on trial</p>
  <p class="yd-intro"><span class="yd-long">Research arms trade US stocks with <b>paper money</b>, $1,000 each. A test that was fixed before the first trade checks whether the oracle really sees.</span><span class="yd-short">Research arms trade US stocks with <b>paper money</b>, $1,000 each.</span></p>
  <button class="yd-read" type="button" disabled>
    <span class="yd-read-kicker">The read</span>
    <span class="yd-read-lines"></span>
    <span class="yd-read-short"></span>
  </button>
  <div class="yd-status" hidden></div>
  <button class="yd-menu-btn" type="button" aria-expanded="false" aria-controls="yd-menu">
    <span class="yd-menu-icon" aria-hidden="true"></span>The record
  </button>
</header>
<nav class="yd-menu yd-stone" id="yd-menu" aria-label="The record">
  <div class="yd-menu-body">
    <div class="yd-menu-status"></div>
    <div class="yd-menu-groups"></div>
  </div>
</nav>
<p class="yd-hint">Drag to turn. Pinch or scroll to zoom. Tap a figure.</p>
<aside class="yd-card yd-stone" aria-live="polite">
  <button class="yd-close" type="button" aria-label="Close">&#x2715;</button>
  <p class="yd-kicker"></p>
  <h2 class="yd-name"></h2>
  <p class="yd-line"></p>
</aside>`;

/**
 * The layout box of an element in the HUD layer. A lift moves the whole view with a transform,
 * so the client rectangle would be off by the move; the layout box is not.
 */
function boxOf(el: HTMLElement): Box {
  return { x: el.offsetLeft, y: el.offsetTop, w: el.offsetWidth, h: el.offsetHeight };
}

/** Puts one element for each line into `host`, with the class `cls`. */
function lines(host: HTMLElement, tag: string, cls: string, texts: readonly string[]): void {
  host.replaceChildren(
    ...texts.map((t) => {
      const el = document.createElement(tag);
      el.className = cls;
      el.textContent = t;
      return el;
    }),
  );
}

export function createHud(host: HTMLElement): Hud {
  const layer = document.createElement('div');
  layer.className = 'yd-hud';
  layer.innerHTML = HTML;
  host.appendChild(layer);
  const q = <E extends HTMLElement>(sel: string): E => {
    const el = layer.querySelector<E>(sel);
    if (!el) throw new Error(`The sky HUD has no ${sel}.`);
    return el;
  };
  const title = q('.yd-title');
  const hint = q('.yd-hint');
  const card = q('.yd-card');
  const kicker = q('.yd-kicker');
  const name = q('.yd-name');
  const line = q('.yd-line');
  const close = q<HTMLButtonElement>('.yd-close');
  const read = q<HTMLButtonElement>('.yd-read');
  const readLines = q('.yd-read-lines');
  const readShort = q('.yd-read-short');
  const status = q('.yd-status');
  const menuBtn = q<HTMLButtonElement>('.yd-menu-btn');
  const menu = q('.yd-menu');
  const menuStatus = q('.yd-menu-status');
  const menuGroups = q('.yd-menu-groups');
  const menuBody = q('.yd-menu-body');
  const closeFns: (() => void)[] = [];
  const pageFns: ((t: PageTarget) => void)[] = [];
  close.addEventListener('click', () => {
    for (const fn of closeFns) fn();
  });
  const openPage = (t: PageTarget): void => {
    closeMenu();
    for (const fn of pageFns) fn(t);
  };
  read.addEventListener('click', () => openPage({ page: 'read' }));

  let open = false;
  let menuOpen = false;
  let dock: HTMLElement | null = null;
  let titleBox: Box = { x: 0, y: 0, w: 0, h: 0 };
  let cardBox: Box = { x: 0, y: 0, w: 0, h: 0 };
  let hintBox: Box = { x: 0, y: 0, w: 0, h: 0 };
  let dockBox: Box = { x: 0, y: 0, w: 0, h: 0 };
  const blockers: Box[] = [];

  function measure(): void {
    titleBox = boxOf(title);
    hintBox = boxOf(hint);
    // The card may still ease in: its layout box is the place it ends at.
    cardBox = boxOf(card);
    // The dock may sit in another layer, but it fills the same view.
    dockBox = dock && dock.offsetParent ? boxOf(dock) : { x: 0, y: 0, w: 0, h: 0 };
    blockers.length = 0;
    const w = innerWidth;
    blockers.push({ x: w / 2 - 110, y: 0, w: 220, h: TOGGLE_BOTTOM });
    if (titleBox.w > 0) blockers.push(titleBox);
    if (open && cardBox.w > 0) blockers.push(cardBox);
    if (menuOpen) blockers.push(boxOf(menu));
    if (dockBox.w > 0) blockers.push(dockBox);
  }

  // ---------------------------------------------------------------- the menu
  function onOutside(ev: PointerEvent): void {
    const t = ev.target as Node | null;
    if (t && (menu.contains(t) || menuBtn.contains(t))) return;
    closeMenu();
  }
  function onKey(ev: KeyboardEvent): void {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopImmediatePropagation();
    closeMenu();
    menuBtn.focus({ preventScroll: true });
  }
  function setMenuOpen(on: boolean): void {
    if (on === menuOpen) return;
    menuOpen = on;
    menu.classList.toggle('yd-open', on);
    menuBtn.setAttribute('aria-expanded', String(on));
    if (on) {
      menu.style.setProperty('--yd-menu-top', `${titleBox.y + titleBox.h + 8}px`);
      menuBody.scrollTop = 0;
      document.addEventListener('pointerdown', onOutside, true);
      // Capture, so the Escape closes the menu before the scene leaves a visit.
      addEventListener('keydown', onKey, true);
    } else {
      document.removeEventListener('pointerdown', onOutside, true);
      removeEventListener('keydown', onKey, true);
    }
    measure();
  }
  function closeMenu(): void {
    setMenuOpen(false);
  }
  menuBtn.addEventListener('click', () => {
    measure();
    setMenuOpen(!menuOpen);
  });

  function itemButton(label: string, sub: string | undefined, target: PageTarget): HTMLElement {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'yd-menu-item';
    const l = document.createElement('span');
    l.textContent = label;
    b.appendChild(l);
    if (sub) {
      const s = document.createElement('small');
      s.textContent = sub;
      b.appendChild(s);
    }
    b.addEventListener('click', () => openPage(target));
    return b;
  }

  // ---------------------------------------------------------------- the texts
  let readKey = '';
  let statusKey = '';

  // The phone layout of sky.css: the title on top and the card at the bottom.
  const narrow = matchMedia('(max-width: 760px)');

  return {
    showCard(content) {
      open = content !== null;
      layer.classList.toggle('yd-visiting', open);
      if (content) {
        kicker.textContent = content.kicker;
        name.textContent = content.name;
        line.textContent = content.line;
        if (content.tint) card.style.setProperty('--yd-accent', content.tint);
        else card.style.removeProperty('--yd-accent');
        card.scrollTop = 0;
      }
      card.classList.toggle('yd-open', open);
      measure();
    },
    onClose(fn) {
      closeFns.push(fn);
    },
    free(visiting, side = 0) {
      measure();
      let bottom = hintBox.h > 0 ? layer.clientHeight - hintBox.y + 4 : 0;
      if (dockBox.h > 0) bottom = Math.max(bottom, layer.clientHeight - dockBox.y + 4);
      if (narrow.matches) {
        if (visiting) return { left: 0, top: TOGGLE_BOTTOM, right: 0, bottom: cardBox.h + 8 };
        return { left: 0, top: titleBox.y + titleBox.h + 4, right: 0, bottom };
      }
      if (visiting)
        return { left: 0, top: TOGGLE_BOTTOM, right: (side || cardBox.w) + 28, bottom: 0 };
      return { left: 0, top: TOGGLE_BOTTOM, right: 0, bottom };
    },
    blockers,
    top: TOGGLE_BOTTOM,
    measure,
    setRead(c) {
      const key = `${c.opens}\n${c.short}\n${c.lines.join('\n')}`;
      if (key === readKey) return;
      readKey = key;
      lines(readLines, 'span', 'yd-read-line', c.lines);
      readShort.textContent = c.short;
      read.disabled = !c.opens;
      read.classList.toggle('yd-read-note', !c.opens);
      measure();
    },
    setStatus(c) {
      const texts = c ? [c.sessions, c.feed] : [];
      const key = c ? `${texts.join('\n')}\n${c.stale ?? ''}` : '';
      if (key === statusKey) return;
      statusKey = key;
      for (const el of [status, menuStatus]) {
        lines(el, 'p', 'yd-status-line', texts);
        if (c?.stale) {
          const p = document.createElement('p');
          p.className = 'yd-status-stale';
          const icon = document.createElement('span');
          icon.className = 'yd-stale-icon';
          icon.setAttribute('aria-hidden', 'true');
          icon.textContent = '!';
          p.append(icon, c.stale);
          el.appendChild(p);
        }
      }
      status.hidden = !c;
      measure();
    },
    setMenu(groups) {
      menuGroups.replaceChildren(
        ...groups.map((g) => {
          const sec = document.createElement('section');
          sec.className = 'yd-menu-group';
          const h = document.createElement('h3');
          h.textContent = g.title;
          sec.appendChild(h);
          for (const it of g.items) sec.appendChild(itemButton(it.label, it.sub, it.target));
          if (g.more?.length) {
            const more = g.more;
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'yd-menu-more';
            b.textContent = `Older (${more.length})`;
            b.addEventListener('click', () => {
              b.replaceWith(...more.map((it) => itemButton(it.label, it.sub, it.target)));
            });
            sec.appendChild(b);
          }
          return sec;
        }),
      );
    },
    onOpenPage(fn) {
      pageFns.push(fn);
    },
    closeMenu,
    setDock(el) {
      dock = el;
      layer.classList.toggle('yd-has-dock', el !== null);
      measure();
    },
  };
}
