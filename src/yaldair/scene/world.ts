// The world of the crash for one floor plan: the wreck with the plane, the old staff, and the
// living, each at its place. It gives the director its scene port, and the visit its places.
import {
  Color,
  Group,
  InstancedMesh,
  MathUtils,
  SkinnedMesh,
  Sphere,
  Texture,
  Vector3,
  type Mesh,
  type Object3D,
} from 'three';
import { AZ } from '../../lib/box-kit';
import type { BoxStage } from '../../lib/box-stage';
import { buildDead } from '../cast/dead';
import { buildDragon } from '../cast/dragon';
import { buildCamel } from '../cast/camel';
import { buildJensen } from '../cast/jensen';
import { buildFreddy } from '../cast/freddy';
import { buildMichael } from '../cast/michael';
import { buildMoai } from '../cast/moai';
import { buildMonkeys } from '../cast/monkeys';
import { buildPeerless } from '../cast/peerless';
import { buildRuin } from '../cast/peerless-ruin';
import { buildBeast } from '../cast/beast';
import type { LeadName, ScenePort } from '../director';
import type { AliveId, Subject } from '../hud/card-content';
import type { Place } from '../visit';
import { DEAD, LAYOUTS, type DeadName, type Layout, type Spot, type StillName } from './layout';
import type { Model } from './types';
import { buildWreck, lightWreck, type Wreck } from './wreck';

export const LIVING = [
  'michael',
  'freddy',
  'dragon',
  'camel',
  'monkeys',
  'jensen',
  'beast',
  'peerless',
  'moai',
] as const satisfies readonly AliveId[];
export type LivingName = (typeof LIVING)[number];
/** What a tap can hit. */
export type Hit = Subject | 'board';

/** The calls of the director that are about models. The view adds the ones about text. */
export type WorldPort = Omit<ScenePort, 'tag' | 'say' | 'clearBubbles'>;

export interface World {
  readonly layout: Layout;
  readonly wreck: Wreck;
  readonly port: WorldPort;
  /** The scene point over the head of a living character. null: the malediction hides him. */
  anchor(name: LivingName): Vector3 | null;
  /** Where the camera looks for a subject. null: the malediction hides it. */
  place(subject: Subject): Place | null;
  /** On: the visitor looks at one of the dead. */
  showDead(on: boolean): void;
  update(dt: number, t: number): void;
  dispose(): void;
}

/** The width of the scene in the close view of each living character. */
const SPAN: Readonly<Record<LivingName, number>> = {
  michael: 3.0,
  freddy: 3.3,
  dragon: 5.2,
  camel: 3.6,
  monkeys: 3.2,
  jensen: 3.4,
  beast: 3.4,
  // His energy reaches far around him. See SPAN_UP.
  peerless: 4.6,
  moai: 2.6,
};

/**
 * The same for Peerless while he floats: the four tendrils and the butterflies fit in. On a tall
 * screen he would get too small, so the ends of the tendrils leave the picture.
 */
const SPAN_UP = { wide: 7, tall: 5 } as const;
/** The sky while the room is flat: the paper of the ground, so no edge of the ground shows. */
const PAPER_SKY = new Color('#ece8e4');

