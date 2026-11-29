// Tests of the text builders of the session scroll. They run in Node with the made-up fixture.
import { describe, expect, it } from 'vitest';
import type { Candidate, DayFile, DecisionBlock, ResultBlock } from '../data/contract';
import { FIXTURE, S1, S2, S3 } from '../data/test-fixture';
import {
  actionCounts,
  actionWord,
  COST_NOTE,
  countsText,
  fmtDuration,
  missLine,
  neighbours,
  orderCandidates,
  pushLine,
  pushShort,
  runLine,
  sessionState,
  slotGroups,
  slotHeader,
  slotText,
  stateText,
  summaryParts,
  timesText,
  verdictCounts,
  weightText,
} from './session';

const day1 = FIXTURE.days[S1] as DayFile;
const day2 = FIXTURE.days[S2] as DayFile;
const day3 = FIXTURE.days[S3] as DayFile;
const rBlock = day1.decisions[0] as DecisionBlock;
const codeBlock = day1.decisions[1] as DecisionBlock;

const cand = (over: Partial<Candidate>): Candidate => ({
  rank: null,
  symbol: 'X',
  action: 'hold',
  edge_class: null,
  thesis: null,
  entry_time_et: null,
  exit_session: null,
  exit_time_et: null,
  exit_conditions: [],
  abstain_reason: null,
  ...over,
});

describe('the actions', () => {
  it('names each action in plain words and keeps a new word as it is', () => {
    expect(actionWord('open_long')).toBe('open');
    expect(actionWord('no_reliable_evidence')).toBe('no reliable evidence');
    expect(actionWord('trim_half')).toBe('trim half');
  });

  it('counts the candidates by action, the known actions first', () => {
    const cands = [
      cand({ action: 'reject' }),
      cand({ action: 'trim' }),
      cand({ action: 'open_long' }),
      cand({ action: 'reject' }),
    ];
    expect(actionCounts(cands)).toEqual([
      { action: 'open_long', count: 1 },
      { action: 'reject', count: 2 },
      { action: 'trim', count: 1 },
    ]);
    expect(countsText(cands)).toBe('1 open, 2 reject, 1 trim');
    expect(countsText([])).toBe('no candidates');
  });

  it('puts the ranked candidates first, then the rejected ones, then the others', () => {
    const order = orderCandidates([
      cand({ symbol: 'W', action: 'watch_short' }),
      cand({ symbol: 'R1', action: 'reject' }),
      cand({ symbol: 'B', rank: 2 }),
      cand({ symbol: 'A', rank: 1 }),
      cand({ symbol: 'R2', action: 'reject' }),
    ]).map((c) => c.symbol);
    expect(order).toEqual(['A', 'B', 'R1', 'R2', 'W']);
  });
});

describe('the header', () => {
  it('names the state: settled, open, or decided', () => {
    expect(sessionState(day1, Date.parse('2026-07-02T00:00:00Z'))).toBe('settled');
    expect(sessionState(day3, Date.parse('2026-07-06T15:00:00Z'))).toBe('open');
    expect(sessionState(day3, Date.parse('2026-07-03T15:00:00Z'))).toBe('decided');
    expect(sessionState(day3, Date.parse('2026-07-06T21:00:00Z'))).toBe('decided');
  });

  it('says the state in words with the time in ET', () => {
    expect(stateText(day1, 0)).toBe('Settled at 18:00 ET, Wed 1 Jul.');
    expect(stateText(day3, Date.parse('2026-07-03T15:00:00Z'))).toBe(
      'Decided. The session has not opened yet.',
    );
    expect(stateText(day3, Date.parse('2026-07-06T21:00:00Z'))).toBe(
      'Decided. The market has closed.',
    );
  });

  it('gives the times in ET and says so on a half day', () => {
    expect(timesText(day1)).toEqual([
      'The market opens 09:30 ET and closes 16:00 ET.',
      'Decisions are due by 09:00 ET.',
      'Fills at 10:30 ET, 14:00 ET, 15:50 ET, 15:58 ET.',
    ]);
    expect(timesText(day2)[0]).toBe(
      'A half day: the market opens 09:30 ET and closes early, 13:00 ET.',
    );
  });

  it('keeps the menu label of a slot and adds its real time on a half day', () => {
    expect(slotText({ slot_et: '10:30', at: '2026-07-02T14:30:00Z' })).toBe('10:30 ET');
    expect(slotText({ slot_et: '15:58', at: '2026-07-02T16:58:00Z' })).toBe('15:58 (at 12:58 ET)');
  });

  it('finds the sessions before and after from live.json', () => {
    expect(neighbours(FIXTURE.live, S2)).toEqual({ prev: S1, next: S3 });
    expect(neighbours(FIXTURE.live, S1).prev).toBeNull();
    expect(neighbours(FIXTURE.live, S3).next).toBeNull();
  });
});

