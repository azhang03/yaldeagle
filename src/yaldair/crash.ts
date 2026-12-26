// The crash: the YALDAQ tab after an airliner came through the wall of the firm. The view joins
// the feed, the clock, the world, and the displays, and it runs the frame loop.
//
// All displays show the same time: 4 minutes behind real time in live mode, or the time of the
// replay. With no news the page says so, and nothing in the room pretends to work.
import { createBoxStage } from '../lib/box-stage';
import { createClock, type Clock } from '../lib/clock';
import { runBetweenFrames, runNow } from '../lib/steps';
import { createFeed } from './data/feed';
import { DEV_YALDAIR_FEED_URL, YALDAIR_FEED_URL } from './data/feed-paths';
import {
  LIVE_DELAY_MS,
  buildModel,
  eventsBetween,
  staleSince,
  stateAt,
  type Model,
  type ViewState,
} from './data/model';
import { FAST, createDirector } from './director';
import { createDrill } from './drill';
import { createBoardTexture } from './hud/board';
import { boardPage, type BoardPage } from './hud/board-content';
import { createBoardPanel } from './hud/board-panel';
import { isLead, isTag, nameOf, type HudContext, type Subject } from './hud/card-content';
import { createCard } from './hud/cards';
import { createMap } from './hud/map';
import { createReplay } from './hud/replay';
import { createStatus } from './hud/status';
import { createTags } from './hud/tags';
import { wallNow } from './now';
import { LIVING, buildWorld, type Hit, type LivingName, type World } from './scene/world';
import { createVisit } from './visit';

export interface Crash {
  setActive(active: boolean): void;
  inVisit(): boolean;
}

/** The state of the scene and the displays update this often (ms of wall time). */
const STATE_EVERY_MS = 200;
/** What the tags say when there is no news to show. */
const QUIET = {
  connecting: 'Calling the tower',
  empty: 'No signal yet',
  offline: 'No signal',
  stale: 'No news',
} as const;

const SKELETON = `
<div class="ya-stage"></div>
<div class="ya-names"></div>
<div class="ya-hint">Tap anyone, dead or alive</div>`;

/** The start of the clock from the address: ?t=<ISO time>, ?speed=1|10|60, ?paused. */
function clockOptions(): { t: number | null; speed: number | null; paused: boolean } {
  const q = new URLSearchParams(location.search);
  const t = Date.parse(q.get('t') ?? '');
  const speed = Number(q.get('speed'));
  return {
    t: Number.isNaN(t) ? null : t,
    speed: [1, 10, 60].includes(speed) ? speed : null,
    paused: q.has('paused'),
  };
}

/**
 * Mounts the view into `host`. It starts hidden: setActive(true) shows it and starts the feed. The
 * room is large, so it gets ready in small steps while another view runs. `first`: the page opens
 * with this view, so no other view runs and the room gets ready as fast as it can. `drill`: see
 * drill.ts.
 */
