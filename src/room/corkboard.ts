// The open corkboard of Nick's room, the look "R2-A2": a walnut frame and dark cork over the scene,
// with the pinned notes of the board file as torn paper held by masking tape, the replies of
// Yaldidi on tags, and the stickers with their "why" labels. The board has one design size and one
// scale, so it never scrolls. Under a scale of 0.75 a tap lifts a note to reading size. The blank
// slip on the ledge opens the form for a new note. The room loads this module when a visitor opens
// the board. All text from the file is set with textContent; a sticker is the site's own drawing.
import type { YaldidiBoard, YaldidiPin } from '../yaldidi/data/contract';
import { YALDIDI_BOARD_PLACES } from '../yaldidi/data/contract';
import { NOTE_MAX_NAME, NOTE_MAX_TEXT, NOTE_ROUTE } from '../yaldidi/note';
import { noteLook } from '../yaldidi/note-look';
import { sticker } from '../yaldidi/stickers';
import './corkboard.css';

/** The design size of the board (frame and cork) in CSS px. It fits 1280 by 720 at scale 1. */
const DESIGN_W = 1240;
const DESIGN_H = 580;
/** Below this scale the text on the board is too small to read, so a tap lifts a note. */
const LIFT_BELOW = 0.75;
/** A screen at most this wide is narrow: smaller margins and a lower ledge. */
const NARROW = 560;

const TEXT = {
  slip: 'Leave Yaldidi a note',
  hint: 'Yaldidi reads up to 30 notes a day. It pins the ones it likes, where all visitors see them.',
  sent: 'Yaldidi will read it.',
  busy: 'That is enough notes for now.',
  off: 'Yaldidi takes no notes now.',
  failed: 'The note did not go. Try again later.',
} as const;

type FormState = 'closed' | 'open' | 'sending' | 'sent' | 'busy' | 'off' | 'failed';

const CLOSE_SVG =
  '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 3 L13 13 M13 3 L3 13" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';
const PEN = `<svg viewBox="0 0 70 90" width="44" height="56" aria-hidden="true"><path d="M8 0 C 6 20 20 30 30 38" stroke="#a2865e" stroke-width="1.6" fill="none"/><g transform="rotate(38 40 55)"><rect x="34" y="20" width="11" height="58" rx="5" fill="#2f5aa8"/><rect x="34" y="20" width="11" height="10" rx="4" fill="#24467f"/><rect x="43" y="22" width="3" height="22" rx="1.5" fill="#c9ced8"/><polygon points="35,78 44,78 39.5,88" fill="#e8e1d4"/><circle cx="39.5" cy="88" r="1.3" fill="#24467f"/></g></svg>`;

