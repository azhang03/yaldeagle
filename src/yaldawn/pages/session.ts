// Page C, one session (scroll): the header with the date, the state, the times, and the links to
// the sessions before and after; then one section for each arm in the feed's order; then the
// failed or skipped steps.
//
// A session can hold seven arms, 60 candidates for each research arm, and many fills. So each
// arm's section shows only its summary line until the visitor opens it, and its body is built on
// the first open. R's section starts open. Inside a body, the exit conditions, the sources, and
// the fills of each slot wait behind a tap too.
import type {
  Candidate,
  CodeLine,
  DayFile,
  DecisionBlock,
  Fill,
  LiveFile,
  Miss,
  ResultBlock,
  RunFacts,
  Slot,
  Source,
  Verdict,
} from '../data/contract';
import { DASH, fmtET, fmtFracBp, fmtPrice, fmtSession, fmtShare, fmtUsd } from '../data/format';
import { armColor } from './chart';
import {
  button,
  docLink,
  fact,
  facts,
  feedText,
  h,
  link,
  list,
  note,
  num,
  section,
  sessionYear,
  switcher,
  term,
  words,
  type Child,
} from './dom';
import { etWhen, stepLine } from './health';
import type { PageCtx, PageDef } from './shell';
import { CHUNK, createTable } from './table';

// ------------------------------------------------------------------ text (pure)

/** The order of the known actions, and their words. A new action word shows as it is, last. */
const ACTIONS: readonly (readonly [string, string])[] = [
  ['open_long', 'open'],
  ['hold', 'hold'],
  ['close', 'close'],
  ['reject', 'reject'],
  ['watch_short', 'watch short'],
  ['no_reliable_evidence', 'no reliable evidence'],
];
const ACTION_WORD = new Map(ACTIONS);

/** The words of an action: "open_long" is "open". An unknown word shows as it is. */
export function actionWord(action: string): string {
  return ACTION_WORD.get(action) ?? words(action);
}

/** The count of candidates for each action, known actions first in their order. */
export function actionCounts(cands: readonly Candidate[]): { action: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const c of cands) counts.set(c.action, (counts.get(c.action) ?? 0) + 1);
  const known = ACTIONS.map(([a]) => a).filter((a) => counts.has(a));
  const other = [...counts.keys()].filter((a) => !ACTION_WORD.has(a));
  return [...known, ...other].map((action) => ({ action, count: counts.get(action) ?? 0 }));
}

/** The counts by action in words: "6 open, 47 hold, 139 reject". */
export function countsText(cands: readonly Candidate[]): string {
  if (!cands.length) return 'no candidates';
  return actionCounts(cands)
    .map((c) => `${c.count} ${actionWord(c.action)}`)
    .join(', ');
}

/**
 * The candidates in rank order: the ones with a rank first (by rank), then the rejected ones,
 * then the others. Inside each group the feed's order stays.
 */
export function orderCandidates(cands: readonly Candidate[]): Candidate[] {
  const group = (c: Candidate): number => (c.rank !== null ? 0 : c.action === 'reject' ? 1 : 2);
  return cands
    .map((c, i) => ({ c, i }))
    .sort(
      (a, b) =>
        group(a.c) - group(b.c) ||
        (a.c.rank !== null && b.c.rank !== null ? a.c.rank - b.c.rank : 0) ||
        a.i - b.i,
    )
    .map((x) => x.c);
}

/** The state of a session. */
export type SessionState = 'decided' | 'open' | 'settled';

/**
 * Settled: the session has results. Open: the market is open now. Decided: the rest (a decision
 * is pushed and the results are not in yet).
 */
export function sessionState(day: DayFile, nowMs: number): SessionState {
  if (day.settled_at !== null || day.results.length > 0) return 'settled';
  const open = Date.parse(day.open_at);
  const close = Date.parse(day.close_at);
  return nowMs >= open && nowMs < close ? 'open' : 'decided';
}

