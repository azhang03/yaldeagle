// The cast gallery (`/?cast`, dev server only): each figure on a plinth in a row, on a light
// floor in a warm light, with a button for each act, the glow, and the rest. A tap on a figure
// or its name brings the camera to it. Address options: `&focus=<figure>` starts on one figure,
// `&yaw=<degrees>` turns the camera, `&glow`, `&rest`.
import {
  Color,
  CylinderGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { buildFigure, KNOWN, type Figure, type FigureId } from './index';
import { sampleActs } from './samples';

const IDS = [...Object.keys(KNOWN), 'unknown'] as FigureId[];
const PLINTH_H = 0.3;

const CSS = `
#yaldawn.yd-gallery { background: #fdf3e6; touch-action: none; }
#yaldawn.yd-gallery canvas { display: block; position: absolute; inset: 0; }
#yaldawn .yg-bar { position: absolute; left: 0; right: 0; bottom: 0; z-index: 2; padding: 8px 10px 10px;
  background: rgba(255, 250, 242, 0.92); border-top: 2px solid #e2b862; font: 13px system-ui, sans-serif;
  color: #3a2a1a; display: flex; flex-direction: column; gap: 6px; }
#yaldawn .yg-row { display: flex; flex-wrap: wrap; gap: 5px; align-items: center; }
#yaldawn .yg-row b { font: 700 15px Georgia, serif; margin-right: 6px; }
#yaldawn .yg-bar button { min-height: 32px; padding: 2px 10px; border: 1px solid #d6b47a; border-radius: 8px;
  background: #fffaf0; color: #3a2a1a; font: inherit; cursor: pointer; }
#yaldawn .yg-bar button[aria-pressed='true'] { background: #f2b544; border-color: #c88a1a; }
#yaldawn .yg-figs button { padding: 2px 8px; }
#yaldawn .yg-line { color: #6b5540; max-width: 70ch; }
`;

interface Slot {
  readonly fig: Figure;
  x: number;
  z: number;
  readonly plinth: Mesh;
  readonly ring: Mesh;
  glow: boolean;
  rest: boolean;
}

/** Fills `host` with the gallery. The host must be shown (data-active="true"). */
export function mountCastGallery(host: HTMLElement): void {
  const params = new URLSearchParams(location.search);
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  host.classList.add('yd-gallery');

  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  host.appendChild(renderer.domElement);

  const scene = new Scene();
  scene.background = new Color('#fdf1e4');
  scene.add(new HemisphereLight('#ffffff', '#efe2d2', 1.75));
  const sun = new DirectionalLight('#ffe0b8', 1.9);
  sun.position.set(-6, 7, 9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, {
    left: -18,
    right: 18,
    top: 14,
    bottom: -14,
    near: 1,
    far: 50,
  });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);

  const floor = new Mesh(
    new PlaneGeometry(200, 200),
    new MeshLambertMaterial({ color: '#ffffff' }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);

  const plinthGeo = new CylinderGeometry(1, 1.06, PLINTH_H, 8);
  const ringGeo = new CylinderGeometry(1.08, 1.08, 0.06, 8);
  const marble = new MeshLambertMaterial({ color: '#f6f0e6' });
  const gold = new MeshLambertMaterial({ color: '#e0a83a' });

  const slots: Slot[] = [];
  for (const id of IDS) {
    const fig = buildFigure(id, id === 'unknown' ? 'A-weekend' : null);
    const r = fig.radius + 0.12;
    const plinth = new Mesh(plinthGeo, marble);
    plinth.scale.set(r, 1, r);
    plinth.castShadow = plinth.receiveShadow = true;
    const ring = new Mesh(ringGeo, gold);
    ring.scale.set(r, 1, r);
    fig.group.traverse((o) => {
      o.userData.figure = id;
    });
    plinth.userData.figure = id;
    scene.add(plinth, ring, fig.group);
    slots.push({
      fig,
      x: 0,
      z: 0,
      plinth,
      ring,
      glow: params.has('glow'),
      rest: params.has('rest'),
    });
    fig.setGlow(params.has('glow'));
    fig.setRest(params.has('rest'));
  }

  // One row on a wide screen. On a narrow screen, rows of three, one behind the other.
  const box = { x0: 0, x1: 0, z0: 0, z1: 0 };
  const size = (s: Slot): number => s.fig.radius + 0.12;
  const layout = (cols: number): void => {
    box.x0 = box.z0 = Infinity;
    box.x1 = box.z1 = -Infinity;
    for (let i = 0; i < slots.length; i += cols) {
      const row = slots.slice(i, i + cols);
      const z = (-i / cols) * 3.6;
      // The width of the row, then each plinth from the left, so the row is centered on x = 0.
      const width = row.reduce((w, s) => w + 2 * size(s), 0) + 0.5 * (row.length - 1);
      let x = -width / 2;
      for (const s of row) {
        x += size(s);
        s.x = x;
        s.z = z;
        s.plinth.position.set(x, PLINTH_H / 2, z);
        s.ring.position.set(x, 0.09, z);
        s.fig.group.position.set(x, PLINTH_H, z);
        x += size(s) + 0.5;
      }
      box.x0 = Math.min(box.x0, -width / 2);
      box.x1 = Math.max(box.x1, width / 2);
      box.z0 = Math.min(box.z0, z);
      box.z1 = Math.max(box.z1, z);
    }
    sun.target.position.set(0, 0, (box.z0 + box.z1) / 2);
    sun.position.set(-6, 7, 9 + (box.z0 + box.z1) / 2);
  };

  const camera = new PerspectiveCamera(30, 1, 0.3, 120);
  const target = new Vector3(0, 1, 0);
  const goal = new Vector3();
  let yaw = ((Number(params.get('yaw')) || 0) * Math.PI) / 180;
  let pitch = 0.22;
  let dist = 10;
  let goalDist = 10;
  let focus: Slot | null = null;
  let laidCols = 0;

  /** The camera distance that shows a width w and a height h. */
  const fit = (w: number, h: number): number => {
    const vfov = (camera.fov * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * camera.aspect);
    return Math.max(h / 2 / Math.tan(vfov / 2), w / 2 / Math.tan(hfov / 2)) * 1.08;
  };
  const frame = (): void => {
    if (focus) {
      const h = focus.fig.tagY + PLINTH_H + 0.4;
      goal.set(focus.x, h * 0.48, focus.z);
      goalDist = fit(focus.fig.radius * 2.6 + 1, h * 1.5);
    } else {
      const depth = box.z1 - box.z0;
      goal.set((box.x0 + box.x1) / 2, 1.2, (box.z0 + box.z1) / 2);
      goalDist = fit(box.x1 - box.x0 + 0.6, 3.6 + depth * 0.55) + depth * 0.3;
    }
  };

  // The panel: the figures, then the acts of the chosen one.
  const bar = document.createElement('div');
  bar.className = 'yg-bar';
  bar.innerHTML = `<div class="yg-row yg-figs"></div><div class="yg-row yg-acts"></div><div class="yg-line"></div>`;
  host.appendChild(bar);
  const figsEl = bar.querySelector<HTMLElement>('.yg-figs')!;
  const actsEl = bar.querySelector<HTMLElement>('.yg-acts')!;
  const lineEl = bar.querySelector<HTMLElement>('.yg-line')!;
  const button = (
    parent: HTMLElement,
    text: string,
    fn: () => void,
    pressed?: boolean,
  ): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = text;
    if (pressed !== undefined) b.setAttribute('aria-pressed', String(pressed));
    b.onclick = fn;
    parent.appendChild(b);
    return b;
  };

  const show = (s: Slot | null): void => {
    focus = s;
    frame();
    figsEl.replaceChildren();
    button(figsEl, 'All', () => show(null), !s);
    for (const t of slots) button(figsEl, t.fig.name, () => show(t), t === s);
    actsEl.replaceChildren();
    const list = s ? [s] : slots;
    const b = document.createElement('b');
    b.textContent = s ? `${s.fig.name}${s.fig.arm ? ` (${s.fig.arm})` : ''}` : 'All figures';
    actsEl.appendChild(b);
    if (s) {
      for (const a of sampleActs(s.fig.id))
        button(actsEl, a.label, () => s.fig.play(a.act, a.opts));
    } else {
      button(actsEl, 'arrive', () => list.forEach((t) => t.fig.play('arrive')));
      button(actsEl, 'order', () => list.forEach((t) => t.fig.play('order')));
      button(actsEl, 'seal', () =>
        list.forEach((t, i) => t.fig.play('seal', { late: i % 3 === 0 })),
      );
      button(actsEl, 'unseal', () => list.forEach((t) => t.fig.play('unseal')));
    }
    const glowOn = list.every((t) => t.glow);
    const restOn = list.every((t) => t.rest);
    button(
      actsEl,
      'glow',
      () => {
        for (const t of list) t.fig.setGlow((t.glow = !glowOn));
        show(s);
      },
      glowOn,
    );
    button(
      actsEl,
      'rest',
      () => {
        for (const t of list) t.fig.setRest((t.rest = !restOn));
        show(s);
      },
      restOn,
    );
    lineEl.textContent = s ? s.fig.line : 'Tap a figure, or its name, to see it close.';
  };

  // Drag turns the camera, the wheel or a pinch zooms, a tap picks a figure.
  const canvas = renderer.domElement;
  const ray = new Raycaster();
  const ndc = new Vector2();
  const pointers = new Map<number, { x: number; y: number }>();
  let moved = 0;
  let pinch = 0;
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      if (pinch) goalDist = Math.min(60, Math.max(1.5, goalDist * (pinch / d)));
      pinch = d;
      return;
    }
    moved += Math.abs(dx) + Math.abs(dy);
    yaw -= dx * 0.006;
    pitch = Math.min(1.2, Math.max(-0.05, pitch + dy * 0.004));
  });
  const up = (e: PointerEvent): void => {
    pointers.delete(e.pointerId);
    if (pointers.size < 2) pinch = 0;
    if (moved > 6 || pointers.size) return;
    const rect = canvas.getBoundingClientRect();
    ndc.set(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1,
    );
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects(scene.children, true).find((h) => figureOf(h.object));
    const id = hit && figureOf(hit.object);
    show(id ? (slots.find((s) => s.fig.id === id) ?? null) : null);
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', (e) => pointers.delete(e.pointerId));
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      goalDist = Math.min(60, Math.max(1.5, goalDist * Math.exp(e.deltaY * 0.001)));
    },
    { passive: false },
  );

  const resize = (): void => {
    const w = host.clientWidth;
    const h = host.clientHeight - bar.offsetHeight;
    renderer.setSize(w, h);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    const cols = camera.aspect < 1 ? 3 : IDS.length;
    if (cols !== laidCols) pitch = cols < IDS.length ? 0.55 : 0.22;
    laidCols = cols;
    layout(cols);
    frame();
  };
  new ResizeObserver(resize).observe(host);
  show(slots.find((s) => s.fig.id === params.get('focus')) ?? null);
  resize();
  target.copy(goal);
  dist = goalDist;

  let last = performance.now();
  let t = 0;
  const tick = (now: number): void => {
    const dt = Math.min(0.1, Math.max(0, (now - last) / 1000));
    last = now;
    t += dt;
    const k = 1 - Math.exp(-dt * 5);
    target.lerp(goal, k);
    dist += (goalDist - dist) * k;
    camera.position.set(
      target.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      target.y + Math.sin(pitch) * dist,
      target.z + Math.cos(yaw) * Math.cos(pitch) * dist,
    );
    camera.lookAt(target);
    for (const s of slots) s.fig.update(dt, t);
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

function figureOf(o: Object3D): FigureId | undefined {
  return o.userData.figure as FigureId | undefined;
}
