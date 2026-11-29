// Page B, one arm (stele): who the figure is, what the arm is, the hedged numbers with their
// days and t, the book value with the hedged total beside it, the days chart, where the net
// return came from, the table of the days, the two tables by kind of idea, the open positions,
// and the links to the newest decision, to arm against arm, and to the weekly review.
//
// The page shows the feed's numbers. It adds only sums and running totals of the daily series.
import type {
  ArmDay,
  ArmFile,
  ArmNumbers,
  GroupRow,
  HedgeParts,
  LiveFile,
  OpenPosition,
} from '../data/contract';
import {
  DASH,
  fmtBp,
  fmtDays,
  fmtFracBp,
  fmtPct,
  fmtSession,
  fmtShare,
  fmtT,
  fmtUsd,
} from '../data/format';
import { armColor, barLineChart, partsChart, type Part } from './chart';
import {
  docLink,
  fact,
  facts,
  feedText,
  foldText,
  h,
  note,
  num,
  plural,
  section,
  sessionYear,
  term,
  words,
} from './dom';
import { runningTotal } from './overview';
import type { PageDef } from './shell';
import { createTable, type Column } from './table';

// ------------------------------------------------------------------ text and sums (pure)

/** The words for an arm with no text in the feed. */
export const NO_TEXT = 'No text in the record for this arm yet.';

/** True when the arm has at least one scored day. */
export function hasScore(a: ArmNumbers): boolean {
  return a.scored_days !== null && a.scored_days > 0;
}

/** The line of an arm with no scored day yet, in place of its numbers. */
export function noScoreLine(a: ArmNumbers): string {
  const first = a.first_scored_day ? `, ${sessionYear(a.first_scored_day)}` : '';
  return `This arm has no scored day yet. Its numbers come after its first scored day${first}.`;
}

/** A mean with its days and its t (rule 3): "a day, over 10 days, t −1.77". */
export function meanSub(days: number | null, t: number | null): string {
  return `a day, over ${fmtDays(days)}, t ${fmtT(t)}`;
}

/** The 12 parts of the hedge in the feed's two stages, with FEED.md's labels. */
export const PART_LABELS: readonly { key: keyof HedgeParts; label: string; group?: string }[] = [
  { key: 'fund_mkt', label: 'SPY', group: 'Stage 1: the funds' },
  { key: 'fund_sector', label: 'The sector fund' },
  { key: 'fund_size', label: 'IWM' },
  { key: 'fund_mom', label: 'MTUM' },
  { key: 'fund_value', label: 'VLUE' },
  { key: 'xs_level', label: 'Level', group: 'Stage 2: the cross-section' },
  { key: 'xs_sector', label: 'Sector' },
  { key: 'size', label: 'Size' },
  { key: 'size2', label: 'Size squared' },
  { key: 'mom', label: 'Momentum' },
  { key: 'rev', label: 'Reversal' },
  { key: 'vol', label: 'Volatility' },
];

export interface PartSums {
  /** The sum of each part in bp. */
  parts: Record<keyof HedgeParts, number>;
  /** The sum of the hedged returns in bp: the rest. */
  rest: number;
  /** The sum of the net returns in bp. */
  net: number;
  /** The days in the range that have the parts, the hedged return, and the net return. */
  days: number;
}

/**
 * The sums in bp of each part, the rest (the hedged return), and the net return, over the days
 * from `from` through `to`. A day that lacks one of them is left out of all sums, so the parts
 * and the rest add up to the net.
 */
export function sumParts(days: readonly ArmDay[], from: string, to: string): PartSums {
  const parts = Object.fromEntries(PART_LABELS.map((p) => [p.key, 0])) as Record<
    keyof HedgeParts,
    number
  >;
  let rest = 0;
  let net = 0;
  let n = 0;
  for (const d of days) {
    if (d.session < from || d.session > to) continue;
    if (!d.parts || d.hedged_return === null || d.net_return === null) continue;
    for (const p of PART_LABELS) parts[p.key] += d.parts[p.key] * 1e4;
    rest += d.hedged_return * 1e4;
    net += d.net_return * 1e4;
    n += 1;
  }
  return { parts, rest, net, days: n };
}

/** The session of the arm's newest weekly review, or null. */
export function newestReview(live: LiveFile | null, arm: string): string | null {
  let best: string | null = null;
  for (const r of live?.reviews ?? [])
    if (r.arm === arm && (!best || r.session > best)) best = r.session;
  return best;
}

/** An edge class or a group label in plain words: "joined_sources" is "joined sources". */
export function labelWords(s: string | null): string {
  return s === null ? 'none named' : words(s);
}