/** The state in words, with what it means for the page. */
export function stateText(day: DayFile, nowMs: number): string {
  const state = sessionState(day, nowMs);
  if (state === 'settled') {
    const at = day.settled_at ? ` at ${etWhen(day.settled_at)}` : '';
    const part = day.complete ? '' : ' Some arms have no results yet.';
    return `Settled${at}.${part}`;
  }
  if (state === 'open') return 'Open: the market is open now.';
  const close = Date.parse(day.close_at);
  return nowMs >= close
    ? 'Decided. The market has closed.'
    : 'Decided. The session has not opened yet.';
}

/** The session's times: "The market opens 09:30 ET and closes 16:00 ET." and a half day. */
export function timesText(day: DayFile): string[] {
  const open = fmtET(Date.parse(day.open_at));
  const close = fmtET(Date.parse(day.close_at));
  const lines = [
    day.half_day
      ? `A half day: the market opens ${open} and closes early, ${close}.`
      : `The market opens ${open} and closes ${close}.`,
    `Decisions are due by ${fmtET(Date.parse(day.deadline))}.`,
  ];
  if (day.slots.length)
    lines.push(`Fills at ${day.slots.map((s) => slotTime(s.slot_et, day.slots)).join(', ')}.`);
  return lines;
}

/**
 * The New York time of a menu slot of this session, from the day's `slots`. On a full day it is
 * the label: "15:58 ET". On a half day the real time comes first: "12:58 ET (the 15:58 slot)".
 * A label that the menu does not list stays as it is.
 */
export function slotTime(label: string, slots: readonly Slot[]): string {
  const slot = slots.find((s) => s.slot_et === label);
  if (!slot) return `${label} ET`;
  const real = fmtET(Date.parse(slot.at));
  return real === `${label} ET` ? real : `${real} (the ${label} slot)`;
}

/** The sessions with a file before and after this one, from `live.sessions`. */
export function neighbours(
  live: LiveFile,
  session: string,
): { prev: string | null; next: string | null } {
  const days = live.sessions.filter((s) => s.day_file).map((s) => s.session);
  let prev: string | null = null;
  let next: string | null = null;
  for (const s of days) {
    if (s < session) prev = s;
    else if (s > session && next === null) next = s;
  }
  return { prev, next };
}

/** The push in short words, for the summary line: "pushed 20:57 ET, Mon 23 Nov, on time". */
export function pushShort(block: DecisionBlock): string {
  if (block.built_by === 'code' || block.decision_arm !== block.arm)
    return `from ${block.decision_arm}'s decision`;
  if (!block.pushed_at) return 'no push in the record';
  const word = block.on_time === true ? 'on time' : block.on_time === false ? 'late' : 'no receipt';
  return `pushed ${etWhen(block.pushed_at)}, ${word}`;
}

/** The proof in full: the push time against the deadline. */
export function pushLine(block: DecisionBlock): string {
  const due = block.deadline ? etWhen(block.deadline) : DASH;
  if (!block.pushed_at) return `No push time in the record. The deadline was ${due}.`;
  const word =
    block.on_time === true ? 'On time.' : block.on_time === false ? 'Late.' : 'No receipt.';
  return `Pushed ${etWhen(block.pushed_at)}. The deadline was ${due}. ${word}`;
}

/** The day's result in short words: "net +12.0 bp, hedged −4.5 bp, book $1,002.34". */
export function resultShort(r: ResultBlock): string {
  return `net ${fmtFracBp(r.net_return)}, hedged ${fmtFracBp(r.hedged_return)}, book ${fmtUsd(r.nav)}`;
}

/** The summary line of an arm's section: the decision part and, after the settle, the result. */
export function summaryParts(
  block: DecisionBlock | undefined,
  result: ResultBlock | undefined,
): { decision: string; result: string | null } {
  let decision = 'no decision in the record';
  if (block) {
    const counts = block.lines
      ? `${block.lines.length} ${block.lines.length === 1 ? 'line' : 'lines'}`
      : countsText(block.candidates ?? []);
    decision = `${pushShort(block)}; ${counts}`;
  }
  return { decision, result: result ? resultShort(result) : null };
}

