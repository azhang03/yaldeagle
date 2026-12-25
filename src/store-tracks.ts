// The tracks of the public store: which track a path belongs to, and each track's check, cache
// times, upload token, and stale rule. The store's Worker (feed/) uses this one copy. No DOM, no
// Three.js, and no Cloudflare types, so Vitest can test it.

import type { CheckResult } from './lib/upload-check';
import { checkUpload } from './yaldaq/data/check';
import { FEED_PATH, cacheSeconds } from './yaldaq/data/feed-paths';
import { checkYaldawnUpload } from './yaldawn/data/check';
import { YALDAWN_PATH, yaldawnCacheSeconds } from './yaldawn/data/feed-paths';
import { checkYaldidiUpload } from './yaldidi/data/check';
import { YALDIDI_CACHE_SECONDS, YALDIDI_PATH } from './yaldidi/data/feed-paths';

/** The Worker secrets that hold the upload tokens (feed/src/env.d.ts). */
export type StoreSecret = 'UPLOAD_TOKEN' | 'UPLOAD_TOKEN_YALDIDI';

type TrackRules = {
  check: (path: string, data: unknown, nowMs: number) => CheckResult;
  cacheSeconds: (path: string, nowMs: number) => number;
  /** The secret with the upload token of the track. No other token writes its paths. */
  secret: StoreSecret;
  /** True when the stale rule holds: a stored file with a later built_at wins. */
  stale: boolean;
};

/** The three tracks of the store. Each has its own check, cache times, and upload token. */
export const TRACKS = {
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
export type Track = keyof typeof TRACKS;

/** The track of a path (relative to the store root), or null for a path outside the store. */
export function trackOf(path: string): Track | null {
  if (YALDIDI_PATH.test(path)) return 'yaldidi';
  if (YALDAWN_PATH.test(path)) return 'yaldawn';
  if (FEED_PATH.test(path)) return 'yaldaq';
  return null;
}
