import { describe, expect, it } from 'vitest';
import {
  DASH,
  MINUS,
  fmtAge,
  fmtBp,
  fmtDays,
  fmtET,
  fmtETDay,
  fmtFracBp,
  fmtPct,
  fmtPrice,
  fmtSession,
  fmtShare,
  fmtT,
  fmtUsd,
} from './format';

describe('number formats', () => {
  it('writes bp with a true minus and a plus', () => {
    expect(fmtBp(-25.47)).toBe(`${MINUS}25.5 bp`);
    expect(fmtBp(12)).toBe('+12.0 bp');
    expect(fmtBp(0)).toBe('0.0 bp');
    expect(fmtBp(-0.04)).toBe('0.0 bp');
    expect(fmtBp(-254.74, 2)).toBe(`${MINUS}254.74 bp`);
  });

  it('writes a fraction return as bp or as a percent', () => {
    expect(fmtFracBp(0.0067)).toBe('+67.0 bp');
    expect(fmtFracBp(-0.0012)).toBe(`${MINUS}12.0 bp`);
    expect(fmtPct(0.0067)).toBe('+0.67%');
    expect(fmtPct(-0.001)).toBe(`${MINUS}0.10%`);
  });

  it('writes a share with no plus', () => {
    expect(fmtShare(0.968)).toBe('96.8%');
    expect(fmtShare(0)).toBe('0.0%');
  });

  it('writes money', () => {
    expect(fmtUsd(954.56)).toBe('$954.56');
    expect(fmtUsd(1000)).toBe('$1,000.00');
    expect(fmtUsd(-4.2)).toBe(`${MINUS}$4.20`);
    expect(fmtUsd(4.2, { signed: true })).toBe('+$4.20');
    expect(fmtUsd(-45.44, { signed: true })).toBe(`${MINUS}$45.44`);
    expect(fmtUsd(12.3456, { digits: 4 })).toBe('$12.3456');
  });

  it('writes a t and a count of days', () => {
    expect(fmtT(-1.7718)).toBe(`${MINUS}1.77`);
    expect(fmtT(0.7038)).toBe('0.70');
    expect(fmtDays(10)).toBe('10 days');
    expect(fmtDays(1)).toBe('1 day');
    expect(fmtDays(0)).toBe('0 days');
  });

  it('writes a dash for a missing value, never zero', () => {
    expect(fmtBp(null)).toBe(DASH);
    expect(fmtFracBp(null)).toBe(DASH);
    expect(fmtPct(null)).toBe(DASH);
    expect(fmtShare(null)).toBe(DASH);
    expect(fmtUsd(null)).toBe(DASH);
    expect(fmtT(null)).toBe(DASH);
    expect(fmtDays(null)).toBe(DASH);
    expect(fmtSession(null)).toBe(DASH);
  });
});

describe('time formats', () => {
  it('writes New York time in winter (UTC-5)', () => {
    const t = Date.parse('2026-11-27T15:30:00Z');
    expect(fmtET(t)).toBe('10:30 ET');
    expect(fmtETDay(t)).toBe('Fri 27 Nov');
  });

  it('writes New York time in summer (UTC-4)', () => {
    const t = Date.parse('2026-07-01T14:30:00Z');
    expect(fmtET(t)).toBe('10:30 ET');
    expect(fmtETDay(t)).toBe('Wed 1 Jul');
  });

  it('takes the New York day, not the UTC day', () => {
    const t = Date.parse('2026-11-28T02:00:00Z');
    expect(fmtET(t)).toBe('21:00 ET');
    expect(fmtETDay(t)).toBe('Fri 27 Nov');
  });

  it('writes midnight as 00:00', () => {
    expect(fmtET(Date.parse('2026-11-28T05:00:00Z'))).toBe('00:00 ET');
  });

  it('writes a session date with no zone math', () => {
    expect(fmtSession('2026-11-27')).toBe('Fri 27 Nov');
    expect(fmtSession('2026-03-08')).toBe('Sun 8 Mar');
  });

  it('writes the age of the feed', () => {
    expect(fmtAge(20e3)).toBe('just now');
    expect(fmtAge(12 * 60e3)).toBe('12 min ago');
    expect(fmtAge(3 * 3600e3 + 59 * 60e3)).toBe('3 h ago');
    expect(fmtAge(47 * 3600e3)).toBe('47 h ago');
    expect(fmtAge(2 * 864e5 + 1)).toBe('2 days ago');
  });
});

describe('rounding and values that are not finite', () => {
  it('rounds a tie at 5 on the decimal value', () => {
    expect(fmtBp(0.25)).toBe('+0.3 bp');
    expect(fmtBp(-0.25)).toBe(`${MINUS}0.3 bp`);
    expect(fmtFracBp(0.006705)).toBe('+67.1 bp');
    expect(fmtUsd(1.005)).toBe('$1.01');
    expect(fmtT(1.005)).toBe('1.01');
    expect(fmtShare(0.96875)).toBe('96.9%');
  });

  it('shows no sign on a value that rounds to zero', () => {
    expect(fmtBp(-0.04)).toBe('0.0 bp');
    expect(fmtBp(0.04)).toBe('0.0 bp');
    expect(fmtBp(-0)).toBe('0.0 bp');
    expect(fmtPct(-0.00001)).toBe('0.00%');
    expect(fmtUsd(-0.001, { signed: true })).toBe('$0.00');
    expect(fmtT(-0.001)).toBe('0.00');
  });

  it('gives a dash for a value that is not finite', () => {
    for (const x of [NaN, Infinity, -Infinity]) {
      expect(fmtBp(x)).toBe(DASH);
      expect(fmtFracBp(x)).toBe(DASH);
      expect(fmtPct(x)).toBe(DASH);
      expect(fmtShare(x)).toBe(DASH);
      expect(fmtUsd(x)).toBe(DASH);
      expect(fmtT(x)).toBe(DASH);
      expect(fmtDays(x)).toBe(DASH);
      expect(fmtET(x)).toBe(DASH);
      expect(fmtETDay(x)).toBe(DASH);
      expect(fmtAge(x)).toBe(DASH);
    }
  });
});

describe('thousands and prices', () => {
  it('groups thousands in bp and money', () => {
    expect(fmtBp(1035.12)).toBe('+1,035.1 bp');
    expect(fmtBp(-12345.678, 2)).toBe(`${MINUS}12,345.68 bp`);
    expect(fmtFracBp(0.1035)).toBe('+1,035.0 bp');
    expect(fmtUsd(1010.17)).toBe('$1,010.17');
    expect(fmtUsd(-1234567.891, { signed: true })).toBe(`${MINUS}$1,234,567.89`);
  });

  it('writes a price with the feed digits less the trailing zeros', () => {
    expect(fmtPrice(233.42)).toBe('$233.42');
    expect(fmtPrice(233.4)).toBe('$233.40');
    expect(fmtPrice(12.3456)).toBe('$12.3456');
    expect(fmtPrice(12.345)).toBe('$12.345');
    expect(fmtPrice(1233.5)).toBe('$1,233.50');
    expect(fmtPrice(100)).toBe('$100.00');
    expect(fmtPrice(null)).toBe(DASH);
    expect(fmtPrice(NaN)).toBe(DASH);
  });
});
