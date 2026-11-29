// Page A, the overview (tablet): the status line, the table of the arms, chart 1 (the running
// total of the daily return of each arm), and chart 2 (the book value of each arm).
//
// The arms keep the feed's order everywhere. The table has no sort (no ranking of the arms).
// The charts show only running totals and differences of the feed's own daily series.
import type { ArmDay, ArmFile, LiveArm, LiveFile } from '../data/contract';
import {
  DASH,
  fmtBp,
  fmtDays,
  fmtET,
  fmtETDay,
  fmtSession,
  fmtShare,
  fmtT,
  fmtUsd,
} from '../data/format';
import { armColor, lineChart, type LineChartData, type LineSeries } from './chart';
import { docLink, h, note, num, section, sessionYear, switcher, term, textWithNums } from './dom';
import { readLines } from './read';
import type { PageDef } from './shell';
import { createTable, type Column } from './table';

// ------------------------------------------------------------------ text (pure)

export interface DecisionLine {
  arm: string;
  text: string;
  /** True for a late push. Null when the feed has no word on it. */
  late: boolean | null;
}

export interface StatusLines {
  settled: string;
  next: string;
  decisions: DecisionLine[];
}

/** The decision of one arm for the next session: pushed or not, and on time or late. */
export function decisionLine(a: LiveArm): DecisionLine {
  const d = a.next_decision;
  const from = d.decision_arm !== a.arm ? `From ${d.decision_arm}'s decision: ` : '';
  if (!d.pushed) return { arm: a.arm, text: `${from}not pushed yet`, late: null };
  const at = d.pushed_at ? Date.parse(d.pushed_at) : NaN;
  const when = Number.isFinite(at) ? ` ${fmtET(at)}, ${fmtETDay(at)}` : '';
  const timing =
    d.on_time === true ? ', on time' : d.on_time === false ? ', late' : ', with no receipt';
  return {
    arm: a.arm,
    text: `${from}pushed${when}${timing}`,
    late: d.on_time === null ? null : !d.on_time,
  };
}

/** The status line: the last settled session, the next session, and each arm's decision. */
export function statusLines(live: LiveFile): StatusLines {
  return {
    settled: live.last_settled_session
      ? `Last settled session: ${sessionYear(live.last_settled_session)}.`
      : 'No session is settled yet.',
    next: `Next session: ${sessionYear(live.next_session)}.`,
    decisions: live.arms.map(decisionLine),
  };
}

// ------------------------------------------------------------------ series (sums and differences only)

export type Chart1Mode = 'hedged' | 'net' | 'universe' | 'spy';

/** The daily value of chart 1 for a mode, as a fraction, or null when the feed lacks a part. */
export function dailyValue(d: ArmDay, mode: Chart1Mode): number | null {
  if (mode === 'hedged') return d.hedged_return;
  if (d.net_return === null) return null;
  if (mode === 'net') return d.net_return;
  const bench = mode === 'universe' ? d.bench_universe : d.bench_spy;
  return bench === null ? null : d.net_return - bench;
}

/**
 * The running total in bp of each session in `sessions`, for one arm's days. Before the arm's
 * first day the value is null, so the line starts on its first scored day. A day with no value
 * in the feed is a gap; the total after it sums the days that have one.
 */
export function runningTotal(
  sessions: readonly string[],
  days: readonly ArmDay[],
  value: (d: ArmDay) => number | null,
): (number | null)[] {
  const by = new Map(days.map((d) => [d.session, d]));
  let sum = 0;
  return sessions.map((s) => {
    const d = by.get(s);
    const v = d ? value(d) : null;
    if (v === null) return null;
    sum += v * 1e4;
    return sum;
  });
}

/**
 * The change of a running total since the index `at`: the value minus the value at `at`, from
 * `at` on (a difference of two running totals). Null before `at`, or where either value is null.
 */
export function changeSince(totals: readonly (number | null)[], at: number): (number | null)[] {
  const base = totals[at] ?? null;
  return totals.map((v, k) => (k < at || v === null || base === null ? null : v - base));
}

