// The day of the sky at run time: the session clock, the session in view and its day files, the
// prepared model, the director, the replay bar, and the arrival replay. The sky's frame loop
// calls step() while the view is active.
//
// A new session in view loads its files first and only then becomes the session in view, so the
// frame loop never plans from a half-loaded model. The model is prepared again only when one of
// its inputs changed (live.json, an arm file, a day file of the session, health.json), never
// each frame. In live mode the scene state is read 4 times a second; in a replay each frame.
import { createSessionClock, readOptions, type SessionClock, type Speed } from './data/clock';
import type { DayFile, LiveFile } from './data/contract';
import type { Feed } from './data/feed';
import { fmtSession } from './data/format';
import { momentsBetween, prepare, type PreparedScene, type Scene } from './data/model';
import { etDayOf, momentsOf, storyOf, type Moment, type Story } from './data/story';
import {
  captionOf,
  createDirector,
  liveSession,
  pendingRead,
  plan,
  readBanner,
  sessionBefore,
  sessionWord,
  type DayTarget,
  type PlanOptions,
} from './day';
import { createReplayBar, type BarControl, type ReplayBar } from './hud/replay';

/** In live mode the scene state is read this often (s). */
const LIVE_STEP_S = 0.25;
/** In live mode the session in view and the pending read are checked this often (s). */
const CHECK_S = 1;
/** A moment that a new feed brings plays when it is at most this old (ms). */
export const LATE_MOMENT_MS = 2 * 3600e3;
/** The speed of the arrival replay. */
const ARRIVAL_SPEED = 2;
/** The light eases this long when the scene goes live from a replay (s). */
export const LIVE_EASE_S = 2.5;
/** A jump lands this many story seconds before its moment, so the moment's acts play. */
export const JUMP_LEAD_S = 0.4;

/** The parts of the feed that the day reads. */
export type DayFeed = Pick<Feed, 'live' | 'files' | 'arm' | 'day' | 'onChange'>;

export interface DayRun {
  /** The scene state of the last step, or null with no record. */
  readonly scene: Scene | null;
  readonly clock: SessionClock;
  /** The first activation plays the arrival replay; a later one goes live. */
  setActive(active: boolean): void;
  /** Call each frame while the view is active (dt in wall seconds). */
  step(dt: number): void;
  /** Sets the whole scene state again on the next step, with no acts (new figures came). */
  resync(): void;
  /** True while a document or a visit is open: the bar folds aside, and comes back after. */
  setAside(on: boolean): void;
}

export interface DayRunOptions {
  feed: DayFeed;
  /** The wall clock (the dev option ?now fakes it). */
  now: () => number;
  target: DayTarget;
  /** The layer for the dock. */
  layer: HTMLElement;
  /** The search part of the URL, for ?session, ?at, ?speed, and ?paused. */
  search: string;
  reducedMotion: () => boolean;
  /** Opens the session's scroll in the record. */
  openSession(session: string): void;
  /** The dock was made or changed its size. */
  onDock(dock: HTMLElement | null): void;
  /** Drops the chips and the banner (a jump). */
  onJump(): void;
  /** Makes the replay bar. The tests pass a stub. */
  makeBar?: (layer: HTMLElement, ctl: BarControl) => ReplayBar;
}

const momentKey = (m: Moment): string =>
  `${m.kind}|${m.at}|${m.kind === 'push' ? m.arm : m.kind === 'slot' ? m.slot : ''}`;

const sameList = (a: readonly unknown[], b: readonly unknown[]): boolean =>
  a.length === b.length && a.every((x, i) => x === b[i]);

