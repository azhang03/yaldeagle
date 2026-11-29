// Page F, the weekly review (scroll): the picker of the review, what the review is, the table of
// the gaps (bought less rejected), the table of the groups, and the table of the names.
//
// Each mean has its count of rows and its t from the feed. The feed gives no t of the gap, so the
// page shows none. The names table can hold hundreds of rows, so it comes in chunks.
import type {
  LiveFile,
  ReviewEntry,
  ReviewFile,
  ReviewGap,
  ReviewGroup,
  ReviewHorizon,
  ReviewName,
  ReviewReturnKey,
} from '../data/contract';
import { DASH, fmtBp, fmtSession, fmtShare, fmtT } from '../data/format';
import {
  clear,
  fact,
  facts,
  foldText,
  term,
  words,
  h,
  note,
  num,
  section,
  sessionYear,
  switcher,
} from './dom';
import type { PageCtx, PageDef } from './shell';
import { createTable, type Column, type Table } from './table';

// ------------------------------------------------------------------ text (pure)

const ENTRIES: readonly ReviewEntry[] = ['1030', '1558'];
const HORIZONS: readonly ReviewHorizon[] = [1, 3, 5];

/** An entry key as a time: "1030" is "10:30". */
export function entryTime(entry: string): string {
  return /^\d{4}$/.test(entry) ? `${entry.slice(0, 2)}:${entry.slice(2)}` : entry;
}

/** A horizon in words: "1 session", "3 sessions". */
export function horizonText(n: number): string {
  return `${n} ${n === 1 ? 'session' : 'sessions'}`;
}

/** The column name of a return key: "hedged_return_1030_h1_bp" is "10:30, 1 session, hedged". */
export function returnLabel(key: string): string {
  const m = /^(raw|hedged)_return_(\d{4})_h(\d+)_bp$/.exec(key);
  if (!m) return key;
  return `${entryTime(m[2] ?? '')}, ${horizonText(Number(m[3]))}, ${m[1]}`;
}

/** The return keys of one entry, raw and hedged side by side for each horizon. */
export function returnKeys(entry: ReviewEntry): ReviewReturnKey[] {
  return HORIZONS.flatMap((n) => [
    `raw_return_${entry}_h${n}_bp` as const,
    `hedged_return_${entry}_h${n}_bp` as const,
  ]);
}

/** The count of names in each group, in the feed's order of first sight. */
export function groupCounts(names: readonly ReviewName[]): { group: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const n of names) counts.set(n.group, (counts.get(n.group) ?? 0) + 1);
  return [...counts].map(([group, count]) => ({ group, count }));
}

/** The two lines on what the review is. */
export const REVIEW_LINES: readonly [string, string] = [
  'After the last session of each week, code compares the names R bought with the names it looked at and rejected.',
  'The returns are hedged unless a column says raw. They come from mid prices with no costs, for entries at 10:30 ET and 15:58 ET, after 1, 3, and 5 sessions.',
];

// ------------------------------------------------------------------ the page

interface ReviewData {
  live: LiveFile;
  review: ReviewFile;
}

/** The session of the review to open: the named one, else the newest. */
function pickSession(live: LiveFile | null, session: string | undefined): string | null {
  if (session) return session;
  const all = live?.reviews.map((r) => r.session).sort() ?? [];
  return all[all.length - 1] ?? null;
}

const meanCell = (mean: number | null): HTMLElement => num(fmtBp(mean), mean);

