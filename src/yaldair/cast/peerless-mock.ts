// The mockup pages of Peerless (dev server only): /?crash=peerless shows him alone, and
// /?crash=peerless-room shows him in the whole room. A panel picks a version of each part and a
// state. The same choices work in the address:
//   figure= centipede= tendrils= spider= bee= garden= swarm= ruin= stage=   the name of a version
//   aura=cycle|centipede|spider|bee|none   the aura of the idle that plays
//   s=<seconds>      holds the aura at this second of its show
//   up=1             he is awake, at the end state
//   phase=<seconds>  holds the wake at this second (see WAKE in peerless.ts)
//   panel=0          no panel, for a picture
// The window has `peerless` with pick(part, name), aura(name), hold(s), up(on, still),
// phase(seconds), and info().
//
// This file and the lists of versions go when Andrew has chosen.
import { Group, Mesh, MeshLambertMaterial, type Object3D, PlaneGeometry } from 'three';
import type { BoxStage } from '../../lib/box-stage';
import { LAYOUTS, type Layout } from '../scene/layout';
import type { Demo, Model } from '../scene/types';
import { lightWreck, type Wreck } from '../scene/wreck';
import { buildCamel } from './camel';
import { buildDead, type Dead } from './dead';
import { buildDog } from './dog';
import { buildDragon } from './dragon';
import { buildFreddy } from './freddy';
import { buildMichael } from './michael';
import { buildMoai } from './moai';
import { buildMonkeys } from './monkeys';
import {
  AURAS,
  PARTS,
  buildMalediction,
  buildPeerless,
  type Part,
  type Peerless,
  type Picks,
} from './peerless';
import type { Ruin } from './peerless-kit';
import { buildTub, tubHole } from './tub';

const PART_NAMES = Object.keys(PARTS) as Part[];
/** The parts that only the room shows. */
const ROOM_ONLY: readonly Part[] = ['ruin', 'stage'];

interface Room {
  root: Group;
  wreck: Wreck;
  dead: Dead;
  models: Model[];
  /** All that the malediction clears. */
  live: Object3D[];
}

/** The room as `scene/world.ts` builds it, without Bobber. */
function buildRoom(layout: Layout, wreck: Wreck): Room {
  const root = new Group();
  const dead = buildDead(layout);
  wreck.windshield.add(dead.bodies.pricer);
  root.add(wreck.root, dead.root);
  const still = {
    michael: buildMichael(),
    freddy: buildFreddy(),
    dog: buildDog(),
    koolaid: buildTub(),
    monkeys: buildMonkeys(),
    moai: buildMoai(),
  };
  for (const [key, model] of Object.entries(still) as [keyof typeof still, Model][]) {
    const [u, v, turn = 0] = layout.still[key];
    model.root.position.set(u, 0, v);
    model.root.rotation.y = turn;
    root.add(model.root);
  }
  const hole = tubHole();
  hole.position.set(layout.bounds.u0, 0, layout.still.koolaid[1]);
  const dragon = buildDragon(layout);
  const camel = buildCamel(layout);
  root.add(hole, dragon.root, camel.root);
  const models: Model[] = [...Object.values(still), dragon, camel];
  return {
    root,
    wreck,
    dead,
    models,
    live: [wreck.root, dead.root, hole, ...models.map((m) => m.root)],
  };
}

function drop(obj: Object3D): void {
  obj.removeFromParent();
  obj.traverse((o) => {
    if (o instanceof Mesh) (o as Mesh).geometry.dispose();
  });
}

