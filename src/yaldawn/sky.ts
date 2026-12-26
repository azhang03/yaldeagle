// The YALDAWN sky: Delphi above the clouds. The arms of the research desk stand as figures on
// the cloud floor around the omphalos. The Pythia (R) stands on her tripod in the temple of
// Apollo, Themis holds the read, Tyche turns the wheel of the random books, and the site's
// eagle sits on the omphalos. The view reads the public feed: the roster, the HUD's cards, and
// the documents of the record come from it, and the day runner acts out the trading day.
import { Box3, Mesh, Object3D, Vector3 } from 'three';
import { easeInOutCubic, smoothstep } from '../lib/ease';
import { gap } from '../lib/steps';
import { createFeed, type Feed } from './data/feed';
import type { LiveFile } from './data/contract';
import { prepare, type Scene, type SessionInfo } from './data/model';
import { createDayRun } from './day-run';
import { sessionWord, type Who } from './day';
import { createChips } from './hud/chips';
import { DEV_YALDAWN_FEED_URL, YALDAWN_FEED_URL } from './data/feed-paths';
import { createHud } from './hud/hud';
import {
  LANDMARK_TAGS,
  menuGroups,
  noRecordCard,
  parsePage,
  readCard,
  statusCard,
  tagFact,
} from './hud/lines';
import { createTags } from './hud/tags';
import { createRecord, type PageTarget } from './pages/shell';
import { KNOWN, buildFigure, figureFor, unknownTint, type Figure } from './scene/cast';
import { createClouds } from './scene/clouds';
import { createHeavens } from './scene/heavens';
import {
  FRONT,
  OMPHALOS_AT,
  TEMPLE_AT,
  TEMPLE_RECT,
  THEMIS_AT,
  TYCHE_AT,
  arcSpots,
  plinthRadius,
  type ArcShape,
  type Spot,
} from './scene/layout';
import { createSkyLight, type Phase } from './scene/light';
import { updateRim } from './scene/rim';
import { LANDMARKS, buildSet, type LandmarkId, type Slot } from './scene/set';
import { TEMPLE_SUN } from './scene/set-specs';
import { createSkyStage, type Free, type Orbit } from './scene/stage';
import { createRings } from './scene/ring';
import { lerpAngle } from '../lib/box-kit';

export interface Sky {
  /** Starts and stops the frame loop and the input. */
  setActive(active: boolean): void;
  /** True while a figure or a landmark is open. */
  inVisit(): boolean;
  /** Plays the camera's rise out of the cloud floor to the home view, in `seconds`. */
  arrive(seconds: number): void;
  /** Plays the camera's sink into the cloud floor, in `seconds`. */
  depart(seconds: number): void;
  /** The color of the inside of a cloud now (CSS hex), for the switch's cloud layer. */
  mist(): string;
}

/** What the later features drive: the roster, the clock's phase, the flame, and the figures. */
export interface SkyView extends Sky {
  /** The arms, in the order of the brief. A change adds and removes figures with their `arrive` act. */
  setRoster(arms: readonly string[]): void;
  /** Eases the light to the phase in `seconds`. */
  setPhase(phase: Phase, seconds: number): void;
  /** The hearth's flame, eased on and off. */
  setFlame(on: boolean): void;
  /** The figure of an arm, or null when the arm is not in the roster. */
  figure(arm: string): Figure | null;
  themis(): Figure;
  tyche(): Figure;
  eagle(): Figure;
  /** The one feed of the view. It polls while the view is active. */
  readonly feed: Feed;
  /** The scene state at the clock's time, or null before the model is ready. */
  scene(): Scene | null;
  /** The wall clock of the view (UTC ms). */
  now(): number;
}

/** The seven arms that run now, in the brief's order. */
export const ROSTER_NOW: readonly string[] = [
  'R',
  'R20',
  'A-nosearch',
  'A-headline',
  'A-opus',
  'A-critic',
  'R-late',
];

/** A figure in the scene, on its slot. */
interface Member {
  readonly key: string;
  readonly figure: Figure;
  readonly slot: Slot;
  /** Where the slot goes (the arc changes when the roster changes). */
  readonly goal: Vector3;
  goalFace: number;
  /** True when the figure turns to the visitor on a visit. */
  readonly turns: boolean;
  /** The time since the last tap (s), for the small hop. -1: no hop. */
  pop: number;
  /** The time since the figure began to leave (s). -1: it stays. */
  leaving: number;
  /** True until the arc places the figure for the first time. The first place is a snap. */
  fresh: boolean;
  /** The color of an unknown god, for its tag and its card. null: the default colors. */
  readonly tint: string | null;
  /** True while the mouse is on the figure or on its tag. */
  hot: boolean;
  /** The hover lift, eased from 0 to 1. */
  hover: number;
}

type Subject = { kind: 'member'; m: Member } | { kind: 'landmark'; id: LandmarkId };

/** The document that each landmark opens. */
const LANDMARK_PAGES: Readonly<Record<LandmarkId, PageTarget>> = {
  hearth: { page: 'health' },
  treasury: { page: 'trades' },
  stele: { page: 'about' },
};