/** A run's duration: "14 min 53 s", "45 s". */
export function fmtDuration(s: number | null): string {
  if (s === null || !Number.isFinite(s)) return DASH;
  const whole = Math.round(s);
  const min = Math.floor(whole / 60);
  const sec = whole % 60;
  return min ? `${min} min ${sec} s` : `${sec} s`;
}

/** The words that go with each cost of a run. */
export const COST_NOTE = 'API-equivalent; the runs are on a subscription';

/** The run in one line. */
export function runLine(run: RunFacts): string {
  const turns = run.turns === null ? DASH : `${run.turns} ${run.turns === 1 ? 'turn' : 'turns'}`;
  return `${run.model_id ?? DASH}, ${fmtDuration(run.duration_s)}, ${turns}, ${fmtUsd(run.cost_usd)} (${COST_NOTE}).`;
}

/** The fills of one slot. */
export interface SlotGroup {
  slot: string;
  /** The real time of the slot, or null for a slot that the day's menu does not list. */
  at: string | null;
  fills: Fill[];
  buys: number;
  sells: number;
  boughtUsd: number;
  soldUsd: number;
}

/** The fills by slot, in the order of the day's menu, then any other slot in the feed's order. */
export function slotGroups(fills: readonly Fill[], slots: readonly Slot[]): SlotGroup[] {
  const groups = new Map<string, SlotGroup>();
  for (const s of slots)
    groups.set(s.slot_et, {
      slot: s.slot_et,
      at: s.at,
      fills: [],
      buys: 0,
      sells: 0,
      boughtUsd: 0,
      soldUsd: 0,
    });
  for (const f of fills) {
    let g = groups.get(f.slot_et);
    if (!g) {
      g = { slot: f.slot_et, at: null, fills: [], buys: 0, sells: 0, boughtUsd: 0, soldUsd: 0 };
      groups.set(f.slot_et, g);
    }
    g.fills.push(f);
    if (f.side === 'buy') {
      g.buys++;
      g.boughtUsd += f.usd;
    } else if (f.side === 'sell') {
      g.sells++;
      g.soldUsd += f.usd;
    }
  }
  return [...groups.values()].filter((g) => g.fills.length);
}

/** The header of a slot: "10:30 ET: 9 buys ($234.10), 3 sells ($120.00)". */
export function slotHeader(g: SlotGroup, slots: readonly Slot[]): string {
  const time = slotTime(g.slot, slots);
  const part = (n: number, word: string, usd: number): string =>
    `${n} ${n === 1 ? word : `${word}s`}${n ? ` (${fmtUsd(usd)})` : ''}`;
  const other = g.fills.length - g.buys - g.sells;
  return `${time}: ${part(g.buys, 'buy', g.boughtUsd)}, ${part(g.sells, 'sell', g.soldUsd)}${other ? `, ${other} other` : ''}`;
}

/** One miss in words. */
export function missLine(m: Miss, slots: readonly Slot[]): string {
  const tried =
    m.intent_slot_et === m.slot_et
      ? `at ${slotTime(m.slot_et, slots)}`
      : `ordered for ${slotTime(m.intent_slot_et, slots)}, last tried ${slotTime(m.slot_et, slots)}`;
  return `${m.side} ${m.symbol}, ${tried}`;
}

/** The count of each verdict: "12 keep, 10 cut, 3 veto". */
export function verdictCounts(verdicts: readonly Verdict[]): string {
  const counts = new Map<string, number>();
  for (const v of verdicts) counts.set(v.verdict, (counts.get(v.verdict) ?? 0) + 1);
  const order = ['keep', 'cut', 'veto'];
  const keys = [
    ...order.filter((k) => counts.has(k)),
    ...[...counts.keys()].filter((k) => !order.includes(k)),
  ];
  return keys.map((k) => `${counts.get(k) ?? 0} ${k}`).join(', ');
}

