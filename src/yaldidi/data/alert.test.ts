import { describe, expect, it } from 'vitest';
import { YALDAWN_UTC_TIME } from '../../yaldawn/data/text-rules';
import {
  ALERT_MAX_AGE_MS,
  ALERT_UTC_TIME,
  YALDIDI_NOW_URL,
  alertTestMessage,
  checkYaldidiAlert,
  discordPayload,
  durationText,
  isDiscordUserId,
  parseAlertState,
  type AlertState,
  type StoreAnswer,
} from './alert';
import { YALDIDI_FEED_URL } from './feed-paths';
import { VOICE_FILE_MAX_AGE_MS } from './voice';

const NOW = Date.parse('2026-12-13T05:00:00Z');
const MIN = 60 * 1000;
const HOUR = 60 * MIN;

/** A store answer with a file whose `built_at` is `agoMs` before NOW. */
const fileAgo = (agoMs: number): StoreAnswer => ({
  status: 200,
  body: JSON.stringify({
    schema: 1,
    track: 'yaldidi',
    built_at: new Date(NOW - agoMs).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    state: 'awake',
    lines: [],
  }),
});
const body = (text: string): StoreAnswer => ({ status: 200, body: text });
const check = (answer: StoreAnswer, last: AlertState | null) =>
  checkYaldidiAlert(answer, NOW, last);

describe('copies of the page values', () => {
  it('holds the address, the time form, and the 45 minutes equal to the page', () => {
    expect(YALDIDI_NOW_URL).toBe(`${YALDIDI_FEED_URL}now.json`);
    expect(ALERT_UTC_TIME.source).toBe(YALDAWN_UTC_TIME.source);
    expect(ALERT_MAX_AGE_MS).toBe(VOICE_FILE_MAX_AGE_MS);
  });
});

describe('checkYaldidiAlert', () => {
  it('is ok with a fresh file and sends nothing from none or ok', () => {
    for (const last of [null, 'ok'] as const) {
      expect(check(fileAgo(10 * MIN), last)).toEqual({
        state: 'ok',
        message: null,
        reason: 'The file is 10 minutes old.',
      });
    }
  });

  it('is ok at 45 minutes and silent after 45 minutes', () => {
    expect(check(fileAgo(45 * MIN), 'ok').state).toBe('ok');
    expect(check(fileAgo(45 * MIN + 1000), 'ok').state).toBe('silent');
  });

  it('sends one message when an old file makes ok or none silent', () => {
    for (const last of [null, 'ok'] as const) {
      const result = check(fileAgo(HOUR + 5 * MIN), last);
      expect(result.state).toBe('silent');
      expect(result.message).toBe(
        'Yaldidi is silent. The file is 1 hour 5 minutes old.\n' +
          'Last upload: 2026-12-13 03:55:00 UTC (1 hour 5 minutes ago).\n' +
          'Runbook: `ops/HOST.md` in the `yaldidi` repo.',
      );
    }
  });

  it('sends nothing while it stays silent', () => {
    for (const answer of [fileAgo(3 * HOUR), { status: 204, body: '' }, body('{')]) {
      expect(check(answer, 'silent')).toMatchObject({ state: 'silent', message: null });
    }
  });

  it('sends one message when silent becomes ok', () => {
    expect(check(fileAgo(2 * MIN), 'silent')).toEqual({
      state: 'ok',
      message: 'Yaldidi is back. Last upload: 2026-12-13 04:58:00 UTC (2 minutes ago).',
      reason: 'The file is 2 minutes old.',
    });
  });

  it('is silent with no file, a bad file, or a bad built_at, and the time is not known', () => {
    const cases: [StoreAnswer, string][] = [
      [{ status: 204, body: '' }, 'The store has no file.'],
      [{ status: 404, body: '{"error":"not-found"}' }, 'The store answered 404.'],
      [body('{"built_at":'), 'The file is not valid JSON.'],
      [body('null'), 'The file has no valid `built_at`.'],
      [body('[]'), 'The file has no valid `built_at`.'],
      [body('{"schema":1}'), 'The file has no valid `built_at`.'],
      [body('{"built_at":"yesterday"}'), 'The file has no valid `built_at`.'],
      [body('{"built_at":"2026-12-13T04:58:00+01:00"}'), 'The file has no valid `built_at`.'],
      [body('{"built_at":"2026-13-45T04:58:00Z"}'), 'The file has no valid `built_at`.'],
      [body('{"built_at":1765600000000}'), 'The file has no valid `built_at`.'],
    ];
    for (const [answer, reason] of cases) {
      expect(check(answer, 'ok')).toEqual({
        state: 'silent',
        message: `Yaldidi is silent. ${reason}\nLast upload: not known.\nRunbook: \`ops/HOST.md\` in the \`yaldidi\` repo.`,
        reason,
      });
    }
  });

  it('reports a built_at more than 5 minutes in the future once, as silent with its reason', () => {
    expect(check(fileAgo(-5 * MIN), 'ok').state).toBe('ok');
    const result = check(fileAgo(-2 * HOUR), 'ok');
    expect(result.state).toBe('silent');
    expect(result.message).toBe(
      'Yaldidi is silent. The `built_at` of the file is 2 hours in the future. ' +
        'Check the clock of the host.\n' +
        'Last upload: 2026-12-13 07:00:00 UTC (2 hours in the future).\n' +
        'Runbook: `ops/HOST.md` in the `yaldidi` repo.',
    );
    expect(check(fileAgo(-2 * HOUR), 'silent').message).toBeNull();
  });

  it('keeps the state and sends nothing when the store fails', () => {
    const faults: StoreAnswer[] = [
      { fault: 'fetch failed' },
      { status: 500, body: '' },
      { status: 503, body: '{"error":"no-token"}' },
      { status: 429, body: '' },
    ];
    for (const answer of faults) {
      for (const last of [null, 'ok', 'silent'] as const) {
        expect(check(answer, last)).toMatchObject({ state: last, message: null });
      }
    }
    expect(check({ fault: 'fetch failed' }, 'ok').reason).toBe(
      'The store gave no answer: fetch failed.',
    );
    expect(check({ status: 502, body: '' }, 'ok').reason).toBe('The store failed with 502.');
  });
});

