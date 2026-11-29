// The YALDAWN sky: Delphi above the clouds. The arms of the research desk stand as figures on
// the cloud floor around the omphalos. The Pythia (R) stands on her tripod in the temple of
// Apollo, Themis holds the read, Tyche turns the wheel of the random books, and the site's
// eagle sits on the omphalos. This feature has no feed data yet: the HUD says that there is no
// record yet.
import { Vector3, type Object3D } from 'three';
import { easeInOutCubic, smoothstep } from '../lib/ease';
import { createHud, type CardContent } from './hud/hud';
import { createTags } from './hud/tags';
import { buildFigure, figureFor, unknownTint, type Figure } from './scene/cast';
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
import { buildSet, type LandmarkId, type Slot } from './scene/set';
import { PLINTH_TOP, TEMPLE_SUN } from './scene/set-specs';
import { createSkyStage, type Orbit } from './scene/stage';
import { lerpAngle } from '../yaldaq/scene/kit';

export interface Sky {
  /** Starts and stops the frame loop and the input. */
  setActive(active: boolean): void;
  /** True while a figure or a landmark is open. */
  inVisit(): boolean;
  /** Plays the camera's rise out of the cloud floor to the home view, in `seconds`. */
  arrive(seconds: number): void;
  /** Plays the camera's sink into the cloud floor, in `seconds`. */
  depart(seconds: number): void;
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

/** The text of each landmark's card. F4 puts the documents here. */
const LANDMARK_CARDS: Readonly<Record<LandmarkId, CardContent>> = {
  hearth: {
    kicker: "Hestia's fire",
    name: 'The hearth',
    line: 'The fire of Delphi never went out. Here it will show the health of the record.',
  },
  treasury: {
    kicker: 'The closed trades',
    name: 'The treasury',
    line: 'Greek cities kept their gifts to Apollo in small houses like this one. This one will keep the closed trades.',
  },
  stele: {
    kicker: 'The stele of Delphi',
    name: 'ΓΝΩΘΙ ΣΑΥΤΟΝ',
    line: '"Know yourself": the words at the door of the temple. This stone will tell what this page is and how the test works.',
  },
};

/** The camera of a landmark visit: the height of the target and the distance. */
const LANDMARK_VIEW: Readonly<Record<LandmarkId, { y: number; dist: number }>> = {
  hearth: { y: 0.6, dist: 6.5 },
  treasury: { y: 1.5, dist: 10.5 },
  stele: { y: 1.6, dist: 8.5 },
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
 * frame loop. opts.onVisitChange runs when a visit starts or ends.
 */
export function mountSky(
  host: HTMLElement,
  opts: { onVisitChange(visiting: boolean): void },
): SkyView {
  host.innerHTML = SKELETON;
  const $ = (sel: string): HTMLElement => {
    const el = host.querySelector<HTMLElement>(sel);
    if (!el) throw new Error(`The sky has no ${sel}.`);
    return el;
  };
  const stage = createSkyStage<string>($('.yd-stage'));
  const { scene, camera, cam } = stage;
  const light = createSkyLight(scene);
  const heavens = createHeavens(scene);
  const clouds = createClouds(scene);
  const set = buildSet();
  scene.add(set.root);
  const hud = createHud(host);
  const tags = createTags($('.yd-tags'), stage.grab);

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
    const slot = set.makeSlot('round', plinthRadius(figure.radius), band);
    return addMember(id, figure, slot, set.root, at, true, { sub, kind: 'god' });
  }
  const themis = addGod('themis', THEMIS_AT, '#3f6e9e', 'the read');
  const tyche = addGod('tyche', TYCHE_AT, '#2f8f8a', 'random books');
  const eagle = addMember(
    'eagle',
    buildFigure('eagle', null),
    set.makeSlot('none', 0),
    set.eagleBase,
    AT_ORIGIN,
    true,
    null,
  );

  function addArm(arm: string, animate: boolean): void {
    const id = figureFor(arm);
    const figure = buildFigure(id, arm);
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

  // The home view shows the temple, every figure with its tag, and Themis and Tyche.
  const homeTarget = new Vector3(0, 1.5, -1.6);
  const homePoints: Vector3[] = [];
  function updateHome(): void {
    homePoints.length = 0;
    const top = TEMPLE_SUN[1] + 0.65;
    for (const x of [TEMPLE_RECT.x0, TEMPLE_RECT.x1]) {
      homePoints.push(new Vector3(x, 0, TEMPLE_RECT.z1), new Vector3(x, top, TEMPLE_AT.z));
    }
    for (const m of members.values()) {
      if (m.leaving >= 0) continue;
      // An arc plinth may still move: its goal is where it ends.
      const base =
        m.slot.root.parent === scene ? m.goal : m.slot.root.getWorldPosition(new Vector3());
      const r = plinthRadius(m.figure.radius);
      homePoints.push(
        new Vector3(base.x, base.y + m.figure.tagY + PLINTH_TOP + 0.55, base.z),
        new Vector3(base.x - r, 0, base.z + r),
        new Vector3(base.x + r, 0, base.z + r),
      );
    }
    stage.setHome(homeTarget, homePoints);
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
    if (atHomeView()) stage.jumpHome();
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
  for (const [id, g] of Object.entries(set.landmarks)) stage.addHit(g, id);

  /** The one place where a visit opens its card. F4 attaches the documents here. */
  function openCard(s: Subject): void {
    if (s.kind === 'landmark') {
      hud.showCard(LANDMARK_CARDS[s.id]);
      return;
    }
    const f = s.m.figure;
    const kicker =
      s.m === themis ? 'The read' : s.m === tyche ? 'Random books' : (f.arm ?? 'On the omphalos');
    hud.showCard({ kicker, name: f.name, line: f.line, tint: s.m.tint });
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

  function open(s: Subject): void {
    if (motion) return;
    const was = current !== null;
    current = s;
    if (s.kind === 'member') {
      s.m.pop = 0;
      if (s.m === eagle) s.m.figure.play('squawk');
    }
    openCard(s);
    stage.setFree(hud.free(true));
    stage.flyTo(viewFor(s), 1.1);
    if (!was) opts.onVisitChange(true);
  }

  function leave(fly = true): void {
    if (!current) return;
    current = null;
    hud.showCard(null);
    stage.setFree(hud.free(false));
    if (fly) stage.goHome(1.0);
    opts.onVisitChange(false);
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
  const isActive = (): boolean => host.dataset.active === 'true';
  addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && isActive() && current) leave();
  });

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
  });
  stage.setRunning(false);