/** A code line's weight in words: a share, "close" for 0, "moves the exit" for null. */
export function weightText(w: number | null): string {
  if (w === null) return 'moves the exit';
  if (w === 0) return '0, close';
  return fmtShare(w);
}

/**
 * When a name leaves the book: "this session, 12:58 ET (the 15:58 slot)" or "Mon 30 Nov,
 * 15:58 ET". An exit on another session keeps its menu label: the page has only this day's slots.
 */
export function exitWhen(
  session: string | null,
  time: string | null,
  day: Pick<DayFile, 'session' | 'slots'>,
): string {
  if (session === null && time === null) return DASH;
  if (session === null || session === day.session)
    return time ? `this session, ${slotTime(time, day.slots)}` : 'this session';
  return time ? `${fmtSession(session)}, ${time} ET` : fmtSession(session);
}

/**
 * The entry and exit of a candidate in words, from the keys that the feed gives for it. A close
 * has only its time: "Closes at 15:58 ET." A hold, a reject, and a name with no evidence have no
 * times, so they get no line (null).
 */
export function candidateTimes(
  c: Candidate,
  day: Pick<DayFile, 'session' | 'slots'>,
): string | null {
  if (c.action === 'close' && c.exit_session === null)
    return c.exit_time_et ? `Closes at ${slotTime(c.exit_time_et, day.slots)}.` : null;
  if (c.entry_time_et === null && (c.action === 'reject' || c.action === 'hold')) return null;
  const parts: string[] = [];
  if (c.entry_time_et) parts.push(`Entry ${slotTime(c.entry_time_et, day.slots)}.`);
  if (c.exit_session !== null || c.exit_time_et !== null)
    parts.push(`Exit ${exitWhen(c.exit_session, c.exit_time_et, day)}.`);
  return parts.length ? parts.join(' ') : null;
}

/**
 * The words of a source's link. A news item of the packet has no title in the feed, because the
 * title is licensed. Another source with no title shows its id.
 */
export function sourceLabel(s: Source): { text: string; note: string | null } {
  if (s.title !== null) return { text: s.title, note: null };
  if (/^N\d+$/.test(s.source_id))
    return { text: `News item ${s.source_id}`, note: '(the title is licensed and is not shown)' };
  return { text: s.source_id, note: null };
}

// ------------------------------------------------------------------ the page

interface SessionData {
  live: LiveFile;
  day: DayFile;
}

/** The arms of the session in the feed's order: live.json's order, then any other arm. */
function armOrder(live: LiveFile, day: DayFile): string[] {
  const inDay = new Set([...day.decisions.map((d) => d.arm), ...day.results.map((r) => r.arm)]);
  const order = live.arms.map((a) => a.arm).filter((a) => inDay.has(a));
  for (const a of inDay) if (!order.includes(a)) order.push(a);
  return order;
}

/** A small heading inside an arm's section. */
const subhead = (text: string): HTMLElement => h('h4', 'yd-ses-h', text);

/** A details block whose body is built on the first open. */
function lazy(summary: Child, build: () => Child, cls: string): HTMLDetailsElement {
  const el = h('details', cls, h('summary', null, summary));
  let built = false;
  el.addEventListener('toggle', () => {
    if (!el.open || built) return;
    built = true;
    const body = build();
    if (body)
      el.appendChild(typeof body === 'object' ? body : document.createTextNode(String(body)));
  });
  return el;
}

/** The thesis in three lines. A tap or Enter shows the whole text and a second one folds it. */
function thesisEl(thesis: string | null): HTMLElement {
  const el = h(
    'div',
    { class: 'yd-cand-thesis', attrs: { tabindex: '0', role: 'button', 'aria-expanded': 'false' } },
    feedText(thesis),
  );
  const toggle = (): void => {
    const full = el.classList.toggle('yd-full');
    el.setAttribute('aria-expanded', String(full));
  };
  el.addEventListener('click', toggle);
  el.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      toggle();
    }
  });
  return el;
}

