// The cloud layer between the sky and Nick's room during a lift. It loads with the sky's code.
//
// The layer is a canvas over the whole screen. It draws blocky clouds as boxes in three depths,
// seen by an eye that rises with the shaft. A cloud above the eye shows its shaded underside, a
// cloud below it shows its lit top, and a near cloud moves faster than a far one. In the middle of
// the layer the mist closes in, so for a moment the screen is all mist. The mist at the top of the
// layer has the color of the inside of the sky's cloud floor, where the sky's camera waits until it
// comes out above the clouds. The sky's light changes by the clock, so the switch passes the
// sky's mist color at the start of each lift (setMist).

/** The color of the inside of a cloud in the sky at dawn (`mist` in yaldawn/scene/light.ts): the default. */
export const MIST = '#fff3ea';
/** The mist low in the layer: a cool white, a little darker than Nick's white room, so the body of
 * the cloud shows on the room as the layer comes down. */
const FOOT = '#eff2f8';

/**
 * The distance from the eye to the plane of the layer's edges, as a part of the screen height.
 * At that plane one px of height is one px on the screen, so the edges move with the shaft.
 */
const FOCAL = 1.07;

/**
 * The height of the eye above the foot of the layer, in px, when the top of the layer is at `top`
 * on a screen `h` px high, and the layer is `layerH` px high. The eye is at the middle of the
 * screen.
 */
export function eyeHeight(top: number, layerH: number, h: number): number {
  return top + layerH - h / 2;
}

/** How deep the eye is in the layer: 0 outside it or at an edge, 1 in its middle part. */
export function insideness(eye: number, layerH: number): number {
  const d = Math.min(eye, layerH - eye) / (0.28 * layerH);
  if (d <= 0) return 0;
  if (d >= 1) return 1;
  return d * d * (3 - 2 * d);
}

/** How much a cloud at depth z fades into the mist: a little with distance, fully deep inside. */
export function fogAt(z: number, inside: number): number {
  return 1 - Math.exp(-z * (0.1 + 6.5 * inside * inside));
}

/** A small seeded random source, so the clouds have the same shape at each page load. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- the colors

type Rgb = readonly [number, number, number];
const rgb = (hex: string): Rgb => {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a: Rgb, b: Rgb, k: number): Rgb => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
];
const css = (c: Rgb): string => `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;

/** The faces of a box, in the order of the color tables. */
const FRONT = 0;
const TOP = 1;
const BOTTOM = 2;
const LEFT = 3;
const RIGHT = 4;
/** The front of an edge row: the mist itself, so the row shows no line where it meets the layer. */
const FILL = 5;

// Low in the layer the clouds are white with a cool lilac shade, as in Nick's room. High in it
// they take the low sun of the dawn: bright tops, peach light on the left (the sun's side), and a
// rose shade under them.
const COOL = ['#e6ebf3', '#ffffff', '#bdc7de', '#f7f9fc', '#d5dcea', FOOT].map(rgb);
/** The warm faces; the last one (the front of an edge row) is the mist, set by paletteFor. */
const WARM = ['#fbe6da', '#fffdf9', '#e3b9b0', '#ffd5b6', '#efcdc1'].map(rgb);
const WARM_LEVELS = 8;
const FOG_LEVELS = 16;

type Palette = readonly (readonly (readonly string[])[])[];
/** PALETTE[warm][face][fog] for a mist color: each color made once, so a frame makes no strings. */
function paletteFor(mistHex: string): Palette {
  const top = rgb(mistHex);
  const warm = [...WARM, top];
  return Array.from({ length: WARM_LEVELS }, (_, w) => {
    const k = w / (WARM_LEVELS - 1);
    // The mist behind a cloud: cool white low in the layer, the sky's mist high in it.
    const mist = mix(rgb(FOOT), top, k);
    return COOL.map((cool, face) => {
      const base = mix(cool, warm[face] ?? cool, k);
      return Array.from({ length: FOG_LEVELS }, (_, f) => css(mix(base, mist, f / FOG_LEVELS)));
    });
  });
}

/** The warmth of a cloud from its height in the layer (0 at the foot, 1 at the top). */
const warmAt = (yf: number): number => Math.min(1, Math.max(0, (yf - 0.35) / 0.4));

// ---------------------------------------------------------------- the clouds as data

