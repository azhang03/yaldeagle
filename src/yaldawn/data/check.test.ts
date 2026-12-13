import { describe, expect, it } from 'vitest';
import { checkYaldawnUpload, isStale } from './check';
import { YALDAWN_PATH, yaldawnCacheSeconds } from './feed-paths';

const NOW = Date.parse('2026-11-29T12:00:00Z');
const BUILT = '2026-11-29T11:59:00Z';

/** A small made-up file for each kind. It is not YALDAWN data. */
const FILES: Record<string, Record<string, unknown>> = {
  'yaldawn/live.json': { arms: [{ arm: 'momentum', pnl: 1.5 }] },
  'yaldawn/compare.json': { rows: [] },
  'yaldawn/health.json': { ok: true },
  'yaldawn/arms/momentum.json': { arm: 'momentum' },
  'yaldawn/days/2026-11-27.json': { session: '2026-11-27' },
  'yaldawn/reviews/2026-11-27.json': { session: '2026-11-27' },
  'yaldawn/trades/2026-11.json': { month: '2026-11' },
};

const file = (path: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({
  schema: 1,
  track: 'yaldawn',
  built_at: BUILT,
  ...FILES[path],
  ...extra,
});

const check = (path: string, data: unknown) => checkYaldawnUpload(path, data, NOW);
const refused = (rule: string) => ({ ok: false, rule });

describe('YALDAWN_PATH', () => {
  it('matches each file kind', () => {
    for (const path of Object.keys(FILES)) expect(YALDAWN_PATH.test(path), path).toBe(true);
    expect(YALDAWN_PATH.test(`yaldawn/arms/A${'b'.repeat(23)}.json`)).toBe(true);
  });

  it('refuses other paths', () => {
    for (const path of [
      'live.json',
      'yaldawn/other.json',
      'yaldawn/arms/1st.json',
      `yaldawn/arms/A${'b'.repeat(24)}.json`,
      'yaldawn/arms/a_b.json',
      'yaldawn/days/2026-11.json',
      'yaldawn/trades/2026-11-27.json',
      'yaldawn/../live.json',
      'yaldawn/live.json/x',
    ]) {
      expect(YALDAWN_PATH.test(path), path).toBe(false);
    }
  });
});

describe('checkYaldawnUpload', () => {
  it('accepts a file of each kind', () => {
    for (const path of Object.keys(FILES))
      expect(check(path, file(path)), path).toEqual({ ok: true });
  });

  it('accepts fields that it does not know, title, and url', () => {
    const data = file('yaldawn/live.json', {
      later: { deep: [1, null, { title: 'A title', url: 'https://example.com/a' }] },
    });
    expect(check('yaldawn/live.json', data)).toEqual({ ok: true });
  });

  it('refuses a path outside the YALDAWN files', () => {
    expect(check('live.json', file('yaldawn/live.json'))).toEqual(refused('path'));
    expect(check('yaldawn/x.json', file('yaldawn/live.json'))).toEqual(refused('path'));
  });

  it('refuses a top level that is not a plain object, or a schema other than 1', () => {
    expect(check('yaldawn/live.json', [file('yaldawn/live.json')])).toEqual(refused('schema'));
    expect(check('yaldawn/live.json', null)).toEqual(refused('schema'));
    expect(check('yaldawn/live.json', file('yaldawn/live.json', { schema: 2 }))).toEqual(
      refused('schema'),
    );
    expect(check('yaldawn/live.json', file('yaldawn/live.json', { schema: '1' }))).toEqual(
      refused('schema'),
    );
  });

  it('refuses a track other than yaldawn', () => {
    expect(check('yaldawn/live.json', file('yaldawn/live.json', { track: 'yaldaq' }))).toEqual(
      refused('track'),
    );
    const { track: _, ...noTrack } = file('yaldawn/live.json');
    expect(check('yaldawn/live.json', noTrack)).toEqual(refused('track'));
  });

  it('refuses a Yaldidi file on each YALDAWN path', () => {
    for (const path of Object.keys(FILES)) {
      expect(check(path, file(path, { track: 'yaldidi' })), path).toEqual(refused('track'));
    }
    const now = { schema: 1, track: 'yaldidi', built_at: BUILT, state: 'awake', lines: [] };
    expect(check('yaldawn/live.json', now)).toEqual(refused('track'));
    expect(check('yaldidi/now.json', now)).toEqual(refused('path'));
  });

  it('refuses a built_at that is not an ISO time in UTC', () => {
    for (const built_at of [
      undefined,
      5,
      '2026-11-29T11:59:00',
      '2026-11-29T11:59:00+01:00',
      'x',
    ]) {
      expect(
        check('yaldawn/live.json', file('yaldawn/live.json', { built_at })),
        String(built_at),
      ).toEqual(refused('built-at'));
    }
    expect(
      check(
        'yaldawn/live.json',
        file('yaldawn/live.json', { built_at: '2026-11-29T11:59:00.250Z' }),
      ),
    ).toEqual({ ok: true });
  });

  it('refuses an arm file whose arm differs from its path', () => {
    const path = 'yaldawn/arms/momentum.json';
    expect(check(path, file(path, { arm: 'carry' }))).toEqual(refused('name:arm'));
  });

  it('refuses a day or review file whose session differs from its path', () => {
    for (const path of ['yaldawn/days/2026-11-27.json', 'yaldawn/reviews/2026-11-27.json']) {
      expect(check(path, file(path, { session: '2026-11-26' })), path).toEqual(
        refused('name:session'),
      );
    }
  });

  it('refuses a trades file whose month differs from its path', () => {
    const path = 'yaldawn/trades/2026-11.json';
    expect(check(path, file(path, { month: '2026-10' }))).toEqual(refused('name:month'));
  });

  it('refuses a refused key at the top level', () => {
    expect(check('yaldawn/health.json', file('yaldawn/health.json', { token: 'x' }))).toEqual(
      refused('key:token'),
    );
  });

  it('refuses a nested refused key, also inside an array', () => {
    const data = file('yaldawn/live.json', {
      arms: [{ arm: 'momentum', last: { headline: 'Stocks rise' } }],
    });
    expect(check('yaldawn/live.json', data)).toEqual(refused('key:headline'));
    const ticker = file('yaldawn/compare.json', { rows: [[{ ticker: 'KX' }]] });
    expect(check('yaldawn/compare.json', ticker)).toEqual(refused('key:ticker'));
  });

  it('refuses a local file path in a text value', () => {
    for (const text of ['/Users/andrew/x.csv', 'see /home/runner/log', 'C:\\Users\\a\\x']) {
      expect(
        check('yaldawn/health.json', file('yaldawn/health.json', { note: text })),
        text,
      ).toEqual(refused('text:path'));
    }
  });

  it('accepts a Business Wire link with /home/ in it', () => {
    const url = 'https://www.businesswire.com/news/home/20261127005123/en/';
    expect(check('yaldawn/health.json', file('yaldawn/health.json', { url }))).toEqual({
      ok: true,
    });
  });

  it('refuses a Discord webhook link', () => {
    for (const note of [
      'https://discord.com/api/webhooks/1/abc',
      'https://discordapp.com/api/webhooks/1/abc',
    ]) {
      expect(check('yaldawn/health.json', file('yaldawn/health.json', { note })), note).toEqual(
        refused('text:webhook'),
      );
    }
  });

  it('refuses a key or a bearer token in a text value', () => {
    for (const note of [
      `key sk-${'a1'.repeat(10)}`,
      `sk-ant-${'a'.repeat(30)}B`,
      `ghp_${'A1'.repeat(10)}`,
      `github_pat_${'x'.repeat(30)}9`,
      `Bearer ${'abc.DEF-1'.repeat(3)}`,
    ]) {
      expect(check('yaldawn/health.json', file('yaldawn/health.json', { note })), note).toEqual(
        refused('text:secret'),
      );
    }
  });

  it('accepts risk-adjusted, short keys, and a link slug that starts like a key', () => {
    for (const note of [
      'risk-adjusted return',
      `sk-${'a1'.repeat(9)}a`,
      'Bearer short',
      'https://example.com/sk-hynix-reports-record-quarterly-profit/',
    ]) {
      expect(check('yaldawn/health.json', file('yaldawn/health.json', { note })), note).toEqual({
        ok: true,
      });
    }
  });

  it('finds refused text inside arrays', () => {
    const data = file('yaldawn/live.json', { notes: ['ok', ['/Users/a/b']] });
    expect(check('yaldawn/live.json', data)).toEqual(refused('text:path'));
  });

  it('gives the first rule that fails', () => {
    const path = 'yaldawn/arms/momentum.json';
    expect(check(path, file(path, { track: 'x', built_at: 'x' }))).toEqual(refused('track'));
    expect(check(path, file(path, { arm: 'x', token: 'x' }))).toEqual(refused('name:arm'));
    expect(check(path, file(path, { token: 'x', note: '/Users/a/' }))).toEqual(
      refused('key:token'),
    );
    expect(check(path, file(path, { a: `sk-${'a1'.repeat(10)}`, b: '/Users/a/' }))).toEqual(
      refused('text:path'),
    );
  });
});

describe('isStale', () => {
  it('is true only when the stored built_at is later', () => {
    expect(isStale('2026-11-29T12:00:00Z', '2026-11-29T11:59:00Z')).toBe(true);
    expect(isStale('2026-11-29T12:00:00Z', '2026-11-29T12:00:00Z')).toBe(false);
    expect(isStale('2026-11-29T12:00:00Z', '2026-11-29T12:00:00.001Z')).toBe(false);
    expect(isStale(undefined, '2026-11-29T12:00:00Z')).toBe(false);
  });
});

describe('yaldawnCacheSeconds', () => {
  it('gives 60 for live and 300 for the undated files', () => {
    expect(yaldawnCacheSeconds('yaldawn/live.json', NOW)).toBe(60);
    expect(yaldawnCacheSeconds('yaldawn/compare.json', NOW)).toBe(300);
    expect(yaldawnCacheSeconds('yaldawn/health.json', NOW)).toBe(300);
    expect(yaldawnCacheSeconds('yaldawn/arms/momentum.json', NOW)).toBe(300);
  });

  it('gives 86400 to a day or review file from 7 days after its date ends', () => {
    // 2026-11-21 ends at 2026-11-22T00:00Z. Seven days later is 2026-11-29T00:00Z.
    const edge = Date.parse('2026-11-29T00:00:00Z');
    for (const path of ['yaldawn/days/2026-11-21.json', 'yaldawn/reviews/2026-11-21.json']) {
      expect(yaldawnCacheSeconds(path, edge - 1), path).toBe(300);
      expect(yaldawnCacheSeconds(path, edge), path).toBe(86400);
    }
  });

  it('gives 86400 to a trades file from 7 days after its month ends', () => {
    // November ends at 2026-12-01T00:00Z. December ends at 2027-01-01T00:00Z.
    const nov = Date.parse('2026-12-08T00:00:00Z');
    expect(yaldawnCacheSeconds('yaldawn/trades/2026-11.json', nov - 1)).toBe(300);
    expect(yaldawnCacheSeconds('yaldawn/trades/2026-11.json', nov)).toBe(86400);
    const dec = Date.parse('2027-01-08T00:00:00Z');
    expect(yaldawnCacheSeconds('yaldawn/trades/2026-12.json', dec - 1)).toBe(300);
    expect(yaldawnCacheSeconds('yaldawn/trades/2026-12.json', dec)).toBe(86400);
  });
});
