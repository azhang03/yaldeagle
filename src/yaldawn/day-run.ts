// The day of the sky at run time: the session clock, the session in view and its day files, the
// prepared model, the director, the replay bar, and the arrival replay. The sky's frame loop
// calls step() while the view is active.
//
// The model is prepared again only when the feed's files or the session in view change, never
// each frame. In live mode the scene state is read 4 times a second; in a replay each frame.
import { createSessionClock, readOptions, type SessionClock } from './data/clock';
import type { DayFile, LiveFile } from './data/contract';
import type { Feed } from './data/feed';
import { fmtSession } from './data/format';
import { momentsBetween, prepare, type PreparedScene, type Scene } from './data/model';
import { etDayOf, momentsOf, storyOf, type Moment, type Story } from './data/story';
import {
  createDirector,
  liveSession,
  pendingRead,
  plan,
  readBanner,
  sessionBefore,
  type DayTarget,
  type PlanOptions,
} from './day';
import { createReplayBar, type ReplayBar } from './hud/replay';

/** In live mode the scene state is read this often (s). */
const LIVE_STEP_S = 0.25;
/** In live mode the session in view and the pending read are checked this often (s). */
const CHECK_S = 1;
/** A moment that a new feed brings plays when it is at most this old (ms). */
const LATE_MOMENT_MS = 2 * 3600e3;
/** The speed of the arrival replay. */
const ARRIVAL_SPEED = 2;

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
}

export interface DayRunOptions {
  feed: Feed;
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
  /** The dock was made, changed its size, or went (null). */
  onDock(dock: HTMLElement | null): void;
  /** Drops the chips and the waiting acts (a jump). */
  onJump(): void;
}

const momentKey = (m: Moment): string =>
  `${m.kind}|${m.at}|${m.kind === 'push' ? m.arm : m.kind === 'slot' ? m.slot : ''}`;

