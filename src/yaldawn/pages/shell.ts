// The record: the documents that open over the scene. This file holds the three frames (the
// stele, the scroll, the tablet), their open and close motion, the stack of open documents, the
// footer, and the table of the page builders.
//
// A page file exports one PageDef: which frame it uses, its title, what it loads from the feed,
// and a builder that turns the loaded data into the content element. To add a page, add its file
// and put its def in PAGES below.
//
// The motion uses only transforms, opacity, and clip paths (the Web Animations API), so it runs
// on the compositor. With prefers-reduced-motion, a document shows and hides with no motion.
import './pages.css';
import type { LiveFile } from '../data/contract';
import type { Feed } from '../data/feed';
import { fmtAge, fmtET, fmtETDay, fmtSession } from '../data/format';
import { aboutPage } from './about';
import { button, clear, h, nextFrame, reducedMotion } from './dom';
import { healthPage } from './health';
import { overviewPage } from './overview';
import { randomPage } from './random';
import { readPage } from './read';
import { reviewPage } from './review';
import { sessionPage } from './session';
import { tradesPage } from './trades';
import { armPage } from './arm';
import { comparePage } from './compare';

// ------------------------------------------------------------------ types

export type PageId =
  | 'overview'
  | 'read'
  | 'random'
  | 'arm'
  | 'session'
  | 'trades'
  | 'compare'
  | 'review'
  | 'health'
  | 'about';

/** One document: the page, and the arm or the session for the pages that need one. */
export interface PageTarget {
  page: PageId;
  arm?: string;
  session?: string;
}

/** The three frames. Stele: one subject. Scroll: one session or review. Tablet: tables and charts. */
export type FrameKind = 'stele' | 'scroll' | 'tablet';

/** The model's word on an old feed. `session` is the closed session that is not settled yet. */
export interface StaleInfo {
  stale: boolean;
  session: string | null;
}

export interface RecordDeps {
  feed: Feed;
  /** The figure of an arm in the scene and one line on why, or null for an unknown arm. */
  figureLine(arm: string): { name: string; line: string } | null;
  /** Called when the first document opens and when the last one closes. */
  onOpenChange(open: boolean): void;
}

/** What a page's title can read. */
export interface PageEnv {
  live: LiveFile | null;
  figureLine: RecordDeps['figureLine'];
}

/** What a page's builder gets with its data. */
export interface PageCtx extends PageEnv {
  target: PageTarget;
  feed: Feed;
  /** Opens another document on the stack (a link inside a document). */
  open(target: PageTarget): void;
  /**
   * Swaps the document on top of the stack for another one, with no new Back step (a week
   * picker, the previous and next session).
   */
  replace(target: PageTarget): void;
  /** The wall clock when the document was built (UTC ms). */
  now: number;
}

/** One page of the record. */
export interface PageDef<D> {
  frame: FrameKind;
  /** The small line over the title, and the title. */
  head(target: PageTarget, env: PageEnv): { kicker: string; title: string };
  /** Asks the feed for the files. Null: the store does not have them. A rejection: a network error. */
  load(feed: Feed, target: PageTarget): Promise<D | null>;
  /** The plain words for a document whose file the store does not have. */
  missing(target: PageTarget): string;
  /** Builds the content. It does not fetch. */
  build(data: D, ctx: PageCtx): HTMLElement;
  /** The page shows without live.json (about). */
  noLive?: boolean;
}

export interface RecordApi {
  /** Opens a document. From the scene, this closes the open ones first. */
  open(target: PageTarget): void;
  /** Closes all documents. */
  close(): void;
  isOpen(): boolean;
  /** The stale mark of each footer. */
  setStale(info: StaleInfo): void;
}

// ------------------------------------------------------------------ the page table

/** The PageDef of one page, as the table keeps it. */
const page = <D>(def: PageDef<D>): PageDef<unknown> => def as unknown as PageDef<unknown>;

