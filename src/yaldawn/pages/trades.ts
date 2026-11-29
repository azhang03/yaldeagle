// Page D, closed trades (tablet): one row for each position that closed, a month at a time
// (newest first, older months by a button), a filter by arm, symbol, edge class, and exit date,
// a sort on each column, the count of rows in view, and the histogram of one arm.
//
// The histogram is the feed's own bins from the arm file. So it covers all of the arm's closed
// trades and does not follow the other filters. The page says so.
import type { ArmFile, LiveFile, Trade, TradesFile } from '../data/contract';
import { DASH, fmtBp, fmtFracBp, fmtUsd } from '../data/format';
import { labelWords, pickRange } from './arm';
import { armColor, histogram } from './chart';
import {
  button,
  feedText,
  foldText,
  h,
  note,
  num,
  reducedMotion,
  section,
  sessionYear,
  term,
} from './dom';
import type { PageDef } from './shell';
import { createTable, type Column } from './table';

// ------------------------------------------------------------------ text and filter (pure)

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A month of the feed in words: "2026-11" is "Nov 2026". */
export function monthLabel(month: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(month);
  return m ? `${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[1]}` : month;
}

/** A Map, so a feed word such as "constructor" never finds a key of a plain object. */
const ENDED_BY: ReadonlyMap<string, string> = new Map([
  ['planned_exit', 'the written exit'],
  ['late_exit', 'the written exit, after a missed sale'],
  ['close_action', 'a close in the decision'],
  ['close_line', "a close line from the arm's own rule"],
]);

/** What ended a trade, in plain words (FEED.md section 5). Null when the ledger does not say. */
export function endedByText(s: string | null): string | null {
  if (s === null) return null;
  const known = ENDED_BY.get(s);
  if (known) return known;
  const ca = /^corporate_action:(.+)$/.exec(s);
  if (ca) return `a corporate action (${labelWords(ca[1] ?? '')})`;
  return labelWords(s);
}

/** The edge class filter value of a trade with no edge class. */
export const NO_EDGE = '(none)';

export interface TradeFilter {
  /** Null: all arms. */
  arm: string | null;
  /** Part of the symbol, any case. Empty: all. */
  symbol: string;
  /** Null: all. NO_EDGE: the trades with no edge class. */
  edge: string | null;
  /** The first and the last exit session, or null. */
  from: string | null;
  to: string | null;
}

export const ALL_TRADES: TradeFilter = { arm: null, symbol: '', edge: null, from: null, to: null };

/** True when a trade passes the filter. */
export function tradeMatches(t: Trade, f: TradeFilter): boolean {
  if (f.arm !== null && t.arm !== f.arm) return false;
  const sym = f.symbol.trim().toUpperCase();
  if (sym && !t.symbol.toUpperCase().includes(sym)) return false;
  if (f.edge !== null && (t.edge_class ?? NO_EDGE) !== f.edge) return false;
  if (f.from && t.exit_session < f.from) return false;
  if (f.to && t.exit_session > f.to) return false;
  return true;
}

/** The count line: "41 of 220 trades in view. Loaded: Nov 2026." */
export function countLine(inView: number, total: number, loaded: readonly string[]): string {
  const months = loaded.map(monthLabel).join(', ');
  return `${inView} of ${total} ${total === 1 ? 'trade' : 'trades'} in view. Loaded: ${months || 'no month'}.`;
}

// ------------------------------------------------------------------ the page

interface TradesData {
  live: LiveFile;
  /** The months with a closed trade, newest first. */
  months: string[];
  /** The newest month, or null when the store does not have it. */
  first: TradesFile | null;
  /** The arm of the histogram at the start, and its file. */
  histArm: string | null;
  histFile: ArmFile | null;
}

