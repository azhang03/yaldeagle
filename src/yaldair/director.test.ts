import { beforeEach, describe, expect, it } from 'vitest';
import type { PcId, PcState } from './data/contract';
import type { PcView, TimedEvent, ViewState } from './data/model';
import { createDirector, detailOf, limitLeft, type Director, type ScenePort } from './director';

type Call = [name: string, ...args: unknown[]];
let calls: Call[];
let d: Director;

const names = [
  'leadState',
  'leadPace',
  'leadAct',
  'look',
  'watch',
  'sleep',
  'setBags',
  'dropBag',
  'unload',
  'cash',
  'heat',
  'help',
  'cool',
  'tag',
  'say',
  'clearBubbles',
] as const satisfies readonly (keyof ScenePort)[];

const of = (name: keyof ScenePort): unknown[][] =>
  calls.filter(([n]) => n === name).map(([, ...args]) => args);

beforeEach(() => {
  calls = [];
  const port = Object.fromEntries(
    names.map((n) => [n, (...args: unknown[]) => void calls.push([n, ...args])]),
  );
  d = createDirector(port as unknown as ScenePort);
});

const pc = (id: PcId, over: Partial<PcView> = {}): PcView => ({
  id,
  label: id === 'sonnet' ? 'Left' : 'Right',
  state: 'working',
  task: { n: 4, of: 20, project: 'Pottery' },
  wording: null,
  steps: { done: 10, of: 60 },
  runs: { done: 40, of: 240 },
  batch: null,
  cpu: 0.4,
  requests: 3,
  weekUsed: 0.2,
  diskFreeGb: null,
  bags: 0,
  copyFailed: false,
  now: null,
  ...over,
});
const view = (sonnet: Partial<PcView> = {}, opus: Partial<PcView> = {}): ViewState => ({
  t: 0,
  pcs: { sonnet: pc('sonnet', sonnet), opus: pc('opus', opus) },
});
const ev = (id: PcId, ...kinds: TimedEvent['kind'][]): TimedEvent[] =>
  kinds.map((kind) => ({ at: 0, pc: id, kind }));

describe('a jump', () => {
  it('sets the state and plays no motion', () => {
    d.jump(view({ bags: 5 }, { bags: 2, state: 'building' }));
    expect(of('setBags')).toEqual([[7, { michael: 0, freddy: 0 }]]);
    expect(of('leadState')).toContainEqual(['freddy', 'building', true]);
    for (const n of ['leadAct', 'look', 'dropBag', 'unload', 'cool'] as const) {
      expect(of(n), n).toEqual([]);
    }
  });
});

describe('the bags', () => {
  it('go from the floor to the camel to the plane, and none is lost', () => {
    d.jump(view({ bags: 1 }));
    d.play(ev('sonnet', 'step_done'), view({ bags: 2 }), 1);
    expect(d.bags()).toEqual({ back: 1, floor: { michael: 1, freddy: 0 } });
    d.pickedUp('michael', 1);
    expect(d.bags()).toEqual({ back: 2, floor: { michael: 0, freddy: 0 } });
    d.play(ev('opus', 'step_done'), view({ bags: 2 }, { bags: 1 }), 1);
    // The copy of one PC takes only the bags of this PC.
    d.play(ev('sonnet', 'copy_ok'), view({ bags: 0 }, { bags: 1 }), 1);
    expect(of('unload')).toEqual([[2, 0, { michael: 0, freddy: 1 }]]);
    expect(d.bags()).toEqual({ back: 0, floor: { michael: 0, freddy: 1 } });
  });

  it('stay when a copy fails', () => {
    d.jump(view({ bags: 3 }));
    d.play(ev('sonnet', 'copy_bad'), view({ bags: 3 }), 1);
    expect(of('unload')).toEqual([]);
    expect(d.bags().back).toBe(3);
  });

  it('fit the state again after late news', () => {
    d.jump(view({ bags: 1 }));
    d.apply(view({ bags: 3 }));
    expect(d.bags()).toEqual({ back: 1, floor: { michael: 2, freddy: 0 } });
    d.apply(view({ bags: 0 }));
    expect(d.bags()).toEqual({ back: 0, floor: { michael: 0, freddy: 0 } });
  });

  it('do not go below zero when more is picked up than lies there', () => {
    d.jump(view());
    d.pickedUp('michael', 4);
    expect(d.bags()).toEqual({ back: 0, floor: { michael: 0, freddy: 0 } });
  });
});

