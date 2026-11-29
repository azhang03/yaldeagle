import { describe, expect, it } from 'vitest';
import {
  CLOUDS,
  FLOORS,
  LIFT,
  RIDE,
  cloudEdges,
  cloudHeight,
  motionFor,
  pathFor,
  shaftFrame,
  slabHeight,
  viewFromPath,
  type ViewName,
} from './views';

describe('viewFromPath', () => {
  it('gives the firm for /yaldaq with or without the last slash', () => {
    expect(viewFromPath('/yaldaq')).toBe('yaldaq');
    expect(viewFromPath('/yaldaq/')).toBe('yaldaq');
  });

  it('gives the sky for /yaldawn with or without the last slash', () => {
    expect(viewFromPath('/yaldawn')).toBe('yaldawn');
    expect(viewFromPath('/yaldawn/')).toBe('yaldawn');
  });

  it("gives Nick's room for every other path", () => {
    for (const p of [
      '/',
      '',
      '/YALDAQ',
      '/yaldaq/x',
      '/yaldaqs',
      '/YALDAWN',
      '/yaldawn/x',
      '/yaldawns',
      '/index.html',
    ]) {
      expect(viewFromPath(p)).toBe('nick');
    }
  });

  it('gives back the path of each view', () => {
    for (const v of FLOORS) expect(viewFromPath(pathFor(v))).toBe(v);
    expect(pathFor('nick')).toBe('/');
  });
});

/** The settle is half done at this progress. */
const settleMid = (from: ViewName, to: ViewName): number => {
  const m = motionFor(from, to);
  return 1 + (0.5 * m.settleS) / m.durationS;
};
const settleEnd = (from: ViewName, to: ViewName): number => {
  const m = motionFor(from, to);
  return 1 + m.settleS / m.durationS;
};

describe('the slab lift between Nick and the firm', () => {
  it('keeps the slab between its limits', () => {
    expect(slabHeight(800)).toBe(56);
    expect(slabHeight(200)).toBe(28);
    expect(slabHeight(2000)).toBe(64);
  });

  it('uses the time of the lift', () => {
    expect(motionFor('nick', 'yaldaq')).toBe(LIFT);
    expect(motionFor('yaldaq', 'nick')).toBe(LIFT);
  });

  it('moves both floors and the slab down one screen and one slab', () => {
    const at = (u: number): object => {
      const f = shaftFrame(u, 'nick', 'yaldaq', 800);
      return { from: f.nick, slab: f.slab, to: f.yaldaq };
    };
    expect(at(0)).toEqual({ from: 0, slab: 800, to: 856 });
    expect(at(0.5)).toEqual({ from: -428, slab: 372, to: 428 });
    expect(at(1)).toEqual({ from: -856, slab: -56, to: 0 });
  });

  it('mirrors the move on the way up', () => {
    const at = (u: number): object => {
      const f = shaftFrame(u, 'yaldaq', 'nick', 800);
      return { from: f.yaldaq, slab: f.slab, to: f.nick };
    };
    expect(at(0)).toEqual({ from: 0, slab: -56, to: -856 });
    expect(at(0.5)).toEqual({ from: 428, slab: 372, to: -428 });
    expect(at(1)).toEqual({ from: 856, slab: 800, to: 0 });
  });

  it('bounces 12 px at the middle of the settle, then comes to rest', () => {
    const down = shaftFrame(settleMid('nick', 'yaldaq'), 'nick', 'yaldaq', 800);
    expect(down.nick).toBeCloseTo(-868);
    expect(down.slab).toBeCloseTo(-68);
    expect(down.yaldaq).toBeCloseTo(-12);
    const up = shaftFrame(settleMid('yaldaq', 'nick'), 'yaldaq', 'nick', 800);
    expect(up.yaldaq).toBeCloseTo(868);
    expect(up.slab).toBeCloseTo(812);
    expect(up.nick).toBeCloseTo(12);
    const end = shaftFrame(settleEnd('nick', 'yaldaq'), 'nick', 'yaldaq', 800);
    expect(end.yaldaq).toBeCloseTo(0);
  });
});

