// The stage of the sky: the renderer, the camera with its orbit, the slow drift at home, the
// flights, the rise of the arrival, picking, and the pointer input. A drag turns the camera
// around its target, the wheel or a pinch zooms, and a tap picks. The sky has its own canvas,
// so its listeners stay on that canvas.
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
import { easeInOutCubic } from '../../lib/ease';
import { clamp, clamp01, lerpAngle } from '../../yaldaq/scene/kit';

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
  /** Sets what the home view must show: the points fit into the free part of the screen. */
  setHome(target: Vector3, points: readonly Vector3[]): void;
  home(): Orbit;
  /** Flies to the home view and lets the drift start again. */
  goHome(seconds?: number): void;
  /** Jumps to the home view. */
  jumpHome(): void;
  /** Flies to a view, then rests there. The orbit and the zoom still work there. */
  flyTo(view: Orbit, seconds?: number): void;
  /**
   * The free part of the screen. The view centers on it. With a list, the home view frames its
   * points in the rectangle that shows them largest. A change while at home eases the view
   * over HOME_EASE_S; only the first fit and a resize are instant.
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
   * Hands a press on a DOM overlay (a tag) to the stage: a drag turns the camera and a pinch
   * zooms, as on the canvas. A tap runs `tap`.
   */
  grab(ev: PointerEvent, tap: () => void): void;
  /** Writes the canvas px of a world point into out. out.z above 1 means behind the camera. */
  toScreen(p: Vector3, out: Vector3): Vector3;
  /** Runs update(dt, t) each frame after the camera moved, then renders. dt is at most 0.05 s. */
  start(update: (dt: number, t: number) => void): void;
  setRunning(running: boolean): void;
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
const EL_MIN = 0.1;
const EL_MAX = 1.2;
const DIST_MIN = 5;
/** A press and a release further apart than this (px) or longer than TAP_MS are not a tap. */
const TAP_SLOP = 7;
const TAP_MS = 600;
/** The home view eases to a new fit over this long (s). */
const HOME_EASE_S = 0.6;
/**
 * The room (px) that a name tag needs beside and above the home points. A narrow screen gives
 * less (a share of its width), so the scene stays large there.
 */
const TAG_SIDE_PX = 52;
const TAG_SIDE_SHARE = 0.05;
const TAG_TOP_PX = 30;
const copyOrbit = (o: Orbit): Orbit => ({ ...o, target: o.target.clone() });

