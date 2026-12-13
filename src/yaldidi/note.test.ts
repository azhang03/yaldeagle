import { describe, expect, it } from 'vitest';
import { NOTE_MAX_BYTES, noteResponse, type NoteEnv, type NoteSend } from './note';

const HOOK = 'https://discord.com/api/webhooks/1/made-up';
const ENV: NoteEnv = { YALDIDI_NOTES_WEBHOOK_URL: HOOK };

function request(body: unknown, extra: { origin?: string | null; method?: string } = {}): Request {
  const origin = extra.origin === undefined ? 'https://www.yalda.si' : extra.origin;
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (origin !== null) headers.origin = origin;
  const method = extra.method ?? 'POST';
  return new Request('https://www.yalda.si/api/note', {
    method,
    headers,
    body: method === 'GET' ? null : typeof body === 'string' ? body : JSON.stringify(body),
  });
}

/** A made-up webhook that answers with `status` and keeps each call. */
function fakeSend(status = 204) {
  const calls: { url: string; init: RequestInit }[] = [];
  const send: NoteSend = (url, init) => {
    calls.push({ url, init });
    return Promise.resolve(new Response(null, { status }));
  };
  return { send, calls };
}

async function answer(
  req: Request,
  env: NoteEnv = ENV,
  send: NoteSend = fakeSend().send,
): Promise<{ status: number; error?: string }> {
  const res = await noteResponse(req, env, send);
  if (res.status === 204) return { status: 204 };
  return { status: res.status, ...((await res.json()) as { error: string }) };
}

const GOOD = { name: 'Nick', text: 'Hello Yaldidi!' };
const PASS = { status: 204 };

