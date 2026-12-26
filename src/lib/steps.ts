// A long build in small steps, so the page keeps its frames while a view gets ready.

/** A build that stops at each `yield`. Other work of the page can run there. */
export type Steps<T> = Generator<void, T>;

/** The build runs for this long before it lets the page draw (ms). One step can be longer. */
const BUDGET_MS = 6;
/** On a busy page there is no idle time. The build then goes on after this time (ms). */
const IDLE_TIMEOUT_MS = 30;

/** Runs the whole build at once. */
export function runNow<T>(steps: Steps<T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** What the builds wait for now. null: they go on. */
let hold: Promise<unknown> | null = null;

/** The builds wait until `until` ends. A lift uses this, because it needs all frames. */
export async function holdBuilds(until: Promise<unknown>): Promise<void> {
  hold = until;
  try {
    await until;
  } finally {
    if (hold === until) hold = null;
  }
}

/** The next free time of the page. */
export async function gap(): Promise<void> {
  // A lift can start during the wait, so look again after it.
  do {
    await hold;
    await new Promise<void>((resolve) => {
      if ('requestIdleCallback' in globalThis) {
        requestIdleCallback(() => resolve(), { timeout: IDLE_TIMEOUT_MS });
      } else setTimeout(resolve, 16);
    });
  } while (hold);
}

/** The next frame of the page. A hidden tab has no frames, so there the work just goes on. */
export async function nextFrame(): Promise<void> {
  do {
    await hold;
    await new Promise<void>((resolve) => {
      if (document.hidden) setTimeout(resolve);
      else requestAnimationFrame(() => resolve());
    });
  } while (hold);
}

/** Runs the build in the time that the frames of the page leave free. */
export async function runBetweenFrames<T>(steps: Steps<T>): Promise<T> {
  let until = 0;
  for (;;) {
    if (performance.now() >= until) {
      await gap();
      until = performance.now() + BUDGET_MS;
    }
    const step = steps.next();
    if (step.done) return step.value;
  }
}
