import { describe, expect, it } from 'vitest';
import { YALDAWN_PATH } from '../../yaldawn/data/feed-paths';
import { FEED_PATH } from '../../yaldaq/data/feed-paths';
import {
  YALDIDI_REFUSED_TEXT,
  YALDIDI_TEXT_RULE_ORDER,
  checkYaldidiUpload,
  yaldidiTextRule,
} from './check';
import { YALDIDI_MOOD_CAUSES, YALDIDI_MOOD_WORDS, type YaldidiBoard } from './contract';
import { YALDIDI_BOARD_PATH, YALDIDI_PATH } from './feed-paths';
import boardFixtureText from './board-files.fixture.json?raw';
import fixtureText from './text-rules.fixture.json?raw';

const NOW = Date.parse('2026-12-12T20:16:00Z');
const PATH = 'yaldidi/now.json';
const BOARD_PATH = YALDIDI_BOARD_PATH;

/** Whole board files that pass and fail. The Yaldidi host can test with a copy. */
const boardFixture = JSON.parse(boardFixtureText) as {
  pass: { about: string; file: YaldidiBoard }[];
  fail: { about: string; rule: string; file: unknown }[];
};

type Line = Record<string, unknown>;
const line = (text: string, extra: Line = {}): Line => ({
  id: '20261212T201500Z',
  at: '2026-12-12T20:15:00Z',
  text,
  ...extra,
});

/** A small made-up file. `undefined` in `extra` removes a key. */
const file = (extra: Record<string, unknown> = {}): Record<string, unknown> => {
  const data: Record<string, unknown> = {
    schema: 1,
    track: 'yaldidi',
    built_at: '2026-12-12T20:15:00Z',
    state: 'awake',
    mood: { level: 72, word: 'happy', because: 'a friend talked to it' },
    wish: 'a culvert sticker',
    lines: [line('The bridge held all day.')],
    ...extra,
  };
  for (const key of Object.keys(data)) if (data[key] === undefined) delete data[key];
  return data;
};
/** The id and the time of a second line. Two lines cannot share an id. */
const SECOND = { id: '20261212T201600Z', at: '2026-12-12T20:16:00Z' };
const withText = (text: string) => file({ lines: [line('A good line.'), line(text, SECOND)] });

const check = (data: unknown, path = PATH) => checkYaldidiUpload(path, data, NOW);
const refused = (rule: string) => ({ ok: false, rule });
const passed = { ok: true };

const fixture = JSON.parse(fixtureText) as {
  order: string[];
  pass: { near: string; text: string }[];
  fail: { rule: string; text: string }[];
};

describe('YALDIDI_PATH', () => {
  it('matches only yaldidi/now.json and yaldidi/board.json', () => {
    expect(YALDIDI_PATH.test(PATH)).toBe(true);
    expect(YALDIDI_PATH.test(BOARD_PATH)).toBe(true);
    for (const path of [
      'now.json',
      'board.json',
      'yaldidi/boards.json',
      'yaldidi/now.json/x',
      'yaldidi/nowx.json',
      'yaldidi/../now.json',
      'yaldawn/now.json',
      'x/yaldidi/now.json',
    ]) {
      expect(YALDIDI_PATH.test(path), path).toBe(false);
    }
  });

  it('shares no path with the other tracks', () => {
    for (const path of [PATH, BOARD_PATH]) {
      expect(FEED_PATH.test(path)).toBe(false);
      expect(YALDAWN_PATH.test(path)).toBe(false);
    }
  });
});

describe('checkYaldidiUpload on yaldidi/board.json', () => {
  const board = boardFixture.pass[1]!.file;
  const checkBoard = (data: unknown) => checkYaldidiUpload(BOARD_PATH, data, NOW);

  it('passes each passing file of the fixture', () => {
    for (const { about, file: data } of boardFixture.pass) {
      expect(checkBoard(data), about).toEqual(passed);
    }
  });

  it('refuses each failing file of the fixture with its rule', () => {
    for (const { about, rule, file: data } of boardFixture.fail) {
      expect(checkBoard(data), about).toEqual(refused(rule));
    }
  });

  it('has a failing file for each rule of the board', () => {
    const rules = new Set(boardFixture.fail.map(({ rule }) => rule));
    for (const rule of ['schema', 'track', 'built-at', 'keys', 'places', 'pins', 'stickers']) {
      expect(rules.has(rule), rule).toBe(true);
    }
  });

  it('refuses a board file on the path of now.json, and a now.json on the board path', () => {
    expect(check(board)).toEqual(refused('keys'));
    expect(checkBoard(file())).toEqual(refused('keys'));
  });

  it('counts the length in code points', () => {
    const pin = (extra: Record<string, unknown>) => ({
      ...board,
      pins: [{ ...board.pins[0], ...extra }],
    });
    expect(checkBoard(pin({ name: '🦅'.repeat(24) }))).toEqual(passed);
    expect(checkBoard(pin({ name: '🦅'.repeat(25) }))).toEqual(refused('text:length'));
    expect(checkBoard(pin({ text: '🦅'.repeat(160) }))).toEqual(passed);
    expect(checkBoard(pin({ text: '🦅'.repeat(161) }))).toEqual(refused('text:length'));
  });

  it('gives the earlier rule when one pin breaks keys and a later pin breaks places', () => {
    const pins = [board.pins[0], { ...board.pins[0], id: '1', place: 1, extra: 1 }];
    expect(checkBoard({ ...board, places: 6, pins })).toEqual(refused('keys'));
  });
});