export interface Corkboard {
  /** Opens the board with the newest file (null: no file yet). */
  open(board: YaldidiBoard | null): void;
  /** Closes the board, with its form and a lifted note. */
  close(): void;
  isOpen(): boolean;
  /** Shows a newer file. */
  update(board: YaldidiBoard | null): void;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

/**
 * One note. `stickerButtons` makes each sticker with a "why" a button with the label; else the
 * stickers are only drawings.
 */
function buildNote(pin: YaldidiPin, lifted: boolean, stickerButtons: boolean): HTMLElement {
  const v = noteLook(pin.id);
  const note = el('article', `kb-note kb-corner-${v.corner}`);
  note.style.setProperty('--paper', v.paper);
  note.style.setProperty('--turn', `${(v.turn * (lifted ? 0.4 : 0.6)).toFixed(2)}deg`);
  note.style.setProperty('--dx', `${lifted ? 0 : (v.dx * 0.4).toFixed(1)}px`);
  note.style.setProperty('--dy', `${lifted ? 0 : (v.dy * 0.4).toFixed(1)}px`);
  note.style.setProperty('--tape', `${v.tapeTurn.toFixed(1)}deg`);
  // The store refuses a line break in a text, so this only keeps a note on one paper if a rule
  // changes.
  const text = pin.text.replace(/\s*\n\s*/g, ' ');
  if ([...text].length < 24) note.classList.add('kb-short');

  const tape = el('span', 'kb-pin');
  tape.setAttribute('aria-hidden', 'true');
  const paper = el('div', 'kb-paper');
  paper.append(el('p', 'kb-text', text), el('p', 'kb-name', pin.name));
  note.append(tape, paper);

  const stickers = el('div', 'kb-stickers');
  for (const id of pin.stickers.slice(0, 2)) {
    const s = sticker(id);
    const asButton = stickerButtons && pin.why !== null;
    const node = el(asButton ? 'button' : 'span', 'kb-stk');
    // The site's own markup, chosen by the ID. No text from the file goes into it.
    node.innerHTML = s.svg;
    if (node instanceof HTMLButtonElement && pin.why !== null) {
      node.type = 'button';
      node.dataset.why = pin.why;
      node.setAttribute('aria-label', `${s.name}. Why Yaldidi likes it: ${pin.why}`);
    } else node.setAttribute('aria-hidden', 'true');
    stickers.append(node);
  }
  note.append(stickers);

  if (pin.reply !== null) {
    const reply = el('div', 'kb-reply');
    const knot = el('span', 'kb-reply-pin');
    knot.setAttribute('aria-hidden', 'true');
    const body = el('div', 'kb-reply-body');
    body.append(el('span', 'kb-reply-who', 'Yaldidi'), el('p', 'kb-reply-text', pin.reply));
    reply.append(knot, body);
    note.append(reply);
  }
  return note;
}

/** Builds the board in `host`, closed. `onClose` hears each close. */
export function mountCorkboard(host: HTMLElement, opts: { onClose: () => void }): Corkboard {
  const layer = el('div', 'kb-layer');
  const backdrop = el('div', 'kb-backdrop');
  const stage = el('div', 'kb-stage');
  stage.setAttribute('role', 'dialog');
  stage.setAttribute('aria-modal', 'true');
  stage.setAttribute('aria-labelledby', 'kb-title');
  const board = el('div', 'kb-board');
  const frame = el('div', 'kb-frame');
  const head = el('header', 'kb-head');
  const title = el('h2', 'kb-title', 'notes for yaldidi');
  title.id = 'kb-title';
  const count = el('span', 'kb-count');
  head.append(title, count);
  const cork = el('div', 'kb-cork');
  const grid = el('ol', 'kb-grid');
  cork.append(grid);
  frame.append(head, cork);
  board.append(frame);

  // The ledge with the blank slip keeps its full size under the board, so a phone can reach it.
  const ledge = el('div', 'kb-ledge');
  const slip = el('button', 'kb-slip');
  slip.type = 'button';
  slip.setAttribute('aria-controls', 'kb-form');
  slip.setAttribute('aria-expanded', 'false');
  const slipPaper = el('span', 'kb-slip-paper');
  const slipText = el('span', 'kb-slip-text', TEXT.slip);
  slipPaper.append(slipText);
  const pen = el('span', 'kb-pen');
  pen.innerHTML = PEN;
  slip.append(slipPaper, pen);
  ledge.append(slip);

  const close = el('button', 'kb-close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close the board');
  close.innerHTML = CLOSE_SVG;
  stage.append(board, ledge, close);

  // The form, at full size in the middle of the screen.
  const form = el('form', 'kb-form');
  form.id = 'kb-form';
  form.noValidate = true;
  form.hidden = true;
  const formPaper = el('div', 'kb-form-paper');
  const fields = el('div', 'kb-fields');
  const nameLabel = el('label', 'kb-field');
  const nameInput = el('input', 'kb-input');
  Object.assign(nameInput, {
    name: 'name',
    maxLength: NOTE_MAX_NAME,
    autocomplete: 'off',
    spellcheck: false,
  });
  nameLabel.append(el('span', 'kb-field-name', 'Your name'), nameInput);
  const textLabel = el('label', 'kb-field');
  const textInput = el('textarea', 'kb-input kb-textarea');
  Object.assign(textInput, { name: 'text', maxLength: NOTE_MAX_TEXT, rows: 4 });
  const left = el('span', 'kb-left');
  left.id = 'kb-left';
  textInput.setAttribute('aria-describedby', left.id);
  textLabel.append(el('span', 'kb-field-name', 'Your note'), textInput);
  const row = el('div', 'kb-form-row');
  const send = el('button', 'kb-send', 'Send');
  send.type = 'submit';
  row.append(left, send);
  fields.append(nameLabel, textLabel, row, el('p', 'kb-hint', TEXT.hint));
  const result = el('div', 'kb-result');
  result.hidden = true;
  const resultText = el('p', 'kb-result-text');
  resultText.setAttribute('role', 'status');
  const resultButton = el('button', 'kb-again', 'OK');
  resultButton.type = 'button';
  result.append(resultText, resultButton);
  const formClose = el('button', 'kb-form-close');
  formClose.type = 'button';
  formClose.setAttribute('aria-label', 'Put the slip back');
  formClose.innerHTML = CLOSE_SVG;
  formPaper.append(el('h3', 'kb-form-title', 'A note for Yaldidi'), fields, result, formClose);
  form.append(formPaper);

  // The lifted note: a copy at reading size over the board.
  const lift = el('div', 'kb-lift');
  lift.hidden = true;
  const liftBack = el('div', 'kb-lift-back');
  const liftHold = el('div', 'kb-lift-hold');
  lift.append(liftBack, liftHold);

  const label = el('div', 'kb-label');
  label.setAttribute('role', 'tooltip');
  label.hidden = true;
  layer.append(backdrop, stage, form, lift, label);
  host.append(layer);

  let isOpen = false;
  let scale = 1;
  let liftMode = false;
  let shown: YaldidiBoard | null = null;
  let boardNotes: { pin: YaldidiPin; note: HTMLElement }[] = [];

  // The sticker label: hover, focus, or a tap. `pinned` keeps a label of a tap.
  let labelFor: HTMLElement | null = null;
  let pinned = false;
  function showLabel(button: HTMLElement): void {
    labelFor = button;
    label.textContent = button.dataset.why ?? '';
    label.hidden = false;
    const r = button.getBoundingClientRect();
    const w = label.offsetWidth;
    const h = label.offsetHeight;
    const x = Math.min(Math.max(8, r.left + r.width / 2 - w / 2), innerWidth - w - 8);
    let y = r.top - h - 10;
    const below = y < 8;
    if (below) y = r.bottom + 10;
    label.classList.toggle('kb-label-below', below);
    label.style.left = `${x}px`;
    label.style.top = `${y}px`;
    label.style.setProperty('--arrow', `${r.left + r.width / 2 - x}px`);
  }
  function hideLabel(): void {
    labelFor = null;
    pinned = false;
    label.hidden = true;
  }
  function wireStickers(root: HTMLElement): void {
    for (const button of root.querySelectorAll<HTMLButtonElement>('button.kb-stk')) {
      button.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'mouse') showLabel(button);
      });
      button.addEventListener('pointerleave', (e) => {
        if (e.pointerType === 'mouse' && !pinned && document.activeElement !== button) hideLabel();
      });
      button.addEventListener('focus', () => showLabel(button));
      button.addEventListener('blur', () => {
        if (labelFor === button) hideLabel();
      });
      button.addEventListener('click', (e) => {
        e.stopPropagation();
        // A mouse shows the label on hover. A tap or a key shows it until the next tap.
        if (e.pointerType === 'mouse') return;
        if (labelFor === button && pinned) hideLabel();
        else {
          showLabel(button);
          pinned = true;
        }
      });
    }
  }

  // Lift a note: a click, a tap, Enter, or Space in lift mode. A click outside or Esc puts it back.
  let lifted: HTMLElement | null = null;
  function liftNote(pin: YaldidiPin, from: HTMLElement): void {
    hideLabel();
    const copy = buildNote(pin, true, true);
    copy.classList.add('kb-lifted');
    copy.tabIndex = -1;
    copy.setAttribute('role', 'dialog');
    copy.setAttribute('aria-label', `Note from ${pin.name}`);
    const back = el('button', 'kb-lift-close');
    back.type = 'button';
    back.setAttribute('aria-label', 'Put the note back');
    back.innerHTML = CLOSE_SVG;
    back.addEventListener('click', putBack);
    copy.append(back);
    liftHold.replaceChildren(copy);
    wireStickers(copy);
    lift.hidden = false;
    from.classList.add('kb-away');
    lifted = from;
    copy.focus();
  }
  function putBack(): void {
    if (!lifted) return;
    hideLabel();
    lift.hidden = true;
    liftHold.replaceChildren();
    lifted.classList.remove('kb-away');
    const from = lifted;
    lifted = null;
    if (liftMode && isOpen) from.focus();
  }
  liftBack.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    putBack();
  });

  /** The notes and the free places of a file. */
  function render(file: YaldidiBoard | null): void {
    putBack();
    hideLabel();
    shown = file;
    const pins = file?.pins ?? [];
    count.textContent = `${pins.length} of ${YALDIDI_BOARD_PLACES} places taken`;
    const byPlace = new Map(pins.map((p) => [p.place, p]));
    boardNotes = [];
    const places: HTMLElement[] = [];
    for (let i = 0; i < YALDIDI_BOARD_PLACES; i++) {
      const li = el('li', 'kb-place');
      const pin = byPlace.get(i);
      if (pin) {
        const note = buildNote(pin, false, true);
        note.addEventListener('click', () => {
          if (liftMode) liftNote(pin, note);
        });
        note.addEventListener('keydown', (e) => {
          if (liftMode && e.target === note && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            liftNote(pin, note);
          }
        });
        boardNotes.push({ pin, note });
        li.append(note);
      } else {
        li.classList.add('kb-free');
        const mark = el('span', 'kb-free-mark');
        mark.setAttribute('role', 'img');
        mark.setAttribute('aria-label', 'A free place');
        li.append(mark);
      }
      places.push(li);
    }
    grid.replaceChildren(...places);
    wireStickers(grid);
    setLiftMode();
  }

  /** In lift mode the whole note is the control, and its stickers are only drawings. */
  function setLiftMode(): void {
    layer.classList.toggle('kb-liftmode', liftMode);
    for (const { pin, note } of boardNotes) {
      if (liftMode) {
        note.tabIndex = 0;
        note.setAttribute('role', 'button');
        note.setAttribute('aria-label', `Note from ${pin.name}. Press Enter to read it.`);
      } else {
        note.removeAttribute('tabindex');
        note.removeAttribute('role');
        note.removeAttribute('aria-label');
      }
      for (const s of note.querySelectorAll<HTMLElement>('button.kb-stk')) {
        s.tabIndex = liftMode ? -1 : 0;
      }
    }
  }

  // Fit: one scale for the whole board, so it never scrolls. The ledge keeps its size. The board
  // stays under the view toggle at the top of the page.
  function fit(): void {
    const narrow = innerWidth <= NARROW;
    const toggle = document.getElementById('view-toggle');
    const top = toggle && !toggle.hidden ? toggle.getBoundingClientRect().bottom + 4 : 0;
    const margin = narrow ? 8 : 12;
    const ledgeH = narrow ? 58 : 64;
    layer.style.paddingTop = `${top}px`;
    const aw = innerWidth - 2 * margin;
    const ah = innerHeight - top - 2 * margin - ledgeH;
    scale = Math.max(0.1, Math.min(aw / DESIGN_W, ah / DESIGN_H));
    board.style.transform = `scale(${scale})`;
    stage.style.width = `${DESIGN_W * scale}px`;
    stage.style.height = `${DESIGN_H * scale + ledgeH}px`;
    ledge.style.height = `${ledgeH}px`;
    const next = scale < LIFT_BELOW;
    if (next !== liftMode) {
      if (!next) putBack();
      liftMode = next;
      setLiftMode();
    }
    hideLabel();
  }

  // The form.
  let state: FormState = 'closed';
  let notesOff = false;
  const counted = (): void => {
    const n = NOTE_MAX_TEXT - textInput.value.length;
    left.textContent = n === 1 ? '1 left' : `${n} left`;
    left.classList.toggle('kb-left-low', n <= 20);
    send.disabled =
      state === 'sending' || nameInput.value.trim() === '' || textInput.value.trim() === '';
  };
  nameInput.addEventListener('input', counted);
  textInput.addEventListener('input', counted);
  function setForm(next: FormState): void {
    state = next;
    form.hidden = next === 'closed';
    slip.setAttribute('aria-expanded', String(!form.hidden));
    fields.hidden = next !== 'open' && next !== 'sending';
    result.hidden = !fields.hidden || form.hidden;
    form.dataset.state = next;
    if (next === 'off') notesOff = true;
    slip.classList.toggle('kb-slip-off', notesOff);
    slipText.textContent = notesOff ? TEXT.off : TEXT.slip;
    send.textContent = next === 'sending' ? 'Sending' : 'Send';
    counted();
    if (next === 'sent' || next === 'busy' || next === 'off' || next === 'failed') {
      resultText.textContent = TEXT[next];
      resultButton.textContent = next === 'busy' || next === 'failed' ? 'Back' : 'OK';
      resultButton.focus();
    } else if (next === 'open') nameInput.focus();
  }
  function closeForm(): void {
    setForm('closed');
    slip.focus();
  }
  slip.addEventListener('click', () => {
    if (!form.hidden) closeForm();
    else setForm(notesOff ? 'off' : 'open');
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (send.disabled) return;
    setForm('sending');
    void sendNote(nameInput.value, textInput.value).then((answer) => {
      if (state !== 'sending') return;
      if (answer === 'sent') {
        form.reset();
        setForm('sent');
      } else setForm(answer);
    });
  });
  resultButton.addEventListener('click', () => {
    if (state === 'busy' || state === 'failed') setForm('open');
    else closeForm();
  });
  formClose.addEventListener('click', closeForm);

  function closeBoard(): void {
    if (!isOpen) return;
    putBack();
    hideLabel();
    if (state !== 'closed') setForm('closed');
    isOpen = false;
    layer.classList.remove('is-open');
    removeEventListener('resize', fit);
    opts.onClose();
  }
  close.addEventListener('click', closeBoard);
  layer.addEventListener('pointerdown', (e) => {
    const target = e.target;
    if (target === layer || target === backdrop) closeBoard();
    else if (target instanceof Element && !target.closest('.kb-stk') && labelFor && pinned) {
      hideLabel();
    }
  });
  // Esc puts a lifted note back first, then the slip, then closes the board. It does nothing
  // else: the room's other handlers of Esc look at defaultPrevented. Capture, so this runs first.
  addEventListener(
    'keydown',
    (e) => {
      if (!isOpen || e.key !== 'Escape' || e.defaultPrevented) return;
      e.preventDefault();
      if (lifted) putBack();
      else if (!form.hidden) closeForm();
      else closeBoard();
    },
    true,
  );

  setForm('closed');
  render(null);

  return {
    open(file) {
      if (isOpen) return;
      isOpen = true;
      if (file !== shown) render(file);
      layer.classList.add('is-open');
      addEventListener('resize', fit);
      fit();
      close.focus({ preventScroll: true });
    },
    close: closeBoard,
    isOpen: () => isOpen,
    update(file) {
      if (file === shown) return;
      render(file);
      if (isOpen) fit();
    },
  };
}

/** Sends a note to the function and gives the state that its answer shows. */
async function sendNote(name: string, text: string): Promise<FormState> {
  try {
    const res = await fetch(NOTE_ROUTE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, text }),
    });
    if (res.status === 204) return 'sent';
    if (res.status === 429) return 'busy';
    if (res.status === 503) {
      // 503 "busy" is Discord's own limit: the visitor sees the text of the Firewall's 429.
      const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
      return body?.error === 'busy' ? 'busy' : 'off';
    }
    return 'failed';
  } catch {
    return 'failed';
  }
}
