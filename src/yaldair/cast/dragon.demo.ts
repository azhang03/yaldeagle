import type { Layout } from '../scene/layout';
import type { Demo } from '../scene/types';
import { buildDragon } from './dragon';

export function demo(layout: Layout): Demo {
  const dragon = buildDragon(layout);
  let t = 0;
  // For checks: the page can run the motion itself, with its own steps.
  const hand = { on: false };
  Reflect.set(window, 'dragon', {
    ...dragon,
    hand,
    run(seconds: number, fps = 60) {
      for (let i = 0; i < Math.round(seconds * fps); i++) dragon.update(1 / fps, (t += 1 / fps));
    },
  });
  const spots = [
    layout.still.michael,
    layout.still.freddy,
    layout.still.jensen,
    layout.still.beast,
  ];
  let next = 0;
  const { u0, u1, v0, v1 } = layout.rect;
  return {
    root: dragon.root,
    update(dt) {
      if (!hand.on) dragon.update(dt, (t += dt));
    },
    buttons: {
      'visit next': () => {
        const [u, v] = spots[next++ % spots.length] ?? [0, 0];
        dragon.visit(u, v);
      },
      'hover michael': () => dragon.hover(layout.still.michael[0], layout.still.michael[1]),
      release: () => dragon.release(),
      sleep: () => dragon.sleep(true),
      wake: () => dragon.sleep(false),
      'still 5': () => dragon.still(5),
    },
    focus: { u: (u0 + u1) / 2, v: (v0 + v1) / 2, span: u1 - u0 + 0.6 },
  };
}