/** A box in units of the cloud's size, from the foot and the middle of the cloud. */
interface BoxSpec {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A cloud: where it floats and the boxes it is made of. */
interface CloudSpec {
  /** Across the screen at its depth: -1 at the left edge, 1 at the right edge. */
  u: number;
  /** Its height in the layer: 0 at the foot, 1 at the top. */
  yf: number;
  z: number;
  /** Its depth front to back and the size of its unit, in units. */
  depth: number;
  scale: number;
  boxes: BoxSpec[];
}

/** One blocky cloud: a wide flat base, one or two blocks on it, sometimes one under it. */
function cloudBoxes(rand: () => number): BoxSpec[] {
  const w = 5 + rand() * 4;
  const boxes: BoxSpec[] = [{ x: -w / 2, y: 0, w, h: 1 + rand() * 0.5 }];
  const base = boxes[0]!;
  const tops = rand() < 0.6 ? 2 : 1;
  for (let i = 0; i < tops; i++) {
    const bw = 2 + rand() * 2.5;
    const x = -w / 2 + 0.5 + rand() * (w - bw - 1);
    boxes.push({ x, y: base.h, w: bw, h: 0.7 + rand() * 0.7 });
  }
  if (rand() < 0.5) {
    const bw = 2 + rand() * 2;
    boxes.unshift({ x: -w / 2 + 0.5 + rand() * (w - bw - 1), y: -0.5, w: bw, h: 0.5 });
  }
  return boxes;
}

/** Clouds in one depth band, spread evenly over the layer's height and across the screen. */
function band(
  rand: () => number,
  n: number,
  z: [number, number],
  yf: [number, number],
  scale: number,
): CloudSpec[] {
  const out: CloudSpec[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      // Left and right turn about, so the clouds of a band never bunch on one side.
      u: (i % 2 ? 1 : -1) * (0.15 + rand() * 0.95),
      yf: yf[0] + ((yf[1] - yf[0]) * (i + rand())) / n,
      z: z[0] + rand() * (z[1] - z[0]),
      depth: 3 + rand() * 2,
      scale,
      boxes: cloudBoxes(rand),
    });
  }
  return out;
}

const rand = seeded(11);
/** All the loose clouds, far ones first, so near ones paint over them. */
const SPECS: readonly CloudSpec[] = [
  ...band(rand, 16, [1.7, 2.9], [0.04, 0.96], 1),
  ...band(rand, 11, [0.95, 1.3], [0.1, 0.9], 1),
  ...band(rand, 6, [0.5, 0.72], [0.2, 0.65], 0.8),
].sort((a, b) => b.z - a.z);

// ---------------------------------------------------------------- the clouds on a screen

