// The director: it turns the state and the events of the feed into calls on the scene. No DOM and
// no Three.js, so Vitest tests it with a made-up scene.
//
// Rules:
// - A motion that means "something happened" starts only in `play`, from an event of the feed.
// - A jump in time (`jump`) sets the end state with no motion.
// - The bags on the floor and on Camel together are always the finished steps that no good
//   copy took yet.
import type { PcId, PcState } from './data/contract';
import { needsPerson, type PcView, type TimedEvent, type ViewState } from './data/model';
import { EVENT_WORD, NO_RECORD, STATE_WORD, num } from './data/text';
import type { LeadAct } from './scene/types';

export type LeadName = 'michael' | 'freddy';
/** The lead of each PC. */
export const LEAD_OF: Readonly<Record<PcId, LeadName>> = { sonnet: 'michael', opus: 'freddy' };
export const PCS: readonly PcId[] = ['sonnet', 'opus'];

export type Tone = 'ok' | 'busy' | 'warn' | 'off';
export type Speaker = LeadName | 'dragon' | 'camel' | 'peerless';

/** What the director needs from the scene. `still`: take the end state at once. */
export interface ScenePort {
  leadState(who: LeadName, state: PcState, still: boolean): void;
  /** How fast the lead types, 0 to 1. */
  leadPace(who: LeadName, k: number): void;
  leadAct(who: LeadName, act: LeadAct): void;
  /** Dragon flies to this lead and looks. */
  look(who: LeadName): void;
  /** He stays over this lead, or goes back to his round with null. */
  watch(who: LeadName | null): void;
  /** He sleeps while there is no news. */
  sleep(on: boolean, still: boolean): void;
  /** Sets all bags at once with no motion. */
  setBags(back: number, floor: Readonly<Record<LeadName, number>>): void;
  /** A new bag falls beside this lead. */
  dropBag(who: LeadName, floor: Readonly<Record<LeadName, number>>): void;
  /**
   * Camel brings n bags to the plane. Bags that still lie on the floor count too. After it,
   * `back` bags stay on him and `floor` on the floor.
   */
  unload(n: number, back: number, floor: Readonly<Record<LeadName, number>>): void;
  /** The pile of cash: what is left of the weekly limit, 0 to 1. null: not known. */
  cash(left: number | null, empty: boolean, still: boolean): void;
  /** The heat of the hotter card and the load of the busier PC, 0 to 1. */
  heat(
    card: number | null,
    load: number | null,
    dials: readonly (number | null)[],
    still: boolean,
  ): void;
  /** Peerless rises while a PC needs a person. */
  help(on: boolean, still: boolean): void;
  /** The sunglasses of the stone head drop. */
  cool(): void;
  tag(who: LeadName, line: string, detail: string | null, tone: Tone): void;
  say(who: Speaker, text: string | null, secs?: number): void;
  clearBubbles(): void;
}

const TONE: Readonly<Record<PcState, Tone>> = {
  working: 'ok',
  building: 'busy',
  waiting: 'busy',
  tuning: 'busy',
  finished: 'ok',
  limit: 'warn',
  stopped: 'warn',
  silent: 'off',
};

/** This many requests a minute make a lead type at full speed. */
const FULL_PACE = 6;
/** A card at 35 degrees is cool, and at 85 it is hot. */
const COOL_C = 35;
const HOT_C = 85;
/** Above this replay speed the small motions would only pile up. The states still change. */
export const FAST = 10;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** The card's heat now: live while the PC builds, else the mean of the last full hour. */
function cardHeat(p: PcView): number | null {
  const c = p.now?.build?.card?.temp_c ?? p.now?.hour?.card_temp_c ?? null;
  return c === null ? null : clamp01((c - COOL_C) / (HOT_C - COOL_C));
}

const maxOf = (list: readonly (number | null)[]): number | null => {
  const known = list.filter((x) => x !== null);
  return known.length ? Math.max(...known) : null;
};

/** What is left of the weekly limit on the PC that has less. */
export function limitLeft(view: ViewState): number | null {
  const used = maxOf(PCS.map((id) => view.pcs[id].weekUsed));
  return used === null ? null : clamp01(1 - used);
}

