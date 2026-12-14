// The open corkboard of Nick's room, the look "R2-A2": a walnut frame and dark cork over the scene,
// with the pinned notes of the board file as torn paper held by masking tape, the replies of
// Yaldidi on tags, and the stickers with their "why" labels. The board has one design size and one
// scale, so it never scrolls. Each note has a cap in its place (corkboard-layout.ts). A note that
// a cap cuts shows a mark, and a click, a tap, or Enter lifts it to reading size. Under a scale of
// 0.75 each note lifts. The blank slip on the ledge opens the form for a new note. The room loads
// this module when a visitor opens the board. All text from the file is set with textContent and
// goes into no attribute; a sticker is the site's own drawing.
import type { YaldidiBoard, YaldidiPin } from '../yaldidi/data/contract';
import { YALDIDI_BOARD_PLACES } from '../yaldidi/data/contract';
import { NOTE_MAX_NAME, NOTE_MAX_TEXT, NOTE_ROUTE } from '../yaldidi/note';
import { noteLook } from '../yaldidi/note-look';
import { sticker } from '../yaldidi/stickers';
import { DESIGN_H, DESIGN_W, LAYOUT_VARS } from './corkboard-layout';
import './corkboard.css';

/** Below this scale the text on the board is too small to read, so a tap lifts each note. */
const LIFT_BELOW = 0.75;
/** A screen at most this wide is narrow: smaller margins and a lower ledge. */
const NARROW = 560;

const TEXT = {
  slip: 'Leave Yaldidi a note',
  hint: 'Yaldidi reads up to 30 notes a day. It pins the ones it likes, where all visitors see them.',
  sent: 'Yaldidi will read it.',
  busy: 'That is enough notes for now.',
  off: 'Yaldidi takes no notes now.',
  plain: 'Use plain text, please.',
  failed: 'The note did not go. Try again later.',
} as const;

type FormState = 'closed' | 'open' | 'sending' | 'sent' | 'busy' | 'off' | 'plain' | 'failed';
type Answer = 'sent' | 'busy' | 'off' | 'plain' | 'failed';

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

/** The "why" of each sticker button. The label reads it from here, not from an attribute. */
const WHY = new WeakMap<Element, string>();

/** The parts of a note that a cap can cut. */
interface NoteParts {
  readonly note: HTMLElement;
  readonly paper: HTMLElement;
  readonly text: HTMLElement;
  readonly name: HTMLElement;
  readonly reply: HTMLElement | null;
  readonly replyBody: HTMLElement | null;
}

/**
 * One note. `key` makes the IDs of its parts unique on the page. Each sticker with a "why" is a
 * button with the label, named by hidden elements that hold the text.
 */
function buildNote(pin: YaldidiPin, key: string, lifted: boolean): NoteParts {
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
  if (pin.reply !== null) note.classList.add('kb-has-reply');

  const tape = el('span', 'kb-pin');
  tape.setAttribute('aria-hidden', 'true');
  const paper = el('div', 'kb-paper');
  const textEl = el('p', 'kb-text', text);
  const name = el('p', 'kb-name', pin.name);
  name.id = `${key}-name`;
  paper.append(textEl, name);
  note.append(tape, paper);

  const stickers = el('div', 'kb-stickers');
  pin.stickers.slice(0, 2).forEach((id, i) => {
    const s = sticker(id);
    const node = el(pin.why === null ? 'span' : 'button', 'kb-stk');
    // The site's own markup, chosen by the ID. No text from the file goes into it.
    node.innerHTML = s.svg;
    if (node instanceof HTMLButtonElement && pin.why !== null) {
      node.type = 'button';
      WHY.set(node, pin.why);
      const label = el('span', 'kb-sr', `${s.name}. Why Yaldidi likes it:`);
      label.id = `${key}-s${i}`;
      const why = el('span', 'kb-sr', pin.why);
      why.id = `${key}-s${i}-why`;
      node.append(label, why);
      node.setAttribute('aria-labelledby', `${label.id} ${why.id}`);
    } else node.setAttribute('aria-hidden', 'true');
    stickers.append(node);
  });
  note.append(stickers);

  let reply: HTMLElement | null = null;
  let replyBody: HTMLElement | null = null;
  if (pin.reply !== null) {
    reply = el('div', 'kb-reply');
    const knot = el('span', 'kb-reply-pin');
    knot.setAttribute('aria-hidden', 'true');
    replyBody = el('p', 'kb-reply-body');
    // "Yaldidi" stands at the start of the first line of the tag, so the tag needs no line for it.
    replyBody.append(
      el('span', 'kb-reply-who', 'Yaldidi'),
      ' ',
      el('span', 'kb-reply-text', pin.reply),
    );
    reply.append(knot, replyBody);
    note.append(reply);
  }
  return { note, paper, text: textEl, name, reply, replyBody };
}