describe('the cloud lift between Nick and the sky', () => {
  it('sizes the layer and its edges from the screen height', () => {
    expect(cloudHeight(800)).toBe(920);
    expect(cloudEdges(800)).toEqual([80, 144]);
  });

  it('uses the time of the cloud lift', () => {
    expect(motionFor('nick', 'yaldawn')).toBe(CLOUDS);
    expect(motionFor('yaldawn', 'nick')).toBe(CLOUDS);
  });

  it('moves both floors and the clouds up one screen and one cloud layer', () => {
    const at = (u: number): object => {
      const f = shaftFrame(u, 'nick', 'yaldawn', 800);
      return { from: f.nick, clouds: f.clouds, to: f.yaldawn, depths: f.depths };
    };
    expect(at(0)).toEqual({ from: 0, clouds: -920, to: -1720, depths: [-80, -144] });
    expect(at(0.5)).toEqual({ from: 860, clouds: -60, to: -860, depths: [0, 0] });
    expect(at(1)).toEqual({ from: 1720, clouds: 800, to: 0, depths: [80, 144] });
  });

  it('mirrors the move on the way down', () => {
    const at = (u: number): object => {
      const f = shaftFrame(u, 'yaldawn', 'nick', 800);
      return { from: f.yaldawn, clouds: f.clouds, to: f.nick, depths: f.depths };
    };
    expect(at(0)).toEqual({ from: 0, clouds: 800, to: 1720, depths: [80, 144] });
    expect(at(0.5)).toEqual({ from: -860, clouds: -60, to: 860, depths: [0, 0] });
    expect(at(1)).toEqual({ from: -1720, clouds: -920, to: 0, depths: [-80, -144] });
  });

  it('fills the whole screen with cloud for a moment', () => {
    let frames = 0;
    for (let i = 0; i <= 100; i++) {
      const f = shaftFrame(i / 100, 'nick', 'yaldawn', 800);
      if (f.clouds <= 0 && f.clouds + cloudHeight(800) >= 800) frames++;
    }
    expect(frames).toBeGreaterThan(2);
  });

  it('keeps the edges of the cloud depths off the screen at rest', () => {
    for (const h of [568, 844, 900, 1400]) {
      const [e0, e1] = cloudEdges(h);
      const nick = shaftFrame(1, 'yaldawn', 'nick', h);
      // The layer is above the screen. Its lower edges lie at or above the top of the screen.
      expect(nick.clouds + cloudHeight(h) + nick.depths[0] + e0).toBeLessThanOrEqual(0);
      expect(nick.clouds + cloudHeight(h) + nick.depths[1] + e1).toBeLessThanOrEqual(0);
      const sky = shaftFrame(1, 'nick', 'yaldawn', h);
      // The layer is below the screen. Its upper edges lie at or below the foot of the screen.
      expect(sky.clouds + sky.depths[0] - e0).toBeGreaterThanOrEqual(h);
      expect(sky.clouds + sky.depths[1] - e1).toBeGreaterThanOrEqual(h);
    }
  });

  it('moves the near depth faster than the far one, and both faster than the layer', () => {
    const a = shaftFrame(0.4, 'nick', 'yaldawn', 800);
    const b = shaftFrame(0.6, 'nick', 'yaldawn', 800);
    const layer = b.clouds - a.clouds;
    const mid = layer + b.depths[0] - a.depths[0];
    const front = layer + b.depths[1] - a.depths[1];
    expect(layer).toBeGreaterThan(0);
    expect(mid).toBeGreaterThan(layer);
    expect(front).toBeGreaterThan(mid);
  });

  it('bounces 12 px at the middle of the settle, then comes to rest', () => {
    const up = shaftFrame(settleMid('nick', 'yaldawn'), 'nick', 'yaldawn', 800);
    expect(up.yaldawn).toBeCloseTo(12);
    expect(up.nick).toBeCloseTo(1732);
    const down = shaftFrame(settleMid('yaldawn', 'nick'), 'yaldawn', 'nick', 800);
    expect(down.nick).toBeCloseTo(-12);
    expect(down.yaldawn).toBeCloseTo(-1732);
    expect(shaftFrame(settleEnd('nick', 'yaldawn'), 'nick', 'yaldawn', 800).yaldawn).toBeCloseTo(0);
  });
});