/** The second line of a lead's tag. */
export function detailOf(p: PcView): string | null {
  if (p.state === 'working' && p.task) {
    return p.task.of === null
      ? `Task ${num(p.task.n)}`
      : `Task ${num(p.task.n)} of ${num(p.task.of)}`;
  }
  if (p.state === 'building') {
    const b = p.now?.build;
    if (b && b.done !== null && b.of !== null) return `${num(b.done)} of ${num(b.of)} ready`;
  }
  return null;
}

/** With several events of one PC at once, the biggest one plays. */
const ACTS: readonly { kind: TimedEvent['kind']; act: LeadAct }[] = [
  { kind: 'batch_done', act: 'batch' },
  { kind: 'task_done', act: 'task' },
  { kind: 'step_done', act: 'step' },
  { kind: 'restart', act: 'restart' },
];
/** These events have no motion of their own: the new state shows them. The bubble names them. */
const SPOKEN: readonly TimedEvent['kind'][] = [
  'build_start',
  'build_done',
  'tuning_start',
  'tuning_done',
  'limit_start',
  'limit_end',
  'stop',
  'resume',
  'restart',
  'list_done',
];

export interface Director {
  /** Sets the scene to the state with no motion. */
  jump(view: ViewState): void;
  /** Plays the events of this frame. `view` is the state after them. */
  play(events: readonly TimedEvent[], view: ViewState, speed: number): void;
  /** Brings the scene to the state, some times each second. */
  apply(view: ViewState): void;
  /**
   * There is no news: no signal yet, or the last news is old. `word` goes on the tags. `jumped`:
   * the scene just took the state of the old news at once, so it also goes quiet at once.
   */
  quiet(word: string, view: ViewState | null, jumped?: boolean): void;
  /** The scene is a new one and shows nothing yet. */
  reset(): void;
  /** Camel took n bags from the floor beside this lead. */
  pickedUp(who: LeadName, n: number): void;
  /** The bags that the scene must show now. */
  bags(): { back: number; floor: Readonly<Record<LeadName, number>> };
}