export function createDayRun(o: DayRunOptions): DayRun {
  const { feed, now, target } = o;
  const clock = createSessionClock(now);
  const director = createDirector(target);
  const url = readOptions(o.search);

  let live: LiveFile | null = null;
  /** The session in view, and the one whose files load to become it. */
  let session: string | null = null;
  let pendingSession: string | null = null;
  /** Each load of a session takes a ticket. A later one wins. */
  let ticket = 0;
  let prepared: PreparedScene | null = null;
  let day: DayFile | null = null;
  let story: Story | null = null;
  /** The objects that the last model was prepared from. */
  let inputs: unknown[] = [];
  let sceneNow: Scene | null = null;
  let lastT = 0;
  let jump = true;
  /** The seconds that the light takes to reach the state of the next jump. */
  let ease = 0;
  /** The clock got a new story of the same session: its seek is not a jump. */
  let quietSeek = false;
  /** A live switch to a new session acts out its moments from this time. */
  let actFrom: number | null = null;
  let liveWait = 0;
  let checkWait = 0;
  let pending: number | null = null;
  let bannerLater: string | null = null;
  /** Moments that a new feed brought, to play on the next step. */
  let late: Moment[] = [];
  const planOpts: PlanOptions = { jumped: true, ease: 0, live: true, speed: 1, day: null };
  let bar: ReplayBar | null = null;
  let activations = 0;
  let arrival = false;

  // ---------------------------------------------------------------- the files
  const daysOf = (s: string): string[] => {
    if (!live) return [];
    const list = [s];
    const before = sessionBefore(live, s);
    if (before) list.push(before);
    return list.filter((x) => live?.sessions.some((r) => r.session === x && r.day_file));
  };

  /** Loads the arm files and the day files of a session. A failed load counts as missing. */
  async function load(s: string): Promise<void> {
    if (!live) return;
    const jobs: Promise<unknown>[] = live.arms.map((a) => feed.arm(a.arm));
    for (const d of daysOf(s)) jobs.push(feed.day(d));
    await Promise.allSettled(jobs);
  }

  function inputsOf(s: string): unknown[] {
    const files = feed.files;
    const list: unknown[] = [live, files.health];
    for (const a of live?.arms ?? []) list.push(files.arms.get(a.arm));
    for (const d of daysOf(s)) list.push(files.days.get(d));
    return list;
  }

  /**
   * Prepares the model and the story of session `s` from the files in memory. A new session is
   * a jump. The same session with the same inputs does nothing; with new inputs it keeps the
   * time, and in live mode the moments that the new feed brought play late.
   */
  function build(s: string, newSession: boolean): void {
    if (!live) return;
    const next = inputsOf(s);
    if (!newSession && sameList(next, inputs)) return;
    inputs = next;
    const files = feed.files;
    const days: DayFile[] = [];
    for (const d of daysOf(s)) {
      const f = files.days.get(d);
      if (f) days.push(f);
    }
    const old = story;
    prepared = prepare({ live, arms: Object.fromEntries(files.arms), session: s, days });
    day = files.days.get(s) ?? null;
    const moments = day ? momentsOf(day, files.health) : [];
    story = storyOf(moments, prepared.session.settled ? undefined : now());
    if (newSession) {
      jump = true;
      late = [];
    } else {
      if (clock.session === s) {
        clock.setStory(story);
        quietSeek = true;
      }
      if (clock.live && old) {
        const seen = new Set([...old.moments, ...late].map(momentKey));
        const t = now();
        const fresh = story.moments.filter(
          (m) => !seen.has(momentKey(m)) && m.at <= t && m.at > t - LATE_MOMENT_MS,
        );
        if (fresh.length) late = late.concat(fresh);
      }
    }
    bar?.setStory(s, story);
  }

  /** True when the day file of `s` is in memory and gives at least one moment. */
  function hasMoments(s: string): boolean {
    const f = feed.files.days.get(s);
    return !!f && momentsOf(f).length > 0;
  }

  /**
   * Loads the files of `s`, then makes it the session in view (a jump). 'superseded' when a
   * later choice came first; 'empty' (with `needMoments`) when the session has no moments.
   */
  async function commit(s: string, needMoments: boolean): Promise<'ok' | 'superseded' | 'empty'> {
    const mine = ++ticket;
    pendingSession = s;
    await load(s);
    if (mine !== ticket) return 'superseded';
    pendingSession = null;
    if (needMoments && !hasMoments(s)) {
      bar?.setNote(`The file of ${fmtSession(s)} could not be loaded.`);
      return 'empty';
    }
    session = s;
    build(s, true);
    return 'ok';
  }

  // ---------------------------------------------------------------- the modes
  /** Goes live. From a replay the light eases (`easeS`). */
  async function goLive(easeS: number): Promise<void> {
    if (arrival) {
      arrival = false;
      bar?.setArrival(null);
    }
    if (live) {
      const s = liveSession(live, now());
      if (s !== session) {
        if ((await commit(s, false)) !== 'ok') return;
      } else {
        // A pick that still loads must not start after this.
        ticket++;
        pendingSession = null;
      }
    }
    clock.goLive();
    jump = true;
    ease = easeS;
  }

  /** A live switch to the next session: its new moments of the last hours play. */
  async function switchLive(s: string): Promise<void> {
    if ((await commit(s, false)) !== 'ok' || !story || !clock.live) return;
    // With no new moments the switch is a jump: the light still blends (dusk to night).
    ease = LIVE_EASE_S;
    const t = now();
    for (const m of story.moments) {
      if (m.at > t - LATE_MOMENT_MS && m.at <= t) {
        actFrom = m.at - 1;
        break;
      }
    }
  }

  async function replay(
    s: string,
    start: { at?: number | null; speed?: Speed | null; paused?: boolean } = {},
  ): Promise<boolean> {
    const done = await commit(s, true);
    // A later choice came first: it decides what shows.
    if (done === 'superseded') return false;
    if (done === 'empty' || !story) {
      // No moments: stay live, or go live from the arrival or another replay.
      if (!clock.live || arrival || !session) await goLive(0);
      return false;
    }
    bar?.setNote(null);
    clock.startReplay(s, story, start);
    jump = true;
    ease = 0;
    return true;
  }

  const atLead = (s: number): number => Math.max(0, s - JUMP_LEAD_S);

  function makeBar(): void {
    if (bar) return;
    const ctl: BarControl = {
      clock,
      pick: (s) => {
        if (arrival) {
          arrival = false;
          bar?.setArrival(null);
        }
        void replay(s);
      },
      seek: (s) => {
        if (!session || !story) return;
        if (clock.live) void replay(session, { at: story.toTime(s), paused: true });
        else clock.seek(s);
      },
      jump: (s) => {
        if (!session || !story) return;
        if (clock.live) void replay(session, { at: story.toTime(atLead(s)), paused: false });
        else {
          clock.seek(atLead(s));
          clock.play();
        }
      },
      toReplay: (then) => {
        if (!session || !story) return;
        void replay(session, { at: now(), paused: true }).then((ok) => {
          if (ok) then(clock);
        });
      },
      live: () => void goLive(LIVE_EASE_S),
      open: (s) => o.openSession(s),
      word: (s) => sessionWord(prepared?.sessionOf(s) ?? null, now()),
      onLayout: () => o.onDock(bar?.dock ?? null),
      now,
    };
    bar = (o.makeBar ?? createReplayBar)(o.layer, ctl);
    o.onDock(bar.dock);
  }

  /** The feed changed: a new live.json, or a file loaded. */
  function onFeed(): void {
    const next = feed.live;
    if (!next) return;
    const first = live === null;
    const changed = next !== live;
    live = next;
    if (changed) {
      makeBar();
      bar?.setSessions(live.sessions);
    }
    if (first) {
      start();
      return;
    }
    if (session && pendingSession === null) build(session, false);
    if (changed && session) {
      const s = session;
      void load(s).then(() => {
        if (session === s && pendingSession === null) build(s, false);
      });
    }
  }

  /** The first record: the URL's replay, the arrival replay, or live. */
  function start(): void {
    if (!live) return;
    if (url.session && live.sessions.some((r) => r.session === url.session)) {
      void replay(url.session, url);
      return;
    }
    const last = live.last_settled_session;
    if (!url.session && activations === 1 && last && !o.reducedMotion()) {
      arrival = true;
      bar?.setArrival(`Replay of ${fmtSession(last)}`);
      void replay(last, { speed: ARRIVAL_SPEED });
      return;
    }
    void goLive(0);
  }

  feed.onChange(onFeed);

  return {
    get scene() {
      return sceneNow;
    },
    clock,
    setAside(on) {
      bar?.setAside(on);
    },
    resync() {
      jump = true;
    },
    setActive(active) {
      if (!active) return;
      activations++;
      if (!live) {
        onFeed();
        return;
      }
      // A later activation in the same page load: no arrival replay, the scene is live.
      if (arrival) void goLive(0);
    },
    step(dt) {
      if (!prepared || !story) return;
      const tick = clock.tick(dt);
      if (tick.jumped) {
        if (quietSeek) quietSeek = false;
        else jump = true;
      }
      director.step(dt);
      bar?.update();
      if (!jump) bar?.setCaption(captionOf(clock.t, prepared.session));

      // The arrival ends at the end of its story: then the scene is live.
      if (arrival && !clock.live && clock.s !== null && clock.s >= story.duration)
        void goLive(LIVE_EASE_S);

      const wall = now();
      if (clock.live && live) {
        checkWait -= dt;
        if (checkWait <= 0 && pendingSession === null) {
          checkWait = CHECK_S;
          const s = liveSession(live, wall);
          if (s !== session) void switchLive(s);
          const r = pendingRead(live.reads, etDayOf(wall));
          const readDay = r?.day ?? null;
          if (readDay !== pending) {
            pending = readDay;
            if (r) bannerLater = readBanner(r);
          }
        }
        liveWait -= dt;
        if (liveWait > 0 && !jump && !late.length && !bannerLater && actFrom === null) return;
        liveWait = LIVE_STEP_S;
      }

      // A live switch: the state as it was just before the first new moment, then the moments.
      if (actFrom !== null) {
        director.clear();
        o.onJump();
        planOpts.jumped = true;
        planOpts.ease = LIVE_EASE_S;
        planOpts.live = true;
        planOpts.speed = 1;
        planOpts.day = day;
        sceneNow = prepared.sceneAt(actFrom, wall);
        director.run(plan(null, sceneNow, [], planOpts));
        lastT = actFrom;
        actFrom = null;
        jump = false;
      }

      const t = clock.t;
      const next = prepared.sceneAt(t, wall);
      let moments: readonly Moment[] = [];
      if (jump) {
        director.clear();
        o.onJump();
        late = [];
      } else {
        moments = momentsBetween(story, lastT, t);
        if (late.length) {
          // A late moment after lastT is in the story's own moments already.
          const before = late.filter((m) => m.at <= lastT);
          late = [];
          if (before.length) moments = [...before, ...moments];
        }
      }
      planOpts.jumped = jump;
      planOpts.ease = jump ? ease : 0;
      planOpts.live = clock.live;
      planOpts.speed = clock.live ? 1 : clock.speed;
      planOpts.day = day;
      director.run(plan(sceneNow, next, moments, planOpts));
      if (jump) bar?.setCaption(captionOf(t, prepared.session));
      jump = false;
      ease = 0;
      // After the jump handling, so a jump in the same frame does not clear it.
      if (bannerLater) {
        target.banner(bannerLater);
        bannerLater = null;
      }
      sceneNow = next;
      lastT = t;
    },
  };
}
