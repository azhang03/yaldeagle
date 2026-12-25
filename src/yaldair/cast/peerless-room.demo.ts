// Peerless in the whole room, with the malediction: /?crash=peerless-room. The room is built as
// in scene/world.ts, with his staging. The buttons and the options are those of peerless.demo.ts.
import { Group } from 'three';
import type { BoxStage } from '../../lib/box-stage';
import type { Layout } from '../scene/layout';
import type { Demo, Model } from '../scene/types';
import { lightWreck } from '../scene/wreck';
import { buildBeast } from './beast';
import { buildCamel } from './camel';
import { buildDead } from './dead';
import { buildDragon } from './dragon';
import { buildFreddy } from './freddy';
import { buildJensen } from './jensen';
import { buildMichael } from './michael';
import { buildMoai } from './moai';
import { buildMonkeys } from './monkeys';
import { peerlessAt } from './peerless.demo';
import { buildRuin } from './peerless-ruin';
import { stagePeerless } from './peerless-stage';

export function demo(base: Layout): Demo {
  const staging = stagePeerless(base);
  const layout = staging.layout;
  const wreck = staging.wreck();
  const dead = buildDead(layout);
  wreck.windshield.add(dead.bodies.pricer);
  const root = new Group();
  root.add(wreck.root, dead.root);

  const still = {
    michael: buildMichael(),
    freddy: buildFreddy(),
    jensen: buildJensen(),
    beast: buildBeast(),
    monkeys: buildMonkeys(),
    moai: buildMoai(),
  };
  for (const [key, model] of Object.entries(still) as [keyof typeof still, Model][]) {
    const [u, v, turn = 0] = layout.still[key];
    model.root.position.set(u, 0, v);
    model.root.rotation.y = turn;
  }
  const models: Model[] = [...Object.values(still), buildDragon(layout), buildCamel(layout)];
  for (const model of models) root.add(model.root);

  const { model: peerless, buttons } = peerlessAt(layout);
  const [u, v] = layout.still.clippy;
  const ruin = buildRuin({
    layout,
    live: [wreck.root, dead.root, ...models.map((model) => model.root)],
    origin: [u, v],
  });
  root.add(peerless.root, ruin.root);

  let lit = false;
  return {
    root,
    buttons,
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
      dead.update(dt);
      for (const model of models) model.update?.(dt, t);
      peerless.update(dt, t);
      ruin.pose(peerless.malediction, t);
    },
  };
}