/** The book value of each session, or its change since the session `from` (a difference). */
export function navSeries(
  sessions: readonly string[],
  days: readonly ArmDay[],
  from: string | null,
): (number | null)[] {
  const by = new Map(days.map((d) => [d.session, d]));
  if (from === null) return sessions.map((s) => by.get(s)?.nav ?? null);
  const base = by.get(from)?.nav ?? null;
  return sessions.map((s) => {
    if (base === null || s < from) return null;
    const nav = by.get(s)?.nav ?? null;
    return nav === null ? null : nav - base;
  });
}

// ------------------------------------------------------------------ the page

interface OverviewData {
  live: LiveFile;
  /** The arm files in the feed's order; null for a file that the store does not have. */
  files: (ArmFile | null)[];
}

const MODES: readonly { value: Chart1Mode; text: string }[] = [
  { value: 'hedged', text: 'Hedged' },
  { value: 'net', text: 'Net' },
  { value: 'universe', text: 'Net less the universe' },
  { value: 'spy', text: 'Net less SPY' },
];

const MODE_NOTE: Record<Chart1Mode, string> = {
  hedged:
    'The running total of the daily hedged return: the net return less the hedge (what the market, the sector, and the style of the held stocks earned).',
  net: 'The running total of the daily net return: the change of the book value after spread and fees. The readout shows the hedged total beside it.',
  universe:
    'The running total of the daily net return less the equal-weight universe over the same hours. The readout shows the hedged total beside it.',
  spy: 'The running total of the daily net return less SPY over the same hours. The readout shows the hedged total beside it.',
};

function statusBlock(live: LiveFile): HTMLElement {
  const s = statusLines(live);
  return h(
    'div',
    'yd-status',
    h('p', 'yd-status-line', h('b', null, s.settled), ' ', h('b', null, s.next)),
    h(
      'ul',
      'yd-decisions',
      ...s.decisions.map((d) => {
        const dot = h('span', 'yd-dot');
        dot.style.background = armColor(d.arm);
        return h(
          'li',
          `yd-decision${d.late ? ' yd-late' : ''}`,
          dot,
          h('b', null, d.arm),
          ' ',
          d.text,
        );
      }),
    ),
  );
}

function armTable(live: LiveFile, open: (arm: string) => void): HTMLElement {
  const cols: Column<LiveArm>[] = [
    {
      key: 'arm',
      label: 'Arm',
      cell: (a) => {
        const dot = h('span', 'yd-dot');
        dot.style.background = armColor(a.arm);
        return h('span', 'yd-arm-cell', dot, h('b', null, a.arm));
      },
    },
    {
      key: 'first',
      label: 'First scored day',
      cell: (a) => (a.first_scored_day ? sessionYear(a.first_scored_day) : DASH),
    },
    {
      key: 'days',
      label: 'Scored days',
      head: () => term('scored day', 'Scored days'),
      align: 'right',
      cell: (a) => (a.scored_days === null ? DASH : String(a.scored_days)),
    },
    {
      key: 'nav',
      label: 'Book value',
      head: () => term('book value', 'Book value'),
      title: 'Cash plus positions at the close, of $1,000 paper money',
      align: 'right',
      cell: (a) => fmtUsd(a.nav),
    },
    {
      key: 'net',
      label: 'Total net',
      head: () => term('net return', 'Total net'),
      title: 'The sum of the daily net returns',
      align: 'right',
      cell: (a) => num(fmtBp(a.total_net_bp), a.total_net_bp),
    },
    {
      key: 'hedged',
      label: 'Total hedged',
      head: () => term('hedged return', 'Total hedged'),
      title: 'The sum of the daily hedged returns',
      align: 'right',
      cls: 'yd-keycol',
      cell: (a) => num(fmtBp(a.total_hedged_bp), a.total_hedged_bp),
    },
    {
      key: 'mean',
      label: 'Mean hedged a day',
      title: 'The mean daily hedged return, over the scored days, with its t',
      align: 'right',
      cell: (a) => num(fmtBp(a.mean_bp), a.mean_bp),
    },
    {
      key: 't',
      label: 't',
      head: () => term('t'),
      title: 'The mean over its standard error',
      align: 'right',
      cell: (a) => fmtT(a.t),
    },
    {
      key: 'rand',
      label: 'Random books',
      head: () => term('random books', 'Random books'),
      title: 'The share of 1,000 random books that did as well or better',
      align: 'right',
      cell: (a) => fmtShare(a.c_rand_p),
    },
    {
      key: 'hit',
      label: 'Hit rate',
      title: 'The share of scored days with a hedged return above zero',
      align: 'right',
      cell: (a) => fmtShare(a.hit_rate),
    },
    {
      key: 'stocks',
      label: 'In stocks',
      title: 'The mean share of the book in stocks',
      align: 'right',
      cell: (a) => fmtShare(a.mean_in_stocks),
    },
  ];
  return createTable({
    columns: cols,
    rows: live.arms,
    sortable: false,
    caption: 'The arms, in the order of the feed',
    onRow: (a) => open(a.arm),
    rowLabel: (a) => `Open arm ${a.arm}`,
  }).el;
}

