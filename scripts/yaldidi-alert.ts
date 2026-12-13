// Checks that Yaldidi still uploads, and sends a Discord message when it goes silent and when it
// comes back. The workflow .github/workflows/yaldidi-alert.yml runs it. The rules are in
// src/yaldidi/data/alert.ts. Node 22.18 or later runs this file as it is (it strips the types),
// so it needs no build and no npm install.
//
// Use: node scripts/yaldidi-alert.ts <state file> [--test]
// --test sends one message marked TEST and writes no state.
// Env: YALDIDI_ALERT_WEBHOOK_URL, the Discord webhook. With no value, it prints the message and
// sends nothing. YALDIDI_ALERT_USER_ID, the Discord user that the message mentions.
// When GITHUB_OUTPUT is set, it writes changed=true or changed=false there.

import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  YALDIDI_NOW_URL,
  alertTestMessage,
  checkYaldidiAlert,
  discordPayload,
  isDiscordUserId,
  parseAlertState,
  type StoreAnswer,
} from '../src/yaldidi/data/alert.ts';

const TIMEOUT_MS = 20_000;

const args = process.argv.slice(2);
const test = args.includes('--test');
const statePath = args.find((a) => !a.startsWith('--'));
if (!statePath) {
  console.error('Use: node scripts/yaldidi-alert.ts <state file> [--test]');
  process.exit(2);
}

const last = parseAlertState(await readFile(statePath, 'utf8').catch(() => null));
let answer: StoreAnswer;
try {
  const res = await fetch(YALDIDI_NOW_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  answer = { status: res.status, body: await res.text() };
} catch (err) {
  answer = { fault: err instanceof Error ? err.message : String(err) };
}
const result = checkYaldidiAlert(answer, Date.now(), last);
const store = 'fault' in answer ? 'no answer' : String(answer.status);
console.log(`Store: ${store}. State: ${last ?? 'none'} -> ${result.state ?? 'none'}.`);
console.log(result.reason);

const text = test ? alertTestMessage(result) : result.message;
if (text) await send(text);

// The state changes only after the message went out. When the send fails, the script stops
// with an error, and the next run tries the same message again.
const changed = !test && result.state !== null && result.state !== last;
if (changed) {
  await mkdir(dirname(statePath), { recursive: true });
  await writeFile(statePath, `${result.state}\n`);
}
if (process.env.GITHUB_OUTPUT) await appendFile(process.env.GITHUB_OUTPUT, `changed=${changed}\n`);
console.log(changed ? `Wrote the state ${result.state}.` : 'The state file did not change.');

async function send(text: string): Promise<void> {
  const url = process.env.YALDIDI_ALERT_WEBHOOK_URL;
  if (!url) {
    console.log(`No YALDIDI_ALERT_WEBHOOK_URL, so this message is not sent:\n${text}`);
    return;
  }
  const userId = process.env.YALDIDI_ALERT_USER_ID ?? '';
  if (!isDiscordUserId(userId)) throw new Error('YALDIDI_ALERT_USER_ID is not a Discord user ID.');
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(discordPayload(text, userId)),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`Discord answered ${res.status}. The message is not sent.`);
  console.log('Sent the message to Discord.');
}
