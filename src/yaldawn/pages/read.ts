// Page A, the read (Themis): the pass rule, how far R is from the next read, R20's net, and the
// four reads. The page never decides a pass: "Passed" and "Not proved yet" come only from the
// feed's `passed`.
import type { LiveFile, Read, ReadNow } from '../data/contract';
import { DASH, fmtBp, fmtDays, fmtFracBp, fmtSession, fmtT, fmtUsd } from '../data/format';
import {
  docLink,
  fact,
  facts,
  h,
  num,
  section,
  sessionYear,
  signClass,
  term,
  textWithNums,
} from './dom';
import type { PageDef } from './shell';

// ------------------------------------------------------------------ text (pure)

/** The sign of R20's net in words (condition 2 needs "above zero"). */
export function signWords(x: number | null): string {
  if (x === null) return 'not in the record';
  return x > 0 ? 'above zero' : x < 0 ? 'below zero' : 'at zero';
}

/** The pass rule in two plain lines, with the thresholds of the feed's four reads. */
export function passRule(reads: readonly Read[]): [string, string] {
  const list = reads.map((r) => `${fmtT(r.threshold)} at day ${r.day}`).join(', ');
  return [
    `R's t is at or above the threshold of the read${list ? `: ${list}` : ''}.`,
    "R20's net profit over the same days is above zero.",
  ];
}

export interface ReadLines {
  /** R's scored days against the day of the next read. */
  days: string;
  /** The date of the next read. */
  next: string;
  /** R's t against the threshold. */
  t: string;
  /** R20's net and its sign. */
  cash: string;
}

/**
 * The lines of R against the next read, from `read` of live.json. `cashHedgedBp` is the hedged
 * total of the arm of condition 2 (R20), shown beside its net (rule 2).
 */
export function readLines(read: ReadNow, cashHedgedBp: number | null): ReadLines {
  const n = read.scored_days;
  const day = read.next_read_day;
  const days =
    day === null
      ? `R has ${fmtDays(n)} scored. All four reads are done.`
      : `R has ${n === null ? DASH : n} of the ${day} scored days of the next read.`;
  const next =
    day === null || read.next_read_date === null
      ? 'No read is to come.'
      : `The next read is on ${sessionYear(read.next_read_date)}, at day ${day}${read.days_to_next_read === null ? '' : `: ${fmtDays(read.days_to_next_read)} to go`}.`;
  const t =
    read.next_threshold === null
      ? `R's t is ${fmtT(read.t)}.`
      : `R's t is ${fmtT(read.t)}. The read needs ${fmtT(read.next_threshold)} or more.`;
  const cash = `${read.cash_check_arm}'s net is ${fmtUsd(read.cash_check_net_usd, { signed: true })} (${fmtFracBp(read.cash_check_net_return)}), ${signWords(read.cash_check_net_usd)}; its hedged total is ${fmtBp(cashHedgedBp)}.`;
  return { days, next, t, cash };
}

/** The feed's word on a read: "Passed", "Not proved yet", or null for a read that is not done. */
export function readResult(r: Read): string | null {
  if (r.passed === true) return 'Passed';
  if (r.passed === false) return 'Not proved yet';
  if (r.r_t !== null || r.r20_net !== null) return 'No result in the feed';
  return null;
}

/** The sentence that the brief asks for under the reads. */
export const FAIL_LINE = 'A read that fails means not proved yet. No arm stops.';

// ------------------------------------------------------------------ the page

/**
 * R's place on the track of the four reads. The reads sit at even steps, and R's mark moves
 * between two reads in proportion to its days. It is a picture of a count, not a statistic.
 */
function trackPos(days: number, reads: readonly Read[]): number {
  const n = reads.length;
  if (!n) return 0;
  let prev = 0;
  for (const [i, r] of reads.entries()) {
    if (days <= r.day) return ((i + (days - prev) / Math.max(1, r.day - prev)) / n) * 100;
    prev = r.day;
  }
  return 100;
}

