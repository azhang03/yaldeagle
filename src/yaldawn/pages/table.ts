// Tables for the record: an optional sort on each column, a filter hook, rows in chunks of 60
// with a "Show more" button, and a sideways scroll inside the frame for a wide table.
//
// The table of the arms has no sort (no ranking of the arms). Pass `sortable: false` for it.
import { append, button, h, plural, type Child } from './dom';

/** Rows that render at one time. A longer list gets a "Show more" button (rule 10). */
export const CHUNK = 60;

export interface Column<R> {
  key: string;
  label: string;
  /** The header as built content (a term) for a column with no sort. Default: `label`. */
  head?(): Child;
  /** A longer text for the header's tooltip. */
  title?: string;
  /** Numbers align right. */
  align?: 'left' | 'right';
  /** The cell content: a string, a number, or a built node (feed text through dom.ts). */
  cell(row: R): Child;
  /** The value to sort by. A column without it has no sort. Null sorts last. */
  sort?(row: R): number | string | null;
  /** A class for the cells of this column (for example `yd-wrap` for a long text). */
  cls?: string;
}

export interface TableOpts<R> {
  columns: readonly Column<R>[];
  rows: readonly R[];
  /** False: no column sorts, whatever the columns say. Default true. */
  sortable?: boolean;
  /** The first sort. */
  sort?: { key: string; dir: 'asc' | 'desc' };
  /** Rows for each chunk. Default 60. */
  chunk?: number;
  /** A tap on a row, or on the button in its first cell. The row gets the look of a link. */
  onRow?(row: R): void;
  /** The words for a row's link, for a screen reader ("Open arm R"). */
  rowLabel?(row: R): string;
  /** A class for a row. */
  rowClass?(row: R): string;
  /** The words for no rows. */
  empty?: string;
  /** The table's caption, for a screen reader. */
  caption?: string;
  /** The first column stays in view on a sideways scroll. Default true. */
  stickyFirst?: boolean;
}

export interface Table<R> {
  /** The table in its scroll box, with the "Show more" button under it. */
  el: HTMLElement;
  /** New rows. The sort and the filter stay. */
  setRows(rows: readonly R[]): void;
  /** A filter of the rows. Null shows all. */
  setFilter(pred: ((row: R) => boolean) | null): void;
  /** Called with the count of rows in view (after the filter) and the count of all rows. */
  onView(fn: (inView: number, total: number) => void): void;
}

/** Compares two sort values. Null and NaN go last in both directions. */
export function compareValues(
  a: number | string | null,
  b: number | string | null,
  dir: 'asc' | 'desc',
): number {
  const na = a === null || (typeof a === 'number' && Number.isNaN(a));
  const nb = b === null || (typeof b === 'number' && Number.isNaN(b));
  if (na || nb) return na === nb ? 0 : na ? 1 : -1;
  const c =
    typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));
  return dir === 'asc' ? c : -c;
}

