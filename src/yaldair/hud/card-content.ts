// The words and the numbers on the cards: the pilot licenses, the boarding passes, the card of
// the airport jail, and the luggage tags. Strings only, no DOM. All values come from the state at
// the play time.
//
// Rule: a value that is not known is said in plain words. It is never 0 and never an empty bar.
import type { EventKind, FeedRow, Pc, PcId, PcState } from '../data/contract';
import { PC_IDS } from '../data/contract';
import {
  meanHour,
  ms,
  needsPerson,
  staleSince,
  type Model,
  type PcView,
  type TimedEvent,
  type ViewState,
} from '../data/model';
import { NO_RECORD, STATE_WORD, big, num, pct } from '../data/text';
import type { DeadName } from '../scene/layout';

export type LeadId = 'michael' | 'freddy';
export type PassId = 'dragon' | 'camel' | 'monkeys' | 'jensen' | 'beast' | 'moai';
/** The living. Peerless has no boarding pass: they did not let him board. */
export type AliveId = LeadId | PassId | 'peerless';
export type Subject = AliveId | DeadName;

/** What a display reads: the state at the play time, the model, and the wall time. */
export interface HudContext {
  view: ViewState;
  model: Model;
  nowMs: number;
  /** The time of the last news when the live page is old. null: the news is fresh, or a replay. */
  old: number | null;
}

export const PC_OF: Readonly<Record<LeadId, PcId>> = { michael: 'sonnet', freddy: 'opus' };
export const LEAD_NAME: Readonly<Record<LeadId, string>> = {
  michael: 'Michael',
  freddy: 'Freddy Fazbear',
};
/** What each lead stands for, in plain words. The jokes need it. */
export const LEAD_ABOUT: Readonly<Record<LeadId, string>> = {
  michael:
    'One of two computers. On it the AI model Sonnet works on real bugs from open source projects, one after another, day and night.',
  freddy: 'The other computer. On it the AI model Opus works through the same list of real bugs.',
};

export interface Pass {
  name: string;
  /** What he stands for, in plain words. */
  about: string;
  /** Two made-up airports: the code and what it stands for. */
  from: readonly [string, string];
  to: readonly [string, string];
  seat: string;
  gate: string;
  joke: string;
}
export const PASSES: Readonly<Record<PassId, Pass>> = {
  dragon: {
    name: 'Dragon',
    about:
      'The watcher. Once a minute a small program asks each computer if it still runs, and he flies to the one that it asks.',
    from: ['OUT', 'The window'],
    to: ['INN', 'The door'],
    seat: 'None. He flies himself',
    gate: 'The broken window',
    joke: 'Two arms. He cannot reach his own passport.',
  },
  camel: {
    name: 'Camel',
    about:
      'The backup. Each bag is one finished step: one bug in one wording. Once an hour the new work is copied to a safe place, and he loads the bags into the plane.',
    from: ['HMP', 'His hump'],
    to: ['BYE', 'The hatch'],
    seat: 'Cargo',
    gate: 'Walks through it',
    joke: 'One hump of hand luggage. They measured it. It fits.',
  },
  monkeys: {
    name: 'The tower',
    about: 'The results. How the work turns out is not shown here while it is still going on.',
    from: ['TWR', 'Up there'],
    to: ['TWR', 'Still up there'],
    seat: '1A, 1B and 1C',
    gate: 'Did not see it',
    joke: 'They cleared this plane to land. They have no further comment.',
  },
  jensen: {
    name: 'Jensen',
    about:
      'The health of both computers in the last full hour: how busy they were, how warm the graphics card was, and how much memory was in use. While a computer builds, its card shows live values.',
    from: ['OVN', 'His kitchen'],
    to: ['HOT', 'Your server room'],
    seat: 'Stands. The jacket creaks',
    gate: 'Sold out',
    joke: 'The jacket stays on. The server racks have asked him twice.',
  },
  beast: {
    name: 'MrBeast',
    about:
      'The weekly limit. The AI may only do so much in a week. The pile of cash is what is left on the computer that has less.',
    from: ['ALL', 'A mountain of cash'],
    to: ['NIL', 'By the weekend'],
    seat: 'On the money',
    gate: 'Paid for it',
    joke: 'All of it is play money, and nobody wins any. It comes back once a week.',
  },
  moai: {
    name: 'Moai',
    about:
      'The milestones. His sunglasses drop when a batch of steps is done or the project reaches a stop on the map.',
    from: ['IPC', 'Easter Island'],
    to: ['SIT', 'This seat'],
    seat: '14C, belt on',
    gate: 'Was carried',
    joke: 'He did not brace. He did not notice.',
  },
};