function columns(): Column<Trade>[] {
  return [
    {
      key: 'arm',
      label: 'Arm',
      cell: (t) => {
        const dot = h('span', 'yd-dot');
        dot.style.background = armColor(t.arm);
        return h('span', 'yd-arm-cell', dot, h('b', null, t.arm));
      },
      sort: (t) => t.arm,
    },
    { key: 'symbol', label: 'Symbol', cell: (t) => t.symbol, sort: (t) => t.symbol },
    {
      key: 'entry',
      label: 'Entry',
      cell: (t) => sessionYear(t.entry_session),
      sort: (t) => t.entry_session,
    },
    {
      key: 'entryPrice',
      label: 'Entry price',
      align: 'right',
      cell: (t) => fmtUsd(t.entry_price),
      sort: (t) => t.entry_price,
    },
    {
      key: 'exit',
      label: 'Exit',
      cell: (t) => sessionYear(t.exit_session),
      sort: (t) => t.exit_session,
    },
    {
      key: 'exitPrice',
      label: 'Exit price',
      align: 'right',
      cell: (t) => fmtUsd(t.exit_price),
      sort: (t) => t.exit_price,
    },
    {
      key: 'held',
      label: 'Sessions held',
      title: 'From entry to exit, both counted. 1 is in and out on one session.',
      align: 'right',
      cell: (t) => (t.sessions_held === null ? DASH : String(t.sessions_held)),
      sort: (t) => t.sessions_held,
    },
    {
      key: 'netUsd',
      label: 'Net, $',
      title: 'Sales less buys, plus dividends, less fees',
      align: 'right',
      cell: (t) => num(fmtUsd(t.net_usd, { signed: true }), t.net_usd),
      sort: (t) => t.net_usd,
    },
    {
      key: 'net',
      label: 'Net',
      title: 'The net over the dollars of all buys',
      align: 'right',
      cell: (t) => num(fmtFracBp(t.net_return), t.net_return),
      sort: (t) => t.net_return,
    },
    {
      key: 'hedged',
      label: 'Hedged',
      title: 'The net less the hedge of the position, over the dollars of all buys',
      align: 'right',
      cls: 'yd-keycol',
      cell: (t) => num(fmtBp(t.hedged_return_bp), t.hedged_return_bp),
      sort: (t) => t.hedged_return_bp,
    },
    {
      key: 'edge',
      label: 'Edge class',
      cell: (t) => (t.edge_class === null ? labelWords(null) : term(t.edge_class)),
      sort: (t) => t.edge_class,
    },
    {
      key: 'ended',
      label: 'Ended by',
      cell: (t) => feedText(endedByText(t.ended_by)),
      sort: (t) => endedByText(t.ended_by),
    },
    {
      key: 'thesis',
      label: 'Thesis',
      cls: 'yd-wrap',
      cell: (t) => foldText(t.thesis),
      sort: (t) => t.thesis,
    },
  ];
}

/** A select with "All" first. `options` are [value, text] pairs. */
function picker(
  label: string,
  options: readonly [string, string][],
  value: string,
): HTMLSelectElement {
  const el = h('select', { attrs: { 'aria-label': label } });
  setOptions(el, options, value);
  return el;
}

function setOptions(
  el: HTMLSelectElement,
  options: readonly [string, string][],
  value: string,
): void {
  el.replaceChildren(
    ...options.map(([v, text]) => {
      const o = h('option', { attrs: { value: v } }, text);
      if (v === value) o.selected = true;
      return o;
    }),
  );
}

/** The options of an exit select: "Any", then each exit session of the trades, oldest first. */
export function exitOptions(trades: readonly Trade[]): [string, string][] {
  const sessions = [...new Set(trades.map((t) => t.exit_session))].sort();
  return [['', 'Any'], ...sessions.map((s): [string, string] => [s, sessionYear(s)])];
}

function edgeOptions(trades: readonly Trade[]): [string, string][] {
  const set = new Set(trades.map((t) => t.edge_class ?? NO_EDGE));
  const named = [...set].filter((e) => e !== NO_EDGE).sort();
  return [
    ['', 'All'],
    ...named.map((e): [string, string] => [e, labelWords(e)]),
    ...(set.has(NO_EDGE) ? [[NO_EDGE, 'none named'] as [string, string]] : []),
  ];
}

