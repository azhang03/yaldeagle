import { Mesh, MeshLambertMaterial, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { sameSoup, soup } from '../../../lib/test-soup';
import { buildFigure, KNOWN, type Figure, type FigureId } from './index';
import { sampleActs } from './samples';
import { ROOT } from './spec';

const IDS = [...Object.keys(KNOWN), 'unknown'] as FigureId[];
const DT = 1 / 30;

const build = (id: FigureId): Figure => buildFigure(id, id === 'unknown' ? 'A-weekend' : null);

function meshesOf(o: Object3D): Mesh[] {
  const out: Mesh[] = [];
  o.traverse((c) => {
    if (c instanceof Mesh) out.push(c);
  });
  return out;
}

/** The first object under o with this part name. */
function partOf(o: Object3D, name: string): Object3D {
  const found: Object3D[] = [];
  o.traverse((c) => {
    if (c.userData.part === name) found.push(c);
  });
  if (!found[0]) throw new Error(`no part ${name}`);
  return found[0];
}

/** The Lambert materials of the meshes. */
const lambertsOf = (meshes: Mesh[]): MeshLambertMaterial[] =>
  meshes.flatMap((m) => (m.material instanceof MeshLambertMaterial ? [m.material] : []));

const run = (f: Figure, seconds: number): void => {
  for (let i = 0; i < Math.round(seconds / DT); i++) f.update(DT, i * DT);
};

describe.each(IDS)('the fuse of %s', (id) => {
  it('keeps the look with fewer meshes', () => {
    const f = build(id);
    const before = soup(f.group);
    const count = meshesOf(f.group).length;
    f.fuse();
    expect(meshesOf(f.group).length).toBeLessThan(count);
    expect(sameSoup(before, soup(f.group))).toBe(true);
  });

  it('does nothing on a second call', () => {
    const f = build(id);
    f.fuse();
    const meshes = meshesOf(f.group);
    f.fuse();
    expect(meshesOf(f.group)).toEqual(meshes);
  });

  it('keeps the look through each act', () => {
    const plain = build(id);
    const fused = build(id);
    fused.fuse();
    const count = meshesOf(fused.group).length;
    for (const { act, opts } of sampleActs(id)) {
      plain.play(act, opts);
      fused.play(act, opts);
      for (const seconds of [0.4, 3.6]) {
        run(plain, seconds);
        run(fused, seconds);
        expect(sameSoup(soup(plain.group), soup(fused.group)), `${act} +${seconds}s`).toBe(true);
      }
    }
    expect(meshesOf(fused.group).length).toBe(count);
  });

  it('lights each shown box of the figure and not the scroll', () => {
    const f = build(id);
    f.fuse();
    f.play('seal', { late: false });
    f.setGlow(true);
    run(f, 2);
    const inner = partOf(f.group, ROOT);
    const fx = (o: Object3D): boolean => {
      for (let p: Object3D | null = o; p; p = p.parent) if (p.userData.fx) return true;
      return false;
    };
    const shown = (o: Object3D): boolean => {
      for (let p: Object3D | null = o; p; p = p.parent) if (!p.visible) return false;
      return true;
    };
    const lit = lambertsOf(meshesOf(inner).filter((m) => shown(m) && !fx(m)));
    expect(lit.length).toBeGreaterThan(0);
    for (const { emissive: e } of lit) expect(e.r + e.g + e.b).toBeGreaterThan(0);
    const scroll = meshesOf(partOf(f.group, 'seal-scroll'));
    expect(scroll.some(shown)).toBe(true);
    for (const { emissive: e } of lambertsOf(scroll)) expect(e.r + e.g + e.b).toBe(0);
  });
});
