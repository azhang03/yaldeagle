// The feed client of YALDAWN: it polls live.json, keeps the files that the view loaded, and loads
// them again when the feed changes. No DOM.
//
// The store answers 200 with the JSON of a file, or 204 when the file is not there yet. A file
// that fails its guard counts as missing. Each file carries `built_at`, and live.json's
// `built_at` changes with each build that changes a file. So the client loads the files that can
// change again only when live.json's `built_at` changes.
import {
  isArmFile,
  isCompareFile,
  isDayFile,
  isHealthFile,
  isLive,
  isReviewFile,
  isTradesFile,
  type ArmFile,
  type CompareFile,
  type DayFile,
  type FileHead,
  type HealthFile,
  type LiveFile,
  type ReviewFile,
  type TradesFile,
} from './contract';
import { YALDAWN_PATH, YALDAWN_PREFIX } from './feed-paths';

/**
 * `empty`: the store has no live.json. `offline`: the last poll failed; the files in memory
 * stay. `offline` with `live === null` means the poll failed and nothing is in memory.
 */
export type FeedStatus = 'connecting' | 'empty' | 'ok' | 'offline';

/** The files in memory. The maps are live views: they change as files load. */
export interface FeedFiles {
  readonly live: LiveFile | null;
  /** By arm name. */
  readonly arms: ReadonlyMap<string, ArmFile>;
  /** By session. */
  readonly days: ReadonlyMap<string, DayFile>;
  /** By month (YYYY-MM). */
  readonly trades: ReadonlyMap<string, TradesFile>;
  /** By session. */
  readonly reviews: ReadonlyMap<string, ReviewFile>;
  readonly compare: CompareFile | null;
  readonly health: HealthFile | null;
}

export interface Feed {
  readonly status: FeedStatus;
  readonly live: LiveFile | null;
  readonly files: FeedFiles;
  /** Polls now and then at each interval, while the view is active. */
  start(): void;
  stop(): void;
  /** One poll now. Resolves when the poll and the loads it starts end. */
  refresh(): Promise<void>;
  /**
   * Each loader resolves to the file, or to null when the store has no file (204), the file
   * fails its guard, or the key does not fit the store's paths. When the request fails (a
   * network error, or an answer other than 200 or 204), it resolves to the copy in memory, and
   * rejects with an Error when there is none. A rejected load is not kept: the next call tries
   * again.
   */
  arm(name: string): Promise<ArmFile | null>;
  day(session: string): Promise<DayFile | null>;
  trades(month: string): Promise<TradesFile | null>;
  review(session: string): Promise<ReviewFile | null>;
  compare(): Promise<CompareFile | null>;
  health(): Promise<HealthFile | null>;
  /** Calls `fn` after each change of the status or of a file. Returns the function to stop. */
  onChange(fn: () => void): () => void;
}

type Got = { kind: 'file'; data: unknown } | { kind: 'none' } | { kind: 'error' };

/** One file kind: where its files are, how to check one, and the files in memory. */
interface Kind<T extends FileHead> {
  path: (key: string) => string;
  accept: (x: unknown, key: string) => x is T;
  files: Map<string, T>;
  /** Keys that answered 204 (or a bad file) since live.json's `built_at` last changed. */
  absent: Set<string>;
  pending: Map<string, Promise<T | null>>;
}

function kind<T extends FileHead>(
  path: (key: string) => string,
  accept: (x: unknown, key: string) => x is T,
): Kind<T> {
  return { path, accept, files: new Map(), absent: new Set(), pending: new Map() };
}

/** The key of the files that have only one copy (compare.json, health.json). */
const ONE = '';