/** Each page of the record. One line for each page. */
export const PAGES: Readonly<Record<PageId, PageDef<unknown>>> = {
  overview: page(overviewPage),
  read: page(readPage),
  random: page(randomPage),
  arm: page(armPage),
  session: page(sessionPage),
  trades: page(tradesPage),
  compare: page(comparePage),
  review: page(reviewPage),
  health: page(healthPage),
  about: page(aboutPage),
};

/** The kicker and title of a document, for a menu. */
export function pageHead(target: PageTarget, env: PageEnv): { kicker: string; title: string } {
  return PAGES[target.page].head(target, env);
}

// ------------------------------------------------------------------ the footer (pure)

/** The footer's first line (rule 1): "Paper money. Feed updated 18:05 ET, Fri 27 Nov, 3 h ago." */
export function footerText(builtAt: string | null, nowMs: number): string {
  const t = builtAt ? Date.parse(builtAt) : NaN;
  if (!Number.isFinite(t)) return 'Paper money. The feed gives no time of its last update.';
  return `Paper money. Feed updated ${fmtET(t)}, ${fmtETDay(t)}, ${fmtAge(Math.max(0, nowMs - t))}.`;
}

/** The stale mark of the footer, or null when the feed is not behind. */
export function staleText(info: StaleInfo): string | null {
  if (!info.stale) return null;
  return info.session
    ? `The feed is behind: the session of ${fmtSession(info.session)} is not settled here yet.`
    : 'The feed is behind: the newest closed session is not settled here yet.';
}

// ------------------------------------------------------------------ motion

const OPEN_MS = { stele: 620, scroll: 700, tablet: 560 } as const;
const CLOSE_MS = { stele: 280, scroll: 320, tablet: 260 } as const;
/** The sheet of the scroll runs this far past its end and comes back (the bounce), in px. */
const BOUNCE_PX = 8;

const EASE_OUT = 'cubic-bezier(0.22, 0.8, 0.3, 1)';
const EASE_IN = 'cubic-bezier(0.5, 0, 0.75, 0.4)';

/** The animations of the open of one frame. */
function openMotion(kind: FrameKind, frame: HTMLElement): Animation[] {
  const ms = OPEN_MS[kind];
  const height = frame.getBoundingClientRect().height;
  if (kind === 'stele') {
    // It rises from below with a short overshoot and settles.
    const from = height + 40;
    return [
      frame.animate(
        [
          { transform: `translateY(${from}px)`, easing: EASE_OUT },
          { transform: 'translateY(-14px)', offset: 0.62, easing: 'ease-in-out' },
          { transform: 'translateY(4px)', offset: 0.82, easing: 'ease-in-out' },
          { transform: 'translateY(0)' },
        ],
        { duration: ms },
      ),
      ...stagger(frame, 200),
    ];
  }
  if (kind === 'tablet') {
    // It slides in from the right and settles.
    const from = Math.min(260, window.innerWidth * 0.22);
    return [
      frame.animate(
        [
          { transform: `translateX(${from}px)`, opacity: 0, easing: EASE_OUT },
          { transform: 'translateX(-10px)', opacity: 1, offset: 0.66, easing: 'ease-in-out' },
          { transform: 'translateX(3px)', opacity: 1, offset: 0.85, easing: 'ease-in-out' },
          { transform: 'translateX(0)', opacity: 1 },
        ],
        { duration: ms },
      ),
      ...stagger(frame, 180),
    ];
  }
  // The scroll unrolls: the lower roller travels down and the sheet grows between the rollers.
  const sheet = frame.querySelector<HTMLElement>('.yd-doc-body');
  const roller = frame.querySelector<HTMLElement>('.yd-roller-bottom');
  if (!sheet || !roller) return [];
  const travel = Math.max(0, sheet.getBoundingClientRect().height);
  const at = [0, 0.16, 0.78, 0.9, 1];
  const ys = [-travel, -travel, BOUNCE_PX, -3, 0];
  const ease = [
    'ease-out',
    'cubic-bezier(0.45, 0.05, 0.3, 1)',
    'ease-in-out',
    'ease-in-out',
    'linear',
  ];
  return [
    frame.animate(
      [
        { opacity: 0, transform: 'translateY(-18px)', easing: EASE_OUT },
        { opacity: 1, transform: 'translateY(0)', offset: 0.16 },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: ms },
    ),
    roller.animate(
      at.map((offset, i) => ({ offset, transform: `translateY(${ys[i]}px)`, easing: ease[i] })),
      { duration: ms },
    ),
    sheet.animate(
      at.map((offset, i) => ({
        offset,
        clipPath: `inset(0 0 ${Math.max(0, -(ys[i] ?? 0))}px 0)`,
        easing: ease[i],
      })),
      { duration: ms },
    ),
  ];
}

