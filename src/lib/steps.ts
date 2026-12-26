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

const gap = (): Promise<void> =>
  new Promise((resolve) => {
    if ('requestIdleCallback' in globalThis) {
      requestIdleCallback(() => resolve(), { timeout: IDLE_TIMEOUT_MS });
    } else setTimeout(resolve, 16);
  });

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