export const tradesPage: PageDef<TradesData> = {
  frame: 'tablet',
  head: () => ({ kicker: 'The treasury', title: 'Closed trades' }),
  async load(feed, target) {
    const live = feed.live;
    if (!live) return null;
    const months = live.months.map((m) => m.month).sort((a, b) => b.localeCompare(a));
    const histArm = target.arm ?? live.arms[0]?.arm ?? null;
    const [first, histFile] = await Promise.all([
      months[0] ? feed.trades(months[0]) : Promise.resolve(null),
      histArm ? feed.arm(histArm) : Promise.resolve(null),
    ]);
    return { live, months, first, histArm, histFile };
  },
  missing: () => 'No record yet.',
  build(data, ctx) {
    const { live, months } = data;
    if (!months.length) {
      return h('div', 'yd-page-trades', h('p', 'yd-lead', 'No trade has closed yet.'));
    }
    const arms = live.arms.map((a) => a.arm);
    let all: Trade[] = data.first ? data.first.trades.slice() : [];
    const loaded: string[] = data.first && months[0] ? [months[0]] : [];
    let nextIdx = loaded.length ? 1 : 0;
    const filter: TradeFilter = { ...ALL_TRADES, arm: ctx.target.arm ?? null };

    // The filter.
    const armEl = picker(
      'Arm',
      [['', 'All'], ...arms.map((a): [string, string] => [a, a])],
      filter.arm ?? '',
    );
    const symEl = h('input', {
      attrs: {
        type: 'search',
        placeholder: 'Symbol',
        'aria-label': 'Symbol',
        autocomplete: 'off',
        spellcheck: 'false',
      },
    });
    const edgeEl = picker('Edge class', edgeOptions(all), '');
    // The exit range: two selects of the exit sessions in the loaded months, "Any" at first.
    const fromEl = picker('Exit from', exitOptions(all), '');
    const toEl = picker('Exit to', exitOptions(all), '');
    const table = createTable({
      columns: columns(),
      rows: all,
      sort: { key: 'exit', dir: 'desc' },
      caption: 'The closed trades',
      empty: 'No trade matches the filter.',
    });
    const count = h('p', { class: 'yd-count', attrs: { 'aria-live': 'polite' } });
    table.onView((inView, total) => {
      count.textContent = countLine(inView, total, loaded);
    });
    const apply = (): void => {
      if (fromEl.value && toEl.value) {
        // The selects show the range in use, also after a swap.
        [fromEl.value, toEl.value] = pickRange(fromEl.value, toEl.value);
      }
      filter.arm = armEl.value || null;
      filter.symbol = symEl.value;
      filter.edge = edgeEl.value || null;
      filter.from = fromEl.value || null;
      filter.to = toEl.value || null;
      table.setFilter((t) => tradeMatches(t, filter));
    };
    for (const el of [armEl, edgeEl, fromEl, toEl]) el.addEventListener('change', apply);
    symEl.addEventListener('input', apply);
    const clearBtn = button(
      'Clear the filter',
      () => {
        armEl.value = '';
        symEl.value = '';
        edgeEl.value = '';
        fromEl.value = '';
        toEl.value = '';
        apply();
        void showHist(histEl.value);
      },
      'yd-btn',
    );
    if (filter.arm) apply();

    // The older months.
    const moreBox = h('div', 'yd-trades-more');
    const renderMore = (): void => {
      const m = months[nextIdx];
      if (!m) {
        moreBox.replaceChildren(
          note(months.length ? 'Each month with a closed trade is loaded.' : ''),
        );
        return;
      }
      const rows = live.months.find((x) => x.month === m)?.trades;
      const btn = button(
        `Load ${monthLabel(m)}${rows === undefined ? '' : ` (${rows} trades)`}`,
        () => {
          btn.disabled = true;
          btn.textContent = `Loading ${monthLabel(m)}`;
          ctx.feed.trades(m).then(
            (file) => {
              nextIdx += 1;
              if (file) {
                loaded.push(m);
                all = all.concat(file.trades);
                setOptions(edgeEl, edgeOptions(all), edgeEl.value);
                setOptions(fromEl, exitOptions(all), fromEl.value);
                setOptions(toEl, exitOptions(all), toEl.value);
                table.setRows(all);
                renderMore();
              } else {
                moreBox.replaceChildren(
                  note(`The store has no file for ${monthLabel(m)}.`),
                  months[nextIdx] ? button('Load the next month', renderMore) : '',
                );
              }
            },
            () => {
              btn.disabled = false;
              btn.textContent = `Load ${monthLabel(m)}: try again`;
            },
          );
        },
      );
      moreBox.replaceChildren(btn);
    };
    renderMore();

    // The histogram of one arm, from the arm's file.
    const files = new Map<string, ArmFile | null>();
    if (data.histArm) files.set(data.histArm, data.histFile);
    const histEl = picker(
      'The arm of the chart',
      arms.map((a): [string, string] => [a, a]),
      data.histArm ?? '',
    );
    const histHolder = h('div', 'yd-hist-holder');
    const histNote = note();
    let want = '';
    const showHist = async (arm: string): Promise<void> => {
      want = arm;
      histEl.value = arm;
      let file = files.get(arm);
      if (file === undefined) {
        histNote.textContent = `Reading the file of ${arm}.`;
        try {
          file = await ctx.feed.arm(arm);
        } catch {
          file = null;
        }
        files.set(arm, file);
      }
      if (want !== arm) return;
      if (!file) {
        histHolder.replaceChildren();
        histNote.textContent = `The store has no file for ${arm}, so there is no chart.`;
        return;
      }
      const hg = file.histogram;
      histHolder.replaceChildren(
        histogram(`The hedged return of the closed trades of ${arm}, in bp`, {
          bins: hg.bins.map((b) => ({ low: b.low_bp, high: b.high_bp, count: b.count })),
          unit: 'bp',
          color: armColor(arm),
        }),
      );
      histNote.textContent = `The chart covers all of the closed trades of ${arm} from its own file: ${hg.trades} in the bins, and ${hg.missing} more with no hedged return. It does not follow the other filters.`;
    };
    histEl.addEventListener('change', () => void showHist(histEl.value));
    armEl.addEventListener('change', () => {
      if (armEl.value) void showHist(armEl.value);
    });
    if (data.histArm) void showHist(data.histArm);

    const field = (label: string, el: HTMLElement): HTMLElement =>
      h('label', 'yd-field', h('span', null, label), el);
    const histSec = section(
      'The spread of the hedged return',
      h('div', 'yd-chart-tools', field('Arm', histEl)),
      histHolder,
      histNote,
    );
    // On a phone the chart is below many rows, so a link near the top jumps to it.
    const jump = button(
      'The spread of the hedged returns',
      () =>
        histSec.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start' }),
      'yd-doclink',
    );

    return h(
      'div',
      'yd-page-trades',
      h(
        'p',
        'yd-lead',
        'Each row is one position that closed: its first buy, the sale that set it to zero, and what it earned. The ',
        term('hedged return'),
        ' takes out what the market, the sector, and the style of the stock earned over the same hours. Returns are in ',
        term('bp'),
        '.',
      ),
      h('p', 'yd-links', jump),
      section(
        'The trades',
        h(
          'div',
          { class: 'yd-filter', attrs: { role: 'group', 'aria-label': 'Filter the trades' } },
          field('Arm', armEl),
          field('Symbol', symEl),
          field('Edge class', edgeEl),
          field('Exit from', fromEl),
          field('Exit to', toEl),
          clearBtn,
        ),
        count,
        table.el,
        moreBox,
        note('Tap a header to sort. Tap a thesis to read all of it. The newest month loads first.'),
      ),
      histSec,
    );
  },
};