// ------------------------------------------------------------------ the page

interface ArmData {
  file: ArmFile;
  live: LiveFile | null;
}

/** The cost of a day: spread plus fees, in bp of the book (a sum). Null when either is missing. */
export function dayCost(d: ArmDay): number | null {
  return d.cost_spread_bp === null || d.cost_fees_bp === null
    ? null
    : d.cost_spread_bp + d.cost_fees_bp;
}

/** The range in use for two picked sessions: the earlier one first. */
export function pickRange(a: string, b: string): [string, string] {
  return a <= b ? [a, b] : [b, a];
}

const intText = (n: number | null): string => (n === null ? DASH : String(n));

/** A size in bp with no sign (a spread or a cost is never below zero). */
const sizeBp = (x: number | null, digits = 1): string => fmtBp(x, digits).replace(/^\+/, '');

/** The book value card. The hedged total sits beside it, or the words that it has none yet. */
function bookCard(a: ArmFile): HTMLElement {
  return fact(
    'Book value',
    fmtUsd(a.nav),
    h(
      'span',
      null,
      a.nav_session ? `on ${fmtSession(a.nav_session)}, of $1,000; ` : 'of $1,000; ',
      a.total_hedged_bp === null
        ? 'no hedged number yet'
        : h('span', null, 'hedged total ', num(fmtBp(a.total_hedged_bp), a.total_hedged_bp)),
    ),
  );
}

function numbers(a: ArmFile): HTMLElement {
  return facts(
    fact(
      'Total hedged',
      num(fmtBp(a.total_hedged_bp), a.total_hedged_bp),
      a.through ? `the sum of ${fmtDays(a.scored_days)}, through ${fmtSession(a.through)}` : null,
      { key: true },
    ),
    fact('Mean hedged', num(fmtBp(a.mean_bp), a.mean_bp), meanSub(a.scored_days, a.t), {
      key: true,
    }),
    bookCard(a),
    fact(
      'Total net',
      num(fmtBp(a.total_net_bp), a.total_net_bp),
      h('span', null, 'hedged total ', num(fmtBp(a.total_hedged_bp), a.total_hedged_bp)),
    ),
    fact('Random books', fmtShare(a.c_rand_p), 'of 1,000 did as well or better'),
    fact('Hit rate', fmtShare(a.hit_rate), 'of scored days above zero, hedged'),
    fact('Standard deviation', sizeBp(a.sd_bp), 'of the daily hedged return'),
    fact(
      '95% lower bound',
      num(fmtBp(a.cs_lower_bp), a.cs_lower_bp),
      a.cs_lower_bp === null ? 'the feed gives it from day 10' : 'of the mean hedged return',
    ),
    fact('Spread cost', sizeBp(a.cost_spread_bp_total), 'the sum, in bp of the book'),
    fact(
      'Fees',
      sizeBp(a.cost_fees_bp_total),
      `the sum, in bp of the book; ${fmtUsd(a.fees_usd_total)} booked`,
    ),
    fact('In stocks', fmtShare(a.mean_in_stocks), 'the mean share of the book'),
    fact('Average win', num(fmtBp(a.average_win_bp), a.average_win_bp), 'on days above zero'),
    fact('Average loss', num(fmtBp(a.average_loss_bp), a.average_loss_bp), 'on days below zero'),
    fact('Turnover', fmtShare(a.turnover_mean), 'the mean one-way turnover a day'),
  );
}

/** The line under the means that have no t in the feed (rule 3). */
export const NO_T_LINE =
  'In stocks, average win, average loss, and turnover are means. The feed gives no t for these.';

function daysChart(a: ArmFile, sessions: readonly string[]): HTMLElement {
  const by = new Map(a.days.map((d) => [d.session, d]));
  return barLineChart(`The hedged return of each day of ${a.arm}, and the running total, in bp`, {
    sessions,
    bars: sessions.map((s) => {
      const v = by.get(s)?.hedged_return ?? null;
      return v === null ? null : v * 1e4;
    }),
    barLabel: 'The hedged return of the day',
    line: runningTotal(sessions, a.days, (d) => d.hedged_return),
    lineLabel: 'The running total',
    lineColor: armColor(a.arm),
    fmt: (v) => fmtBp(v),
    unit: 'bp',
  });
}

