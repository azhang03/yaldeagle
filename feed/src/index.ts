// The public store of the YALDAQ feed, the YALDAWN feed, and the Yaldidi files. GET serves the
// files from R2 to every origin. PUT takes uploads from each track's host. The host must send
// the upload token of its track, and the file must pass its track's check, the same check that
// the dev server runs. A path under yaldawn/ belongs to YALDAWN. A path under yaldidi/ belongs
// to Yaldidi. Each other path belongs to YALDAQ.

import { env } from 'cloudflare:workers';
import { checkUpload, type CheckResult } from '../../src/yaldaq/data/check';
import { FEED_PATH, cacheSeconds } from '../../src/yaldaq/data/feed-paths';
import { checkYaldawnUpload, isStale } from '../../src/yaldawn/data/check';
import { YALDAWN_PATH, yaldawnCacheSeconds } from '../../src/yaldawn/data/feed-paths';
import { checkYaldidiUpload } from '../../src/yaldidi/data/check';
import { YALDIDI_CACHE_SECONDS, YALDIDI_PATH } from '../../src/yaldidi/data/feed-paths';

const MAX_BYTES = 2_000_000;
const JSON_TYPE = 'application/json; charset=utf-8';

function json(status: number, body: unknown, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'access-control-allow-origin': '*', 'content-type': JSON_TYPE, ...headers },
  });
}

async function sha256(text: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
}

/** The Worker secrets that hold the upload tokens (env.d.ts). */
type Secret = 'UPLOAD_TOKEN' | 'UPLOAD_TOKEN_YALDIDI';

type TrackRules = {
  check: (path: string, data: unknown, nowMs: number) => CheckResult;
  cacheSeconds: (path: string, nowMs: number) => number;
  /** The secret with the upload token of the track. No other token writes its paths. */
  secret: Secret;
  /** True when the stale rule holds: a stored file with a later built_at wins. */
  stale: boolean;
};

/** The three tracks of the store. Each has its own check, cache times, and upload token. */
const TRACKS = {
  yaldaq: { check: checkUpload, cacheSeconds, secret: 'UPLOAD_TOKEN', stale: false },
  yaldawn: {
    check: checkYaldawnUpload,
    cacheSeconds: yaldawnCacheSeconds,
    secret: 'UPLOAD_TOKEN',
    stale: true,
  },
  yaldidi: {
    check: checkYaldidiUpload,
    cacheSeconds: () => YALDIDI_CACHE_SECONDS,
    secret: 'UPLOAD_TOKEN_YALDIDI',
    stale: true,
  },
} satisfies Record<string, TrackRules>;
type Track = keyof typeof TRACKS;

async function get(request: Request, path: string, track: Track): Promise<Response> {
  const obj = await env.FEED.get(path, { onlyIf: request.headers });
  const cors = { 'access-control-allow-origin': '*' };
  // A missing file is "not there yet". A 204 keeps the page console free of errors.
  if (obj === null) {
    return new Response(null, {
      status: 204,
      headers: { ...cors, 'cache-control': 'public, max-age=20' },
    });
  }
  if (!('body' in obj)) {
    return new Response(null, { status: 304, headers: { ...cors, etag: obj.httpEtag } });
  }
  return new Response(request.method === 'HEAD' ? null : obj.body, {
    status: 200,
    headers: {
      ...cors,
      'content-type': JSON_TYPE,
      etag: obj.httpEtag,
      'cache-control': `public, max-age=${TRACKS[track].cacheSeconds(path, Date.now())}`,
    },
  });
}

async function put(request: Request, path: string, track: Track): Promise<Response> {
  const token = env[TRACKS[track].secret];
  if (!token) return json(503, { error: 'no-token' });
  const [given, wanted] = await Promise.all([
    sha256(request.headers.get('authorization') ?? ''),
    sha256(`Bearer ${token}`),
  ]);
  if (!crypto.subtle.timingSafeEqual(given, wanted)) return json(401, { error: 'unauthorized' });

  if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) {
    return json(413, { error: 'too-large' });
  }
  const text = await request.text();
  if (text.length > MAX_BYTES) return json(413, { error: 'too-large' });

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return json(400, { error: 'bad-json' });
  }
  const result = TRACKS[track].check(path, data, Date.now());
  if (!result.ok) return json(422, { error: result.rule });

  let customMetadata: Record<string, string> | undefined;
  let onlyIf: R2Conditional | undefined;
  if (TRACKS[track].stale) {
    // The check passed, so built_at is an ISO time in UTC. A later stored file wins.
    const builtAt =
      typeof data === 'object' && data !== null && 'built_at' in data ? String(data.built_at) : '';
    const stored = await env.FEED.head(path);
    if (isStale(stored?.customMetadata?.built_at, builtAt)) return json(409, { error: 'stale' });
    customMetadata = { built_at: builtAt };
    // Another upload can land between the head and the put. Then the put stores nothing.
    if (stored) onlyIf = { etagMatches: stored.etag };
  }

  const obj = await env.FEED.put(path, text, {
    httpMetadata: { contentType: JSON_TYPE },
    customMetadata,
    onlyIf,
  });
  if (obj === null) return json(409, { error: 'stale' });
  return json(200, { ok: true, etag: obj.httpEtag });
}

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url);
    const path = pathname.startsWith('/v1/') ? pathname.slice(4) : '';
    const track: Track | null = YALDIDI_PATH.test(path)
      ? 'yaldidi'
      : YALDAWN_PATH.test(path)
        ? 'yaldawn'
        : FEED_PATH.test(path)
          ? 'yaldaq'
          : null;
    if (!track) return json(404, { error: 'not-found' });

    switch (request.method) {
      case 'OPTIONS':
        return new Response(null, {
          status: 204,
          headers: {
            'access-control-allow-origin': '*',
            'access-control-allow-methods': 'GET, HEAD, OPTIONS',
            'access-control-allow-headers': 'if-none-match',
            'access-control-max-age': '86400',
          },
        });
      case 'GET':
      case 'HEAD':
      case 'PUT':
        try {
          return await (request.method === 'PUT'
            ? put(request, path, track)
            : get(request, path, track));
        } catch {
          // An R2 failure. The answer still has the CORS header, so the page logs no CORS error.
          return json(500, { error: 'internal' });
        }
      default:
        return json(405, { error: 'method' });
    }
  },
} satisfies ExportedHandler;