/** Words in Japanese and in English. The English says all of it. */
export type Both = readonly [ja: string, en: string];
/** The prisoner card of Peerless, from the jail of the airport. */
export const INMATE = {
  name: 'Peerless',
  nameJa: '無双',
  number: '95',
  about:
    'The alarm. He sits still while the work runs. He rises only when the work on a computer has stopped and a person has to look at it.',
  facts: [
    [['身長', 'Height'], '170 cm. 255 cm when he floats'],
    [['刑期', 'Sentence'], '99 years. He sleeps through it'],
    [['押収品', 'Seized'], '1 sword. It floated back to him'],
  ] as readonly (readonly [Both, string])[],
  charges: [
    'Tried to board with a 95 cm sword. Called it hand luggage.',
    'Told security that it was an umbrella.',
    'Did not declare 1 centipede, 1 spider, and 1 bee.',
    'Floated while the seat belt sign was on.',
    'Cut the line. Then cut the room that it was in.',
    'Planted lilies in the departures hall. No permit.',
  ],
  more: ['他41件', 'and 41 more. The back of this card is full too.'] as Both,
};

export interface Tag {
  name: string;
  /** The work that he did in the old firm, a robot trader. */
  was: string;
  /** A made-up airport code. */
  code: string;
  /** The final destination. */
  to: string;
  joke: string;
}
export const TAGS: Readonly<Record<DeadName, Tag>> = {
  grandpa: {
    name: 'Grandpa',
    was: 'Used to guess the future from how often such things happened before.',
    code: 'AIR',
    to: 'Stuck in the window',
    joke: 'Half of him went home early.',
  },
  claude: {
    name: 'Claude',
    was: 'Used to read the news and forecast each event for the firm.',
    code: 'BTM',
    to: 'The window next to Grandpa',
    joke: 'Last words: “You are absolutely right, that is a plane.”',
  },
  librarian: {
    name: 'Librarian',
    was: 'Used to write a brief with the rules and the history of each event.',
    code: 'SHH',
    to: 'Shelf 3, between K and M',
    joke: 'Filed himself under L. Please return him by Friday.',
  },
  actuary: {
    name: 'Actuary',
    was: 'Used to count the odds from the past, as the one to beat.',
    code: 'ODD',
    to: 'His own adding machine',
    joke: 'Odds of this: 1 in 11,000,000. He had the paper to prove it.',
  },
  mechanic: {
    name: 'Mechanic',
    was: 'Used to repair forecasts that did not add up to 100%.',
    code: 'FIX',
    to: 'His ladder, steps 2 to 5',
    joke: 'He always said the ladder was safe. The ladder is fine.',
  },
  clerk: {
    name: 'Clerk',
    was: 'Used to fill the orders of the firm, all on paper.',
    code: 'NXT',
    to: 'Counter 1, folded',
    joke: 'Now serving: nobody. Please keep your number.',
  },
  twin: {
    name: 'Twin',
    was: 'Used to copy the orders to a practice market.',
    code: 'NXT',
    to: 'Counter 2, folded',
    joke: 'See the tag of the Clerk.',
  },
  bouncer: {
    name: 'Bouncer',
    was: 'Used to stop the trading when a loss got too big.',
    code: 'NOP',
    to: 'The wrong side of the rope',
    joke: 'Nobody gets in. Something got in.',
  },
  pricer: {
    name: 'Pricer',
    was: 'Used to compare each forecast with the market and name a price.',
    code: 'BUG',
    to: 'The windshield',
    joke: 'He asked for a window seat.',
  },
  clock: {
    name: 'Desk clock',
    was: 'Used to start a round of trading every 5 minutes.',
    code: 'TIK',
    to: '11:52, for good',
    joke: 'Now right twice a day. That is an improvement.',
  },
  auditor: {
    name: 'Auditor',
    was: 'Used to compare the books of the firm, line by line.',
    code: 'PPR',
    to: 'Somewhere in this pile',
    joke: 'He found one thing out of order. It had wings.',
  },
  scout: {
    name: 'Scout',
    was: 'Used to scan the markets every 15 minutes.',
    code: 'SKY',
    to: 'His own radar dish',
    joke: 'He watched the sky for years. He looked down once.',
  },
  foreman: {
    name: 'Foreman',
    was: 'Used to keep everything running and to notice when it did not.',
    code: 'BIN',
    to: 'The bin, head first',
    joke: 'The hard hat has no scratch. He was not in it.',
  },
  treasurer: {
    name: 'Treasurer',
    was: 'Used to count every dollar that the forecasts cost.',
    code: 'JAR',
    to: 'Under the plane',
    joke: 'He saved for a rainy day. It was not rain.',
  },
};

