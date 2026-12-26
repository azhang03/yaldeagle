// The stage of the sky: the renderer, the camera with its orbit, the slow drift at home, the
// flights, the rise of the arrival, picking, and the pointer input. A drag turns the camera
// around its target, the wheel or a pinch zooms, a drag with two fingers, with the right button,
// or with shift held moves the view, a tap picks, and a double tap on empty sky or floor flies
// home. The sky has its own canvas, so its listeners stay on that canvas.
import {
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { compileScene } from '../../lib/compile';
import { easeInOutCubic } from '../../lib/ease';
import { createPacer } from '../../lib/pace';
import { renderProfile } from '../../lib/profile';
import { clamp, clamp01, lerpAngle } from '../../lib/box-kit';
import { type Area, type Room, type Shot, placeShot, shotBox, smallestFit } from './fit';

/** A camera view: it looks at `target` from the turn `az`, the pitch `el`, and the distance `dist`. */
export interface Orbit {
  target: Vector3;
  az: number;
  el: number;
  dist: number;
}

/** The free part of the screen, in px, that the HUD does not cover. */
export interface Free {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface SkyStage<T> {
  readonly renderer: WebGLRenderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly canvas: HTMLCanvasElement;
  /** The camera view of this frame. */
  readonly cam: Orbit;
  /** The canvas size in px. The same object each call; do not keep it. */
  size(): { width: number; height: number };
  /** True on a screen that is taller than wide. */
  tall(): boolean;
  /** Reads the container size now, as the resize observer does later. Call it when the view shows. */
  measure(): void;
  /**
   * Sets what the home view must show: the points, and the anchors of the name tags (a tag
   * needs room above its anchor). The home view turns around a point over `center`: the fit
   * sets its height, so the middle of the scene's box sits there on the screen.
   */
  setHome(center: Vector3, points: readonly Vector3[], tags: readonly Vector3[]): void;
  home(): Orbit;
  /** Flies to the home view and lets the drift start again. */
  goHome(seconds?: number): void;
  /** Jumps to the home view. */
  jumpHome(): void;
  /** Flies to a view, then rests there. The orbit and the zoom still work there. */
  flyTo(view: Orbit, seconds?: number): void;
  /**
   * The free part of the screen. The view centers on it. A list gives the parts that together
   * make the free area (the screen less a card in a corner): each home point must lie in one
   * of them. A change while at home eases the view over HOME_EASE_S; only the first fit and a
   * resize are instant.
   */
  setFree(free: Free | readonly Free[]): void;
  /** The height that the arrival adds to the camera (below 0: under the clouds). */
  lift: number;
  /** false ignores the pointer (during a lift). */
  setInput(on: boolean): void;
  addHit(obj: Object3D, data: T): void;
  removeHit(obj: Object3D): void;
  /** The data of the object at canvas px (x, y), or null. */
  pick(x: number, y: number): T | null;
  /** A tap or a click: the data of the object under it, or null. */
  onTap(fn: (data: T | null) => void): void;
  /** The mouse moved onto an object (its data) or off all of them (null). */
  onHover(fn: (data: T | null) => void): void;
  /**
   * Hands a press on a DOM overlay (a tag) to the stage: a drag turns or moves the camera and a
   * pinch zooms, as on the canvas. A tap runs `tap`.
   */
  grab(ev: PointerEvent, tap: () => void): void;
  /** Writes the canvas px of a world point into out. out.z above 1 means behind the camera. */
  toScreen(p: Vector3, out: Vector3): Vector3;
  /** Runs update(dt, t) each frame after the camera moved, then renders. dt is at most 0.05 s. */
  start(update: (dt: number, t: number) => void): void;
  setRunning(running: boolean): void;
  /**
   * Gets the first picture ready while the view is hidden and stopped. Call it after start.
   * `gently`: another view runs, and it must keep its frames.
   */
  warmUp(gently: boolean): Promise<void>;
  dispose(): void;
}

interface Flight {
  from: Orbit;
  to: Orbit;
  t: number;
  dur: number;
}

const MAX_DT = 0.05;
/** No drift for this long (s) after the last input. */
const IDLE_S = 3.5;
/** The pitch range of the orbit: from a low view of the temple's front to a view down on the arc. */
const EL_MIN = 0.08;
const EL_MAX = 1.25;
const DIST_MIN = 5;
/** A press and a release further apart than this (px) or longer than TAP_MS are not a tap. */
const TAP_SLOP = 7;
const TAP_MS = 600;
/** Two taps on empty sky or floor this close in time (ms) and place (px) fly home. */
const DOUBLE_MS = 400;
const DOUBLE_SLOP = 30;
/** The home view eases to a new fit over this long (s). */
const HOME_EASE_S = 0.6;
/**
 * The pitches that the home view tries. It takes the one that shows the scene largest; when
 * several do, the highest of them, so the scene fills the height and not only the width.
 */
const HOME_EL_WIDE = [0.22, 0.26, 0.3];
const HOME_EL_TALL = [0.45, 0.5, 0.55, 0.6];
/** The moves (a share of the width) that the home view tries to clear a card beside the scene. */
const NUDGES = [0, 0.04, -0.04, 0.08, -0.08];
/** A nudged home view must show the scene this much larger than the centered one. */
const NUDGE_GAIN = 1.04;
/**
 * At home, a band of sky stays over the scene and a band of cloud floor under it: each a share
 * of the screen height at least.
 */
const SKY_SHARE = 0.12;
const FLOOR_SHARE = 0.03;
/**
 * The room (px) that a name tag needs beside and above its anchor. A narrow screen gives less
 * beside it (a share of its width), so the scene stays large there.
 */
const TAG_SIDE_PX = 50;
const TAG_SIDE_SHARE = 0.05;
const TAG_UP_PX = 52;
/** The room (px) around each other home point. */
const POINT_PX = 8;
/**
 * A move of the view keeps the scene's center within this share of the free part's width and
 * height from the middle, so the scene never leaves the screen.
 */
const PAN_SHARE = 0.3;
const copyOrbit = (o: Orbit): Orbit => ({ ...o, target: o.target.clone() });

export function createSkyStage<T>(container: HTMLElement): SkyStage<T> {
  const profile = renderProfile();
  const pacer = createPacer(profile.targetFps);
  const renderer = new WebGLRenderer({ antialias: profile.antialias });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  container.appendChild(renderer.domElement);
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.touchAction = 'none';

  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 1, 300);
  const cam: Orbit = { target: new Vector3(0, 3, -1.2), az: 0, el: 0.3, dist: 22 };
  let width = 1;
  let height = 1;
  const sizeOut = { width, height };
  /** The frame loop runs. */
  let running = false;
  /** The outer box of the free part of the screen. Away from home, the view centers on it. */
  let free: Free = { left: 0, top: 0, right: 0, bottom: 0 };
  /** The parts of the free area, as setFree gave them. */
  let frees: readonly Free[] = [free];
  const offset = { x: 0, y: 0 };

  // The home view fits its points into the free part of the screen.
  const homeTarget = new Vector3(0, 3, -1.2);
  /** The height of the center that setHome gave: each fit starts from it. */
  let homeY0 = 3;
  let homePoints: readonly Vector3[] = [];
  let homeTags: readonly Vector3[] = [];
  const homeView: Orbit = { target: homeTarget, az: 0, el: 0.3, dist: 22 };
  const fitCam = new PerspectiveCamera();
  const fitP = new Vector3();
  /** The home points on the screen at the distance under test. */
  const shot: Shot = {
    xs: new Float64Array(0),
    ys: new Float64Array(0),
    room: new Uint8Array(0),
    n: 0,
  };
  /** Room 0: a point of the scene; room 1: the anchor of a tag. */
  const rooms: Room[] = [
    { side: POINT_PX, up: POINT_PX, down: POINT_PX },
    { side: TAG_SIDE_PX, up: TAG_UP_PX, down: 0 },
  ];
  /** The parts of the free area that the home points may use, in px from the top left. */
  let areas: Area[] = [];
  const placed = { x: 0, y: 0 };
  const box = { x0: 0, y0: 0, x1: 0, y1: 0 };
  /**
   * The view offset of the home view (px). It puts the middle of the home points' box in the
   * middle of the free area, between the band of sky and the band of floor.
   */
  const homeShift = { x: 0, y: 0 };

  function lens(): void {
    camera.fov = tall() ? 62 : 40;
    camera.aspect = width / height;
  }
  function tall(): boolean {
    return height > width;
  }
  /** The world size of one px at distance `dist` from the camera. */
  function unitPx(dist: number): number {
    return (2 * dist * Math.tan((camera.fov * Math.PI) / 360)) / height;
  }

  /** Projects the home points at this distance into `shot`. false: a point is behind the camera. */
  function project(dist: number): boolean {
    placeOn(fitCam, homeTarget, homeView.az, homeView.el, dist, 0);
    fitCam.fov = camera.fov;
    fitCam.aspect = camera.aspect;
    fitCam.near = 0.5;
    fitCam.far = 500;
    fitCam.updateProjectionMatrix();
    fitCam.updateMatrixWorld();
    const n = homePoints.length + homeTags.length;
    if (shot.xs.length < n) {
      shot.xs = new Float64Array(n);
      shot.ys = new Float64Array(n);
      shot.room = new Uint8Array(n);
    }
    shot.n = n;
    for (let i = 0; i < n; i++) {
      const tag = i >= homePoints.length;
      fitP.copy(tag ? homeTags[i - homePoints.length]! : homePoints[i]!).project(fitCam);
      if (fitP.z > 1) return false;
      shot.xs[i] = (fitP.x * width) / 2;
      shot.ys[i] = (-fitP.y * height) / 2;
      shot.room[i] = tag ? 1 : 0;
    }
    return true;
  }
  const fitsAt = (dist: number, nudge: number): boolean =>
    project(dist) && placeShot(shot, rooms, areas, nudge, placed);
  /** The smallest distance at which the home points fit, with this nudge (px). */
  const fitDist = (nudge: number): number => smallestFit(5, 160, (d) => fitsAt(d, nudge));

  function fitHome(): void {
    lens();
    const sky = height * SKY_SHARE;
    const floor = height * FLOOR_SHARE;
    areas = frees.map((f) => ({
      x0: f.left,
      y0: Math.max(f.top, sky),
      x1: width - f.right,
      y1: height - f.bottom - floor,
    }));
    free = {
      left: Math.min(...frees.map((f) => f.left)),
      top: Math.min(...frees.map((f) => f.top)),
      right: Math.min(...frees.map((f) => f.right)),
      bottom: Math.min(...frees.map((f) => f.bottom)),
    };
    rooms[1]!.side = Math.min(TAG_SIDE_PX, width * TAG_SIDE_SHARE);
    homeShift.x = (free.right - free.left) / 2;
    homeShift.y = (free.bottom - free.top) / 2;
    const els = tall() ? HOME_EL_TALL : HOME_EL_WIDE;
    homeTarget.y = homeY0;
    if (!homePoints.length) {
      homeView.el = els[0]!;
      homeView.dist = 22;
      return;
    }
    let best = { score: Infinity, el: els[0]!, y: homeY0, dist: 22, nudge: 0 };
    for (const el of els) {
      homeView.el = el;
      // The center goes up or down until the middle of the scene's box is on it.
      homeTarget.y = homeY0;
      for (let k = 0; k < 3; k++) {
        const d = fitDist(0);
        if (d === Infinity || !project(d)) break;
        shotBox(shot, rooms, box);
        const dy = (((box.y0 + box.y1) / 2) * unitPx(d)) / Math.cos(el);
        homeTarget.y = clamp(homeTarget.y - dy, 0.6, 6);
      }
      // The best placement at this pitch: centered, or nudged when that shows the scene clearly
      // larger.
      let pick = { score: Infinity, dist: Infinity, nudge: 0 };
      for (const n of NUDGES) {
        const d = fitDist(n * width);
        const score = d * (n ? NUDGE_GAIN : 1);
        if (score < pick.score) pick = { score, dist: d, nudge: n };
      }
      // A tie goes to the higher pitch: the scene fills more of the height there.
      if (pick.score <= best.score * 1.01)
        best = {
          score: Math.min(pick.score, best.score),
          el,
          y: homeTarget.y,
          dist: pick.dist,
          nudge: pick.nudge,
        };
    }
    homeView.el = best.el;
    homeTarget.y = best.y;
    homeView.dist = best.dist === Infinity ? 22 : best.dist;
    if (!fitsAt(homeView.dist, best.nudge * width)) return;
    homeShift.x = width / 2 - placed.x;
    homeShift.y = height / 2 - placed.y;
  }
  /**
   * At home, a new fit eases in. Once the visitor turned, moved, or zoomed the camera, it stays
   * where the visitor left it until the next goHome or jumpHome.
   */
  function settleHome(): void {
    if (!atHome || moved || (flight && flight.to === homeView)) return;
    if (flight) return;
    flyTo(homeView, HOME_EASE_S, true);
  }

  function placeOn(
    c: PerspectiveCamera,
    target: Vector3,
    az: number,
    el: number,
    dist: number,
    lift: number,
  ): void {
    c.position.set(
      target.x + dist * Math.cos(el) * Math.sin(az),
      target.y + dist * Math.sin(el) + lift,
      target.z + dist * Math.cos(el) * Math.cos(az),
    );
    c.lookAt(target.x, target.y + lift, target.z);
  }

  let flight: Flight | null = null;
  let atHome = true;
  /** The visitor turned, moved, or zoomed the camera since it last went home. */
  let moved = false;
  /** The center that a move of the view stays near: the home center, or the subject of a visit. */
  const panBase = new Vector3();
  let panHome = true;
  let lastInput = -1e9;
  let clock = 0;
  const stage: SkyStage<T> = {
    renderer,
    scene,
    camera,
    canvas,
    cam,
    lift: 0,
    size() {
      sizeOut.width = width;
      sizeOut.height = height;
      return sizeOut;
    },
    tall,
    measure: () => resize(),
    setHome(center, points, tags) {
      homeTarget.set(center.x, center.y, center.z);
      homeY0 = center.y;
      homePoints = points;
      homeTags = tags;
      fitHome();
      settleHome();
    },
    home: () => homeView,
    goHome(seconds = 1.1) {
      atHome = true;
      moved = false;
      panHome = true;
      flyTo(homeView, seconds, true);
    },
    jumpHome() {
      flight = null;
      atHome = true;
      moved = false;
      panHome = true;
      cam.target.copy(homeView.target);
      cam.az = homeView.az;
      cam.el = homeView.el;
      cam.dist = homeView.dist;
      offset.x = homeShift.x;
      offset.y = homeShift.y;
    },
    flyTo(view, seconds = 1.1) {
      atHome = false;
      panHome = false;
      panBase.copy(view.target);
      flyTo(view, seconds, false);
    },
    setFree(f) {
      frees = Array.isArray(f) ? (f as readonly Free[]) : [f as Free];
      fitHome();
      settleHome();
    },
    setInput(on) {
      inputOn = on;
      if (!on) pointers.clear();
    },
    addHit,
    removeHit,
    pick,
    onTap(fn) {
      tapHandlers.push(fn);
    },
    onHover(fn) {
      hoverHandlers.push(fn);
    },
    grab: (ev, tap) => press(ev, tap),
    toScreen(p, out) {
      out.copy(p).project(camera);
      const z = out.z;
      // The view offset shifts the picture; project() already holds it.
      return out.set(((out.x + 1) / 2) * width, ((1 - out.y) / 2) * height, z);
    },
    start(update) {
      last = performance.now();
      frame = (time: number) => {
        if (!pacer.tick(time)) return;
        const now = performance.now();
        const dt = Math.min((now - last) / 1000, MAX_DT);
        last = now;
        clock += dt;
        stepCamera(dt);
        stepHover();
        update(dt, clock);
        renderer.render(scene, camera);
      };
      running = true;
      renderer.setAnimationLoop(frame);
    },
    setRunning(on) {
      if (!on) {
        running = false;
        renderer.setAnimationLoop(null);
        return;
      }
      if (!frame) return;
      running = true;
      pacer.reset();
      last = performance.now();
      renderer.setAnimationLoop(frame);
    },
    warmUp(gently) {
      const draw = (): void => {
        pacer.reset();
        last = performance.now();
        frame?.(last);
      };
      return compileScene(renderer, scene, camera, draw, gently);
    },
    dispose() {
      renderer.setAnimationLoop(null);
      observer.disconnect();
      renderer.dispose();
      canvas.remove();
    },
  };

  function flyTo(view: Orbit, seconds: number, home: boolean): void {
    // The turn takes the short way, so a flight never spins around the set.
    const to = home ? view : copyOrbit(view);
    flight = { from: copyOrbit(cam), to, t: 0, dur: Math.max(0.05, seconds) };
  }

  function stepCamera(dt: number): void {
    if (flight) {
      flight.t += dt;
      const u = clamp01(flight.t / flight.dur);
      const k = easeInOutCubic(u);
      const a = flight.from;
      const b = flight.to;
      cam.target.lerpVectors(a.target, b.target, k);
      cam.az = lerpAngle(a.az, b.az, k);
      cam.el = a.el + (b.el - a.el) * k;
      cam.dist = Math.exp(Math.log(a.dist) + (Math.log(b.dist) - Math.log(a.dist)) * k);
      if (u >= 1) flight = null;
    } else if (atHome && clock - lastInput > IDLE_S && stage.lift === 0) {
      // The slow drift: a gentle swing left and right of the front.
      cam.az += dt * 0.012 * Math.cos((clock - lastInput) * 0.07);
    }

    // At home the view puts the middle of the scene in the middle of the free area; on a visit
    // it centers on the free part. The shift eases.
    const wantX = atHome ? homeShift.x : (free.right - free.left) / 2;
    const wantY = atHome ? homeShift.y : (free.bottom - free.top) / 2;
    const k = 1 - Math.exp(-dt * 5);
    offset.x += (wantX - offset.x) * k;
    offset.y += (wantY - offset.y) * k;

    lens();
    placeOn(camera, cam.target, cam.az, cam.el, cam.dist, stage.lift);
    // Near and far planes close around the set keep the depth exact. On the rise the camera
    // passes close to the clouds, so the near plane comes close too.
    camera.near = stage.lift === 0 ? clamp(cam.dist * 0.3, 0.3, 8) : 0.3;
    camera.far = cam.dist + 220;
    if (Math.abs(offset.x) + Math.abs(offset.y) > 0.5)
      camera.setViewOffset(width, height, offset.x, offset.y, width, height);
    else camera.clearViewOffset();
    camera.updateProjectionMatrix();
  }

  function resize(): void {
    width = Math.max(1, container.clientWidth);
    height = Math.max(1, container.clientHeight);
    renderer.setPixelRatio(Math.min(devicePixelRatio, profile.maxPixelRatio));
    renderer.setSize(width, height);
    lens();
    const wasHome = atHome && !flight;
    fitHome();
    if (wasHome) {
      cam.el = homeView.el;
      cam.dist = homeView.dist;
      cam.target.copy(homeView.target);
    }
    stepCamera(0);
    // A stopped view is hidden. To draw it here would make the page wait for its shaders.
    if (running) renderer.render(scene, camera);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);

  // Moving the view: the target slides in the plane of the screen.
  const rightDir = new Vector3();
  const upDir = new Vector3();
  const away = new Vector3();
  /** The camera's right and up directions for the current turn and pitch. */
  function axes(): void {
    const s = Math.sin(cam.el);
    rightDir.set(Math.cos(cam.az), 0, -Math.sin(cam.az));
    upDir.set(-s * Math.sin(cam.az), Math.cos(cam.el), -s * Math.cos(cam.az));
  }
  /** Moves the view by (dx, dy) px of the pointer: the scene follows the pointer. */
  function pan(dx: number, dy: number): void {
    axes();
    const u = unitPx(cam.dist);
    cam.target.addScaledVector(rightDir, -dx * u).addScaledVector(upDir, dy * u);
    keepCenter();
  }
  /**
   * Keeps the center of the scene (or of a visit's subject) near the middle of the free part of
   * the screen (PAN_SHARE), after a move, a turn, or a zoom.
   */
  function keepCenter(): void {
    const base = panHome ? homeView.target : panBase;
    axes();
    // The limit has the scale of the home view, so a zoom in does not pull a moved view back.
    const u = unitPx(Math.max(cam.dist, homeView.dist));
    away.subVectors(cam.target, base);
    const mx = (width - free.left - free.right) * PAN_SHARE * u;
    const my = (height - free.top - free.bottom) * PAN_SHARE * u;
    const ax = away.dot(rightDir);
    const ay = away.dot(upDir);
    cam.target.addScaledVector(rightDir, clamp(ax, -mx, mx) - ax);
    cam.target.addScaledVector(upDir, clamp(ay, -my, my) - ay);
    // The part along the line of view does not move the center on the screen, but it must not
    // grow without end over many turns and moves.
    away.subVectors(cam.target, base);
    const most = Math.max(mx, my);
    if (away.length() > most) cam.target.copy(base).addScaledVector(away, most / away.length());
    cam.target.y = Math.max(0.6, cam.target.y);
  }

  // Picking.
  const hits: Object3D[] = [];
  const ray = new Raycaster();
  const ndc = new Vector2();
  function addHit(obj: Object3D, data: T): void {
    obj.userData.skyHit = data;
    hits.push(obj);
  }
  function removeHit(obj: Object3D): void {
    const i = hits.indexOf(obj);
    if (i >= 0) hits.splice(i, 1);
  }
  function pick(x: number, y: number): T | null {
    ndc.set((x / width) * 2 - 1, -(y / height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    for (const h of ray.intersectObjects(hits, true)) {
      let shown = true;
      for (let p: Object3D | null = h.object; p; p = p.parent) if (!p.visible) shown = false;
      if (!shown) continue;
      for (let o: Object3D | null = h.object; o; o = o.parent) {
        if (o.userData.skyHit !== undefined) return o.userData.skyHit as T;
      }
    }
    return null;
  }

  // The hover of the mouse: picked once a frame, only after the mouse moved.
  const hoverHandlers: ((data: T | null) => void)[] = [];
  const hoverAt = { x: 0, y: 0, moved: false, on: false };
  let hovered: T | null = null;
  function stepHover(): void {
    if (!hoverAt.moved) return;
    hoverAt.moved = false;
    const data = hoverAt.on && inputOn && pointers.size === 0 ? pick(hoverAt.x, hoverAt.y) : null;
    if (data === hovered) return;
    hovered = data;
    canvas.style.cursor = data !== null ? 'pointer' : '';
    for (const fn of hoverHandlers) fn(data);
  }

  // Pointer input.
  let inputOn = true;
  const tapHandlers: ((data: T | null) => void)[] = [];
  const pointers = new Map<number, { x: number; y: number }>();
  let down: {
    x: number;
    y: number;
    t: number;
    moved: boolean;
    /** A press with the right button or with shift held: a drag moves the view. */
    pan: boolean;
    /** A press that began on a DOM tag: its tap runs this, not the pick. */
    tap: (() => void) | null;
  } | null = null;
  let pinch = 0;
  /** The last tap on empty sky or floor, for the double tap. */
  const emptyTap = { t: -1e9, x: 0, y: 0 };
  const pinchDist = (): number => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  function input(): void {
    lastInput = clock;
    moved = true;
    // A drag or a zoom ends a flight where it is.
    flight = null;
  }
  /** A press on the canvas, or on a tag that hands its pointer to the canvas. */
  function press(ev: PointerEvent, tap: (() => void) | null): void {
    if (!inputOn) return;
    pointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    try {
      canvas.setPointerCapture(ev.pointerId);
    } catch {
      // A pointer that is already gone cannot be captured. The drag still works on the canvas.
    }
    down =
      pointers.size === 1
        ? {
            x: ev.clientX,
            y: ev.clientY,
            t: performance.now(),
            moved: false,
            pan: ev.button === 2 || ev.shiftKey,
            tap,
          }
        : null;
    if (pointers.size === 2) pinch = pinchDist();
    lastInput = clock;
    hoverAt.moved = true;
  }
  canvas.addEventListener('pointerdown', (ev) => press(ev, null));
  // The right button moves the view, so it opens no menu over the scene.
  canvas.addEventListener('contextmenu', (ev) => ev.preventDefault());
  canvas.addEventListener('pointerleave', () => {
    hoverAt.on = false;
    hoverAt.moved = true;
  });
  canvas.addEventListener('pointermove', (ev) => {
    const p = pointers.get(ev.pointerId);
    if (!p) {
      if (ev.pointerType === 'mouse') {
        hoverAt.x = ev.offsetX;
        hoverAt.y = ev.offsetY;
        hoverAt.on = true;
        hoverAt.moved = true;
      }
      return;
    }
    const dx = ev.clientX - p.x;
    const dy = ev.clientY - p.y;
    p.x = ev.clientX;
    p.y = ev.clientY;
    if (!inputOn) return;
    if (down && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > TAP_SLOP) down.moved = true;
    if (pointers.size === 1 && down?.moved) {
      input();
      if (down.pan) pan(dx, dy);
      else {
        cam.az -= dx * 0.006;
        cam.el = clamp(cam.el + dy * 0.004, EL_MIN, EL_MAX);
        keepCenter();
      }
    } else if (pointers.size === 2) {
      // Two fingers: the gap zooms, and the middle point moves the view (each finger's move
      // moves the middle by half as much).
      const d = pinchDist();
      if (pinch > 10 && d > 10) {
        input();
        cam.dist = clamp(cam.dist * (pinch / d), DIST_MIN, homeView.dist * 1.5);
        pan(dx / 2, dy / 2);
      }
      pinch = d;
    }
  });
  function up(ev: PointerEvent, cancel: boolean): void {
    if (!pointers.has(ev.pointerId)) return;
    pointers.delete(ev.pointerId);
    const d = down;
    down = null;
    pinch = 0;
    if (cancel || !inputOn || !d || d.moved || ev.button === 2) return;
    if (performance.now() - d.t > TAP_MS) return;
    if (d.tap) {
      d.tap();
      return;
    }
    const r = canvas.getBoundingClientRect();
    const data = pick(
      ((ev.clientX - r.left) / r.width) * width,
      ((ev.clientY - r.top) / r.height) * height,
    );
    for (const fn of tapHandlers) fn(data);
    if (data !== null) return;
    // A second tap on empty sky or floor, soon and near the first, flies home.
    const now = performance.now();
    const double =
      now - emptyTap.t < DOUBLE_MS &&
      Math.hypot(ev.clientX - emptyTap.x, ev.clientY - emptyTap.y) < DOUBLE_SLOP;
    emptyTap.t = double ? -1e9 : now;
    emptyTap.x = ev.clientX;
    emptyTap.y = ev.clientY;
    if (double && !flight) stage.goHome();
  }
  canvas.addEventListener('pointerup', (ev) => up(ev, false));
  canvas.addEventListener('pointercancel', (ev) => up(ev, true));
  canvas.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      if (!inputOn) return;
      input();
      cam.dist = clamp(cam.dist * Math.exp(ev.deltaY * 0.0012), DIST_MIN, homeView.dist * 1.5);
      keepCenter();
    },
    { passive: false },
  );

  let frame: ((time: number) => void) | null = null;
  let last = 0;
  resize();
  return stage;
}
