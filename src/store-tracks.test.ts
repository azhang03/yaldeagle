import { describe, expect, it } from 'vitest';
import { TRACKS, trackOf } from './store-tracks';

const PATHS = {
  yaldaq: ['live.json', 'scores.json', 'days/2026-11-01.json', 'reveals/env-0000aaaa.json'],
  yaldawn: [
    'yaldawn/live.json',
    'yaldawn/compare.json',
    'yaldawn/health.json',
    'yaldawn/arms/momentum.json',
    'yaldawn/days/2026-11-27.json',
    'yaldawn/reviews/2026-11-27.json',
    'yaldawn/trades/2026-11.json',
  ],
  yaldidi: ['yaldidi/now.json', 'yaldidi/board.json'],
  yaldair: [
    'yaldair/live.json',
    'yaldair/route.json',
    'yaldair/totals.json',
    'yaldair/days/2026-12-25.json',
  ],
};

describe('trackOf', () => {
  it('gives each path its track', () => {
    for (const [track, paths] of Object.entries(PATHS)) {
      for (const path of paths) expect(trackOf(path), path).toBe(track);
    }
  });

  it('gives no track to a path outside the store', () => {
    for (const path of [
      '',
      'now.json',
      'other.json',
      'yaldidi/live.json',
      'yaldidi/now.json/x',
      'yaldidi/board.json/x',
      'yaldidi/boards.json',
      'yaldidi/../live.json',
      'yaldawn/now.json',
      'yaldawn/yaldidi/now.json',
      'x/yaldidi/now.json',
      'YALDIDI/now.json',
      'yaldair/now.json',
      'yaldair/days/today.json',
      'yaldair/../live.json',
    ]) {
      expect(trackOf(path), path).toBeNull();
    }
  });
});

describe('TRACKS', () => {
  it('gives the paths of each track the secret of that track', () => {
    const secretOf = (path: string) => TRACKS[trackOf(path)!].secret;
    for (const path of PATHS.yaldaq) expect(secretOf(path), path).toBe('UPLOAD_TOKEN');
    for (const path of PATHS.yaldawn) expect(secretOf(path), path).toBe('UPLOAD_TOKEN');
    for (const path of PATHS.yaldidi) expect(secretOf(path), path).toBe('UPLOAD_TOKEN_YALDIDI');
    for (const path of PATHS.yaldair) expect(secretOf(path), path).toBe('UPLOAD_TOKEN_YALDAIR');
  });

  it('gives the Yaldidi and the YaldAir secret to one track each', () => {
    for (const [secret, track] of [
      ['UPLOAD_TOKEN_YALDIDI', 'yaldidi'],
      ['UPLOAD_TOKEN_YALDAIR', 'yaldair'],
    ]) {
      const withSecret = Object.entries(TRACKS)
        .filter(([, rules]) => rules.secret === secret)
        .map(([name]) => name);
      expect(withSecret).toEqual([track]);
    }
  });

  it('holds the stale rule for each track but yaldaq, so also for the board file', () => {
    expect(TRACKS.yaldaq.stale).toBe(false);
    expect(TRACKS.yaldawn.stale).toBe(true);
    expect(TRACKS.yaldidi.stale).toBe(true);
    expect(TRACKS.yaldair.stale).toBe(true);
    expect(trackOf('yaldidi/board.json')).toBe('yaldidi');
  });

  it('writes the checked JSON again only for yaldair, so a key written twice cannot hide', () => {
    const rewritten = Object.entries(TRACKS).filter(([, rules]) => rules.rewrite);
    expect(rewritten.map(([track]) => track)).toEqual(['yaldair']);
  });

  it('refuses a file of one track on the paths of each other track', () => {
    const now = Date.parse('2026-12-12T20:16:00Z');
    const built_at = '2026-12-12T20:15:00Z';
    const files = {
      yaldaq: { schema: 2 },
      yaldawn: { schema: 1, track: 'yaldawn', built_at },
      yaldidi: { schema: 1, track: 'yaldidi', built_at, state: 'awake', lines: [] },
      yaldair: { schema: 1, track: 'yaldair', built_at, as_of: null, items: [] },
    };
    const first = {
      yaldaq: 'scores.json',
      yaldawn: 'yaldawn/live.json',
      yaldidi: 'yaldidi/now.json',
      yaldair: 'yaldair/totals.json',
    };
    for (const [from, data] of Object.entries(files)) {
      for (const [to, path] of Object.entries(first)) {
        const { ok } = TRACKS[trackOf(path)!].check(path, data, now);
        expect(ok, `${from} file on ${path}`).toBe(from === to);
      }
    }
  });
});
