import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { buildDidicamel } from './didicamel';

export function demo(layout: Layout): Demo {
  const camel = buildDidicamel(layout);
  // The counts of the demo, as the page would keep them.
  let load = 3;
  const waiting = { michael: 0, freddy: 0 };
  camel.still({ load, waiting });
  camel.onPickup = (who, n) => {
    load += n;
    waiting[who] -= n;
    camel.setLoad(load);
    camel.setWaiting(waiting);
  };
  let t = 0;
  // For checks: the page can run the motion itself, with its own steps.
  const hand = { on: false };
  Reflect.set(window, 'camel', {
    ...camel,
    hand,
    run(seconds: number, fps = 60) {
      for (let i = 0; i < Math.round(seconds * fps); i++) camel.update(1 / fps, (t += 1 / fps));
    },
  });
  const wait = (who: 'michael' | 'freddy', n: number): void => {
    waiting[who] += n;
    camel.setWaiting(waiting);
  };
  const { u0, u1, v0, v1 } = layout.rect;
  return {
    root: camel.root,
    update(dt) {
      if (!hand.on) camel.update(dt, (t += dt));
    },
    buttons: {
      'load +1': () => camel.setLoad(++load),
      'load 14': () => camel.setLoad((load = 14)),
      'load 37': () => camel.setLoad((load = 37)),
      'michael +2': () => wait('michael', 2),
      'freddy +3': () => wait('freddy', 3),
      'unload all': () => {
        camel.unload(load);
        load = 0;
      },
      'still 8, 2, 1': () => {
        load = 8;
        Object.assign(waiting, { michael: 2, freddy: 1 });
        camel.still({ load, waiting, t: 0 });
      },
    },
    focus: { u: (u0 + u1) / 2, v: (v0 + v1) / 2, span: u1 - u0 + 0.6 },
  };
}