function partsBlock(a: ArmFile, sessions: readonly string[]): HTMLElement {
  const first = sessions[0] ?? '';
  const last = sessions[sessions.length - 1] ?? '';
  let from = first;
  let to = last;
  const select = (label: string, value: string): HTMLSelectElement => {
    const el = h('select', { attrs: { 'aria-label': label } });
    for (const s of sessions) {
      const o = h('option', { attrs: { value: s } }, sessionYear(s));
      if (s === value) o.selected = true;
      el.appendChild(o);
    }
    return el;
  };
  const fromEl = select('The first session of the range', from);
  const toEl = select('The last session of the range', to);
  const holder = h('div', 'yd-parts-holder');
  const sumNote = note();
  const draw = (): void => {
    const s = sumParts(a.days, from, to);
    const parts: Part[] = PART_LABELS.map((p) => ({
      label: p.label,
      value: s.days ? s.parts[p.key] : null,
      group: p.group,
    }));
    parts.push({
      label: 'The rest: the hedged return',
      value: s.days ? s.rest : null,
      group: 'What the hedge leaves',
      key: true,
    });
    const chart = partsChart(`Where the net return of ${a.arm} came from, in bp`, {
      parts,
      total: { label: 'The net return', value: s.days ? s.net : null },
      fmt: (v) => fmtBp(v),
      unit: 'bp, the sum over the range',
    });
    holder.replaceChildren(chart);
    sumNote.textContent =
      from === first && to === last
        ? `The sums over all ${fmtDays(s.days)} with the parts in the feed.`
        : `The sums over ${fmtDays(s.days)}, ${sessionYear(from)} to ${sessionYear(to)}.`;
  };
  const onPick = (): void => {
    [from, to] = pickRange(fromEl.value, toEl.value);
    // The selects show the range in use, also after a swap.
    fromEl.value = from;
    toEl.value = to;
    draw();
  };
  fromEl.addEventListener('change', onPick);
  toEl.addEventListener('change', onPick);
  draw();
  return h(
    'div',
    'yd-chart-block',
    h(
      'div',
      'yd-chart-tools',
      h('label', 'yd-pick', h('span', null, 'From'), fromEl),
      h('label', 'yd-pick', h('span', null, 'To'), toEl),
    ),
    holder,
    sumNote,
    note(
      'Stage 1 takes out what the funds earned. Stage 2 takes out what the level, the sector, and the styles of the held stocks earned. The parts and the rest add up to the net return.',
    ),
  );
}

function daysTable(a: ArmFile): HTMLElement {
  const bp = (get: (d: ArmDay) => number | null): Column<ArmDay>['cell'] => {
    return (d) => num(fmtFracBp(get(d)), get(d));
  };
  const cols: Column<ArmDay>[] = [
    {
      key: 'session',
      label: 'Session',
      cell: (d) => sessionYear(d.session),
      sort: (d) => d.session,
    },
    {
      key: 'net',
      label: 'Net',
      align: 'right',
      cell: bp((d) => d.net_return),
      sort: (d) => d.net_return,
    },
    {
      key: 'hedge',
      label: 'Hedge',
      align: 'right',
      cell: bp((d) => d.hedge_return),
      sort: (d) => d.hedge_return,
    },
    {
      key: 'hedged',
      label: 'Hedged',
      align: 'right',
      cls: 'yd-keycol',
      cell: bp((d) => d.hedged_return),
      sort: (d) => d.hedged_return,
    },
    {
      key: 'universe',
      label: 'Universe',
      title: 'The equal-weight universe over the same hours, times the weights',
      align: 'right',
      cell: bp((d) => d.bench_universe),
      sort: (d) => d.bench_universe,
    },
    {
      key: 'spy',
      label: 'SPY',
      title: 'SPY over the same hours, times the weights',
      align: 'right',
      cell: bp((d) => d.bench_spy),
      sort: (d) => d.bench_spy,
    },
    {
      key: 'positions',
      label: 'Positions',
      title: 'The interval rows of the day',
      align: 'right',
      cell: (d) => intText(d.positions),
      sort: (d) => d.positions,
    },
    {
      key: 'stocks',
      label: 'In stocks',
      align: 'right',
      cell: (d) => fmtShare(d.in_stocks),
      sort: (d) => d.in_stocks,
    },
    {
      key: 'turnover',
      label: 'Turnover',
      align: 'right',
      cell: (d) => fmtShare(d.turnover),
      sort: (d) => d.turnover,
    },
    {
      key: 'cost',
      label: 'Cost',
      title: 'Spread plus fees, in bp of the book',
      align: 'right',
      cell: (d) => sizeBp(dayCost(d), 2),
      sort: dayCost,
    },
    {
      key: 'fills',
      label: 'Fills',
      align: 'right',
      cell: (d) => intText(d.fills),
      sort: (d) => d.fills,
    },
    {
      key: 'misses',
      label: 'Misses',
      align: 'right',
      cell: (d) => intText(d.misses),
      sort: (d) => d.misses,
    },
    {
      key: 'nav',
      label: 'Book value',
      align: 'right',
      cell: (d) => fmtUsd(d.nav),
      sort: (d) => d.nav,
    },
    {
      key: 'mean',
      label: 'Mean to date',
      title: 'The mean hedged return a day, as of this session, with its days and t',
      align: 'right',
      cell: (d) =>
        d.mean_bp === null
          ? DASH
          : h(
              'span',
              null,
              num(fmtBp(d.mean_bp), d.mean_bp),
              h('span', 'yd-muted', `, ${fmtDays(d.scored_days)}, t ${fmtT(d.t)}`),
            ),
      sort: (d) => d.mean_bp,
    },
  ];
  return createTable({
    columns: cols,
    rows: a.days,
    sort: { key: 'session', dir: 'desc' },
    caption: `The days of ${a.arm}, newest first`,
    empty: 'No settled day yet.',
  }).el;
}

