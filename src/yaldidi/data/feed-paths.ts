// The paths of the Yaldidi files and their cache time. The dev route in vite.config.ts and the
// store's Worker (feed/) use this one copy. Yaldidi shares the store with YALDAQ and YALDAWN
// and keeps all its files under one prefix. No DOM, no Three.js.

import { DEV_FEED_URL, FEED_URL } from '../../yaldaq/data/feed-paths';

/** The folder of the Yaldidi files in the store. */
export const YALDIDI_PREFIX = 'yaldidi/';

/** The Yaldidi file names, without `.json`. A new file is a new name in this list. */
const FILES = ['now', 'board'];

/** The Yaldidi files, relative to the store root (with the prefix). */
export const YALDIDI_PATH = new RegExp(`^yaldidi/(?:${FILES.join('|')})\\.json$`);

/** The two files: the public lines and the corkboard. */
export const YALDIDI_NOW_PATH = `${YALDIDI_PREFIX}now.json`;
export const YALDIDI_BOARD_PATH = `${YALDIDI_PREFIX}board.json`;

/** The Yaldidi folder on the live site. A file URL is this folder and the path after the prefix. */
export const YALDIDI_FEED_URL = `${FEED_URL}${YALDIDI_PREFIX}`;

/** The Yaldidi folder on the dev server (the dev route in vite.config.ts). */
export const DEV_YALDIDI_FEED_URL = `${DEV_FEED_URL}${YALDIDI_PREFIX}`;

/** Cache seconds for a GET of a Yaldidi file. */
export const YALDIDI_CACHE_SECONDS = 60;