function gapsTable(gaps: readonly ReviewGap[]): HTMLElement {
  const cols: Column<ReviewGap>[] = [
    { key: 'entry', label: 'Entry', cell: (g) => `${entryTime(g.entry_time_et)} ET` },
    { key: 'after', label: 'After', cell: (g) => horizonText(g.horizon) },
    {
      key: 'gap',
      label: 'Gap',
      title: 'Bought less rejected, hedged',
      align: 'right',
      cell: (g) => h('b', null, meanCell(g.gap_bp)),
    },
    { key: 'b_rows', label: 'Bought rows', align: 'right', cell: (g) => String(g.bought_rows) },
    {
      key: 'b_mean',
      label: 'Bought mean',
      align: 'right',
      cell: (g) => meanCell(g.bought_mean_bp),
    },
    { key: 'b_t', label: 'Bought t', align: 'right', cell: (g) => fmtT(g.bought_t) },
    {
      key: 'r_rows',
      label: 'Rejected rows',
      align: 'right',
      cell: (g) => String(g.rejected_rows),
    },
    {
      key: 'r_mean',
      label: 'Rejected mean',
      align: 'right',
      cell: (g) => meanCell(g.rejected_mean_bp),
    },
    { key: 'r_t', label: 'Rejected t', align: 'right', cell: (g) => fmtT(g.rejected_t) },
  ];
  return createTable({
    caption: 'The gaps: bought less rejected',
    rows: gaps,
    columns: cols,
    sortable: false,
    empty: 'The review has no gaps.',
  }).el;
}

function groupsTable(groups: readonly ReviewGroup[]): HTMLElement {
  return createTable<ReviewGroup>({
    caption: 'The groups',
    rows: groups,
    sortable: false,
    columns: [
      { key: 'group', label: 'Group', cell: (g) => words(g.group) },
      { key: 'after', label: 'After', cell: (g) => horizonText(g.horizon) },
      { key: 'rows', label: 'Rows', align: 'right', cell: (g) => String(g.rows) },
      { key: 'mean', label: 'Mean', align: 'right', cell: (g) => meanCell(g.mean_bp) },
      { key: 't', label: 't', align: 'right', cell: (g) => fmtT(g.t) },
      {
        key: 'share',
        label: 'Share above zero',
        align: 'right',
        cell: (g) => fmtShare(g.share_positive),
      },
    ],
    empty: 'No groups for this entry.',
  }).el;
}

function namesColumns(entry: ReviewEntry): Column<ReviewName>[] {
  const returns: Column<ReviewName>[] = returnKeys(entry).map((k) => ({
    key: k,
    label: returnLabel(k),
    align: 'right',
    cell: (n) => num(fmtBp(n[k]), n[k]),
    sort: (n) => n[k],
    cls: k.startsWith('hedged') ? 'yd-rev-hedged' : undefined,
  }));
  return [
    { key: 'symbol', label: 'Symbol', cell: (n) => h('b', null, n.symbol), sort: (n) => n.symbol },
    {
      key: 'session',
      label: 'Session',
      cell: (n) => fmtSession(n.session),
      sort: (n) => n.session,
    },
    { key: 'group', label: 'Group', cell: (n) => words(n.group), sort: (n) => n.group },
    {
      key: 'edge',
      label: 'Edge class',
      cell: (n) => (n.edge_class === null ? DASH : term(n.edge_class)),
      sort: (n) => n.edge_class,
    },
    {
      key: 'rank',
      label: 'Rank',
      align: 'right',
      cell: (n) => (n.rank === null ? DASH : String(n.rank)),
      sort: (n) => n.rank,
    },
    {
      key: 'text',
      label: 'Thesis or reason',
      cell: (n) =>
        foldText(
          n.group === 'rejected' || (n.thesis === null && n.reason !== null) ? n.reason : n.thesis,
        ),
    },
    ...returns,
  ];
}