function groupTable(rows: readonly GroupRow[], first: string, caption: string): HTMLElement {
  return createTable<GroupRow>({
    columns: [
      { key: 'label', label: first, cell: (g) => term(g.label) },
      { key: 'rows', label: 'Rows', align: 'right', cell: (g) => String(g.rows) },
      {
        key: 'hedged',
        label: 'Total hedged',
        align: 'right',
        cls: 'yd-keycol',
        cell: (g) => num(fmtBp(g.hedged_net_bp), g.hedged_net_bp),
      },
      {
        key: 'mean',
        label: 'Mean a row',
        align: 'right',
        cell: (g) =>
          g.mean_row_bp === null
            ? DASH
            : h(
                'span',
                null,
                num(fmtBp(g.mean_row_bp), g.mean_row_bp),
                h('span', 'yd-muted', `, ${plural(g.rows, 'row')}`),
              ),
      },
      { key: 'hit', label: 'Hit rate', align: 'right', cell: (g) => fmtShare(g.hit_rate) },
    ],
    rows,
    sortable: false,
    caption,
    empty: 'No rows yet.',
  }).el;
}

function positionsTable(a: ArmFile): HTMLElement {
  const cols: Column<OpenPosition>[] = [
    { key: 'symbol', label: 'Symbol', cell: (p) => p.symbol, sort: (p) => p.symbol },
    {
      key: 'value',
      label: 'Value',
      align: 'right',
      cell: (p) => fmtUsd(p.value),
      sort: (p) => p.value,
    },
    {
      key: 'weight',
      label: 'Weight',
      align: 'right',
      cell: (p) => fmtShare(p.weight),
      sort: (p) => p.weight,
    },
    {
      key: 'entry',
      label: 'Entry',
      cell: (p) => sessionYear(p.entry_session),
      sort: (p) => p.entry_session,
    },
    {
      key: 'entryPrice',
      label: 'Entry price',
      align: 'right',
      cell: (p) => fmtUsd(p.entry_price),
      sort: (p) => p.entry_price,
    },
    {
      key: 'mark',
      label: 'Last mark',
      align: 'right',
      cell: (p) =>
        p.mark === null
          ? DASH
          : h(
              'span',
              null,
              fmtUsd(p.mark),
              p.mark_session ? h('span', 'yd-muted', ` ${fmtSession(p.mark_session)}`) : null,
            ),
      sort: (p) => p.mark,
    },
    {
      key: 'ret',
      label: 'Price since entry',
      title:
        'The last mark over the entry price, less 1. Before costs. The feed gives no hedged number for an open position.',
      align: 'right',
      cell: (p) => num(fmtPct(p.price_return_since_entry), p.price_return_since_entry),
      sort: (p) => p.price_return_since_entry,
    },
    {
      key: 'exit',
      label: 'Written exit',
      cell: (p) =>
        p.exit_session
          ? `${sessionYear(p.exit_session)}${p.exit_time_et ? `, ${p.exit_time_et} ET` : ''}`
          : DASH,
      sort: (p) => p.exit_session,
    },
    {
      key: 'edge',
      label: 'Edge class',
      cell: (p) => (p.edge_class === null ? labelWords(null) : term(p.edge_class)),
      sort: (p) => p.edge_class,
    },
    { key: 'thesis', label: 'Thesis', cls: 'yd-wrap', cell: (p) => foldText(p.thesis) },
  ];
  return createTable({
    columns: cols,
    rows: a.open_positions,
    caption: `The open positions of ${a.arm}`,
    empty: 'No open position.',
  }).el;
}

