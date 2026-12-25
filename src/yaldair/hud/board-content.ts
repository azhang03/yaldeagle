// The words of the departures board: the short rows of the 3D board and the readable board.
// Strings only, no DOM.
import type { PcState } from '../data/contract';
import { PC_IDS } from '../data/contract';
import type { PcView } from '../data/model';
import { big, num } from '../data/text';
import {
  clockTime,
  NOT_KEPT,
  NO_SIGNAL,
  STATE_JOKE,
  UNKNOWN,
  aboutRuns,
  ago,
  bar,
  esc,
  lastAnswer,
  nOf,
  stateWord,
  toneOf,
  when,
  workOf,
  type HudContext,
} from './card-content';

/** The flaps of the 3D board: columns and rows. Few of them, because it is small on the screen. */
export const COLS = 14;
export const ROWS = 4;
/** The board turns to the next page after this time. */
export const PAGE_SECONDS = 12;

export type Tone = 'ink' | 'number' | 'ok' | 'warn' | 'err' | 'off';
export interface BoardLine {
  /** At most COLS characters. */
  text: string;
  tone: Tone;
  /** The number of characters at the start that take the plain ink. */
  ink?: number;
}
export interface BoardPage {
  title: string;
  /** The word over the right column, or empty. */
  side: string;
  lines: readonly BoardLine[];
}

/** The plain words of text.ts, short enough for the flaps. */
const FLAP_WORD: Readonly<Record<PcState | 'none', string>> = {
  working: 'WORKING',
  building: 'BUILDING',
  waiting: 'STANDING BY',
  limit: 'WEEKLY LIMIT',
  tuning: 'TUNING',
  stopped: 'NEEDS A PERSON',
  finished: 'LIST DONE',
  silent: 'NO ANSWER',
  none: 'NO RECORD',
};

const caps = (s: string): string => s.toUpperCase();

/** Breaks a text into lines of at most `width` characters. A longer word is cut. */
export function wrap(text: string, width = COLS): string[] {
  const out: string[] = [];
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const last = out.at(-1);
    if (last !== undefined && last.length + 1 + word.length <= width) {
      out[out.length - 1] = `${last} ${word}`;
    } else out.push([...word].slice(0, width).join(''));
  }
  return out;
}

const EMPTY: BoardLine = { text: '', tone: 'ink' };
const fill = (lines: BoardLine[]): BoardLine[] =>
  [...lines, ...Array<BoardLine>(ROWS).fill(EMPTY)].slice(0, ROWS);

/** The label on the left and `56/143` on the right, in one row. */
function flightLine(label: string, task: PcView['task']): BoardLine {
  const count = task ? `${task.n}${task.of === null ? '' : `/${task.of}`}` : '–';
  const name = [...caps(label)].slice(0, COLS - count.length - 1).join('');
  return { text: name.padEnd(COLS - count.length) + count, tone: 'number', ink: name.length };
}

function departures({ view, model }: HudContext): BoardPage {
  return {
    title: 'DEPARTURES',
    side: 'TASK',
    lines: PC_IDS.flatMap((id) => {
      const pc = view.pcs[id];
      return [
        flightLine(pc.label || id, workOf(model, pc, view.t).task),
        { text: FLAP_WORD[pc.state ?? 'none'], tone: toneOf(pc.state) },
      ];
    }),
  };
}

/** A big total for a person. Money gets its sign. */
export function totalText(value: number | null, unit: string | null): string {
  if (value === null) return UNKNOWN;
  if (unit !== 'USD') return big(value);
  return `$${value >= 1e6 ? big(value) : num(value)}`;
}

/**
 * The page of the 3D board after `seconds`: the flights, then one total, then the flights. `old`
 * is the time of the last news when it is old: then the board shows no flight.
 */
export function boardPage(
  ctx: HudContext | null,
  seconds: number,
  old: number | null = null,
): BoardPage {
  if (!ctx) {
    return {
      title: 'DEPARTURES',
      side: '',
      lines: fill([
        EMPTY,
        ...wrap(caps(NO_SIGNAL)).map((text) => ({ text, tone: 'off' as const })),
      ]),
    };
  }
  if (old !== null) {
    return {
      title: 'DEPARTURES',
      side: '',
      lines: fill([
        EMPTY,
        { text: 'NO NEWS', tone: 'warn' },
        { text: `SINCE ${clockTime(old)}`, tone: 'off' },
      ]),
    };
  }
  const turn = Math.floor(Math.max(0, seconds) / PAGE_SECONDS);
  const items = (ctx.model.files.totals?.items ?? []).filter((x) => x.value !== null);
  const item = turn % 2 ? items[((turn - 1) / 2) % items.length] : undefined;
  if (!item) return departures(ctx);
  return {
    title: 'SO FAR',
    side: '',
    lines: fill([
      { text: caps(totalText(item.value, item.unit)).slice(0, COLS), tone: 'number' },
      ...wrap(caps(item.label)).map((text) => ({ text, tone: 'ink' as const })),
    ]),
  };
}

