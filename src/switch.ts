// The view switch: the toggle at the top, the address (/, /yaldaq, or /yaldawn), the lifts
// between the three floors, and the lazy load of the firm's and the sky's code.
//
// Each view has its own container and canvas. A view that is not shown stops its frame loop.
// During a lift the views on the way show, and their containers and the layers between them (the
// floor slab, the cloud layer) move with CSS transforms (shaftFrame in views.ts).
import { startNick } from './room/nick';
import {
  FLOORS,
  cloudEdges,
  cloudHeight,
  motionFor,
  pathFor,
  shaftFrame,
  slabHeight,
  viewFromPath,
  type ShaftFrame,
  type ViewName,
} from './views';

interface View {
  setActive(active: boolean): void;
  inVisit(): boolean;
}

/** The sky also plays the camera's part of the lift. */
interface SkyView extends View {
  arrive(seconds: number): void;
  depart(seconds: number): void;
}

const LABEL: Readonly<Record<ViewName, string>> = {
  nick: 'Nick',
  yaldaq: 'YALDAQ',
  yaldawn: 'YALDAWN',
};
const TITLE: Readonly<Partial<Record<ViewName, string>>> = { yaldaq: 'YALDAQ', yaldawn: 'YALDAWN' };

const loadFirm = () => import('./yaldaq/entry');
const loadSky = () => import('./yaldawn/entry');

function element(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`The page has no ${selector} element.`);
  return el;
}

const isView = (v: string | null | undefined): v is ViewName => FLOORS.some((f) => f === v);

/** A small seeded random source, so the clouds have the same shape at each page load. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The thickness of a lit or shaded face, in units. */
const FACE = 0.22;

/**
 * A blocky skyline of cloud puffs: the height of each column (one unit wide) in units, at most
 * `peakMax`. Each puff is a mound of steps one unit high, each step narrower than the one below.
 * Puff centres go from `from` to `to`, about `step` columns apart. A column past the end wraps
 * round, so a row of tiles has no seam.
 */
function skyline(
  rand: () => number,
  n: number,
  from: number,
  to: number,
  step: number,
  peakMax: number,
): number[] {
  const out = new Array<number>(n).fill(0);
  for (let c = from; c < to; c += step * (0.7 + rand() * 0.6)) {
    const peak = 2 + Math.round(rand() * (peakMax - 2));
    let half = 3 + Math.floor(rand() * 3);
    let mid = Math.round(c);
    for (let level = 1; level <= peak && half > 0; level++) {
      for (let i = mid - half; i < mid + half; i++) {
        const j = ((i % n) + n) % n;
        out[j] = Math.max(out[j] ?? 0, level);
      }
      half -= rand() < 0.7 ? 1 : 2;
      mid += Math.round(rand() * 2 - 1);
    }
  }
  return out;
}

/**
 * The SVG of a skyline with its foot on y = 0, in units: the outline of the body (one path, so no
 * seams show between blocks) and the lit or shaded faces. Each column reaches `foot` units past
 * y = 0 and then its own height. Up: the tops face the low sun, and a step down to the right shows
 * its side. Down: the lower faces and the sides are in shade.
 */
function blocks(hs: readonly number[], up: boolean, foot: number): { d: string; faces: string } {
  const sign = up ? -1 : 1;
  const n = hs.length;
  // An edge row (with a foot) repeats, so its neighbours wrap round. A loose cloud has air round it.
  const length = (k: number): number => {
    const v = (foot ? hs[(k + n) % n] : hs[k]) ?? 0;
    return v || foot ? foot + v : 0;
  };
  let d = 'M0 0';
  let faces = '';
  for (let i = 0; i < hs.length;) {
    let j = i;
    while (j < hs.length && hs[j] === hs[i]) j++;
    const len = length(i);
    const prev = length(i - 1);
    const next = length(j);
    d += `V${sign * len}H${j}`;
    // A gap between puffs has no faces: it is the flat foot.
    if (len > foot) {
      const y = up ? -len : len - FACE;
      faces += `<rect class="${up ? 'lc-lit' : 'lc-shade'}" x="${i}" y="${y}" width="${j - i}" height="${FACE}"/>`;
      const side = (x: number, to: number): string =>
        `<rect class="lc-side" x="${x}" y="${up ? FACE - len : to}" width="${FACE}" height="${len - to - FACE}"/>`;
      if (next < len) faces += side(j - FACE, next);
      if (!up && prev < len) faces += side(i, prev);
    }
    i = j;
  }
  return { d: `${d}V0Z`, faces };
}

