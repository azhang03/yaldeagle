// The model gallery of the crash (dev server only). Address: /?crash=<names>, for example
// /?crash=michael or /?crash=wreck,dead,michael. Each name is a file <name>.demo.ts in scene/ or
// cast/ that exports `demo(layout)`. More options:
//   &layout=wide|tall  the floor plan (default: by the shape of the screen)
//   &az=<degrees>  &el=<degrees>  turn or pitch the camera away from the site's angle
//   &span=<units>  the width that the camera shows     &u=<n>&v=<n>  the floor point it looks at
//   &light=plain   the plain light of a studio (default: the night light of the crash)
// The window has `crash` with `stage`, `info()` (the draw calls and triangles), and `press(label)`.
import { Color, Group } from 'three';
import { AZ, EL, at, deg } from '../../lib/box-kit';
import { createBoxStage, type CameraState } from '../../lib/box-stage';
import { LAYOUTS, type Layout } from './layout';
import type { Demo } from './types';

type DemoFile = { demo(layout: Layout): Demo };
const files = import.meta.glob<DemoFile>(['./*.demo.ts', '../cast/*.demo.ts', '../hud/*.demo.ts']);

export async function mountCrashGallery(host: HTMLElement): Promise<void> {
  const q = new URLSearchParams(location.search);
  const num = (key: string, or: number): number => {
    const text = q.get(key);
    return text !== null && Number.isFinite(Number(text)) ? Number(text) : or;
  };
  const wide = innerWidth >= innerHeight;
  const layout =
    LAYOUTS[q.get('layout') === 'tall' || (!q.get('layout') && !wide) ? 'tall' : 'wide'];
  const names = (q.get('crash') || 'wreck').split(',').filter(Boolean);

  host.innerHTML = '<div id="ya-stage" style="position:absolute;inset:0"></div>';
  const bar = document.createElement('div');
  bar.style.cssText =
    'position:absolute;left:8px;bottom:8px;z-index:2;display:flex;flex-wrap:wrap;gap:6px;max-width:96%';
  host.append(bar);
  const box = host.querySelector<HTMLElement>('#ya-stage');
  if (!box) return;
  const stage = createBoxStage(box, { rect: layout.rect });
  stage.ground.visible = false;
  if (q.get('light') === 'plain') {
    stage.scene.background = new Color('#dfe3ea');
  } else {
    stage.scene.background = new Color('#121a33');
    stage.hemi.color.set('#fff0dc');
    stage.hemi.groundColor.set('#4a4560');
    stage.hemi.intensity = 1.7;
    stage.sun.color.set('#ffe7c8');
    stage.sun.intensity = 1.2;
  }
  const root = new Group();
  root.rotation.y = AZ;
  stage.scene.add(root);

  const demos: Demo[] = [];
  const press = new Map<string, () => void>();
  for (const name of names) {
    const key = Object.keys(files).find((path) => path.endsWith(`/${name}.demo.ts`));
    const load = key ? files[key] : undefined;
    if (!load) {
      bar.append(`No ${name}.demo.ts. `);
      continue;
    }
    const demo = (await load()).demo(layout);
    demos.push(demo);
    root.add(demo.root);
    for (const [label, fn] of Object.entries(demo.buttons ?? {})) {
      const b = document.createElement('button');
      b.textContent = label;
      b.addEventListener('click', fn);
      bar.append(b);
      press.set(label, fn);
    }
  }

  const focus = names.length === 1 ? demos[0]?.focus : undefined;
  if (focus || q.has('span') || q.has('az') || q.has('el')) {
    const r = layout.rect;
    const view = (): CameraState => {
      const { width, height } = stage.size();
      const span = num('span', focus?.span ?? r.u1 - r.u0);
      const u = num('u', focus?.u ?? (r.u0 + r.u1) / 2);
      const v = num('v', focus?.v ?? (r.v0 + r.v1) / 2);
      return {
        target: at(u, v, Math.min(1.2, span * 0.25)),
        az: AZ + deg(num('az', 0)),
        el: q.has('el') ? deg(num('el', 38)) : EL,
        fov: 10,
        h: (span / 2) * (height / width),
      };
    };
    stage.rest(view);
  }

  const t0 = performance.now();
  stage.start((dt) => {
    for (const d of demos) d.update?.(dt, (performance.now() - t0) / 1000);
  });
  Reflect.set(window, 'crash', {
    stage,
    root,
    press: (label: string) => press.get(label)?.(),
    info: () => ({ ...stage.renderer.info.render }),
  });
}
