import { describe, expect, it } from 'vitest';
import { eyeHeight, fogAt, insideness } from './clouds';
import { cloudHeight, shaftFrame } from './views';

describe('the cloud layer', () => {
  const h = 800;
  const L = cloudHeight(h);

  it('puts the eye under the layer at the start of the lift up and over it at the end', () => {
    expect(eyeHeight(shaftFrame(0, 'nick', 'yaldawn', h).clouds, L, h)).toBeLessThan(0);
    expect(eyeHeight(shaftFrame(0.5, 'nick', 'yaldawn', h).clouds, L, h)).toBeCloseTo(L / 2);
    expect(eyeHeight(shaftFrame(1, 'nick', 'yaldawn', h).clouds, L, h)).toBeGreaterThan(L);
  });

  it('closes the mist only inside the layer', () => {
    expect(insideness(-10, L)).toBe(0);
    expect(insideness(0, L)).toBe(0);
    expect(insideness(L / 2, L)).toBe(1);
    expect(insideness(L + 10, L)).toBe(0);
    expect(insideness(0.1 * L, L)).toBeGreaterThan(0);
    expect(insideness(0.1 * L, L)).toBeLessThan(1);
  });

  it('fades far clouds more than near ones, and all of them in the middle of the layer', () => {
    expect(fogAt(2.5, 0)).toBeGreaterThan(fogAt(0.5, 0));
    expect(fogAt(0.5, 0)).toBeLessThan(0.1);
    expect(fogAt(0.5, 1)).toBeGreaterThan(0.95);
  });

  it('is all mist for a moment in the middle of the lift up', () => {
    let frames = 0;
    for (let i = 0; i <= 100; i++) {
      const eye = eyeHeight(shaftFrame(i / 100, 'nick', 'yaldawn', h).clouds, L, h);
      if (fogAt(0.5, insideness(eye, L)) > 0.95) frames++;
    }
    expect(frames).toBeGreaterThan(4);
  });
});