export function createDirector(scene: ScenePort): Director {
  /** The bags of each PC on Camel. The floor holds the others. */
  const back: Record<PcId, number> = { sonnet: 0, opus: 0 };
  const floor: Record<LeadName, number> = { michael: 0, freddy: 0 };
  let isQuiet = false;
  let watched: LeadName | null = null;
  /** The PCs whose weekly limit is known. */
  let limits = '';

  const total = (): number => back.sonnet + back.opus;
  const showBags = (): void => scene.setBags(total(), { ...floor });

  /** Makes the bags fit the state, for example after late news. True when something changed. */
  function fitBags(view: ViewState): boolean {
    let changed = false;
    for (const id of PCS) {
      const who = LEAD_OF[id];
      const { bags } = view.pcs[id];
      // Nobody knows the number: the scene keeps the bags that it saw.
      if (bags === null) continue;
      const off = bags - back[id] - floor[who];
      if (off === 0) continue;
      changed = true;
      if (off > 0) floor[who] += off;
      else {
        const fromFloor = Math.min(floor[who], -off);
        floor[who] -= fromFloor;
        back[id] = Math.max(0, back[id] + off + fromFloor);
      }
    }
    return changed;
  }

  function watch(view: ViewState): void {
    const lost = PCS.find((id) => view.pcs[id].state === 'silent');
    const who = lost ? LEAD_OF[lost] : null;
    if (who === watched) return;
    watched = who;
    scene.watch(who);
  }

  function show(view: ViewState, still: boolean): void {
    for (const id of PCS) {
      const p = view.pcs[id];
      const who = LEAD_OF[id];
      const working = p.state === 'working';
      scene.leadState(who, p.state ?? 'waiting', still);
      scene.leadPace(who, working && p.requests !== null ? clamp01(p.requests / FULL_PACE) : 0);
      scene.tag(
        who,
        p.state === null ? NO_RECORD : STATE_WORD[p.state],
        detailOf(p),
        p.state === null ? 'off' : TONE[p.state],
      );
    }
    const pcs = PCS.map((id) => view.pcs[id]);
    // With another set of PCs, the level is another value and not a refill: no motion.
    const known = PCS.filter((id) => view.pcs[id].weekUsed !== null).join();
    scene.cash(
      limitLeft(view),
      pcs.some((p) => p.state === 'limit'),
      still || known !== limits,
    );
    limits = known;
    scene.heat(
      maxOf(pcs.map(cardHeat)),
      maxOf(pcs.map((p) => p.cpu)),
      [...pcs.map((p) => p.cpu), maxOf(pcs.map((p) => p.now?.hour?.memory ?? null))],
      still,
    );
    const stuck = pcs.filter((p) => needsPerson(p, view.t)).map((p) => p.label);
    scene.help(stuck.length > 0, still);
    scene.say(
      'peerless',
      stuck.length
        ? `${stuck.join(' and ')} ${stuck.length > 1 ? 'need' : 'needs'} a person.`
        : null,
      Number.POSITIVE_INFINITY,
    );
    watch(view);
  }

  return {
    jump(view) {
      isQuiet = false;
      watched = null;
      scene.watch(null);
      scene.sleep(false, true);
      scene.clearBubbles();
      for (const id of PCS) {
        back[id] = view.pcs[id].bags ?? 0;
        floor[LEAD_OF[id]] = 0;
      }
      showBags();
      show(view, true);
    },
    play(events, view, speed) {
      if (!events.length) return;
      for (const id of PCS) {
        const mine = events.filter((e) => e.pc === id);
        if (!mine.length) continue;
        const who = LEAD_OF[id];
        const has = (kind: TimedEvent['kind']): boolean => mine.some((e) => e.kind === kind);

        for (const e of mine) {
          if (e.kind === 'step_done') {
            floor[who]++;
            scene.dropBag(who, { ...floor });
          } else if (e.kind === 'copy_ok') {
            const n = back[id] + floor[who];
            back[id] = 0;
            floor[who] = 0;
            if (n > 0) scene.unload(n, total(), { ...floor });
          } else if (e.kind === 'copy_bad') {
            scene.say('camel', EVENT_WORD.copy_bad);
          }
        }
        if (has('batch_done')) scene.cool();
        if (speed > FAST) continue;

        const act = ACTS.find((a) => has(a.kind));
        if (act) scene.leadAct(who, act.act);
        const spoken =
          SPOKEN.find(has) ??
          (act ? (['batch_done', 'task_done', 'step_done'] as const).find(has) : undefined);
        if (spoken) scene.say(who, EVENT_WORD[spoken]);
        if (has('no_answer')) {
          scene.look(who);
          scene.say('dragon', 'No answer');
        } else if (has('look')) scene.look(who);
      }
      if (fitBags(view)) showBags();
    },
    apply(view) {
      if (isQuiet) {
        isQuiet = false;
        scene.sleep(false, false);
      }
      if (fitBags(view)) showBags();
      show(view, false);
    },
    quiet(word, view, jumped = false) {
      // Only the change sets the scene at once. A repeat would stop the idle motion each time.
      const still = !isQuiet && (view === null || jumped);
      if (!isQuiet) {
        isQuiet = true;
        watched = null;
        scene.watch(null);
        scene.sleep(true, still);
        scene.help(false, still);
        scene.say('peerless', null);
      }
      for (const id of PCS) {
        const who = LEAD_OF[id];
        scene.leadState(who, 'waiting', still);
        scene.leadPace(who, 0);
        scene.tag(who, word, null, 'off');
      }
      limits = '';
      scene.cash(null, false, still);
      scene.heat(null, null, [null, null, null], still);
      if (view) return;
      if (total() + floor.michael + floor.freddy > 0) {
        for (const id of PCS) {
          back[id] = 0;
          floor[LEAD_OF[id]] = 0;
        }
        showBags();
      }
    },
    reset() {
      isQuiet = false;
      showBags();
    },
    pickedUp(who, n) {
      const id = PCS.find((x) => LEAD_OF[x] === who);
      if (!id) return;
      const took = Math.min(n, floor[who]);
      floor[who] -= took;
      back[id] += took;
    },
    bags: () => ({ back: total(), floor: { ...floor } }),
  };
}