function candidateCard(c: Candidate, day: DayFile): HTMLElement {
  const top = h(
    'div',
    'yd-cand-top',
    h('span', 'yd-cand-rank yd-num', c.rank === null ? DASH : `#${c.rank}`),
    h('b', 'yd-cand-sym', c.symbol),
    h(
      'span',
      `yd-act yd-act-${ACTION_WORD.has(c.action) ? c.action : 'other'}`,
      term(c.action, actionWord(c.action)),
    ),
    h('span', 'yd-cand-edge', c.edge_class === null ? 'edge class –' : term(c.edge_class)),
  );
  const when = candidateTimes(c, day);
  const times = when ? h('div', 'yd-cand-times', when) : null;
  const more: HTMLElement[] = [];
  if (c.action === 'reject' || c.abstain_reason !== null)
    more.push(lazy('Why rejected', () => feedText(c.abstain_reason, 'p'), 'yd-cand-more'));
  if (c.exit_conditions.length)
    more.push(
      lazy(
        `Exit conditions (${c.exit_conditions.length})`,
        () => list(c.exit_conditions.map((x) => feedText(x))),
        'yd-cand-more',
      ),
    );
  return h(
    'li',
    'yd-cand',
    top,
    thesisEl(c.thesis),
    times,
    more.length ? h('div', 'yd-cand-mores', ...more) : null,
  );
}

/** The candidates with a filter by action and the list in chunks. */
function candidatesBlock(cands: readonly Candidate[], day: DayFile): HTMLElement {
  const ordered = orderCandidates(cands);
  const ul = h('ul', 'yd-cands');
  const moreBox = h('div', 'yd-more-box');
  const count = h('p', 'yd-note');
  let view: Candidate[] = ordered;
  let shown = 0;
  const addChunk = (): void => {
    const frag = document.createDocumentFragment();
    for (const c of view.slice(shown, shown + CHUNK)) frag.appendChild(candidateCard(c, day));
    ul.appendChild(frag);
    shown = Math.min(view.length, shown + CHUNK);
    const left = view.length - shown;
    moreBox.hidden = left <= 0;
    more.textContent = `Show ${Math.min(CHUNK, left)} more`;
  };
  const more = button('Show more', addChunk, 'yd-btn yd-more');
  moreBox.appendChild(more);
  const render = (action: string): void => {
    view = action === 'all' ? ordered : ordered.filter((c) => c.action === action);
    while (ul.firstChild) ul.removeChild(ul.firstChild);
    shown = 0;
    addChunk();
    count.textContent = `${view.length} of ${ordered.length} candidates in view.`;
  };
  const counts = actionCounts(cands);
  const filter =
    counts.length > 1
      ? switcher(
          'Show the candidates of one action',
          [
            { value: 'all', text: `All (${cands.length})` },
            ...counts.map((c) => ({
              value: c.action,
              text: `${actionWord(c.action)} (${c.count})`,
            })),
          ],
          'all',
          render,
        )
      : null;
  render('all');
  return h('div', 'yd-cands-box', filter, count, ul, moreBox);
}

function sourcesBlock(sources: readonly Source[]): HTMLElement {
  return lazy(
    `The sources (${sources.length})`,
    () =>
      h(
        'ul',
        'yd-sources',
        ...sources.map((s) => {
          const label = sourceLabel(s);
          return h(
            'li',
            null,
            h('span', 'yd-src-id', s.source_id),
            ' ',
            link(s.url, label.text),
            label.note ? h('span', 'yd-muted', ` ${label.note}`) : null,
            s.published_at ? h('span', 'yd-muted yd-num', ` ${etWhen(s.published_at)}`) : null,
          );
        }),
      ),
    'yd-ses-fold',
  );
}

