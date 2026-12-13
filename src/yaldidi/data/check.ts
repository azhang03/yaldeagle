// The upload check of the Yaldidi files in the public store. The Worker (feed/) and the dev
// route in vite.config.ts run it on every file under yaldidi/. A model or a visitor wrote the text
// and the text is public, so the check is strict: a key that the contract does not name fails.
// The mind's output gate holds the same text rules. The file text-rules.fixture.json tests both,
// and board-files.fixture.json holds whole board files that pass and fail.

import { isPlainObject, type CheckResult } from '../../yaldaq/data/check';
import { YALDAWN_REFUSED_TEXT, builtAtMs } from '../../yaldawn/data/text-rules';
import {
  YALDIDI_BOARD_KEYS,
  YALDIDI_BOARD_PLACES,
  YALDIDI_LINE_KEYS,
  YALDIDI_MAX_LINES,
  YALDIDI_MAX_NAME,
  YALDIDI_MAX_NOTE,
  YALDIDI_MAX_REPLY,
  YALDIDI_MAX_STICKERS,
  YALDIDI_MAX_TEXT,
  YALDIDI_MAX_WHY,
  YALDIDI_MAX_WISH,
  YALDIDI_MOOD_CAUSES,
  YALDIDI_MOOD_KEYS,
  YALDIDI_MOOD_MAX,
  YALDIDI_MOOD_MIN,
  YALDIDI_MOOD_WORDS,
  YALDIDI_NOW_KEYS,
  YALDIDI_PIN_KEYS,
  YALDIDI_SCHEMA,
  YALDIDI_STATES,
  YALDIDI_TRACK,
} from './contract';
import { YALDIDI_BOARD_PATH, YALDIDI_PATH } from './feed-paths';

/** The form of a line's `id`: its time in the compact form, for example 20261212T201500Z. */
export const YALDIDI_LINE_ID = /^\d{8}T\d{6}Z$/;

/** The form of a pin's `id`: the ID of a Discord message, in decimal digits. */
export const YALDIDI_PIN_ID = /^\d{1,20}$/;

/** The form of a sticker ID: small letters, digits, and hyphens, at most 24 characters. */
export const YALDIDI_STICKER_ID = /^[a-z0-9-]{1,24}$/;

/**
 * `text:chars`: a line break, a control character (C0, DEL, C1), or an invisible format or
 * bidi character. U+200D passes, because emoji need it.
 */
export const YALDIDI_TEXT_CHARS =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/;

/**
 * `text:link`: the start of a link, in any case: `http:`, `https:`, `discord.gg`, or `www.` when a
 * letter or a digit follows it and no letter stands right before it. So "awww..." passes and
 * "see www.x.io" fails.
 */
export const YALDIDI_TEXT_LINK = /https?:|(?<![a-z])www\.[a-z0-9]|discord\.gg/i;

/** `text:mention`: a Discord mention of a user, a role, a channel, or all people. */
export const YALDIDI_TEXT_MENTION = /<@|<#|@everyone|@here/;

/**
 * `text:market`: a market code. It is `KX` and 3 or more capitals or digits, and no letter or
 * digit comes before it. So "KXAB" and "BKXHIGHNY" pass.
 */
export const YALDIDI_TEXT_MARKET = /(?<![A-Za-z0-9])KX[A-Z0-9]{3,}/;

/**
 * `text:fullname`: "Michael" and "Barin" with no letter and no digit between them, in each
 * order and in any case. So "Michael and Barin" passes.
 */
export const YALDIDI_TEXT_FULLNAME = /michael[^A-Za-z0-9]*barin|barin[^A-Za-z0-9]*michael/i;

/**
 * The refused patterns of a text, after the length rule and the character rule. The check tries
 * the rules in this order and gives the first rule with a match. A rule matches when one of its
 * patterns matches. The rules `text:path`, `text:webhook`, and `text:secret` are YALDAWN's.
 */