export async function mountCrash(
  host: HTMLElement,
  opts: { first: boolean; drill: boolean; onVisitChange(visiting: boolean): void },
): Promise<Crash> {
  host.classList.add('ya-ui');
  host.innerHTML = SKELETON;
  const part = (name: string): HTMLElement => {
    const el = host.querySelector<HTMLElement>(`.${name}`);
    if (!el) throw new Error(`The view has no .${name}.`);
    return el;
  };
  const hint = part('ya-hint');
  const isActive = (): boolean => host.dataset.active === 'true';
  const layoutFor = (): 'wide' | 'tall' => (innerWidth >= innerHeight ? 'wide' : 'tall');

  const feed = createFeed(import.meta.env.DEV ? DEV_YALDAIR_FEED_URL : YALDAIR_FEED_URL, {
    now: wallNow,
  });
  let model: Model | null = null;
  let clock: Clock | null = null;
  let view: ViewState | null = null;

  let layoutName = layoutFor();
  const stage = createBoxStage(part('ya-stage'), {
    rect: { u0: -8, u1: 8, v0: -5, v1: 5, top: 2.9 },
  });
  stage.setRunning(false);
  stage.ground.visible = false;

  const hooks = { onPickup: (who: 'michael' | 'freddy', n: number) => director.pickedUp(who, n) };
  const steps = buildWorld(stage, layoutName, hooks);
  let world: World = opts.first ? runNow(steps) : await runBetweenFrames(steps);
  stage.setRect(world.layout.rect);

  const tags = createTags<LivingName>(part('ya-names'), {
    stage,
    keys: LIVING,
    name: nameOf,
    // During a shot, only the one in it has a name.
    anchor: (key) => (visit.shot && visit.shot !== key ? null : world.anchor(key)),
    lead: isLead,
    onTap: (key) => open(key),
  });
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  /** Peerless is up, because a PC needs a person or the page shows the drill. */
  let up = false;
  const drill = createDrill(opts.drill, {
    help(on, still) {
      world.port.help(on, still || calm.matches);
      const wakes = on && !up && !still && !calm.matches;
      up = on;
      if (!on && visit.shot) visit.leave();
      // In a fast replay he is down again before the camera is there. A visitor who is with him
      // already, or who reads the board or the map, stays.
      if (!wakes || (clock && clock.speed > FAST)) return;
      if (visit.subject === 'peerless' || panel.isOpen() || map.isOpen()) return;
      visit.shoot('peerless');
    },
    say: (who, text, secs) => tags.say(who, text, secs),
  });
  const director = createDirector({
    leadState: (...a) => world.port.leadState(...a),
    leadPace: (...a) => world.port.leadPace(...a),
    leadAct: (...a) => world.port.leadAct(...a),
    look: (...a) => world.port.look(...a),
    watch: (...a) => world.port.watch(...a),
    sleep: (...a) => world.port.sleep(...a),
    setBags: (...a) => world.port.setBags(...a),
    dropBag: (...a) => world.port.dropBag(...a),
    unload: (...a) => world.port.unload(...a),
    cash: (...a) => world.port.cash(...a),
    heat: (...a) => world.port.heat(...a),
    help: (on, still) => drill.help(on, still),
    cool: () => world.port.cool(),
    tag: (who, line, detail, tone) => tags.setLine(who, line, detail, tone),
    say: (who, text, secs) => (who === 'peerless' ? drill.say(text) : tags.say(who, text, secs)),
    clearBubbles: () => tags.clearBubbles(),
  });

  // The displays.
  const status = createStatus(host);
  const map = createMap(host);
  const card = createCard(host, { onClose: () => visit.leave() });
  const panel = createBoardPanel(host, { onClose: () => opts.onVisitChange(false) });
  const board = createBoardTexture({ w: 768, h: 324 });
  let page: BoardPage = boardPage(null, 0);
  function hangBoard(): void {
    const face = world.wreck.board.plane.material;
    face.map = board.texture;
    face.color.set('#ffffff');
    face.needsUpdate = true;
  }
  hangBoard();
  let replay: ReturnType<typeof createReplay> | null = null;

  /** What the cards and the board read. null: there is no feed. */
  const context = (): HudContext | null =>
    model && view ? { view, model, nowMs: wallNow(), old: oldNews() } : null;
  /** The time of the last news when the live page is old. null: the news is fresh, or a replay. */
  const oldNews = (): number | null => (model && clock?.live ? staleSince(model, wallNow()) : null);

  const visit = createVisit<Subject>({
    stage,
    place: (s) => world.place(s),
    show(s) {
      card.update(context(), drill.on);
      card.show(s);
      world.showDead(isTag(s));
    },
    hide() {
      card.hide();
      world.showDead(false);
    },
    box: () => card.measure(),
    onChange(visiting) {
      host.classList.toggle('ya-visiting', visiting);
      hint.classList.add('ya-gone');
      opts.onVisitChange(visiting);
    },
    onShot(on) {
      host.classList.toggle('ya-shot', on);
      hint.classList.add('ya-gone');
    },
  });
  function open(subject: Hit): void {
    if (subject === 'board') {
      visit.leave();
      panel.open();
      panel.update(context());
      hint.classList.add('ya-gone');
      opts.onVisitChange(true);
      return;
    }
    visit.open(subject);
  }
  stage.onTap((data) => {
    if (data) open(data.subject as Hit);
    else visit.leave();
  });
  // The page starts a shot, so a visitor can always end it. A visit ends with the key of its card.
  document.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape' || ev.defaultPrevented || !visit.shot || !isActive()) return;
    ev.preventDefault();
    visit.leave();
  });
  calm.addEventListener('change', () => {
    if (calm.matches && visit.shot) visit.leave();
  });

  /** The room fits into the part of the screen under the displays. */
  function updateInsets(): void {
    const y0 = host.getBoundingClientRect().top;
    const y1 = map.screen.getBoundingClientRect().bottom;
    stage.setInsets({ top: Math.max(56, y1 - y0 + 6), bottom: 12 });
  }

  function applyLayout(): void {
    const want = layoutFor();
    if (want !== layoutName) {
      layoutName = want;
      world.dispose();
      world = runNow(buildWorld(stage, layoutName, hooks));
      stage.setRect(world.layout.rect);
      stage.resetView();
      world.showDead(visit.subject !== null && isTag(visit.subject));
      hangBoard();
      // The shaders of the hidden parts compile now, so the first wake does not wait for them. The
      // shapes go to the graphics card at the stroke, while the picture is one white page.
      void stage.renderer.compileAsync(stage.scene, stage.camera);
      if (view) jump(view);
      else {
        director.reset();
        drill.help(false, true);
      }
    }
    updateInsets();
    visit.resized();
  }
  const sizes = new ResizeObserver(() => {
    if (isActive()) applyLayout();
  });
  sizes.observe(host);
  sizes.observe(map.screen);

  // The feed. A new model is not a jump: the scene goes on. The first model starts the clock,
  // and the first tick of the clock is a jump.
  let reached = new Set<string>();
  function onFeed(): void {
    const files = feed.files;
    if (!files) {
      model = null;
      view = null;
      if (replay) replay.root.hidden = true;
      map.update(null, wallNow());
      return;
    }
    model = buildModel(files);
    // The files can run ahead of the live page. A replay must not show what comes next.
    const bounds = (): { start: number; end: number } => {
      if (!model) return { start: 0, end: 0 };
      const { start, end } = model;
      return { start, end: Math.max(start, Math.min(end, wallNow() - LIVE_DELAY_MS)) };
    };
    clock ??= createClock(bounds, clockOptions(), () => wallNow() - LIVE_DELAY_MS);
    if (!replay) {
      const c = clock;
      replay = createReplay(host, {
        clock: c,
        model: () => model ?? buildModel(files),
        loadDay: (day) => feed.loadDay(day),
        now: wallNow,
      });
    } else {
      replay.root.hidden = false;
      replay.setModel(model);
    }
    // A stop of the map that is reached while the page is open drops the sunglasses.
    const done = new Set(files.route?.stops.filter((s) => s.state === 'done').map((s) => s.id));
    if (reached.size && [...done].some((id) => !reached.has(id))) world.port.cool();
    reached = done;
    map.update(files.route, wallNow());
    lastState = 0;
  }
  feed.onChange(onFeed);

  let lastState = 0;
  /** The scene took a state at once, and applyState did not run since. */
  let jumped = false;
  function jump(to: ViewState): void {
    director.jump(to);
    jumped = true;
    lastState = 0;
  }
  /** The state, the displays, and the open card, some times each second. */
  function applyState(): void {
    const now = wallNow();
    if (model && clock) view = stateAt(model, clock.t);
    const ctx = context();
    const old = oldNews();
    page = boardPage(ctx, performance.now() / 1000, old);
    if (visit.subject) card.update(ctx, drill.on);
    if (panel.isOpen()) panel.update(ctx);
    if (!model || !clock || !view) {
      const kind = feed.status === 'live' ? 'connecting' : feed.status;
      director.quiet(QUIET[kind], null);
      status.update({ kind, t: null, since: null, recordingSince: null });
      return;
    }
    if (old === null) director.apply(view);
    else director.quiet(QUIET.stale, view, jumped);
    jumped = false;
    status.update({
      kind: old !== null ? 'stale' : clock.live ? 'live' : 'replay',
      t: clock.t,
      since: old,
      recordingSince: model.start,
    });
    map.update(model.files.route, now);
  }

  stage.start((dt, t) => {
    if (model && clock) {
      const ran = clock.playing;
      const tick = clock.tick(dt);
      const { from, to } = tick;
      // A replay that reached the live time goes on as the live page.
      if (ran && !clock.playing) clock.goLive();
      if (tick.jumped) {
        view = stateAt(model, to);
        jump(view);
      } else {
        const events = eventsBetween(model, from, to);
        if (events.length) {
          view = stateAt(model, to);
          director.play(events, view, clock.speed);
        }
      }
      replay?.update();
    }
    // The first news sets the scene at once, so the drill waits for it. The board and the large map
    // hide the words that say that it is a drill, so it does not start behind them.
    const covered = panel.isOpen() || map.isOpen();
    if (feed.status !== 'connecting' && (drill.on || !covered)) drill.update(dt);
    const now = performance.now();
    if (now - lastState > STATE_EVERY_MS) {
      lastState = now;
      applyState();
    }
    world.update(dt, t);
    visit.update(dt);
    board.update(page, dt);
    tags.position(dt, { visiting: visit.subject !== null || panel.isOpen(), top: 70 });
  });
  stage.setRunning(false);

  addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') feed.stop();
    else if (isActive()) feed.start();
  });

  if (new URLSearchParams(location.search).has('debug')) {
    Reflect.set(window, 'yaldair', {
      feed,
      stage,
      director,
      open,
      world: () => world,
      clock: () => clock,
      model: () => model,
      view: () => view,
      info: () => ({ ...stage.renderer.info.render }),
    });
  }
  // Only a head start. Without it, the first picture compiles the shaders and comes later.
  await stage.warmUp(!opts.first).catch((err: unknown) => console.warn('No warm-up.', err));

  return {
    setActive(active) {
      if (active) {
        host.dataset.active = 'true';
        applyLayout();
        stage.setRunning(true);
        feed.start();
        if (clock?.live) clock.goLive();
      } else {
        feed.stop();
        stage.setRunning(false);
        drill.restart();
        host.dataset.active = 'false';
      }
    },
    inVisit: () => visit.subject !== null || panel.isOpen(),
  };
}
