// Nick's CS2 stats from the Leetify public API. Leetify needs a key, so the server side
// (api/leetify.ts and the dev server, through leetify-server.ts) calls Leetify. The page only
// reads the four values from the route. Leetify's rules: show their logo and a link to his
// profile, keep their metric names and scales, and do not store their data. So the page keeps
// the data in memory for one page load only. This file has no DOM and no Three.js.
import { STEAM_ID } from './steam.js';

export const LEETIFY_PROFILE = `https://leetify.com/public/profile/${STEAM_ID}`;
export const LEETIFY_HOME = 'https://leetify.com/';
/** The route of the Vercel function (api/leetify.ts) and of the dev server. */
export const LEETIFY_ROUTE = '/api/leetify';

export interface LeetifyStats {
  readonly matches: number | null;
  /** 0 to 1. */
  readonly winRate: number | null;
  readonly rating: number | null;
  /** 0 to 100. */
  readonly aim: number | null;
}

const record = (x: unknown): Record<string, unknown> =>
  typeof x === 'object' && x !== null ? (x as Record<string, unknown>) : {};
const finite = (x: unknown): number | null =>
  typeof x === 'number' && Number.isFinite(x) ? x : null;

/** The values from a Leetify profile response. A missing value gives null. */
export function leetifyStats(body: unknown): LeetifyStats {
  const b = record(body);
  return {
    matches: finite(b.total_matches),
    winRate: finite(b.winrate),
    rating: finite(record(b.ranks).leetify),
    aim: finite(record(b.rating).aim),
  };
}

/** Reads the four values from the response of the route. */
export function parseLeetifySummary(body: unknown): LeetifyStats {
  const b = record(body);
  return {
    matches: finite(b.matches),
    winRate: finite(b.winRate),
    rating: finite(b.rating),
    aim: finite(b.aim),
  };
}
