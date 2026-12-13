// The feed of the corkboard in Nick's room: it fetches yaldidi/board.json and keeps the last file
// that passed the store's check. The room fetches it once when it loads (for the paper squares of
// the small board), and the open board fetches it at the open and each 2 minutes. No DOM, no
// Three.js.

import { checkYaldidiUpload } from './check';
import type { YaldidiBoard } from './contract';
import { YALDIDI_BOARD_PATH } from './feed-paths';

/** The time between two fetches while the board is open (ms). */
export const BOARD_POLL_MS = 2 * 60 * 1000;

export interface BoardFeed {
  /** One fetch now. It never rejects. A call during a fetch gets that fetch. */
  load(): Promise<void>;
  /** One fetch now, then one each `pollMs`, until `stop()`. A second start does nothing. */
  start(): void;
  stop(): void;
  /** The newest file that passed the check, or null before the first one. */
  board(): YaldidiBoard | null;
  /** Calls `listener` with each file that passed the check and differs from the last one. */
  onChange(listener: (board: YaldidiBoard) => void): void;
}

/**
 * The guard of the board file: the file, when it passes the store's check, or null. The page
 * shows no file that the store would refuse.
 */
export function guardBoard(data: unknown, nowMs: number): YaldidiBoard | null {
  return checkYaldidiUpload(YALDIDI_BOARD_PATH, data, nowMs).ok ? (data as YaldidiBoard) : null;
}

/**
 * The feed of the file at `url`. A 204 (no file yet), a fault, or a file that fails the guard
 * keeps the last good file.
 */
export function createBoardFeed(
  url: string,
  opts: { pollMs?: number; now?: () => number; fetch?: typeof fetch } = {},
): BoardFeed {
  const pollMs = opts.pollMs ?? BOARD_POLL_MS;
  const now = opts.now ?? Date.now;
  const fetchFn: typeof fetch = opts.fetch ?? ((input, init) => globalThis.fetch(input, init));

  let last: YaldidiBoard | null = null;
  let lastText = '';
  let loading: Promise<void> | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;
  const listeners: ((board: YaldidiBoard) => void)[] = [];

  async function fetchOnce(): Promise<void> {
    try {
      const res = await fetchFn(url, { cache: 'no-cache' });
      if (res.status !== 200) return;
      const text = await res.text();
      if (text === lastText) return;
      const board = guardBoard(JSON.parse(text), now());
      if (!board) return;
      last = board;
      lastText = text;
      for (const listener of listeners) listener(board);
    } catch {
      // A fault keeps the last good file. The next fetch tries again.
    }
  }

  function load(): Promise<void> {
    loading ??= fetchOnce().finally(() => {
      loading = null;
    });
    return loading;
  }

  return {
    load,
    start() {
      if (timer !== undefined) return;
      void load();
      timer = setInterval(() => void load(), pollMs);
    },
    stop() {
      clearInterval(timer);
      timer = undefined;
    },
    board: () => last,
    onChange(listener) {
      listeners.push(listener);
    },
  };
}