/** The sessions of the x axis: each session that any arm file has, in date order. */
function axisSessions(files: readonly (ArmFile | null)[]): string[] {
  const set = new Set<string>();
  for (const f of files) for (const d of f?.days ?? []) set.add(d.session);
  return [...set].sort();
}

function chart1(
  live: LiveFile,
  files: readonly (ArmFile | null)[],
  sessions: readonly string[],
): HTMLElement {
  let mode: Chart1Mode = 'hedged';
  const hedgedTotals = files.map((f) =>
    f ? runningTotal(sessions, f.days, (d) => d.hedged_return) : [],
  );
  const data = (): LineChartData => ({
    sessions,
    unit: 'bp, running total',
    fmt: (v) => fmtBp(v),
    emptyNote: 'The store has no file for this arm.',
    series: live.arms.map((a, i): LineSeries => {
      const f = files[i] ?? null;
      const hedged = hedgedTotals[i] ?? [];
      return {
        key: a.arm,
        label: a.arm,
        color: armColor(a.arm),
        values: f
          ? runningTotal(sessions, f.days, (d) => dailyValue(d, mode))
          : sessions.map(() => null),
        extra: mode === 'hedged' ? undefined : (k) => `hedged ${fmtBp(hedged[k] ?? null)}`,
      };
    }),
  });
  const chart = lineChart(
    'The running total of the daily return of each arm, by session, in bp',
    data(),
  );
  const noteEl = note(MODE_NOTE[mode]);
  const sw = switcher('What the lines show', MODES, mode, (m) => {
    mode = m;
    noteEl.textContent = MODE_NOTE[m];
    chart.set(data());
  });
  return h('div', 'yd-chart-block', h('div', 'yd-chart-tools', sw), chart.el, noteEl);
}

