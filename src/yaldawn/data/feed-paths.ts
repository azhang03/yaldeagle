// The paths of the YALDAWN feed files and their cache times. The dev route in vite.config.ts
// and the store's Worker (feed/) use this one copy. YALDAWN shares the store with YALDAQ and
// keeps all its files under one prefix.

import { DEV_FEED_URL, FEED_URL } from '../../yaldaq/data/feed-paths';

/** The folder of the YALDAWN files in the store. */
export const YALDAWN_PREFIX = 'yaldawn/';

/** The YALDAWN file kinds, relative to the store root (with the prefix). */
export const YALDAWN_PATH =
  /^yaldawn\/(?:live|compare|health|arms\/[A-Za-z][A-Za-z0-9-]{0,23}|(?:days|reviews)\/\d{4}-\d{2}-\d{2}|trades\/\d{4}-\d{2})\.json$/;

/** The YALDAWN folder on the live site. A file URL is this folder and the path after the prefix. */
export const YALDAWN_FEED_URL = `${FEED_URL}${YALDAWN_PREFIX}`;

/** The YALDAWN folder on the dev server (the dev route in vite.config.ts). */
export const DEV_YALDAWN_FEED_URL = `${DEV_FEED_URL}${YALDAWN_PREFIX}`;

const DAY_MS = 864e5;
/** A dated file can still change until this long after its day or month ends. */
const SETTLES_MS = 7 * DAY_MS;

/**
 * Cache seconds for a GET of a YALDAWN path (with the prefix): live 60, each other file 300.
 * A day or review file whose date ended 7 days ago or more, and a trades file whose month
 * ended 7 days ago or more, get 86400 (UTC).
 */
export function yaldawnCacheSeconds(path: string, nowMs: number): number {
  const rest = path.slice(YALDAWN_PREFIX.length);
  if (rest === 'live.json') return 60;
  let end = NaN;
  const day = /^(?:days|reviews)\/(\d{4}-\d{2}-\d{2})\.json$/.exec(rest);
  if (day) end = Date.parse(`${day[1]}T00:00:00Z`) + DAY_MS;
  const month = /^trades\/(\d{4})-(\d{2})\.json$/.exec(rest);
  // Date.UTC rolls month 12 over into January of the next year.
  if (month) end = Date.UTC(Number(month[1]), Number(month[2]), 1);
  return nowMs - end >= SETTLES_MS ? 86400 : 300;
}