describe('checkYaldidiUpload', () => {
  it('accepts the sample file, with and without mood and wish, and with no lines', () => {
    expect(check(file())).toEqual(passed);
    expect(check(file({ mood: undefined, wish: undefined }))).toEqual(passed);
    expect(check(file({ lines: [], state: 'asleep' }))).toEqual(passed);
  });

  it('path: refuses a path outside the Yaldidi files', () => {
    expect(check(file(), 'live.json')).toEqual(refused('path'));
    expect(check(file(), 'yaldidi/live.json')).toEqual(refused('path'));
    expect(check(file(), 'yaldawn/live.json')).toEqual(refused('path'));
  });

  it('schema: refuses a top level that is not a plain object, or a schema other than 1', () => {
    expect(check([file()])).toEqual(refused('schema'));
    expect(check(null)).toEqual(refused('schema'));
    expect(check(file({ schema: 2 }))).toEqual(refused('schema'));
    expect(check(file({ schema: '1' }))).toEqual(refused('schema'));
  });

  it('track: refuses a track other than yaldidi', () => {
    expect(check(file({ track: 'yaldawn' }))).toEqual(refused('track'));
    expect(check(file({ track: undefined }))).toEqual(refused('track'));
  });

  it('built-at: refuses a built_at that is not an ISO time in UTC', () => {
    for (const built_at of [undefined, 5, '2026-12-12T20:15:00', '2026-12-12T20:15:00+01:00']) {
      expect(check(file({ built_at })), String(built_at)).toEqual(refused('built-at'));
    }
    expect(check(file({ built_at: '2026-12-12T20:15:00.250Z' }))).toEqual(passed);
  });

  it('keys: refuses a key that the contract does not name', () => {
    expect(check(file({ later: 1 }))).toEqual(refused('keys'));
    expect(check(file({ lines: [line('Hi.', { note: 'x' })] }))).toEqual(refused('keys'));
    expect(check(file({ lines: [line('Hi.'), line('Ho.', { url: 'x' })] }))).toEqual(
      refused('keys'),
    );
  });

  it('state: refuses a state other than awake or asleep', () => {
    expect(check(file({ state: 'asleep' }))).toEqual(passed);
    for (const state of [undefined, 'away', 'Awake', 1]) {
      expect(check(file({ state })), String(state)).toEqual(refused('state'));
    }
  });

  it('lines: refuses more than 8 lines, and takes 8', () => {
    const many = (n: number) =>
      Array.from({ length: n }, (_, i) => line(`Line ${i}.`, { id: `20261212T20150${i}Z` }));
    expect(check(file({ lines: many(8) }))).toEqual(passed);
    expect(check(file({ lines: many(9) }))).toEqual(refused('lines'));
  });

  it('lines: refuses a wrong form of the list, of a line, of id, at, or text', () => {
    for (const lines of [
      undefined,
      {},
      'x',
      [null],
      ['text'],
      [[]],
      [line('Hi.', { id: undefined })],
      [line('Hi.', { id: '2026-12-12T20:15:00Z' })],
      [line('Hi.', { id: '20261212T201500' })],
      [line('Hi.', { id: 5 })],
      [line('Hi.', { at: undefined })],
      [line('Hi.', { at: '20261212T201500Z' })],
      [line('Hi.', { at: '2026-12-12T20:15:00+01:00' })],
      [line('Hi.', { text: undefined })],
      [line('Hi.', { text: 5 })],
      [line('Hi.', { text: ['Hi.'] })],
      // The form is right, but it is not a real time.
      [line('Hi.', { at: '2026-13-45T20:15:00Z' })],
      [line('Hi.', { at: '2026-12-12T25:61:00Z' })],
      // Two lines with one id.
      [line('Hi.'), line('Ho.')],
      [line('Hi.'), line('Ho.', SECOND), line('Hum.')],
    ]) {
      expect(check(file({ lines })), JSON.stringify(lines)).toEqual(refused('lines'));
    }
  });

  it('text:length: refuses an empty text and a text above 140 characters', () => {
    expect(check(withText('x'.repeat(140)))).toEqual(passed);
    expect(check(withText('x'.repeat(141)))).toEqual(refused('text:length'));
    expect(check(withText(''))).toEqual(refused('text:length'));
    expect(check(withText(' a '))).toEqual(passed);
    for (const text of [' ', '   ', '\u00a0']) {
      expect(check(withText(text)), JSON.stringify(text)).toEqual(refused('text:length'));
    }
  });

  it('text:chars: refuses a line break or a control character', () => {
    expect(check(withText('one two'))).toEqual(passed);
    expect(check(withText('one\ntwo'))).toEqual(refused('text:chars'));
    expect(check(withText('one\u0007'))).toEqual(refused('text:chars'));
  });

  it('text:link: refuses a link', () => {
    expect(check(withText('I think https is a protocol.'))).toEqual(passed);
    expect(check(withText('see HTTPS://example.com'))).toEqual(refused('text:link'));
    expect(check(withText('www.example.com'))).toEqual(refused('text:link'));
    // `www.` is a link only with a letter or a digit after it and no letter right before it.
    for (const text of ['awww...', 'awww.', 'awww.. ok', 'WWW. is loud']) {
      expect(check(withText(text)), text).toEqual(passed);
    }
    for (const text of ['see www.x.io', '(www.a1.net)', 'WWW.EXAMPLE.COM', '1www.a.b']) {
      expect(check(withText(text)), text).toEqual(refused('text:link'));
    }
    expect(check(withText('discord.gg/abc'))).toEqual(refused('text:link'));
  });

  it('text:mention: refuses a mention', () => {
    expect(check(withText('everyone is here'))).toEqual(passed);
    for (const text of ['<@1>', '<#1>', '@everyone', '@here']) {
      expect(check(withText(text)), text).toEqual(refused('text:mention'));
    }
  });

  it('text:market: refuses a market code at a word start', () => {
    expect(check(withText('KXAB and BKXHIGHNY'))).toEqual(passed);
    expect(check(withText('I like KXHIGHNY'))).toEqual(refused('text:market'));
  });

  it('text:path, text:webhook, text:secret: refuses the texts of the YALDAWN check', () => {
    expect(check(withText('risk-adjusted, at home, discord.com'))).toEqual(passed);
    expect(check(withText('/Users/andrew/x'))).toEqual(refused('text:path'));
    expect(check(withText('discord.com/api/webhooks/1/abc'))).toEqual(refused('text:webhook'));
    expect(check(withText(`sk-${'a1'.repeat(10)}`))).toEqual(refused('text:secret'));
  });

  it('text:fullname: refuses the two names next to each other', () => {
    expect(check(withText('Michael and Barin'))).toEqual(passed);
    expect(check(withText('hi michael  barin'))).toEqual(refused('text:fullname'));
  });

  it('mood: takes each word, each cause, and the two end levels', () => {
    for (const word of YALDIDI_MOOD_WORDS) {
      for (const because of YALDIDI_MOOD_CAUSES) {
        expect(check(file({ mood: { level: 0, word, because } }))).toEqual(passed);
      }
    }
    expect(
      check(file({ mood: { level: 100, word: 'delighted', because: 'a quiet day' } })),
    ).toEqual(passed);
  });

  it('mood: refuses a wrong level, word, cause, form, or key', () => {
    const good = { level: 72, word: 'happy', because: 'a friend talked to it' };
    for (const mood of [
      null,
      'happy',
      [],
      { ...good, level: -1 },
      { ...good, level: 101 },
      { ...good, level: 72.5 },
      { ...good, level: '72' },
      { ...good, word: 'sad' },
      { ...good, word: 'Happy' },
      { ...good, because: 'Andrew said so' },
      { ...good, note: 'x' },
      { level: 72, word: 'happy' },
    ]) {
      expect(check(file({ mood })), JSON.stringify(mood)).toEqual(refused('mood'));
    }
  });

  it('wish: refuses an empty wish, a long wish, and a wish that fails a text rule', () => {
    expect(check(file({ wish: 'x'.repeat(40) }))).toEqual(passed);
    for (const wish of ['', ' ', 'x'.repeat(41), 5, null, 'a\nb', 'www.example.com', 'KXHIGHNY']) {
      expect(check(file({ wish })), String(wish)).toEqual(refused('wish'));
    }
  });

  it('gives the first rule that fails', () => {
    expect(check(file({ schema: 2, track: 'x' }), 'x.json')).toEqual(refused('path'));
    expect(check(file({ schema: 2, track: 'x' }))).toEqual(refused('schema'));
    expect(check(file({ track: 'x', built_at: 'x' }))).toEqual(refused('track'));
    expect(check(file({ built_at: 'x', later: 1 }))).toEqual(refused('built-at'));
    expect(check(file({ later: 1, state: 'x' }))).toEqual(refused('keys'));
    expect(check(file({ state: 'x', lines: 'x' }))).toEqual(refused('state'));
    expect(check(file({ lines: [line(''), line('Hi.', { id: 'x' })] }))).toEqual(refused('lines'));
    // A rule looks at all lines before the next rule.
    expect(check(file({ lines: [line('a\nb'), line('', SECOND)] }))).toEqual(
      refused('text:length'),
    );
    expect(check(file({ lines: [line('www.a.b'), line('a\nb', SECOND)] }))).toEqual(
      refused('text:chars'),
    );
    expect(check(withText('@every\u200bone'))).toEqual(refused('text:chars'));
    expect(check(withText('<@1> https://a.b'))).toEqual(refused('text:link'));
    expect(check(withText('KXHIGHNY @here'))).toEqual(refused('text:mention'));
    expect(check(withText('/Users/a/ KXHIGHNY'))).toEqual(refused('text:market'));
    expect(check(withText('Michael Barin /Users/a/'))).toEqual(refused('text:path'));
    expect(check(file({ mood: {}, lines: [line('Michael Barin')] }))).toEqual(
      refused('text:fullname'),
    );
    expect(check(file({ mood: {}, wish: '' }))).toEqual(refused('mood'));
  });

  it('refuses __proto__ and constructor keys from JSON.parse', () => {
    const base = JSON.stringify(file());
    const parsed = (json: string): unknown => JSON.parse(json);
    for (const key of ['__proto__', 'constructor']) {
      const extra = `"${key}":{"state":"awake","x":1}`;
      // At the top level.
      expect(check(parsed(base.replace('{', `{${extra},`))), key).toEqual(refused('keys'));
      // In a line.
      expect(check(parsed(base.replace('"lines":[{', `"lines":[{${extra},`))), key).toEqual(
        refused('keys'),
      );
      // In the mood.
      expect(check(parsed(base.replace('"mood":{', `"mood":{${extra},`))), key).toEqual(
        refused('mood'),
      );
    }
    // The key is an own key of the parsed object, so it cannot stand in for a missing key.
    const noState = parsed(
      '{"__proto__":{"state":"awake","lines":[]},"schema":1,"track":"yaldidi","built_at":"2026-12-12T20:15:00Z"}',
    );
    expect(check(noState)).toEqual(refused('keys'));
  });
});