export const YALDIDI_REFUSED_TEXT: readonly { rule: string; patterns: readonly RegExp[] }[] = [
  { rule: 'text:link', patterns: [YALDIDI_TEXT_LINK] },
  { rule: 'text:mention', patterns: [YALDIDI_TEXT_MENTION] },
  { rule: 'text:market', patterns: [YALDIDI_TEXT_MARKET] },
  ...YALDAWN_REFUSED_TEXT,
  { rule: 'text:fullname', patterns: [YALDIDI_TEXT_FULLNAME] },
];

/**
 * A text that only looks blank: white space and the filler characters that show nothing (Hangul
 * fillers U+115F, U+1160, U+3164, and the blank Braille pattern U+2800).
 */
export const YALDIDI_BLANK = /^[\s\u115f\u1160\u2800\u3164]*$/u;

/** All `text:` rules in order. Each test is true when the text breaks the rule. */
const TEXT_RULES: readonly { rule: string; breaks: (text: string, max: number) => boolean }[] = [
  {
    // The length counts Unicode code points, so the mind's Python gate gets the same number.
    // A text that only looks blank counts as empty.
    rule: 'text:length',
    breaks: (text, max) => YALDIDI_BLANK.test(text) || [...text].length > max,
  },
  { rule: 'text:chars', breaks: (text) => YALDIDI_TEXT_CHARS.test(text) },
  ...YALDIDI_REFUSED_TEXT.map(({ rule, patterns }) => ({
    rule,
    breaks: (text: string) => patterns.some((p) => p.test(text)),
  })),
];

/** The names of all `text:` rules, in the order of the check. */
export const YALDIDI_TEXT_RULE_ORDER: readonly string[] = TEXT_RULES.map(({ rule }) => rule);

/** The first `text:` rule that a text breaks, or null. `max` is the most characters. */
export function yaldidiTextRule(text: string, max: number = YALDIDI_MAX_TEXT): string | null {
  return TEXT_RULES.find(({ breaks }) => breaks(text, max))?.rule ?? null;
}

const fail = (rule: string): CheckResult => ({ ok: false, rule });

/** True when the object has a key that is not in the list. */
function hasOtherKey(v: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(v).some((key) => !keys.includes(key));
}

function moodPasses(mood: unknown): boolean {
  return (
    isPlainObject(mood) &&
    !hasOtherKey(mood, YALDIDI_MOOD_KEYS) &&
    typeof mood.level === 'number' &&
    Number.isInteger(mood.level) &&
    mood.level >= YALDIDI_MOOD_MIN &&
    mood.level <= YALDIDI_MOOD_MAX &&
    (YALDIDI_MOOD_WORDS as readonly unknown[]).includes(mood.word) &&
    (YALDIDI_MOOD_CAUSES as readonly unknown[]).includes(mood.because)
  );
}

/** A text of a file with its most characters. */
type Text = { text: string; max: number };

/** The first `text:` rule that one of the texts breaks, or null. */
function textsRule(texts: readonly Text[]): string | null {
  for (const { rule, breaks } of TEXT_RULES) {
    if (texts.some(({ text, max }) => breaks(text, max))) return rule;
  }
  return null;
}

/**
 * Checks one Yaldidi upload. The path is relative to the store root, with the prefix. The first
 * rule that fails gives the result. A `text:` rule looks at all texts before the next rule.
 */
export function checkYaldidiUpload(path: string, data: unknown, _nowMs: number): CheckResult {
  if (!YALDIDI_PATH.test(path)) return fail('path');
  if (!isPlainObject(data) || data.schema !== YALDIDI_SCHEMA) return fail('schema');
  if (data.track !== YALDIDI_TRACK) return fail('track');
  if (Number.isNaN(builtAtMs(data.built_at))) return fail('built-at');
  return path === YALDIDI_BOARD_PATH ? checkBoard(data) : checkNow(data);
}

