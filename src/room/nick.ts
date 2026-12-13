// Nick's room: the eagle, the items, the visits, and the panels.
import { BoxGeometry, Mesh } from 'three';
import type { Pose } from '../eagle/actions';
import { createAnimator } from '../eagle/animator';
import { createBrain } from '../eagle/brain';
import { startManualKeys } from '../eagle/manual-keys';
import { buildEagle, fuseEagle } from '../eagle/model';
import { addMountMarkers } from '../eagle/mount-markers';
import { attachPointer } from '../input/pointer';
import { createRandom } from '../lib/rng';
import { ROOM_BOUNDS, roomCoords, roomPoint } from '../lib/room';
import { clampOffset, panBy, startOffset, zoomAt } from '../lib/view';
import { buildPanel } from '../panel/build';
import { panelContent } from '../panel/content';
import { loadCs2, watchCs2 } from '../stats/cs2';
import { fromTextField } from '../input/text-field';
import { DEV_YALDIDI_FEED_URL, YALDIDI_FEED_URL } from '../yaldidi/data/feed-paths';
import { createBoardFeed } from '../yaldidi/data/board';
import { createVoice } from '../yaldidi/data/voice';
import { createBoardButton, createBoardChip, createBoardStand } from './board-stand';
import { createBubble } from './bubble';
import type { Corkboard } from './corkboard';
import { createExhibit } from './exhibit';
import { createGear } from './gear';
import { ITEM_CLEARANCE, ITEMS } from './items';
import { clampPlace } from './place';
import { createRunner } from './runner';
import { createStatusCard } from './status-card';
import { createTooltip } from './tooltip';
import { createVisits } from './visit';
import { createCircleLine, createStage } from '../stage/stage';
import { RIDE } from '../views';

export interface NickRoom {
  /** Shows the room and starts it, or hides it and stops it. */
  setActive(active: boolean): void;
  /** True while a visit moves the camera away from the overview. */
  inVisit(): boolean;
}

/**
 * The first poll of the Yaldidi voice waits this long after the room shows (ms). It is longer than
 * the long ride between the firm and the sky, which shows the room only while it passes.
 */
const VOICE_START_DELAY_MS = (RIDE.durationS + RIDE.settleS) * 1000 + 400;