export function mock(base: Layout, withRoom: boolean): Demo {
  const q = new URLSearchParams(location.search);
  const picks = {} as Picks;
  for (const name of PART_NAMES) {
    const asked = q.get(name);
    picks[name] =
      asked !== null && asked in PARTS[name] ? asked : (Object.keys(PARTS[name])[0] ?? '');
  }
  const num = (key: string): number | null => {
    const text = q.get(key);
    return text !== null && Number.isFinite(Number(text)) ? Number(text) : null;
  };
  const state = {
    aura: (['cycle', 'none', ...AURAS] as const).find((a) => a === q.get('aura')) ?? 'cycle',
    hold: num('s'),
    phase: num('phase'),
    up: q.get('up') === '1',
  };

  const root = new Group();
  let model: Peerless | null = null;
  let room: Room | null = null;
  let ruin: Ruin | null = null;
  let layout = base;
  let staged = '';
  let lit: Layout | null = null;
  let now = 0;

  function build(): void {
    ruin?.pose(0, now);
    if (ruin) drop(ruin.root);
    if (model) drop(model.root);
    ruin = null;

    const staging = PARTS.stage[picks.stage]?.(LAYOUTS[base.name]);
    if (withRoom && staging && staged !== picks.stage) {
      if (room) drop(room.root);
      staged = picks.stage;
      layout = staging.layout;
      room = buildRoom(layout, staging.wreck());
      root.add(room.root);
      note.textContent = staging.note;
    }

    model = buildPeerless(picks);
    const [u, v, turn = 0] = layout.still.clippy;
    model.root.position.set(u, 0, v);
    model.root.rotation.y = turn;
    root.add(model.root);
    Object.assign(model.mock, { aura: state.aura, hold: state.hold, phase: state.phase });
    model.setUp(state.up, true);
    if (room) {
      ruin = buildMalediction({ layout, live: room.live, origin: [u, v] }, picks);
      root.add(ruin.root);
    }
  }

  // The panel.
  document.getElementById('peerless-panel')?.remove();
  const panel = document.createElement('div');
  panel.id = 'peerless-panel';
  panel.style.cssText =
    'position:fixed;left:8px;top:8px;z-index:5;display:grid;grid-template-columns:auto 1fr;gap:4px 8px;' +
    'align-items:center;max-width:min(560px,94vw);padding:8px 10px;border-radius:8px;' +
    'background:rgba(14,16,26,.84);color:#e8e8ee;font:12px/1.3 system-ui,sans-serif';
  const note = document.createElement('div');
  const count = document.createElement('div');
  for (const line of [note, count]) line.style.cssText = 'grid-column:1/3;opacity:.75';
  const marks: (() => void)[] = [];
  function row(
    label: string,
    names: readonly string[],
    on: () => string,
    set: (n: string) => void,
  ) {
    const head = document.createElement('b');
    head.textContent = label;
    const cell = document.createElement('div');
    cell.style.cssText = 'display:flex;flex-wrap:wrap;gap:4px';
    for (const name of names) {
      const b = document.createElement('button');
      b.textContent = name;
      b.style.cssText =
        'font:inherit;padding:2px 8px;border-radius:5px;border:1px solid #555a70;cursor:pointer';
      b.addEventListener('click', () => {
        set(name);
        address();
        for (const mark of marks) mark();
      });
      marks.push(() => {
        const chosen = on() === name;
        b.style.background = chosen ? '#e8e8ee' : '#22263a';
        b.style.color = chosen ? '#14161f' : '#e8e8ee';
      });
      cell.append(b);
    }
    panel.append(head, cell);
  }

  /** Writes the choices into the address, so a reload or a copy keeps them. */
  function address(): void {
    for (const name of PART_NAMES) q.set(name, picks[name]);
    q.set('aura', state.aura);
    for (const [key, value] of [
      ['s', state.hold],
      ['phase', state.phase],
    ] as const) {
      if (value === null) q.delete(key);
      else q.set(key, String(value));
    }
    if (state.up) q.set('up', '1');
    else q.delete('up');
    history.replaceState(null, '', `?${q.toString().replaceAll('%2C', ',')}`);
  }

  const api = {
    pick(name: Part, version: string): void {
      if (!(version in PARTS[name])) return;
      picks[name] = version;
      build();
    },
    aura(name: typeof state.aura): void {
      state.aura = name;
      state.hold = null;
      if (model) Object.assign(model.mock, { aura: name, hold: null });
    },
    hold(seconds: number | null): void {
      state.hold = seconds;
      if (model) model.mock.hold = seconds;
    },
    up(on: boolean, still = false): void {
      state.up = on;
      state.phase = null;
      if (model) model.mock.phase = null;
      model?.setUp(on, still);
    },
    phase(seconds: number | null): void {
      state.phase = seconds;
      if (model) model.mock.phase = seconds;
    },
    info(): unknown {
      const page: unknown = Reflect.get(window, 'crash');
      const info = (page as { info?: () => { calls: number; triangles: number } } | null)?.info?.();
      return { picks: { ...picks }, ...state, malediction: model?.malediction, ...info };
    },
  };
  Reflect.set(window, 'peerless', api);

  for (const name of PART_NAMES) {
    if (!withRoom && ROOM_ONLY.includes(name)) continue;
    row(
      name,
      Object.keys(PARTS[name]),
      () => picks[name],
      (version) => api.pick(name, version),
    );
  }
  row(
    'aura',
    ['cycle', ...AURAS, 'none'],
    () => state.aura,
    (name) => api.aura(name as typeof state.aura),
  );
  const WAKES: Record<string, [boolean, boolean]> = {
    asleep: [false, false],
    awake: [true, false],
    'asleep, at once': [false, true],
    'awake, at once': [true, true],
  };
  row(
    'state',
    Object.keys(WAKES),
    () => (state.up ? 'awake' : 'asleep'),
    (name) => api.up(...(WAKES[name] ?? [false, false])),
  );
  panel.append(note, count);
  if (q.get('panel') !== '0') document.body.append(panel);

  if (!withRoom) {
    const floor = new Mesh(
      new PlaneGeometry(14, 14),
      new MeshLambertMaterial({ color: '#4d5266' }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(base.still.clippy[0], 0, base.still.clippy[1]);
    floor.receiveShadow = true;
    root.add(floor);
  }
  build();
  for (const mark of marks) mark();

  let counted = 0;
  const [u, v] = base.still.clippy;
  return {
    root,
    focus: withRoom ? undefined : { u, v, span: 5 },
    update(dt, t) {
      now = t;
      // The gallery gives the stage only after the build, so the light comes with a later frame.
      if (room && lit !== layout) {
        const page: unknown = Reflect.get(window, 'crash');
        if (page && typeof page === 'object' && 'stage' in page) {
          lightWreck(page.stage as BoxStage, layout);
          lit = layout;
        }
      }
      if (room) {
        room.wreck.update(dt, t);
        room.dead.update(dt);
        for (const m of room.models) m.update?.(dt, t);
      }
      model?.update(dt, t);
      if (model) ruin?.pose(model.malediction, t);
      if (t - counted > 0.5) {
        counted = t;
        const info = api.info() as { calls?: number; triangles?: number };
        count.textContent = `${info.calls ?? '?'} draw calls, ${info.triangles ?? '?'} triangles`;
      }
    },
  };
}