/** The content fades in from the top in a few steps. */
function stagger(frame: HTMLElement, delay: number): Animation[] {
  const content = frame.querySelector('.yd-doc-content');
  if (!content) return [];
  const parts = [...content.querySelectorAll<HTMLElement>(':scope > * > *')].slice(0, 7);
  return parts.map((el, i) =>
    el.animate(
      [
        { opacity: 0, transform: 'translateY(-10px)' },
        { opacity: 1, transform: 'translateY(0)' },
      ],
      { duration: 320, delay: delay + i * 70, easing: EASE_OUT, fill: 'backwards' },
    ),
  );
}

/** The animations of the close of one frame. */
function closeMotion(kind: FrameKind, frame: HTMLElement): Animation[] {
  const ms = CLOSE_MS[kind];
  if (kind === 'stele') {
    const to = frame.getBoundingClientRect().height + 40;
    return [
      frame.animate(
        [
          { transform: 'translateY(0)', opacity: 1 },
          { transform: `translateY(${to}px)`, opacity: 0.4 },
        ],
        { duration: ms, easing: EASE_IN, fill: 'forwards' },
      ),
    ];
  }
  if (kind === 'tablet') {
    return [
      frame.animate(
        [
          { transform: 'translateX(0)', opacity: 1 },
          { transform: 'translateX(160px)', opacity: 0 },
        ],
        { duration: ms, easing: EASE_IN, fill: 'forwards' },
      ),
    ];
  }
  // The scroll rolls up.
  const sheet = frame.querySelector<HTMLElement>('.yd-doc-body');
  const roller = frame.querySelector<HTMLElement>('.yd-roller-bottom');
  if (!sheet || !roller) return [];
  const travel = sheet.getBoundingClientRect().height;
  const opts: KeyframeAnimationOptions = {
    duration: ms,
    easing: 'cubic-bezier(0.55, 0, 0.6, 1)',
    fill: 'forwards',
  };
  return [
    roller.animate(
      [{ transform: 'translateY(0)' }, { transform: `translateY(${-travel}px)` }],
      opts,
    ),
    sheet.animate([{ clipPath: 'inset(0 0 0 0)' }, { clipPath: `inset(0 0 ${travel}px 0)` }], opts),
    frame.animate([{ opacity: 1 }, { opacity: 1, offset: 0.75 }, { opacity: 0 }], {
      duration: ms,
      fill: 'forwards',
    }),
  ];
}

/**
 * Runs the animations with will-change on, and resolves when they end. At the end no effect
 * stays on the frame or its content: no transform, no clip, no opacity, no will-change.
 */
async function run(frame: HTMLElement, anims: Animation[]): Promise<void> {
  if (!anims.length) return;
  frame.classList.add('yd-moving');
  try {
    await Promise.all(anims.map((a) => a.finished));
  } catch {
    // A cancelled animation ends the wait too.
  } finally {
    frame.classList.remove('yd-moving');
  }
}

/** Removes each open animation of a frame, so that its end state has no effect left on. */
function settle(frame: HTMLElement, anims: Animation[]): void {
  for (const a of anims) a.cancel();
  // WebKit can leave text unpainted in a scroll box whose layers changed during an animation
  // (the text comes back on the next layout). One forced layout of the scroll box paints it.
  const scroller = frame.querySelector<HTMLElement>('.yd-doc-scroll');
  if (!scroller) return;
  const top = scroller.scrollTop;
  scroller.style.display = 'none';
  void scroller.offsetHeight;
  scroller.style.display = '';
  scroller.scrollTop = top;
}

