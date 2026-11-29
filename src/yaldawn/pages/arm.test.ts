// Tests of the text and the sums of page B, one arm. They run in Node with the made-up fixture.
import { describe, expect, it } from 'vitest';
import type { ArmFile } from '../data/contract';
import { FIXTURE, S1, S2 } from '../data/test-fixture';
import {
  dayCost,
  hasScore,
  labelWords,
  meanSub,
  newestReview,
  NO_TEXT,
  noScoreLine,
  PART_LABELS,
  pickRange,
  sumParts,
} from './arm';

const R = FIXTURE.arms.R as ArmFile;
const OWL = FIXTURE.arms['A-owl'] as ArmFile;

/** The A-owl file before its first score: each score number is null. */
const UNSCORED: ArmFile = {
  ...OWL,
  through: null,
  scored_days: null,
  nav: null,
  nav_session: null,
  total_net_bp: null,
  total_hedged_bp: null,
  mean_bp: null,
  t: null,
  c_rand_p: null,
  hit_rate: null,
  mean_in_stocks: null,
  days: [],
};

const VERDICT = /\b(wins?|beats?|works?|best|ahead)\b/i;

describe('an arm with no score', () => {
  it('counts as unscored when the feed gives no scored day', () => {
    expect(hasScore(R)).toBe(true);
    expect(hasScore(UNSCORED)).toBe(false);
    expect(hasScore({ ...UNSCORED, scored_days: 0 })).toBe(false);
  });

  it('says so in place of the numbers, with its first scored day', () => {
    expect(noScoreLine(UNSCORED)).toBe(
      'This arm has no scored day yet. Its numbers come after its first scored day, Thu 2 Jul 2026.',
    );
    expect(noScoreLine({ ...UNSCORED, first_scored_day: null })).toBe(
      'This arm has no scored day yet. Its numbers come after its first scored day.',
    );
  });

  it('has the words for no text', () => {
    expect(OWL.text).toBeNull();
    expect(NO_TEXT).toBe('No text in the record for this arm yet.');
  });
});

describe('the numbers', () => {
  it('give each mean its days and its t', () => {
    expect(meanSub(10, -1.7718)).toBe('a day, over 10 days, t \u22121.77');
    expect(meanSub(1, null)).toBe('a day, over 1 day, t \u2013');
  });

  it('use no verdict word', () => {
    for (const s of [noScoreLine(UNSCORED), NO_TEXT, meanSub(2, 0.6)]) {
      expect(s).not.toMatch(VERDICT);
    }
  });
});

describe('where the net return came from', () => {
  it('has the 12 parts in the feed order, in two stages', () => {
    expect(PART_LABELS.map((p) => p.key)).toEqual([
      'fund_mkt',
      'fund_sector',
      'fund_size',
      'fund_mom',
      'fund_value',
      'xs_level',
      'xs_sector',
      'size',
      'size2',
      'mom',
      'rev',
      'vol',
    ]);
    expect(PART_LABELS.filter((p) => p.group).map((p) => p.key)).toEqual(['fund_mkt', 'xs_level']);
  });

  it('sums the parts and the rest to the net, in bp', () => {
    const s = sumParts(R.days, S1, S2);
    expect(s.days).toBe(2);
    expect(s.net).toBeCloseTo(20, 6);
    expect(s.rest).toBeCloseTo(15, 6);
    const parts = Object.values(s.parts).reduce((a, b) => a + b, 0);
    expect(parts + s.rest).toBeCloseTo(s.net, 6);
  });

  it('keeps to the picked range', () => {
    const s = sumParts(R.days, S2, S2);
    expect(s.days).toBe(1);
    expect(s.rest).toBeCloseTo(-5, 6);
    expect(s.net).toBeCloseTo(-10, 6);
  });

  it('leaves out a day with no parts', () => {
    const days = R.days.map((d) => (d.session === S1 ? { ...d, parts: null } : d));
    expect(sumParts(days, S1, S2).days).toBe(1);
  });
});

describe('the links and the labels', () => {
  it('find the newest weekly review of the arm', () => {
    expect(newestReview(FIXTURE.live, 'R')).toBe(S2);
    expect(newestReview(FIXTURE.live, 'R20')).toBeNull();
    expect(newestReview(null, 'R')).toBeNull();
  });

  it('write a label in plain words', () => {
    expect(labelWords('joined_sources')).toBe('joined sources');
    expect(labelWords(null)).toBe('none named');
  });
});

describe('the cost of a day', () => {
  const d = R.days[0] as ArmFile['days'][number];

  it('sums the spread and the fees', () => {
    expect(dayCost(d)).toBeCloseTo(1.75, 6);
  });

  it('is null when either part is missing, so a part never looks like the whole', () => {
    expect(dayCost({ ...d, cost_fees_bp: null })).toBeNull();
    expect(dayCost({ ...d, cost_spread_bp: null })).toBeNull();
  });
});

describe('the range picker', () => {
  it('puts the earlier session first, so the selects can show the range in use', () => {
    expect(pickRange(S1, S2)).toEqual([S1, S2]);
    expect(pickRange(S2, S1)).toEqual([S1, S2]);
    expect(pickRange(S2, S2)).toEqual([S2, S2]);
  });
});
