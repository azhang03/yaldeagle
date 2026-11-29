// The upload check of the YALDAWN files in the public store. The Worker (feed/) and the dev
// route in vite.config.ts run it on every file under yaldawn/. A file that breaks a rule does
// not go public. The YALDAWN host can read the lists below to check a file before it uploads.

import { findKey, isPlainObject, type CheckResult } from '../../yaldaq/data/check';
import { YALDAWN_PATH, YALDAWN_PREFIX } from './feed-paths';

/** Keys that no YALDAWN file may hold, at any depth. `title` and `url` pass. */
export const YALDAWN_REFUSED_KEYS = [
  // Secrets.
  'token',
  'api_key',
  'secret',
  'password',
  'authorization',
  'webhook',
  'webhook_url',
  // Model input and output.
  'prompt',
  'system_prompt',
  'transcript',
  'raw',
  'raw_output',
  'desk_brief',
  // News text.
  'headline',
  'headlines',
  'summary',
  'news',
  // Market quotes.
  'bid',
  'ask',
  'bid_size',
  'ask_size',
  'quote',
  'quotes',
  'bars',
  'ohlc',
  'volume',
  // Kalshi market data.
  'ticker',
  'market_ticker',
  'event_ticker',
  'series_ticker',
  'yes_bid',
  'yes_ask',
  'no_bid',
  'no_ask',
  'open_interest',
] as const;

/**
 * Text that no text value may hold, at any depth. The check tries the rules in this order and
 * gives the first rule with a match. A rule matches when one of its patterns matches.
 */
export const YALDAWN_REFUSED_TEXT = [
  {
    // A local file path. A link such as https://www.businesswire.com/news/home/... passes.
    rule: 'text:path',
    patterns: [/(^|[^A-Za-z0-9._~%-])\/(Users|home)\//, /[A-Za-z]:[\\/]Users[\\/]/],
  },
  {
    rule: 'text:webhook',
    patterns: [/discord\.com\/api\/webhooks/, /discordapp\.com\/api\/webhooks/],
  },
  {
    // An API key or a bearer token. The key part must hold a capital letter or a digit, so
    // "risk-adjusted" and a link slug such as /sk-hynix-reports-record-quarterly-profit/ pass.
    rule: 'text:secret',
    patterns: [
      /\b(?:sk-|ghp_|github_pat_)(?=[a-z_-]*[A-Z0-9])[A-Za-z0-9_-]{20,}/,
      /\bBearer [A-Za-z0-9._~+/=-]{20,}/,
    ],
  },
] as const;

/** An ISO time in UTC, for example 2026-11-29T14:05:00Z or 2026-11-29T14:05:00.123Z. */
export const YALDAWN_UTC_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z$/;

const REFUSED = new Set<string>(YALDAWN_REFUSED_KEYS);

/** True when a text value at any depth, inside objects or arrays, passes the test. */
function someText(v: unknown, test: (text: string) => boolean): boolean {
  if (typeof v === 'string') return test(v);
  if (typeof v !== 'object' || v === null) return false;
  for (const item of Array.isArray(v) ? v : Object.values(v)) {
    if (someText(item, test)) return true;
  }
  return false;
}

/** The time of a built_at text in ms, or NaN when it is not an ISO time in UTC. */
export function builtAtMs(value: unknown): number {
  return typeof value === 'string' && YALDAWN_UTC_TIME.test(value) ? Date.parse(value) : NaN;
}

/**
 * The store's stale rule: true when the stored file has a later built_at than the new file.
 * The Worker keeps the stored file's built_at in the R2 custom metadata.
 */
export function isStale(storedBuiltAt: string | undefined, newBuiltAt: string): boolean {
  return storedBuiltAt !== undefined && builtAtMs(storedBuiltAt) > builtAtMs(newBuiltAt);
}

const fail = (rule: string): CheckResult => ({ ok: false, rule });

/**
 * Checks one YALDAWN upload. The path is relative to the store root, with the prefix. The first
 * rule that fails gives the result. The check does not look at the shape of the other fields.
 */
export function checkYaldawnUpload(path: string, data: unknown, _nowMs: number): CheckResult {
  if (!YALDAWN_PATH.test(path)) return fail('path');
  if (!isPlainObject(data) || data.schema !== 1) return fail('schema');
  if (data.track !== 'yaldawn') return fail('track');
  if (Number.isNaN(builtAtMs(data.built_at))) return fail('built-at');

  const [kind = '', file = ''] = path.slice(YALDAWN_PREFIX.length).split('/');
  const name = file.slice(0, -'.json'.length);
  if (kind === 'arms' && data.arm !== name) return fail('name:arm');
  if ((kind === 'days' || kind === 'reviews') && data.session !== name) return fail('name:session');
  if (kind === 'trades' && data.month !== name) return fail('name:month');

  const key = findKey(data, (k) => (REFUSED.has(k) ? `key:${k}` : null));
  if (key) return fail(key);

  for (const { rule, patterns } of YALDAWN_REFUSED_TEXT) {
    if (someText(data, (text) => patterns.some((p) => p.test(text)))) return fail(rule);
  }

  return { ok: true };
}
