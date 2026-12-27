import { describe, expect, it } from 'vitest';
import { NOTE_PAPERS, noteLook } from './note-look';
import { knownSticker, sticker } from './stickers';

describe('sticker', () => {
  it('gives each known sticker its own drawing', () => {
    const ids = ['star', 'heart', 'feather', 'hard-hat', 'bagel', 'cake'];
    const svgs = new Set(ids.map((id) => sticker(id).svg));
    expect(svgs.size).toBe(ids.length);
    expect(svgs.has(sticker('unknown').svg)).toBe(false);
    for (const id of ids) {
      expect(knownSticker(id), id).toBe(true);
      expect(sticker(id).svg.startsWith('<svg ')).toBe(true);
      expect(sticker(id).name).toMatch(/ sticker$/);
    }
  });

  it('draws the plain fallback for an ID that the site does not know', () => {
    const fallback = sticker('culvert');
    for (const id of ['culvert', 'hardhat', '__proto__', 'constructor', 'toString']) {
      expect(knownSticker(id), id).toBe(false);
      expect(sticker(id)).toEqual(fallback);
    }
  });

  it('puts no part of the ID into the markup', () => {
    expect(sticker('culvert-evil').svg).not.toContain('evil');
  });
});

describe('noteLook', () => {
  it('gives the same look for the same ID, in its ranges', () => {
    for (let i = 0; i < 50; i++) {
      const id = String(1449000000000000000n + BigInt(i * 7919));
      const look = noteLook(id);
      expect(noteLook(id)).toEqual(look);
      expect(NOTE_PAPERS).toContain(look.paper);
      expect(Math.abs(look.turn)).toBeLessThanOrEqual(5);
      expect(Math.abs(look.dx)).toBeLessThanOrEqual(9);
      expect(Math.abs(look.dy)).toBeLessThanOrEqual(5.4);
      expect(['tl', 'tr']).toContain(look.corner);
    }
  });
});