function proofBlock(block: DecisionBlock): HTMLElement {
  const countWord =
    block.counts === true
      ? 'It counts: it was pushed on time, and the pushed file is the one the run wrote.'
      : block.counts === false
        ? 'It does not count: a decision counts only when it is pushed on time and the pushed file is the one the run wrote.'
        : null;
  return h(
    'div',
    'yd-ses-proof',
    h('p', block.on_time === false ? 'yd-late' : null, pushLine(block)),
    h(
      'p',
      null,
      'Commit ',
      block.commit ? h('code', 'yd-commit', block.commit) : feedText(null),
      '.',
    ),
    countWord ? h('p', 'yd-muted', countWord) : null,
  );
}

function linesTable(lines: readonly CodeLine[], day: DayFile): HTMLElement {
  return createTable<CodeLine>({
    caption: 'The lines that code built',
    rows: lines,
    sortable: false,
    columns: [
      { key: 'symbol', label: 'Symbol', cell: (l) => l.symbol },
      {
        key: 'weight',
        label: 'Weight',
        align: 'right',
        cell: (l) => weightText(l.weight),
      },
      {
        key: 'entry',
        label: 'Entry',
        cell: (l) => (l.entry_time_et ? slotTime(l.entry_time_et, day.slots) : DASH),
      },
      {
        key: 'exit',
        label: 'Exit',
        cell: (l) => {
          const when = exitWhen(l.exit_session, l.exit_time_et, day);
          return when.charAt(0).toUpperCase() + when.slice(1);
        },
      },
    ],
    empty: 'No lines.',
  }).el;
}

function decisionBlock(block: DecisionBlock, day: DayFile): HTMLElement {
  if (block.lines) {
    return h(
      'div',
      null,
      subhead('The decision'),
      h(
        'p',
        null,
        `Code built this book from ${block.decision_arm}'s decision. It has no research run of its own.`,
      ),
      proofBlock(block),
      linesTable(block.lines, day),
      note('Weight 0 closes a name. A line with no weight moves the exit of a held name.'),
    );
  }
  const cands = block.candidates ?? [];
  return h(
    'div',
    null,
    subhead('The note on the book'),
    feedText(block.book_note, 'p'),
    block.abstained ? h('p', null, 'The arm abstained: ', feedText(block.abstain_reason)) : null,
    block.cash_fraction !== undefined
      ? h('p', 'yd-muted', 'Cash share of the book: ', num(fmtShare(block.cash_fraction)), '.')
      : null,
    subhead('The proof'),
    proofBlock(block),
    subhead(`The candidates (${cands.length})`),
    h('p', 'yd-muted', countsText(cands), '.'),
    cands.length ? candidatesBlock(cands, day) : null,
    block.sources ? sourcesBlock(block.sources) : null,
  );
}

function verdictsBlock(block: DecisionBlock, verdicts: readonly Verdict[]): HTMLElement {
  const target = block.decision_arm !== block.arm ? block.decision_arm : 'R';
  return h(
    'div',
    null,
    subhead("The critic's verdicts"),
    h('p', null, `A verdict on each of ${target}'s names: ${verdictCounts(verdicts) || 'none'}.`),
    h(
      'ul',
      'yd-crits',
      ...verdicts.map((v) =>
        h(
          'li',
          `yd-crit yd-crit-${['keep', 'cut', 'veto'].includes(v.verdict) ? v.verdict : 'other'}`,
          h('b', 'yd-cand-sym', v.symbol),
          h('span', 'yd-act', v.verdict),
          v.reason !== null ? h('span', 'yd-crit-reason', feedText(v.reason)) : null,
        ),
      ),
    ),
    note('The record holds a reason only for a veto.'),
  );
}