export function createDayRun(o: DayRunOptions): DayRun {
  const { feed, now, target } = o;
  const clock = createSessionClock(now);
  const director = createDirector(target);
  const url = readOptions(o.search);

  let live: LiveFile | null = null;
  /** The session in view and the files that make its scene. */
  let session: string | null = null;
  let prepared: PreparedScene | null = null;
  let day: DayFile | null = null;
  let story: Story | null = null;
  let sceneNow: Scene | null = null;
  let lastT = 0;
  let jump = true;
  let liveWait = 0;
  let checkWait = 0;
  let pending: number | null = null;
  /** Moments that a new feed brought, to play on the next step. */
  let late: Moment[] = [];
  /** The options of plan(), one object for every step. */
  const planOpts: PlanOptions = { jumped: true, live: true, speed: 1, day: null };
  let bar: ReplayBar | null = null;
  let activations = 0;
  let arrival = false;
  /** The replay that waits for its day file. A later choice wins. */
  let ticket = 0;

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

  /** Prepares the model and the story of the session in view from the files in memory. */
  function rebuild(): void {
    if (!live || !session) return;
    const files = feed.files;
    const days: DayFile[] = [];
    for (const d of daysOf(session)) {
      const f = files.days.get(d);
      if (f) days.push(f);
    }
    const arms = Object.fromEntries(files.arms);
    const old = story;
    const sameSession = prepared?.input.session === session;
    prepared = prepare({ live, arms, session, days });
    day = files.days.get(session) ?? null;
    const moments = day ? momentsOf(day, files.health) : [];
    story = storyOf(moments, prepared.session.settled ? undefined : now());
    if (clock.session === session) clock.setStory(story);
    // In live mode a new feed can bring moments that are already past: a push, or the settle.
    if (sameSession && old && clock.live) {
      const seen = new Set(old.moments.map(momentKey));
      const t = now();
      late = story.moments.filter(
        (m) => !seen.has(momentKey(m)) && m.at <= t && m.at > t - LATE_MOMENT_MS,
      );
    } else jump = true;
    bar?.setStory(session, story);
  }

  /** Makes the session in view `s`: loads its files, then prepares. */
  async function view(s: string): Promise<boolean> {
    const mine = ++ticket;
    session = s;
    rebuild();
    await load(s);
    if (mine !== ticket) return false;
    rebuild();
    return true;
  }

  // ---------------------------------------------------------------- the modes
  function goLive(): void {
    ticket++;
    arrival = false;
    bar?.setArrival(null);
    clock.goLive();
    jump = true;
    if (live) void view(liveSession(live, now(), settledAt));
  }
  /** True while a replay waits for its files. */
  let loadingReplay = false;

  async function replay(
    s: string,
    start: { at?: number | null; speed?: 1 | 2 | 4 | null; paused?: boolean } = {},
  ): Promise<void> {
    // While the day file loads, the live check must not take the session back.
    loadingReplay = true;
    const ok = await view(s);
    loadingReplay = false;
    if (!ok || !story) return;
    clock.startReplay(s, story, start);
    jump = true;
  }

  const settledAt = (s: string): number | null => {
    const f = feed.files.days.get(s);
    const at = f?.settled_at ? Date.parse(f.settled_at) : NaN;
    return Number.isFinite(at) ? at : null;
  };

  function makeBar(): void {
    if (bar) return;
    bar = createReplayBar(o.layer, {
      clock,
      pick: (s) => {
        arrival = false;
        bar?.setArrival(null);
        void replay(s);
      },
      seek: (s) => {
        if (!session) return;
        if (clock.live && story) {
          const t = story.toTime(s);
          void replay(session, { at: t, paused: true });
        } else clock.seek(s);
      },
      toReplay: (then) => {
        if (!session || !story) return;
        const at = now();
        void replay(session, { at, paused: true }).then(() => then(clock));
      },
      live: goLive,
      open: (s) => o.openSession(s),
      onLayout: () => o.onDock(bar?.dock ?? null),
    });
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
    rebuild();
    if (changed && session) void load(session).then(() => rebuild());
  }

  /** The first record: the URL's replay, the arrival replay, or live. */
  function start(): void {
    if (!live) return;
    if (url.session) {
      void replay(url.session, url);
      return;
    }
    const last = live.last_settled_session;
    if (activations === 1 && last && !o.reducedMotion()) {
      arrival = true;
      bar?.setArrival(`Replay of ${fmtSession(last)}`);
      void replay(last, { speed: ARRIVAL_SPEED });
      return;
    }
    goLive();
  }

  feed.onChange(onFeed);

  return {
    get scene() {
      return sceneNow;
    },
    clock,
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
      if (arrival) goLive();
    },
    step(dt) {
      if (!prepared || !story) return;
      const tick = clock.tick(dt);
      if (tick.jumped) jump = true;
      director.step(dt);
      bar?.update();

      // The arrival ends at the end of its story: then the scene is live.
      if (arrival && !clock.live && clock.s !== null && clock.s >= story.duration) goLive();

      if (clock.live && live) {
        checkWait -= dt;
        if (checkWait <= 0 && !loadingReplay) {
          checkWait = CHECK_S;
          const s = liveSession(live, now(), settledAt);
          if (s !== session) void view(s);
          const r = pendingRead(live.reads, etDayOf(now()));
          const readDay = r?.day ?? null;
          if (readDay !== pending) {
            pending = readDay;
            if (r) target.banner(readBanner(r));
          }
        }
        liveWait -= dt;
        if (liveWait > 0 && !jump && !late.length) return;
        liveWait = LIVE_STEP_S;
      }

      const t = clock.t;
      const next = prepared.sceneAt(t, now());
      let moments: readonly Moment[] = [];
      if (!jump) {
        moments = momentsBetween(story, lastT, t);
        if (late.length) moments = [...late, ...moments];
      }
      if (late.length) late = [];
      if (jump) {
        director.clear();
        o.onJump();
      }
      planOpts.jumped = jump;
      planOpts.live = clock.live;
      planOpts.speed = clock.live ? 1 : clock.speed;
      planOpts.day = day;
      director.run(plan(sceneNow, next, moments, planOpts));
      jump = false;
      sceneNow = next;
      lastT = t;
    },
  };
}