/**
 * The cloud layer between the sky and Nick's room: a solid core and three depths of blocky clouds
 * (far, mid, front). The far depth moves with the core; the mid and the front depth move faster,
 * and reach past the edges of the core. The upper edge has the sky's cream and warm peach light.
 * The lower edge is white, as Nick's room is.
 */
function buildClouds(): {
  layer: HTMLElement;
  depths: [HTMLElement, HTMLElement];
  size(h: number): void;
} {
  const rand = seeded(7);
  const layer = document.createElement('div');
  layer.id = 'lift-clouds';
  layer.hidden = true;
  layer.setAttribute('aria-hidden', 'true');
  // An edge row reaches 3 units past the core and 3 units into it. A tile of it is 48 units wide;
  // three tiles cover the widest screen.
  const reach = 3;
  const tile = 48;
  const depth = (name: 'far' | 'mid' | 'front', count: number): HTMLElement => {
    const el = document.createElement('div');
    el.className = `lc-depth lc-${name}`;
    const id = `lc-${name}`;
    let defs = '';
    for (let k = 0; k < 3; k++) {
      const hs = skyline(rand, 24, 8, 16, 3, 3);
      const up = blocks(hs, true, 0);
      // The underside hangs below the taller part of the cloud.
      const down = blocks(
        hs.map((v) => (v >= 2 ? 1 : 0)),
        false,
        0,
      );
      defs +=
        `<g id="${id}-${k}" transform="translate(-12 0)">` +
        `<path class="lc-fill" d="${up.d}${down.d}"/>${up.faces}${down.faces}</g>`;
    }
    let body = '';
    for (let i = 0; i < count; i++) {
      const y = 5 + (90 * (i + rand())) / count;
      // The clouds high in the layer have the warm light of the sky; low ones are white.
      const warm = Math.max(0, Math.min(1, 1.3 - y / 55)).toFixed(2);
      body +=
        `<svg x="${(rand() * 100).toFixed(1)}%" y="${y.toFixed(1)}%" overflow="visible" style="--warm:${warm}">` +
        `<g class="lc-v"><use href="#${id}-${i % 3}"/></g></svg>`;
    }
    let html = `<svg class="lc-body"><defs>${defs}</defs>${body}</svg>`;
    if (name !== 'far') {
      const uses = (ref: string): string =>
        [0, 1, 2].map((t) => `<use href="#${ref}" x="${t * tile}"/>`).join('');
      // The upper row is bright at its tips and has the colour of the top of the core at its foot,
      // so it shows no line there. The lower row is white inside the core and cooler at its tips.
      const grad = (name: string, y1: number, stops: string): string =>
        `<linearGradient id="${id}-${name}" gradientUnits="userSpaceOnUse" x1="0" y1="${y1}" x2="0" y2="${y1 + 2 * reach}">${stops}</linearGradient>`;
      const crest = grad(
        'crest',
        -2 * reach,
        '<stop offset="0" class="lc-crest"/><stop offset="0.5" stop-color="#fff1e4"/><stop offset="1" stop-color="#ffe2cc"/>',
      );
      const tip = grad(
        'tip',
        0,
        '<stop offset="0.5" stop-color="#fff"/><stop offset="1" class="lc-tip"/>',
      );
      const top = blocks(skyline(rand, tile, 0, tile, 4, reach), true, reach);
      const bottom = blocks(skyline(rand, tile, 0, tile, 4, reach), false, reach);
      html +=
        `<svg class="lc-edge lc-top"><defs>${crest}` +
        `<g id="${id}-t"><path fill="url(#${id}-crest)" d="${top.d}"/>${top.faces}</g></defs>` +
        `<g class="lc-u"><g transform="translate(0 ${2 * reach})">${uses(`${id}-t`)}</g></g></svg>` +
        `<svg class="lc-edge lc-bottom"><defs>${tip}` +
        `<g id="${id}-b"><path fill="url(#${id}-tip)" d="${bottom.d}"/>${bottom.faces}</g></defs>` +
        `<g class="lc-u">${uses(`${id}-b`)}</g></svg>`;
    }
    el.innerHTML = html;
    return el;
  };
  const far = depth('far', 5);
  const depths: [HTMLElement, HTMLElement] = [depth('mid', 3), depth('front', 2)];
  layer.append(far, ...depths);
  return {
    layer,
    depths,
    size(h) {
      const [e0, e1] = cloudEdges(h);
      layer.style.height = `${cloudHeight(h)}px`;
      layer.style.setProperty('--e0', `${e0}px`);
      layer.style.setProperty('--e1', `${e1}px`);
      // The size of a unit: the edge rows reach `reach` units past the core. The loose clouds grow
      // from the far depth to the front one.
      const scale = (el: Element, sel: string, unit: number): void => {
        for (const g of el.querySelectorAll(sel)) g.setAttribute('transform', `scale(${unit})`);
      };
      scale(far, '.lc-v', e0 / 4);
      scale(depths[0], '.lc-v', e0 / 3);
      scale(depths[1], '.lc-v', e0 / 2.4);
      scale(depths[0], '.lc-u', e0 / reach);
      scale(depths[1], '.lc-u', e1 / reach);
    },
  };
}

