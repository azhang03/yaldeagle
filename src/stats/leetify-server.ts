// The server side of the Leetify route: api/leetify.ts on Vercel and the dev server. It calls
// Leetify with the key and answers with only the four values that the page shows. The key never
// goes into an answer, an error text, or a log line. This file has no DOM and no Three.js.
import { leetifyStats, type LeetifyStats } from './leetify.js';
import { STEAM_ID } from './steam.js';

export const LEETIFY_URL = `https://api-public.cs-prod.leetify.com/v3/profile?steam64_id=${STEAM_ID}`;

/**
 * The cache headers of a good answer. Vercel's CDN keeps it for 2 hours, and may then give the
 * old answer for 1 more hour while it gets a new one. Only Vercel reads
 * `Vercel-CDN-Cache-Control`, and Vercel does not send it on. The browser gets Vercel's own
 * default, so it asks again before each use. It does not get `no-store`: Vercel's docs say that
 * the CDN does not cache an answer with `no-store`, `no-cache`, or `private` in
 * `Cache-Control`. With the copy in memory below (at most 10 minutes old), no visitor gets data
 * older than about 3 hours and 10 minutes. Leetify's rules let a site keep their data for at
 * most 8 hours.
 */
export const LEETIFY_CDN_CACHE = 'max-age=7200, stale-while-revalidate=3600';
export const LEETIFY_BROWSER_CACHE = 'public, max-age=0, must-revalidate';

const TIMEOUT_MS = 8000;
/**
 * The CDN keys its cache on the full address, so a caller can get past it with a new query
 * string each time. So each warm instance also keeps the last good values in memory for 10
 * minutes. While Leetify answers well, an instance asks at most 6 times an hour. When a fault
 * repeats, it asks once in each wait, at most each 30 s. Both stay inside Leetify's limits for
 * each key: 60 requests a minute and 10,000 a day.
 */
const COPY_MS = 10 * 60_000;
/** After a fault of Leetify, the function asks again only after this wait. */
const WAIT_MS = 30_000;
const MAX_WAIT_MS = 600_000;

interface Fault {
  readonly status: number;
  readonly error: string;
}
type Outcome =
  { readonly stats: LeetifyStats } | { readonly fault: Fault; readonly waitMs: number };

let copy: { readonly stats: LeetifyStats; readonly at: number } | null = null;
let blocked: { readonly fault: Fault; readonly until: number } | null = null;
let pending: Promise<Outcome> | null = null;

/** Clears the memory of the route. Only tests call it. */
export function resetLeetifyMemory(): void {
  copy = null;
  blocked = null;
  pending = null;
}

/** An answer with an error word. No cache keeps it, so a later call tries again. */
function faultResponse({ status, error }: Fault): Response {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

/**
 * The wait after a 429: the seconds or the date of `Retry-After`, from 30 s to 10 minutes. A
 * number that is too large gives 10 minutes. Only a value that is not a number or a date gives
 * 30 s.
 */
function retryAfterMs(header: string | null): number {
  if (header === null) return WAIT_MS;
  const seconds = header.trim() === '' ? NaN : Number(header);
  const ms = Number.isNaN(seconds) ? Date.parse(header) - Date.now() : seconds * 1000;
  return Number.isNaN(ms) ? WAIT_MS : Math.min(MAX_WAIT_MS, Math.max(WAIT_MS, ms));
}

const isTimeout = (e: unknown): boolean => e instanceof Error && e.name === 'TimeoutError';

/** One request to Leetify. A log line holds at most the status. */
async function ask(key: string): Promise<Outcome> {
  const failed = (status: number, error: string, waitMs = WAIT_MS): Outcome => ({
    fault: { status, error },
    waitMs,
  });
  let res: Response;
  try {
    res = await fetch(LEETIFY_URL, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const late = isTimeout(e);
    console.warn(late ? 'Leetify did not answer in time.' : 'Leetify could not be reached.');
    return late ? failed(504, 'timeout') : failed(502, 'network');
  }
  if (!res.ok) {
    console.warn(`Leetify gave status ${res.status}.`);
    if (res.status === 401 || res.status === 403) return failed(502, 'key', MAX_WAIT_MS);
    if (res.status === 429)
      return failed(503, 'busy', retryAfterMs(res.headers.get('Retry-After')));
    return failed(502, 'upstream');
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch (e) {
    // The time limit also covers the read of the body.
    const late = isTimeout(e);
    console.warn(late ? 'Leetify did not send the body in time.' : 'Leetify gave no JSON.');
    return late ? failed(504, 'timeout') : failed(502, 'shape');
  }
  const stats = leetifyStats(body);
  // A profile with none of the values is a wrong shape. No cache must keep it.
  if (Object.values(stats).every((v) => v === null)) {
    console.warn('Leetify gave a profile of the wrong shape.');
    return failed(502, 'shape');
  }
  return { stats };
}

/** The response of the Leetify route. */
export async function leetifyResponse(key: string | undefined): Promise<Response> {
  // A missing key is not a fault of Leetify, so it starts no wait.
  if (!key) return faultResponse({ status: 502, error: 'no-key' });
  const now = Date.now();
  // A clock that moved back gives a negative age. Then the copy is not used.
  const age = copy ? now - copy.at : -1;
  if (copy && age >= 0 && age < COPY_MS) return good(copy.stats);
  if (blocked && now < blocked.until) return faultResponse(blocked.fault);
  // Calls that come while a request runs share its outcome.
  pending ??= ask(key).finally(() => (pending = null));
  const outcome = await pending;
  if ('stats' in outcome) {
    copy = { stats: outcome.stats, at: Date.now() };
    blocked = null;
    return good(outcome.stats);
  }
  blocked = { fault: outcome.fault, until: Date.now() + outcome.waitMs };
  return faultResponse(outcome.fault);
}

function good(stats: LeetifyStats): Response {
  return Response.json(stats, {
    headers: {
      'Cache-Control': LEETIFY_BROWSER_CACHE,
      'Vercel-CDN-Cache-Control': LEETIFY_CDN_CACHE,
    },
  });
}
