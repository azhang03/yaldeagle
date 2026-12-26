import { describe, expect, it } from 'vitest';
import type { FeedEvent, LiveFile, Pc, PcState } from '../data/contract';
import { buildModel, ms, stateAt } from '../data/model';
import { makeDay, makeLive, makePc, makeRoute, makeRow, makeTotals } from '../data/test-fixture';
import { DEAD, STILL } from '../scene/layout';
import { NO_SIGNAL, TAGS, cardParts, lasting, type HudContext, type Subject } from './card-content';

const T = '2026-06-02T12:00:00Z';
const NOW = ms('2026-06-02T12:04:00Z');
const SUBJECTS: Subject[] = [...STILL, 'dragon', 'camel', ...DEAD];

function context(over: Partial<LiveFile> = {}, t = T, nowMs = NOW): HudContext {
  const live = makeLive(over);
  const days = new Map([['2026-06-02', makeDay('2026-06-02')]]);
  const model = buildModel({
    live,
    days,
    route: makeRoute(),
    totals: makeTotals(),
    hourBefore: new Map(),
  });
  return { view: stateAt(model, ms(t)), model, nowMs, old: null };
}
/** Michael's PC in a state, and the other one at normal work. */
const inState = (state: PcState, pc: Partial<Pc> = {}, events: FeedEvent[] = []): HudContext => {
  const busy = state === 'working';
  const none = { steps_done: null, runs_done: null, cpu: null, requests: null };
  return context({
    pcs: [
      makePc('sonnet', { state, ...(busy ? {} : { task: null, step: null }), ...pc }),
      makePc('opus'),
    ],
    rows: [
      makeRow('2026-06-02T11:40:00Z', 'sonnet', { steps_done: 9, runs_done: 36 }),
      makeRow('2026-06-02T11:59:00Z', 'sonnet', {
        state,
        ...(busy ? {} : { task_n: null, wording: null, project: null }),
        ...(state === 'silent' ? none : {}),
      }),
      makeRow('2026-06-02T11:59:00Z', 'opus'),
    ],
    events,
  });
};
/** What a visitor reads on a card. */
const text = (subject: Subject, ctx: HudContext | null, drill = false): string =>
  Object.values(cardParts(subject, ctx, drill))
    .join(' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ');

const NULLS: Partial<Pc> = {
  looked_at: null,
  answered_at: null,
  since: null,
  task: { n: null, of: null, project: null, wording: null, wordings: null },
  step: { n: null, of: null, started_at: null },
  runs: { done: null, of: null },
  batch: { n: null, of: null, done: null, steps: null },
  projects: [],
  week_limit: null,
  up_since: null,
  hour: null,
  copy: null,
  tuning: null,
};
const nulls = (): HudContext => {
  const none = {
    steps_done: null,
    runs_done: null,
    task_n: null,
    wording: null,
    project: null,
    cpu: null,
    requests: null,
  };
  return context({
    pcs: [makePc('sonnet', NULLS), makePc('opus', NULLS)],
    rows: [
      makeRow('2026-06-02T11:59:00Z', 'sonnet', none),
      makeRow('2026-06-02T11:59:00Z', 'opus', none),
    ],
    events: [],
  });
};
const CASES: Record<string, () => HudContext | null> = {
  working: () => inState('working'),
  building: () =>
    inState('building', {
      build: { part: 'images', done: 4, of: 20, card: { temp_c: 62, load: 0.98, power_w: 310 } },
    }),
  'building with no numbers': () =>
    inState('building', { build: { part: 'indexes', done: null, of: null, card: null } }),
  silent: () => inState('silent', { answered_at: '2026-06-02T11:40:03Z' }),
  limit: () => inState('limit', { week_limit: { used: 1, resets_at: null } }),
  stopped: () => inState('stopped', { needs_person: true, last_stop_at: '2026-06-02T11:50:00Z' }),
  finished: () => inState('finished'),
  nulls,
  'an older time': () => context({}, '2026-06-02T10:05:00Z'),
  'a hole': () => context({}, '2026-06-02T11:00:00Z'),
  'no feed': () => null,
};