/** The camera of a landmark visit: the height of the target and the distance. */
const LANDMARK_VIEW: Readonly<Record<LandmarkId, { y: number; dist: number }>> = {
  hearth: { y: 0.6, dist: 6.5 },
  treasury: { y: 1.5, dist: 10.5 },
  stele: { y: 1.6, dist: 8.5 },
};

/** The height of each landmark's tag: a little over its top (the hearth: over its flame). */
const LANDMARK_TAG_Y: Readonly<Record<LandmarkId, number>> = {
  hearth: 1.25,
  treasury: 3.6,
  stele: 3.35,
};

/**
 * The camera leaves the cloud floor at this part of the eased rise. The switch's cloud layer
 * clears the screen at the same moment.
 */
const BREAK = 0.8;
/** The settle after the rise. It matches the settle of the switch's lift. */
const SETTLE_S = 0.4;
const POP_S = 0.42;
const LEAVE_S = 0.4;

const SKELETON = `<div class="yd-stage"></div><div class="yd-tags"></div>`;

/**
 * Mounts the sky into `host`. The sky starts hidden: setActive(true) shows it and starts its
 * frame loop. opts.onVisitChange runs when a visit starts or ends. opts.first: the page opens with
 * this view. Without it another view runs, so the sky gets ready in the free time between frames.
 */