function fillsTable(fills: readonly Fill[], slots: readonly Slot[]): HTMLElement {
  return createTable<Fill>({
    caption: 'The fills of one slot',
    rows: fills,
    sortable: false,
    stickyFirst: false,
    columns: [
      {
        key: 'at',
        label: 'Time',
        cell: (f) => (f.at ? fmtET(Date.parse(f.at)) : DASH),
      },
      {
        key: 'side',
        label: 'Side',
        cell: (f) =>
          f.intent_slot_et !== f.slot_et
            ? h(
                'span',
                null,
                f.side,
                h('span', 'yd-muted', ` (ordered for ${slotTime(f.intent_slot_et, slots)})`),
              )
            : f.side,
      },
      { key: 'symbol', label: 'Symbol', cell: (f) => f.symbol },
      { key: 'price', label: 'Price', align: 'right', cell: (f) => fmtPrice(f.price) },
      { key: 'usd', label: 'Dollars', align: 'right', cell: (f) => fmtUsd(f.usd) },
    ],
  }).el;
}

function resultBlock(r: ResultBlock | undefined, day: DayFile, settled: boolean): HTMLElement {
  if (!r) {
    return h(
      'div',
      null,
      subhead('What happened'),
      h(
        'p',
        'yd-muted',
        settled
          ? 'This arm has no results for the session in the record.'
          : 'The results come with the settle.',
      ),
    );
  }
  const groups = slotGroups(r.fills, day.slots);
  return h(
    'div',
    null,
    subhead('What happened'),
    facts(
      fact(
        'Net',
        num(fmtFracBp(r.net_return), r.net_return),
        `hedged ${fmtFracBp(r.hedged_return)}`,
      ),
      fact('Hedge', num(fmtFracBp(r.hedge_return), r.hedge_return)),
      fact('Hedged', num(fmtFracBp(r.hedged_return), r.hedged_return), null, { key: true }),
      fact('Book value', num(fmtUsd(r.nav)), `hedged ${fmtFracBp(r.hedged_return)}`),
      fact('In stocks', num(fmtShare(r.in_stocks))),
    ),
    h(
      'p',
      'yd-muted',
      `${r.fills.length} ${r.fills.length === 1 ? 'fill' : 'fills'}, ${r.misses.length} ${r.misses.length === 1 ? 'miss' : 'misses'}.`,
    ),
    groups.length
      ? h(
          'div',
          'yd-slots',
          ...groups.map((g) =>
            lazy(
              slotHeader(g, day.slots),
              () => fillsTable(g.fills, day.slots),
              'yd-ses-fold yd-slot',
            ),
          ),
        )
      : null,
    r.misses.length
      ? h(
          'div',
          null,
          h('p', 'yd-ses-label', 'Misses'),
          list(
            r.misses.map((m) => h('span', null, missLine(m, day.slots), ': ', feedText(m.reason))),
          ),
        )
      : null,
  );
}

function runBlock(run: RunFacts): HTMLElement {
  return h(
    'div',
    null,
    subhead('The run'),
    facts(
      fact('Model', run.model_id === null ? DASH : run.model_id, null, { wide: true }),
      fact('Duration', num(fmtDuration(run.duration_s))),
      fact('Turns', num(run.turns === null ? DASH : String(run.turns))),
      fact('Cost', num(fmtUsd(run.cost_usd)), COST_NOTE),
    ),
  );
}

/** The body of one arm's section. */
function armBody(
  arm: string,
  block: DecisionBlock | undefined,
  result: ResultBlock | undefined,
  day: DayFile,
  settled: boolean,
  ctx: PageCtx,
): HTMLElement {
  const text = block?.text ?? ctx.live?.arms.find((a) => a.arm === arm)?.text ?? null;
  return h(
    'div',
    'yd-ses-body',
    h('p', 'yd-ses-text', feedText(text)),
    block
      ? decisionBlock(block, day)
      : h(
          'div',
          null,
          subhead('The decision'),
          h('p', 'yd-muted', 'No decision for this session in the record.'),
        ),
    block?.verdicts ? verdictsBlock(block, block.verdicts) : null,
    resultBlock(result, day, settled),
    block?.run ? runBlock(block.run) : null,
    h(
      'p',
      'yd-ses-links',
      docLink(`Open arm ${arm}`, () => ctx.open({ page: 'arm', arm })),
    ),
  );
}