/** The tables of one review, for one entry time. */
function reviewBody(review: ReviewFile): HTMLElement {
  let entry: ReviewEntry = '1030';
  let group = 'all';
  const groupsBox = h('div');
  const namesBox = h('div');
  const count = h('p', 'yd-note');

  const groupFilter = h('select', { attrs: { 'aria-label': 'The group of the names' } });
  groupFilter.appendChild(
    h('option', { attrs: { value: 'all' } }, `All groups (${review.names.length})`),
  );
  for (const g of groupCounts(review.names))
    groupFilter.appendChild(
      h('option', { attrs: { value: g.group } }, `${words(g.group)} (${g.count})`),
    );

  let names: Table<ReviewName> | null = null;
  const filterNames = (): void =>
    names?.setFilter(group === 'all' ? null : (n) => n.group === group);
  const mountNames = (): void => {
    names = createTable<ReviewName>({
      caption: 'The names of the week',
      rows: review.names,
      columns: namesColumns(entry),
      empty: 'No names in this group.',
    });
    filterNames();
    names.onView((inView, total) => {
      count.textContent = `${inView} of ${total} names in view.`;
    });
    clear(namesBox);
    namesBox.appendChild(names.el);
  };
  const mountGroups = (): void => {
    clear(groupsBox);
    groupsBox.appendChild(
      groupsTable(review.groups.filter((g) => g.entry_time_et === entryTime(entry))),
    );
  };
  groupFilter.addEventListener('change', () => {
    group = groupFilter.value;
    filterNames();
  });
  const entrySwitch = (): HTMLElement =>
    switcher(
      'The entry time',
      ENTRIES.map((e) => ({ value: e, text: `Entry ${entryTime(e)} ET` })),
      entry,
      (v) => {
        entry = v;
        for (const s of switches) {
          for (const b of s.querySelectorAll('button'))
            b.setAttribute('aria-pressed', String(b.textContent === `Entry ${entryTime(v)} ET`));
        }
        mountGroups();
        mountNames();
      },
    );
  const switches = [entrySwitch(), entrySwitch()];
  mountGroups();
  mountNames();

  return h(
    'div',
    null,
    facts(
      fact('Last session', fmtSession(review.session), `arm ${review.arm}`),
      fact(
        'Range',
        review.first_session ? fmtSession(review.first_session) : DASH,
        `to ${fmtSession(review.session)}`,
      ),
      fact('Decision sessions', num(String(review.decision_sessions))),
      fact('Rows', num(String(review.rows))),
    ),
    h(
      'p',
      'yd-muted',
      `The names below are of the week: ${review.week_sessions.map(fmtSession).join(', ') || DASH}.`,
    ),
    section(
      'The gaps',
      h(
        'p',
        null,
        'The ',
        term('hedged return'),
        ' of the bought names less the rejected names, over all decisions of the range.',
      ),
      gapsTable(review.gaps),
      note(
        'Each side has its count of rows and its ',
        term('t'),
        '. A t needs 5 rows. The review gives no t of the gap.',
      ),
    ),
    section(
      'The groups',
      h('div', 'yd-chart-tools', switches[0]),
      groupsBox,
      note(
        'Each group over all decisions of the range: its rows, mean, and ',
        term('t'),
        ', as the review gives them.',
      ),
    ),
    section(
      'The names',
      h(
        'div',
        'yd-chart-tools',
        switches[1],
        h('label', 'yd-pick', h('span', null, 'Group'), groupFilter),
      ),
      count,
      namesBox,
      note('A return is a dash when its exit is after the review. Tap a header to sort.'),
    ),
  );
}

export const reviewPage: PageDef<ReviewData> = {
  frame: 'scroll',
  head: (t, env) => {
    const s = pickSession(env.live, t.session);
    return {
      kicker: 'The weekly review',
      title: s ? `Week to ${sessionYear(s)}` : 'The weekly review',
    };
  },
  async load(feed, target) {
    const live = feed.live;
    const s = pickSession(live, target.session);
    if (!live || !s) return null;
    const review = await feed.review(s);
    return review ? { live, review } : null;
  },
  missing: (t) =>
    t.session
      ? `The record has no weekly review of ${sessionYear(t.session)}.`
      : 'The record has no weekly review yet.',
  build({ live, review }, ctx: PageCtx) {
    const picks = live.reviews.map((r) => r.session).sort();
    return h(
      'div',
      'yd-page-review',
      picks.length > 1
        ? h(
            'div',
            'yd-chart-tools',
            switcher(
              'The review',
              picks.map((s) => ({ value: s, text: `Week to ${fmtSession(s)}` })),
              review.session,
              (s) => {
                if (s !== review.session) ctx.replace({ page: 'review', session: s });
              },
            ),
          )
        : null,
      ...REVIEW_LINES.map((l) => h('p', 'yd-lead', l)),
      reviewBody(review),
    );
  },
};
