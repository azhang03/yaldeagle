// The wall clock of the crash view. On the dev server, ?now=<ISO time> fakes it, and the time runs
// on from there. So a sample file with an old time looks like live news.

const fake = import.meta.env.DEV
  ? Date.parse(new URLSearchParams(location.search).get('now') ?? '')
  : NaN;
const loaded = Date.now();

/** The time now in ms. */
export const wallNow = (): number =>
  Number.isNaN(fake) ? Date.now() : fake + (Date.now() - loaded);