  new ResizeObserver(() => {
    stage.measure();
    hud.measure();
    tags.measure();
    stage.setFree(hud.free(current !== null));
    if ((stage.tall() ? 'tall' : 'wide') !== shapeNow) {
      layoutArc(true);
      set.root.updateMatrixWorld(true);
      updateHome();
      if (atHomeView()) stage.jumpHome();
    }
    if (current) stage.flyTo(viewFor(current), 0.3);
  }).observe(host);
  void document.fonts?.ready.then(() => tags.measure());

  const extra = new URLSearchParams(location.search).has('extra') ? ['A-weekend'] : [];
  setRoster([...ROSTER_NOW, ...extra]);
  stage.setFree(hud.free(false));
  stage.jumpHome();

  const view: SkyView = {
    setActive(active) {
      if (active) {
        host.dataset.active = 'true';
        // A view that mounted hidden has a 1 px canvas until its resize observer runs. Read
        // the size now, so an arrival at once fits the home view to the real screen.
        stage.measure();
        hud.measure();
        tags.measure();
        stage.setFree(hud.free(current !== null));
        // A view that left with the departure comes back at home, above the clouds. The
        // departure may still run: its frame time is capped, so it can lag the switch.
        if (motion?.kind === 'depart' || (!motion && stage.lift !== 0)) {
          motion = null;
          stage.lift = 0;
          lifting(false);
          stage.jumpHome();
        }
        stage.setRunning(true);
      } else {
        stage.setRunning(false);
        host.dataset.active = 'false';
      }
    },
    inVisit: () => current !== null,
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
  };
  if (new URLSearchParams(location.search).has('debug')) {
    Reflect.set(window, 'yaldawn', view);
    Reflect.set(window, 'yaldawnStage', stage);
  }
  return view;
}
