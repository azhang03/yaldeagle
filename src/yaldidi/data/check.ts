// The upload check of the Yaldidi files in the public store. The Worker (feed/) and the dev
// route in vite.config.ts run it on every file under yaldidi/. A model wrote the text and the
// text is public, so the check is strict: a key that the contract does not name fails. The
// mind's output gate holds the same text rules. The file text-rules.fixture.json tests both.

import { isPlainObject, type CheckResult } from '../../yaldaq/data/check';
import { YALDAWN_REFUSED_TEXT, builtAtMs } from '../../yaldawn/data/text-rules';
import {
  YALDIDI_LINE_KEYS,
  YALDIDI_MAX_LINES,
  YALDIDI_MAX_TEXT,
  YALDIDI_MAX_WISH,
  YALDIDI_MOOD_CAUSES,
  YALDIDI_MOOD_KEYS,
  YALDIDI_MOOD_MAX,
  YALDIDI_MOOD_MIN,
  YALDIDI_MOOD_WORDS,
  YALDIDI_NOW_KEYS,
  YALDIDI_SCHEMA,
  YALDIDI_STATES,
  YALDIDI_TRACK,
} from './contract';
import { YALDIDI_PATH } from './feed-paths';

/** The form of a line's `id`: its time in the compact form, for example 20261212T201500Z. */
export const YALDIDI_LINE_ID = /^\d{8}T\d{6}Z$/;

/**
 * `text:chars`: a line break, a control character (C0, DEL, C1), or an invisible format or
 * bidi character. U+200D passes, because emoji need it.
 */
export const YALDIDI_TEXT_CHARS =
  /[\u0000-\u001f\u007f-\u009f\u00ad\u061c\u200b\u200c\u200e\u200f\u2028-\u202e\u2060-\u2064\u2066-\u2069\ufeff]/;

/** `text:link`: the start of a link, in any case. */
export const YALDIDI_TEXT_LINK = /https?:|www\.|discord\.gg/i;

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

/** All `text:` rules in order. Each test is true when the text breaks the rule. */
const TEXT_RULES: readonly { rule: string; breaks: (text: string, max: number) => boolean }[] = [
  {
    // The length counts Unicode code points, so the mind's Python gate gets the same number.
    // A text of only white space counts as empty.
    rule: 'text:length',
    breaks: (text, max) => text.trim() === '' || [...text].length > max,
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

/**
 * Checks one Yaldidi upload. The path is relative to the store root, with the prefix. The first
 * rule that fails gives the result. A `text:` rule looks at all lines before the next rule.
 */
export function checkYaldidiUpload(path: string, data: unknown, _nowMs: number): CheckResult {
  if (!YALDIDI_PATH.test(path)) return fail('path');
  if (!isPlainObject(data) || data.schema !== YALDIDI_SCHEMA) return fail('schema');
  if (data.track !== YALDIDI_TRACK) return fail('track');
  if (Number.isNaN(builtAtMs(data.built_at))) return fail('built-at');

  const { lines } = data;
  if (hasOtherKey(data, YALDIDI_NOW_KEYS)) return fail('keys');
  if (Array.isArray(lines)) {
    for (const line of lines) {
      if (isPlainObject(line) && hasOtherKey(line, YALDIDI_LINE_KEYS)) return fail('keys');
    }
  }

  if (!(YALDIDI_STATES as readonly unknown[]).includes(data.state)) return fail('state');

  if (!Array.isArray(lines) || lines.length > YALDIDI_MAX_LINES) return fail('lines');
  const texts: string[] = [];
  const ids = new Set<string>();
  for (const line of lines) {
    if (!isPlainObject(line)) return fail('lines');
    const { id, at, text } = line;
    if (typeof id !== 'string' || !YALDIDI_LINE_ID.test(id) || ids.has(id)) return fail('lines');
    ids.add(id);
    if (Number.isNaN(builtAtMs(at))) return fail('lines');
    if (typeof text !== 'string') return fail('lines');
    texts.push(text);
  }

  for (const { rule, breaks } of TEXT_RULES) {
    if (texts.some((text) => breaks(text, YALDIDI_MAX_TEXT))) return fail(rule);
  }

  if (Object.hasOwn(data, 'mood') && !moodPasses(data.mood)) return fail('mood');

  if (Object.hasOwn(data, 'wish')) {
    const { wish } = data;
    if (typeof wish !== 'string' || yaldidiTextRule(wish, YALDIDI_MAX_WISH)) return fail('wish');
  }

  return { ok: true };
}