/** A box in px at the plane of the layer's edges, from the foot of the layer. z0 is its front. */
interface Box {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

interface Cloud {
  z0: number;
  z1: number;
  /** The warmth level of its colors. */
  warm: number;
  /** A cloud behind the near ones stays inside the layer; a near one can pass over its edges. */
  clip: boolean;
  /** The row along the foot (-1) or the top (1) of the layer, or a loose cloud (0). */
  edge: -1 | 0 | 1;
  /** Lowest box first. */
  boxes: Box[];
  /** The boxes from the highest down, for an eye below the cloud. */
  down: Box[];
  top: number;
  bottom: number;
}

export interface CloudLayer {
  readonly canvas: HTMLCanvasElement;
  /** Fits the layer to a screen `w` by `h` px. The layer is `layerH` px high. */
  size(w: number, h: number, layerH: number): void;
  /** Draws the layer with its top edge at `top` px from the top of the screen. */
  draw(top: number): void;
  /** The color of the mist at the top of the layer (CSS hex). Set it before size() at a lift. */
  setMist(hex: string): void;
}

export function createCloudLayer(): CloudLayer {
  const canvas = document.createElement('canvas');
  canvas.id = 'lift-clouds';
  canvas.hidden = true;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText =
    'position:fixed;top:0;left:0;width:100%;height:100%;z-index:35;pointer-events:none';
  const ctxOrNull = canvas.getContext('2d');
  if (!ctxOrNull) throw new Error('The cloud layer has no 2D canvas.');
  const ctx = ctxOrNull;

  let W = 0;
  let H = 0;
  let L = 0;
  let clouds: Cloud[] = [];
  let mistFill: CanvasGradient | null = null;
  let feather: CanvasGradient | null = null;
  /** The height of the soft edge where the mist fades into the sky's view above the layer. */
  let featherH = 0;
  let blank = true;
  let mist = MIST;
  let palette = paletteFor(MIST);

  /** A row of blocky cloud along an edge of the layer, at the plane of the edges. */
  function edgeRow(r: () => number, unit: number, up: boolean, warm: number): Cloud {
    const boxes: Box[] = [];
    const inside = 1.4 * unit;
    let x = -0.15 * W;
    while (x < 1.15 * W) {
      const w = (1.5 + r() * 3) * unit;
      // The reach past the edge, in steps of half a unit.
      const reach = Math.round(1 + r() * 4) * 0.5 * unit;
      boxes.push(
        up
          ? { x0: x, x1: x + w, y0: L - inside, y1: L + reach }
          : { x0: x, x1: x + w, y0: -reach, y1: inside },
      );
      x += w;
    }
    const z1 = 1 + (3 * unit) / (FOCAL * H);
    const top = Math.max(...boxes.map((b) => b.y1));
    const bottom = Math.min(...boxes.map((b) => b.y0));
    return { z0: 1, z1, warm, clip: false, edge: up ? 1 : -1, boxes, down: boxes, top, bottom };
  }

  function build(): void {
    const unit = (W + H) / 48;
    const r = seeded(5);
    clouds = SPECS.map((s) => {
      const cx = W / 2 + (s.u * s.z * W) / 2;
      const foot = s.yf * L;
      const k = unit * s.scale;
      const boxes = s.boxes
        .map((b) => ({
          x0: cx + b.x * k,
          x1: cx + (b.x + b.w) * k,
          y0: foot + b.y * k,
          y1: foot + (b.y + b.h) * k,
        }))
        .sort((a, b) => a.y0 - b.y0);
      const warm = Math.round(warmAt(s.yf) * (WARM_LEVELS - 1));
      return {
        z0: s.z,
        z1: s.z + (s.depth * k) / (FOCAL * H),
        warm,
        clip: s.z > 0.9,
        edge: 0,
        boxes,
        down: [...boxes].reverse(),
        top: Math.max(...boxes.map((b) => b.y1)),
        bottom: Math.min(...boxes.map((b) => b.y0)),
      };
    });
    // The edge rows lie at the plane of the edges: after the far clouds, before the near ones.
    const near = clouds.findIndex((c) => c.z0 < 1);
    const rows = [edgeRow(r, unit, false, 0), edgeRow(r, unit, true, WARM_LEVELS - 1)];
    clouds.splice(near < 0 ? clouds.length : near, 0, ...rows);

    // The mist of the layer, from its top edge down: the sky's mist, then the cool white foot.
    mistFill = ctx.createLinearGradient(0, 0, 0, L);
    mistFill.addColorStop(0, mist);
    mistFill.addColorStop(0.25, mist);
    mistFill.addColorStop(0.65, FOOT);
    mistFill.addColorStop(1, FOOT);
    featherH = 0.25 * H;
    feather = ctx.createLinearGradient(0, -featherH, 0, 0);
    const m = rgb(mist);
    feather.addColorStop(0, `rgba(${m[0]},${m[1]},${m[2]},0)`);
    feather.addColorStop(1, mist);
  }

  // The eye and the screen of the frame being drawn.
  let eye = 0;
  const sx = (x: number, z: number): number => W / 2 + (x - W / 2) / z;
  const sy = (y: number, z: number): number => H / 2 - (y - eye) / z;

  function quad(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    cx2: number,
    cy: number,
    dx: number,
    dy: number,
  ): void {
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.lineTo(cx2, cy);
    ctx.lineTo(dx, dy);
    ctx.closePath();
    ctx.fill();
  }

  /**
   * The faces of a box that face the eye, except the front. An edge row has no face on its inner
   * side: there it ends in the mist of the layer.
   */
  function sides(b: Box, c: Cloud, colors: readonly (readonly string[])[], fog: number): void {
    const { z0, z1 } = c;
    const fx0 = sx(b.x0, z0);
    const fx1 = sx(b.x1, z0);
    const bx0 = sx(b.x0, z1);
    const bx1 = sx(b.x1, z1);
    const fyT = sy(b.y1, z0);
    const fyB = sy(b.y0, z0);
    const byT = sy(b.y1, z1);
    const byB = sy(b.y0, z1);
    if (b.y1 < eye && c.edge >= 0) {
      ctx.fillStyle = colors[TOP]![fog]!;
      quad(fx0, fyT, fx1, fyT, bx1, byT, bx0, byT);
    } else if (b.y0 > eye && c.edge <= 0) {
      ctx.fillStyle = colors[BOTTOM]![fog]!;
      quad(fx0, fyB, fx1, fyB, bx1, byB, bx0, byB);
    }
    if (b.x0 > W / 2) {
      ctx.fillStyle = colors[LEFT]![fog]!;
      quad(fx0, fyT, bx0, byT, bx0, byB, fx0, fyB);
    } else if (b.x1 < W / 2) {
      ctx.fillStyle = colors[RIGHT]![fog]!;
      quad(fx1, fyT, bx1, byT, bx1, byB, fx1, fyB);
    }
  }

  function drawCloud(c: Cloud, fog: number): void {
    const colors = palette[c.warm]!;
    // Boxes farther from the eye's height first, so a block on a base hides the base's top.
    const order = eye > (c.top + c.bottom) / 2 ? c.boxes : c.down;
    for (const b of order) sides(b, c, colors, fog);
    ctx.fillStyle = colors[c.edge ? FILL : FRONT]![fog]!;
    for (const b of order) {
      const x0 = sx(b.x0, c.z0);
      const y0 = sy(b.y1, c.z0);
      ctx.fillRect(x0, y0, sx(b.x1, c.z0) - x0, sy(b.y0, c.z0) - y0);
    }
  }

  return {
    canvas,
    size(w, h, layerH) {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const pw = Math.round(w * dpr);
      const ph = Math.round(h * dpr);
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (w === W && h === H && layerH === L) return;
      W = w;
      H = h;
      L = layerH;
      build();
      blank = false;
    },
    setMist(hex) {
      if (hex === mist || !/^#[0-9a-f]{6}$/i.test(hex)) return;
      mist = hex;
      palette = paletteFor(hex);
      if (W > 0) build();
    },
    draw(top) {
      // Off the screen, with its soft edge and the blocks that reach past it.
      const reach = 0.3 * H;
      const away = top - featherH - reach > H || top + L + reach < 0;
      if (away && blank) return;
      ctx.clearRect(0, 0, W, H);
      blank = away;
      if (away || !mistFill || !feather) return;

      eye = eyeHeight(top, L, H);
      const inside = insideness(eye, L);
      // The parts that reach past the edges of the layer fade out as the layer comes to rest
      // just off the screen, so they never show on a view at rest.
      const footAlpha = Math.min(1, Math.max(0, (top + L) / (0.12 * H)));
      const topAlpha = Math.min(1, Math.max(0, (H - top) / (0.3 * H)));

      ctx.save();
      ctx.translate(0, Math.round(top));
      ctx.globalAlpha = topAlpha;
      ctx.fillStyle = feather;
      ctx.fillRect(0, -featherH, W, featherH);
      ctx.globalAlpha = 1;
      ctx.fillStyle = mistFill;
      // One px over the soft edge, so no seam shows between them.
      ctx.fillRect(0, -1, W, L + 1);
      ctx.restore();

      const clipTop = Math.max(0, top);
      const clipH = Math.max(0, Math.min(H, top + L) - clipTop);
      let clipped = false;
      for (const c of clouds) {
        const fog = Math.round(fogAt(c.z0, inside) * FOG_LEVELS);
        if (fog >= FOG_LEVELS) continue;
        // Skip a cloud off the screen.
        if (sy(c.bottom, c.z0) < 0 || sy(c.top, c.z0) > H) continue;
        if (c.clip !== clipped) {
          if (c.clip) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, clipTop, W, clipH);
            ctx.clip();
          } else ctx.restore();
          clipped = c.clip;
        }
        ctx.globalAlpha = c.edge < 0 ? footAlpha : c.edge > 0 ? topAlpha : 1;
        if (ctx.globalAlpha > 0) drawCloud(c, fog);
      }
      if (clipped) ctx.restore();
      ctx.globalAlpha = 1;
    },
  };
}
