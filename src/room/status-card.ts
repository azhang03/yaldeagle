// The status card of Yaldidi, the eagle's mind, in Nick's room: the blocky tag "S3". A click on
// the eagle opens it, and it stays beside the eagle while the eagle moves. A see-through button
// over the eagle opens it from the keyboard. All text from the file is set with textContent.
import { Vector3, type Camera, type Object3D } from 'three';
import type { YaldidiNow } from '../yaldidi/data/contract';
import { ageText, moodStep, yaldidiStatus, type YaldidiStatus } from '../yaldidi/data/status';
import './status-card.css';

/** The gap between the card and the screen edge (px). */
const EDGE = 10;
/** The card stays under this line, so it does not cover the view toggle (px). */
const TOP = 56;
/** The gap between the eagle and the card on a wide screen, and over or under it on a tall one. */
const SIDE_GAP = 34;
const ABOVE_GAP = 34;
/** The tail stays this far from a corner of the card (px). */
const TAIL_INSET = 14;
/** The card reads the status again after this time (ms), so the age of the line moves on. */
const REFRESH_MS = 1000;

const STATE_TEXT = { awake: 'Awake', asleep: 'Asleep', away: 'Away' } as const;

/** A small eagle head in squares. Fixed markup, no text from the file. */
const FACE = `<svg viewBox="0 0 13 11" width="28" height="24" aria-hidden="true" shape-rendering="crispEdges">
  <rect x="0" y="0" width="10" height="11" fill="#2a2a2a"/><rect x="1" y="1" width="8" height="9" fill="#f2efe7"/>
  <rect x="6" y="3" width="1" height="2" fill="#1c1c1e"/><rect x="9" y="3" width="4" height="5" fill="#2a2a2a"/>
  <rect x="9" y="4" width="3" height="2" fill="#f6b92f"/><rect x="10" y="6" width="2" height="1" fill="#d98d15"/></svg>`;

export interface StatusCard {
  isOpen(): boolean;
  /** Opens the card. With `focus`, the card takes the focus (an open by the keyboard). */
  open(focus?: boolean): void;
  /** Closes the card. A focus inside the card goes back to the eagle button. */
  close(): void;
  toggle(focus?: boolean): void;
  /** False hides the eagle button and closes the card. True only while the eagle wanders. */
  setAvailable(available: boolean): void;
  /** Moves the card and the eagle button to the eagle, and shows a new status. Call it each frame. */
  update(): void;
}