/** A dry line for each state. The plain word of text.ts always stands next to it. */
export const STATE_JOKE: Readonly<Record<PcState | 'none', string>> = {
  working: 'The plane stopped. He did not.',
  building: 'Assembles the next part of the trip.',
  waiting: 'Please stay seated.',
  limit: 'The tank is empty. The money is gone too.',
  tuning: 'Adjusts the seat.',
  stopped: 'Is there a pilot on board?',
  finished: 'Landed. On purpose this time.',
  silent: 'Hello? This is your captain?',
  none: 'The black box was off.',
};

export const UNKNOWN = 'Not known yet';
export const NO_SIGNAL = 'No signal yet';
/** For a value that only the live file has. */
export const NOT_KEPT = 'Not kept for older times';

/** Escapes text for HTML. */
export const esc = (s: unknown): string =>
  String(s).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c,
  );

/** `under a minute`, `12 min`, `3 h 5 min`, `2 days 4 h`. */
export function lasting(spanMs: number): string {
  const min = Math.floor(Math.max(0, spanMs) / 60_000);
  if (min < 1) return 'under a minute';
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
  const days = Math.floor(h / 24);
  return `${days} ${days === 1 ? 'day' : 'days'}${h % 24 ? ` ${h % 24} h` : ''}`;
}
/** `under a minute ago`, `12 min ago`. */
export const ago = (at: number, t: number): string => `${lasting(t - at)} ago`;

/** The clock time of the visitor: `05:12`. */
export const clockTime = (at: number): string =>
  new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
/** The clock time, with the date when the day is not the day of t. */
export function when(at: number, t: number): string {
  const same = new Date(at).toDateString() === new Date(t).toDateString();
  const day = new Date(at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  return same ? clockTime(at) : `${day}, ${clockTime(at)}`;
}
/** A calendar day of the feed (`2027-01-20`): `Jan 20`. */
export const dayText = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
  });

export const stateWord = (state: PcState | null): string => (state ? STATE_WORD[state] : NO_RECORD);
/** The color family of a state. */
export function toneOf(state: PcState | null): 'ok' | 'warn' | 'err' | 'off' {
  if (state === null) return 'off';
  if (state === 'stopped' || state === 'silent') return 'err';
  return state === 'limit' || state === 'waiting' ? 'warn' : 'ok';
}

/** A time of the live file, if it is not after the play time. */
const past = (iso: string | null | undefined, t: number): number | null => {
  const at = iso ? ms(iso) : NaN;
  return at <= t ? at : null;
};

/** The last entry that passes the test (the target has no `findLast`). */
function lastOf<T>(list: readonly T[], test: (x: T) => boolean): T | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const x = list[i];
    if (x !== undefined && test(x)) return x;
  }
  return null;
}
/** The last event of a PC at or before t with one of the kinds. */
const lastEvent = (m: Model, id: PcId, t: number, kinds: readonly EventKind[]): TimedEvent | null =>
  lastOf(m.events, (e) => e.pc === id && e.at <= t && kinds.includes(e.kind));

/** When the PC gave its last answer, as far as the record tells at t. */
export function lastAnswer(m: Model, pc: PcView, t: number): number | null {
  const answered = past(pc.now?.answered_at, t);
  const look = lastEvent(m, pc.id, t, ['look'])?.at ?? null;
  if (answered === null) return look;
  return look === null ? answered : Math.max(answered, look);
}

/** The feed counts the runs evenly over the steps, so each number of runs is `about`. */
export const aboutRuns = (n: number, of: number | null): string => `about ${nOf(n, of)} runs`;

export interface Work {
  task: PcView['task'];
  wording: PcView['wording'];
  steps: PcView['steps'];
  runs: PcView['runs'];
  /** The time of the last known values of a PC that gives no answer. Else null. */
  asOf: number | null;
}
/** The work of a PC at t. A silent PC keeps its last known row, and `asOf` says so. */
export function workOf(m: Model, pc: PcView, t: number): Work {
  const { task, wording, steps, runs } = pc;
  const live: Work = { task, wording, steps, runs, asOf: null };
  if (pc.state !== 'silent') return live;
  const known = (r: FeedRow): boolean => r.state !== 'silent' && r.steps_done !== null;
  const last = lastOf(m.rows[pc.id], (r) => r.at <= t && known(r.row));
  if (!last) return live;
  const { row } = last;
  const snap = pc.now;
  return {
    task:
      row.task_n === null
        ? null
        : { n: row.task_n, of: snap?.task?.of ?? null, project: row.project },
    wording: row.wording === null ? null : { n: row.wording, of: snap?.task?.wordings ?? null },
    steps: { done: row.steps_done, of: steps.of },
    runs: { done: row.runs_done, of: runs.of },
    asOf: last.at,
  };
}

