import { describe, expect, it } from 'vitest';
import type { FeedRow, Pc, TotalItem } from '../data/contract';
import { PC_STATES } from '../data/contract';
import { buildModel, ms, stateAt } from '../data/model';
import { makeLive, makePc, makeRow, makeTotals } from '../data/test-fixture';
import {
  COLS,
  PAGE_SECONDS,
  ROWS,
  boardPage,
  flights,
  totalText,
  totalsHTML,
  wrap,
  type BoardPage,
} from './board-content';
import type { HudContext } from './card-content';

const T = ms('2026-06-02T12:00:00Z');
function context(
  pc: Partial<Pc> = {},
  row: Partial<FeedRow> = {},
  items: TotalItem[] = [],
): HudContext {
  const live = makeLive({
    pcs: [makePc('sonnet', pc), makePc('opus')],
    rows: [makeRow('2026-06-02T11:59:00Z', 'sonnet', row), makeRow('2026-06-02T11:59:00Z', 'opus')],
    events: [],
  });
  const totals = makeTotals({ items });
  const model = buildModel({
    live,
    days: new Map(),
    route: null,
    totals,
    hourBefore: new Map(),
  });
  return { view: stateAt(model, T), model, nowMs: T, old: null };
}
const LINES: TotalItem = { id: 'a', label: 'Lines of code read', value: 1_230_000, unit: 'lines' };

const fits = (p: BoardPage): void => {
  expect(p.lines).toHaveLength(ROWS);
  for (const line of p.lines) expect([...line.text].length).toBeLessThanOrEqual(COLS);
};

describe('the pages of the 3D board', () => {
  it('shows each flight with its task, and the plain state', () => {
    const p = boardPage(context(), 0);
    expect(p.lines.map((x) => x.text)).toEqual([
      'LEFT      4/20',
      'WORKING',
      'RIGHT     4/20',
      'WORKING',
    ]);
  });
  it('fits the flaps for every state and the longest label', () => {
    for (const state of PC_STATES) {
      const label = 'A label of 24 characters';
      const p = boardPage(context({ label, state }, { state, task_n: 143 }), 0);
      fits(p);
      expect(p.lines[1]?.text).not.toBe('');
    }
  });
  it('turns between the flights and one total at a time, and skips an unknown total', () => {
    const ctx = context({}, {}, [LINES, { id: 'b', label: 'Pots', value: null, unit: null }]);
    for (const turn of [1, 3]) {
      const p = boardPage(ctx, turn * PAGE_SECONDS + 1);
      fits(p);
      expect(p.lines.map((x) => x.text)).toEqual(['1.2 MILLION', 'LINES OF CODE', 'READ', '']);
    }
    expect(boardPage(ctx, 2 * PAGE_SECONDS + 1).title).toBe('DEPARTURES');
  });
  it('stays on the flights with no totals, and says when there is no feed', () => {
    expect(boardPage(context(), PAGE_SECONDS + 1).title).toBe('DEPARTURES');
    fits(boardPage(null, 0));
    expect(boardPage(null, 0).lines.map((x) => x.text)).toContain('NO SIGNAL YET');
  });
});

describe('the board to read', () => {
  const cell = (ctx: HudContext, key: string): string =>
    flights(ctx)[0]?.cells.find((c) => c.key === key)?.html ?? '';

  it('escapes the project and the labels', () => {
    const ctx = context({ label: 'a<b' }, { project: '<img>' }, [{ ...LINES, label: 'x<y' }]);
    expect(cell(ctx, 'destination')).toContain('&lt;img&gt;');
    expect(cell(ctx, 'flight')).toContain('a&lt;b');
    expect(totalsHTML(ctx)).toContain('x&lt;y');
  });
  it('writes a dash and no bar for steps that are not known', () => {
    const steps = cell(context({}, { steps_done: null, runs_done: null }), 'steps');
    expect(steps).toContain('–');
    expect(steps).not.toContain('ya-meter');
  });
  it('gives the age of the last answer of a silent PC', () => {
    const ctx = context(
      { state: 'silent', answered_at: '2026-06-02T11:40:00Z' },
      { state: 'silent', steps_done: null, runs_done: null },
    );
    expect(cell(ctx, 'status')).toContain('Last answer 20 min ago');
  });
});

it('writes a total for a person', () => {
  expect(totalText(1_230_000, 'lines')).toBe('1.2 million');
  expect(totalText(191, 'USD')).toBe('$191');
  expect(totalText(null, 'USD')).toBe('Not known yet');
});

it('breaks a text into lines of the board', () => {
  expect(wrap('Real bugs worked on')).toEqual(['Real bugs', 'worked on']);
  expect(wrap('Supercalifragilistic', 8)).toEqual(['Supercal']);
});

it('shows no flight when the news is old', () => {
  const page = boardPage(context(), 0, T);
  fits(page);
  const words = page.lines.map((l) => l.text).join(' ');
  expect(words).toContain('NO NEWS');
  expect(words).not.toContain('WORKING');
});