describe('the shared fixture of the text rules', () => {
  it('has the text rules in the order of the check', () => {
    expect(fixture.order).toEqual(YALDIDI_TEXT_RULE_ORDER);
    expect(fixture.order.slice(2)).toEqual(YALDIDI_REFUSED_TEXT.map((r) => r.rule));
  });

  it('gives the earlier rule to a text that breaks two rules', () => {
    const both = fixture.fail.filter(({ text }) => text === 'https://x KXHIGHNY');
    expect(both).toEqual([{ rule: 'text:link', text: 'https://x KXHIGHNY' }]);
    expect(yaldidiTextRule('a\u202eevil')).toBe('text:chars');
    expect(yaldidiTextRule('Michael\ufeffBarin')).toBe('text:chars');
  });

  it('has at least three passing and two failing texts for each rule', () => {
    for (const rule of fixture.order) {
      expect(fixture.pass.filter((t) => t.near === rule).length, rule).toBeGreaterThanOrEqual(3);
      expect(fixture.fail.filter((t) => t.rule === rule).length, rule).toBeGreaterThanOrEqual(2);
    }
  });

  it('passes each passing text, alone and in a file', () => {
    for (const { text } of fixture.pass) {
      expect(yaldidiTextRule(text), JSON.stringify(text)).toBeNull();
      expect(check(withText(text)), JSON.stringify(text)).toEqual(passed);
    }
  });

  it('refuses each failing text with its rule, alone and in a file', () => {
    for (const { rule, text } of fixture.fail) {
      expect(fixture.order, rule).toContain(rule);
      expect(yaldidiTextRule(text), JSON.stringify(text)).toBe(rule);
      expect(check(withText(text)), JSON.stringify(text)).toEqual(refused(rule));
    }
  });
});