/** `56 of 143`, or `56` when the total is not known. */
export const nOf = (n: number, of: number | null): string =>
  of === null ? num(n) : `${num(n)} of ${num(of)}`;

/** A bar. With no known share there is no bar at all, because an empty one looks like 0. */
export function bar(share: number | null, tone = ''): string {
  if (share === null || !Number.isFinite(share)) return '';
  const w = share <= 0 ? 0 : Math.min(100, Math.max(1.5, share * 100));
  return `<span class="ya-meter ${tone}" aria-hidden="true"><i style="width:${w.toFixed(1)}%"></i></span>`;
}
const shareOf = (done: number | null, of: number | null): number | null =>
  done === null || !of ? null : done / of;

/** One line: a label, a value, and a small word about it. The value is HTML. */
const line = (label: string, value: string, small = ''): string =>
  `<div class="ya-fact"><dt>${label}</dt><dd>${value}${small ? `<small>${small}</small>` : ''}</dd></div>`;
const tile = (label: string, value: string, small: string, extra = ''): string =>
  `<div class="ya-tile"><span>${label}</span><b>${value}</b>${extra}<small>${small}</small></div>`;

/** The state in its plain word, since when, and the dry line. */
function stateHTML(m: Model, pc: PcView, t: number): string {
  const since = pc.now && pc.now.state === pc.state ? past(pc.now.since, t) : null;
  let info = since === null ? '' : `since ${when(since, t)}, ${lasting(t - since)}`;
  if (pc.state === 'silent') {
    const at = lastAnswer(m, pc, t);
    info = at === null ? 'The last answer: not known' : `The last answer came ${ago(at, t)}`;
  }
  if (pc.state === null) info = 'Nobody wrote this time down';
  return `<p class="ya-state ya-t-${toneOf(pc.state)}"><i aria-hidden="true"></i><b>${stateWord(pc.state)}</b><span>${info}</span></p>
    <p class="ya-quip">${STATE_JOKE[pc.state ?? 'none']}</p>`;
}

/** What the PC does now: the task, or the build. */
function jobHTML(pc: PcView, w: Work): string {
  const build = pc.state === 'building' ? pc.now?.build : null;
  if (build) {
    const count = build.done === null ? UNKNOWN : `${nOf(build.done, build.of)} ready`;
    const c = build.card;
    const heat = [
      c?.temp_c == null ? '' : `${num(c.temp_c)} °C`,
      c?.load == null ? '' : `${pct(c.load)} busy`,
      c?.power_w == null ? '' : `${num(c.power_w)} W`,
    ].filter(Boolean);
    return `<div class="ya-job"><span>Builds now</span><b>${esc(build.part)}</b><em>${count}</em>
      ${bar(shareOf(build.done, build.of), 'ya-b-amber')}
      <small>${heat.length ? `Its graphics card: ${heat.join(', ')}` : 'The heat of its graphics card: not known yet'}</small></div>`;
  }
  const label = w.asOf === null ? 'Works on' : 'Last seen on';
  if (w.task) {
    const wording = w.wording
      ? `Wording ${nOf(w.wording.n, w.wording.of)}<small>the same task, said in another way</small>`
      : '';
    return `<div class="ya-job"><span>${label}</span><b>Task ${nOf(w.task.n, w.task.of)}</b><em>${w.task.project === null ? '' : esc(w.task.project)}</em>
      <p>${wording}</p></div>`;
  }
  const none =
    pc.state === 'working' || pc.state === 'silent' || pc.state === null
      ? `Task: ${UNKNOWN.toLowerCase()}`
      : pc.state === 'finished'
        ? 'No task left on the list'
        : 'No task right now';
  return `<div class="ya-job ya-none"><span>${label}</span><em>${none}</em></div>`;
}

function progressHTML(w: Work): string {
  const { steps, runs } = w;
  const share = shareOf(steps.done, steps.of) ?? shareOf(runs.done, runs.of);
  const unknown = UNKNOWN.toLowerCase();
  const stepText =
    steps.done === null
      ? `steps: ${unknown}`
      : `<b>${num(steps.done)}</b>${steps.of === null ? '' : ` of ${num(steps.of)}`} steps`;
  const runText = runs.done === null ? `runs: ${unknown}` : aboutRuns(runs.done, runs.of);
  return `<h4>The list so far <small>a step is one task in one wording</small></h4><div class="ya-pair"><span>${stepText}</span><span>${runText}</span></div>${bar(share)}`;
}