// ------------------------------------------------------------------ the stack and the load (pure)

/** What one change of the stack did: the entries it took off, and a change of the open state. */
export interface StackStep<T> {
  /** Entries that left the stack: their frames close. */
  closed: T[];
  /** The record was closed and now is open: remember the focus, start the timers. */
  opened: boolean;
  /** The record was open and now is closed. */
  ended: boolean;
}

/**
 * The stack of open documents and the open state of the record, with no DOM. The open state is
 * its own flag, so a document that replaces the whole stack (from the scene) or the top of it
 * never counts as a first open.
 */
export interface StackModel<T> {
  readonly items: readonly T[];
  readonly open: boolean;
  /** From the scene: all entries close and `item` opens alone. */
  openAlone(item: T): StackStep<T>;
  /** A link inside a document: `item` goes on top. */
  push(item: T): StackStep<T>;
  /** `item` takes the place of the top entry. */
  replace(item: T): StackStep<T>;
  /** The top entry closes. The last one closes the record. */
  back(): StackStep<T>;
  closeAll(): StackStep<T>;
  /**
   * How an entry shows: `top`, `under` (under the top one, inert, still in sight while the top
   * one opens), `rest` (hidden, once the top one has opened), or `gone` (not on the stack). The
   * top entry is never `rest`.
   */
  layer(item: T, topOpened: boolean): 'top' | 'under' | 'rest' | 'gone';
}

export function createStack<T>(): StackModel<T> {
  const items: T[] = [];
  let open = false;
  const step = (closed: T[], wasOpen: boolean): StackStep<T> => {
    open = items.length > 0;
    return { closed, opened: !wasOpen && open, ended: wasOpen && !open };
  };
  return {
    items,
    get open() {
      return open;
    },
    openAlone(item) {
      const was = open;
      const closed = items.splice(0);
      items.push(item);
      return step(closed, was);
    },
    push(item) {
      const was = open;
      items.push(item);
      return step([], was);
    },
    replace(item) {
      const was = open;
      const closed = items.splice(items.length - 1, 1);
      items.push(item);
      return step(closed, was);
    },
    back() {
      const was = open;
      const e = items.pop();
      return step(e === undefined ? [] : [e], was);
    },
    closeAll() {
      const was = open;
      return step(items.splice(0), was);
    },
    layer(item, topOpened) {
      const i = items.indexOf(item);
      if (i < 0) return 'gone';
      if (i === items.length - 1) return 'top';
      return topOpened ? 'rest' : 'under';
    },
  };
}

/** The outcome of the load of one document. */
export type LoadState =
  | { kind: 'data'; data: unknown }
  /** The store has no file for this document (204, or a file that fails its guard). */
  | { kind: 'missing' }
  /** The store has no YALDAWN files at all. */
  | { kind: 'no-record' }
  /** The first poll of live.json failed: the store could not be reached. */
  | { kind: 'unreachable' }
  /** A file could not be loaded and no copy is in memory. */
  | { kind: 'error' };

/** The words of each state that is not data. */
export const LOAD_WORDS = {
  'no-record': 'No record yet. The store has no YALDAWN files.',
  unreachable: 'The store could not be reached. Check the network and try again.',
  error: 'The record could not be read. Check the network and try again.',
} as const;

/**
 * Loads the data of one document. A loader that rejects means a network error; a loader that
 * resolves null means that the store has no file. Before live.json is in memory, it polls once.
 */
export async function loadDocument(
  feed: Feed,
  def: PageDef<unknown>,
  target: PageTarget,
): Promise<LoadState> {
  if (!feed.live && feed.status !== 'empty') await feed.refresh();
  if (!feed.live && !def.noLive)
    return { kind: feed.status === 'empty' ? 'no-record' : 'unreachable' };
  try {
    const data = await def.load(feed, target);
    return data === null ? { kind: 'missing' } : { kind: 'data', data };
  } catch {
    return { kind: 'error' };
  }
}

