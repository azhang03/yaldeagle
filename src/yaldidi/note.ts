// A visitor's note for Yaldidi: the logic of the function POST /api/note (api/note.ts) and of the
// dev route in vite.config.ts. It checks the note and sends it to the private notes channel in
// Discord through a webhook. It stores nothing, logs no text, and logs no address. The rate limit
// is a Vercel Firewall rule, not code. No DOM, no Three.js.

import { YALDIDI_BLANK, YALDIDI_TEXT_CHARS } from './data/text-chars.js';

/** The route of the Vercel function (api/note.ts) and of the dev server. */
export const NOTE_ROUTE = '/api/note';

/** The most bytes of a request body. */
export const NOTE_MAX_BYTES = 2000;

/** The most characters (Unicode code points) of a name and of a note's text. */
export const NOTE_MAX_NAME = 24;
export const NOTE_MAX_TEXT = 160;

/** The env vars of the function. */
export interface NoteEnv {
  /** The Discord webhook of the notes channel. Without it the function is closed. */
  readonly YALDIDI_NOTES_WEBHOOK_URL?: string | undefined;
  /** `off` closes the function. */
  readonly YALDIDI_NOTES?: string | undefined;
}

/** Sends the message to the webhook. Tests replace it. */
export type NoteSend = (url: string, init: RequestInit) => Promise<Response>;

/** The refusals of the function, with their status. */
export const NOTE_ERRORS = {
  method: 405,
  closed: 503,
  origin: 403,
  'bad-request': 400,
  name: 422,
  text: 422,
  send: 502,
  busy: 503,
} as const;
export type NoteError = keyof typeof NOTE_ERRORS;

/** The page origins that can send a note. */
const ORIGINS = ['https://www.yalda.si', 'https://yalda.si'];
/** A local dev address: the dev server or the preview server on this computer. */
const DEV_ORIGIN = /^http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/;

/** The line breaks that a text can have. */
const LINE_BREAK = /\r\n|\n|\r/g;

/** Discord: no embeds, so a link gets no preview. */
const SUPPRESS_EMBEDS = 1 << 2;

/** The longest wait for Discord (ms). */
const SEND_TIMEOUT_MS = 8000;

/** True when the origin can send a note. */
export function noteOriginAllowed(origin: string | null): boolean {
  return origin !== null && (ORIGINS.includes(origin) || DEV_ORIGIN.test(origin));
}

/**
 * The name with the space at its ends removed, or null when it breaks a rule: 1 to 24 characters,
 * not only blank, and no line break, control character, or invisible format or bidi character
 * (the store's `text:chars`).
 */
export function cleanName(name: string): string | null {
  const s = name.trim();
  const n = [...s].length;
  const ok = n <= NOTE_MAX_NAME && !YALDIDI_BLANK.test(s) && !YALDIDI_TEXT_CHARS.test(s);
  return ok ? s : null;
}

/** The text with the space at its ends removed, or null: the name's rules, but line breaks pass. */
export function cleanText(text: string): string | null {
  const s = text.trim();
  const n = [...s].length;
  const ok =
    n <= NOTE_MAX_TEXT &&
    !YALDIDI_BLANK.test(s) &&
    !YALDIDI_TEXT_CHARS.test(s.replace(LINE_BREAK, ''));
  return ok ? s : null;
}

/**
 * The body of the message to Discord: plain content with the name on the first line and the text
 * after it. Nobody gets a ping, and a link gets no preview.
 */
export function discordMessage(name: string, text: string): string {
  return JSON.stringify({
    content: `${name}\n${text}`,
    allowed_mentions: { parse: [] },
    flags: SUPPRESS_EMBEDS,
  });
}

function refuse(error: NoteError): Response {
  return Response.json(
    { error },
    { status: NOTE_ERRORS[error], headers: { 'cache-control': 'no-store' } },
  );
}

/** The body as text, or null when it has more than `max` bytes. */
async function readCapped(request: Request, max: number): Promise<string | null> {
  if (Number(request.headers.get('content-length') ?? 0) > max) return null;
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/** The name and the text of a body, or null when the body is not JSON with two text fields. */
function parseNote(body: string): { name: string; text: string } | null {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const keys = Object.keys(data);
  if (keys.length !== 2 || !keys.includes('name') || !keys.includes('text')) return null;
  const { name, text } = data as Record<string, unknown>;
  return typeof name === 'string' && typeof text === 'string' ? { name, text } : null;
}

/**
 * The answer to a note. The steps, in order: the method (POST), the switch (closed), the origin,
 * the body, the name, the text, and the send. A pass gives 204 with no body. A refusal gives its
 * status and `{"error": "<step>"}`.
 */
export async function noteResponse(
  request: Request,
  env: NoteEnv,
  send: NoteSend,
): Promise<Response> {
  if (request.method !== 'POST') return refuse('method');
  const webhook = env.YALDIDI_NOTES_WEBHOOK_URL;
  if (!webhook || env.YALDIDI_NOTES === 'off') return refuse('closed');
  if (!noteOriginAllowed(request.headers.get('origin'))) return refuse('origin');

  const body = await readCapped(request, NOTE_MAX_BYTES);
  const note = body === null ? null : parseNote(body);
  if (!note) return refuse('bad-request');
  const name = cleanName(note.name);
  if (name === null) return refuse('name');
  const text = cleanText(note.text);
  if (text === null) return refuse('text');

  let status: number;
  try {
    const res = await send(webhook, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: discordMessage(name, text),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
    status = res.status;
  } catch {
    // A fault or a timeout. The error can hold the webhook address, so it is not logged.
    return refuse('send');
  }
  if (status === 429) return refuse('busy');
  if (status < 200 || status > 299) {
    console.warn(`The notes webhook gave status ${status}.`);
    return refuse('send');
  }
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
}
