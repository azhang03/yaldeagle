// The tracks of the public store: which track a path belongs to, and each track's check, cache
// times, upload token, stale rule, and file size. The store's Worker (feed/) uses this one copy.
// No DOM, no Three.js, and no Cloudflare types, so Vitest can test it.

import type { CheckResult } from './lib/upload-check';
import { checkYaldairUpload } from './yaldair/data/check';
import { YALDAIR_MAX_BYTES } from './yaldair/data/contract';
import { YALDAIR_CACHE_SECONDS, YALDAIR_PATH } from './yaldair/data/feed-paths';
import { checkUpload } from './yaldaq/data/check';
import { FEED_PATH, cacheSeconds } from './yaldaq/data/feed-paths';
import { checkYaldawnUpload } from './yaldawn/data/check';
import { YALDAWN_PATH, yaldawnCacheSeconds } from './yaldawn/data/feed-paths';
import { checkYaldidiUpload } from './yaldidi/data/check';
import { YALDIDI_CACHE_SECONDS, YALDIDI_PATH } from './yaldidi/data/feed-paths';

/** The Worker secrets that hold the upload tokens (feed/src/env.d.ts). */
export type StoreSecret = 'UPLOAD_TOKEN' | 'UPLOAD_TOKEN_YALDIDI' | 'UPLOAD_TOKEN_YALDAIR';

type TrackRules = {
  check: (path: string, data: unknown, nowMs: number) => CheckResult;
  cacheSeconds: (path: string, nowMs: number) => number;
  /** The secret with the upload token of the track. No other token writes its paths. */
  secret: StoreSecret;
  /** True when the stale rule holds: a stored file with a later built_at wins. */
  stale: boolean;
  /** The most bytes of one file. */
  maxBytes: number;
  /**
   * True when the store keeps the checked JSON, written again, and not the bytes of the upload.
   * JSON.parse takes the last of two equal keys, so the raw text can hold a value that no check
   * saw. The older tracks keep their bytes, because their hosts compare them.
   */
  rewrite: boolean;
};

/** The most bytes of a file on a track with no smaller limit of its own. */
const MAX_BYTES = 2_000_000;

/** The four tracks of the store. Each has its own check, cache times, and upload token. */
export const TRACKS = {
  yaldaq: {
    check: checkUpload,
    cacheSeconds,
    secret: 'UPLOAD_TOKEN',
    stale: false,
    maxBytes: MAX_BYTES,
    rewrite: false,
  },
  yaldawn: {
    check: checkYaldawnUpload,
    cacheSeconds: yaldawnCacheSeconds,
    secret: 'UPLOAD_TOKEN',
    stale: true,
    maxBytes: MAX_BYTES,
    rewrite: false,
  },
  yaldidi: {
    check: checkYaldidiUpload,
    cacheSeconds: () => YALDIDI_CACHE_SECONDS,
    secret: 'UPLOAD_TOKEN_YALDIDI',
    stale: true,
    maxBytes: MAX_BYTES,
    rewrite: false,
  },
  yaldair: {
    check: checkYaldairUpload,
    cacheSeconds: () => YALDAIR_CACHE_SECONDS,
    secret: 'UPLOAD_TOKEN_YALDAIR',
    stale: true,
    maxBytes: YALDAIR_MAX_BYTES,
    rewrite: true,
  },
} satisfies Record<string, TrackRules>;
export type Track = keyof typeof TRACKS;

/** The track of a path (relative to the store root), or null for a path outside the store. */
export function trackOf(path: string): Track | null {
  if (YALDIDI_PATH.test(path)) return 'yaldidi';
  if (YALDAWN_PATH.test(path)) return 'yaldawn';
  if (YALDAIR_PATH.test(path)) return 'yaldair';
  if (FEED_PATH.test(path)) return 'yaldaq';
  return null;
}