export function createFeed(
  base: string,
  opts: { fetch?: typeof fetch; pollMs?: number } = {},
): Feed {
  const fetchFn: typeof fetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const pollMs = opts.pollMs ?? 60000;

  let status: FeedStatus = 'connecting';
  let live: LiveFile | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  let polling: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  /** While above 0, changes wait and the listeners hear of them once at the end. */
  let hold = 0;
  let dirty = false;
  /** Rises with each new build (and when the store loses live.json). */
  let generation = 0;

  const arms = kind(
    (a) => `arms/${a}.json`,
    (x, a): x is ArmFile => isArmFile(x) && x.arm === a,
  );
  const days = kind(
    (s) => `days/${s}.json`,
    (x, s): x is DayFile => isDayFile(x) && x.session === s,
  );
  const trades = kind(
    (m) => `trades/${m}.json`,
    (x, m): x is TradesFile => isTradesFile(x) && x.month === m,
  );
  const reviews = kind(
    (s) => `reviews/${s}.json`,
    (x, s): x is ReviewFile => isReviewFile(x) && x.session === s,
  );
  const compare = kind(() => 'compare.json', isCompareFile);
  const health = kind(() => 'health.json', isHealthFile);
  const kinds = [arms, days, trades, reviews, compare, health];

  function changed(): void {
    dirty = true;
    if (hold > 0) return;
    dirty = false;
    for (const fn of listeners) fn();
  }

  function setStatus(next: FeedStatus): void {
    if (status === next) return;
    status = next;
    changed();
  }

  async function get(path: string): Promise<Got> {
    try {
      const r = await fetchFn(base + path, { cache: 'no-cache' });
      if (r.status !== 200) {
        // Read the body (empty for a 204). Else the browser cancels the request and logs it as
        // a failed request.
        await r.text();
        return r.status === 204 ? { kind: 'none' } : { kind: 'error' };
      }
      try {
        return { kind: 'file', data: await r.json() };
      } catch {
        // A body that is not JSON is a bad file: it counts as missing.
        return { kind: 'none' };
      }
    } catch {
      return { kind: 'error' };
    }
  }

  /**
   * Gets one file. With no `force`, a file in memory (or a key that answered 204) gives its
   * answer with no request. A request that is under way serves each call for its file. A failed
   * request gives the file in memory, and rejects when there is none; it is not kept, so the
   * next call tries again. A request that started before a new build loads again, so an old
   * answer never lands after the build.
   */
  function load<T extends FileHead>(k: Kind<T>, key: string, force = false): Promise<T | null> {
    const pending = k.pending.get(key);
    if (pending) return pending;
    if (!force) {
      const file = k.files.get(key);
      if (file) return Promise.resolve(file);
      if (k.absent.has(key)) return Promise.resolve(null);
    }
    const path = k.path(key);
    if (!YALDAWN_PATH.test(YALDAWN_PREFIX + path)) return Promise.resolve(null);
    const gen = generation;
    const p = get(path).then((g): T | null | Promise<T | null> => {
      k.pending.delete(key);
      if (gen !== generation) return load(k, key, true);
      const old = k.files.get(key) ?? null;
      if (g.kind === 'error') {
        if (old) return old;
        throw new Error(`The feed file ${path} could not be loaded.`);
      }
      if (g.kind === 'file' && k.accept(g.data, key)) {
        const file = g.data;
        k.absent.delete(key);
        if (old?.built_at !== file.built_at) {
          k.files.set(key, file);
          changed();
        }
        return k.files.get(key) ?? file;
      }
      k.absent.add(key);
      if (k.files.delete(key)) changed();
      return null;
    });
    k.pending.set(key, p);
    return p;
  }

  function clear(): void {
    generation++;
    live = null;
    for (const k of kinds) {
      k.files.clear();
      k.absent.clear();
    }
  }

  /** A load that the poll starts. A failure leaves the file as it is and does not fail the poll. */
  const quiet = (p: Promise<unknown>): Promise<unknown> => p.catch(() => null);

  async function poll(): Promise<void> {
    const g = await get('live.json');
    if (g.kind === 'error') {
      setStatus('offline');
      return;
    }
    if (g.kind === 'none' || !isLive(g.data)) {
      const had = live !== null;
      clear();
      if (had) changed();
      setStatus('empty');
      return;
    }
    const next = g.data;
    const fresh = live?.built_at !== next.built_at;
    live = next;
    setStatus('ok');
    const names = new Set(next.arms.map((a) => a.arm));
    for (const a of [...arms.files.keys()]) {
      if (!names.has(a) && arms.files.delete(a)) changed();
    }
    if (!fresh) {
      // Same build: only the arm files that did not load yet.
      await Promise.all([...names].map((a) => quiet(load(arms, a))));
      return;
    }
    changed();
    // A new build can add files that answered 204 before.
    generation++;
    for (const k of kinds) k.absent.clear();
    const newestMonth = next.months.reduce<string | null>(
      (m, row) => (m === null || row.month > m ? row.month : m),
      null,
    );
    const jobs: Promise<unknown>[] = [...names].map((a) => load(arms, a, true));
    if (compare.files.has(ONE)) jobs.push(load(compare, ONE, true));
    if (health.files.has(ONE)) jobs.push(load(health, ONE, true));
    if (newestMonth !== null && trades.files.has(newestMonth)) {
      jobs.push(load(trades, newestMonth, true));
    }
    for (const [s, d] of days.files) if (!d.complete) jobs.push(load(days, s, true));
    await Promise.all(jobs.map(quiet));
  }

  function refresh(): Promise<void> {
    if (polling) return polling;
    hold++;
    polling = poll()
      .catch(() => setStatus('offline'))
      .finally(() => {
        polling = null;
        hold--;
        if (hold === 0 && dirty) changed();
      });
    return polling;
  }

  const files: FeedFiles = {
    get live() {
      return live;
    },
    arms: arms.files,
    days: days.files,
    trades: trades.files,
    reviews: reviews.files,
    get compare() {
      return compare.files.get(ONE) ?? null;
    },
    get health() {
      return health.files.get(ONE) ?? null;
    },
  };

  return {
    get status() {
      return status;
    },
    get live() {
      return live;
    },
    files,
    start() {
      if (timer !== undefined) return;
      void refresh();
      timer = setInterval(() => void refresh(), pollMs);
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
    },
    refresh,
    arm: (name) => load(arms, name),
    // A complete day file does not change, so no call loads it twice.
    day: (session) => load(days, session),
    trades: (month) => load(trades, month),
    review: (session) => load(reviews, session),
    compare: () => load(compare, ONE),
    health: () => load(health, ONE),
    onChange(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