export function buildWorld(
  stage: BoxStage,
  name: 'wide' | 'tall',
  hooks: { onPickup(who: LeadName, n: number): void },
): World {
  const layout = LAYOUTS[name];
  const root = new Group();
  root.rotation.y = AZ;
  const wreck = buildWreck(layout);
  const dead = buildDead(layout);
  wreck.windshield.add(dead.bodies.pricer);
  root.add(wreck.root, dead.root);
  lightWreck(stage, layout);
  const night = stage.scene.background;

  const michael = buildMichael();
  const freddy = buildFreddy();
  const jensen = buildJensen();
  const beast = buildBeast();
  const monkeys = buildMonkeys();
  const peerless = buildPeerless();
  const moai = buildMoai();
  const still: Record<StillName, Model> = {
    michael,
    freddy,
    jensen,
    beast,
    monkeys,
    peerless,
    moai,
  };
  for (const [key, model] of Object.entries(still) as [StillName, Model][]) {
    const [u, v, turn = 0]: Spot = layout.still[key];
    model.root.position.set(u, 0, v);
    model.root.rotation.y = turn;
    root.add(model.root);
  }

  const dragon = buildDragon(layout);
  const camel = buildCamel(layout);
  camel.onPickup = hooks.onPickup;
  root.add(dragon.root, camel.root);
  // Their parts move through the room. Three.js would test a tap against the place of the first
  // tap, so each part gets a sphere that holds the whole room. The exact test comes after it.
  for (const animal of [dragon.root, camel.root]) {
    animal.traverse((o) => {
      if (o instanceof InstancedMesh) o.boundingSphere = new Sphere(new Vector3(), 40);
    });
  }
  // The ruin reads the room to make the rubble, so all of it must stand at its place now.
  const [peerlessU, peerlessV] = layout.still.peerless;
  const ruin = buildRuin({
    layout,
    live: root.children.filter((part) => part !== peerless.root),
    origin: [peerlessU, peerlessV],
  });
  root.add(ruin.root);
  stage.scene.add(root);
  root.updateMatrixWorld(true);
  // The shaders of the hidden parts compile now, so the first wake does not wait for them. The
  // shapes go to the graphics card at the stroke, while the picture is one white page.
  void stage.renderer.compileAsync(stage.scene, stage.camera);

  const leads = { michael, freddy };
  /** With no cash left, a lead with no work looks at the bare floor beside him. */
  for (const lead of [michael, freddy]) {
    lead.lookAt(layout.still.beast[0], layout.still.beast[1]);
  }

  // A tap finds the nearest marked object.
  const marked: Object3D[] = [];
  const mark = (obj: Object3D, subject: Hit): void => {
    stage.addHit(obj, { subject });
    marked.push(obj);
  };
  for (const [key, model] of Object.entries(still)) mark(model.root, key as StillName);
  mark(dragon.root, 'dragon');
  mark(camel.root, 'camel');
  for (const key of DEAD) mark(dead.bodies[key], key);
  mark(wreck.board.root, 'board');

  /** A point of the room in the space of the scene. */
  const local = new Vector3();
  const roomOf = (obj: Object3D): Vector3 => root.worldToLocal(obj.getWorldPosition(local));

  const models: Model[] = [...Object.values(still), dragon, camel];
  const point = new Vector3();
  const hits = new Map(dead.hitBoxes.map((h) => [h.name, h.box]));

  return {
    layout,
    wreck,
    port: {
      leadState: (who, state, at) => leads[who].setState(state, at),
      leadPace: (who, k) => leads[who].setPace(k),
      leadAct: (who, act) => leads[who].act(act),
      look(who) {
        dragon.visit(layout.still[who][0], layout.still[who][1]);
      },
      watch(who) {
        if (who) dragon.hover(layout.still[who][0], layout.still[who][1]);
        else dragon.release();
      },
      sleep(on) {
        dragon.sleep(on);
      },
      setBags(back, floor) {
        camel.still({ load: back, waiting: floor });
      },
      dropBag: (_who, floor) => camel.setWaiting(floor),
      unload(n, back, floor) {
        // The bags from the floor go with him too, so no bag of the other PC leaves in their place.
        camel.setLoad(back + n);
        camel.setWaiting(floor);
        camel.unload(n);
      },
      cash(left, empty, at) {
        beast.setLevel(left);
        beast.setEmpty(empty, at);
      },
      heat(card, load, dials, at) {
        jensen.setHeat(card);
        jensen.setLoad(load);
        jensen.setDials(dials.map((share) => ({ share })));
        if (at) jensen.settle();
      },
      help(on, at) {
        peerless.setUp(on, at);
        wreck.setAlarm(on ? 1 : 0);
      },
      cool: () => moai.cool(),
    },
    anchor(key) {
      if (ruin.flat && key !== 'peerless') return null;
      if (key === 'dragon') dragon.head.getWorldPosition(point).y += 0.55;
      else if (key === 'camel') camel.anchor.getWorldPosition(point).y += camel.height + 0.2;
      else {
        // The hair of Peerless moves above his height.
        const gap = key === 'peerless' ? 0.3 : 0.12;
        still[key].root.getWorldPosition(point).y += still[key].height + gap;
      }
      return point;
    },
    place(subject) {
      if (ruin.flat && subject !== 'peerless') return null;
      if (subject === 'pricer') {
        const p = roomOf(dead.bodies.pricer);
        return { u: p.x, v: p.z, y: p.y, span: 3.2 };
      }
      const box = hits.get(subject as DeadName);
      if (box) {
        const [u0, u1, y0, y1, v0, v1] = box;
        const wide = Math.max(u1 - u0, v1 - v0, 1.2);
        return { u: (u0 + u1) / 2, v: (v0 + v1) / 2, y: (y0 + y1) / 2, span: wide * 1.7 };
      }
      const key = subject as LivingName;
      if (key === 'dragon' || key === 'camel') {
        const p = roomOf(key === 'dragon' ? dragon.head : camel.anchor);
        const y = key === 'dragon' ? p.y : camel.height * 0.6;
        return { u: p.x, v: p.z, y, span: SPAN[key] };
      }
      const [u, v] = layout.still[key];
      const span =
        key === 'peerless' ? MathUtils.lerp(SPAN[key], SPAN_UP[name], peerless.risen) : SPAN[key];
      return { u, v, y: still[key].height * 0.55, span };
    },
    showDead: dead.show,
    update(dt, t) {
      wreck.update(dt, t);
      dead.update(dt);
      for (const m of models) m.update?.(dt, t);
      ruin.pose(peerless.malediction, t);
      stage.scene.background = ruin.flat ? PAPER_SKY : night;
    },
    dispose() {
      for (const obj of marked) stage.removeHit(obj);
      stage.scene.remove(root);
      // This frees the memory of the graphics card. Shapes and pictures that the next world shares
      // go up again at their first use. The materials stay, so no shader compiles again.
      root.traverse((o) => {
        // Lines have a shape too, and they are not a mesh.
        const { geometry, material } = o as Partial<Mesh>;
        geometry?.dispose();
        if (o instanceof InstancedMesh) o.dispose();
        if (o instanceof SkinnedMesh) o.skeleton.dispose();
        for (const m of [material ?? []].flat()) {
          for (const v of Object.values(m)) if (v instanceof Texture) v.dispose();
        }
      });
    },
  };
}
