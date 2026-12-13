// The alert for a silent Yaldidi. From one answer of the store, the time, and the last state, it
// gives the new state and the Discord message to send, if any. The workflow
// .github/workflows/yaldidi-alert.yml runs it each 15 minutes through scripts/yaldidi-alert.ts.
// No DOM, no Three.js.
//
// This module imports nothing. Node runs it in the workflow with no build step, and Node finds
// an import only with its file extension, which the page code does not write. So the address,
// the time form, and the 45 minutes are copies. The tests hold them equal to the page's values.

/** The file that the mind uploads (`YALDIDI_FEED_URL` and `now.json`). */
export const YALDIDI_NOW_URL = 'https://yaldaq-feed.lucharnist.workers.dev/v1/yaldidi/now.json';

/** A file older than this is silent. The site shows no bubble after the same time. */
export const ALERT_MAX_AGE_MS = 45 * 60 * 1000;

/** A `built_at` more than this in the future is a fault of its own (a wrong clock on the host). */
export const ALERT_MAX_AHEAD_MS = 5 * 60 * 1000;

/** An ISO time in UTC, as `YALDAWN_UTC_TIME`, for example 2026-11-29T14:05:00Z. */
export const ALERT_UTC_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?Z$/;

/** The state that the workflow keeps between two runs. */
export type AlertState = 'ok' | 'silent';

/** One answer of the store, or a fault: the request got no answer (a network fault, a time-out). */
export type StoreAnswer = { status: number; body: string } | { fault: string };

export interface AlertResult {
  /** The state for the next run. Null only when the last state was none and the store failed. */
  state: AlertState | null;
  /** The text to send, or null. */
  message: string | null;
  /** What the check found, as one or two sentences, for the log and the test message. */
  reason: string;
}

const RUNBOOK = 'Runbook: `ops/HOST.md` in the `yaldidi` repo.';

/** The state in the text of the state file, or null when the text is no state. */
export function parseAlertState(text: string | null): AlertState | null {
  const word = text?.trim();
  return word === 'ok' || word === 'silent' ? word : null;
}

/**
 * The new state and the message for one answer of the store at the time `nowMs`. It sends a
 * message only when the state changes from ok (or none) to silent, or from silent to ok.
 *
 * A failed request to the store (a fault, a 5xx, or a 429) keeps the last state and sends
 * nothing. That is a fault of the store or of the network, not of the mind, so an outage of the
 * store gives no false alarm. When the store stays down, the site shows no bubble either.
 */
export function checkYaldidiAlert(
  answer: StoreAnswer,
  nowMs: number,
  last: AlertState | null,
): AlertResult {
  if ('fault' in answer) {
    return { state: last, message: null, reason: `The store gave no answer: ${answer.fault}.` };
  }
  if (answer.status >= 500 || answer.status === 429) {
    return { state: last, message: null, reason: `The store failed with ${answer.status}.` };
  }

  let builtMs = NaN;
  let reason: string;
  if (answer.status === 204) {
    reason = 'The store has no file.';
  } else if (answer.status !== 200) {
    reason = `The store answered ${answer.status}.`;
  } else {
    const file = parseJson(answer.body);
    const builtAt = isObject(file) ? file.built_at : undefined;
    builtMs =
      typeof builtAt === 'string' && ALERT_UTC_TIME.test(builtAt) ? Date.parse(builtAt) : NaN;
    if (file === undefined) reason = 'The file is not valid JSON.';
    else if (Number.isNaN(builtMs)) reason = 'The file has no valid `built_at`.';
    else if (builtMs - nowMs > ALERT_MAX_AHEAD_MS)
      reason = `The \`built_at\` of the file is ${durationText(builtMs - nowMs)} in the future. Check the clock of the host.`;
    else if (nowMs - builtMs > ALERT_MAX_AGE_MS)
      reason = `The file is ${durationText(nowMs - builtMs)} old.`;
    else return fresh(builtMs, nowMs, last);
  }

  const since = Number.isNaN(builtMs)
    ? 'Last upload: not known.'
    : `Last upload: ${utcText(builtMs)} (${agoText(builtMs, nowMs)}).`;
  const message = last === 'silent' ? null : `Yaldidi is silent. ${reason}\n${since}\n${RUNBOOK}`;
  return { state: 'silent', message, reason };
}

/** The result for a file younger than 45 minutes. */
function fresh(builtMs: number, nowMs: number, last: AlertState | null): AlertResult {
  const message =
    last === 'silent'
      ? `Yaldidi is back. Last upload: ${utcText(builtMs)} (${agoText(builtMs, nowMs)}).`
      : null;
  return { state: 'ok', message, reason: `The file is ${durationText(nowMs - builtMs)} old.` };
}

/** The text of a test message: it shows what the check finds now. It changes no state. */
export function alertTestMessage(result: AlertResult): string {
  return `TEST of the Yaldidi alert. It changes no state.\nState now: ${result.state ?? 'not known'}. ${result.reason}`;
}

/** A Discord user ID (a snowflake). */
export function isDiscordUserId(id: string): boolean {
  return /^\d{15,21}$/.test(id);
}

/** The body of the webhook request. It mentions the user, and Discord lets it ping only that user. */
export function discordPayload(
  text: string,
  userId: string,
): { content: string; allowed_mentions: { parse: string[]; users: string[] } } {
  return { content: `<@${userId}> ${text}`, allowed_mentions: { parse: [], users: [userId] } };
}

/** A time in ms as text, for example "2026-12-13 04:15:36 UTC". */
export function utcText(ms: number): string {
  return `${new Date(ms).toISOString().slice(0, 19).replace('T', ' ')} UTC`;
}

/** How long ago `ms` was, for example "1 hour 5 minutes ago" or "10 minutes in the future". */
function agoText(ms: number, nowMs: number): string {
  return ms > nowMs
    ? `${durationText(ms - nowMs)} in the future`
    : `${durationText(nowMs - ms)} ago`;
}

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** A time span in plain words, with at most two units: "2 days 3 hours", "1 hour", "45 minutes". */
export function durationText(ms: number): string {
  if (!(ms >= MINUTE)) return 'less than 1 minute';
  const units: [number, string][] = [
    [Math.floor(ms / DAY), 'day'],
    [Math.floor((ms % DAY) / HOUR), 'hour'],
    [Math.floor((ms % HOUR) / MINUTE), 'minute'],
  ];
  const first = units.findIndex(([n]) => n > 0);
  return units
    .slice(first, first + 2)
    .filter(([n]) => n > 0)
    .map(([n, unit]) => `${n} ${unit}${n === 1 ? '' : 's'}`)
    .join(' ');
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
