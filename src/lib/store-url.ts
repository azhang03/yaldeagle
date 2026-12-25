// The root of the public store. All tracks use this one copy (their feed-paths.ts).

/** The store root on the live site. */
export const FEED_URL = 'https://yaldaq-feed.lucharnist.workers.dev/v1/';

/** The store root on the dev server (the dev routes in vite.config.ts). */
export const DEV_FEED_URL = '/feed/v1/';