function armSection(
  arm: string,
  day: DayFile,
  settled: boolean,
  ctx: PageCtx,
  startOpen: boolean,
): HTMLElement {
  const block = day.decisions.find((d) => d.arm === arm);
  const result = day.results.find((r) => r.arm === arm);
  const parts = summaryParts(block, result);
  const dot = h('span', { class: 'yd-dot', attrs: { 'aria-hidden': 'true' } });
  dot.style.background = armColor(arm);
  const sum = h(
    'summary',
    'yd-ses-sum',
    h('span', 'yd-ses-arm-name', dot, h('b', null, arm)),
    h(
      'span',
      'yd-ses-sum-lines',
      h('span', block?.on_time === false ? 'yd-late' : null, parts.decision),
      parts.result ? h('span', 'yd-ses-sum-result yd-num', parts.result) : null,
    ),
  );
  const el = h('details', 'yd-ses-arm', sum);
  let built = false;
  const fill = (): void => {
    if (built) return;
    built = true;
    el.appendChild(armBody(arm, block, result, day, settled, ctx));
  };
  if (startOpen) {
    el.open = true;
    fill();
  }
  el.addEventListener('toggle', () => {
    if (el.open) fill();
  });
  return el;
}

export const sessionPage: PageDef<SessionData> = {
  frame: 'scroll',
  head: (t) => ({
    kicker: 'One session',
    title: t.session ? sessionYear(t.session) : 'One session',
  }),
  async load(feed, target) {
    const live = feed.live;
    if (!live || !target.session) return null;
    const day = await feed.day(target.session);
    return day ? { live, day } : null;
  },
  missing: (t) =>
    t.session
      ? `The record has no file for the session of ${sessionYear(t.session)}. A file comes when a decision for it is pushed.`
      : 'No session is named.',
  build({ live, day }, ctx) {
    const state = sessionState(day, ctx.now);
    const settled = state === 'settled';
    const { prev, next } = neighbours(live, day.session);
    const arms = armOrder(live, day);
    const steps = day.steps;
    return h(
      'div',
      'yd-page-session',
      h(
        'div',
        'yd-ses-head',
        h('p', `yd-ses-state yd-ses-state-${state}`, stateText(day, ctx.now)),
        ...timesText(day).map((l) => h('p', 'yd-ses-times', l)),
        h(
          'nav',
          { class: 'yd-ses-nav', attrs: { 'aria-label': 'Other sessions' } },
          prev
            ? docLink(`\u2039 ${fmtSession(prev)}`, () =>
                ctx.replace({ page: 'session', session: prev }),
              )
            : h('span', 'yd-muted', 'The first session'),
          next
            ? docLink(`${fmtSession(next)} \u203a`, () =>
                ctx.replace({ page: 'session', session: next }),
              )
            : h('span', 'yd-muted', 'The newest session'),
        ),
      ),
      section(
        'The arms',
        settled
          ? null
          : h('p', 'yd-lead', 'This shows the decisions. The results come with the settle.'),
        note('Tap an arm to open its decision, its fills, and its run.'),
        h(
          'div',
          'yd-ses-arms',
          ...arms.map((a) =>
            armSection(a, day, settled, ctx, a === (arms.includes('R') ? 'R' : arms[0])),
          ),
        ),
      ),
      section(
        'Failed or skipped steps',
        steps.length
          ? h(
              'div',
              null,
              h('p', 'yd-muted', "These are the run's own log lines."),
              h(
                'ul',
                'yd-ses-log',
                ...steps.map((s) =>
                  h(
                    'li',
                    null,
                    stepLine(s),
                    s.detail ? h('span', null, '. ', feedText(s.detail)) : null,
                  ),
                ),
              ),
            )
          : h('p', 'yd-muted', 'None.'),
      ),
    );
  },
};
