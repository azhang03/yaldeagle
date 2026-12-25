// The crash set in the dev gallery: /?crash=wreck
//   &marks=1  a pin at each place of the floor plan, and dots for the walk and the flight
import { Group } from 'three';
import { kit } from '../../lib/box-kit';
import type { BoxStage } from '../../lib/box-stage';
import type { Layout } from './layout';
import type { Demo } from './types';
import { buildWreck, lightWreck } from './wreck';

/** A plain pin for each place, so the size and the way of a model show before it exists. */
function marks(L: Layout): Group {
  const k = kit();
  const pin = (u: number, v: number, h: number, w: number, c: string): void =>
    k.box([w, h, w * 0.7], [u, h / 2, v], c);
  pin(L.still.michael[0], L.still.michael[1], 1.65, 0.6, '#d8dbe2');
  pin(L.still.freddy[0], L.still.freddy[1], 1.9, 0.9, '#9a7350');
  for (const name of ['monkeys', 'jensen', 'beast', 'peerless', 'moai'] as const)
    pin(L.still[name][0], L.still[name][1], 1.1, 0.55, '#d98c3f');
  for (const [u, v] of Object.values(L.dead)) pin(u, v, 0.4, 0.6, '#54575e');
  for (const [u, v] of Object.values(L.bags)) pin(u, v, 0.3, 0.4, '#4d7a78');
  for (const [u, v] of L.walk.points) pin(u, v, 0.08, 0.14, '#ff6fae');
  for (const [u, v, y] of L.flight) k.box([0.12, 0.12, 0.12], [u, y, v], '#7fd6ff');
  k.fuse();
  return k.g;
}

export function demo(layout: Layout): Demo {
  const wreck = buildWreck(layout);
  const root = new Group();
  root.add(wreck.root);
  const q = new URLSearchParams(location.search);
  if (q.has('marks')) root.add(marks(layout));
  if (q.has('marks')) {
    // A flat plate on the cockpit glass, with a small head at its upper end.
    const k = kit();
    k.box([0.4, 0.7, 0.1], [0, 0, 0.05], '#54575e');
    k.box([0.3, 0.26, 0.12], [0, 0.5, 0.06], '#6b6e75');
    wreck.windshield.add(k.g);
  }
  let lit = false;
  return {
    root,
    update(dt, t) {
      // The gallery gives the stage only after the build, so the light comes with the first frame.
      if (!lit) {
        const page: unknown = Reflect.get(window, 'crash');
        if (page && typeof page === 'object' && 'stage' in page) {
          lightWreck(page.stage as BoxStage, layout);
          lit = true;
        }
      }
      wreck.update(dt, t);
    },
    buttons: {
      'Alarm on': () => wreck.setAlarm(1),
      'Alarm off': () => wreck.setAlarm(0),
    },
  };
}