describe('the decision', () => {
  it('gives the push time against the deadline, and on time or late', () => {
    expect(pushLine(rBlock)).toBe(
      'Pushed 18:10 ET, Tue 30 Jun. The deadline was 09:00 ET, Wed 1 Jul. On time.',
    );
    const late = day2.decisions[2] as DecisionBlock;
    expect(pushLine(late)).toMatch(/ Late\.$/);
    expect(pushShort(late)).toBe('pushed 09:20 ET, Thu 2 Jul, late');
  });

  it("says that code built an arm's book from another arm's decision", () => {
    expect(pushShort(codeBlock)).toBe("from R's decision");
    expect(summaryParts(codeBlock, undefined).decision).toBe("from R's decision; 2 lines");
  });

  it('shows the net and the hedged side by side, with the book value', () => {
    const r = day1.results[0] as ResultBlock;
    expect(summaryParts(rBlock, r)).toEqual({
      decision: 'pushed 18:10 ET, Tue 30 Jun, on time; 1 open, 1 reject',
      result: 'net +30.0 bp, hedged +20.0 bp, book $1,003.00',
    });
    expect(summaryParts(undefined, undefined)).toEqual({
      decision: 'no decision in the record',
      result: null,
    });
  });

  it('names the weight of a code line', () => {
    expect(weightText(0.05)).toBe('5.0%');
    expect(weightText(0)).toBe('0, close');
    expect(weightText(null)).toBe('moves the exit');
  });
});

describe('the run', () => {
  it('gives the cost with the words on the subscription', () => {
    expect(runLine({ model_id: 'test-model', duration_s: 300.5, turns: 12, cost_usd: 1.25 })).toBe(
      `test-model, 5 min 1 s, 12 turns, $1.25 (${COST_NOTE}).`,
    );
    expect(COST_NOTE).toBe('API-equivalent; the runs are on a subscription');
  });

  it('shows a missing value as a dash', () => {
    expect(fmtDuration(null)).toBe('–');
    expect(fmtDuration(45)).toBe('45 s');
    expect(runLine({ model_id: null, duration_s: null, turns: null, cost_usd: null })).toBe(
      `–, –, –, – (${COST_NOTE}).`,
    );
  });
});

describe('what happened', () => {
  it('groups the fills by slot in the order of the menu, with the counts and sums', () => {
    const r = day2.results[0] as ResultBlock;
    const groups = slotGroups(r.fills, day2.slots);
    expect(groups.map((g) => g.slot)).toEqual(['10:30', '15:58']);
    expect(slotHeader(groups[0]!)).toBe('10:30 ET: 0 buys, 1 sell ($301.00)');
    expect(slotHeader(groups[1]!)).toBe('15:58 (at 12:58 ET): 1 buy ($250.00), 0 sells');
  });

  it('keeps a fill of a slot that the menu does not list', () => {
    const r = day1.results[0] as ResultBlock;
    const odd = { ...r.fills[0]!, slot_et: '11:00' };
    expect(slotGroups([odd], day1.slots)).toMatchObject([{ slot: '11:00', at: null }]);
  });

  it('says a miss in words, with a roll', () => {
    const m = (day2.results[1] as ResultBlock).misses[0]!;
    expect(missLine(m)).toBe('buy TRUS, at 15:58 ET');
    expect(missLine({ ...m, intent_slot_et: '10:30' })).toBe(
      'buy TRUS, ordered for 10:30 ET, last tried 15:58 ET',
    );
  });

  it("counts the critic's verdicts", () => {
    expect(
      verdictCounts([
        { symbol: 'A', verdict: 'veto', reason: 'x' },
        { symbol: 'B', verdict: 'keep', reason: null },
        { symbol: 'C', verdict: 'keep', reason: null },
      ]),
    ).toBe('2 keep, 1 veto');
  });
});