/** The rules of yaldidi/now.json after `built-at`. */
function checkNow(data: Record<string, unknown>): CheckResult {
  const { lines } = data;
  if (hasOtherKey(data, YALDIDI_NOW_KEYS)) return fail('keys');
  if (Array.isArray(lines)) {
    for (const line of lines) {
      if (isPlainObject(line) && hasOtherKey(line, YALDIDI_LINE_KEYS)) return fail('keys');
    }
  }

  if (!(YALDIDI_STATES as readonly unknown[]).includes(data.state)) return fail('state');

  if (!Array.isArray(lines) || lines.length > YALDIDI_MAX_LINES) return fail('lines');
  const texts: Text[] = [];
  const ids = new Set<string>();
  for (const line of lines) {
    if (!isPlainObject(line)) return fail('lines');
    const { id, at, text } = line;
    if (typeof id !== 'string' || !YALDIDI_LINE_ID.test(id) || ids.has(id)) return fail('lines');
    ids.add(id);
    if (Number.isNaN(builtAtMs(at))) return fail('lines');
    if (typeof text !== 'string') return fail('lines');
    texts.push({ text, max: YALDIDI_MAX_TEXT });
  }

  const rule = textsRule(texts);
  if (rule) return fail(rule);

  if (Object.hasOwn(data, 'mood') && !moodPasses(data.mood)) return fail('mood');

  if (Object.hasOwn(data, 'wish')) {
    const { wish } = data;
    if (typeof wish !== 'string' || yaldidiTextRule(wish, YALDIDI_MAX_WISH)) return fail('wish');
  }

  return { ok: true };
}

const isPlace = (place: unknown): place is number =>
  typeof place === 'number' &&
  Number.isInteger(place) &&
  place >= 0 &&
  place < YALDIDI_BOARD_PLACES;

/**
 * The rules of yaldidi/board.json after `built-at`, in order: `keys` (a key that the contract
 * does not name, at the top or in a pin), `places` (8), `pins` (the list and the form of each
 * pin: each key is there, `id` and `place` are each used once), `stickers` (one or two IDs of the
 * form), and the `text:` rules on each name, text, reply, and why.
 */
function checkBoard(data: Record<string, unknown>): CheckResult {
  const { pins } = data;
  if (hasOtherKey(data, YALDIDI_BOARD_KEYS)) return fail('keys');
  if (Array.isArray(pins)) {
    for (const pin of pins) {
      if (isPlainObject(pin) && hasOtherKey(pin, YALDIDI_PIN_KEYS)) return fail('keys');
    }
  }

  if (data.places !== YALDIDI_BOARD_PLACES) return fail('places');

  if (!Array.isArray(pins) || pins.length > YALDIDI_BOARD_PLACES) return fail('pins');
  const ids = new Set<string>();
  const places = new Set<number>();
  const texts: Text[] = [];
  for (const pin of pins) {
    if (!isPlainObject(pin) || !YALDIDI_PIN_KEYS.every((key) => Object.hasOwn(pin, key))) {
      return fail('pins');
    }
    const { id, place, at, name, text, reply, why } = pin;
    if (typeof id !== 'string' || !YALDIDI_PIN_ID.test(id) || ids.has(id)) return fail('pins');
    ids.add(id);
    if (!isPlace(place) || places.has(place)) return fail('pins');
    places.add(place);
    if (Number.isNaN(builtAtMs(at))) return fail('pins');
    if (typeof name !== 'string' || typeof text !== 'string') return fail('pins');
    if (!(reply === null || typeof reply === 'string')) return fail('pins');
    if (!(why === null || typeof why === 'string')) return fail('pins');
    texts.push({ text: name, max: YALDIDI_MAX_NAME }, { text, max: YALDIDI_MAX_NOTE });
    if (reply !== null) texts.push({ text: reply, max: YALDIDI_MAX_REPLY });
    if (why !== null) texts.push({ text: why, max: YALDIDI_MAX_WHY });
  }

  for (const pin of pins as Record<string, unknown>[]) {
    const { stickers } = pin;
    if (
      !Array.isArray(stickers) ||
      stickers.length < 1 ||
      stickers.length > YALDIDI_MAX_STICKERS ||
      !stickers.every((s) => typeof s === 'string' && YALDIDI_STICKER_ID.test(s))
    ) {
      return fail('stickers');
    }
  }

  const rule = textsRule(texts);
  return rule ? fail(rule) : { ok: true };
}
