// The plain words for the states and the events, and the number formats. The words are about the
// work in general. All names (labels, projects, stops) come from the feed. No DOM.
import type { EventKind, PcState } from './contract';

/** Every display that jokes about a state also says this plain word. */
export const STATE_WORD: Readonly<Record<PcState, string>> = {
  working: 'Working',
  building: 'Building',
  waiting: 'Standing by',
  limit: 'Weekly limit reached',
  tuning: 'Tuning',
  stopped: 'Needs a person',
  finished: 'List done',
  silent: 'No answer',
};
/** The word for a time with no record. */
export const NO_RECORD = 'No record';

export const EVENT_WORD: Readonly<Record<EventKind, string>> = {
  look: 'Looked, all well',
  no_answer: 'Looked, no answer',
  step_done: 'Step done',
  task_done: 'Task done',
  batch_done: 'Batch done',
  build_start: 'Build starts',
  build_done: 'Build done',
  tuning_start: 'Tuning starts',
  tuning_done: 'Tuning done',
  copy_ok: 'Bags away',
  copy_bad: 'Bags stuck',
  limit_start: 'Weekly limit reached',
  limit_end: 'Limit is over',
  stop: 'Stopped, needs a person',
  resume: 'Goes on',
  restart: 'Restarted',
  list_done: 'List done',
};

/** `12`, `1,716`. A value that is not known is a dash. */
export const num = (n: number | null | undefined): string =>
  n === null || n === undefined ? '–' : n.toLocaleString('en-US', { maximumFractionDigits: 0 });

/** `35%`. */
export const pct = (share: number | null | undefined): string =>
  share === null || share === undefined ? '–' : `${Math.round(share * 100)}%`;

/** `61 million`, `413.7 million`, `38,400`. For a big sum that a person reads. */
export function big(n: number | null): string {
  if (n === null) return '–';
  for (const [size, word] of [
    [1e9, 'billion'],
    [1e6, 'million'],
  ] as const) {
    if (n >= size) {
      return `${(n / size).toLocaleString('en-US', { maximumFractionDigits: 1 })} ${word}`;
    }
  }
  return num(n);
}