export function createSkyStage<T>(container: HTMLElement): SkyStage<T> {
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  container.appendChild(renderer.domElement);
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.touchAction = 'none';

  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 1, 300);
  const cam: Orbit = { target: new Vector3(0, 1.6, -2), az: 0, el: 0.24, dist: 22 };
  let width = 1;
  let height = 1;
  const sizeOut = { width, height };
  let free: Free = { left: 0, top: 0, right: 0, bottom: 0 };
  /** The rectangles that the home view may use; `free` is the one it chose. */
  let frees: readonly Free[] = [free];
  const offset = { x: 0, y: 0 };

  // The home view fits its points into the free part of the screen.
  const homeTarget = new Vector3(0, 1.6, -2);
  let homePoints: readonly Vector3[] = [];
  const homeView: Orbit = { target: homeTarget, az: 0, el: 0.24, dist: 22 };
  const fitCam = new PerspectiveCamera();
  const fitP = new Vector3();
  /** The box of the home points on the screen, in px from the middle (y down). */
  const fitBox = { x0: 0, x1: 0, y0: 0, y1: 0 };
  /**
   * The view offset of the home view (px). It centers the home points across the free part and
   * sets them low in it, so the spare height goes to the sky at the top, not to empty floor.
   */
  const homeShift = { x: 0, y: 0 };

  function lens(): void {
    camera.fov = tall() ? 62 : 40;
    camera.aspect = width / height;
  }
  function tall(): boolean {
    return height > width;
  }

  /** Writes the box of the home points at this distance into fitBox. false: a point is behind. */
  function measureFit(dist: number): boolean {
    placeOn(fitCam, homeView.target, homeView.az, homeView.el, dist, 0);
    fitCam.fov = camera.fov;
    fitCam.aspect = camera.aspect;
    fitCam.near = 0.5;
    fitCam.far = 500;
    fitCam.updateProjectionMatrix();
    fitCam.updateMatrixWorld();
    fitBox.x0 = fitBox.y0 = Infinity;
    fitBox.x1 = fitBox.y1 = -Infinity;
    for (const p of homePoints) {
      fitP.copy(p).project(fitCam);
      if (fitP.z > 1) return false;
      const x = (fitP.x * width) / 2;
      const y = (-fitP.y * height) / 2;
      fitBox.x0 = Math.min(fitBox.x0, x);
      fitBox.x1 = Math.max(fitBox.x1, x);
      fitBox.y0 = Math.min(fitBox.y0, y);
      fitBox.y1 = Math.max(fitBox.y1, y);
    }
    return true;
  }
  /** True when the home points fit into the free part at this distance, with a margin. */
  function fits(dist: number): boolean {
    if (!measureFit(dist)) return false;
    const side = Math.min(TAG_SIDE_PX, width * TAG_SIDE_SHARE);
    const fw = Math.max(40, width - free.left - free.right) - 2 * side;
    const fh = Math.max(40, height - free.top - free.bottom) - TAG_TOP_PX - 16;
    return fitBox.x1 - fitBox.x0 <= fw && fitBox.y1 - fitBox.y0 <= fh;
  }
  /** The smallest distance at which the home points fit into `free`. */
  function fitDist(): number {
    let lo = 6;
    let hi = 80;
    if (!homePoints.length) return 22;
    for (let k = 0; k < 24; k++) {
      const mid = (lo + hi) / 2;
      if (fits(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  }
  function fitHome(): void {
    homeView.el = tall() ? 0.45 : 0.24;
    // The rectangle that shows the scene largest is the one with the nearest fit.
    let best = frees[0] ?? free;
    let bestDist = Infinity;
    for (const f of frees) {
      free = f;
      const d = fitDist();
      if (d < bestDist - 0.01) {
        bestDist = d;
        best = f;
      }
    }
    free = best;
    const hi = bestDist === Infinity ? 22 : bestDist;
    homeView.dist = hi;
    homeShift.x = (free.right - free.left) / 2;
    homeShift.y = (free.bottom - free.top) / 2;
    if (!homePoints.length || !measureFit(hi)) return;
    homeShift.x += (fitBox.x0 + fitBox.x1) / 2;
    homeShift.y += fitBox.y1 - (height - free.top - free.bottom) / 2 + 8;
  }
  /**
   * At home, a new fit eases in. Once the visitor turned or zoomed the camera, it stays where
   * the visitor left it until the next goHome or jumpHome.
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
  /** The visitor turned or zoomed the camera since it last went home. */
  let moved = false;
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
    setHome(target, points) {
      homeTarget.copy(target);
      homePoints = points;
      fitHome();
      settleHome();
    },
    home: () => homeView,
    goHome(seconds = 1.1) {
      atHome = true;
      moved = false;
      flyTo(homeView, seconds, true);
    },
    jumpHome() {
      flight = null;
      atHome = true;
      moved = false;
      cam.target.copy(homeView.target);
      cam.az = homeView.az;
      cam.el = homeView.el;
      cam.dist = homeView.dist;
      offset.x = homeShift.x;
      offset.y = homeShift.y;
    },
    flyTo(view, seconds = 1.1) {
      atHome = false;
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
      frame = () => {
        const now = performance.now();
        const dt = Math.min((now - last) / 1000, MAX_DT);
        last = now;
        clock += dt;
        stepCamera(dt);
        stepHover();
        update(dt, clock);
        renderer.render(scene, camera);
      };
      renderer.setAnimationLoop(frame);
    },
    setRunning(running) {
      if (!running) {
        renderer.setAnimationLoop(null);
        return;
      }
      if (!frame) return;
      last = performance.now();
      renderer.setAnimationLoop(frame);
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

    // The view centers on the free part of the screen; at home it frames the home points. The
    // shift eases.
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
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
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
    renderer.render(scene, camera);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);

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
    /** A press that began on a DOM tag: its tap runs this, not the pick. */
    tap: (() => void) | null;
  } | null = null;
  let pinch = 0;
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
        ? { x: ev.clientX, y: ev.clientY, t: performance.now(), moved: false, tap }
        : null;
    if (pointers.size === 2) pinch = pinchDist();
    lastInput = clock;
    hoverAt.moved = true;
  }
  canvas.addEventListener('pointerdown', (ev) => press(ev, null));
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
      cam.az -= dx * 0.006;
      cam.el = clamp(cam.el + dy * 0.004, EL_MIN, EL_MAX);
    } else if (pointers.size === 2) {
      const d = pinchDist();
      if (pinch > 10 && d > 10) {
        input();
        cam.dist = clamp(cam.dist * (pinch / d), DIST_MIN, homeView.dist * 1.5);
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
    if (cancel || !inputOn || !d || d.moved || performance.now() - d.t > TAP_MS) return;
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
    },
    { passive: false },
  );

  let frame: (() => void) | null = null;
  let last = 0;
  resize();
  return stage;
}
