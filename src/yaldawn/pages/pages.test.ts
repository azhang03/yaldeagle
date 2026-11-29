// Tests of the text builders that carry a rule of the record, and of the pure parts of the
// chart and table kits. They run in Node with the made-up fixture, not the sample.
import { describe, expect, it } from 'vitest';
import type { LiveArm, Read } from '../data/contract';
import { BUILT_AT, FIXTURE } from '../data/test-fixture';
import { ARM_COLORS, armColor, binText, dateTicks, niceTicks, shortDate, tickText } from './chart';
import { feedTextKind, isSafeUrl, sessionYear, signClass, WITHHELD } from './dom';
import { dailyValue, decisionLine, navSeries, runningTotal, statusLines } from './overview';
import { randomLine } from './random';
import { FAIL_LINE, passRule, readLines, readResult, signWords } from './read';
import { footerText, staleText } from './shell';
import { compareValues } from './table';

const HOUR = 3600e3;
const live = FIXTURE.live;

describe('the footer', () => {
  it('says paper money, the feed time in ET, and the age', () => {
    const built = Date.parse(BUILT_AT);
    expect(footerText(BUILT_AT, built + 3 * HOUR)).toBe(
      'Paper money. Feed updated 05:00 ET, Fri 3 Jul, 3 h ago.',
    );
  });

  it('says so when the feed gives no time', () => {
    expect(footerText(null, 0)).toMatch(/^Paper money\. /);
  });

  it('has a stale mark only when the model says stale', () => {
    expect(staleText({ stale: false, session: '2026-07-06' })).toBeNull();
    expect(staleText({ stale: true, session: '2026-07-06' })).toBe(
      'The feed is behind: the session of Mon 6 Jul is not settled here yet.',
    );
    expect(staleText({ stale: true, session: null })).toMatch(/^The feed is behind: /);
  });
});