/** One flight of the readable board. Each value is HTML. */
export interface Flight {
  id: string;
  cells: { key: string; html: string }[];
}

const DASH = '<b>–</b>';

function flight(ctx: HudContext, pc: PcView): Flight {
  const { t } = ctx.view;
  const work = workOf(ctx.model, pc, t);
  const build = pc.state === 'building' ? pc.now?.build : null;
  const { task, steps, runs } = work;
  const b = pc.batch;
  const answer = pc.state === 'silent' ? lastAnswer(ctx.model, pc, t) : null;
  const note =
    pc.state === 'silent'
      ? answer === null
        ? 'Last answer: not known'
        : `Last answer ${ago(answer, t)}`
      : STATE_JOKE[pc.state ?? 'none'];
  const small = (s: string): string => (s ? `<small>${s}</small>` : '');
  let destination = task?.project
    ? `<b${[...task.project].length > 16 ? ' class="ya-long"' : ''}>${esc(task.project)}</b>`
    : DASH;
  if (build) {
    const count = build.done === null ? '' : `${nOf(build.done, build.of)} ready`;
    destination = `<b>Builds ${esc(build.part)}</b>${small(count)}`;
  } else if (!task?.project) {
    destination += small(
      pc.state === 'working' || pc.state === 'silent' ? UNKNOWN : 'none right now',
    );
  }
  const wording = work.wording ? `wording ${nOf(work.wording.n, work.wording.of)}` : '';
  const share = steps.done !== null && steps.of ? steps.done / steps.of : null;
  return {
    id: pc.id,
    cells: [
      {
        key: 'flight',
        html: `<b>${esc(pc.label || pc.id)}</b>${small(work.asOf === null ? '' : 'last known values')}`,
      },
      { key: 'destination', html: destination },
      {
        key: 'gate',
        html: b
          ? `<b>${nOf(b.n, b.of)}</b>${small(b.done === null ? '' : `${nOf(b.done, b.steps)} steps`)}`
          : DASH + small(pc.now ? UNKNOWN : NOT_KEPT),
      },
      { key: 'task', html: task ? `<b>${nOf(task.n, task.of)}</b>${small(wording)}` : DASH },
      {
        key: 'steps',
        html:
          steps.done === null
            ? DASH + small(UNKNOWN)
            : `<b>${nOf(steps.done, steps.of)}</b>${bar(share, 'ya-b-amber')}${small(runs.done === null ? '' : aboutRuns(runs.done, runs.of))}`,
      },
      {
        key: 'status',
        html: `<b class="ya-t-${toneOf(pc.state)}">${stateWord(pc.state)}</b>${small(note)}`,
      },
    ],
  };
}

export const BOARD_HEADS: Readonly<Record<string, readonly [string, string]>> = {
  flight: ['Flight', 'computer'],
  destination: ['Destination', 'project'],
  gate: ['Gate', 'batch'],
  task: ['Task', ''],
  steps: ['Steps', 'done'],
  status: ['Status', ''],
};

export const flights = (ctx: HudContext | null): Flight[] =>
  ctx ? PC_IDS.map((id) => flight(ctx, ctx.view.pcs[id])) : [];

/** The totals of the readable board as HTML. */
export function totalsHTML(ctx: HudContext | null): string {
  const totals = ctx?.model.files.totals;
  if (!ctx || !totals?.items.length) return `<p class="ya-dim">${UNKNOWN}</p>`;
  const cells = totals.items
    .map(({ label, value, unit }) => {
      // The label already names most units (`Files opened`, `files`).
      const said = !unit || unit === 'USD' || value === null;
      const extra = said || label.toLowerCase().includes(unit.toLowerCase()) ? '' : ` ${esc(unit)}`;
      return `<li><b>${totalText(value, unit)}</b><span>${esc(label)}${extra ? ` (${extra.trim()})` : ''}</span></li>`;
    })
    .join('');
  return `<ul>${cells}</ul>`;
}

export function totalsAsOf(ctx: HudContext | null): string {
  const at = ctx?.model.files.totals?.as_of;
  return ctx && at ? `as of ${when(Date.parse(at), ctx.nowMs)}` : '';
}
