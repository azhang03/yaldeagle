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
  /** The wall clock when the document was built (UTC ms). */
  now: number;
}

/** One page of the record. */
export interface PageDef<D> {
  frame: FrameKind;
  /** The small line over the title, and the title. */
  head(target: PageTarget, env: PageEnv): { kicker: string; title: string };
  /** Asks the feed for the files. Resolves to null when the store does not have them. */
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

/** Runs the animations with will-change on, and resolves when they end. */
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
  closing: boolean;
}

let uid = 0;
const AGE_TICK_MS = 30e3;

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

  const stack: Entry[] = [];
  let stale: StaleInfo = { stale: false, session: null };
  let returnFocus: HTMLElement | null = null;
  let ageTimer: ReturnType<typeof setInterval> | undefined;

  const env = (): PageEnv => ({ live: feed.live, figureLine: deps.figureLine });
  const top = (): Entry | undefined => stack[stack.length - 1];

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
    for (const e of stack) renderFoot(e);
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
    const els = [
      ...e.frame.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, select, textarea, [tabindex="0"]',
      ),
    ].filter((x) => x.offsetParent !== null);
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

  const setOpen = (open: boolean): void => {
    root.dataset.open = String(open);
    if (open) {
      document.addEventListener('keydown', onKey);
      ageTimer = setInterval(renderFeet, AGE_TICK_MS);
    } else {
      document.removeEventListener('keydown', onKey);
      clearInterval(ageTimer);
    }
    deps.onOpenChange(open);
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
    return { target, def, frame, title, content, foot, builtAt: null, anims: [], closing: false };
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

  /** Builds the content from loaded data. */
  const build = (e: Entry, data: unknown | null): void => {
    e.builtAt = feed.live?.built_at ?? null;
    if (data === null) {
      plain(e, e.def.missing(e.target));
    } else {
      try {
        const el = e.def.build(data, {
          ...env(),
          target: e.target,
          feed,
          open: push,
          now: Date.now(),
        });
        clear(e.content);
        e.content.appendChild(el);
      } catch (err) {
        console.error('[record] build failed', err);
        plain(e, 'This document could not be built from the feed.');
      }
    }
    renderFoot(e);
  };

  /** The data of a document. Null: no record or no file. Before the first poll ends, it waits. */
  const load = async (e: Entry): Promise<unknown | null> => {
    if (!feed.live && feed.status === 'connecting') await feed.refresh();
    if (!feed.live && !e.def.noLive) return null;
    return e.def.load(feed, e.target);
  };

  const noRecord = (e: Entry): boolean => !feed.live && !e.def.noLive;

  /** Loads and builds the content of an open document again (for newer data or a retry). */
  const fill = async (e: Entry): Promise<void> => {
    waiting(e);
    let data: unknown = null;
    let failed = false;
    try {
      data = await load(e);
    } catch {
      failed = true;
    }
    if (stack.includes(e)) finishLoad(e, data, failed);
  };

  /** Opens a document on top of the stack. */
  const push = (target: PageTarget): void => {
    const cur = top();
    if (cur && sameTarget(cur.target, target)) {
      cur.title.focus({ preventScroll: true });
      return;
    }
    const def = PAGES[target.page];
    const e = buildFrame(target, def, stack.length > 0);
    const under = stack.slice();
    stack.push(e);
    for (const u of under) {
      u.frame.classList.add('yd-under');
      u.frame.inert = true;
    }
    if (stack.length === 1) {
      returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      setOpen(true);
    }
    void show(e, under);
  };

  const show = async (e: Entry, under: Entry[]): Promise<void> => {
    waiting(e);
    renderFoot(e);
    root.appendChild(e.frame);
    let data: unknown = undefined;
    let failed = false;
    const p = load(e).then(
      (d) => (data = d ?? null),
      () => (failed = true),
    );
    // A file in memory resolves at once: then the content is in the frame when it opens.
    await Promise.race([p, nextFrame()]);
    if (!stack.includes(e)) return;
    const ready = data !== undefined || failed;
    if (ready) finishLoad(e, data, failed);
    const motion = !reducedMotion();
    if (motion) {
      e.anims = openMotion(e.def.frame, e.frame);
      e.title.focus({ preventScroll: true });
      await run(e.frame, e.anims);
    } else {
      e.title.focus({ preventScroll: true });
    }
    // On a phone the document covers the screen, so the ones under it can rest.
    for (const u of under) if (stack.includes(u)) u.frame.classList.add('yd-rest');
    if (!ready) {
      await p;
      if (!stack.includes(e)) return;
      finishLoad(e, data, failed);
      if (motion) e.anims = stagger(e.frame, 0);
    }
  };

  const finishLoad = (e: Entry, data: unknown, failed: boolean): void => {
    if (failed) plain(e, 'The record could not be read. Check the network.', () => void fill(e));
    else if (noRecord(e)) plain(e, 'No record yet. The store has no YALDAWN files.');
    else build(e, (data as unknown | null) ?? null);
  };

  const closeFrame = async (e: Entry): Promise<void> => {
    e.closing = true;
    for (const a of e.anims) a.cancel();
    if (!reducedMotion()) await run(e.frame, closeMotion(e.def.frame, e.frame));
    e.frame.remove();
  };

  const back = (): void => {
    const e = stack.pop();
    if (!e) return;
    if (!stack.length) {
      void closeFrame(e);
      finishClose();
      return;
    }
    const prev = top();
    if (prev) {
      prev.frame.classList.remove('yd-under', 'yd-rest');
      prev.frame.inert = false;
      renderFoot(prev);
    }
    void closeFrame(e).then(() => prev?.title.focus({ preventScroll: true }));
  };

  const finishClose = (): void => {
    setOpen(false);
    const f = returnFocus;
    returnFocus = null;
    if (f && f.isConnected) f.focus({ preventScroll: true });
  };

  const closeAll = (): void => {
    if (!stack.length) return;
    const all = stack.splice(0);
    for (const e of all) void closeFrame(e);
    finishClose();
  };

  return {
    open(target) {
      const cur = top();
      if (cur && sameTarget(cur.target, target)) {
        cur.title.focus({ preventScroll: true });
        return;
      }
      if (stack.length) {
        // From the scene: the open documents close, and the new one opens alone.
        for (const e of stack.splice(0)) void closeFrame(e);
        push(target);
        return;
      }
      push(target);
    },
    close: closeAll,
    isOpen: () => stack.length > 0,
    setStale(info) {
      stale = { stale: info.stale, session: info.session };
      renderFeet();
    },
  };
}
