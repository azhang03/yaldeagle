// Tests of the text and the filter of page D, closed trades. They run in Node with the made-up
// fixture.
import { describe, expect, it } from 'vitest';
import { FIXTURE, S1, S2 } from '../data/test-fixture';
import {
  ALL_TRADES,
  countLine,
  endedByText,
  exitOptions,
  monthLabel,
  NO_EDGE,
  tradeMatches,
} from './trades';

const trades = FIXTURE.trades.trades;
const pick = (f: Partial<typeof ALL_TRADES>): string[] =>
  trades.filter((t) => tradeMatches(t, { ...ALL_TRADES, ...f })).map((t) => `${t.arm} ${t.symbol}`);

describe('what ended a trade', () => {
  it('uses the plain words of the feed reference', () => {
    expect(endedByText('planned_exit')).toBe('the written exit');
    expect(endedByText('late_exit')).toBe('the written exit, after a missed sale');
    expect(endedByText('close_action')).toBe('a close in the decision');
    expect(endedByText('close_line')).toBe("a close line from the arm's own rule");
    expect(endedByText('corporate_action:cash_merger')).toBe('a corporate action (cash merger)');
  });

  it('never finds a key of a plain object for an unknown word', () => {
    expect(endedByText('constructor')).toBe('constructor');
    expect(endedByText('toString')).toBe('toString');
    expect(endedByText('__proto__')).toBe('  proto  ');
  });

  it('is null when the ledger does not say', () => {
    expect(endedByText(null)).toBeNull();
  });
});

describe('the filter', () => {
  it('shows all trades with no filter', () => {
    expect(pick({})).toHaveLength(trades.length);
  });

  it('picks by arm', () => {
    expect(pick({ arm: 'R20' })).toEqual(['R20 BEAM']);
  });

  it('picks by part of the symbol, in any case', () => {
    expect(pick({ symbol: ' bea ' })).toEqual(['R BEAM', 'R20 BEAM']);
  });

  it('picks by edge class, and the trades with none', () => {
    expect(pick({ edge: 'reading' })).toEqual(['A-owl PILE']);
    expect(pick({ edge: NO_EDGE })).toEqual(['R20 BEAM']);
  });

  it('picks by the range of exit dates', () => {
    expect(pick({ from: S2 })).toHaveLength(3);
    expect(pick({ to: S1 })).toEqual([]);
    expect(pick({ arm: 'R', from: S1, to: S2 })).toEqual(['R BEAM']);
  });
});

describe('the count and the months', () => {
  it('counts the rows in view and names the months loaded', () => {
    expect(countLine(2, 3, ['2026-07'])).toBe('2 of 3 trades in view. Loaded: Jul 2026.');
    expect(countLine(1, 1, ['2026-07', '2026-06'])).toBe(
      '1 of 1 trade in view. Loaded: Jul 2026, Jun 2026.',
    );
  });

  it('writes a month in words', () => {
    expect(monthLabel('2026-11')).toBe('Nov 2026');
    expect(monthLabel('2027-01')).toBe('Jan 2027');
  });
});

describe('the exit range', () => {
  it('offers "Any" and each exit session once, oldest first', () => {
    expect(exitOptions(trades).map(([v]) => v)).toEqual(['', S2]);
    expect(exitOptions(trades)[0]).toEqual(['', 'Any']);
  });
});
