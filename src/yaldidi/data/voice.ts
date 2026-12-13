// The voice of the eagle in Nick's room: it polls yaldidi/now.json and picks the line that the
// speech bubble shows next. No DOM, no Three.js.

import { builtAtMs } from '../../yaldawn/data/check';
import { checkYaldidiUpload } from './check';
import type { YaldidiLine, YaldidiNow } from './contract';
import { YALDIDI_PREFIX } from './feed-paths';

/** A line shows only while it is younger than this. */
export const VOICE_LINE_MAX_AGE_MS = 6 * 60 * 60 * 1000;

/** A file gives lines only while its `built_at` is younger than this. */
export const VOICE_FILE_MAX_AGE_MS = 45 * 60 * 1000;

/** The path of the file in the store, for the check. */
const PATH = `${YALDIDI_PREFIX}now.json`;

export interface Voice {
  /** Polls now, and then each `pollMs`. A second start does nothing. */
  start(): void;
  /** Stops the polls. The voice keeps its file and the lines that it gave. */
  stop(): void;
  /** One poll now. It never rejects. */
  poll(): Promise<void>;
  /** True when `next()` would give a line. */
  ready(): boolean;
  /** The line to show now, or null. A line that this gives counts as shown. */
  next(): YaldidiLine | null;
}

/**
 * The voice of the file at `url`. A 204, a fault, or a file that fails the check gives no new
 * line: the voice keeps the last good file. `now` gives the time in milliseconds.
 */
export function createVoice(
  url: string,
  opts: { pollMs?: number; now?: () => number; fetch?: typeof fetch } = {},
): Voice {
  const pollMs = opts.pollMs ?? 120000;
  const now = opts.now ?? Date.now;
  const fetchFn: typeof fetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));

  let file: YaldidiNow | null = null;
  /** The ids of the lines that showed in this page load, or that must not show. */
  const shown = new Set<string>();
  let timer: ReturnType<typeof setInterval> | undefined;
  let polling: Promise<void> | null = null;

  /** The newest line of the list, by its time. */
  function newest(
    lines: readonly YaldidiLine[],
    fits: (l: YaldidiLine) => boolean,
  ): YaldidiLine | null {
    let best: YaldidiLine | null = null;
    let bestAt = -Infinity;
    for (const line of lines) {
      const at = builtAtMs(line.at);
      if (fits(line) && at > bestAt) {
        best = line;
        bestAt = at;
      }
    }
    return best;
  }

  function accept(data: YaldidiNow): void {
    // In the first file only the newest line counts. A visitor does not hear old news.
    if (!file) {
      const top = newest(data.lines, () => true);
      for (const line of data.lines) if (line !== top) shown.add(line.id);
    }
    file = data;
  }

  async function fetchOnce(): Promise<void> {
    try {
      const res = await fetchFn(url, { cache: 'no-cache' });
      if (res.status !== 200) return;
      const data: unknown = await res.json();
      if (checkYaldidiUpload(PATH, data, now()).ok) accept(data as YaldidiNow);
    } catch {
      // A fault keeps the last good file. The next poll tries again.
    }
  }

  function poll(): Promise<void> {
    polling ??= fetchOnce().finally(() => {
      polling = null;
    });
    return polling;
  }

  function pick(): YaldidiLine | null {
    if (!file || file.state !== 'awake') return null;
    const t = now();
    if (!(t - builtAtMs(file.built_at) < VOICE_FILE_MAX_AGE_MS)) return null;
    return newest(
      file.lines,
      (line) => !shown.has(line.id) && t - builtAtMs(line.at) < VOICE_LINE_MAX_AGE_MS,
    );
  }

  return {
    start() {
      if (timer !== undefined) return;
      void poll();
      timer = setInterval(() => void poll(), pollMs);
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
    },
    poll,
    ready: () => pick() !== null,
    next() {
      const line = pick();
      if (line) shown.add(line.id);
      return line;
    },
  };
}