function el(tag: string, cls: string, text?: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/** A label and a value, for example "Why" and the cause. */
function pair(tag: string, cls: string, key: string, value: string): HTMLElement {
  const e = el(tag, cls);
  e.append(el('span', 'nc-k', key), el('span', 'nc-v', value));
  return e;
}

/** Puts the children of the card for one status. */
function fill(card: HTMLElement, s: YaldidiStatus, nowMs: number): void {
  const stateKey = s.away ? 'away' : s.state;
  card.className = `nick-card nc-${stateKey}`;

  const head = el('div', 'nc-head');
  const face = el('span', 'nc-face');
  face.innerHTML = FACE;
  const state = el('span', 'nc-state');
  state.append(el('i', 'nc-dot'), document.createTextNode(STATE_TEXT[stateKey]));
  head.append(face, el('h2', 'nc-name', 'Yaldidi'), state);
  card.replaceChildren(head);

  if (s.away) {
    card.append(el('p', 'nc-away', 'Yaldidi is away right now.'));
    return;
  }

  if (s.mood) {
    const step = moodStep(s.mood);
    const mood = el('div', 'nc-mood');
    mood.dataset.step = String(step);
    const bar = el('span', 'nc-bar');
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', `Mood ${step} of 5`);
    for (let i = 1; i <= 5; i++) bar.append(el('i', i <= step ? 'on' : ''));
    mood.append(el('span', 'nc-k', 'Mood'), el('b', 'nc-word', s.mood.word), bar);
    card.append(mood, pair('p', 'nc-cause', 'Why', s.mood.because));
  }

  if (s.line) {
    const line = el('figure', 'nc-line');
    line.append(
      el('blockquote', 'nc-quote', s.line.text),
      pair('figcaption', 'nc-age', 'Said', ageText(nowMs - s.line.atMs)),
    );
    card.append(line);
  }

  if (s.wish) card.append(pair('p', 'nc-wish', 'Wishes for', s.wish));
}

/** A key that changes when the card must show other text. */
function textKey(s: YaldidiStatus, nowMs: number): string {
  if (s.away) return 'away';
  const age = s.line ? ageText(nowMs - s.line.atMs) : '';
  return JSON.stringify([s.state, s.mood, s.wish, s.line?.text, age]);
}

/**
 * The card in `host`, which covers the canvas. `head` and `feet` are points of the eagle. `file`
 * gives the newest file that the voice accepted, or null.
 */
export function createStatusCard(
  host: HTMLElement,
  opts: {
    camera: Camera;
    head: Object3D;
    feet: Object3D;
    viewport: () => { width: number; height: number };
    file: () => YaldidiNow | null;
  },
): StatusCard {
  const { camera, head, feet, viewport, file } = opts;

  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'nick-card-eagle';
  button.setAttribute('aria-label', 'Yaldidi: open its status card');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'nick-card');
  host.append(button);

  const card = el('section', 'nick-card');
  card.id = 'nick-card';
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', "Yaldidi's status");
  card.tabIndex = -1;
  card.hidden = true;
  host.append(card);

  let open = false;
  let available = true;
  let shownKey = '';
  let shownFile: YaldidiNow | null = null;
  let lastRead = -Infinity;
  let w = 0;
  let h = 0;
  const p = new Vector3();
  let buttonW = 0;
  let buttonH = 0;

  /** The screen point of a world point, in CSS pixels. */
  function screenOf(o: Object3D, width: number, height: number): { x: number; y: number } {
    o.getWorldPosition(p);
    p.project(camera);
    return { x: ((p.x + 1) / 2) * width, y: ((1 - p.y) / 2) * height };
  }

  /** Reads the status, and fills the card again when its text changes. */
  function read(force: boolean): void {
    const nowMs = Date.now();
    const f = file();
    if (!force && f === shownFile && nowMs - lastRead < REFRESH_MS) return;
    lastRead = nowMs;
    shownFile = f;
    const s = yaldidiStatus(f, nowMs);
    const key = textKey(s, nowMs);
    if (!force && key === shownKey) return;
    shownKey = key;
    fill(card, s, nowMs);
    w = card.offsetWidth;
    h = card.offsetHeight;
  }

  function close(): void {
    if (!open) return;
    open = false;
    const hadFocus = card.contains(document.activeElement);
    card.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (hadFocus) button.focus({ preventScroll: true });
  }

  function openCard(focus = false): void {
    if (open || !available) return;
    open = true;
    card.hidden = false;
    read(true);
    button.setAttribute('aria-expanded', 'true');
    place();
    if (focus) card.focus({ preventScroll: true });
  }

  /** Puts the eagle button over the eagle, and the card beside it inside the screen. */
  function place(): void {
    const { width, height } = viewport();
    const top = screenOf(head, width, height);
    const base = screenOf(feet, width, height);
    // The height of the eagle on screen. It grows with the zoom.
    const span = Math.max(30, base.y - top.y);

    const bw = Math.round(span * 0.9);
    const bh = Math.round(span + 20);
    if (bw !== buttonW || bh !== buttonH) {
      buttonW = bw;
      buttonH = bh;
      button.style.width = `${bw}px`;
      button.style.height = `${bh}px`;
    }
    button.style.transform = `translate(${(top.x - bw / 2).toFixed(1)}px, ${(top.y - 10).toFixed(1)}px)`;
    if (!open) return;

    const clamp = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);
    let x: number;
    let y: number;
    let side: string;
    let tail: number;
    if (width >= height) {
      // Beside the head: on the right, or on the left when the right has no room.
      const reach = span * 0.3 + SIDE_GAP;
      side = top.x + reach + w <= width - EDGE ? 'right' : 'left';
      x = side === 'right' ? top.x + reach : top.x - reach - w;
      x = clamp(x, EDGE, width - w - EDGE);
      y = clamp(top.y - 44, TOP, height - h - EDGE);
      tail = clamp(top.y + 6 - y, TAIL_INSET, h - TAIL_INSET);
    } else {
      // Over the head, or under the feet when the top has no room.
      side = top.y - h - ABOVE_GAP >= TOP ? 'above' : 'below';
      y = side === 'above' ? top.y - h - ABOVE_GAP : base.y + ABOVE_GAP;
      y = clamp(y, TOP, height - h - EDGE);
      x = clamp(top.x - w / 2, EDGE, width - w - EDGE);
      tail = clamp(top.x - x, TAIL_INSET, w - TAIL_INSET);
    }
    card.dataset.side = side;
    card.style.setProperty('--tail', `${tail.toFixed(1)}px`);
    card.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
  }

  // A click or a tap outside the card closes it. The canvas is not outside: the room's pointer
  // code decides there (a click on the eagle toggles the card).
  document.addEventListener(
    'pointerdown',
    (event) => {
      if (!open) return;
      const target = event.target;
      if (!(target instanceof Node) || card.contains(target) || target === button) return;
      if (target instanceof HTMLCanvasElement && host.contains(target)) return;
      close();
    },
    true,
  );
  // Esc closes the card first and does nothing else: the other handlers of Esc on the page look
  // at defaultPrevented. Capture, so this runs before them.
  addEventListener(
    'keydown',
    (event) => {
      if (!open || event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      close();
    },
    true,
  );
  // Enter or Space on the button. A click with the mouse cannot reach it (pointer-events: none).
  button.addEventListener('click', () => (open ? close() : openCard(true)));

  return {
    isOpen: () => open,
    open: openCard,
    close,
    toggle: (focus = false) => (open ? close() : openCard(focus)),
    setAvailable(next) {
      if (next === available) return;
      available = next;
      button.hidden = !next;
      if (!next) close();
    },
    update() {
      if (!available) return;
      if (open) read(false);
      place();
    },
  };
}
