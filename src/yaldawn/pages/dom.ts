// Safe DOM builders for the record, and the small text rules that every document shares.
//
// Feed text is data. Each builder here puts text in with text nodes, never as HTML. A link gets
// an href only when its URL is http or https. Nothing in src/yaldawn/pages/ sets innerHTML.
//
// The pure functions (isSafeUrl, feedTextKind, signClass, sessionYear, MISSING_TEXT) touch no
// DOM, so the tests run them in Node.
import { DASH, fmtSession } from '../data/format';
import { define, words } from './glossary';

export { words };

/** The words for a text that the feed does not have (rule 8). */
export const MISSING_TEXT = 'not in the record';
/** The text that the feed writes in place of a text that failed its own check. */
export const WITHHELD = "[withheld by the feed's check]";

/** A link to an outside page is allowed only for a URL that starts with https:// or http://. */
export function isSafeUrl(url: string | null | undefined): url is string {
  return typeof url === 'string' && /^https?:\/\//i.test(url) && !/[\s"<>]/.test(url);
}

/** How a feed text shows: as it is, as missing, or as withheld (muted). */
export function feedTextKind(s: string | null | undefined): 'text' | 'missing' | 'withheld' {
  if (s === null || s === undefined || s.trim() === '') return 'missing';
  return s.trim() === WITHHELD ? 'withheld' : 'text';
}

/** The quiet colour of a sign: a positive number, a negative number, or none. A fact, not a verdict. */
export function signClass(x: number | null | undefined): '' | 'yd-pos' | 'yd-neg' {
  if (x === null || x === undefined || !Number.isFinite(x) || x === 0) return '';
  return x > 0 ? 'yd-pos' : 'yd-neg';
}

/** A count with its noun: "1 step", "2 steps". `many` is the plural when it is not noun + "s". */
export function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** A session date with its year, for dates that can be in another year: "Fri 11 Dec 2026". */
export function sessionYear(session: string | null | undefined): string {
  if (!session) return DASH;
  return `${fmtSession(session)} ${session.slice(0, 4)}`;
}

/** A signed number, money, a share, or bp inside a sentence: "−$27.71", "+12.5 bp", "96.8%". */
const NUM_IN_TEXT = /[\u2212+]?\$?\d[\d,]*(?:\.\d+)?(?: bp|%)?/g;

// ------------------------------------------------------------------ builders

/** A child of a built element. Strings and numbers become text nodes. Falsy values are left out. */
export type Child = Node | string | number | null | undefined | false;

export interface Props {
  /** The class names, separated by spaces. */
  class?: string;
  /** Plain attributes. A value of null leaves the attribute out. */
  attrs?: Record<string, string | null | undefined>;
  /** Event handlers by event name. */
  on?: { [K in keyof HTMLElementEventMap]?: (ev: HTMLElementEventMap[K]) => void };
}

/**
 * Builds one element. `props` is a class string or a Props object. Each child goes in as a node:
 * a string becomes a text node, so feed text can never become HTML.
 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props?: Props | string | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (typeof props === 'string') {
    if (props) el.className = props;
  } else if (props) {
    if (props.class) el.className = props.class;
    if (props.attrs) {
      for (const [k, v] of Object.entries(props.attrs)) {
        if (k === 'href' || k === 'src' || /^on/i.test(k)) continue; // only link() sets an href
        if (v !== null && v !== undefined) el.setAttribute(k, v);
      }
    }
    if (props.on) {
      for (const [k, fn] of Object.entries(props.on)) {
        if (fn) el.addEventListener(k, fn as EventListener);
      }
    }
  }
  append(el, ...children);
  return el;
}

/** Appends children to an element, with the same rules as h(). */
export function append(el: Element, ...children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    el.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  }
}

/** Removes all children of an element. */
export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** Builds an SVG element with attributes. */
export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number | null | undefined> = {},
  ...children: (SVGElement | string | null | false)[]
): SVGElementTagNameMap[K] {
  const el = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v !== null && v !== undefined) el.setAttribute(k, String(v));
  }
  for (const c of children) {
    if (c === null || c === false) continue;
    el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c);
  }
  return el;
}

/**
 * One text from the feed, as text. A null or empty text says "not in the record" and the
 * withheld text shows in a muted style.
 */