export async function mountSky(
  host: HTMLElement,
  opts: { first: boolean; onVisitChange(visiting: boolean): void },
): Promise<SkyView> {
  const rest = async (): Promise<void> => {
    if (!opts.first) await gap();
  };
  await rest();
  host.innerHTML = SKELETON;
  const $ = (sel: string): HTMLElement => {
    const el = host.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`The sky has no ${sel}.`);
    return el;
  };
  const stage = createSkyStage<string>($('.yd-stage'));
  const { scene, camera, cam } = stage;
  await rest();
  const light = createSkyLight(scene);
  const heavens = createHeavens(scene);
  const clouds = createClouds(scene);
  await rest();
  const set = buildSet();
  scene.add(set.root);
  await rest();
  const hud = createHud(host);
  const tags = createTags($('.yd-tags'), stage.grab);
  const feed = createFeed(import.meta.env.DEV ? DEV_YALDAWN_FEED_URL : YALDAWN_FEED_URL);
  /**
   * The wall clock of the view. Ages, the stale check, the live session, and the clock read it.
   * The dev option ?now=<ISO time> fakes it: the time runs on from there.
   */
  const fakeNow = import.meta.env.DEV
    ? Date.parse(new URLSearchParams(location.search).get('now') ?? '')
    : NaN;
  const loadedAt = Date.now();
  const wallNow = Number.isFinite(fakeNow)
    ? (): number => fakeNow + (Date.now() - loadedAt)
    : (): number => Date.now();
  /** The one place of the scene state at the clock's time. */
  let sceneNow: Scene | null = null;

  // ---------------------------------------------------------------- the cast
  const members = new Map<string, Member>();
  /** The arms in roster order. */
  let roster: string[] = [];
  const armKey = (arm: string): string => `arm:${arm}`;

  function addMember(
    key: string,
    figure: Figure,
    slot: Slot,
    parent: Object3D,
    at: Spot,
    turns: boolean,
    tag: { sub: string; kind: 'arm' | 'god' | 'unknown'; tint?: string } | null,
  ): Member {
    slot.pivot.add(figure.group);
    slot.root.position.set(at.x, 0, at.z);
    slot.root.rotation.y = at.face;
    parent.add(slot.root);
    const m: Member = {
      key,
      figure,
      slot,
      goal: slot.root.position.clone(),
      goalFace: at.face,
      turns,
      pop: -1,
      leaving: -1,
      fresh: true,
      tint: tag?.tint ?? null,
      hot: false,
      hover: 0,
    };
    members.set(key, m);
    stage.addHit(slot.root, key);
    if (tag)
      tags.add({
        key,
        name: figure.name,
        sub: tag.sub,
        kind: tag.kind,
        anchor: figure.group,
        y: figure.tagY,
        onTap: () => open({ kind: 'member', m }),
        onHover: (on) => {
          m.hot = on;
        },
        ...(tag.tint ? { tint: tag.tint } : {}),
      });
    return m;
  }

  const AT_ORIGIN: Spot = { x: 0, z: 0, face: 0 };
  /** Themis and Tyche stand at fixed places, on plinths with a colored band. */
  function addGod(id: 'themis' | 'tyche', at: Spot, band: string, sub: string): Member {
    const figure = buildFigure(id, null);
    figure.fuse();
    const slot = set.makeSlot('round', plinthRadius(figure.radius), band);
    return addMember(id, figure, slot, set.root, at, true, { sub, kind: 'god' });
  }
  const themis = addGod('themis', THEMIS_AT, '#3f6e9e', 'the read');
  const tyche = addGod('tyche', TYCHE_AT, '#2f8f8a', 'random books');
  await rest();
  const eagleFigure = buildFigure('eagle', null);
  eagleFigure.fuse();
  const eagle = addMember(
    'eagle',
    eagleFigure,
    set.makeSlot('none', 0),
    set.eagleBase,
    AT_ORIGIN,
    true,
    null,
  );

  function addArm(arm: string, animate: boolean): void {
    const id = figureFor(arm);
    const figure = buildFigure(id, arm);
    figure.fuse();
    const pythia = id === 'pythia';
    const slot = pythia
      ? set.makeSlot('none', 0)
      : set.makeSlot(id === 'unknown' ? 'altar' : 'round', plinthRadius(figure.radius));
    const unknown = id === 'unknown';
    addMember(armKey(arm), figure, slot, pythia ? set.pythiaBase : scene, AT_ORIGIN, !pythia, {
      sub: arm,
      kind: unknown ? 'unknown' : 'arm',
      ...(unknown ? { tint: unknownTint(arm) } : {}),
    });
    if (animate) figure.play('arrive');
  }

  function removeMember(m: Member): void {
    if (current?.kind === 'member' && current.m === m) leave();
    tags.remove(m.key);
    stage.removeHit(m.slot.root);
    m.figure.dispose();
    m.slot.dispose();
    members.delete(m.key);
  }

  /** The arc shape that the arms stand on now. A resize across the square changes it. */
  let shapeNow: ArcShape = stage.tall() ? 'tall' : 'wide';
  /** Places the arms on the arc, in roster order. `snap` skips the ease. A new figure always snaps. */
  function layoutArc(snap: boolean): void {
    shapeNow = stage.tall() ? 'tall' : 'wide';
    const onArc = roster
      .map((a) => members.get(armKey(a)))
      .filter((m): m is Member => !!m && m.leaving < 0 && m.turns);
    const spots = arcSpots(
      onArc.map((m) => plinthRadius(m.figure.radius)),
      shapeNow,
    );
    for (const [i, m] of onArc.entries()) {
      const s = spots[i];
      if (!s) continue;
      m.goal.set(s.x, 0, s.z);
      m.goalFace = s.face;
      if (snap || m.fresh) {
        m.slot.root.position.copy(m.goal);
        m.slot.root.rotation.y = s.face;
      }
      m.fresh = false;
    }
  }

  // The home view shows the temple, every figure with its tag, Themis and Tyche, and the
  // landmarks (the hearth, the treasury, and the stele) with their tags, so each can be tapped
  // from home. The view turns around the middle of the scene: over the space between the
  // omphalos and the temple, at the height that the stage's fit gives.
  const homeBox = new Box3();
  /**
   * Writes into homeBox the box of the vertices of the shown meshes under `o`, less `skip` and
   * what it holds. A hidden prop (for an act) does not count. The object at the top counts
   * also when a visit hides it for a while.
   */
  function shownBox(o: Object3D, skip: Object3D | null, top = true): void {
    if ((!top && !o.visible) || o === skip) return;
    if (o instanceof Mesh) homeBox.expandByObject(o, true);
    else for (const c of o.children) shownBox(c, skip, false);
  }
  const homeCenter = new Vector3(0, 3, -1.2);
  const homePoints: Vector3[] = [];
  const homeTags: Vector3[] = [];
  function updateHome(): void {
    homePoints.length = 0;
    homeTags.length = 0;
    const top = TEMPLE_SUN[1] + 0.65;
    for (const x of [TEMPLE_RECT.x0, TEMPLE_RECT.x1]) {
      homePoints.push(new Vector3(x, 0, TEMPLE_RECT.z1), new Vector3(x, top, TEMPLE_AT.z));
    }
    /** Pushes the 8 corners of homeBox, moved by (dx, dz). */
    const corners = (dx: number, dz: number): void => {
      const { min, max } = homeBox;
      for (const x of [min.x, max.x])
        for (const y of [min.y, max.y])
          for (const z of [min.z, max.z]) homePoints.push(new Vector3(x + dx, y, z + dz));
    };
    for (const m of members.values()) {
      if (m.leaving >= 0) continue;
      // An arc plinth may still move: its goal is where it ends.
      const root = m.slot.root;
      const base = root.parent === scene ? m.goal : root.getWorldPosition(new Vector3());
      const now = root.getWorldPosition(new Vector3());
      // The anchor of the tag. The eagle has none.
      if (m !== eagle)
        homeTags.push(
          new Vector3(base.x, base.y + m.slot.pivot.position.y + m.figure.tagY, base.z),
        );
      // The figure (a tree, a staff, a wheel can reach past the plinth) and its plinth, each
      // in its own box: one box for both would reach far past the figure at the top.
      root.updateMatrixWorld(true);
      for (const skip of [null, m.slot.pivot]) {
        homeBox.makeEmpty();
        shownBox(skip ? root : m.slot.pivot, skip);
        if (!homeBox.isEmpty()) corners(base.x - now.x, base.z - now.z);
      }
    }
    // A tall screen (a phone) frames the figures; the treasury and the stele stand far out to
    // the sides and would shrink the scene to a strip, so only the hearth counts there.
    for (const id of LANDMARKS) {
      if (stage.tall() && id !== 'hearth') continue;
      const g = set.landmarks[id];
      homeBox.makeEmpty();
      shownBox(g, null);
      corners(0, 0);
      homeTags.push(g.getWorldPosition(new Vector3()).setY(LANDMARK_TAG_Y[id]));
    }
    stage.setHome(homeCenter, homePoints, homeTags);
  }

  function setRoster(arms: readonly string[]): void {
    const next = [...new Set(arms)];
    const first = members.size <= 3;
    for (const arm of roster) {
      const m = members.get(armKey(arm));
      if (m && !next.includes(arm)) {
        if (first) removeMember(m);
        else m.leaving = 0;
      }
    }
    for (const arm of next) {
      const m = members.get(armKey(arm));
      if (!m) addArm(arm, !first);
      else if (m.leaving >= 0) {
        // An arm that comes back while it leaves stays, and comes in again.
        m.leaving = -1;
        m.figure.play('arrive');
      }
    }
    roster = next;
    layoutArc(first);
    set.root.updateMatrixWorld(true);
    updateHome();
    // The first roster jumps; a later change eases the home view (the stage does it).
    if (first && atHomeView()) stage.jumpHome();
  }

  // ---------------------------------------------------------------- visits
  let current: Subject | null = null;
  const atHomeView = (): boolean => current === null && motion === null;

  const subjectOf = (key: string): Subject | null => {
    if (key === 'hearth' || key === 'treasury' || key === 'stele')
      return { kind: 'landmark', id: key };
    const m = members.get(key);
    return m && m.leaving < 0 ? { kind: 'member', m } : null;
  };
  /** True while the mouse is on a landmark's tag. */
  const placeHot: Record<LandmarkId, boolean> = { hearth: false, treasury: false, stele: false };
  for (const id of LANDMARKS) {
    const g = set.landmarks[id];
    stage.addHit(g, id);
    tags.add({
      key: id,
      ...LANDMARK_TAGS[id],
      kind: 'place',
      anchor: g,
      y: LANDMARK_TAG_Y[id],
      onTap: () => open({ kind: 'landmark', id }),
      onHover: (on) => {
        placeHot[id] = on;
      },
    });
  }

  /** The document of a visit, or null for the eagle, which keeps its small card. */
  function targetOf(s: Subject): PageTarget | null {
    if (s.kind === 'landmark') return LANDMARK_PAGES[s.id];
    if (s.m === themis) return { page: 'read' };
    if (s.m === tyche) return { page: 'random' };
    const arm = s.m.figure.arm;
    return arm ? { page: 'arm', arm } : null;
  }

  const tmpV = new Vector3();
  const tmpDir = new Vector3();
  const tmpOut = new Vector3();
  function viewFor(s: Subject): Orbit {
    const base = new Vector3();
    let y: number;
    let dist: number;
    let out = 0;
    if (s.kind === 'landmark') {
      set.landmarks[s.id].getWorldPosition(base);
      ({ y, dist } = LANDMARK_VIEW[s.id]);
    } else {
      const m = s.m;
      m.slot.pivot.getWorldPosition(base);
      const h = m.figure.tagY;
      y = Math.max(0.5, h * 0.5);
      dist = 4 + h * 2.4;
      if (m === eagle) dist = 5.5;
      else if (!m.turns) {
        // The Pythia, in the temple: a little further back, so the columns frame her.
        y = h * 0.55;
        dist = 5 + h * 2.4;
      } else out = m === themis || m === tyche ? 0.5 : -0.5;
    }
    // Look from the front. An arm on the arc is seen a little from the inside of the arc, so the
    // neighbors stay clear. Themis and Tyche are seen a little from the outside, clear of the temple.
    tmpDir.set(FRONT.x - base.x, 0, FRONT.z - base.z).normalize();
    tmpOut.set(base.x - OMPHALOS_AT.x, 0, base.z - OMPHALOS_AT.z);
    if (tmpOut.lengthSq() > 0.01) tmpDir.addScaledVector(tmpOut.normalize(), out);
    const az = Math.atan2(tmpDir.x, tmpDir.z);
    const tall = stage.tall();
    return {
      target: base.add(tmpV.set(0, y, 0)),
      az,
      el: 0.32,
      dist: dist * (tall ? 1.45 : 1),
    };
  }
  /** A visit flies the camera only when a document leaves at least this much of the scene (px). */
  const MIN_SCENE_PX = 480;

  /**
   * The one place where a visit opens its document, or the eagle's card. A document that leaves
   * too little of the scene in view (the sheet on a phone, a wide tablet) keeps the camera home.
   */
  function open(s: Subject): void {
    if (motion) return;
    hud.closeMenu();
    if (s.kind === 'member') {
      s.m.pop = 0;
      if (s.m === eagle) s.m.figure.play('squawk');
    }
    // The opener takes the focus, so a closed document returns it to the figure's tag.
    if (!tags.focus(s.kind === 'member' ? s.m.key : s.id)) {
      const a = document.activeElement;
      if (a instanceof HTMLElement) a.blur();
    }
    const target = targetOf(s);
    if (target) {
      hud.showCard(null);
      showDoc(target);
      if (sheet.matches || host.clientWidth - docWidth() < MIN_SCENE_PX) {
        if (current) {
          current = null;
          stage.setFree(hud.free(false));
          stage.goHome(1.0);
        }
        syncVisit();
        return;
      }
    } else {
      closeDoc();
      hud.showCard({ kicker: 'On the omphalos', name: eagle.figure.name, line: eagle.figure.line });
    }
    current = s;
    stage.setFree(freeNow());
    stage.flyTo(viewFor(s), 1.1);
    syncVisit();
  }

  /**
   * The tag that takes the focus back after a visit. The tags hide during a visit, so the
   * record cannot return the focus there itself; the frame does it once the tag shows.
   */
  let refocus: string | null = null;
  /** Ends a visit and closes the documents. The camera flies home when `fly`. */
  function leave(fly = true): void {
    closeDoc();
    if (!current) return;
    refocus = current.kind === 'member' ? current.m.key : current.id;
    current = null;
    hud.showCard(null);
    stage.setFree(hud.free(false));
    if (fly) stage.goHome(1.0);
    syncVisit();
  }

  /** On a visit, the figures between the camera and the subject hide. */
  const subjectPos = new Vector3();
  function hideBlockers(): void {
    const s = current;
    if (s) {
      if (s.kind === 'landmark') set.landmarks[s.id].getWorldPosition(subjectPos);
      else s.m.slot.root.getWorldPosition(subjectPos);
    }
    const dx = subjectPos.x - camPos.x;
    const dz = subjectPos.z - camPos.z;
    const len2 = dx * dx + dz * dz;
    for (const m of members.values()) {
      let shown = true;
      if (s && !(s.kind === 'member' && s.m === m) && m.slot.root.parent === scene && len2 > 0) {
        const p = m.slot.root.position;
        const u = ((p.x - camPos.x) * dx + (p.z - camPos.z) * dz) / len2;
        if (u > 0 && u < 0.92) {
          const ex = camPos.x + dx * u - p.x;
          const ez = camPos.z + dz * u - p.z;
          shown = Math.hypot(ex, ez) > plinthRadius(m.figure.radius) + 0.5;
        }
      }
      m.slot.root.visible = shown;
    }
  }

  // From here on, events read values that come later. So the next pause is after all of them.
  await rest();
  /** The key of the figure or landmark under the mouse on the canvas, or null. */
  let hoverKey: string | null = null;
  stage.onHover((key) => {
    hoverKey = key;
    tags.setHot(key);
  });
  stage.onTap((key) => {
    const s = key === null ? null : subjectOf(key);
    if (s) open(s);
    else leave();
  });
  hud.onClose(() => leave());
  hud.onDockResize(() => stage.setFree(freeNow()));
  const isActive = (): boolean => host.dataset.active === 'true';
  addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && isActive() && current) leave();
  });

  // ---------------------------------------------------------------- the record
  /** The documents are full-screen sheets at this width (pages.css). */
  const sheet = matchMedia('(max-width: 699px)');
  function figureLine(arm: string): { name: string; line: string } | null {
    const f = members.get(armKey(arm))?.figure;
    if (f) return { name: f.name, line: f.line };
    const id = figureFor(arm);
    return id === 'unknown' ? null : { name: KNOWN[id].name, line: KNOWN[id].line };
  }
  /** True while a document is open. */
  let docOpen = false;
  /** Above 0 while the sky itself opens or closes a document: its open-change is not a visitor's. */
  let docQuiet = 0;
  let visitingNow = false;
  function syncVisit(): void {
    const v = current !== null || docOpen;
    if (v === visitingNow) return;
    visitingNow = v;
    opts.onVisitChange(v);
  }
  const record = createRecord(host, {
    feed,
    figureLine,
    onOpenChange(on) {
      docOpen = on;
      if (on) hud.closeMenu();
      // The visitor closed the document of a visit: the camera comes home.
      if (!on && !docQuiet && current && targetOf(current)) leave();
      else syncVisit();
    },
  });
  function showDoc(target: PageTarget): void {
    docQuiet++;
    record.open(target);
    docQuiet--;
    docOpen = record.isOpen();
  }
  function closeDoc(): void {
    if (!record.isOpen()) return;
    docQuiet++;
    record.close();
    docQuiet--;
    docOpen = false;
  }
  /** The width of the document on top (px), or 0. */
  function docWidth(): number {
    const docs = host.querySelectorAll<HTMLElement>('.yd-record .yd-doc');
    return docs[docs.length - 1]?.offsetWidth ?? 0;
  }
  /** The free part of the screen now. A document on the right of a wide screen takes its width. */
  function freeNow(): Free | readonly Free[] {
    if (!current || !targetOf(current)) return hud.free(current !== null);
    return hud.free(true, docWidth() || 440);
  }
  // A document from the menu or the read card does not move the camera.
  hud.onOpenPage((target) => {
    if (current) leave();
    record.open(target);
  });

  const params = new URLSearchParams(location.search);
  const extra = params.has('extra') ? ['A-weekend'] : [];
  /** `?page=` opens its document once the view is active and the feed has answered. */
  let startPage = parsePage(params.get('page'));
  function openStartPage(): void {
    if (!startPage || !isActive() || feed.status === 'connecting') return;
    record.open(startPage);
    startPage = null;
  }

  let rosterKey = '';
  let menuKey = '';
  /**
   * The roster comes from the feed: live.arms in the feed's order, or the arms that run now.
   * Once the scene state exists, the director sets the roster from it (an arm joins at its
   * first decision), so this sets it only before.
   */
  function applyRoster(): void {
    const live = feed.live;
    const arms = [...(live ? live.arms.map((a) => a.arm) : ROSTER_NOW), ...extra];
    const key = arms.join(' ');
    if (sceneNow === null && key !== rosterKey) {
      rosterKey = key;
      setRoster(arms);
    }
    applyFacts();
  }
  /**
   * The fact line of each arm's tag: its hedged total as of the scene's time (the glow follows
   * the same number), or the feed's total before the scene exists. setFact writes only a change.
   */
  function applyFacts(): void {
    const live = feed.live;
    const sc = sceneNow;
    for (const arm of roster) {
      let bp: number | null;
      if (sc) {
        const a = sc.arms.find((x) => x.arm === arm);
        bp = a?.total_hedged == null ? null : a.total_hedged * 1e4;
      } else bp = live?.arms.find((x) => x.arm === arm)?.total_hedged_bp ?? null;
      tags.setFact(armKey(arm), tagFact(live ? bp : null));
    }
  }
  /** The roster, the tags, the menu, and the cards follow the feed. */
  function applyFeed(): void {
    applyRoster();
    const live = feed.live;
    const mk = `${live?.built_at ?? feed.status}`;
    if (mk !== menuKey) {
      menuKey = mk;
      hud.setMenu(menuGroups(live, (arm) => figureLine(arm)?.name ?? null));
    }
    refreshCards();
    openStartPage();
  }

  let staleKey = '';
  /** The read card, the status line, and the stale mark, from the scene at the clock's time. */
  function refreshCards(): void {
    applyFacts();
    const live = feed.live;
    const sc = sceneNow;
    const stale = {
      stale: sc?.stale ?? false,
      // The scene can show a replay: the session that the feed waits on is its next session.
      session: sc?.stale ? (live?.next_session ?? null) : null,
    };
    const sk = `${stale.stale} ${stale.session}`;
    if (sk !== staleKey) {
      staleKey = sk;
      record.setStale(stale);
    }
    if (!live) {
      hud.setRead(noRecordCard(feed.status));
      hud.setReplay(false);
      hud.setStatus(null);
      return;
    }
    // In a replay each line tells the state as of the replay's time, and the card says so.
    const replay = !day.clock.live && sc !== null;
    hud.setReplay(replay);
    hud.setRead(readCard(live, sc));
    const sealed =
      sc && sc.session.session === live.next_session
        ? sc.arms.reduce((n, a) => n + (a.sealed ? 1 : 0), 0)
        : null;
    if (live !== nextInfoOf) {
      nextInfoOf = live;
      nextInfo = prepare({ live, arms: {}, session: live.next_session, days: [] }).sessionOf(
        live.next_session,
      );
    }
    const word = sessionWord(nextInfo, wallNow());
    hud.setStatus(statusCard(live, feed.status, stale, wallNow(), { word, sealed, replay }));
  }
  /** The times of the feed's newest session, for the status line's word. Made once per live file. */
  let nextInfoOf: LiveFile | null = null;
  let nextInfo: SessionInfo | null = null;
  // The first drag or tap in the scene fades the hint for good.
  const hintDone = (): void => hud.dismissHint();
  stage.canvas.addEventListener('pointerdown', hintDone, { once: true });
  $('.yd-tags').addEventListener('pointerdown', hintDone, { once: true });
  feed.onChange(applyFeed);
  /** The cards follow the clock and the feed's age once a second, while the view is active. */
  let cardTimer: ReturnType<typeof setInterval> | undefined;
  /** The time since the replay's cards were last written (s). */
  let replayCardAge = 0;

  // ---------------------------------------------------------------- the arrival and the departure
  type Motion = { kind: 'arrive' | 'settle' | 'depart'; t: number; dur: number; depth: number };
  let motion: Motion | null = null;
  const reduced = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
  function lifting(on: boolean): void {
    host.classList.toggle('yd-lifting', on);
    stage.setInput(!on);
  }
  /** How far under its home height the camera starts the rise, so it breaks out at BREAK. */
  function riseDepth(): number {
    const home = stage.home();
    return (home.target.y + home.dist * Math.sin(home.el) - 0.4) / (1 - BREAK);
  }
  function stepMotion(dt: number): void {
    if (!motion) return;
    motion.t += dt;
    const u = Math.min(1, motion.t / motion.dur);
    if (motion.kind === 'arrive') {
      stage.lift = -motion.depth * (1 - easeInOutCubic(u));
      if (u >= 1) motion = { kind: 'settle', t: 0, dur: SETTLE_S, depth: 0 };
    } else if (motion.kind === 'settle') {
      // A small rise past the home height, and back.
      stage.lift = 0.32 * Math.sin(Math.PI * u) * (1 - u * 0.3);
      if (u >= 1) {
        stage.lift = 0;
        motion = null;
        lifting(false);
      }
    } else {
      stage.lift = -motion.depth * easeInOutCubic(u);
      if (u >= 1) motion = null;
    }
  }

  // ---------------------------------------------------------------- the day (F5)
  // The clock, the session in view, and the director. The director's calls land here.
  const dayLayer = document.createElement('div');
  dayLayer.className = 'yd-day';
  host.appendChild(dayLayer);
  const chips = createChips(dayLayer);
  const rings = createRings(scene);
  /** The place of the temple's chips: the roof ridge, so the chip shows by the sun on the gable. */
  const templeAnchor = new Object3D();
  templeAnchor.position.set(TEMPLE_AT.x, TEMPLE_SUN[1] - 1.3, TEMPLE_AT.z);
  scene.add(templeAnchor);
  const figureOfWho = (who: Who): Figure | null => {
    if (who === 'themis') return themis.figure;
    if (who === 'tyche') return tyche.figure;
    if (who === 'eagle') return eagle.figure;
    if (who === 'temple') return null;
    return members.get(armKey(who.slice(4)))?.figure ?? null;
  };
  /** A roster change waits while a visit or a document is open, so no plinth moves under it. */
  let rosterLater: string[] | null = null;
  /** True while the bar is folded aside for a document or a visit. */
  let barAside = false;
  const day = createDayRun({
    feed,
    now: wallNow,
    layer: dayLayer,
    search: location.search,
    reducedMotion: reduced,
    target: {
      setRoster(arms) {
        const next = [...arms, ...extra];
        // The same roster needs no hold and no change.
        if (next.join(' ') === roster.join(' ')) {
          rosterLater = null;
          return;
        }
        if (current !== null || docOpen) rosterLater = next;
        else {
          rosterLater = null;
          setRoster(next);
        }
      },
      setPhase: (phase, seconds) => light.setPhase(phase, seconds),
      setRise: (on, seconds) => light.setRise(on, seconds),
      setFlame: (on) => set.setFlame(on),
      setGlory: (on) => light.setGlory(on),
      flare: () => light.flare(),
      figure: (arm) => members.get(armKey(arm))?.figure ?? null,
      themis: () => themis.figure,
      tyche: () => tyche.figure,
      eagle: () => eagle.figure,
      ring: (kind) => rings.play(kind),
      chip(who, full, hold, short) {
        // A tall screen has room for the short text only.
        const text = short !== undefined && stage.tall() ? short : full;
        const f = figureOfWho(who);
        if (f) chips.show(who, f.group, f.tagY, text, hold);
        else if (who === 'temple') chips.show(who, templeAnchor, 0, text, hold);
      },
      banner: (text) => chips.banner(text),
    },
    openSession(session) {
      if (current) leave();
      record.open({ page: 'session', session });
    },
    onDock(dock) {
      hud.setDock(dock);
      stage.setFree(freeNow());
    },
    onJump: () => chips.clear(),
  });

  // ---------------------------------------------------------------- the frame
  const camPos = new Vector3();
  const fog = { near: 40, far: 160 };
  const tagFrame = {
    toScreen: stage.toScreen,
    camera: camPos,
    width: 1,
    height: 1,
    hidden: false,
    blockers: hud.blockers,
    top: hud.top,
  };
  stage.start((dt, t) => {
    stepMotion(dt);
    day.step(dt);
    const aside = docOpen || current !== null;
    if (aside !== barAside) {
      barAside = aside;
      day.setAside(aside);
    }
    sceneNow = day.scene;
    // A replay can run hours of story time in a second: its cards follow 5 times a second.
    if (!day.clock.live && sceneNow) {
      replayCardAge += dt;
      if (replayCardAge >= 0.2) {
        replayCardAge = 0;
        refreshCards();
      }
    }
    if (rosterLater && current === null && !docOpen) {
      setRoster(rosterLater);
      rosterLater = null;
      // The new figures get their state at once.
      day.resync();
    }
    rings.update(dt);
    camera.getWorldPosition(camPos);
    // Inside the cloud floor the view is the color of the cloud.
    const veil = 1 - smoothstep((camPos.y + 0.4) / 1.6);
    fog.near = cam.dist * 0.9 + 18;
    fog.far = cam.dist + 150;
    light.update(dt, fog, veil);
    heavens.update(camera, light.look, veil);
    updateRim(camera, light.look);
    clouds.update(dt, t);
    set.update(dt, t);

    for (const m of members.values()) {
      m.figure.update(dt, t);
      const root = m.slot.root;
      // A roster change moves the plinths along the arc.
      if (root.position.distanceToSquared(m.goal) > 1e-6) {
        root.position.lerp(m.goal, 1 - Math.exp(-dt * 4));
        root.rotation.y = lerpAngle(root.rotation.y, m.goalFace, 1 - Math.exp(-dt * 4));
      }
      // The chosen figure turns to the visitor at once; the others turn back to the front.
      if (m.turns) {
        const chosen = current?.kind === 'member' && current.m === m;
        let want = 0;
        if (chosen) {
          root.getWorldPosition(tmpV);
          want = Math.atan2(camPos.x - tmpV.x, camPos.z - tmpV.z) - root.rotation.y;
        }
        const p = m.slot.pivot;
        p.rotation.y = lerpAngle(p.rotation.y, want, 1 - Math.exp(-dt * (chosen ? 7 : 3)));
      }
      let s = 1;
      if (m.pop >= 0) {
        m.pop += dt;
        const u = m.pop / POP_S;
        s = 1 + 0.1 * Math.sin(Math.PI * Math.min(1, u)) * (1 - u * 0.5);
        if (u >= 1) m.pop = -1;
      }
      if (m.leaving >= 0) {
        m.leaving += dt;
        s *= Math.max(0, 1 - easeInOutCubic(m.leaving / LEAVE_S));
      }
      // The mouse on a figure or on its tag lifts it a little: it can be tapped.
      const hot = m.hot || hoverKey === m.key;
      m.hover += ((hot ? 1 : 0) - m.hover) * (1 - Math.exp(-dt * 12));
      s *= 1 + 0.06 * m.hover;
      m.slot.pivot.scale.setScalar(s);
    }
    hideBlockers();
    // The mouse on a landmark or on its tag lifts it a little, as it does a figure.
    let hotPlace: LandmarkId | null = null;
    for (const id of LANDMARKS) if (placeHot[id] || hoverKey === id) hotPlace = id;
    set.setHot(hotPlace);
    for (const m of members.values()) {
      if (m.leaving >= LEAVE_S) {
        removeMember(m);
        layoutArc(false);
        updateHome();
      }
    }

    const size = stage.size();
    tagFrame.width = size.width;
    tagFrame.height = size.height;
    tagFrame.hidden = current !== null || motion !== null || stage.lift !== 0;
    tags.position(tagFrame);
    if (refocus !== null && !tagFrame.hidden) {
      const a = document.activeElement;
      // Only when the focus fell to the page or stays in the closing document: a visitor who
      // moved it elsewhere keeps it there.
      const fell = !a || a === document.body || a === host;
      if (fell || (a instanceof HTMLElement && a.closest('.yd-record'))) tags.focus(refocus);
      refocus = null;
    }
    chips.position(dt, tagFrame, tags);
  });
  stage.setRunning(false);

  new ResizeObserver(() => {
    stage.measure();
    hud.measure();
    tags.measure();
    stage.setFree(freeNow());
    if ((stage.tall() ? 'tall' : 'wide') !== shapeNow) {
      layoutArc(true);
      set.root.updateMatrixWorld(true);
      updateHome();
      if (atHomeView()) stage.jumpHome();
    }
    if (current) stage.flyTo(viewFor(current), 0.3);
  }).observe(host);
  void document.fonts?.ready.then(() => tags.measure());

  await rest();
  applyRoster();
  stage.setFree(hud.free(false));
  stage.jumpHome();

  const view: SkyView = {
    setActive(active) {
      if (active) {
        host.dataset.active = 'true';
        stage.setRunning(true);
        // A view that mounted hidden has a 1 px canvas until its resize observer runs. Read
        // the size now, so an arrival at once fits the home view to the real screen. A running
        // stage also draws at once, so no blank frame shows.
        stage.measure();
        hud.measure();
        tags.measure();
        stage.setFree(freeNow());
        // A view that left with the departure comes back at home, above the clouds. The
        // departure may still run: its frame time is capped, so it can lag the switch.
        if (motion?.kind === 'depart' || (!motion && stage.lift !== 0)) {
          motion = null;
          stage.lift = 0;
          lifting(false);
          stage.jumpHome();
        }
        feed.start();
        day.setActive(true);
        refreshCards();
        clearInterval(cardTimer);
        cardTimer = setInterval(refreshCards, 1000);
        openStartPage();
      } else {
        stage.setRunning(false);
        feed.stop();
        clearInterval(cardTimer);
        cardTimer = undefined;
        hud.closeMenu();
        closeDoc();
        syncVisit();
        host.dataset.active = 'false';
      }
    },
    inVisit: () => current !== null || docOpen,
    arrive(seconds) {
      if (reduced()) {
        motion = null;
        stage.lift = 0;
        lifting(false);
        return;
      }
      leave(false);
      stage.measure();
      stage.setFree(hud.free(false));
      stage.jumpHome();
      const depth = riseDepth();
      stage.lift = -depth;
      // `seconds` holds the settle: the rise takes the rest.
      motion = { kind: 'arrive', t: 0, dur: Math.max(0.1, seconds - SETTLE_S), depth };
      lifting(true);
    },
    depart(seconds) {
      if (reduced()) return;
      leave(false);
      motion = { kind: 'depart', t: 0, dur: Math.max(0.1, seconds), depth: riseDepth() };
      lifting(true);
    },
    setRoster,
    setPhase: (phase, seconds) => light.setPhase(phase, seconds),
    setFlame: (on) => set.setFlame(on),
    figure: (arm) => members.get(armKey(arm))?.figure ?? null,
    themis: () => themis.figure,
    tyche: () => tyche.figure,
    eagle: () => eagle.figure,
    feed,
    scene: () => sceneNow,
    now: wallNow,
    mist: () => `#${light.look.mist.getHexString()}`,
  };
  if (new URLSearchParams(location.search).has('debug')) {
    Reflect.set(window, 'yaldawn', view);
    Reflect.set(window, 'yaldawnStage', stage);
  }
  // The feed and the cards stop while the page is hidden.
  addEventListener('visibilitychange', () => {
    if (host.dataset.active !== 'true') return;
    clearInterval(cardTimer);
    if (document.visibilityState === 'hidden') {
      feed.stop();
      cardTimer = undefined;
    } else {
      feed.start();
      refreshCards();
      cardTimer = setInterval(refreshCards, 1000);
    }
  });
  applyFeed();
  // Only a head start. Without it, the first picture compiles the shaders and comes later.
  await stage.warmUp(!opts.first).catch((err: unknown) => console.warn('No warm-up.', err));
  return view;
}