describe('noteResponse', () => {
  it('passes a good note with 204 and no body', async () => {
    const res = await noteResponse(request(GOOD), ENV, fakeSend().send);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe('');
  });

  it('takes only POST', async () => {
    expect(await answer(request(GOOD, { method: 'GET' }))).toEqual({
      status: 405,
      error: 'method',
    });
  });

  it('is closed with no webhook, or with YALDIDI_NOTES=off', async () => {
    const closed = { status: 503, error: 'closed' };
    expect(await answer(request(GOOD), {})).toEqual(closed);
    expect(await answer(request(GOOD), { ...ENV, YALDIDI_NOTES: 'off' })).toEqual(closed);
    expect(await answer(request(GOOD), { ...ENV, YALDIDI_NOTES: 'on' })).toEqual(PASS);
  });

  it('takes the site and a local dev address, and refuses other origins', async () => {
    for (const origin of [
      'https://www.yalda.si',
      'https://yalda.si',
      'http://localhost:5173',
      'http://127.0.0.1:4173',
      'http://[::1]:5173',
    ]) {
      expect(await answer(request(GOOD, { origin }))).toEqual(PASS);
    }
    for (const origin of [
      null,
      'null',
      'https://evil.example',
      'https://www.yalda.si.evil.example',
      'http://www.yalda.si',
      'https://localhost:5173',
      'http://localhost.evil.example',
    ]) {
      expect(await answer(request(GOOD, { origin }))).toEqual({ status: 403, error: 'origin' });
    }
  });

  it('refuses a body that is not JSON with two text fields, or is too large', async () => {
    const bad = { status: 400, error: 'bad-request' };
    expect(await answer(request('not json'))).toEqual(bad);
    expect(await answer(request([GOOD]))).toEqual(bad);
    expect(await answer(request({ name: 'Nick' }))).toEqual(bad);
    expect(await answer(request({ name: 'Nick', text: 5 }))).toEqual(bad);
    expect(await answer(request({ ...GOOD, extra: 'x' }))).toEqual(bad);
    // The limit counts bytes: 2,000 bytes pass and 2,001 fail.
    // A good note with white space before its last brace, so that it has `bytes` bytes.
    const sized = (bytes: number): string => {
      const json = JSON.stringify(GOOD);
      return `${json.slice(0, -1)}${' '.repeat(bytes - json.length)}}`;
    };
    expect(await answer(request(sized(NOTE_MAX_BYTES)))).toEqual(PASS);
    expect(await answer(request(sized(NOTE_MAX_BYTES + 1)))).toEqual(bad);
    expect(await answer(request({ ...GOOD, text: 'é'.repeat(1000) }))).toEqual(bad);
  });

  it('checks the name: 1 to 24 characters after a trim, one line, no control character', async () => {
    const bad = { status: 422, error: 'name' };
    expect(await answer(request({ ...GOOD, name: '  Nick  ' }))).toEqual(PASS);
    expect(await answer(request({ ...GOOD, name: 'x'.repeat(24) }))).toEqual(PASS);
    // 24 emoji are 24 characters, but 48 UTF-16 units.
    expect(await answer(request({ ...GOOD, name: '🦅'.repeat(24) }))).toEqual(PASS);
    expect(await answer(request({ ...GOOD, name: 'x'.repeat(25) }))).toEqual(bad);
    expect(await answer(request({ ...GOOD, name: '   ' }))).toEqual(bad);
    expect(await answer(request({ ...GOOD, name: 'Ni\nck' }))).toEqual(bad);
    expect(await answer(request({ ...GOOD, name: 'Ni\u2028ck' }))).toEqual(bad);
    expect(await answer(request({ ...GOOD, name: 'Ni\u0007ck' }))).toEqual(bad);
  });

  it('checks the text: 1 to 160 characters after a trim, line breaks but no other control', async () => {
    const bad = { status: 422, error: 'text' };
    expect(await answer(request({ ...GOOD, text: 'one\ntwo\r\nthree' }))).toEqual(PASS);
    expect(await answer(request({ ...GOOD, text: `  ${'x'.repeat(160)}  ` }))).toEqual(PASS);
    expect(await answer(request({ ...GOOD, text: 'x'.repeat(161) }))).toEqual(bad);
    expect(await answer(request({ ...GOOD, text: ' \n ' }))).toEqual(bad);
    expect(await answer(request({ ...GOOD, text: 'tab\there' }))).toEqual(bad);
    expect(await answer(request({ ...GOOD, text: 'bell\u0007' }))).toEqual(bad);
  });

  it('sends plain content with the name first, no pings, and no link previews', async () => {
    const { send, calls } = fakeSend();
    const note = { name: ' Nick ', text: ' @everyone look <@123> https://x.example ' };
    expect(await answer(request(note), ENV, send)).toEqual(PASS);
    expect(calls).toHaveLength(1);
    const call = calls[0];
    expect(call?.url).toBe(HOOK);
    expect(call?.init.method).toBe('POST');
    const body = JSON.parse(String(call?.init.body)) as Record<string, unknown>;
    expect(body).toEqual({
      content: 'Nick\n@everyone look <@123> https://x.example',
      allowed_mentions: { parse: [] },
      flags: 4,
    });
  });

  it('sends nothing for a refused note', async () => {
    const { send, calls } = fakeSend();
    await answer(request({ ...GOOD, name: '' }), ENV, send);
    await answer(request(GOOD, { origin: 'https://evil.example' }), ENV, send);
    expect(calls).toHaveLength(0);
  });

  it('gives send for a webhook fault, and busy for a 429 from Discord', async () => {
    expect(await answer(request(GOOD), ENV, fakeSend(200).send)).toEqual(PASS);
    expect(await answer(request(GOOD), ENV, fakeSend(429).send)).toEqual({
      status: 503,
      error: 'busy',
    });
    const fault = { status: 502, error: 'send' };
    expect(await answer(request(GOOD), ENV, fakeSend(404).send)).toEqual(fault);
    expect(await answer(request(GOOD), ENV, () => Promise.reject(new Error('down')))).toEqual(
      fault,
    );
  });

  it('refuses a name or a text that only looks blank, or has an invisible or bidi character', async () => {
    const name = { status: 422, error: 'name' };
    const text = { status: 422, error: 'text' };
    for (const blank of ['\u3164', '\u2800\u2800', ' \u115f\u1160 ']) {
      expect(await answer(request({ ...GOOD, name: blank }))).toEqual(name);
      expect(await answer(request({ ...GOOD, text: blank }))).toEqual(text);
    }
    for (const hidden of ['Ni\u200bck', 'Ni\u202eck', 'Ni\u2066ck', 'Ni\u00adck']) {
      expect(await answer(request({ ...GOOD, name: hidden }))).toEqual(name);
      expect(await answer(request({ ...GOOD, text: hidden }))).toEqual(text);
    }
    expect(await answer(request({ ...GOOD, text: 'one\u2028two' }))).toEqual(text);
    // An emoji with U+200D passes, and a filler inside a real text passes.
    expect(await answer(request({ ...GOOD, name: '👩\u200d🔧 Bo' }))).toEqual(PASS);
    expect(await answer(request({ ...GOOD, text: 'hi \u3164 there' }))).toEqual(PASS);
  });

  it('refuses a streamed body above 2,000 bytes with no content-length', async () => {
    const bytes = new TextEncoder().encode(JSON.stringify({ ...GOOD, text: 'a'.repeat(2100) }));
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(bytes.slice(0, 1000));
        c.enqueue(bytes.slice(1000));
        c.close();
      },
    });
    const req = new Request('https://www.yalda.si/api/note', {
      method: 'POST',
      headers: { origin: 'https://www.yalda.si' },
      body: stream,
      duplex: 'half',
    } as RequestInit);
    expect(req.headers.get('content-length')).toBeNull();
    expect(await answer(req)).toEqual({ status: 400, error: 'bad-request' });
  });

  it('gives send a signal, so a slow webhook cannot hold the function', async () => {
    const { send, calls } = fakeSend();
    await answer(request(GOOD), ENV, send);
    expect(calls[0]?.init.signal).toBeInstanceOf(AbortSignal);
  });
});
