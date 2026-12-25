// The upload check of the YaldAir files in the public store. The Worker (feed/) and the dev
// route in vite.config.ts run it on every file under yaldair/, and the page runs it on every file
// that it reads. The list of keys is closed: a key that the contract does not name fails.
//
// Each file kind has a shape. The type of a shape comes from the contract, so the compiler
// refuses a shape that lacks a key of the contract or has one more.

import { isPlainObject, type CheckResult } from '../../lib/upload-check';
import { YALDAWN_REFUSED_TEXT } from '../../yaldawn/data/text-rules';
import {
  DAY_KINDS,
  LEG_STATES,
  LIVE_KINDS,
  MAX_DAYS,
  MAX_DAY_EVENTS,
  MAX_DAY_ROWS,
  MAX_ITEMS,
  MAX_LABEL,
  MAX_LEGS,
  MAX_LIVE_EVENTS,
  MAX_LIVE_ROWS,
  MAX_NOTE,
  MAX_PROJECTS,
  MAX_STOPS,
  MAX_TITLE,
  MAX_UNIT,
  PC_IDS,
  PC_STATES,
  STOP_STATES,
  YALDAIR_SCHEMA,
  YALDAIR_TRACK,
  type DayFile,
  type DayRow,
  type FeedEvent,
  type FeedRow,
  type LiveFile,
  type Pc,
  type RouteFile,
  type RouteLeg,
  type RouteStop,
  type TotalItem,
  type TotalsFile,
} from './contract';
import { YALDAIR_PATH, YALDAIR_PREFIX } from './feed-paths';

/**
 * The characters of a text: ASCII, Latin letters with accents, and common typographic marks. A
 * list of allowed characters, so a look-alike or an invisible character cannot hide an address.
 */
export const YALDAIR_TEXT_CHARS =
  /^[\x20-\x7e\u00a1-\u00ac\u00ae-\u024f\u2010-\u2015\u2018-\u201f\u2026\u20ac]*$/;

