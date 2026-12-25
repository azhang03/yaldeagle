// The paths of the YaldAir files and their cache time. The page, the dev route in
// vite.config.ts, and the store's Worker (feed/) use this one copy. No DOM, no Three.js.

import { DEV_FEED_URL, FEED_URL } from '../../lib/store-url';

/** The folder of the YaldAir files in the store. */
export const YALDAIR_PREFIX = 'yaldair/';

/** The YaldAir files, relative to the store root (with the prefix). */
export const YALDAIR_PATH =
  /^yaldair\/(?:live\.json|route\.json|totals\.json|days\/\d{4}-\d{2}-\d{2}\.json)$/;

/** The YaldAir folder on the live site. */
export const YALDAIR_FEED_URL = `${FEED_URL}${YALDAIR_PREFIX}`;

/** The YaldAir folder on the dev server (the dev route in vite.config.ts). */
export const DEV_YALDAIR_FEED_URL = `${DEV_FEED_URL}${YALDAIR_PREFIX}`;

/** Cache seconds for a GET. Old days too, so a corrected day shows at once. */
export const YALDAIR_CACHE_SECONDS = 60;
