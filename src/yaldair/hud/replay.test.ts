import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DayFile } from '../data/contract';
import { buildModel } from '../data/model';
import { makeDay, makeDayRow, makeLive, makeRow } from '../data/test-fixture';
import { dayStart, daysFrom, pieces, utcDays } from './replay';

// The wall clock of the page reads the address, and a test has none.
vi.mock('../now', () => ({ wallNow: () => 0 }));

const at = (iso: string): number => Date.parse(iso);
afterEach(() => vi.unstubAllEnvs());

describe('the days of the visitor', () => {
  it('covers the two UTC days that one local day touches', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    const from = dayStart(at('2026-06-02T05:00:00Z'));
    expect(from).toBe(at('2026-06-01T07:00:00Z'));
    expect(utcDays(from, dayStart(from, 1))).toEqual(['2026-06-01', '2026-06-02']);
  });

  it('counts a day of 25 hours as one day', () => {
    vi.stubEnv('TZ', 'America/Los_Angeles');
    const days = daysFrom(at('2026-10-31T19:00:00Z'), at('2026-11-02T19:00:00Z'));
    expect(days.map((d) => new Date(d).getDate())).toEqual([31, 1, 2]);
    expect((days[2] ?? 0) - (days[1] ?? 0)).toBe(25 * 3600e3);
  });

  it('needs one file when the visitor lives on UTC', () => {
    vi.stubEnv('TZ', 'UTC');
    const from = dayStart(at('2026-06-02T05:00:00Z'));
    expect(utcDays(from, dayStart(from, 1))).toEqual(['2026-06-02']);
  });
});

describe('pieces', () => {
  const day = (date: string): [string, DayFile] => [
    date,
    makeDay(date, {
      rows: [
        makeDayRow(`${date}T00:00:00Z`, 'sonnet', { state: 'building' }),
        makeDayRow(`${date}T00:10:00Z`, 'sonnet', { state: 'building' }),
        makeDayRow(`${date}T23:50:00Z`, 'sonnet', { state: 'building' }),
      ],
    }),
  ];
  const model = (days: [string, DayFile][]) =>
    buildModel({
      live: makeLive({
        days: ['2026-06-01', '2026-06-02'],
        recording_since: '2026-06-01T00:00:00Z',
        rows: [makeRow('2026-06-02T11:59:00Z', 'sonnet')],
      }),
      days: new Map(days),
      route: null,
      totals: null,
      hourBefore: new Map(),
    });
  const from = at('2026-06-01T23:50:00Z');
  const to = at('2026-06-02T00:30:00Z');

  it('joins the states over the border of two UTC days and keeps a hole a hole', () => {
    const m = model([day('2026-06-01'), day('2026-06-02')]);
    expect(pieces(m, 'sonnet', from, to)).toEqual([
      { from, to: at('2026-06-02T00:20:00Z'), state: 'building' },
      { from: at('2026-06-02T00:20:00Z'), to, state: null },
    ]);
  });

  it('does not call a day a hole before its file is here', () => {
    const m = model([day('2026-06-02')]);
    expect(pieces(m, 'sonnet', from, to)[0]).toEqual({
      from,
      to: at('2026-06-02T00:00:00Z'),
      state: 'unloaded',
    });
  });

  it('has no record before the start, and nothing after the last news', () => {
    const m = model([]);
    expect(pieces(m, 'sonnet', at('2026-05-31T12:00:00Z'), at('2026-05-31T13:00:00Z'))).toEqual([
      { from: at('2026-05-31T12:00:00Z'), to: at('2026-05-31T13:00:00Z'), state: null },
    ]);
    expect(pieces(m, 'sonnet', at('2026-06-02T13:00:00Z'), at('2026-06-02T14:00:00Z'))).toEqual([]);
  });
});