/** Handwriting can extend past its line box even when every line fits. Only a cap can hide lines. */
function heightIsCut(element: HTMLElement): boolean {
  if (element.scrollHeight <= element.clientHeight + 1) return false;
  // clientHeight is an integer, but the cap can be a fraction of a pixel.
  return element.clientHeight >= Math.floor(parseFloat(getComputedStyle(element).maxHeight));
}

function isCut({ text, paper, replyBody, name }: NoteParts): boolean {
  return (
    heightIsCut(text) ||
    heightIsCut(paper) ||
    (replyBody !== null && heightIsCut(replyBody)) ||
    name.scrollWidth > name.clientWidth + 1
  );
}

/** Builds the board in `host`, closed. `onClose` hears each close. */
export function mountCorkboard(host: HTMLElement, opts: { onClose: () => void }): Corkboard {
  // One dialog holds the board, the form, the lifted note, and the label.
  const layer = el('div', 'kb-layer');
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-labelledby', 'kb-title');
  for (const [name, value] of Object.entries(LAYOUT_VARS)) layer.style.setProperty(name, value);
  const backdrop = el('div', 'kb-backdrop');
  const stage = el('div', 'kb-stage');
  const board = el('div', 'kb-board');
  board.style.width = `${DESIGN_W}px`;
  board.style.height = `${DESIGN_H}px`;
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
  // The hidden text that names a note which lifts.
  const liftHint = el('span', 'kb-sr', 'Press Enter to read it.');
  liftHint.id = 'kb-lift-hint';
  const notePrefix = el('span', 'kb-sr', 'Note from');
  notePrefix.id = 'kb-note-from';
  board.append(liftHint, notePrefix);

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

  // The form, at full size in the middle of the screen. The fields count code points, as the
  // function does.
  const form = el('form', 'kb-form');
  form.id = 'kb-form';
  form.noValidate = true;
  form.hidden = true;
  const formPaper = el('div', 'kb-form-paper');
  const fields = el('div', 'kb-fields');
  const nameLabel = el('label', 'kb-field');
  const nameInput = el('input', 'kb-input');
  Object.assign(nameInput, { name: 'name', autocomplete: 'off', spellcheck: false });
  nameLabel.append(el('span', 'kb-field-name', 'Your name'), nameInput);
  const textLabel = el('label', 'kb-field');
  const textInput = el('textarea', 'kb-input kb-textarea');
  Object.assign(textInput, { name: 'text', rows: 4 });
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
  let boardNotes: { pin: YaldidiPin; parts: NoteParts; cut: boolean }[] = [];

  // The sticker label: hover, focus, or a tap. `pinned` keeps a label of a tap.
  let labelFor: HTMLElement | null = null;
  let pinned = false;
  function showLabel(button: HTMLElement): void {
    labelFor = button;
    label.textContent = WHY.get(button) ?? '';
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

  // Lift a note: a click, a tap, Enter, or Space on a note that lifts. A click outside or Esc puts
  // it back.
  let lifted: HTMLElement | null = null;
  function liftNote(pin: YaldidiPin, from: HTMLElement): void {
    hideLabel();
    const copy = buildNote(pin, 'kb-lifted', true).note;
    copy.classList.add('kb-lifted');
    copy.tabIndex = -1;
    copy.setAttribute('role', 'dialog');
    copy.setAttribute('aria-labelledby', 'kb-note-from kb-lifted-name');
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
    if (isOpen && from.tabIndex === 0) from.focus();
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
        const parts = buildNote(pin, `kb-n${i}`, false);
        const entry = { pin, parts, cut: false };
        const { note } = parts;
        note.addEventListener('click', () => {
          if (canLift(entry)) liftNote(pin, note);
        });
        note.addEventListener('keydown', (e) => {
          if (canLift(entry) && e.target === note && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            liftNote(pin, note);
          }
        });
        boardNotes.push(entry);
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
    markCut();
  }

  const canLift = (entry: { cut: boolean }): boolean => liftMode || entry.cut;

  /**
   * Finds the notes that a cap cuts and gives them the mark. The layout is in design pixels, so
   * the scale does not change it; the fonts can, so this runs again when they are ready.
   */
  function markCut(): void {
    for (const entry of boardNotes) {
      const { parts } = entry;
      for (const m of parts.note.querySelectorAll('.kb-more')) m.remove();
      entry.cut = isCut(parts);
      parts.note.classList.toggle('kb-cut', entry.cut);
      if (entry.cut) {
        const more = el('span', 'kb-more', 'more');
        more.setAttribute('aria-hidden', 'true');
        parts.note.append(more);
      }
    }
    setLiftable();
  }

  /** A note that lifts is the control: it takes the focus, and its stickers are only drawings. */
  function setLiftable(): void {
    for (const entry of boardNotes) {
      const { note } = entry.parts;
      const on = canLift(entry);
      note.classList.toggle('kb-liftable', on);
      if (on) {
        note.tabIndex = 0;
        note.setAttribute('role', 'button');
        note.setAttribute('aria-labelledby', `kb-note-from ${entry.parts.name.id} kb-lift-hint`);
      } else {
        note.removeAttribute('tabindex');
        note.removeAttribute('role');
        note.removeAttribute('aria-labelledby');
      }
      for (const s of note.querySelectorAll<HTMLElement>('button.kb-stk')) {
        s.tabIndex = on ? -1 : 0;
      }
    }
  }
  void document.fonts?.ready.then(markCut);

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
      liftMode = next;
      if (lifted && !boardNotes.some((e) => e.parts.note === lifted && canLift(e))) putBack();
      setLiftable();
    }
    hideLabel();
  }

  // The form.
  let state: FormState = 'closed';
  let notesOff = false;
  /** Cuts a field to its most code points, and gives the count of code points. */
  const limit = (field: HTMLInputElement | HTMLTextAreaElement, max: number): number => {
    const chars = [...field.value];
    if (chars.length > max) field.value = chars.slice(0, max).join('');
    return Math.min(chars.length, max);
  };
  const counted = (): void => {
    limit(nameInput, NOTE_MAX_NAME);
    const n = NOTE_MAX_TEXT - limit(textInput, NOTE_MAX_TEXT);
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
    if (next !== 'closed' && next !== 'open' && next !== 'sending') {
      resultText.textContent = TEXT[next];
      resultButton.textContent = next === 'sent' || next === 'off' ? 'OK' : 'Back';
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
      // A sent note leaves the fields empty, also when the board closed in the meantime, so the
      // same note does not go twice by accident.
      if (answer === 'sent') form.reset();
      if (state === 'sending') setForm(answer);
      else counted();
    });
  });
  resultButton.addEventListener('click', () => {
    if (state === 'sent' || state === 'off') closeForm();
    else setForm('open');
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

/** Sends a note to the function and gives the answer that the form shows. */
async function sendNote(name: string, text: string): Promise<Answer> {
  try {
    const res = await fetch(NOTE_ROUTE, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, text }),
    });
    if (res.status === 204) return 'sent';
    if (res.status === 429) return 'busy';
    if (res.status === 400 || res.status === 422) return 'plain';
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