describe('parseAlertState', () => {
  it('reads ok and silent, and gives null for all else', () => {
    expect(parseAlertState('ok\n')).toBe('ok');
    expect(parseAlertState(' silent ')).toBe('silent');
    expect(parseAlertState('')).toBeNull();
    expect(parseAlertState('down')).toBeNull();
    expect(parseAlertState(null)).toBeNull();
  });
});

describe('alertTestMessage', () => {
  it('marks the text as a test and shows what the check finds now', () => {
    expect(alertTestMessage(check(fileAgo(3 * MIN), 'ok'))).toBe(
      'TEST of the Yaldidi alert. It changes no state.\nState now: ok. The file is 3 minutes old.',
    );
    expect(alertTestMessage(check({ fault: 'time-out' }, null))).toBe(
      'TEST of the Yaldidi alert. It changes no state.\n' +
        'State now: not known. The store gave no answer: time-out.',
    );
  });
});

describe('discordPayload', () => {
  it('mentions the user and lets Discord ping only that user', () => {
    expect(discordPayload('Yaldidi is back.', '123456789012345678')).toEqual({
      content: '<@123456789012345678> Yaldidi is back.',
      allowed_mentions: { parse: [], users: ['123456789012345678'] },
    });
  });

  it('accepts only a Discord user ID', () => {
    expect(isDiscordUserId('123456789012345678')).toBe(true);
    expect(isDiscordUserId('')).toBe(false);
    expect(isDiscordUserId('<@123456789012345678>')).toBe(false);
    expect(isDiscordUserId('everyone')).toBe(false);
  });
});

describe('durationText', () => {
  it('gives at most two units in plain words', () => {
    expect(durationText(30 * 1000)).toBe('less than 1 minute');
    expect(durationText(MIN)).toBe('1 minute');
    expect(durationText(45 * MIN)).toBe('45 minutes');
    expect(durationText(HOUR)).toBe('1 hour');
    expect(durationText(HOUR + MIN)).toBe('1 hour 1 minute');
    expect(durationText(26 * HOUR + 59 * MIN)).toBe('1 day 2 hours');
    expect(durationText(48 * HOUR + 5 * MIN)).toBe('2 days');
  });
});
