import type { Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { findClashes, findCrossings, findPlacedClashes, placedBoxes, type Clash } from './clash';
import { buildFigure, figureFor, KNOWN, type Figure, type FigureId } from './index';
import { unknownInfo } from './figures-b';
import { sampleActs } from './samples';
import type { BoxSpec } from './spec';

const IDS = [...Object.keys(KNOWN), 'unknown'] as FigureId[];
const STRANGERS = ['A-weekend', 'B-ray', 'x'];
const DT = 1 / 30;

/**
 * Known faults of the site's eagle model (src/eagle/model.ts), not of this cast: when its head
 * turns, the neck box passes about 2 cm into the top of the wings, hidden in the collar. Nick's
 * eagle does the same, so the model keeps it. Only that pair, and only up to EAGLE_FAULT_DEPTH.
 */
const EAGLE_MODEL_FAULT = /^cross wing[LR]\/\S+ \| head\/|^cross head\/\S+ \| wing[LR]\//;
const EAGLE_FAULT_DEPTH = 0.025;

/** A clash that a sweep found: when it first showed, and its deepest amount. */
interface Found {
  at: string;
  depth: number;
}

/** The parent part of each part of a built figure, from the scene tree. */
function parents(root: Object3D): (part: string) => string | null {
  const map = new Map<string, string | null>();
  root.traverse((o) => {
    const part = o.userData.part as string | undefined;
    if (!part) return;
    let p = o.parent;
    while (p && typeof p.userData.part !== 'string') p = p.parent;
    map.set(part, (p?.userData.part as string | undefined) ?? null);
  });
  return (part) => map.get(part) ?? null;
}

/** Runs a figure for some seconds and gives each new clash with the time it first showed. */
function sweep(
  f: Figure,
  seconds: number,
  every: number,
  found: Map<string, Found>,
  when: string,
): void {
  const parentOf = parents(f.group);
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i++) {
    f.update(DT, 0);
    if (i % every) continue;
    f.group.updateMatrixWorld(true);
    const clashes: Clash[] = [
      ...findPlacedClashes(placedBoxes(f.group, 'part')),
      ...findCrossings(placedBoxes(f.group, 'world'), parentOf),
    ];
    for (const c of clashes) {
      const key = `${c.kind} ${c.a} | ${c.b}`;
      const had = found.get(key);
      if (!had) found.set(key, { at: `${when} +${(i * DT).toFixed(2)}s`, depth: c.amount });
      else had.depth = Math.max(had.depth, c.amount);
    }
  }
}

describe('the clash finder', () => {
  const box = (pos: BoxSpec['pos'], size: BoxSpec['size'], part = 'p'): BoxSpec => ({
    part,
    pos,
    size,
    color: '#ffffff',
  });

  it('finds two faces in one plane that overlap', () => {
    const c = findClashes([box([0, 0, 0], [1, 1, 1]), box([0.3, 0.2, 0], [1, 0.4, 1])]);
    expect(c.map((x) => x.kind)).toEqual(['plane']);
  });

  it('finds a pass-through that is too shallow', () => {
    const c = findClashes([box([0, 0, 0], [1, 1, 1]), box([0, 0, 0.6 - 0.002], [0.5, 0.5, 0.2])]);
    expect(c.map((x) => x.kind)).toEqual(['shallow']);
  });

  it('lets a joined pair go in by a small depth', () => {
    const c = findClashes([
      { ...box([0, 0, 0], [1, 1, 1]), id: 'a' },
      { ...box([0, 0, 0.598], [0.5, 0.5, 0.2]), joined: ['a'] },
    ]);
    expect(c).toEqual([]);
  });

  it('allows boxes that touch, that go in deep, or that are on other parts', () => {
    const c = findClashes([
      box([0, 0, 0], [1, 1, 1]),
      box([0, 1, 0], [0.5, 1, 0.5]),
      box([0.4, 0, 0.1], [0.4, 0.4, 0.4]),
      box([0.2, 0.2, 0], [1, 1, 1], 'q'),
    ]);
    expect(c).toEqual([]);
  });

  it('finds faces in one plane on turned boxes', () => {
    const turned = { ...box([0.2, 0, 0], [1, 1, 1]), rot: [0, 0, Math.PI / 6] as const };
    const c = findClashes([
      { ...turned },
      { ...turned, pos: [0.2, 0.3, 0] as const, size: [0.6, 1, 1] as const },
    ]);
    expect(c.some((x) => x.kind === 'plane')).toBe(true);
  });
});

