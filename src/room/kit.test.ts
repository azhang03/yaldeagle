import { Mesh, Plane, Vector3, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { sameSoup, soup } from '../lib/test-soup';
import { ITEMS, type ItemId } from './items';
import { createKit, createPaint, type PaintMode } from './kit';
import { MODELS } from './models';

/** These models have a label, and a label needs a canvas. */
const LABELLED: readonly ItemId[] = ['pe', 'se', 'viewpoint'];
const IDS = ITEMS.map((item) => item.id).filter((id) => !LABELLED.includes(id));
const MODES: [string, PaintMode][] = [
  ['color', {}],
  ['grey', { grey: true }],
  ['cut', { planes: [new Plane(new Vector3(0, -1, 0), 0.2)] }],
];

function meshCount(root: Object3D): number {
  let n = 0;
  root.traverse((o) => {
    if (o instanceof Mesh) n++;
  });
  return n;
}

describe('Kit.fuse', () => {
  for (const [name, mode] of MODES) {
    for (const id of IDS) {
      it(`keeps the look of ${id} in ${name} and makes one mesh`, () => {
        const kit = createKit(createPaint(mode));
        MODELS[id](kit);
        const before = soup(kit.group);
        kit.fuse();
        expect(sameSoup(before, soup(kit.group))).toBe(true);
        expect(meshCount(kit.group)).toBe(1);
      });
    }
  }
});