/** Builds a table. */
export function createTable<R>(opts: TableOpts<R>): Table<R> {
  const sortable = opts.sortable ?? true;
  const chunk = opts.chunk ?? CHUNK;
  let rows = opts.rows.slice();
  let filter: ((row: R) => boolean) | null = null;
  let sort = sortable ? (opts.sort ?? null) : null;
  let shown = 0;
  let view: R[] = [];
  const listeners: ((inView: number, total: number) => void)[] = [];

  const headCells = opts.columns.map((c) => {
    const canSort = sortable && !!c.sort;
    const th = h('th', {
      class: `${c.align === 'right' ? 'yd-r' : ''} ${c.cls ?? ''}`.trim() || undefined,
      attrs: { scope: 'col', title: c.title },
    });
    if (canSort) {
      th.appendChild(
        h(
          'button',
          {
            class: 'yd-sort',
            attrs: { type: 'button' },
            on: {
              click: () => {
                sort =
                  sort?.key === c.key
                    ? { key: c.key, dir: sort.dir === 'asc' ? 'desc' : 'asc' }
                    : { key: c.key, dir: c.align === 'right' ? 'desc' : 'asc' };
                render();
              },
            },
          },
          c.label,
          h('span', { class: 'yd-sort-mark', attrs: { 'aria-hidden': 'true' } }),
        ),
      );
    } else {
      append(th, c.head ? c.head() : c.label);
    }
    return th;
  });
  const tbody = h('tbody');
  const table = h(
    'table',
    `yd-table${opts.stickyFirst === false ? '' : ' yd-sticky'}${opts.onRow ? ' yd-linked' : ''}`,
    opts.caption ? h('caption', 'yd-sr', opts.caption) : null,
    h('thead', null, h('tr', null, ...headCells)),
    tbody,
  );
  const wrap = h(
    'div',
    {
      class: 'yd-table-wrap',
      attrs: { tabindex: '0', role: 'region', 'aria-label': opts.caption ?? 'Table' },
    },
    table,
  );
  const more = button('Show more', () => addChunk(), 'yd-btn yd-more');
  const status = h('span', 'yd-more-count yd-muted');
  const moreBox = h('div', 'yd-more-box', more, status);
  const el = h('div', 'yd-table-box', wrap, moreBox);

  const rowEl = (r: R): HTMLTableRowElement => {
    const cls = opts.rowClass?.(r) ?? '';
    const tr = h('tr', cls || null);
    const go = opts.onRow;
    for (const [i, c] of opts.columns.entries()) {
      let content = c.cell(r);
      // A table with an action puts it on a button in the first cell, so the row stays a row
      // and a screen reader still reads each number.
      if (go && i === 0) {
        content = h(
          'button',
          {
            class: 'yd-rowbtn',
            attrs: { type: 'button', 'aria-label': opts.rowLabel?.(r) },
            on: { click: () => go(r) },
          },
          content,
        );
      }
      tr.appendChild(
        h(
          'td',
          `${c.align === 'right' ? 'yd-r yd-num' : ''} ${c.cls ?? ''}`.trim() || null,
          content,
        ),
      );
    }
    if (go) {
      tr.addEventListener('click', (ev) => {
        // A link or a button inside the row keeps its own action.
        if ((ev.target as Element).closest('a, button, summary, input, select')) return;
        go(r);
      });
    }
    return tr;
  };

  const addChunk = (): void => {
    const next = view.slice(shown, shown + chunk);
    const frag = document.createDocumentFragment();
    for (const r of next) frag.appendChild(rowEl(r));
    tbody.appendChild(frag);
    shown += next.length;
    const left = view.length - shown;
    moreBox.hidden = left <= 0;
    more.textContent = `Show ${Math.min(chunk, left)} more`;
    status.textContent = `${shown} of ${plural(view.length, 'row')} shown.`;
  };

  const render = (): void => {
    view = filter ? rows.filter(filter) : rows.slice();
    const s = sort;
    const col = s ? opts.columns.find((c) => c.key === s.key) : undefined;
    if (s && col?.sort) {
      const get = col.sort;
      // A stable sort: equal values keep the feed's order.
      view = view
        .map((r, i) => ({ r, i, v: get(r) }))
        .sort((a, b) => compareValues(a.v, b.v, s.dir) || a.i - b.i)
        .map((x) => x.r);
    }
    for (const [i, c] of opts.columns.entries()) {
      const th = headCells[i];
      if (!th) continue;
      if (s?.key === c.key)
        th.setAttribute('aria-sort', s.dir === 'asc' ? 'ascending' : 'descending');
      else th.removeAttribute('aria-sort');
    }
    while (tbody.firstChild) tbody.removeChild(tbody.firstChild);
    shown = 0;
    if (!view.length) {
      tbody.appendChild(
        h(
          'tr',
          'yd-empty-row',
          h('td', { attrs: { colspan: String(opts.columns.length) } }, opts.empty ?? 'No rows.'),
        ),
      );
      moreBox.hidden = true;
    } else {
      addChunk();
    }
    for (const fn of listeners) fn(view.length, rows.length);
  };

  render();
  return {
    el,
    setRows(next) {
      rows = next.slice();
      render();
    },
    setFilter(pred) {
      filter = pred;
      render();
    },
    onView(fn) {
      listeners.push(fn);
      fn(view.length, rows.length);
    },
  };
}