describe('the long ride between the firm and the sky', () => {
  it('takes about 2.6 s, less than the two lifts', () => {
    expect(motionFor('yaldaq', 'yaldawn')).toBe(RIDE);
    expect(motionFor('yaldawn', 'yaldaq')).toBe(RIDE);
    expect(RIDE.durationS + RIDE.settleS).toBeCloseTo(2.6);
    expect(RIDE.durationS + RIDE.settleS).toBeLessThan(
      LIFT.durationS + LIFT.settleS + CLOUDS.durationS + CLOUDS.settleS,
    );
  });

  it('starts on the firm, passes Nick and the clouds, and ends on the sky', () => {
    const h = 800;
    const start = shaftFrame(0, 'yaldaq', 'yaldawn', h);
    expect(start.yaldaq).toBe(0);
    expect(start.yaldawn).toBe(-(2 * h + cloudHeight(h) + slabHeight(h)));
    const end = shaftFrame(1, 'yaldaq', 'yaldawn', h);
    expect(end.yaldawn).toBe(0);
    // At some point in the ride, Nick's room fills half the screen or more.
    let nickShows = false;
    for (let i = 0; i <= 100; i++) {
      const f = shaftFrame(i / 100, 'yaldaq', 'yaldawn', h);
      if (f.nick < h / 2 && f.nick + h > h / 2) nickShows = true;
    }
    expect(nickShows).toBe(true);
  });

  it('eases once: it never stops on the way', () => {
    let last = shaftFrame(0, 'yaldaq', 'yaldawn', 800).yaldawn;
    for (let i = 1; i <= 100; i++) {
      const y = shaftFrame(i / 100, 'yaldaq', 'yaldawn', 800).yaldawn;
      if (i > 1 && i < 99) expect(y).toBeGreaterThan(last);
      last = y;
    }
  });

  it('keeps the cloud depths at their rest place while the clouds are far away', () => {
    expect(shaftFrame(0, 'yaldaq', 'yaldawn', 800).depths).toEqual([-80, -144]);
    expect(shaftFrame(1, 'yaldawn', 'yaldaq', 800).depths).toEqual([-80, -144]);
  });

  it('bounces once at the end, then comes to rest', () => {
    const up = shaftFrame(settleMid('yaldaq', 'yaldawn'), 'yaldaq', 'yaldawn', 800);
    expect(up.yaldawn).toBeCloseTo(12);
    const down = shaftFrame(settleMid('yaldawn', 'yaldaq'), 'yaldawn', 'yaldaq', 800);
    expect(down.yaldaq).toBeCloseTo(-12);
    expect(shaftFrame(settleEnd('yaldawn', 'yaldaq'), 'yaldawn', 'yaldaq', 800).yaldaq).toBeCloseTo(
      0,
    );
  });
});

describe('the shaft', () => {
  it('keeps every floor and layer edge to edge with the next one', () => {
    const h = 844;
    const moves: [ViewName, ViewName][] = [
      ['nick', 'yaldaq'],
      ['nick', 'yaldawn'],
      ['yaldaq', 'yaldawn'],
      ['yaldawn', 'yaldaq'],
    ];
    for (const [from, to] of moves) {
      for (const u of [0, 0.3, 0.7, 1, settleMid(from, to)]) {
        const f = shaftFrame(u, from, to, h);
        expect(f.clouds).toBeCloseTo(f.yaldawn + h);
        expect(f.nick).toBeCloseTo(f.clouds + cloudHeight(h));
        expect(f.slab).toBeCloseTo(f.nick + h);
        expect(f.yaldaq).toBeCloseTo(f.slab + slabHeight(h));
      }
    }
  });
});