describe('the events', () => {
  it('play the biggest act of a PC once', () => {
    d.jump(view());
    d.play(ev('sonnet', 'step_done', 'task_done', 'batch_done'), view({ bags: 1 }), 1);
    expect(of('leadAct')).toEqual([['michael', 'batch']]);
    expect(of('cool')).toHaveLength(1);
  });

  it('send the dragon to the PC that was asked', () => {
    d.jump(view());
    d.play(ev('opus', 'look'), view(), 1);
    expect(of('look')).toEqual([['freddy']]);
  });

  it('play no small motion at a high speed, but the bags still move', () => {
    d.jump(view());
    d.play(ev('sonnet', 'look', 'step_done'), view({ bags: 1 }), 60);
    expect([of('leadAct'), of('look')]).toEqual([[], []]);
    expect(d.bags().floor.michael).toBe(1);
  });
});

describe('the state', () => {
  it('keeps the dragon over a silent PC until it answers', () => {
    d.jump(view());
    calls = [];
    d.apply(view({}, { state: 'silent', task: null }));
    d.apply(view({}, { state: 'silent', task: null }));
    d.apply(view());
    expect(of('watch')).toEqual([['freddy'], [null]]);
  });

  it('leaves the bags of the other PC on the camel at a copy', () => {
    d.jump(view({ bags: 1 }, { bags: 5 }));
    d.play(ev('sonnet', 'step_done', 'step_done'), view({ bags: 3 }, { bags: 5 }), 60);
    d.play(ev('sonnet', 'copy_ok'), view({ bags: 0 }, { bags: 5 }), 60);
    expect(of('unload')).toEqual([[3, 5, { michael: 0, freddy: 0 }]]);
    expect(d.bags()).toEqual({ back: 5, floor: { michael: 0, freddy: 0 } });
  });

  it('takes a new level with no motion when another PC becomes the known one', () => {
    d.jump(view({ weekUsed: 0.9 }, { weekUsed: 0.2 }));
    d.apply(view({ weekUsed: null }, { weekUsed: 0.2 }));
    d.apply(view({ weekUsed: null }, { weekUsed: 0.1 }));
    expect(of('cash').map(([, , still]) => still)).toEqual([true, true, false]);
  });

  it('sets the scene at once only at the first call with no feed', () => {
    d.quiet('No signal yet', null);
    d.quiet('No signal yet', null);
    expect(of('cash').map(([, , still]) => still)).toEqual([true, false]);
  });

  it('goes quiet at once when the page opens on old news of a stop', () => {
    d.jump(view({ state: 'stopped' }));
    calls = [];
    d.quiet('No news', view({ state: 'stopped' }), true);
    expect(of('help')).toEqual([[false, true]]);
    // News that gets old while the page is open lets him sit down with his motion.
    d.apply(view({ state: 'stopped' }));
    calls = [];
    d.quiet('No news', view({ state: 'stopped' }));
    expect(of('help')).toEqual([[false, false]]);
  });

  it('calls for help only while a PC needs a person', () => {
    d.jump(view());
    calls = [];
    d.apply(view({ state: 'stopped' }));
    expect(of('help')).toEqual([[true, false]]);
    expect(of('say')[0]?.[1]).toContain('Left needs a person');
  });

  it('shows a hole as no record, with a lead that rests', () => {
    d.jump(view({ state: null, task: null, requests: null }));
    expect(of('tag')[0]).toEqual(['michael', 'No record', null, 'off']);
    expect(of('leadPace')[0]).toEqual(['michael', 0]);
  });

  it('types only while it works', () => {
    d.jump(view({ state: 'building' as PcState, requests: 5 }));
    expect(of('leadPace')[0]).toEqual(['michael', 0]);
  });
});

describe('no news', () => {
  it('puts all to rest, claims nothing, and wakes up again', () => {
    d.quiet('No signal yet', null);
    expect(of('sleep')).toEqual([[true, true]]);
    expect(of('tag').map((a) => a[1])).toEqual(['No signal yet', 'No signal yet']);
    expect(of('cash')).toEqual([[null, false, true]]);
    calls = [];
    d.quiet('No signal yet', null);
    expect(of('sleep')).toEqual([]);
    d.apply(view());
    expect(of('sleep')).toEqual([[false, false]]);
  });

  it('keeps the bags while the last news is only old', () => {
    d.jump(view({ bags: 4 }));
    d.quiet('No news', view({ bags: 4 }));
    expect(d.bags().back).toBe(4);
  });
});

describe('the values', () => {
  it('take the PC that has less left', () => {
    expect(limitLeft(view({ weekUsed: 0.3 }, { weekUsed: 0.7 }))).toBeCloseTo(0.3);
    expect(limitLeft(view({ weekUsed: null }, { weekUsed: null }))).toBeNull();
  });
  it('say the task, with or without the length of the list', () => {
    expect(detailOf(pc('opus'))).toBe('Task 4 of 20');
    expect(detailOf(pc('opus', { task: { n: 4, of: null, project: null } }))).toBe('Task 4');
    expect(detailOf(pc('opus', { task: null }))).toBeNull();
  });
});
