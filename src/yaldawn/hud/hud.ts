// The HUD of the sky: the title card, the hint, and the card of a visit. The DOM sits over the
// canvas. The HUD also tells the camera which part of the screen is free, and tells the tags
// where they must not go.
import type { Free } from '../scene/stage';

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
  /** The free part of the screen for the camera, for the home view or a visit. */
  free(visiting: boolean): Free;
  /** The boxes that the tags must not cover: the toggle and the cards. */
  readonly blockers: readonly Box[];
  /** The top edge for the tags (px): under the view toggle. */
  readonly top: number;
  /** Measures the HUD again. Call it after a resize. */
  measure(): void;
}

/** The view toggle is 40 px high, 10 px from the top. */
const TOGGLE_BOTTOM = 56;

const HTML = `
<header class="yd-title yd-stone">
  <h1>YALDAWN</h1>
  <p class="yd-sub">The oracle on trial</p>
  <p class="yd-intro"><span class="yd-long">Research arms trade US stocks with <b>paper money</b>, $1,000 each. A test that was fixed before the first trade checks whether the oracle really sees.</span><span class="yd-short">Research arms trade US stocks with <b>paper money</b>, $1,000 each.</span></p>
  <p class="yd-state">The record opens here soon.</p>
</header>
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
  const closeFns: (() => void)[] = [];
  close.addEventListener('click', () => {
    for (const fn of closeFns) fn();
  });

  let open = false;
  let titleBox: Box = { x: 0, y: 0, w: 0, h: 0 };
  let cardBox: Box = { x: 0, y: 0, w: 0, h: 0 };
  let hintBox: Box = { x: 0, y: 0, w: 0, h: 0 };
  const blockers: Box[] = [];

  function measure(): void {
    titleBox = boxOf(title);
    hintBox = boxOf(hint);
    // The card may still ease in: its layout box is the place it ends at.
    cardBox = boxOf(card);
    blockers.length = 0;
    const w = innerWidth;
    blockers.push({ x: w / 2 - 110, y: 0, w: 220, h: TOGGLE_BOTTOM });
    if (titleBox.w > 0) blockers.push(titleBox);
    if (open && cardBox.w > 0) blockers.push(cardBox);
  }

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
    free(visiting) {
      measure();
      const bottom = hintBox.h > 0 ? layer.clientHeight - hintBox.y + 4 : 0;
      if (narrow.matches) {
        if (visiting) return { left: 0, top: TOGGLE_BOTTOM, right: 0, bottom: cardBox.h + 8 };
        return { left: 0, top: titleBox.y + titleBox.h + 4, right: 0, bottom };
      }
      if (visiting) return { left: 0, top: TOGGLE_BOTTOM, right: cardBox.w + 28, bottom: 0 };
      return { left: 0, top: TOGGLE_BOTTOM, right: 0, bottom };
    },
    blockers,
    top: TOGGLE_BOTTOM,
    measure,
  };
}