/** The refused patterns of a text, in order, after the length and the characters. */
export const YALDAIR_REFUSED_TEXT: readonly { rule: string; patterns: readonly RegExp[] }[] = [
  {
    rule: 'text:link',
    patterns: [
      /[a-z][a-z0-9+.-]*:\/\//i,
      /(?<![a-z])www\.[a-z0-9]/i,
      /\b[a-z0-9-]+\.(?:com|org|net|io|gg|dev|app|si|sh|co|me|ai|edu|gov)\b/i,
    ],
  },
  {
    // An IP address, a mail address or a login at a machine, or a name in a private network.
    rule: 'text:address',
    patterns: [
      /(?<!\d)\d{1,3}(?:\.\d{1,3}){3}(?!\d)/,
      /[^\s@]@[^\s@]/,
      /\b(?:[0-9a-f]{1,4}:){3,}[0-9a-f]{0,4}/i,
      /(?<![\w:])(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)?::(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)?(?![\w:])/i,
      /\b[a-z][\w.-]*:\d{2,5}\b/i,
      /\.(?:local|lan|internal|ts\.net|home|corp|localdomain|arpa)\b/i,
    ],
  },
  {
    // A path on a machine: from the root or the home folder, with a backslash, or two folders.
    rule: 'text:path',
    patterns: [/(?:^|[^\w.~/-])[~.]{0,2}\/[\w.-]/, /\\/, /\b[A-Za-z]:\//, /[\w.-]+\/[\w.-]+\//],
  },
  ...YALDAWN_REFUSED_TEXT,
  {
    // A long run of characters with no space, as in a key, a token, or a hash.
    rule: 'text:secret',
    patterns: [/[A-Za-z0-9_-]{24,}/, /\bAKIA[A-Z0-9]{12,}/, /\bxox[a-z]-/],
  },
];

/** A shape gives the first rule that a value breaks, or null. `key` is the key of the value. */
type Shape<T> = { readonly type?: T; readonly test: (v: unknown, key: string) => string | null };

const when =
  <T>(ok: (v: unknown) => boolean): Shape<T>['test'] =>
  (v, key) =>
    ok(v) ? null : `value:${key}`;

const count: Shape<number> = {
  test: when((v) => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0),
};
const amount: Shape<number> = {
  test: when((v) => typeof v === 'number' && Number.isFinite(v) && v >= 0),
};
const share: Shape<number> = {
  test: when((v) => typeof v === 'number' && v >= 0 && v <= 1),
};
const flag: Shape<boolean> = { test: when((v) => typeof v === 'boolean') };
/** True for a date that exists. The parser takes 2026-02-31 as a day in March in some engines. */
function isDay(v: unknown): boolean {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const at = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(at) && new Date(at).toISOString().startsWith(v);
}
/** True for a UTC time with at most three digits after the second. */
function isTime(v: unknown): v is string {
  return (
    typeof v === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(v) &&
    isDay(v.slice(0, 10)) &&
    !Number.isNaN(Date.parse(v))
  );
}
const time: Shape<string> = { test: when(isTime) };
const day: Shape<string> = { test: when(isDay) };
/** A short name of small letters, digits, and hyphens. No part is long enough for a secret. */
const slug: Shape<string> = {
  test: when(
    (v) =>
      typeof v === 'string' &&
      /^[a-z][a-z0-9-]{0,39}$/.test(v) &&
      v.split('-').every((part) => part.length <= 16),
  ),
};

function exactly<const T extends string | number>(...words: readonly T[]): Shape<T> {
  return { test: when((v) => (words as readonly unknown[]).includes(v)) };
}

/** A text of 1 to `max` characters that breaks no text rule. */
function text(max: number): Shape<string> {
  return {
    test(v, key) {
      if (typeof v !== 'string') return `value:${key}`;
      if (v.trim() === '' || [...v].length > max) return 'text:length';
      if (!YALDAIR_TEXT_CHARS.test(v)) return 'text:chars';
      return YALDAIR_REFUSED_TEXT.find((r) => r.patterns.some((p) => p.test(v)))?.rule ?? null;
    },
  };
}

function maybe<T>(shape: Shape<T>): Shape<T | null> {
  return { test: (v, key) => (v === null ? null : shape.test(v, key)) };
}

function list<T>(item: Shape<T>, max: number, min = 0): Shape<T[]> {
  return {
    test(v, key) {
      if (!Array.isArray(v)) return `value:${key}`;
      if (v.length > max || v.length < min) return `size:${key}`;
      for (const x of v) {
        const rule = item.test(x, key);
        if (rule) return rule;
      }
      return null;
    },
  };
}

/** An object with exactly these keys. A key that is not named fails before any value. */
function object<T extends object>(fields: { [K in keyof Required<T>]: Shape<T[K]> }): Shape<T> {
  const shapes = Object.entries(fields) as [string, Shape<unknown>][];
  const known = new Set(shapes.map(([k]) => k));
  return {
    test(v, key) {
      if (!isPlainObject(v)) return `value:${key}`;
      const other = Object.keys(v).find((k) => !known.has(k));
      if (other !== undefined) {
        // The answer names a wrong key only when it looks like a key. It can hold private text.
        return /^[a-z][a-z0-9_]{0,39}$/.test(other) ? `key:${other}` : 'key:?';
      }
      for (const [k, shape] of shapes) {
        if (!Object.hasOwn(v, k)) return `missing:${k}`;
        const rule = shape.test(v[k], k);
        if (rule) return rule;
      }
      return null;
    },
  };
}

const head = {
  schema: exactly<typeof YALDAIR_SCHEMA>(YALDAIR_SCHEMA),
  track: exactly<typeof YALDAIR_TRACK>(YALDAIR_TRACK),
  built_at: time,
};
const pcId = exactly(...PC_IDS);
const pcState = exactly(...PC_STATES);
const label = text(MAX_LABEL);

const rowFields = {
  t: time,
  pc: pcId,
  state: pcState,
  steps_done: maybe(count),
  runs_done: maybe(count),
  task_n: maybe(count),
  wording: maybe(count),
  project: maybe(label),
  cpu: maybe(share),
  requests: maybe(amount),
};

const pc = object<Pc>({
  id: pcId,
  label,
  looked_at: maybe(time),
  answered_at: maybe(time),
  state: pcState,
  since: maybe(time),
  task: maybe(
    object<NonNullable<Pc['task']>>({
      n: maybe(count),
      of: maybe(count),
      project: maybe(label),
      wording: maybe(count),
      wordings: maybe(count),
    }),
  ),
  step: maybe(
    object<NonNullable<Pc['step']>>({
      n: maybe(count),
      of: maybe(count),
      started_at: maybe(time),
    }),
  ),
  runs: maybe(object<NonNullable<Pc['runs']>>({ done: maybe(count), of: maybe(count) })),
  batch: maybe(
    object<NonNullable<Pc['batch']>>({
      n: maybe(count),
      of: maybe(count),
      done: maybe(count),
      steps: maybe(count),
    }),
  ),
  projects: list(
    object<Pc['projects'][number]>({ project: label, done: count, of: count }),
    MAX_PROJECTS,
  ),
  pace: maybe(object<NonNullable<Pc['pace']>>({ steps_24h: maybe(amount), finish_on: maybe(day) })),
  week_limit: maybe(
    object<NonNullable<Pc['week_limit']>>({ used: maybe(share), resets_at: maybe(time) }),
  ),
  disk_size_gb: maybe(count),
  up_since: maybe(time),
  hour: maybe(
    object<NonNullable<Pc['hour']>>({
      from: maybe(time),
      requests_day: maybe(count),
      tokens_day: maybe(count),
      disk_free_gb: maybe(count),
      memory: maybe(share),
      card_temp_c: maybe(amount),
      card_load: maybe(share),
      card_power_w: maybe(amount),
      card_power_max_w: maybe(amount),
    }),
  ),
  build: maybe(
    object<NonNullable<Pc['build']>>({
      part: exactly('images', 'indexes'),
      done: maybe(count),
      of: maybe(count),
      card: maybe(
        object<NonNullable<NonNullable<Pc['build']>['card']>>({
          temp_c: maybe(amount),
          load: maybe(share),
          power_w: maybe(amount),
        }),
      ),
    }),
  ),
  copy: maybe(object<NonNullable<Pc['copy']>>({ last_at: maybe(time), ok: maybe(flag) })),
  tuning: maybe(object<NonNullable<Pc['tuning']>>({ last_at: maybe(time) })),
  needs_person: flag,
  last_stop_at: maybe(time),
});

const live = object<LiveFile>({
  ...head,
  days: list(day, MAX_DAYS),
  days_rev: count,
  recording_since: maybe(time),
  pcs: list(pc, PC_IDS.length, PC_IDS.length),
  rows: list(object<FeedRow>(rowFields), MAX_LIVE_ROWS),
  events: list(
    object<FeedEvent>({ t: time, pc: pcId, kind: exactly(...LIVE_KINDS) }),
    MAX_LIVE_EVENTS,
  ),
});

const dayFile = object<DayFile>({
  ...head,
  date: day,
  complete: flag,
  rows: list(
    object<DayRow>({ ...rowFields, disk_free_gb: maybe(count), week_used: maybe(share) }),
    MAX_DAY_ROWS,
  ),
  events: list(
    object<FeedEvent>({ t: time, pc: pcId, kind: exactly(...DAY_KINDS) }),
    MAX_DAY_EVENTS,
  ),
});

const end = object<RouteFile['start']>({ on: day, title: text(MAX_TITLE) });
const route = object<RouteFile>({
  ...head,
  start: end,
  end,
  stops: list(
    object<RouteStop>({
      id: slug,
      title: text(MAX_TITLE),
      kind: exactly('day', 'work'),
      on: maybe(day),
      state: exactly(...STOP_STATES),
      after_end: flag,
      note: maybe(text(MAX_NOTE)),
    }),
    MAX_STOPS,
  ),
  legs: list(
    object<RouteLeg>({
      title: text(MAX_TITLE),
      done: count,
      of: count,
      state: exactly(...LEG_STATES),
    }),
    MAX_LEGS,
  ),
});

const totals = object<TotalsFile>({
  ...head,
  as_of: maybe(time),
  items: list(
    object<TotalItem>({
      id: slug,
      label,
      value: maybe(amount),
      unit: maybe(text(MAX_UNIT)),
    }),
    MAX_ITEMS,
  ),
});

const fail = (rule: string): CheckResult => ({ ok: false, rule });

/** A file built later than this after now would block each normal file by the stale rule. */
const FUTURE_MS = 5 * 60_000;

/**
 * Checks one YaldAir upload. The path is relative to the store root, with the prefix. The first
 * rule that fails gives the result: `path`, `schema`, `track`, `built-at` (not a time, or in the
 * future), then in the order of the contract `key:<key>` (a key that the contract does not
 * name), `missing:<key>`, `value:<key>`, `size:<key>`, and `text:<rule>`, then `day-date` (the
 * date or the time of a row or an event is not of the day in the path), `days-order`, and `pcs`.
 * The answer never holds a value of the file.
 */
export function checkYaldairUpload(path: string, data: unknown, nowMs: number): CheckResult {
  if (!YALDAIR_PATH.test(path)) return fail('path');
  if (!isPlainObject(data) || data.schema !== YALDAIR_SCHEMA) return fail('schema');
  if (data.track !== YALDAIR_TRACK) return fail('track');
  if (!isTime(data.built_at) || Date.parse(data.built_at) > nowMs + FUTURE_MS) {
    return fail('built-at');
  }

  const name = path.slice(YALDAIR_PREFIX.length, -'.json'.length);
  const ofDay = name.startsWith('days/');
  const shape = ofDay ? dayFile : name === 'live' ? live : name === 'route' ? route : totals;
  const rule = shape.test(data, name);
  if (rule) return fail(rule);

  // The shape passed, so the types of the contract hold.
  if (ofDay) {
    const { date, rows, events } = data as unknown as DayFile;
    const off = [...rows, ...events].some((x) => !x.t.startsWith(date));
    if (date !== name.slice('days/'.length) || off) return fail('day-date');
  }
  if (name === 'live') {
    const { days, pcs } = data as unknown as LiveFile;
    if (days.some((d, i) => i > 0 && d <= (days[i - 1] ?? ''))) return fail('days-order');
    if (new Set(pcs.map((p) => p.id)).size !== pcs.length) return fail('pcs');
  }
  return { ok: true };
}