function track(live: LiveFile): HTMLElement {
  const reads = live.reads;
  const days = live.read.scored_days;
  // With no count in the feed, the track shows a dash and no fill.
  const pos = days === null ? 0 : trackPos(days, reads);
  const fill = h('div', 'yd-track-fill');
  fill.style.transform = `scaleX(${pos / 100})`;
  const mark = h('div', 'yd-track-r', h('span', null, `R: ${days === null ? DASH : days}`));
  mark.style.left = `${pos}%`;
  const stops = reads.map((r, i) => {
    const res = readResult(r);
    const stop = h('div', `yd-track-stop${res ? ' yd-done' : ''}`, h('span', null, `Day ${r.day}`));
    stop.style.left = `${((i + 1) / reads.length) * 100}%`;
    return stop;
  });
  return h(
    'div',
    { class: 'yd-track', attrs: { 'aria-hidden': 'true' } },
    h('div', 'yd-track-line', fill),
    ...stops,
    mark,
  );
}

function readCard(r: Read, live: LiveFile): HTMLElement {
  const res = readResult(r);
  const isNext = live.read.next_read_day === r.day;
  const cls = `yd-read${isNext ? ' yd-next' : ''}${res ? ' yd-done' : ''}`;
  const status = res
    ? h(
        'b',
        `yd-verdict ${r.passed === true ? 'yd-passed' : r.passed === false ? 'yd-notyet' : ''}`,
        res,
      )
    : h('span', 'yd-muted', isNext ? 'The next read' : 'To come');
  return h(
    'li',
    cls,
    h('div', 'yd-read-day', `Day ${r.day}`),
    h('div', 'yd-read-date', sessionYear(r.date)),
    h('div', 'yd-read-need', 't needs ', num(fmtT(r.threshold))),
    res
      ? h(
          'div',
          'yd-read-got',
          h('div', null, "R's t ", num(fmtT(r.r_t))),
          h('div', null, 'R20 net ', num(fmtFracBp(r.r20_net), r.r20_net)),
        )
      : null,
    status,
  );
}

export const readPage: PageDef<LiveFile> = {
  frame: 'stele',
  head: () => ({ kicker: 'Themis holds the scales', title: 'The read' }),
  load: (feed) => Promise.resolve(feed.live),
  missing: () => 'No record yet.',
  build(live, ctx) {
    const read = live.read;
    const r20 = live.arms.find((a) => a.arm === read.cash_check_arm) ?? null;
    const lines = readLines(read, r20?.total_hedged_bp ?? null);
    const [rule1, rule2] = passRule(live.reads);
    return h(
      'div',
      'yd-page-read',
      section(
        'The pass rule',
        h(
          'p',
          'yd-lead',
          'YALDAWN has a consistent profit when both are true at a ',
          term('read'),
          ':',
        ),
        h('ol', 'yd-rule', h('li', null, rule1), h('li', null, rule2)),
      ),
      section(
        'R now',
        textWithNums(`${lines.days} ${lines.next}`, 'p', 'yd-read-lines'),
        facts(
          fact(
            'Scored days',
            read.next_read_day === null
              ? `${read.scored_days ?? DASH}`
              : `${read.scored_days ?? DASH} of ${read.next_read_day}`,
            read.through ? `through ${fmtSession(read.through)}` : null,
          ),
          fact(
            'Next read',
            sessionYear(read.next_read_date),
            read.days_to_next_read === null ? null : `${fmtDays(read.days_to_next_read)} to go`,
          ),
          fact(
            h('span', null, "R's ", term('t')),
            num(fmtT(read.t)),
            read.next_threshold === null
              ? null
              : `the read needs ${fmtT(read.next_threshold)} or more`,
            { key: true },
          ),
          fact(
            `${read.cash_check_arm}'s net`,
            num(fmtUsd(read.cash_check_net_usd, { signed: true }), read.cash_check_net_usd),
            h(
              'span',
              null,
              h(
                'span',
                signClass(read.cash_check_net_return),
                fmtFracBp(read.cash_check_net_return),
              ),
              `, ${signWords(read.cash_check_net_usd)}`,
              h('br'),
              'hedged total ',
              num(fmtBp(r20?.total_hedged_bp ?? null), r20?.total_hedged_bp ?? null),
            ),
          ),
        ),
      ),
      section(
        'The four reads',
        track(live),
        h('ol', 'yd-reads', ...live.reads.map((r) => readCard(r, live))),
        h('p', 'yd-fail-line', FAIL_LINE),
      ),
      section(
        'More',
        h(
          'p',
          'yd-links',
          docLink("Tyche's random books", () => ctx.open({ page: 'random' })),
          docLink("R's stele", () => ctx.open({ page: 'arm', arm: read.arm })),
          docLink('About the test', () => ctx.open({ page: 'about' })),
        ),
      ),
    );
  },
};
