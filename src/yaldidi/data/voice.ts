// The voice of the eagle in Nick's room: it polls yaldidi/now.json and picks the line that the
// speech bubble shows next. No DOM, no Three.js.

import { builtAtMs } from '../../yaldawn/data/text-rules';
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
  /**
   * Starts the polls. The first poll comes after `delayMs`, and not before `pollMs` after the
   * last fetch. A second start does nothing.
   */
  start(delayMs?: number): void;
  /** Stops the polls, and a first poll that waits. The voice keeps its file and its shown lines. */
  stop(): void;
  /** One poll now. It never rejects. */
  poll(): Promise<void>;
  /** True when `next()` would give a line. */
  ready(): boolean;
  /** The line to show now, or null. A line that this gives counts as shown. */
  next(): YaldidiLine | null;
  /** The newest file that passed the check, or null before the first one. The status card reads it. */
  file(): YaldidiNow | null;
}

/** A line that can still show, with its time in ms. */
interface Waiting {
  line: YaldidiLine;
  atMs: number;
}

/**
 * The voice of the file at `url`. A 204, a fault, or a file that fails the check gives no new
 * line: the voice keeps the last good file. `now` gives the time in milliseconds.
 *
 * Of the lines of a file that did not show yet, only the newest can show. The others count as
 * shown. So a visitor who comes back after hours hears one line, the last one.
 */
export function createVoice(
  url: string,
  opts: { pollMs?: number; now?: () => number; fetch?: typeof fetch } = {},
): Voice {
  const pollMs = opts.pollMs ?? 120000;
  const now = opts.now ?? Date.now;
  const fetchFn: typeof fetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));

  /** The ids of the lines that showed in this page load, or that must not show. */
  const shown = new Set<string>();
  /** The line that can show next, and the facts of its file. */
  let waiting: Waiting | null = null;
  let builtMs = NaN;
  let awake = false;
  let last: YaldidiNow | null = null;

  let timer: ReturnType<typeof setTimeout> | undefined;
  let polling: Promise<void> | null = null;
  let lastFetch = -Infinity;

  function accept(data: YaldidiNow): void {
    last = data;
    builtMs = builtAtMs(data.built_at);
    awake = data.state === 'awake';
    waiting = null;
    for (const line of data.lines) {
      if (shown.has(line.id)) continue;
      const atMs = builtAtMs(line.at);
      if (!waiting || atMs > waiting.atMs) {
        if (waiting) shown.add(waiting.line.id);
        waiting = { line, atMs };
      } else {
        shown.add(line.id);
      }
    }
  }

  async function fetchOnce(): Promise<void> {
    lastFetch = now();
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

  function tick(): void {
    void poll();
    timer = setTimeout(tick, pollMs);
  }

  function pick(): YaldidiLine | null {
    if (!waiting || !awake) return null;
    const t = now();
    if (!(t - builtMs < VOICE_FILE_MAX_AGE_MS)) return null;
    if (!(t - waiting.atMs < VOICE_LINE_MAX_AGE_MS)) return null;
    return waiting.line;
  }

  return {
    start(delayMs = 0) {
      if (timer !== undefined) return;
      timer = setTimeout(tick, Math.max(delayMs, lastFetch + pollMs - now()));
    },
    stop() {
      clearTimeout(timer);
      timer = undefined;
    },
    poll,
    ready: () => pick() !== null,
    next() {
      const line = pick();
      if (line) {
        shown.add(line.id);
        waiting = null;
      }
      return line;
    },
    file: () => last,
  };
}
