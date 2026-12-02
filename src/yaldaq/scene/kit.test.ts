import { Mesh, type Object3D } from 'three';
import { describe, expect, it } from 'vitest';
import { sameSoup, soup } from '../../lib/test-soup';
import { kit, painter } from './kit';

function meshCount(root: Object3D): number {
  let n = 0;
  root.traverse((o) => {
    if (o instanceof Mesh) n++;
  });
  return n;
}

describe('Kit.fuse', () => {
  it('keeps the look and merges the boxes of each group', () => {
    const k = kit(painter());
    k.box([1, 0.2, 0.5], [0, 0.1, 0], '#c0392b');
    k.box([0.3, 0.6, 0.3], [0.4, 0.5, -0.1], '#2980b9', [0.2, 0.5, 0]);
    k.cyl(0.1, 0.8, [-0.3, 0.4, 0], '#c0392b', [0, 0, 0.4]);
    k.beam([0, 0, 0.3], [0.5, 0.9, 0.4], 0.05, '#2980b9');
    const s = k.sub([0.2, 1, 0]);
    s.rotation.y = 0.7;
    k.box([0.2, 0.2, 0.2], [0, 0, 0], '#c0392b', null, s);
    k.cyl(0.05, 0.3, [0.1, 0.2, 0], '#2980b9', null, s);
    const ref = k.boxRef([0.1, 0.1, 0.1], [0, 1.4, 0], '#c0392b');
    k.box([0.4, 0.1, 0.4], [0, 1.6, 0], '#c0392b');
    const hidden = k.g.children.at(-1);
    if (!hidden) throw new Error('no box');
    hidden.visible = false;
    const before = soup(k.g);
    const count = meshCount(k.g);

    const fused = k.fuse();

    expect(sameSoup(before, soup(k.g))).toBe(true);
    expect(fused).toHaveLength(2);
    expect(meshCount(k.g)).toBeLessThan(count);
    expect(ref.parent).toBe(k.g);
    expect(hidden.parent).toBe(k.g);
  });

  it('keeps the parts after the fuse single', () => {
    const k = kit(painter());
    k.box([1, 1, 1], [0, 0.5, 0], '#c0392b');
    k.box([1, 1, 1], [2, 0.5, 0], '#c0392b');
    k.fuse();
    const n = k.g.children.length;

    k.box([1, 1, 1], [4, 0.5, 0], '#c0392b');
    k.box([1, 1, 1], [6, 0.5, 0], '#c0392b');

    expect(k.g.children).toHaveLength(n + 2);
    expect(k.fuse()).toEqual([]);
    expect(k.g.children).toHaveLength(n + 2);
  });
});