/** The batches as gates: open, half open, and closed. */
function gatesHTML(pc: PcView): string {
  const b = pc.batch;
  if (!b) return `<h4>Batch</h4><p class="ya-dim">${pc.now ? UNKNOWN : NOT_KEPT}</p>`;
  const share = shareOf(b.done, b.steps);
  const inside =
    b.done === null
      ? 'the steps in it: not known yet'
      : `${num(b.done)}${b.steps === null ? '' : ` of ${num(b.steps)}`} steps in it`;
  const count = b.of !== null && b.of >= b.n && b.of <= 12 ? b.of : 0;
  const gates = Array.from({ length: count }, (_, i) => {
    const n = i + 1;
    if (n < b.n || (n === b.n && share !== null && share >= 1)) {
      return `<i class="ya-gate-done">${n}</i>`;
    }
    if (n > b.n) return `<i>${n}</i>`;
    return `<i class="ya-gate-now"${share === null ? '' : ` style="--k:${(Math.min(1, share) * 100).toFixed(0)}%"`}>${n}</i>`;
  }).join('');
  return `<h4>Batch ${nOf(b.n, b.of)}<small>${inside}</small></h4>${gates ? `<div class="ya-gates" aria-hidden="true">${gates}</div>` : ''}`;
}

/** The refill of the weekly limit, in words. */
function refill(now: Pc | null, t: number): string {
  const at = now?.week_limit?.resets_at ? ms(now.week_limit.resets_at) : null;
  return at === null || at <= t ? '' : `fills up again in ${lasting(at - t)}`;
}

function tilesHTML(pc: PcView, t: number): string {
  const speed = tile(
    'Speed',
    pc.requests === null ? '–' : pc.requests.toLocaleString('en-US', { maximumFractionDigits: 1 }),
    'requests a minute, in the last full hour',
  );
  const fuel = tile(
    'Weekly limit',
    pc.weekUsed === null ? '–' : `${pct(pc.weekUsed)} used`,
    pc.weekUsed === null ? UNKNOWN : refill(pc.now, t) || 'of this week',
    bar(pc.weekUsed, pc.weekUsed !== null && pc.weekUsed >= 0.9 ? 'ya-b-red' : ''),
  );
  const pace = pc.now?.pace;
  let land = tile('Expected landing', UNKNOWN, 'needs 24 hours of flight first');
  if (pc.state === 'finished') land = tile('Expected landing', 'Landed', 'the list is done');
  else if (pace?.finish_on) {
    land = tile('Expected landing', dayText(pace.finish_on), 'the list is done then');
  } else if (!pc.now) land = tile('Expected landing', '–', NOT_KEPT.toLowerCase());
  else if (pace?.steps_24h != null) {
    land = tile('Expected landing', UNKNOWN, 'no date in the plan yet');
  }
  return `<div class="ya-tiles">${speed}${fuel}${land}</div>`;
}

function stampsHTML(pc: PcView): string {
  // An older time has no list. The fold says so for all these values at once.
  if (!pc.now) return '';
  const list = pc.now.projects;
  if (!list.length) return `<h4>Projects visited</h4><p class="ya-dim">${UNKNOWN}</p>`;
  const stamps = list
    .map((p, i) => {
      const look = p.done === 0 ? 'ya-s-none' : p.done >= p.of ? 'ya-s-full' : '';
      return `<li class="ya-stamp ya-s${i % 4} ${look}"><b>${esc(p.project)}</b><span>${num(p.done)} of ${num(p.of)}</span></li>`;
    })
    .join('');
  return `<h4>Projects visited<small>tasks done in each</small></h4><ul class="ya-stamps">${stamps}</ul>`;
}