describe('the status line', () => {
  it('names the last settled and the next session', () => {
    const s = statusLines(live);
    expect(s.settled).toBe(`Last settled session: ${sessionYear(live.last_settled_session)}.`);
    expect(s.next).toBe(`Next session: ${sessionYear(live.next_session)}.`);
  });

  it('keeps the arms in the feed order', () => {
    expect(statusLines(live).decisions.map((d) => d.arm)).toEqual(live.arms.map((a) => a.arm));
  });

  it('says pushed, on time or late, and from whose decision', () => {
    const base = live.arms[0] as LiveArm;
    const nd = {
      session: '2026-07-06',
      decision_arm: base.arm,
      pushed: true,
      pushed_at: '2026-07-02T21:30:00Z',
      deadline: '2026-07-06T13:00:00Z',
      on_time: true,
    };
    expect(decisionLine({ ...base, next_decision: nd }).text).toBe(
      'pushed 17:30 ET, Thu 2 Jul, on time',
    );
    expect(decisionLine({ ...base, next_decision: { ...nd, on_time: false } })).toMatchObject({
      text: 'pushed 17:30 ET, Thu 2 Jul, late',
      late: true,
    });
    expect(
      decisionLine({ ...base, arm: 'R20', next_decision: { ...nd, decision_arm: 'R' } }).text,
    ).toMatch(/^From R's decision: pushed/);
    expect(
      decisionLine({
        ...base,
        next_decision: { ...nd, pushed: false, pushed_at: null, on_time: null },
      }),
    ).toMatchObject({ text: 'not pushed yet', late: null });
  });
});

describe('the read', () => {
  it('gives R against the next read and the sign of R20 net', () => {
    const read = {
      ...live.read,
      scored_days: 10,
      next_read_day: 20,
      next_read_date: '2026-12-11',
      days_to_next_read: 10,
      t: -1.7718,
      next_threshold: 2.54,
      cash_check_net_usd: -27.71,
      cash_check_net_return: -0.02770874,
    };
    const l = readLines(read);
    expect(l.days).toBe('R has 10 of the 20 scored days of the next read.');
    expect(l.next).toBe('The next read is on Fri 11 Dec 2026, at day 20: 10 days to go.');
    expect(l.t).toBe("R's t is \u22121.77. The read needs 2.54 or more.");
    expect(l.cash).toBe(
      `${read.cash_check_arm}'s net is \u2212$27.71 (\u2212277.1 bp): below zero.`,
    );
  });

  it('shows a dash for a null and says when no read is to come', () => {
    const l = readLines({
      ...live.read,
      t: null,
      next_read_day: null,
      next_read_date: null,
      next_threshold: null,
      cash_check_net_usd: null,
      cash_check_net_return: null,
    });
    expect(l.t).toBe("R's t is \u2013.");
    expect(l.next).toBe('No read is to come.');
    expect(l.cash).toMatch(/not in the record\.$/);
  });

  it('takes the verdict only from the feed', () => {
    const r: Read = {
      day: 20,
      date: '2026-12-11',
      threshold: 2.54,
      r_t: null,
      r20_net: null,
      passed: null,
    };
    expect(readResult(r)).toBeNull();
    expect(readResult({ ...r, r_t: 3, r20_net: 0.01, passed: true })).toBe('Passed');
    expect(readResult({ ...r, r_t: 3, r20_net: -0.01, passed: false })).toBe('Not proved yet');
    expect(readResult({ ...r, r_t: 3, passed: null })).toBe('No result in the feed');
    // A big t with no word from the feed is still no pass.
    expect(readResult({ ...r, r_t: 9, r20_net: 0.5, passed: null })).not.toBe('Passed');
  });

  it('builds the pass rule from the feed thresholds', () => {
    const [one, two] = passRule(FIXTURE.live.reads);
    for (const r of FIXTURE.live.reads) expect(one).toContain(`at day ${r.day}`);
    expect(two).toBe("R20's net profit over the same days is above zero.");
    expect(FAIL_LINE).toBe('A read that fails means not proved yet. No arm stops.');
    expect(signWords(0)).toBe('at zero');
  });
});

describe('the link rule and feed text', () => {
  it('allows only http and https links', () => {
    expect(isSafeUrl('https://example.com/a')).toBe(true);
    expect(isSafeUrl('http://example.com')).toBe(true);
    expect(isSafeUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeUrl('data:text/html,hi')).toBe(false);
    expect(isSafeUrl('//example.com')).toBe(false);
    expect(isSafeUrl(' https://example.com')).toBe(false);
    expect(isSafeUrl('https://exa mple.com')).toBe(false);
    expect(isSafeUrl(null)).toBe(false);
  });

  it('marks missing and withheld texts', () => {
    expect(feedTextKind(null)).toBe('missing');
    expect(feedTextKind('  ')).toBe('missing');
    expect(feedTextKind(WITHHELD)).toBe('withheld');
    expect(feedTextKind('<b>a</b>')).toBe('text');
  });

  it('colours a sign, not a verdict', () => {
    expect(signClass(1)).toBe('yd-pos');
    expect(signClass(-1)).toBe('yd-neg');
    expect(signClass(0)).toBe('');
    expect(signClass(null)).toBe('');
  });
});

describe('the series of the overview', () => {
  const sessions = ['2026-07-01', '2026-07-02', '2026-07-06'];
  const day = (session: string, hedged: number | null, net: number | null, nav: number | null) => ({
    ...FIXTURE.arms.R!.days[0]!,
    session,
    hedged_return: hedged,
    net_return: net,
    bench_universe: 0.001,
    bench_spy: null,
    nav,
  });

  it('starts a line on the first day and sums the days that have a value', () => {
    const days = [day('2026-07-02', 0.001, 0.002, 1001), day('2026-07-06', null, 0.001, 1002)];
    expect(runningTotal(sessions, days, (d) => d.hedged_return)).toEqual([null, 10, null]);
    const net = runningTotal(sessions, days, (d) => d.net_return);
    expect(net[0]).toBeNull();
    expect(net[1]).toBeCloseTo(20);
    expect(net[2]).toBeCloseTo(30);
  });

  it('takes net less a benchmark only when both are in the feed', () => {
    const d = day('2026-07-02', 0.001, 0.003, 1001);
    expect(dailyValue(d, 'universe')).toBeCloseTo(0.002);
    expect(dailyValue(d, 'spy')).toBeNull();
  });

  it('gives the change of the book value since a session', () => {
    const days = [
      day('2026-07-01', 0, 0, 1000),
      day('2026-07-02', 0, 0, 990),
      day('2026-07-06', 0, 0, 1005),
    ];
    expect(navSeries(sessions, days, null)).toEqual([1000, 990, 1005]);
    expect(navSeries(sessions, days, '2026-07-02')).toEqual([null, 0, 15]);
    expect(navSeries(sessions, days.slice(1), '2026-07-01')).toEqual([null, null, null]);
  });

  it('writes the random line with the scored days', () => {
    const a = {
      ...live.arms[0]!,
      arm: 'R',
      c_rand_p: 0.968,
      scored_days: 10,
      through: '2026-07-02',
    };
    expect(randomLine(a)).toBe(
      '96.8% of the random books did as well as R or better, over 10 days, through Thu 2 Jul.',
    );
    expect(randomLine({ ...a, c_rand_p: null })).toBe('The feed has no share for R yet.');
  });
});

describe('the chart kit', () => {
  it('finds round ticks that hold the domain', () => {
    const a = niceTicks(-254.7, 73.6, 5);
    expect(a.step).toBe(100);
    expect(a.lo).toBe(-300);
    expect(a.hi).toBe(100);
    expect(a.ticks).toEqual([-300, -200, -100, 0, 100]);
    expect(niceTicks(0, 0).ticks.length).toBeGreaterThan(1);
    expect(niceTicks(0, 3, 5, true).step).toBe(1);
  });

  it('labels the first and the last session, with even steps between', () => {
    expect(dateTicks(1, 5)).toEqual([0]);
    expect(dateTicks(3, 8)).toEqual([0, 1, 2]);
    const t = dateTicks(250, 10);
    expect(t[0]).toBe(0);
    expect(t[t.length - 1]).toBe(249);
    expect(t.length).toBeLessThanOrEqual(10);
    expect(shortDate('2026-11-13')).toBe('13 Nov');
    expect(shortDate('2027-01-04', true)).toBe('4 Jan 2027');
  });

  it('writes ticks with a true minus sign', () => {
    expect(tickText(-300, 100)).toBe('\u2212300');
    expect(tickText(1000, 5, '$')).toBe('$1,000');
    expect(tickText(-0.5, 0.5)).toBe('\u22120.5');
    expect(tickText(0, 25)).toBe('0');
  });

  it('gives each arm one colour, and an unknown arm a steady colour', () => {
    expect(armColor('R')).toBe(ARM_COLORS.R);
    expect(armColor('A-weekend')).toBe(armColor('A-weekend'));
    expect(armColor('A-weekend')).toMatch(/^hsl\(/);
    expect(armColor('A-weekend')).not.toBe(armColor('A-owl'));
  });

  it('names the open bins of a histogram', () => {
    expect(binText({ low: null, high: -1500, count: 1 })).toBe('below \u22121,500 bp');
    expect(binText({ low: 1500, high: null, count: 1 })).toBe('1,500 bp or more');
    expect(binText({ low: -100, high: -50, count: 1 })).toBe('\u2212100 to \u221250 bp');
  });
});

describe('the table kit', () => {
  it('sorts null last in both directions', () => {
    const v = [3, null, 1];
    expect([...v].sort((a, b) => compareValues(a, b, 'asc'))).toEqual([1, 3, null]);
    expect([...v].sort((a, b) => compareValues(a, b, 'desc'))).toEqual([3, 1, null]);
    expect(compareValues('a', 'b', 'asc')).toBeLessThan(0);
  });
});
