// The feed client of the crash: it polls the store, keeps the files that the page needs, and
// tells the page when they change. No DOM.
//
// Every file must pass the upload check (check.ts) here too. A file that fails is ignored, and
// the last good one stays. A 204 means that the file is not in the store: the client forgets it
// at once, so a file that was taken out of the store also leaves the open pages.
import type { DayFile, LiveFile, Pc, PcId, RouteFile, TotalsFile } from './contract';
import { checkYaldairUpload } from './check';
import { YALDAIR_PREFIX } from './feed-paths';

/** `empty`: the store has no live file. `offline`: no answer yet, and no data. */
export type FeedStatus = 'connecting' | 'empty' | 'live' | 'offline';

/** All files that the client holds now. A new object comes with each change. */
export interface Files {
  readonly live: LiveFile;
  readonly days: ReadonlyMap<string, DayFile>;
  readonly route: RouteFile | null;
  readonly totals: TotalsFile | null;
  /** The full hour before the one of `live`. The page plays behind, so it still needs it. */
  readonly hourBefore: ReadonlyMap<PcId, Pc['hour']>;
}

export interface Feed {
  readonly status: FeedStatus;
  readonly files: Files | null;
  start(): void;
  stop(): void;
  /** Loads a day file (for the replay) and keeps it fresh. */
  loadDay(day: string): Promise<void>;
  onChange(fn: () => void): () => void;
}

const POLL_MS = 60_000;
/** The host writes the day file of today each 10 minutes. */
const DAY_MS = 10 * 60_000;
const ROUTE_MS = 5 * 60_000;
const TOTALS_MS = 60 * 60_000;
/** A request that never ends would stop all later ones. */
const WAIT_MS = 20_000;

/** A good file, a file that is not in the store, or no usable answer. */
type Got<T> = { ok: true; file: T | null } | { ok: false };

/** The day before a date (`YYYY-MM-DD`). */
export const dayBefore = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) - 864e5).toISOString().slice(0, 10);

export function createFeed(
  base: string,
  opts: { fetch?: typeof fetch; now?: () => number } = {},
): Feed {
  const fetchFn: typeof fetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));
  const now = opts.now ?? Date.now;

  let status: FeedStatus = 'connecting';
  let files: Files | null = null;
  let live: LiveFile | null = null;
  let route: RouteFile | null = null;
  let totals: TotalsFile | null = null;
  const days = new Map<string, DayFile>();
  const hourBefore = new Map<PcId, Pc['hour']>();
  /** The days that the page asked for. The client keeps these fresh. */
  const wanted = new Set<string>();
  /** The time of the last good answer for each path. */
  const asked = new Map<string, number>();
  let timer: ReturnType<typeof setInterval> | undefined;
  let queue: Promise<void> = Promise.resolve();
  let pollWaits = false;
  const listeners = new Set<() => void>();

  const emit = (): void => {
    for (const fn of listeners) fn();
  };

  async function get<T>(path: string): Promise<Got<T>> {
    try {
      const r = await fetchFn(base + path, {
        cache: 'no-cache',
        signal: AbortSignal.timeout(WAIT_MS),
      });
      if (r.status !== 200) {
        // Read the body (empty for a 204). Else the browser logs a failed request.
        await r.text();
        return r.status === 204 ? { ok: true, file: null } : { ok: false };
      }
      const data: unknown = await r.json();
      // The store refused a file from the future already. The clock of a visitor can be wrong.
      const good = checkYaldairUpload(YALDAIR_PREFIX + path, data, Infinity);
      return good.ok ? { ok: true, file: data as T } : { ok: false };
    } catch {
      return { ok: false };
    }
  }

  const due = (path: string, everyMs: number): boolean => {
    const at = asked.get(path);
    return at === undefined || now() - at >= everyMs;
  };

  async function refreshDay(day: string): Promise<void> {
    const path = `days/${day}.json`;
    const have = days.get(day);
    if (have?.complete && asked.has(path)) return;
    if (!due(path, DAY_MS)) return;
    const got = await get<DayFile>(path);
    if (!got.ok) return;
    asked.set(path, now());
    if (got.file) days.set(day, got.file);
    else days.delete(day);
  }

  function publish(): void {
    if (!live) return;
    files = { live, days: new Map(days), route, totals, hourBefore: new Map(hourBefore) };
    status = 'live';
    emit();
  }

  function forget(next: FeedStatus): void {
    const changed = status !== next || files !== null;
    status = next;
    files = live = route = totals = null;
    days.clear();
    hourBefore.clear();
    asked.clear();
    if (changed) emit();
  }

  async function poll(): Promise<void> {
    const got = await get<LiveFile>('live.json');
    if (!got.ok) {
      // With data, the page keeps it: the age of the file tells the visitor.
      if (!files && status !== 'offline') {
        status = 'offline';
        emit();
      }
      return;
    }
    if (!got.file) {
      forget('empty');
      return;
    }
    const next = got.file;
    if (live && live.days_rev !== next.days_rev) {
      // An old day was replaced: ask again for each day file.
      for (const path of [...asked.keys()]) if (path.startsWith('days/')) asked.delete(path);
    }
    for (const old of live?.pcs ?? []) {
      const pc = next.pcs.find((p) => p.id === old.id);
      if (old.hour && old.hour.from !== pc?.hour?.from) hourBefore.set(old.id, old.hour);
    }
    live = next;
    const listed = new Set(next.days);
    for (const day of [...days.keys()]) if (!listed.has(day)) days.delete(day);
    // The live file holds 30 minutes. The day of its build and the day before hold the rest.
    const today = next.built_at.slice(0, 10);
    const need = new Set([today, dayBefore(today), ...wanted].filter((d) => listed.has(d)));
    await Promise.all([
      ...[...need].map(refreshDay),
      due('route.json', ROUTE_MS)
        ? get<RouteFile>('route.json').then((r) => {
            if (!r.ok) return;
            asked.set('route.json', now());
            route = r.file;
          })
        : null,
      due('totals.json', TOTALS_MS)
        ? get<TotalsFile>('totals.json').then((r) => {
            if (!r.ok) return;
            asked.set('totals.json', now());
            totals = r.file;
          })
        : null,
    ]);
    publish();
  }

  /** Work runs one at a time, so a poll and a day load never mix their files. */
  const run = (job: () => Promise<void>): Promise<void> => {
    queue = queue.then(job).catch(() => {});
    return queue;
  };
  function pollOnce(): void {
    if (pollWaits) return;
    pollWaits = true;
    void run(() => {
      pollWaits = false;
      return poll();
    });
  }

  return {
    get status() {
      return status;
    },
    get files() {
      return files;
    },
    start() {
      if (timer !== undefined) return;
      pollOnce();
      timer = setInterval(pollOnce, POLL_MS);
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
    },
    loadDay(day) {
      wanted.add(day);
      return run(async () => {
        if (!live?.days.includes(day)) return;
        await refreshDay(day);
        publish();
      });
    },
    onChange(fn) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
  };
}