export function startNick(opts: { onVisitChange(visiting: boolean): void }): NickRoom {
  const nick = document.querySelector<HTMLElement>('#nick');
  if (!nick) throw new Error('The page has no #nick element.');
  // A hidden room ignores all input. Its frame loop stops.
  let active = true;
  let visiting = false;

  const app = document.querySelector<HTMLElement>('#app');
  if (!app) throw new Error('The page has no #app element.');

  const params = new URLSearchParams(location.search);
  const runner = createRunner();
  const stage = createStage(app, {
    outline: params.has('bounds') ? ROOM_BOUNDS : null,
    foreground: (aspect) => (active && !visiting ? runner(Date.now(), aspect) : null),
  });

  const exhibits = ITEMS.map(createExhibit);
  const exhibitById = new Map(exhibits.map((e) => [e.item.id, e]));
  for (const exhibit of exhibits) stage.scene.add(exhibit.root);
  // The eagle does not land near an item. A drag moves the circle with its item. The brain and the
  // trips read this list, so they use the places of the moment.
  const obstacles = ITEMS.map((item) => ({ ...roomPoint(item.u, item.v), radius: ITEM_CLEARANCE }));
  const obstacleById = new Map(ITEMS.map((item, i) => [item.id, obstacles[i]]));
  // The small corkboard at the edge of the floor. The eagle keeps out of it, as out of an item.
  const stand = createBoardStand();
  stage.scene.add(stand.root);
  obstacles.push(stand.obstacle);
  if (params.has('bounds')) {
    const circle = createCircleLine(stand.obstacle.radius);
    circle.position.set(stand.obstacle.x, 0, stand.obstacle.z);
    stage.scene.add(circle);
  }
  // ?bounds draws each circle on its item, so it moves with the item.
  if (params.has('bounds')) {
    for (const exhibit of exhibits) exhibit.root.add(createCircleLine(ITEM_CLEARANCE));
  }

  const eagle = buildEagle();
  fuseEagle(eagle);
  stage.scene.add(eagle.root);
  // The eagle starts with no gear. A visit to an earned item puts its gear on.
  const gear = createGear(eagle, ITEMS);
  if (params.has('mounts')) addMountMarkers(eagle);

  // ?seed=N replays the same moves. Without it, the seed is random.
  const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
  const seed = Number.isNaN(seedParam) ? Math.floor(Math.random() * 2 ** 32) : seedParam >>> 0;
  console.info(`Seed ${seed}. Add ?seed=${seed} to the address to see the same moves again.`);
  const random = createRandom(seed);

  // Start near the middle of the room, facing +x (90°).
  const start: Pose = { ...roomPoint(0, 0.6), facing: 2 };
  // A squawk that the brain chose while the eagle wanders says the next line of Yaldidi, the
  // eagle's mind. A squawk of a visit or of ?manual says nothing, and a squawk while a line
  // shows or while the status card is open takes no new line.
  const animator = createAnimator(eagle, start, {
    onStart(action) {
      if (action.kind !== 'squawk' || !brain || !voice || visits.mode() !== 'wander') return;
      if (bubble.showing() || card.isOpen() || boardOpen()) return;
      const line = voice.next();
      if (line) bubble.say(line.text);
    },
  });

  // ?manual turns the brain off. Keys start each action instead (see manual-keys.ts).
  const brain = params.has('manual') ? null : createBrain(random, ROOM_BOUNDS, obstacles, start);

  // The lines of Yaldidi. Only a room with a brain polls for them.
  const voice = brain
    ? createVoice(`${import.meta.env.DEV ? DEV_YALDIDI_FEED_URL : YALDIDI_FEED_URL}now.json`)
    : null;
  const bubble = createBubble(nick, {
    camera: stage.camera,
    anchor: eagle.mounts.hat,
    viewport: () => stage.viewport(),
  });
  // The status card of Yaldidi. It reads the newest file of the voice, so it makes no request of
  // its own. In ?manual there is no voice, and the card says that Yaldidi is away.
  const card = createStatusCard(nick, {
    camera: stage.camera,
    head: eagle.mounts.hat,
    feet: eagle.root,
    viewport: () => stage.viewport(),
    file: () => voice?.file() ?? null,
  });
  // The hit box of the eagle for a click: a little larger than the eagle, so a tap finds it.
  const eagleHit = new Mesh(new BoxGeometry(0.8, 1.5, 1.4));
  eagleHit.visible = false;
  eagleHit.position.y = 0.75;
  eagle.root.add(eagleHit);
  /**
   * The voice polls only while the room shows and the tab is visible. The first poll waits a
   * moment, so a lift that only passes the room fetches nothing and uses up no line.
   */
  const syncVoice = (): void => {
    if (active && !document.hidden) voice?.start(VOICE_START_DELAY_MS);
    else voice?.stop();
  };
  addEventListener('visibilitychange', syncVoice);
  syncVoice();

  const offset = startOffset(stage.aspect());

  const host = document.querySelector<HTMLElement>('#panel-host');
  if (!host) throw new Error('The page has no #panel-host element.');

  // The CS2 stats load once at the start, so the monitor panel usually has them at once.
  loadCs2();

  const visits = createVisits({
    animator,
    brain,
    exhibits: exhibitById,
    obstacles,
    gear,
    host,
    offset,
    aspect: () => stage.aspect(),
    slow: params.has('slow'),
  });
  if (!brain) {
    // The action keys do nothing while the board is open.
    startManualKeys(
      animator,
      start,
      random,
      () => active && visits.mode() === 'wander' && !boardOpen(),
    );
  }

  // A click or a tap counts in wander, in a trip, and in focus. A click on the floor sends the eagle
  // there while it wanders, and ends a visit in focus. A click on the eagle while it wanders opens
  // or closes the status card. While the card is open, a click on the floor only closes it.
  const tooltip = createTooltip();
  const canAct = (): boolean => ['wander', 'running', 'focus'].includes(visits.mode());
  // The overview moves only when the camera is in the overview.
  const inOverview = (): boolean => visits.mode() === 'wander' || visits.mode() === 'running';

  // The board file. The room reads it once at its load, for the paper squares of the small board.
  // The open board reads it at the open and each 2 minutes while it is open.
  const boardFeed = createBoardFeed(
    `${import.meta.env.DEV ? DEV_YALDIDI_FEED_URL : YALDIDI_FEED_URL}board.json`,
  );
  let corkboard: Corkboard | null = null;
  let corkboardLoad: Promise<Corkboard> | null = null;
  /** True while the board was opened from the keyboard, so the focus goes back to its button. */
  let boardByKey = false;
  const boardOpen = (): boolean => corkboard?.isOpen() ?? false;
  boardFeed.onChange((file) => {
    stand.setPins(file.pins);
    corkboard?.update(file);
  });
  void boardFeed.load();
  /** Opens the board, only while the eagle wanders. The first open loads the board's code. */
  const openBoard = (byKey: boolean): void => {
    if (!active || visits.mode() !== 'wander') return;
    card.close();
    bubble.hide();
    tooltip.hide();
    corkboardLoad ??= import('./corkboard').then(
      (m) =>
        (corkboard = m.mountCorkboard(nick, {
          onClose: () => {
            boardFeed.stop();
            if (boardByKey) boardButton.focus();
          },
        })),
      (err: unknown) => {
        // A later open tries again.
        corkboardLoad = null;
        throw err;
      },
    );
    void corkboardLoad.then((board) => {
      if (!active || visits.mode() !== 'wander') return;
      boardByKey = byKey;
      board.open(boardFeed.board());
      boardFeed.start();
    });
  };
  const boardButton = createBoardButton(nick, {
    camera: stage.camera,
    stand,
    viewport: () => stage.viewport(),
    onOpen: () => openBoard(true),
  });
  // On a tall screen the stand is off screen at the start, so a chip in the corner opens the board.
  const boardChip = createBoardChip(nick, () => openBoard(false));
  // A hidden tab stops the board's poll. It starts again when the tab shows and the board is open.
  addEventListener('visibilitychange', () => {
    if (document.hidden) boardFeed.stop();
    else if (boardOpen()) boardFeed.start();
  });

  attachPointer(stage.canvas, stage.camera, exhibits, eagleHit, stand.hit, tooltip, {
    open: (id) => {
      if (!active || !canAct()) return;
      card.close();
      void visits.open(id);
      tooltip.hide();
    },
    eagle: () => {
      tooltip.hide();
      card.toggle();
    },
    canPickEagle: () => active && visits.mode() === 'wander',
    board: () => openBoard(false),
    canPickBoard: () => active && visits.mode() === 'wander',
    floor: (point) => {
      if (!active) return;
      if (card.isOpen()) {
        card.close();
        return;
      }
      if (point && inOverview()) visits.runTo(point);
      else void visits.close();
      tooltip.hide();
    },
    canHover: () => active && canAct(),
    // Touch pan and zoom.
    pan: (dx, dy) => {
      if (!active) return;
      if (inOverview()) panBy(offset, dx, dy, stage.viewport(), stage.aspect());
    },
    zoom: (x, y, factor) => {
      if (!active) return;
      if (inOverview()) zoomAt(offset, x, y, factor, stage.viewport(), stage.aspect());
    },
    // A drag moves an item, while the camera shows the overview.
    canDrag: () => active && inOverview(),
    drag: (id, point) => {
      if (!active) return;
      const exhibit = exhibitById.get(id);
      const obstacle = obstacleById.get(id);
      if (!exhibit || !obstacle || !inOverview()) return;
      const { u, v } = roomCoords(point.x, point.z);
      const place = clampPlace(u, v);
      exhibit.moveTo(place.u, place.v);
      const p = roomPoint(place.u, place.v);
      obstacle.x = p.x;
      obstacle.z = p.z;
    },
  });

  // With ?debug, the dev console can reach these objects as `yaldeagle`. `voice.poll()` reads
  // the Yaldidi file at once, without the wait for the next poll.
  if (params.has('debug')) {
    Reflect.set(window, 'yaldeagle', {
      stage,
      eagle,
      animator,
      brain,
      exhibits,
      visits,
      gear,
      voice,
      bubble,
      card,
      boardFeed,
      openBoard,
    });
  }

  // ?panel=<id> opens the panel of one item at once, without a visit. Esc or × closes it.
  const panelId = params.get('panel');
  if (panelId !== null) {
    const item = ITEMS.find((it) => it.id === panelId);
    if (item) {
      const close = (): void => void panel.demolish();
      const panel = buildPanel(host, panelContent(item), {
        speed: params.has('slow') ? 0.25 : 1,
        onClose: close,
      });
      if (item.stats) watchCs2(panel.fill);
      addEventListener('keydown', (event) => {
        if (!active || fromTextField(event)) return;
        if (event.key === 'Escape' && !event.defaultPrevented) close();
      });
    } else {
      console.warn(`Unknown item "${panelId}" in ?panel.`);
    }
  }

  stage.start((dt) => {
    // The brain stops during a visit. The visit moves the eagle then.
    if (brain && visits.mode() === 'wander') {
      // A line waits: the next choice of the brain is a squawk, and the squawk says it. One line
      // never pushes another out. The line waits while the status card or the board is open.
      if (voice?.ready() && !bubble.showing() && !card.isOpen() && !boardOpen()) {
        brain.ask('squawk');
      }
      for (const action of brain.update(dt)) animator.play(action);
    }
    visits.update(dt);
    const nowVisiting = !['wander', 'running'].includes(visits.mode());
    if (nowVisiting !== visiting) {
      visiting = nowVisiting;
      if (visiting) bubble.hide();
      opts.onVisitChange(visiting);
    }
    animator.update(dt);
    for (const exhibit of exhibits) exhibit.update(dt);
    gear.update(dt);
    // A resize can change the limits of the offset.
    clampOffset(offset, stage.aspect());
    stage.setView(visits.view());
    // After the view. The bubble and the card each update the camera's matrix, so they use the
    // camera of this frame. The card and the board are only for the wander mode, so a visit closes
    // them. The bubble does not show under the card, and neither shows over the board.
    const wander = visits.mode() === 'wander';
    if (!wander) corkboard?.close();
    card.setAvailable(wander && !boardOpen());
    boardButton.setAvailable(wander);
    boardChip.setAvailable(wander && !boardOpen() && !card.isOpen());
    card.update();
    boardButton.update();
    if ((card.isOpen() || boardOpen()) && bubble.showing()) bubble.hide();
    bubble.update(dt);
  });

  return {
    setActive(next) {
      active = next;
      if (!next) {
        tooltip.hide();
        bubble.hide();
        card.setAvailable(false);
        corkboard?.close();
        boardButton.setAvailable(false);
        boardChip.setAvailable(false);
      }
      nick.dataset.active = String(next);
      stage.setRunning(next);
      syncVoice();
    },
    inVisit: () => visiting,
  };
}