function chart2(
  live: LiveFile,
  files: readonly (ArmFile | null)[],
  sessions: readonly string[],
): HTMLElement {
  // The default start: the newest first scored day of all arms, so each line has that session.
  const firsts = live.arms
    .map((a) => a.first_scored_day)
    .filter((s): s is string => !!s && sessions.includes(s));
  const defaultFrom = firsts.length
    ? firsts.reduce((m, s) => (s > m ? s : m))
    : (sessions[0] ?? null);
  let from: string | null = null;
  let pick = defaultFrom;
  const hedgedTotals = files.map((f) =>
    f ? runningTotal(sessions, f.days, (d) => d.hedged_return) : [],
  );
  const data = (): LineChartData => {
    // From one session, the axis starts at that session.
    const view = from === null ? sessions : sessions.filter((s) => s >= (from ?? ''));
    const off = sessions.length - view.length;
    return {
      sessions: view,
      unit: from === null ? 'book value, $' : `change since ${fmtSession(from)}, $`,
      tickPrefix: '$',
      fmt: (v) => fmtUsd(v, { signed: from !== null }),
      base: from === null ? 1000 : 0,
      baseLabel: from === null ? '$1,000 at the start' : undefined,
      emptyNote:
        from === null ? 'The store has no file for this arm.' : 'No book value on that session.',
      series: live.arms.map((a, i): LineSeries => {
        const f = files[i] ?? null;
        const hedged = hedgedTotals[i] ?? [];
        // From one session, the hedged total over the same span: a difference of running totals.
        const since = changeSince(hedged, off).slice(off);
        return {
          key: a.arm,
          label: a.arm,
          color: armColor(a.arm),
          values: f ? navSeries(view, f.days, from) : view.map(() => null),
          extra:
            from === null
              ? (k) => `hedged ${fmtBp(hedged[k] ?? null)}`
              : (k) => `hedged ${fmtBp(since[k] ?? null)}`,
        };
      }),
    };
  };
  const chart = lineChart('The book value of each arm, by session, in dollars', data());
  const select = h('select', { attrs: { 'aria-label': 'The session to start from' } });
  for (const s of sessions) {
    const o = h('option', { attrs: { value: s } }, sessionYear(s));
    if (s === pick) o.selected = true;
    select.appendChild(o);
  }
  const noteEl = note();
  const setNote = (): void => {
    noteEl.textContent =
      from === null
        ? 'Each book starts with $1,000 of paper money on its first scored day. The books started on different days, so compare them from one session. The readout shows the hedged total beside each book value.'
        : `Each line shows the change of the book value since ${sessionYear(from)}, in dollars. An arm with no book value on that session has no line. The readout shows the change of the hedged total over the same sessions beside it.`;
  };
  setNote();
  select.disabled = true;
  const sw = switcher(
    'What the lines show',
    [
      { value: 'nav', text: 'Book value' },
      { value: 'from', text: 'From one session' },
    ] as const,
    'nav',
    (v) => {
      from = v === 'from' ? pick : null;
      select.disabled = v !== 'from';
      setNote();
      chart.set(data());
    },
  );
  select.addEventListener('change', () => {
    pick = select.value;
    if (from !== null) {
      from = pick;
      setNote();
      chart.set(data());
    }
  });
  return h(
    'div',
    'yd-chart-block',
    h('div', 'yd-chart-tools', sw, h('label', 'yd-pick', h('span', null, 'From'), select)),
    chart.el,
    noteEl,
  );
}

export const overviewPage: PageDef<OverviewData> = {
  frame: 'tablet',
  head: () => ({ kicker: 'Paper money, $1,000 for each arm', title: 'The record' }),
  async load(feed) {
    const live = feed.live;
    if (!live) return null;
    const files = await Promise.all(live.arms.map((a) => feed.arm(a.arm)));
    return { live, files };
  },
  missing: () => 'No record yet.',
  build({ live, files }, ctx) {
    const sessions = axisSessions(files);
    const cashArm = live.arms.find((a) => a.arm === live.read.cash_check_arm) ?? null;
    const lines = readLines(live.read, cashArm?.total_hedged_bp ?? null);
    const lost = live.arms.filter((_, i) => !files[i]).map((a) => a.arm);
    return h(
      'div',
      'yd-page-overview',
      section('Status', statusBlock(live)),
      section(
        'The read',
        h(
          'p',
          'yd-read-lines',
          textWithNums(`${lines.days} ${lines.t} ${lines.cash}`),
          ' ',
          docLink('Open the read', () => ctx.open({ page: 'read' })),
        ),
      ),
      section(
        'The arms',
        armTable(live, (arm) => ctx.open({ page: 'arm', arm })),
        note(
          `Tap a row to open the arm. The arms keep the order of the feed. Each mean is over the arm's scored days, with its t beside it. The scored days run through ${fmtSession(live.read.through)}.`,
        ),
      ),
      section(
        'The running total of the daily return',
        sessions.length ? chart1(live, files, sessions) : note('No arm has a settled session yet.'),
      ),
      section(
        'The book value',
        sessions.length ? chart2(live, files, sessions) : note('No arm has a settled session yet.'),
      ),
      lost.length
        ? note(
            `The store has no file for ${lost.join(', ')}, so the charts have no line for ${lost.length === 1 ? 'it' : 'them'}.`,
          )
        : null,
      note(
        `Tap a name under a chart to hide or show its line. Tap or point at a chart to read the values of a session. ${fmtDays(sessions.length)} in the charts.`,
      ),
    );
  },
};