// ------------------------------------------------------------------ the record

interface Entry {
  target: PageTarget;
  def: PageDef<unknown>;
  frame: HTMLElement;
  title: HTMLElement;
  content: HTMLElement;
  foot: HTMLElement;
  /** `built_at` of live.json when the content was built. */
  builtAt: string | null;
  anims: Animation[];
  /** The open motion has ended (or there was none). */
  opened: boolean;
}

let uid = 0;
const AGE_TICK_MS = 30e3;

/** The controls that the Tab key moves through, inside the document on top. */
const FOCUSABLE =
  'a[href], button:not([disabled]), input, select, textarea, details > summary, [tabindex="0"]';

const sameTarget = (a: PageTarget, b: PageTarget): boolean =>
  a.page === b.page && (a.arm ?? '') === (b.arm ?? '') && (a.session ?? '') === (b.session ?? '');

/**
 * Builds the record inside `host` (the view's root, #yaldawn). The scene calls open() for a
 * landmark or a menu entry; a link inside a document opens the next one on the stack.
 */
export function createRecord(host: HTMLElement, deps: RecordDeps): RecordApi {
  const { feed } = deps;
  const root = h('div', { class: 'yd-record', attrs: { 'data-open': 'false' } });
  host.appendChild(root);

  const stack = createStack<Entry>();
  let stale: StaleInfo = { stale: false, session: null };
  let returnFocus: HTMLElement | null = null;
  let ageTimer: ReturnType<typeof setInterval> | undefined;

  const env = (): PageEnv => ({ live: feed.live, figureLine: deps.figureLine });
  const top = (): Entry | undefined => stack.items[stack.items.length - 1];
  const onStack = (e: Entry): boolean => stack.items.includes(e);

  /**
   * The one place that sets how each document on the stack shows, from the stack's state: the top
   * one is live; the ones under it are inert, and hidden once the top one has opened.
   */
  const syncLayers = (): void => {
    const topOpened = top()?.opened ?? false;
    for (const e of stack.items) {
      const layer = stack.layer(e, topOpened);
      e.frame.classList.toggle('yd-under', layer !== 'top');
      e.frame.classList.toggle('yd-rest', layer === 'rest');
      e.frame.inert = layer !== 'top';
    }
  };

  const renderFoot = (e: Entry): void => {
    clear(e.foot);
    e.foot.appendChild(
      h('p', 'yd-foot-main', footerText(e.builtAt ?? feed.live?.built_at ?? null, Date.now())),
    );
    const mark = staleText(stale);
    if (mark)
      e.foot.appendChild(
        h(
          'p',
          'yd-stale',
          h('span', { class: 'yd-stale-icon', attrs: { 'aria-hidden': 'true' } }, '!'),
          mark,
        ),
      );
    const newer = feed.live?.built_at ?? null;
    if (e.builtAt && newer && newer !== e.builtAt) {
      e.foot.appendChild(
        h(
          'p',
          'yd-newer',
          'Newer data is in. ',
          button('Show it', () => void fill(e), 'yd-doclink'),
        ),
      );
    }
  };
  const renderFeet = (): void => {
    for (const e of stack.items) renderFoot(e);
  };

  const onKey = (ev: KeyboardEvent): void => {
    if (ev.defaultPrevented) return;
    if (ev.key === 'Escape') {
      ev.preventDefault();
      closeAll();
      return;
    }
    if (ev.key !== 'Tab') return;
    // Focus stays inside the document on top.
    const e = top();
    if (!e) return;
    const els = [...e.frame.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (x) => x.offsetParent !== null,
    );
    const first = els[0];
    const last = els[els.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (!e.frame.contains(active)) {
      ev.preventDefault();
      first.focus();
    } else if (ev.shiftKey && (active === first || active === e.title)) {
      ev.preventDefault();
      last.focus();
    } else if (!ev.shiftKey && active === last) {
      ev.preventDefault();
      first.focus();
    }
  };

  /** Applies a change of the open state: the focus, the keys, the age timer, the scene. */
  const applyStep = (s: StackStep<Entry>): void => {
    for (const e of s.closed) void closeFrame(e);
    if (s.opened) {
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      root.dataset.open = 'true';
      document.addEventListener('keydown', onKey);
      clearInterval(ageTimer);
      ageTimer = setInterval(renderFeet, AGE_TICK_MS);
      deps.onOpenChange(true);
    }
    if (s.ended) {
      root.dataset.open = 'false';
      document.removeEventListener('keydown', onKey);
      clearInterval(ageTimer);
      ageTimer = undefined;
      deps.onOpenChange(false);
      const f = returnFocus;
      returnFocus = null;
      if (f && f.isConnected) f.focus({ preventScroll: true });
    }
  };

  feed.onChange(renderFeet);

  /** Builds the frame of one document, with the waiting state inside. */
  const buildFrame = (target: PageTarget, def: PageDef<unknown>, canBack: boolean): Entry => {
    const id = `yd-doc-${++uid}`;
    const head = def.head(target, env());
    const title = h('h2', { class: 'yd-doc-title', attrs: { id, tabindex: '-1' } }, head.title);
    const content = h('div', 'yd-doc-content');
    const foot = h('footer', 'yd-doc-foot');
    const headEl = h(
      'header',
      'yd-doc-head',
      canBack
        ? h(
            'button',
            {
              class: 'yd-back',
              attrs: { type: 'button', 'aria-label': 'Back' },
              on: { click: () => back() },
            },
            h('span', { attrs: { 'aria-hidden': 'true' } }, '\u2039'),
            h('span', 'yd-back-word', 'Back'),
          )
        : null,
      h('div', 'yd-doc-titles', h('div', 'yd-doc-kicker', head.kicker), title),
      h(
        'button',
        {
          class: 'yd-close',
          attrs: { type: 'button', 'aria-label': 'Close' },
          on: { click: () => closeAll() },
        },
        h('span', { attrs: { 'aria-hidden': 'true' } }, '\u00d7'),
      ),
    );
    const body = h('div', 'yd-doc-body', headEl, h('div', 'yd-doc-scroll', content, foot));
    const frame = h(
      'section',
      {
        class: `yd-doc yd-${def.frame}`,
        attrs: { role: 'dialog', 'aria-modal': 'false', 'aria-labelledby': id },
      },
      def.frame === 'scroll'
        ? h('div', { class: 'yd-roller yd-roller-top', attrs: { 'aria-hidden': 'true' } })
        : null,
      body,
      def.frame === 'scroll'
        ? h('div', { class: 'yd-roller yd-roller-bottom', attrs: { 'aria-hidden': 'true' } })
        : null,
    );
    return { target, def, frame, title, content, foot, builtAt: null, anims: [], opened: false };
  };

  const waiting = (e: Entry): void => {
    clear(e.content);
    e.content.appendChild(
      h(
        'div',
        { class: 'yd-wait', attrs: { role: 'status' } },
        h('span', 'yd-wait-dots', h('i'), h('i'), h('i')),
        'Reading the record',
      ),
    );
  };

  const plain = (e: Entry, text: string, retry?: () => void): void => {
    clear(e.content);
    e.content.appendChild(
      h('div', 'yd-plain', h('p', 'yd-lead', text), retry ? button('Try again', retry) : null),
    );
  };

  /** Puts the outcome of a load into the frame. */
  const finishLoad = (e: Entry, s: LoadState): void => {
    e.builtAt = feed.live?.built_at ?? null;
    if (s.kind === 'data') {
      try {
        const el = e.def.build(s.data, {
          ...env(),
          target: e.target,
          feed,
          open: push,
          replace,
          now: Date.now(),
        });
        clear(e.content);
        e.content.appendChild(el);
      } catch (err) {
        console.error('[record] build failed', err);
        plain(e, 'This document could not be built from the feed.');
      }
    } else if (s.kind === 'missing') {
      plain(e, e.def.missing(e.target));
    } else if (s.kind === 'no-record') {
      plain(e, LOAD_WORDS['no-record']);
    } else {
      plain(e, LOAD_WORDS[s.kind], () => void fill(e));
    }
    renderFoot(e);
  };

  /** Loads and builds the content of an open document again (for newer data or a retry). */
  const fill = async (e: Entry): Promise<void> => {
    waiting(e);
    const s = await loadDocument(feed, e.def, e.target);
    if (onStack(e)) finishLoad(e, s);
  };

  /** Shows a new entry: its frame, the open motion, and its content. */
  const show = async (e: Entry): Promise<void> => {
    syncLayers();
    waiting(e);
    renderFoot(e);
    // Unseen until its motion starts (pages.css): no scroll bar or close button shows early.
    e.frame.classList.add('yd-opening');
    root.appendChild(e.frame);
    let state: LoadState | null = null;
    const p = loadDocument(feed, e.def, e.target).then((s) => (state = s));
    // A file in memory resolves at once: then the content is in the frame when it opens.
    await Promise.race([p, nextFrame()]);
    if (!onStack(e)) return;
    const early: LoadState | null = state;
    if (early) finishLoad(e, early);
    const motion = !reducedMotion();
    if (motion) e.anims = openMotion(e.def.frame, e.frame);
    e.frame.classList.remove('yd-opening');
    e.title.focus({ preventScroll: true });
    if (motion) {
      await run(e.frame, e.anims);
      settle(e.frame, e.anims);
      e.anims = [];
    }
    e.opened = true;
    // A Back during the motion took this document off the stack: the one under it stays shown.
    if (!onStack(e)) return;
    // The documents under the new one hide now that it has opened. Back shows them again.
    syncLayers();
    if (!early) {
      const late = await p;
      if (!onStack(e)) return;
      finishLoad(e, late);
      if (motion && !e.anims.length) {
        e.anims = stagger(e.frame, 0);
        await run(e.frame, e.anims);
        settle(e.frame, e.anims);
        e.anims = [];
      }
    }
  };

  const closeFrame = async (e: Entry): Promise<void> => {
    for (const a of e.anims) a.cancel();
    e.anims = [];
    e.frame.inert = true;
    if (!reducedMotion()) await run(e.frame, closeMotion(e.def.frame, e.frame));
    e.frame.remove();
  };

  /** Opens a document on top of the stack (a link inside a document). */
  const push = (target: PageTarget): void => {
    const cur = top();
    if (cur && sameTarget(cur.target, target)) {
      cur.title.focus({ preventScroll: true });
      return;
    }
    const e = buildFrame(target, PAGES[target.page], stack.items.length > 0);
    applyStep(stack.push(e));
    void show(e);
  };

  /** Swaps the document on top of the stack, with no new Back step. */
  const replace = (target: PageTarget): void => {
    const cur = top();
    if (!cur) return push(target);
    if (sameTarget(cur.target, target)) return;
    const e = buildFrame(target, PAGES[target.page], stack.items.length > 1);
    applyStep(stack.replace(e));
    void show(e);
  };

  const back = (): void => {
    const s = stack.back();
    syncLayers();
    const prev = top();
    if (prev) {
      renderFoot(prev);
      prev.title.focus({ preventScroll: true });
    }
    applyStep(s);
  };

  const closeAll = (): void => {
    if (stack.open) applyStep(stack.closeAll());
  };

  return {
    open(target) {
      const cur = top();
      if (cur && stack.items.length === 1 && sameTarget(cur.target, target)) {
        cur.title.focus({ preventScroll: true });
        return;
      }
      // From the scene: the open documents close, and the new one opens alone.
      const e = buildFrame(target, PAGES[target.page], false);
      applyStep(stack.openAlone(e));
      void show(e);
    },
    close: closeAll,
    isOpen: () => stack.open,
    setStale(info) {
      stale = { stale: info.stale, session: info.session };
      renderFeet();
    },
  };
}