export function startSwitch(): void {
  const containers: Readonly<Record<ViewName, HTMLElement>> = {
    nick: element('#nick'),
    yaldaq: element('#yaldaq'),
    yaldawn: element('#yaldawn'),
  };
  const toggle = element('#view-toggle');
  const nickTitle = document.title;
  const views: Partial<Record<ViewName, View>> = {};
  const loads: Partial<Record<ViewName, Promise<View>>> = {};
  let sky: SkyView | null = null;
  let shown: ViewName = viewFromPath(location.pathname);
  let lifting = false;

  const slab = document.createElement('div');
  slab.id = 'lift-slab';
  slab.hidden = true;
  slab.setAttribute('aria-hidden', 'true');
  const clouds = buildClouds();
  document.body.append(slab, clouds.layer);

  /** The toggle steps aside while the shown view has a visit. */
  const onVisitChange =
    (view: ViewName) =>
    (visiting: boolean): void => {
      if (view === shown && !lifting) document.body.classList.toggle('visiting-view', visiting);
    };

  function mount(view: 'yaldaq' | 'yaldawn'): Promise<View> {
    const host = containers[view];
    const opts = { onVisitChange: onVisitChange(view) };
    if (view === 'yaldaq') return loadFirm().then((m) => m.mountFirm(host, opts));
    return loadSky().then((m) => (sky = m.mountSky(host, opts)));
  }

  function create(view: ViewName): Promise<View> {
    const have = views[view];
    if (have) return Promise.resolve(have);
    if (view === 'nick') {
      const nick = startNick({ onVisitChange: onVisitChange('nick') });
      views.nick = nick;
      return Promise.resolve(nick);
    }
    const load = (loads[view] ??= mount(view).then(
      (v) => (views[view] = v),
      (err: unknown) => {
        // A later click asks again. Some browsers keep a failed module until the page reloads.
        delete loads[view];
        throw err;
      },
    ));
    return load;
  }

  function setPressed(view: ViewName): void {
    for (const b of toggle.querySelectorAll<HTMLButtonElement>('button[data-view]')) {
      b.setAttribute('aria-pressed', String(b.dataset.view === view));
    }
  }

  const translate = (el: HTMLElement, y: number): void => {
    el.style.transform = `translate3d(0, ${y}px, 0)`;
  };

  /** Puts the moving containers and layers at one frame of the move. */
  function place(moving: readonly ViewName[], f: ShaftFrame): void {
    for (const v of moving) translate(containers[v], f[v]);
    if (!slab.hidden) translate(slab, f.slab);
    if (!clouds.layer.hidden) {
      translate(clouds.layer, f.clouds);
      translate(clouds.depths[0], f.depths[0]);
      translate(clouds.depths[1], f.depths[1]);
    }
  }

  /** Plays the move with the animation frames of the page. */
  function lift(from: ViewName, to: ViewName, moving: readonly ViewName[]): Promise<void> {
    const m = motionFor(from, to);
    return new Promise((resolve) => {
      let t0: number | null = null;
      const frame = (now: number): void => {
        t0 ??= now;
        const s = (now - t0) / 1000;
        place(moving, shaftFrame(s / m.durationS, from, to, innerHeight));
        if (s >= m.durationS + m.settleS) resolve();
        else requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  }

  async function go(view: ViewName, push: boolean): Promise<void> {
    if (lifting || view === shown) return;
    lifting = true;
    const from = shown;
    if (!views[view]) toggle.setAttribute('aria-busy', 'true');
    let target: View;
    try {
      target = await create(view);
    } catch (err) {
      // The view's code did not load (for example, the network dropped). Stay on this view. The
      // back button changed the address already: put it back.
      console.warn('The view did not load.', err);
      toggle.removeAttribute('aria-busy');
      if (!push) history.replaceState(null, '', pathFor(from));
      lifting = false;
      return;
    }
    toggle.removeAttribute('aria-busy');
    if (push) history.pushState(null, '', pathFor(view));
    document.title = TITLE[view] ?? nickTitle;
    setPressed(view);
    document.body.classList.remove('visiting-view');

    // The floors on the way, from the old view to the new one. The long ride passes Nick's room.
    const a = FLOORS.indexOf(from);
    const b = FLOORS.indexOf(view);
    const moving = FLOORS.slice(Math.min(a, b), Math.max(a, b) + 1);
    const passing = moving.filter((v) => v !== from && v !== view);
    const m = motionFor(from, view);
    const h = innerHeight;
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!still) {
      // The first frame of the move, before the new view shows, so it never covers the old one.
      const viaSlab = moving.includes('yaldaq');
      const viaClouds = moving.includes('yaldawn');
      if (viaSlab) {
        slab.textContent = LABEL[view];
        slab.style.height = `${slabHeight(h)}px`;
      }
      if (viaClouds) clouds.size(h);
      slab.hidden = !viaSlab;
      clouds.layer.hidden = !viaClouds;
      place(moving, shaftFrame(0, from, view, h));
    }
    document.body.classList.add('lifting');
    target.setActive(true);
    if (!still) {
      // Nick's room runs while it passes, so the eagle shows for a moment.
      for (const v of passing) (await create(v)).setActive(true);
      const seconds = m.durationS + m.settleS;
      if (view === 'yaldawn') sky?.arrive(seconds);
      if (from === 'yaldawn') sky?.depart(seconds);
      await lift(from, view, moving);
    }

    for (const v of moving) containers[v].style.transform = '';
    slab.style.transform = '';
    clouds.layer.style.transform = '';
    slab.hidden = true;
    clouds.layer.hidden = true;
    views[from]?.setActive(false);
    for (const v of passing) views[v]?.setActive(false);
    document.body.classList.remove('lifting');
    shown = view;
    document.body.classList.toggle('visiting-view', target.inVisit());
    lifting = false;
    // The back button can change the address during a lift. Follow it now.
    const want = viewFromPath(location.pathname);
    if (want !== shown) void go(want, false);
  }

  toggle.addEventListener('click', (ev) => {
    const button = ev.target instanceof Element ? ev.target.closest('button[data-view]') : null;
    const view = button?.getAttribute('data-view');
    if (isView(view)) void go(view, true);
  });

  addEventListener('popstate', () => {
    const want = viewFromPath(location.pathname);
    if (want !== shown && !lifting) void go(want, false);
  });

  // Load the code of the other views in the background after the page loads, so a switch is quick.
  const preload = (): void => {
    const idle = (): void => {
      // Only a cache warm-up: a failure here is not an error. A click loads it again.
      if (shown !== 'yaldaq') loadFirm().catch(() => {});
      if (shown !== 'yaldawn') loadSky().catch(() => {});
    };
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if ('requestIdleCallback' in window) requestIdleCallback(idle);
        else setTimeout(idle, 2000);
      }),
    );
  };

  setPressed(shown);
  if (shown === 'nick') {
    void create('nick');
  } else {
    // A link to /yaldaq or /yaldawn: that view first. Nick's room starts at the first switch to it.
    const first = shown;
    containers.nick.dataset.active = 'false';
    document.title = TITLE[first] ?? nickTitle;
    create(first).then(
      (view) => {
        // A click on another view can come before the code loads. Then this view stays off.
        if (shown === first && !lifting) view.setActive(true);
      },
      (err: unknown) => {
        console.warn(`The ${LABEL[first]} view did not load.`, err);
        if (shown !== first || lifting) return;
        // Show Nick's room, so the page is not blank.
        shown = 'nick';
        history.replaceState(null, '', pathFor('nick'));
        document.title = nickTitle;
        setPressed('nick');
        void create('nick').then((nick) => nick.setActive(true));
      },
    );
  }
  if (document.readyState === 'complete') preload();
  else addEventListener('load', preload, { once: true });
}
