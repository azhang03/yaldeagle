// The view switch: the toggle at the top, the address (/, /yaldaq, or /yaldawn), the lifts
// between the three floors, and the lazy load of the code of the crash and the sky.
//
// Each view has its own container and canvas. A view that is not shown stops its frame loop.
// During a lift the views on the way show, and their containers and the floor slab move with CSS
// transforms (shaftFrame in views.ts). The cloud layer between the sky and Nick's room (clouds.ts)
// loads with the sky's code and draws itself at each frame of a lift.
import type { CloudLayer } from './clouds';
import { startNick } from './room/nick';
import { holdBuilds } from './lib/steps';
import {
  FLOORS,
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

/** The sky also plays the camera's part of the lift, and gives the color of its mist. */
interface SkyView extends View {
  arrive(seconds: number): void;
  depart(seconds: number): void;
  /** The color of the inside of a cloud now (CSS hex). The cloud layer's top takes it. */
  mist?(): string;
}

const LABEL: Readonly<Record<ViewName, string>> = {
  nick: 'Nick',
  yaldaq: 'YALDAQ',
  yaldawn: 'YALDAWN',
};
const TITLE: Readonly<Partial<Record<ViewName, string>>> = { yaldaq: 'YALDAQ', yaldawn: 'YALDAWN' };

/** The longest step of the lift's clock (s). It is the same as in the frame loops of the views. */
const MAX_STEP_S = 0.05;
/** After the page loads, the first view gets this time alone (ms). Then the others get ready. */
const READY_DELAY_MS = 2000;

const loadCrash = () => import('./yaldair/entry');
const loadSky = () => import('./yaldawn/entry');
const loadClouds = () => import('./clouds');

function element(selector: string): HTMLElement {
  const el = document.querySelector<HTMLElement>(selector);
  if (!el) throw new Error(`The page has no ${selector} element.`);
  return el;
}

const isView = (v: string | null | undefined): v is ViewName => FLOORS.some((f) => f === v);

export function startSwitch(): void {
  const containers: Readonly<Record<ViewName, HTMLElement>> = {
    nick: element('#nick'),
    yaldaq: element('#yaldaq'),
    yaldawn: element('#yaldawn'),
  };
  const toggle = element('#view-toggle');
  const nickTitle = document.title;
  /** ?malediction (src/yaldair/drill.ts). A switch of the view drops the options of the address. */
  const drill = new URLSearchParams(location.search).has('malediction');
  const views: Partial<Record<ViewName, View>> = {};
  const loads: Partial<Record<ViewName, Promise<View>>> = {};
  let sky: SkyView | null = null;
  let clouds: CloudLayer | null = null;
  let shown: ViewName = viewFromPath(location.pathname);
  let lifting = false;

  const slab = document.createElement('div');
  slab.id = 'lift-slab';
  slab.hidden = true;
  slab.setAttribute('aria-hidden', 'true');
  document.body.append(slab);

  /** The toggle steps aside while the shown view has a visit. */
  const onVisitChange =
    (view: ViewName) =>
    (visiting: boolean): void => {
      if (view === shown && !lifting) document.body.classList.toggle('visiting-view', visiting);
    };

  function mount(view: 'yaldaq' | 'yaldawn'): Promise<View> {
    const host = containers[view];
    const opts = { first: shown === view, onVisitChange: onVisitChange(view) };
    if (view === 'yaldaq') return loadCrash().then((m) => m.mountCrash(host, { ...opts, drill }));
    return Promise.all([loadSky(), loadClouds()]).then(async ([m, c]) => {
      const mounted = await m.mountSky(host, opts);
      clouds = c.createCloudLayer();
      document.body.append(clouds.canvas);
      return (sky = mounted);
    });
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
    if (clouds && !clouds.canvas.hidden) clouds.draw(f.clouds);
  }

  /** Plays the move with the animation frames of the page. */
  function lift(from: ViewName, to: ViewName, moving: readonly ViewName[]): Promise<void> {
    const m = motionFor(from, to);
    return new Promise((resolve) => {
      let last: number | null = null;
      let s = 0;
      const frame = (now: number): void => {
        // After a late frame the move goes on from its place. It does not skip a part of the way.
        if (last !== null) s += Math.min((now - last) / 1000, MAX_STEP_S);
        last = now;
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
      const viaClouds = moving.includes('yaldawn') && clouds !== null;
      if (viaSlab) {
        slab.textContent = LABEL[view];
        slab.style.height = `${slabHeight(h)}px`;
      }
      if (viaClouds) {
        // The sky's light follows the clock: the top of the layer takes its mist color now.
        const mist = sky?.mist?.();
        if (mist) clouds?.setMist(mist);
        clouds?.size(innerWidth, h, cloudHeight(h));
      }
      slab.hidden = !viaSlab;
      if (clouds) clouds.canvas.hidden = !viaClouds;
      place(moving, shaftFrame(0, from, view, h));
    }
    document.body.classList.add('lifting');
    target.setActive(true);
    if (!still) {
      // Nick's room runs while it passes, so the eagle shows for a moment.
      for (const v of passing) (await create(v)).setActive(true);
      // The sky's camera rises out of its cloud floor with the same ease and settles with the
      // shaft. It sinks into the floor during the move and needs no settle.
      if (view === 'yaldawn') sky?.arrive(m.durationS + m.settleS);
      if (from === 'yaldawn') sky?.depart(m.durationS);
      await holdBuilds(lift(from, view, moving));
    }

    for (const v of moving) containers[v].style.transform = '';
    slab.style.transform = '';
    slab.hidden = true;
    if (clouds) clouds.canvas.hidden = true;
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
  // Then the views also build their scenes, because a scene takes longer than its code.
  const preload = (): void => {
    const idle = (): void => {
      // Only a head start: a failure here is not an error. A click loads it again.
      if (shown !== 'yaldaq') loadCrash().catch(() => {});
      if (shown !== 'yaldawn') {
        loadSky().catch(() => {});
        loadClouds().catch(() => {});
      }
      setTimeout(async () => {
        // One after the other, so the view on the screen keeps its frames.
        for (const view of ['yaldaq', 'yaldawn'] as const) await create(view).catch(() => {});
      }, READY_DELAY_MS);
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
        // A click on another view can come before this one is ready. This view shows until the lift
        // to the other one ends.
        if (shown === first) view.setActive(true);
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
