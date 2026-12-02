import { Mesh } from 'three';
import { describe, expect, it } from 'vitest';
import { sameSoup, soup } from '../lib/test-soup';
import { buildEagle, fuseEagle } from './model';

describe('fuseEagle', () => {
  it('keeps the look of the eagle and leaves one mesh for each part', () => {
    const eagle = buildEagle();
    const before = soup(eagle.root);
    fuseEagle(eagle);
    expect(sameSoup(before, soup(eagle.root))).toBe(true);
    let n = 0;
    eagle.root.traverse((o) => {
      if (o instanceof Mesh) n++;
    });
    expect(n).toBe(7);
  });
});
