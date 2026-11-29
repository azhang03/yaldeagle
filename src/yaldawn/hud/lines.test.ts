// Tests of the HUD's record texts: the read card, the status line with the stale mark, the
// menu, the tag fact, and the URL option. They use the made-up fixture.
import { describe, expect, it } from 'vitest';
import { prepare } from '../data/model';
import { BUILT_AT, FIXTURE, S2, S3 } from '../data/test-fixture';
import { LANDMARKS } from '../scene/set';
import {
  EMPTY_LINE,
  LANDMARK_TAGS,
  MENU_NEWEST,
  OFFLINE_LINE,
  WAITING_LINE,
  menuGroups,
  noRecordCard,
  parsePage,
  readCard,
  REPLAY_LINE,
  sessionLine,
  statusCard,
  tagFact,
} from './lines';

const live = FIXTURE.live;
const HOUR = 3600e3;
const NOT_STALE = { stale: false, session: null };

describe('noRecordCard', () => {
  it('says what the feed has when nothing is in memory', () => {
    expect(noRecordCard('connecting').lines).toEqual([WAITING_LINE]);
    expect(noRecordCard('empty').lines).toEqual([EMPTY_LINE]);
    expect(noRecordCard('offline').lines).toEqual([OFFLINE_LINE]);
    expect(noRecordCard('empty').opens).toBe(false);
  });
});

describe('readCard', () => {
  it('gives two lines: days and t against the threshold, then the net with its hedged total', () => {
    const c = readCard(live, null);
    expect(c.opens).toBe(true);
    expect(c.lines).toEqual([
      'R: 2 of 20 scored days. t 0.60, the read needs 1.50.',
      'R20 net \u2212$1.00, hedged \u221214.0 bp: below zero. Next read Wed 29 Jul.',
    ]);
  });

  it('reads the scene at the clock time when there is one', () => {
    const p = prepare({ live, arms: FIXTURE.arms, session: S3, days: Object.values(FIXTURE.days) });
    const sc = p.sceneAt(Date.parse(BUILT_AT));
    const c = readCard(live, sc);
    expect(c.lines[0]).toBe(
      `R: ${sc.read.scored_days} of 20 scored days. t ${sc.read.t === null ? '\u2013' : sc.read.t.toFixed(2).replace('-', '\u2212')}, the read needs 1.50.`,
    );
    expect(c.lines[1]).toMatch(/^R20 net .+, hedged .+ bp: (below|above|at) zero\. Next read /);
  });

  it('does not repeat the time of a replay', () => {
    expect(REPLAY_LINE).toBe('Replay: the numbers are as of the time in the bar below.');
  });
});

describe('sessionLine', () => {
  it('follows the state of the newest session in the bar picker words', () => {
    expect(sessionLine('2026-11-30', 'next', 7, 7)).toBe(
      'Mon 30 Nov is next: 7 of 7 decisions are in.',
    );
    expect(sessionLine('2026-11-30', 'open', 7, 7)).toBe(
      'Mon 30 Nov is open: the results come with the settle.',
    );
    expect(sessionLine('2026-11-30', 'closed, not settled', 7, 7)).toBe(
      'Mon 30 Nov is closed and not settled yet.',
    );
    expect(sessionLine('2026-11-30', '', 1, 1)).toBe('Mon 30 Nov is next: 1 of 1 decision is in.');
  });
});

