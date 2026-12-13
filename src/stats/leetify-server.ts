// The server side of the Leetify route: api/leetify.ts on Vercel and the dev server. It calls
// Leetify with the key and answers with only the four values that the page shows. The key never
// goes into an answer, an error text, or a log line. This file has no DOM and no Three.js.
import { leetifyStats } from './leetify.js';
import { STEAM_ID } from './steam.js';

export const LEETIFY_URL = `https://api-public.cs-prod.leetify.com/v3/profile?steam64_id=${STEAM_ID}`;

/**
 * Vercel's CDN asks Leetify at most once in 2 hours for each region, and may then give the old
 * answer for 1 more hour while it gets a new one. So no visitor gets data older than 3 hours.
 * Leetify's rules let a site keep their data for at most 8 hours, and their limits are 60
 * requests a minute and 10,000 a day for each key.
 */
export const LEETIFY_CACHE = 'public, s-maxage=7200, stale-while-revalidate=3600';
const TIMEOUT_MS = 8000;

/** An answer with an error word. The CDN does not keep it, so the next visitor tries again. */
function fault(status: number, error: string): Response {
  return Response.json({ error }, { status, headers: { 'Cache-Control': 'no-store' } });
}

/** The response of the Leetify route. */
export async function leetifyResponse(key: string | undefined): Promise<Response> {
  if (!key) return fault(502, 'no-key');
  let res: Response;
  try {
    res = await fetch(LEETIFY_URL, {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    const late = e instanceof Error && e.name === 'TimeoutError';
    console.warn(late ? 'Leetify did not answer in time.' : 'Leetify could not be reached.');
    return late ? fault(504, 'timeout') : fault(502, 'network');
  }
  if (!res.ok) {
    console.warn(`Leetify gave status ${res.status}.`);
    if (res.status === 401 || res.status === 403) return fault(502, 'key');
    if (res.status === 429) return fault(503, 'busy');
    return fault(502, 'upstream');
  }
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    console.warn('Leetify gave no JSON.');
    return fault(502, 'shape');
  }
  const stats = leetifyStats(body);
  // A profile with none of the values is a wrong shape. The CDN must not keep it.
  if (Object.values(stats).every((v) => v === null)) {
    console.warn('Leetify gave a profile of the wrong shape.');
    return fault(502, 'shape');
  }
  return Response.json(stats, { headers: { 'Cache-Control': LEETIFY_CACHE } });
}