describe('figureFor', () => {
  it('gives the figure of each known arm and the unknown god for any other', () => {
    expect(figureFor('R')).toBe('pythia');
    expect(figureFor('R-late')).toBe('hesperus');
    expect(figureFor('A-weekend')).toBe('unknown');
    expect(figureFor('toString')).toBe('unknown');
  });
});

describe('the box specs have no clash', () => {
  for (const id of IDS.filter((x) => x !== 'unknown')) {
    it(id, () => {
      expect(findClashes(KNOWN[id as Exclude<FigureId, 'unknown'>].spec.boxes)).toEqual([]);
    });
  }
  for (const arm of STRANGERS) {
    it(`unknown (${arm})`, () => {
      expect(findClashes(unknownInfo(arm).spec.boxes)).toEqual([]);
    });
  }
});

describe('each built figure has no clash in its idle, at rest, and in each act', () => {
  for (const id of IDS) {
    it(id, { timeout: 60_000 }, () => {
      const f = buildFigure(id, id === 'unknown' ? 'A-weekend' : null);
      const found = new Map<string, Found>();
      sweep(f, 8, 2, found, 'idle');
      f.play('seal', { late: true });
      sweep(f, 1.2, 2, found, 'seal');
      for (const s of sampleActs(id)) {
        if (s.act === 'unseal' || s.act === 'seal') continue;
        f.play(s.act, s.opts);
        sweep(f, 4, 1, found, s.label);
      }
      f.setGlow(true);
      f.setRest(true);
      sweep(f, 5, 2, found, 'rest');
      f.dispose();
      const faults = [...found].filter(
        ([k, v]) => !(id === 'eagle' && EAGLE_MODEL_FAULT.test(k) && v.depth <= EAGLE_FAULT_DEPTH),
      );
      expect(faults.map(([k, v]) => `${k} at ${v.at} (${v.depth.toFixed(4)})`)).toEqual([]);
    });
  }
});

describe('acts that overlap end in the idle pose', () => {
  for (const id of IDS) {
    it(id, () => {
      const arm = id === 'unknown' ? 'A-weekend' : null;
      const f = buildFigure(id, arm);
      const twin = buildFigure(id, arm);
      const acts = sampleActs(id).filter((s) => s.act !== 'look');
      let step = 0;
      const run = (seconds: number): void => {
        for (let i = 0; i < Math.round(seconds / DT); i++) {
          f.update(DT, step * DT);
          twin.update(DT, step * DT);
          step++;
        }
      };
      // Each act starts while the one before still runs, and some start twice.
      for (const s of acts) {
        f.play(s.act, s.opts);
        run(0.35);
        f.play(s.act, s.opts);
        run(0.2);
      }
      run(5);
      const pose = (g: Figure): number[] => {
        const out: number[] = [];
        g.group.traverse((o) => {
          const part = o.userData.part as string | undefined;
          const joints = id === 'eagle' ? ['root'] : ['root', 'body', 'head', 'armL', 'armR'];
          // The eagle's head follows its own looks, which an act can move on in time.
          if (!part || !joints.includes(part)) return;
          const r = o.rotation;
          // Angles as sine and cosine, so a full turn counts as no turn.
          out.push(...o.position.toArray(), ...o.scale.toArray());
          for (const a of [r.x, r.y, r.z]) out.push(Math.sin(a), Math.cos(a));
        });
        return out;
      };
      const a = pose(f);
      const b = pose(twin);
      expect(a.length).toBe(b.length);
      a.forEach((v, i) => expect(v).toBeCloseTo(b[i]!, 3));
      expect(f.group.position.toArray()).toEqual([0, 0, 0]);
      f.dispose();
      twin.dispose();
    });
  }
});

describe('the footprint and the tag height', () => {
  for (const id of IDS) {
    it(id, () => {
      const f = buildFigure(id, id === 'unknown' ? 'A-weekend' : null);
      expect(f.radius).toBeGreaterThan(0.3);
      expect(f.radius).toBeLessThan(1.8);
      expect(f.tagY).toBeGreaterThan(1.4);
      f.dispose();
    });
  }
});