describe('statusCard', () => {
  it('names the sessions, the decisions in, and the feed time in ET with its age', () => {
    const c = statusCard(live, 'ok', NOT_STALE, Date.parse(BUILT_AT) + 3 * HOUR, { word: 'next' });
    expect(c.sessions).toBe('Settled to Thu 2 Jul. Mon 6 Jul is next: 2 of 3 decisions are in.');
    expect(c.feed).toBe('Feed updated 05:00 ET, Fri 3 Jul, 3 h ago.');
    expect(c.stale).toBeNull();
  });

  it('counts the decisions of the clock time when given', () => {
    const c = statusCard(live, 'ok', NOT_STALE, Date.parse(BUILT_AT), { sealed: 0 });
    expect(c.sessions).toContain('0 of 3 decisions are in');
  });

  it('says when the newest session is open or closed', () => {
    const open = statusCard(live, 'ok', NOT_STALE, Date.parse(BUILT_AT), { word: 'open' });
    expect(open.sessions).toBe(
      'Settled to Thu 2 Jul. Mon 6 Jul is open: the results come with the settle.',
    );
    const shut = statusCard(live, 'ok', NOT_STALE, Date.parse(BUILT_AT), {
      word: 'closed, not settled',
    });
    expect(shut.sessions).toBe('Settled to Thu 2 Jul. Mon 6 Jul is closed and not settled yet.');
  });

  it('hides the sessions in a replay and keeps the feed time', () => {
    const c = statusCard(live, 'ok', NOT_STALE, Date.parse(BUILT_AT), { replay: true });
    expect(c.sessions).toBeNull();
    expect(c.feed).toContain('Feed updated');
  });

  it('carries the stale mark and the offline note', () => {
    const stale = statusCard(live, 'ok', { stale: true, session: S2 }, Date.parse(BUILT_AT));
    expect(stale.stale).toBe(
      'The feed is behind: the session of Thu 2 Jul is not settled here yet.',
    );
    const off = statusCard(live, 'offline', NOT_STALE, Date.parse(BUILT_AT));
    expect(off.stale).toBe(
      'The feed could not be reached. These numbers are from the last update.',
    );
  });
});

describe('menuGroups', () => {
  it('shows only About with no record', () => {
    const g = menuGroups(null, () => null);
    expect(g.flatMap((x) => x.items.map((i) => i.target.page))).toEqual(['about']);
  });

  it('lists each document, with the arms in the feed order and the newest session first', () => {
    const g = menuGroups(live, (arm) => (arm === 'R' ? 'Pythia' : null));
    const pages = g.flatMap((x) => x.items.map((i) => i.target.page));
    for (const p of [
      'overview',
      'read',
      'random',
      'arm',
      'session',
      'trades',
      'compare',
      'review',
      'health',
      'about',
    ])
      expect(pages).toContain(p);
    const arms = g.find((x) => x.title === 'The arms')!.items;
    expect(arms.map((i) => i.target.arm)).toEqual(live.arms.map((a) => a.arm));
    expect(arms[0]!.sub).toBe('Pythia');
    const sessions = g.find((x) => x.title === 'Sessions')!.items;
    expect(sessions[0]!.target.session).toBe(S3);
  });

  it('puts older sessions behind "Older"', () => {
    const many = Array.from({ length: MENU_NEWEST + 3 }, (_, i) => ({
      session: `2026-08-${String(i + 10).padStart(2, '0')}`,
      decided: true,
      settled: true,
      day_file: true,
    }));
    const g = menuGroups({ ...live, sessions: many }, () => null);
    const s = g.find((x) => x.title === 'Sessions')!;
    expect(s.items).toHaveLength(MENU_NEWEST);
    expect(s.more).toHaveLength(3);
  });
});

describe('tagFact and parsePage', () => {
  it('gives the hedged total of a tag', () => {
    expect(tagFact(-254.74)).toBe('hedged \u2212254.7 bp');
    expect(tagFact(null)).toBeNull();
  });

  it('reads each page id of ?page=', () => {
    expect(parsePage('arm:R')).toEqual({ page: 'arm', arm: 'R' });
    expect(parsePage('session:2026-11-27')).toEqual({ page: 'session', session: '2026-11-27' });
    expect(parsePage('review:2026-11-27')).toEqual({ page: 'review', session: '2026-11-27' });
    expect(parsePage('about')).toEqual({ page: 'about' });
    expect(parsePage('session:x')).toBeNull();
    expect(parsePage('nope')).toBeNull();
    expect(parsePage(null)).toBeNull();
  });
});

describe('LANDMARK_TAGS', () => {
  it('names each landmark and what it opens, as the tags of Themis and Tyche do', () => {
    expect(Object.keys(LANDMARK_TAGS).sort()).toEqual([...LANDMARKS].sort());
    expect(LANDMARK_TAGS.treasury).toEqual({ name: 'Treasury', sub: 'closed trades' });
    expect(LANDMARK_TAGS.stele).toEqual({ name: 'Stele', sub: 'about' });
    expect(LANDMARK_TAGS.hearth).toEqual({ name: 'Hearth', sub: 'health' });
  });
});