function moreHTML(m: Model, pc: PcView, t: number): string {
  const now = pc.now;
  if (!now) {
    const disk = pc.diskFreeGb === null ? UNKNOWN : `${num(pc.diskFreeGb)} GB free`;
    return `<dl>${line('Disk', disk)}${line('The other dials', NOT_KEPT)}</dl>`;
  }
  const h = now.hour;
  const from = h?.from ? ms(h.from) : null;
  const to = from === null ? null : from + 3600_000;
  // The sums start at midnight UTC. In the visitor's time that is some other hour.
  const span =
    from === null || to === null
      ? ''
      : `from ${clockTime(from - (from % 864e5))} to ${clockTime(to)}`;
  const up = past(now.up_since, t);
  const stop = past(now.last_stop_at, t);
  const tuned = past(now.tuning?.last_at, t);
  const events = lastEvent(m, pc.id, t, ['restart']);
  const upSince = up ?? events?.at ?? null;
  return `<dl>${[
    line('Tokens today', h?.tokens_day == null ? UNKNOWN : big(h.tokens_day), span),
    line('Requests today', h?.requests_day == null ? UNKNOWN : num(h.requests_day), span),
    line(
      'Last pace',
      now.pace?.steps_24h == null ? UNKNOWN : `${num(now.pace.steps_24h)} steps`,
      now.pace?.steps_24h == null ? '' : 'in 24 hours',
    ),
    line('No restart for', upSince === null ? UNKNOWN : lasting(t - upSince)),
    line(
      'Disk',
      pc.diskFreeGb === null ? UNKNOWN : `${num(pc.diskFreeGb)} GB free`,
      pc.diskFreeGb === null || now.disk_size_gb === null ? '' : `of ${num(now.disk_size_gb)} GB`,
    ),
    line('Last tuning', tuned === null ? UNKNOWN : ago(tuned, t)),
    line('Last call for a person', stop === null ? 'None on record' : ago(stop, t)),
  ].join('')}</dl>`;
}

/** The sentence about old news or a replay, or an empty string. */
export function newsText(ctx: HudContext | null): string {
  if (!ctx) return NO_SIGNAL;
  const since = staleSince(ctx.model, ctx.nowMs);
  if (since === null || ctx.view.t < since) return '';
  return `Old news: the last report came ${ago(since, ctx.nowMs)}. This is what it said.`;
}

const label = (pc: PcView): string => esc(pc.label || pc.id);
/** One value for each PC, side by side. */
const both = (ctx: HudContext, fn: (pc: PcView) => string): string =>
  `<div class="ya-both">${PC_IDS.map((id) => {
    const pc = ctx.view.pcs[id];
    return `<div><span>${label(pc)}</span>${fn(pc)}</div>`;
  }).join('')}</div>`;
const mainHTML = (title: string, value: string, small = ''): string =>
  `<div class="ya-main"><span>${title}</span><b>${value}</b>${small ? `<small>${small}</small>` : ''}</div>`;