export function feedText(
  s: string | null | undefined,
  tag: 'span' | 'p' | 'div' = 'span',
): HTMLElement {
  const kind = feedTextKind(s);
  if (kind === 'missing') return h(tag, 'yd-muted yd-missing', MISSING_TEXT);
  if (kind === 'withheld') return h(tag, 'yd-muted yd-withheld', WITHHELD);
  return h(tag, null, s ?? '');
}

/**
 * A link to an outside source. The href is set only for an http or https URL, with a new tab and
 * no opener. Any other URL gives plain text.
 */
export function link(url: string | null | undefined, text: string | null | undefined): HTMLElement {
  const label = feedTextKind(text) === 'missing' ? (url ?? MISSING_TEXT) : (text ?? '');
  if (!isSafeUrl(url)) return feedTextKind(text) === 'missing' ? feedText(null) : feedText(label);
  const a = document.createElement('a');
  // The withheld text keeps its muted look, also as the title of a link.
  a.className = feedTextKind(text) === 'withheld' ? 'yd-out yd-muted yd-withheld' : 'yd-out';
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.textContent = label;
  return a;
}

/** A link to another document of the record. It is a button, so it never leaves the page. */
export function docLink(text: string, onOpen: () => void, cls = ''): HTMLButtonElement {
  return h(
    'button',
    {
      class: `yd-doclink ${cls}`.trim(),
      attrs: { type: 'button' },
      on: { click: onOpen },
    },
    text,
  );
}

/**
 * A long feed text in one line that opens to the full text on a tap (a thesis in a table). A
 * missing or withheld text shows as feedText() shows it.
 */
export function foldText(s: string | null | undefined): HTMLElement {
  if (feedTextKind(s) !== 'text') return feedText(s);
  return h('details', 'yd-fold', h('summary', null, s ?? ''));
}

/** A plain button. */
export function button(text: string, onClick: () => void, cls = 'yd-btn'): HTMLButtonElement {
  return h('button', { class: cls, attrs: { type: 'button' }, on: { click: onClick } }, text);
}

/** A number with tabular figures. With `sign`, it gets the quiet colour of its sign. */
export function num(text: string, sign?: number | null): HTMLElement {
  const cls = `yd-num ${sign === undefined ? '' : signClass(sign)}`.trim();
  return h('span', cls, text);
}

/** A muted note. */
export function note(...children: Child[]): HTMLElement {
  return h('p', 'yd-note', ...children);
}

/** A section with a carved heading. */
export function section(title: string, ...children: Child[]): HTMLElement {
  return h('section', 'yd-sec', h('h3', 'yd-h', title), ...children);
}

/**
 * One fact in a card: a label, the value, and a small line under it. `key` marks the main number
 * of a group (the hedged return).
 */
export function fact(
  label: Child,
  value: Child,
  sub?: Child,
  opts: { key?: boolean; wide?: boolean } = {},
): HTMLElement {
  const cls = `yd-fact${opts.key ? ' yd-key' : ''}${opts.wide ? ' yd-wide' : ''}`;
  return h(
    'div',
    cls,
    h('span', 'yd-fact-label', label),
    h('b', 'yd-fact-value', value),
    sub ? h('em', 'yd-fact-sub', sub) : null,
  );
}

/** A grid of fact cards. */
export function facts(...cards: Child[]): HTMLElement {
  return h('div', 'yd-facts', ...cards);
}

/** A short dash list of items, or "None." for an empty list. */
export function list(items: Child[], empty = 'None.'): HTMLElement {
  if (!items.length) return h('p', 'yd-muted', empty);
  return h('ul', 'yd-list', ...items.map((i) => h('li', null, i)));
}

/** A row of switch buttons (one pressed). `onPick` gets the value of the pressed button. */
export function switcher<V extends string>(
  label: string,
  options: readonly { value: V; text: string }[],
  value: V,
  onPick: (v: V) => void,
): HTMLElement {
  const btns = options.map((o) =>
    h(
      'button',
      {
        class: 'yd-switch-btn',
        attrs: { type: 'button', 'aria-pressed': String(o.value === value) },
        on: {
          click: () => {
            for (const [i, b] of btns.entries())
              b.setAttribute('aria-pressed', String(options[i]?.value === o.value));
            onPick(o.value);
          },
        },
      },
      o.text,
    ),
  );
  return h('div', { class: 'yd-switch', attrs: { role: 'group', 'aria-label': label } }, ...btns);
}

