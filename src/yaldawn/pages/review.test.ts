// Tests of the text builders of the weekly review. They run in Node with the made-up fixture.
import { describe, expect, it } from 'vitest';
import { FIXTURE } from '../data/test-fixture';
import {
  entryTime,
  groupCounts,
  horizonText,
  returnKeys,
  returnLabel,
  REVIEW_LINES,
} from './review';

describe('the weekly review', () => {
  it('names a return column in words', () => {
    expect(returnLabel('hedged_return_1030_h1_bp')).toBe('10:30, 1 session, hedged');
    expect(returnLabel('raw_return_1558_h5_bp')).toBe('15:58, 5 sessions, raw');
    expect(returnLabel('new_key')).toBe('new_key');
  });

  it('puts raw and hedged side by side for each horizon', () => {
    expect(returnKeys('1558')).toEqual([
      'raw_return_1558_h1_bp',
      'hedged_return_1558_h1_bp',
      'raw_return_1558_h3_bp',
      'hedged_return_1558_h3_bp',
      'raw_return_1558_h5_bp',
      'hedged_return_1558_h5_bp',
    ]);
  });

  it('writes the entry time and the horizon', () => {
    expect(entryTime('1030')).toBe('10:30');
    expect(entryTime('10:30')).toBe('10:30');
    expect(horizonText(1)).toBe('1 session');
    expect(horizonText(3)).toBe('3 sessions');
  });

  it('counts the names of each group for the filter', () => {
    const counts = groupCounts(FIXTURE.review.names);
    expect(counts.reduce((s, c) => s + c.count, 0)).toBe(FIXTURE.review.names.length);
  });

  it('says what the review is in two lines', () => {
    expect(REVIEW_LINES).toHaveLength(2);
  });
});