export const armPage: PageDef<ArmData> = {
  frame: 'stele',
  head: (t, env) => ({
    kicker: (t.arm && env.figureLine(t.arm)?.name) || 'One arm',
    title: `Arm ${t.arm ?? DASH}`,
  }),
  async load(feed, target) {
    if (!target.arm) return null;
    const file = await feed.arm(target.arm);
    return file ? { file, live: feed.live } : null;
  },
  missing: (t) => `The store has no file for arm ${t.arm ?? DASH}.`,
  build({ file: a, live }, ctx) {
    const figure = ctx.figureLine(a.arm);
    const scored = hasScore(a);
    const sessions = a.days.map((d) => d.session).sort();
    const hedgedDays = a.days.filter((d) => d.hedged_return !== null).length;
    const review = newestReview(live, a.arm);
    const dot = h('span', 'yd-dot');
    dot.style.background = armColor(a.arm);
    const madeBy =
      a.built_by === 'code'
        ? `Built by code${a.decision_arm !== a.arm ? ` from ${a.decision_arm}'s decision` : ''}.`
        : a.built_by === 'research'
          ? 'A research arm: it writes its own decision.'
          : null;
    return h(
      'div',
      'yd-page-arm',
      figure ? h('p', 'yd-figure', h('b', null, figure.name), '. ', figure.line) : null,
      h(
        'div',
        'yd-arm-intro',
        h('p', 'yd-lead', a.text === null ? h('span', 'yd-muted', NO_TEXT) : feedText(a.text)),
        h(
          'p',
          'yd-arm-meta',
          dot,
          h('b', null, a.arm),
          ` First scored day: ${a.first_scored_day ? sessionYear(a.first_scored_day) : DASH}.`,
          madeBy ? ` ${madeBy}` : '',
        ),
      ),
      section(
        'The numbers',
        scored ? numbers(a) : h('p', 'yd-lead yd-no-score', noScoreLine(a)),
        !scored && a.nav !== null ? facts(bookCard(a)) : null,
        scored ? note(NO_T_LINE) : null,
        h(
          'p',
          'yd-note',
          'The ',
          term('hedged return'),
          ' is the ',
          term('net return'),
          ' less the ',
          term('hedge'),
          ': what the market, the sector, and the style of the held stocks earned. A ',
          term('t'),
          ' says how far a mean is from zero against its noise. Returns are in ',
          term('bp'),
          '. The ',
          term('random books'),
          ' are matched to R. Paper money: each ',
          term('book value'),
          ' started at $1,000.',
        ),
      ),
      section(
        'The days',
        hedgedDays ? daysChart(a, sessions) : note('No scored day yet, so the chart has no bar.'),
      ),
      section(
        'Where the net return came from',
        hedgedDays ? partsBlock(a, sessions) : note('No scored day yet, so no part to sum.'),
      ),
      section(
        'The table of the days',
        a.days.length ? daysTable(a) : note('No settled day yet.'),
        a.days.length ? note('Newest first. Tap a header to sort.') : null,
      ),
      section(
        'By kind of idea',
        groupTable(a.by_edge_class, 'Edge class', `The position rows of ${a.arm} by edge class`),
        groupTable(a.by_hold, 'Hold, sessions', `The position rows of ${a.arm} by length of hold`),
        note(
          'A row is one position on one session. The feed gives no t for a group, so a mean of a few rows says little.',
        ),
      ),
      section(
        'Open positions',
        a.open_positions.length ? positionsTable(a) : note('No open position.'),
        note(
          'The price since entry is before costs. The feed gives no hedged number for an open position. Tap a thesis to read all of it.',
        ),
      ),
      section(
        'More',
        h(
          'p',
          'yd-links',
          a.newest_decision_session
            ? docLink(`Newest decision, ${fmtSession(a.newest_decision_session)}`, () =>
                ctx.open({ page: 'session', session: a.newest_decision_session ?? undefined }),
              )
            : null,
          docLink('Arm against arm', () => ctx.open({ page: 'compare' })),
          review
            ? docLink(`Weekly review, ${fmtSession(review)}`, () =>
                ctx.open({ page: 'review', session: review }),
              )
            : null,
          docLink(`Closed trades (${a.closed_trades})`, () =>
            ctx.open({ page: 'trades', arm: a.arm }),
          ),
        ),
      ),
    );
  },
};