/**
 * A sentence of the page's own words with each number in it kept on one line (a sign never
 * breaks from its number). Only for text that the page builds, not for feed text.
 */
export function textWithNums(text: string, tag: 'span' | 'p' = 'span', cls = ''): HTMLElement {
  const el = h(tag, cls || null);
  let at = 0;
  for (const m of text.matchAll(NUM_IN_TEXT)) {
    const i = m.index ?? 0;
    if (i > at) el.appendChild(document.createTextNode(text.slice(at, i)));
    el.appendChild(h('span', 'yd-num', m[0]));
    at = i + m[0].length;
  }
  if (at < text.length) el.appendChild(document.createTextNode(text.slice(at)));
  return el;
}

// ------------------------------------------------------------------ terms

let pop: { el: HTMLElement; owner: HTMLElement } | null = null;

function closePop(): void {
  if (!pop) return;
  pop.owner.setAttribute('aria-expanded', 'false');
  pop.el.remove();
  pop = null;
  document.removeEventListener('pointerdown', onOutside, true);
  document.removeEventListener('keydown', onPopKey, true);
  document.removeEventListener('scroll', closePop, true);
}

function onOutside(ev: PointerEvent): void {
  const t = ev.target as Node;
  if (pop && !pop.el.contains(t) && !pop.owner.contains(t)) closePop();
}

function onPopKey(ev: KeyboardEvent): void {
  if (ev.key !== 'Escape' || !pop) return;
  // Esc closes the definition first, not the document.
  ev.preventDefault();
  ev.stopPropagation();
  const owner = pop.owner;
  closePop();
  owner.focus({ preventScroll: true });
}

function openPop(owner: HTMLElement, text: string): void {
  closePop();
  const frame = owner.closest<HTMLElement>('.yd-doc') ?? document.body;
  const id = `yd-pop-${Math.random().toString(36).slice(2, 8)}`;
  const el = h('div', { class: 'yd-pop', attrs: { role: 'tooltip', id } }, text);
  frame.appendChild(el);
  owner.setAttribute('aria-expanded', 'true');
  owner.setAttribute('aria-describedby', id);
  // Under the term, inside the frame.
  const f = frame.getBoundingClientRect();
  const o = owner.getBoundingClientRect();
  const w = el.offsetWidth;
  const ht = el.offsetHeight;
  const left = Math.max(8, Math.min(o.left - f.left, f.width - w - 8));
  const below = o.bottom - f.top + 6;
  const top = below + ht > f.height - 8 ? Math.max(8, o.top - f.top - ht - 6) : below;
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
  pop = { el, owner };
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('keydown', onPopKey, true);
  document.addEventListener('scroll', closePop, true);
}

/**
 * A term of the record with a dotted underline. A tap or the focus shows its short plain
 * definition from glossary.ts in a small popover; one popover shows at a time, and Esc or a tap
 * elsewhere closes it. `key` is a glossary key or a code word of the feed (`news_label`); `text`
 * is the word on the page (default: the key in words). A key with no definition gives the plain
 * word. Do not put a term inside another button (a sort header).
 */
export function term(key: string, text?: string): HTMLElement {
  const label = text ?? words(key);
  const def = define(key);
  if (!def) return h('span', null, label);
  // A press focuses the button before its click: the click alone toggles then.
  let pressing = false;
  const b = h(
    'button',
    {
      class: 'yd-term',
      attrs: { type: 'button', 'aria-expanded': 'false' },
      on: {
        pointerdown: () => {
          pressing = true;
        },
        click: (ev) => {
          ev.stopPropagation();
          pressing = false;
          if (pop?.owner === b) closePop();
          else openPop(b, def);
        },
        focus: () => {
          if (!pressing && pop?.owner !== b) openPop(b, def);
        },
        blur: () => {
          if (pop?.owner === b) closePop();
        },
      },
    },
    label,
  );
  return b;
}

/** Resolves on the next animation frame (at once where there are no frames). */
export function nextFrame(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else resolve();
  });
}

/** True when the visitor asks for less motion. */
export function reducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}
