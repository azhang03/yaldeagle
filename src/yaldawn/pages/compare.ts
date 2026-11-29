// Page E, arm against arm (tablet): each other arm against R on the sessions that both have.
// The table of the sums, the chart of the running total of the daily difference (arm less R),
// and what each difference measures.
//
// The arms keep the feed's order in the table and the legend. The table has no sort.
import type { CompareArm, CompareDay, CompareFile } from '../data/contract';
import { fmtBp, fmtDays, fmtShare } from '../data/format';
import { armColor, lineChart } from './chart';
import { feedText, feedTextKind, h, note, num, section, sessionYear, term } from './dom';
import type { PageDef } from './shell';
import { createTable } from './table';

// ------------------------------------------------------------------ text and sums (pure)

/**
 * The feed's compare text, shaped to follow "<arm> against R measures: ". One short phrase
 * ("Web search.") starts lower case; any other text, and the withheld text, stays as the feed
 * wrote it.
 */
export function measureText(text: string | null): string | null {
  if (text === null || feedTextKind(text) !== 'text') return text;
  const t = text.trim();
  const short = !/[.!?]\s/.test(t) && t.split(/\s+/).length <= 8;
  // A name such as "R20" or "R's" keeps its capital: only a common first word starts lower case.
  if (!short || !/^[A-Z](?:[a-z]|\s)/.test(t)) return t;
  return t.charAt(0).toLowerCase() + t.slice(1);
}

/** Why this is the fair comparison, in one line. */
export function fairLine(base: string): string {
  return `Each test arm changes one thing about ${base}. So the fair comparison is each arm against ${base}, on the days that both have.`;
}

/**
 * The running total in bp of one daily value of an arm's shared days, for each session of the
 * axis. Before the first shared day the value is null, so the line starts there. A session that
 * the arm does not share is a gap.
 */
export function sharedTotal(
  sessions: readonly string[],
  days: readonly CompareDay[],
  value: (d: CompareDay) => number,
): (number | null)[] {
  const by = new Map(days.map((d) => [d.session, d]));
  let sum = 0;
  return sessions.map((s) => {
    const d = by.get(s);
    if (!d) return null;
    sum += value(d) * 1e4;
    return sum;
  });
}

// ------------------------------------------------------------------ the page

function armCell(arm: string): HTMLElement {
  const dot = h('span', 'yd-dot');
  dot.style.background = armColor(arm);
  return h('span', 'yd-arm-cell', dot, h('b', null, arm));
}

function table(c: CompareFile, open: (arm: string) => void): HTMLElement {
  const base = c.base_arm;
  return createTable<CompareArm>({
    columns: [
      { key: 'arm', label: 'Arm', cell: (a) => armCell(a.arm) },
      { key: 'days', label: 'Shared days', align: 'right', cell: (a) => String(a.shared_days) },
      {
        key: 'diff',
        label: `Difference, arm less ${base}`,
        align: 'right',
        cls: 'yd-keycol',
        cell: (a) => num(fmtBp(a.difference_bp), a.difference_bp),
      },
      {
        key: 'arm-total',
        label: 'Arm total hedged',
        title: "The sum of the arm's daily hedged returns on the shared days",
        align: 'right',
        cell: (a) => num(fmtBp(a.total_hedged_bp), a.total_hedged_bp),
      },
      {
        key: 'base-total',
        label: `${base} on the same days`,
        title: `The sum of ${base}'s daily hedged returns on the shared days`,
        align: 'right',
        cell: (a) => num(fmtBp(a.r_total_hedged_bp), a.r_total_hedged_bp),
      },
      {
        key: 'first',
        label: 'First shared',
        cell: (a) => sessionYear(a.first_shared),
      },
      {
        key: 'stocks',
        label: 'Arm in stocks',
        title: 'The mean share of the book in stocks on the shared days',
        align: 'right',
        cell: (a) => fmtShare(a.mean_in_stocks),
      },
      {
        key: 'base-stocks',
        label: `${base} in stocks`,
        title: `The mean share of ${base}'s book in stocks on the shared days`,
        align: 'right',
        cell: (a) => fmtShare(a.r_mean_in_stocks),
      },
    ],
    rows: c.arms,
    sortable: false,
    caption: `Each arm against ${base}, in the order of the feed`,
    onRow: (a) => open(a.arm),
    rowLabel: (a) => `Open arm ${a.arm}`,
    empty: `No arm to compare with ${base} yet.`,
  }).el;
}

function chart(c: CompareFile, sessions: readonly string[]): HTMLElement {
  const base = c.base_arm;
  return lineChart(`The running total of the daily difference, each arm less ${base}, in bp`, {
    sessions,
    unit: `bp, running total of arm less ${base}`,
    fmt: (v) => fmtBp(v),
    emptyNote: 'No shared day yet.',
    series: c.arms.map((a) => {
      const own = sharedTotal(sessions, a.days, (d) => d.hedged_return);
      const theirs = sharedTotal(sessions, a.days, (d) => d.r_hedged_return);
      return {
        key: a.arm,
        label: a.arm,
        color: armColor(a.arm),
        values: sharedTotal(sessions, a.days, (d) => d.difference),
        extra: (i) =>
          own[i] === null || own[i] === undefined
            ? null
            : `arm ${fmtBp(own[i] ?? null)}, ${base} ${fmtBp(theirs[i] ?? null)}`,
      };
    }),
  }).el;
}

export const comparePage: PageDef<CompareFile> = {
  frame: 'tablet',
  head: () => ({ kicker: 'Each arm beside R, on the same days', title: 'Arm against arm' }),
  load: (feed) => feed.compare(),
  missing: () => 'The store has no comparison file yet.',
  build(c, ctx) {
    const base = c.base_arm;
    const sessions = [...new Set(c.arms.flatMap((a) => a.days.map((d) => d.session)))].sort();
    return h(
      'div',
      'yd-page-compare',
      h('p', 'yd-lead', fairLine(base)),
      section(
        'The sums on the shared days',
        table(c, (arm) => ctx.open({ page: 'arm', arm })),
        note(
          'Each sum is over the ',
          term('hedged return', 'hedged returns'),
          ` of the days that the arm and ${base} both have, in `,
          term('bp'),
          `. The difference is the arm's sum less ${base}'s. Tap a row to open the arm.`,
        ),
      ),
      section(
        'The running total of the difference',
        sessions.length ? chart(c, sessions) : note(`No arm shares a scored day with ${base} yet.`),
        note(
          `Each line adds up the daily hedged return of the arm less ${base}, from the first shared day. ${fmtDays(sessions.length)} in the chart. Tap a name to hide or show its line.`,
        ),
      ),
      section(
        'What each difference measures',
        h(
          'ul',
          'yd-compare-texts',
          ...c.arms.map((a) =>
            h(
              'li',
              null,
              armCell(a.arm),
              ` against ${base} measures: `,
              feedText(measureText(a.compare_text)),
            ),
          ),
        ),
      ),
    );
  },
};
