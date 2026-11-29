// Tests of the text and the sums of page E, arm against arm. They run in Node with the made-up
// fixture.
import { describe, expect, it } from 'vitest';
import { FIXTURE, S1, S2, S3 } from '../data/test-fixture';
import { fairLine, measureText, sharedTotal } from './compare';

const [r20, owl] = FIXTURE.compare.arms;

describe('arm against arm', () => {
  it('says in one line why this is the fair comparison', () => {
    expect(fairLine('R')).toBe(
      'Each test arm changes one thing about R. So the fair comparison is each arm against R, on the days that both have.',
    );
    expect(fairLine('R')).not.toMatch(/\b(wins?|beats?|works?|best|ahead)\b/i);
  });

  it('keeps the arms in the feed order', () => {
    expect(FIXTURE.compare.arms.map((a) => a.arm)).toEqual(['R20', 'A-owl']);
  });

  it('adds up the daily difference in bp, from the first shared day', () => {
    const sessions = [S1, S2, S3];
    const a = sharedTotal(sessions, r20?.days ?? [], (d) => d.difference);
    expect(a[0]).toBeCloseTo(-30, 6);
    expect(a[1]).toBeCloseTo(-29, 6);
    expect(a[2]).toBeNull();
    const b = sharedTotal(sessions, owl?.days ?? [], (d) => d.difference);
    expect(b[0]).toBeNull();
    expect(b[1]).toBeCloseTo(12, 6);
  });

  it('ends on the difference of the feed', () => {
    const t = sharedTotal([S1, S2], r20?.days ?? [], (d) => d.difference);
    expect(t[1]).toBeCloseTo(r20?.difference_bp ?? NaN, 6);
  });
});

describe('what each difference measures', () => {
  it('starts one short phrase lower case, to follow the frame', () => {
    expect(measureText('Web search.')).toBe('web search.');
    expect(measureText("A critic's verdicts.")).toBe("a critic's verdicts.");
  });

  it('keeps any other text as the feed wrote it', () => {
    expect(measureText('R20 holds the top names. It is built by code.')).toBe(
      'R20 holds the top names. It is built by code.',
    );
    expect(measureText("[withheld by the feed's check]")).toBe("[withheld by the feed's check]");
    expect(measureText(null)).toBeNull();
  });
});
