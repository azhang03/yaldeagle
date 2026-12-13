// The text rules and the time form of the YALDAWN check, in a module with no imports. The Yaldidi
// check and the voice of Nick's room use them too, so the room does not load the sky's modules.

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

/** The time of a built_at text in ms, or NaN when it is not an ISO time in UTC. */
export function builtAtMs(value: unknown): number {
  return typeof value === 'string' && YALDAWN_UTC_TIME.test(value) ? Date.parse(value) : NaN;
}
