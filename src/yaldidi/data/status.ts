// The state of Yaldidi for the status card: awake or asleep, the mood, the wish, and the last
// line, or "away". It reads the newest file that the voice accepted. No DOM, no Three.js.

import { builtAtMs } from '../../yaldawn/data/text-rules';
import {
  YALDIDI_MOOD_WORDS,
  type YaldidiMood,
  type YaldidiNow,
  type YaldidiState,
} from './contract';
import { VOICE_FILE_MAX_AGE_MS } from './voice';

/** What the card shows. Away: no file, or a file older than 45 minutes. */
export type YaldidiStatus =
  | { away: true }
  | {
      away: false;
      state: YaldidiState;
      /** Absent in the file: null. */
      mood: YaldidiMood | null;
      /** Absent in the file: null. */
      wish: string | null;
      /** The newest line of the file by its time, or null when the file has no line. */
      line: { text: string; atMs: number } | null;
    };

/**
 * The status from the newest accepted file at the time `nowMs`. The voice accepts only a file
 * that passes the check, so a file that fails it never comes here.
 */
export function yaldidiStatus(file: YaldidiNow | null, nowMs: number): YaldidiStatus {
  if (!file || !(nowMs - builtAtMs(file.built_at) < VOICE_FILE_MAX_AGE_MS)) return { away: true };
  let line: { text: string; atMs: number } | null = null;
  for (const l of file.lines) {
    const atMs = builtAtMs(l.at);
    if (!line || atMs > line.atMs) line = { text: l.text, atMs };
  }
  return {
    away: false,
    state: file.state,
    mood: file.mood ?? null,
    wish: file.wish ?? null,
    line,
  };
}

/** The step of the mood bar, from 1 (grumpy) to 5 (delighted). */
export function moodStep(mood: YaldidiMood): number {
  return YALDIDI_MOOD_WORDS.indexOf(mood.word) + 1;
}

const MIN = 60 * 1000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

/** The age of a line as short text: "just now", "12 min ago", "2 h ago", or "3 d ago". */
export function ageText(ageMs: number): string {
  if (!(ageMs >= MIN)) return 'just now';
  if (ageMs < HOUR) return `${Math.floor(ageMs / MIN)} min ago`;
  if (ageMs < 2 * DAY) return `${Math.floor(ageMs / HOUR)} h ago`;
  return `${Math.floor(ageMs / DAY)} d ago`;
}