describe('every card in every state', () => {
  it.each(Object.keys(CASES))('%s: no broken value and no unknown bar', (name) => {
    const ctx = CASES[name]?.() ?? null;
    for (const s of SUBJECTS) {
      const html = Object.values(cardParts(s, ctx)).join(' ');
      expect(html, s).not.toMatch(/undefined|NaN|null|Infinity|Invalid|\[object/);
    }
  });
  it('shows no bar at all when no share is known', () => {
    for (const s of SUBJECTS) {
      expect(Object.values(cardParts(s, nulls())).join(' '), s).not.toContain('ya-meter');
    }
  });
});

describe('the pilot license', () => {
  it('says the state, the task, and exact steps, but only about the runs', () => {
    const t = text('michael', inState('working'));
    expect(t).toContain('Working since');
    expect(t).toContain('Task 4 of 20 Pottery');
    expect(t).toContain('Wording 2 of 3');
    expect(t).toContain('10 of 60 steps');
    expect(t).toContain('about 40 of 240 runs');
    expect(t).toContain('Expected landing Not known yet');
  });
  it('leaves out the time of a state that is not known or that comes later', () => {
    expect(text('michael', inState('working', { since: null }))).not.toContain('since');
    expect(text('michael', inState('working', { since: '2026-06-02T12:00:10Z' }))).not.toContain(
      'since',
    );
  });
  it('says that a silent PC gives no answer, how old its last one is, and what it last did', () => {
    const t = text('michael', CASES.silent?.() ?? null);
    expect(t).toContain('No answer The last answer came 19 min ago');
    expect(t).toContain('Last seen on Task 4');
    expect(t).toContain('9 steps');
  });
  it('shows the build in place of the task', () => {
    const t = text('michael', CASES.building?.() ?? null);
    expect(t).toContain('Builds now images 4 of 20 ready');
    expect(t).toContain('62 °C, 98% busy, 310 W');
    expect(t).not.toContain('Task');
  });
  it('says which values an older time does not have', () => {
    const t = text('michael', CASES['an older time']?.() ?? null);
    expect(t).toContain('Batch Not kept for older times');
    expect(t).toContain('25% used');
  });
  it('escapes the words of the feed', () => {
    const task = { n: 4, of: 20, project: null, wording: 1, wordings: 3 };
    const ctx = inState('working', { label: '<i>A</i>', task });
    const html = Object.values(cardParts('michael', ctx)).join('');
    expect(html).toContain('&lt;i&gt;A&lt;/i&gt;');
    expect(html).not.toContain('<i>A</i>');
  });
  it('says that the news is old, but not in the first minutes', () => {
    expect(text('michael', inState('working'))).not.toContain('Old news');
    const late = { ...inState('working'), nowMs: ms('2026-06-02T15:00:35Z') };
    const end = stateAt(late.model, late.model.end);
    expect(text('michael', { ...late, view: end })).toContain('the last report came 3 h ago');
  });
});

describe('the prisoner card', () => {
  it('names the PC that needs a person, and never guesses for a silent one', () => {
    expect(text('peerless', inState('working'))).toContain('Nobody');
    expect(text('peerless', CASES.stopped?.() ?? null)).toContain('needs a person? Left');
    expect(text('peerless', CASES.silent?.() ?? null)).toContain('Not known Left does not answer');
    const both = { needs_person: true, last_stop_at: '2026-06-02T11:30:00Z' };
    expect(text('peerless', inState('silent', both))).toContain('needs a person? Left');
  });
  it('says that he is on the run only while he is up', () => {
    const stopped = CASES.stopped?.() ?? null;
    expect(text('peerless', stopped)).toContain('On the run');
    for (const ctx of [inState('working'), CASES.silent?.() ?? null, null]) {
      expect(text('peerless', ctx)).toContain('In custody');
    }
    // He sleeps when the news is old, also when the last report was a stop.
    if (!stopped) throw new Error('No case.');
    expect(text('peerless', { ...stopped, old: stopped.model.end })).toContain('In custody');
  });
  it('says in each case that a drill is a drill, but not during a real call', () => {
    const stopped = CASES.stopped?.() ?? null;
    if (!stopped) throw new Error('No case.');
    const old = { ...stopped, old: stopped.model.end };
    for (const ctx of [inState('working'), CASES.silent?.() ?? null, old, null]) {
      expect(text('peerless', ctx, true)).toContain('This is only a drill.');
      expect(text('peerless', ctx, true)).toContain('On the run');
      expect(text('peerless', ctx)).not.toContain('drill');
    }
    expect(text('peerless', stopped, true)).not.toContain('drill');
    expect(text('peerless', stopped, true)).toContain('On the run');
  });
});

describe('the boarding passes', () => {
  it('Dragon tells what he saw at each PC', () => {
    const ctx = inState('silent', {}, [
      { t: '2026-06-02T11:57:00Z', pc: 'sonnet', kind: 'no_answer' },
      { t: '2026-06-02T11:55:00Z', pc: 'opus', kind: 'look' },
    ]);
    const t = text('dragon', ctx);
    expect(t).toContain('Last patrol 3 min ago');
    expect(t).toContain('Left No answer. 3 min ago');
    expect(t).toContain('Right It answered. Working. 5 min ago');
  });
  it('Camel counts the bags and says when a copy failed', () => {
    const ctx = inState('working', {}, [
      { t: '2026-06-02T11:20:00Z', pc: 'sonnet', kind: 'copy_ok' },
      { t: '2026-06-02T11:30:00Z', pc: 'sonnet', kind: 'step_done' },
      { t: '2026-06-02T11:45:00Z', pc: 'sonnet', kind: 'copy_bad' },
    ]);
    expect(text('camel', ctx)).toContain(
      '1 bag. Bags stuck the copy failed, last good copy 40 min ago',
    );
  });
  it('the pile of cash shows the PC with less left', () => {
    expect(text('beast', CASES.limit?.() ?? null)).toContain('Empty The weekly limit of Left');
    expect(text('beast', nulls())).not.toContain('%');
  });
  it('Moai counts a batch only when all its steps are done', () => {
    const batch = (done: number) => ({ batch: { n: 3, of: 4, done, steps: 15 } });
    expect(text('moai', inState('working', batch(14)))).toContain('Left 2 of 4');
    expect(text('moai', inState('working', batch(15)))).toContain('Left 3 of 4');
  });
  it('says that there is no signal before the first file', () => {
    expect(text('jensen', null)).toContain(NO_SIGNAL);
  });
});

it('each of the dead has a tag with a code of three letters', () => {
  for (const name of DEAD) expect(TAGS[name].code).toMatch(/^[A-Z]{3}$/);
});

it('says a length of time in words', () => {
  expect(lasting(30_000)).toBe('under a minute');
  expect(lasting(12 * 60_000)).toBe('12 min');
  expect(lasting(185 * 60_000)).toBe('3 h 5 min');
  expect(lasting(28 * 3600_000)).toBe('1 day 4 h');
});
