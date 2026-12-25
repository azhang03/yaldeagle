import { describe, expect, it } from 'vitest';
import { checkYaldairUpload } from './check';
import type { Pc } from './contract';
import {
  makeDay,
  makeDayRow,
  makeLive,
  makePc,
  makeRoute,
  makeRow,
  makeTotals,
} from './test-fixture';

const NOW = Date.parse('2026-06-02T12:01:00Z');
const rule = (path: string, data: unknown): string | null => {
  const r = checkYaldairUpload(path, data, NOW);
  return r.ok ? null : r.rule;
};
const LIVE = 'yaldair/live.json';
const DAY = 'yaldair/days/2026-06-02.json';
const ROUTE = 'yaldair/route.json';
const TOTALS = 'yaldair/totals.json';

describe('checkYaldairUpload', () => {
  it('passes one good file of each kind', () => {
    expect(rule(LIVE, makeLive())).toBeNull();
    expect(rule(DAY, makeDay('2026-06-02'))).toBeNull();
    expect(rule(ROUTE, makeRoute())).toBeNull();
    expect(rule(TOTALS, makeTotals())).toBeNull();
  });

  it('refuses a wrong path, schema, track, and time', () => {
    expect(rule('yaldair/now.json', makeLive())).toBe('path');
    expect(rule('live.json', makeLive())).toBe('path');
    expect(rule(LIVE, { ...makeLive(), schema: 2 })).toBe('schema');
    expect(rule(LIVE, { ...makeLive(), track: 'yaldawn' })).toBe('track');
    expect(rule(LIVE, { ...makeLive(), built_at: '2026-06-02 12:00' })).toBe('built-at');
  });

  it('names a key that the contract does not have, at each depth, before any other rule', () => {
    expect(rule(LIVE, { ...makeLive(), solved: 3 })).toBe('key:solved');
    const pc = { ...makePc('opus'), host: 'x', state: 'nonsense' };
    expect(rule(LIVE, { ...makeLive(), pcs: [makePc('sonnet'), pc] })).toBe('key:host');
    const row = { ...makeRow('2026-06-02T11:59:00Z', 'opus'), setup: 'b' };
    expect(rule(LIVE, { ...makeLive(), rows: [row] })).toBe('key:setup');
    const task = { ...makePc('opus').task, id: 'x-123' };
    const withTask = [makePc('sonnet'), { ...makePc('opus'), task }];
    expect(rule(LIVE, { ...makeLive(), pcs: withTask })).toBe('key:id');
    expect(rule(TOTALS, makeTotals({ items: [{ id: 'a', grade: 1 } as never] }))).toBe('key:grade');
  });

  it('names a key that is missing', () => {
    const { days_rev: _, ...rest } = makeLive();
    expect(rule(LIVE, rest)).toBe('missing:days_rev');
  });

  it('takes null for a missing value, also for a whole group', () => {
    const empty: Partial<Pc> = {
      looked_at: null,
      answered_at: null,
      since: null,
      task: null,
      step: null,
      runs: null,
      batch: null,
      projects: [],
      pace: null,
      week_limit: null,
      disk_size_gb: null,
      up_since: null,
      hour: null,
      copy: null,
      tuning: null,
    };
    const task = { n: null, of: null, project: null, wording: null, wordings: null };
    const pcs = [makePc('sonnet', empty), makePc('opus', { task })];
    expect(rule(LIVE, makeLive({ pcs, recording_since: null }))).toBeNull();
  });

  it('refuses a number that is not finite, negative, or not a share', () => {
    const cpu = (v: unknown) => [makeRow('2026-06-02T11:59:00Z', 'opus', { cpu: v as number })];
    expect(rule(LIVE, makeLive({ rows: cpu(1.01) }))).toBe('value:cpu');
    expect(rule(LIVE, makeLive({ rows: cpu(-0.1) }))).toBe('value:cpu');
    expect(rule(LIVE, makeLive({ rows: cpu('0.4') }))).toBe('value:cpu');
    expect(rule(LIVE, makeLive({ rows: cpu(Number.NaN) }))).toBe('value:cpu');
    expect(rule(LIVE, makeLive({ days_rev: 1.5 }))).toBe('value:days_rev');
  });

  it('refuses a day that does not exist', () => {
    expect(rule(LIVE, makeLive({ days: ['2026-02-31'] }))).toBe('value:days');
  });

  it('needs the two PCs, each one once', () => {
    expect(rule(LIVE, makeLive({ pcs: [makePc('opus')] }))).toBe('size:pcs');
    expect(rule(LIVE, makeLive({ pcs: [makePc('opus'), makePc('opus')] }))).toBe('pcs');
  });

  it('holds the size of the lists', () => {
    const row = makeRow('2026-06-02T11:59:00Z', 'opus');
    expect(rule(LIVE, makeLive({ rows: Array.from({ length: 71 }, () => row) }))).toBe('size:rows');
    const dayRow = makeDayRow('2026-06-02T11:50:00Z', 'opus');
    const rows = Array.from({ length: 301 }, () => dayRow);
    expect(rule(DAY, makeDay('2026-06-02', { rows }))).toBe('size:rows');
  });

  it('keeps the looks out of a day file, and a day file on its own date', () => {
    const events = [{ t: '2026-06-02T10:00:00Z', pc: 'opus', kind: 'look' }] as const;
    expect(rule(DAY, makeDay('2026-06-02', { events: [...events] }))).toBe('value:kind');
    expect(rule(DAY, makeDay('2026-06-01'))).toBe('day-date');
  });

  it('refuses a private or broken text wherever a text can stand', () => {
    const cases: [string, string][] = [
      ['See http://a.b', 'text:link'],
      ['ftp://a.b/c', 'text:link'],
      ['www.pots.io', 'text:link'],
      ['On 100.64.0.12 now', 'text:address'],
      ['me@home', 'text:address'],
      ['potbox.local is up', 'text:address'],
      ['potbox.tail1.ts.net', 'text:address'],
      ['/srv/pots', 'text:path'],
      ['in ~/pots', 'text:path'],
      ['C:\\pots', 'text:path'],
      ['pots/clay/red', 'text:path'],
      ['a\nb', 'text:chars'],
      ['a\u202eb', 'text:chars'],
      [`sk-${'A1'.repeat(12)}`, 'text:secret'],
      ['   ', 'text:length'],
      ['x'.repeat(141), 'text:length'],
    ];
    const stop = makeRoute().stops[0]!;
    for (const [note, want] of cases) {
      expect(rule(ROUTE, makeRoute({ stops: [{ ...stop, note }] })), note).toBe(want);
    }
    expect(
      rule(LIVE, makeLive({ pcs: [makePc('sonnet', { label: '10.0.0.1' }), makePc('opus')] })),
    ).toBe('text:address');
    expect(
      rule(TOTALS, makeTotals({ items: [{ id: 'a', label: 'a@b', value: 1, unit: null }] })),
    ).toBe('text:address');
  });

  it('passes the normal texts of a map', () => {
    const stop = makeRoute().stops[0]!;
    for (const note of [
      'Two new kilns, one long list each.',
      '1,531 pots at 09:30:15, a first.',
      'Red/blue glaze: 70% done.',
      'Version 2.1 & the "big" one.',
    ]) {
      expect(rule(ROUTE, makeRoute({ stops: [{ ...stop, note }] })), note).toBeNull();
    }
  });
});
