// The departures board to read: one row for each PC, and all the totals under it. A tap on the
// board of the scene opens it.
import './board.css';
import type { Model } from '../data/model';
import { BOARD_HEADS, flights, totalsAsOf, totalsHTML } from './board-content';
import { NO_SIGNAL, clockTime, newsText, type HudContext } from './card-content';

export interface BoardPanel {
  readonly root: HTMLElement;
  open(): void;
  close(): void;
  isOpen(): boolean;
  /** Writes the values at the play time. null: there is no feed yet. */
  update(ctx: HudContext | null): void;
}

const heads = Object.entries(BOARD_HEADS);

/** Makes the panel in host. onClose runs when the visitor closes it. */
export function createBoardPanel(host: HTMLElement, opts: { onClose(): void }): BoardPanel {
  const root = document.createElement('div');
  root.className = 'ya-boardbox';
  root.hidden = true;
  root.innerHTML = `<section class="ya-board" role="dialog" aria-modal="true" aria-labelledby="ya-board-title" tabindex="-1">
    <header><svg viewBox="0 0 40 24" aria-hidden="true"><path d="M2 20h36v3H2zM3 9l5-1 5 4 9-3L13 1l4-1 15 6 5-1c3 0 3 3 0 4L9 17z" fill="currentColor"/></svg>
      <h2 id="ya-board-title">Departures</h2><time></time><button type="button" aria-label="Close">✕</button></header>
    <div class="ya-board-in">
      <p class="ya-board-news"></p>
      <table><thead><tr>${heads.map(([, [name, small]]) => `<th scope="col">${name}${small ? `<small>${small}</small>` : ''}</th>`).join('')}</tr></thead><tbody></tbody></table>
      <h3>This airline so far<small></small></h3>
      <div class="ya-board-totals"></div>
      <p class="ya-board-foot">Please do not leave your luggage alone. A camel will take it.</p>
    </div>
  </section>`;
  host.append(root);
  const q = (sel: string): HTMLElement => {
    const el = root.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`The board has no ${sel}.`);
    return el;
  };
  const panel = q('.ya-board');
  const el = {
    time: q('time'),
    news: q('.ya-board-news'),
    body: q('tbody'),
    asOf: q('h3 small'),
    totals: q('.ya-board-totals'),
  };

  let ctx: HudContext | null = null;
  let shown: { model: Model | null; second: number; minute: number } | null = null;
  let before: Element | null = null;
  const last = new Map<HTMLElement, string>();
  const cells = new Map<string, HTMLElement>();

  /** Writes html only when it is new, and says if it wrote. */
  function set(target: HTMLElement, html: string): boolean {
    if (last.get(target) === html) return false;
    const first = !last.has(target);
    last.set(target, html);
    target.innerHTML = html;
    return !first;
  }

  function write(): void {
    // The age of old news grows while the play time stands still.
    const next = {
      model: ctx?.model ?? null,
      second: Math.floor((ctx?.view.t ?? 0) / 1000),
      minute: Math.floor((ctx?.nowMs ?? 0) / 60_000),
    };
    if (
      shown &&
      shown.model === next.model &&
      shown.second === next.second &&
      shown.minute === next.minute
    ) {
      return;
    }
    shown = next;
    set(el.time, ctx ? clockTime(ctx.view.t) : '');
    set(el.news, ctx ? newsText(ctx) : '');
    set(el.asOf, totalsAsOf(ctx));
    set(el.totals, totalsHTML(ctx));
    const rows = flights(ctx);
    if (!rows.length) {
      cells.clear();
      set(
        el.body,
        `<tr class="ya-board-empty"><td colspan="${heads.length}">${NO_SIGNAL}</td></tr>`,
      );
      return;
    }
    for (const row of rows) {
      if (!cells.has(`${row.id} status`)) {
        // The first rows take the place of the empty line.
        if (!cells.size) el.body.replaceChildren();
        last.delete(el.body);
        const tr = document.createElement('tr');
        for (const { key } of row.cells) {
          const td = document.createElement('td');
          td.dataset.head = BOARD_HEADS[key]?.[0] ?? '';
          td.className = `ya-c-${key}`;
          const flap = document.createElement('div');
          td.append(flap);
          tr.append(td);
          cells.set(`${row.id} ${key}`, flap);
        }
        el.body.append(tr);
      }
      for (const { key, html } of row.cells) {
        const cell = cells.get(`${row.id} ${key}`);
        if (cell && set(cell, html)) {
          cell.firstElementChild?.classList.add('ya-flip');
        }
      }
    }
  }

  function close(): void {
    if (root.hidden) return;
    root.hidden = true;
    document.removeEventListener('keydown', onKey, true);
    if (before instanceof HTMLElement) before.focus({ preventScroll: true });
    before = null;
  }
  function dismiss(): void {
    close();
    opts.onClose();
  }
  function onKey(ev: KeyboardEvent): void {
    if (host.dataset.active === 'false') return;
    if (ev.key === 'Escape') {
      // A card can be open under the panel. It must stay.
      ev.preventDefault();
      dismiss();
    } else if (ev.key === 'Tab') {
      // The close button is the only stop inside the panel.
      ev.preventDefault();
      q('button').focus();
    }
  }
  q('button').addEventListener('click', dismiss);
  root.addEventListener('click', (ev) => {
    if (ev.target === root) dismiss();
  });

  return {
    root,
    open() {
      if (!root.hidden) return;
      before = document.activeElement;
      root.hidden = false;
      shown = null;
      write();
      document.addEventListener('keydown', onKey, true);
      panel.focus({ preventScroll: true });
    },
    close,
    isOpen: () => !root.hidden,
    update(next) {
      ctx = next;
      if (!root.hidden) write();
    },
  };
}
