// The contract of the Yaldidi file in the store, yaldidi/now.json: its types, its limits, and
// its fixed lists. The mind (a separate repo) writes the file. The upload check (check.ts)
// holds each limit and each list. No DOM, no Three.js.

/** The schema number of the file. */
export const YALDIDI_SCHEMA = 1;

/** The value of the top-level `track` key. */
export const YALDIDI_TRACK = 'yaldidi';

/** The most lines that the file can hold. The newest lines stay. */
export const YALDIDI_MAX_LINES = 8;

/** The most characters (Unicode code points) of a line's text. */
export const YALDIDI_MAX_TEXT = 140;

/** The most characters (Unicode code points) of the wish. */
export const YALDIDI_MAX_WISH = 40;

/** The lowest and the highest mood level. The level is a whole number. */
export const YALDIDI_MOOD_MIN = 0;
export const YALDIDI_MOOD_MAX = 100;

/** The states of the mind. */
export const YALDIDI_STATES = ['awake', 'asleep'] as const;
export type YaldidiState = (typeof YALDIDI_STATES)[number];

/** The five mood words, from the lowest level to the highest. */
export const YALDIDI_MOOD_WORDS = ['grumpy', 'bored', 'content', 'happy', 'delighted'] as const;
export type YaldidiMoodWord = (typeof YALDIDI_MOOD_WORDS)[number];

/** The fixed causes of a mood. The mind's code writes them. No text of a person is in them. */
export const YALDIDI_MOOD_CAUSES = [
  'a friend talked to it',
  'it pinned a note',
  'someone left it a note',
  'it let a note go',
  'its wish was granted',
  'its wish was declined',
  'nobody talked to it today',
  'a quiet day',
] as const;
export type YaldidiMoodCause = (typeof YALDIDI_MOOD_CAUSES)[number];

/** One public line. */
export type YaldidiLine = {
  /** The time of the line in the compact form, for example 20261212T201500Z. */
  id: string;
  /** The time of the line as an ISO time in UTC, for example 2026-12-12T20:15:00Z. */
  at: string;
  text: string;
};

/** The mood. Code computes it from events. */
export type YaldidiMood = {
  /** A whole number from 0 to 100. */
  level: number;
  word: YaldidiMoodWord;
  because: YaldidiMoodCause;
};

/** The file yaldidi/now.json. */
export type YaldidiNow = {
  schema: typeof YALDIDI_SCHEMA;
  track: typeof YALDIDI_TRACK;
  /** The time of the build as an ISO time in UTC. The mind sends a new file each 15 minutes. */
  built_at: string;
  state: YaldidiState;
  mood?: YaldidiMood;
  /** The name of the newest open ask. */
  wish?: string;
  /** The last public lines, at most 8. */
  lines: YaldidiLine[];
};

/** The keys that each object of the file can hold. The check refuses each other key. */
export const YALDIDI_NOW_KEYS = [
  'schema',
  'track',
  'built_at',
  'state',
  'mood',
  'wish',
  'lines',
] as const satisfies readonly (keyof YaldidiNow)[];
export const YALDIDI_LINE_KEYS = [
  'id',
  'at',
  'text',
] as const satisfies readonly (keyof YaldidiLine)[];
export const YALDIDI_MOOD_KEYS = [
  'level',
  'word',
  'because',
] as const satisfies readonly (keyof YaldidiMood)[];