/** The value part of each boarding pass. No two of them have the same main number. */
const PASS_BODY: Readonly<Record<PassId, (ctx: HudContext) => string>> = {
  dragon(ctx) {
    const { view, model } = ctx;
    const looks = PC_IDS.map((id) => lastEvent(model, id, view.t, ['look', 'no_answer']));
    const newest = Math.max(...looks.map((e) => e?.at ?? -Infinity));
    const main = Number.isFinite(newest)
      ? ago(newest, view.t)
      : view.pcs.sonnet.now
        ? UNKNOWN
        : '–';
    return (
      mainHTML(
        'Last patrol',
        main,
        Number.isFinite(newest) ? 'He looks at each computer again and again.' : NOT_KEPT,
      ) +
      both(ctx, (pc) => {
        const e = looks[PC_IDS.indexOf(pc.id)];
        if (!e) return `<b>–</b><small>no look on record</small>`;
        const saw = e.kind === 'look' ? `It answered. ${stateWord(pc.state)}.` : 'No answer.';
        return `<b>${saw}</b><small>${ago(e.at, view.t)}</small>`;
      })
    );
  },
  camel(ctx) {
    const { view, model } = ctx;
    const pcs = PC_IDS.map((id) => view.pcs[id]);
    const words = (n: number | null): string =>
      n === null ? UNKNOWN : `${num(n)} ${n === 1 ? 'bag' : 'bags'}`;
    const bags = pcs.reduce<number | null>(
      (n, pc) => (n === null || pc.bags === null ? null : n + pc.bags),
      0,
    );
    return (
      mainHTML(
        'No safe copy yet',
        words(bags),
        'One bag is one finished step. He brings them to the plane at each copy.',
      ) +
      both(ctx, (pc) => {
        const bagsText = words(pc.bags);
        const good = pc.now?.copy?.ok ? past(pc.now.copy.last_at, view.t) : null;
        const at = lastEvent(model, pc.id, view.t, ['copy_ok'])?.at ?? good;
        const last =
          at === null ? 'last good copy: not known yet' : `last good copy ${ago(at, view.t)}`;
        return pc.copyFailed
          ? `<b class="ya-bad">${bagsText}. Bags stuck</b><small>the copy failed, ${last}</small>`
          : `<b>${bagsText}</b><small>${last}</small>`;
      })
    );
  },
  monkeys() {
    return `${mainHTML('Results so far', 'Sealed', 'The tower does not talk before landing.')}
      <div class="ya-three"><div><span>Saw</span><b>nothing</b></div><div><span>Heard</span><b>nothing</b></div><div><span>Says</span><b>nothing</b></div></div>`;
  },
  jensen({ view }) {
    const pcs = PC_IDS.map((id) => view.pcs[id]);
    const cell = (value: string): string => `<td>${value}</td>`;
    const row = (name: string, fn: (pc: PcView) => string): string =>
      `<tr><th scope="row">${name}</th>${pcs.map((pc) => cell(fn(pc))).join('')}</tr>`;
    const hour = meanHour(view.t);
    const live = (pc: PcView) => (pc.state === 'building' ? (pc.now?.build?.card ?? null) : null);
    const mark = (pc: PcView, text: string): string =>
      live(pc) ? `${text} <small>now</small>` : text;
    const degrees = (n: number | null | undefined): string => (n == null ? '–' : `${num(n)} °C`);
    const watts = (n: number | null | undefined): string => (n == null ? '–' : `${num(n)} W`);
    const heads = pcs.map((pc) => `<th scope="col">${label(pc)}</th>`).join('');
    const span = `<small>${clockTime(hour)} to ${clockTime(hour + 3600_000)}</small>`;
    const last = pcs.some((pc) => pc.now)
      ? `${row('Memory used', (pc) => pct(pc.now?.hour?.memory))}
        ${row('Graphics card', (pc) => mark(pc, degrees(live(pc) ? live(pc)?.temp_c : pc.now?.hour?.card_temp_c)))}
        ${row('Card busy', (pc) => mark(pc, pct(live(pc) ? live(pc)?.load : pc.now?.hour?.card_load)))}
        ${row('Card power', (pc) => mark(pc, watts(live(pc) ? live(pc)?.power_w : pc.now?.hour?.card_power_w)))}`
      : `<tr class="ya-sub"><th colspan="3">Heat and memory: ${NOT_KEPT.toLowerCase()}</th></tr>`;
    return `<table class="ya-dials"><thead><tr><td></td>${heads}</tr></thead><tbody>
      <tr class="ya-sub"><th colspan="3">Mean of the last full hour ${span}</th></tr>
      <tr class="ya-dial-top"><th scope="row">Processor busy</th>${pcs.map((pc) => cell(`<b>${pct(pc.cpu)}</b>${bar(pc.cpu, 'ya-b-amber')}`)).join('')}</tr>
      ${last}</tbody></table>`;
  },
  beast(ctx) {
    const pcs = PC_IDS.map((id) => ctx.view.pcs[id]);
    const known = pcs.filter((pc) => pc.weekUsed !== null);
    const low = known.sort((a, b) => (b.weekUsed ?? 0) - (a.weekUsed ?? 0))[0];
    const left = (pc: PcView): number | null =>
      pc.weekUsed === null ? null : Math.max(0, 1 - pc.weekUsed);
    const main = low
      ? mainHTML(
          'Left in the pile',
          left(low) === 0 ? 'Empty' : pct(left(low)),
          `The weekly limit of ${label(low)}. The pile shows the one with less left.`,
        )
      : mainHTML('Left in the pile', '–', `The weekly limit: ${UNKNOWN.toLowerCase()}`);
    return (
      main +
      both(ctx, (pc) => {
        const k = left(pc);
        if (k === null) return `<b>–</b><small>${UNKNOWN.toLowerCase()}</small>`;
        return `<b>${pct(k)} left</b>${bar(k, k < 0.1 ? 'ya-b-red' : '')}<small>${refill(pc.now, ctx.view.t)}</small>`;
      })
    );
  },
  moai(ctx) {
    const pcs = PC_IDS.map((id) => ctx.view.pcs[id]);
    // A batch counts when all its steps are done. The batch that runs does not.
    const done = pcs.map(({ batch: b }) =>
      b ? b.n - (b.steps !== null && b.done !== null && b.done >= b.steps ? 0 : 1) : null,
    );
    const sum = done.reduce<number | null>((a, n) => (a === null || n === null ? null : a + n), 0);
    const live = pcs.some((pc) => pc.now);
    const stops = ctx.model.files.route?.stops ?? [];
    const stop = stops.find((s) => s.state === 'late') ?? stops.find((s) => s.state === 'next');
    const on = stop?.on ? dayText(stop.on) : null;
    const next = !live
      ? ''
      : `<div class="ya-next"><span>Next stop of the trip</span><b>${stop ? esc(stop.title) : UNKNOWN}</b><small>${
          !stop
            ? ''
            : stop.state === 'late'
              ? `Late${on ? `, the plan said ${on}` : ''}`
              : (on ?? 'the date is open')
        }</small></div>`;
    return `${mainHTML('Batches done', sum === null ? '–' : num(sum), sum === null ? (live ? UNKNOWN : NOT_KEPT) : 'by both computers together')}
      ${both(ctx, (pc) => {
        const n = done[PC_IDS.indexOf(pc.id)] ?? null;
        return n === null
          ? '<b>–</b>'
          : `<b>${nOf(n, pc.batch?.of ?? null)}</b><small>batches</small>`;
      })}${next}`;
  },
};

/** The value part of the prisoner card: who needs a person. */
function callsHTML(ctx: HudContext, calls: readonly PcView[]): string {
  const { t } = ctx.view;
  const pcs = PC_IDS.map((id) => ctx.view.pcs[id]);
  const quiet = pcs.filter((pc) => pc.state === 'silent' || pc.state === null);
  const names = (list: readonly PcView[]): string => list.map(label).join(' and ');
  let main = mainHTML('Who needs a person?', 'Nobody', 'All of it runs by itself.');
  if (calls.length) {
    main = mainHTML('Who needs a person?', names(calls), 'The work stopped. A person has to look.');
  } else if (quiet.length) {
    main = mainHTML(
      'Who needs a person?',
      'Not known',
      quiet.some((pc) => pc.state === null)
        ? `${NO_RECORD} for this time.`
        : `${names(quiet)} ${quiet.length > 1 ? 'do' : 'does'} not answer.`,
    );
  }
  return (
    main +
    both(ctx, (pc) => {
      const at = past(pc.now?.last_stop_at, t) ?? lastEvent(ctx.model, pc.id, t, ['stop'])?.at;
      return `<b>${stateWord(pc.state)}</b><small>${at == null ? 'no call on record' : `last call ${ago(at, t)}`}</small>`;
    })
  );
}
/** The red stamp: he is in his cell, or he is up and out. */
const stampHTML = (out: boolean): string => {
  const [ja, en]: Both = out ? ['逃走中', 'On the run'] : ['収容中', 'In custody'];
  return `<div class="ya-hanko"><b lang="ja" aria-hidden="true">${ja}</b><span>${en}</span></div>`;
};

export const isLead = (s: Subject): s is LeadId => Object.hasOwn(PC_OF, s);
export const isPass = (s: Subject): s is PassId => Object.hasOwn(PASSES, s);
export const isTag = (s: Subject): s is DeadName => Object.hasOwn(TAGS, s);
/** The name of one of the living. */
export const nameOf = (s: AliveId): string =>
  isLead(s) ? LEAD_NAME[s] : isPass(s) ? PASSES[s].name : INMATE.name;

/**
 * The parts of a card that change with the time, as HTML by the name of their place. `drill`:
 * Peerless is up for a drill (drill.ts).
 */
export function cardParts(
  subject: Subject,
  ctx: HudContext | null,
  drill = false,
): Record<string, string> {
  if (isTag(subject)) return {};
  const news = newsText(ctx);
  if (isPass(subject)) return { news, body: ctx ? PASS_BODY[subject](ctx) : '' };
  if (subject === 'peerless') {
    const calls = ctx
      ? PC_IDS.map((id) => ctx.view.pcs[id]).filter((pc) => needsPerson(pc, ctx.view.t))
      : [];
    // With old news he sleeps, whatever the last report said.
    const called = calls.length > 0 && ctx?.old === null;
    const why =
      drill && !called ? '<p class="ya-drill">This is only a drill. He does not know.</p>' : '';
    return {
      news,
      body: why + (ctx ? callsHTML(ctx, calls) : ''),
      stamp: stampHTML(drill || called),
    };
  }
  if (!ctx) {
    return {
      news,
      flies: '–',
      state: '',
      job: '',
      progress: '',
      gates: '',
      tiles: '',
      stamps: '',
      more: '',
    };
  }
  const { view, model } = ctx;
  const pc = view.pcs[PC_OF[subject]];
  const work = workOf(model, pc, view.t);
  return {
    news,
    flies: label(pc),
    state: stateHTML(model, pc, view.t),
    job: jobHTML(pc, work),
    progress: progressHTML(work),
    gates: gatesHTML(pc),
    tiles: tilesHTML(pc, view.t),
    stamps: stampsHTML(pc),
    more: moreHTML(model, pc, view.t),
  };
}
