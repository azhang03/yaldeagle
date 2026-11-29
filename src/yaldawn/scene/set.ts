// The set of the sky: the temple of Apollo with the sun on its gable, the omphalos, the hearth
// with its flame, the treasury, the stele of Delphi, and the plinths of the figures. The boxes
// come from set-specs.ts. The still boxes of each landmark merge into one mesh for each color,
// so the draw count stays low. A landmark can be tapped, so each one has a quiet gold glint
// that pulses slowly, and the mouse on it lifts it a little. The cloud floor is in clouds.ts,
// the sky in heavens.ts.
import {
  BoxGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  type BufferGeometry,
  Euler,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BoxSpec } from './cast/spec';
import {
  HEARTH_AT,
  OMPHALOS_AT,
  PYTHIA_AT,
  STELE_AT,
  TEMPLE_AT,
  TREASURY_AT,
  type Spot,
} from './layout';
import { rimPaint } from './rim';
import {
  ALTAR_BLOCK,
  GLINT,
  GOLD,
  HEARTH_COALS,
  MARBLE,
  MARBLE_2,
  OMPHALOS_TOP,
  PLINTH_TOP,
  SET_SPECS,
  STELE_SLAB,
  TEMPLE_FLOOR,
  TEMPLE_SUN,
  altar,
} from './set-specs';

/** The landmarks that a visitor can tap, beside the figures. */
export type LandmarkId = 'hearth' | 'treasury' | 'stele';
export const LANDMARKS: readonly LandmarkId[] = ['hearth', 'treasury', 'stele'];

/** A place for a figure: the plinth, and a pivot on top that holds the figure and turns it. */
export interface Slot {
  readonly root: Group;
  /** The figure's group goes here. The view turns the pivot toward the visitor. */
  readonly pivot: Group;
  dispose(): void;
}

export type PlinthKind = 'round' | 'altar' | 'none';

export interface SkySet {
  readonly root: Group;
  readonly landmarks: Readonly<Record<LandmarkId, Group>>;
  /** On top of the omphalos: the eagle stands here. */
  readonly eagleBase: Group;
  /** On the temple floor: the Pythia stands here. */
  readonly pythiaBase: Group;
  /** The hearth's flame, eased on and off. */
  setFlame(on: boolean): void;
  /** The landmark under the mouse (it lifts a little and its glint shines), or none. */
  setHot(id: LandmarkId | null): void;
  update(dt: number, t: number): void;
  /** A plinth for a figure. `ring` is the color of the band on a round plinth. */
  makeSlot(kind: PlinthKind, radius: number, ring?: string): Slot;
  dispose(): void;
}

const tmpM = new Matrix4();
const tmpQ = new Quaternion();
const tmpE = new Euler();
const tmpP = new Vector3();
const tmpS = new Vector3();

/** Carved words: dark letters with a light lower edge, on marble. */
function carved(lines: readonly string[], w: number, h: number, bg: string): CanvasTexture {
  return wordTexture(
    lines,
    w,
    h,
    (g, line, x, y, px) => {
      g.fillStyle = 'rgba(255, 255, 255, 0.85)';
      g.fillText(line, x, y + px * 0.06);
      g.fillStyle = '#7d705f';
      g.fillText(line, x, y);
    },
    bg,
  );
}

/** The same words in soft gold on a clear ground: the glow over the carved words. */
function glowing(lines: readonly string[], w: number, h: number): CanvasTexture {
  return wordTexture(lines, w, h, (g, line, x, y, px) => {
    g.shadowColor = 'rgba(255, 200, 90, 0.9)';
    g.shadowBlur = px * 0.25;
    g.fillStyle = '#ffd36b';
    g.fillText(line, x, y);
  });
}

/**
 * Lines of words, centered, at the largest size at which each line fits 80% of the width.
 * `draw` writes one line. No `bg`: a clear ground.
 */
function wordTexture(
  lines: readonly string[],
  w: number,
  h: number,
  draw: (g: CanvasRenderingContext2D, line: string, x: number, y: number, px: number) => void,
  bg?: string,
): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) {
    if (bg) {
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
    }
    const font = (px: number): string =>
      `600 ${px}px 'Palatino Linotype', Palatino, Georgia, serif`;
    let px = h / (lines.length + 1);
    g.font = font(px);
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    if (widest > w * 0.8) px *= (w * 0.8) / widest;
    g.font = font(px);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [i, line] of lines.entries())
      draw(g, line, w / 2, (h * (i + 1)) / (lines.length + 1), px);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The glint's slow pulse: one breath in this many seconds. */
const GLINT_S = 3.6;
/** The glint's dim and bright gold. The bright gold stays under the glow of a figure. */
const GLINT_DIM = new Color('#b08a3e');
const GLINT_BRIGHT = new Color('#ffd979');
/** The hover lift: the landmark grows by this share. */
const HOVER_GROW = 0.035;

export function buildSet(): SkySet {
  const paint = rimPaint();
  const root = new Group();
  root.name = 'sky-set';
  const geos: BufferGeometry[] = [];
  const extraMats: Material[] = [];
  const textures: CanvasTexture[] = [];

  function placed(s: Spot, y = 0): Group {
    const g = new Group();
    g.position.set(s.x, y, s.z);
    g.rotation.y = s.face;
    root.add(g);
    return g;
  }

  /** Merges the boxes of one landmark into one mesh for each color. `skip` ids stay out. */
  function addBoxes(
    parent: Object3D,
    boxes: readonly BoxSpec[],
    skip: readonly string[] = [],
  ): void {
    const byColor = new Map<string, BufferGeometry[]>();
    for (const b of boxes) {
      if (b.id && skip.includes(b.id)) continue;
      const geo = new BoxGeometry(1, 1, 1);
      tmpQ.setFromEuler(tmpE.set(...(b.rot ?? [0, 0, 0])));
      geo.applyMatrix4(tmpM.compose(tmpP.set(...b.pos), tmpQ, tmpS.set(...b.size)));
      const list = byColor.get(b.color) ?? [];
      list.push(geo);
      byColor.set(b.color, list);
    }
    for (const [color, list] of byColor) {
      const geo = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!geo) continue;
      geos.push(geo);
      const m = new Mesh(geo, paint(color));
      m.castShadow = true;
      m.receiveShadow = true;
      parent.add(m);
    }
  }

  /** One box with words on its front face (+z). */
  function wordBox(parent: Object3D, b: BoxSpec, words: CanvasTexture): Mesh {
    const geo = new BoxGeometry(...b.size);
    geos.push(geo);
    const face = paint(b.color, words);
    const plain = paint(b.color);
    const m = new Mesh(geo, [plain, plain, plain, plain, face, plain]);
    m.position.set(...b.pos);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  // The temple, with Apollo's sun on the top step of the gable.
  const temple = placed(TEMPLE_AT);
  addBoxes(temple, SET_SPECS.temple);
  {
    const sun = new Group();
    sun.position.set(...TEMPLE_SUN);
    temple.add(sun);
    const discGeo = new CylinderGeometry(0.4, 0.4, 0.12, 12);
    geos.push(discGeo);
    const disc = new Mesh(discGeo, paint(GOLD));
    disc.rotation.x = Math.PI / 2;
    disc.castShadow = true;
    sun.add(disc);
    const rays: BufferGeometry[] = [];
    for (let k = -2; k <= 2; k++) {
      const a = (k / 8) * Math.PI * 2;
      const geo = new BoxGeometry(1, 1, 1);
      tmpQ.setFromEuler(tmpE.set(0, 0, -a));
      tmpP.set(Math.sin(a) * 0.62, Math.cos(a) * 0.62, 0);
      geo.applyMatrix4(tmpM.compose(tmpP, tmpQ, tmpS.set(0.09, 0.22, 0.07)));
      rays.push(geo);
    }
    const rayGeo = mergeGeometries(rays, false);
    for (const g of rays) g.dispose();
    if (rayGeo) {
      geos.push(rayGeo);
      const r = new Mesh(rayGeo, paint(GOLD));
      r.castShadow = true;
      sun.add(r);
    }
    // A short post holds the disc on the roof.
    const post = new Mesh(new BoxGeometry(0.12, 0.3, 0.12), paint(GOLD));
    geos.push(post.geometry);
    post.position.y = -0.45;
    sun.add(post);
  }
  const pythiaBase = new Group();
  pythiaBase.position.set(PYTHIA_AT.x - TEMPLE_AT.x, TEMPLE_FLOOR, PYTHIA_AT.z - TEMPLE_AT.z);
  temple.add(pythiaBase);

  // The omphalos, with the eagle on top.
  const omphalos = placed(OMPHALOS_AT);
  addBoxes(omphalos, SET_SPECS.omphalos);
  const eagleBase = new Group();
  eagleBase.position.y = OMPHALOS_TOP;
  omphalos.add(eagleBase);

  /**
   * The glint of each landmark, with its own material, so each pulses on its own beat: a gold
   * band (`mat` color) or the glow over the stele's words (`mat` opacity).
   */
  const glints: {
    id: LandmarkId;
    group: Group;
    mat: MeshBasicMaterial;
    words: boolean;
    beat: number;
    hover: number;
  }[] = [];
  /** Builds the GLINT boxes of a landmark as one mesh with a gold material of its own. */
  function addGlint(id: LandmarkId, group: Group, boxes: readonly BoxSpec[], beat: number): void {
    const parts: BufferGeometry[] = [];
    for (const b of boxes) {
      if (b.id !== GLINT) continue;
      const geo = new BoxGeometry(1, 1, 1);
      tmpQ.setFromEuler(tmpE.set(...(b.rot ?? [0, 0, 0])));
      geo.applyMatrix4(tmpM.compose(tmpP.set(...b.pos), tmpQ, tmpS.set(...b.size)));
      parts.push(geo);
    }
    const geo = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    if (!geo) return;
    geos.push(geo);
    const mat = new MeshBasicMaterial({ color: GLINT_DIM });
    extraMats.push(mat);
    group.add(new Mesh(geo, mat));
    glints.push({ id, group, mat, words: false, beat, hover: 0 });
  }

  // The hearth and its flame.
  const hearth = placed(HEARTH_AT);
  addBoxes(hearth, SET_SPECS.hearth, [GLINT]);
  addGlint('hearth', hearth, SET_SPECS.hearth, 0);
  const flame = new Group();
  flame.position.y = HEARTH_COALS + 0.12;
  hearth.add(flame);
  const flameParts = (
    [
      ['#ff7a1f', 0.34, 0.34, 0],
      ['#ffb627', 0.22, 0.42, 0.7],
      ['#fff1a8', 0.11, 0.5, 1.4],
    ] as const
  ).map(([color, w, h, turn]) => {
    const mat = new MeshBasicMaterial({ color });
    extraMats.push(mat);
    const geo = new BoxGeometry(w, h, w);
    geos.push(geo);
    const m = new Mesh(geo, mat);
    m.position.y = h / 2;
    m.rotation.y = turn + Math.PI / 4;
    flame.add(m);
    return { m };
  });
  let flameOn = true;
  let flameK = 1;

  // The treasury.
  const treasury = placed(TREASURY_AT);
  addBoxes(treasury, SET_SPECS.treasury, [GLINT]);
  addGlint('treasury', treasury, SET_SPECS.treasury, 1.2);

  // The stele of Delphi, with the words "know yourself". A glow in gold over the carved words
  // pulses slowly.
  const stele = placed(STELE_AT);
  addBoxes(stele, SET_SPECS.stele, [STELE_SLAB]);
  const steleLines = ['ΓΝΩΘΙ', 'ΣΑΥΤΟΝ'];
  const steleWords = carved(steleLines, 256, 512, MARBLE);
  const steleGlow = glowing(steleLines, 256, 512);
  textures.push(steleWords, steleGlow);
  const slab = SET_SPECS.stele.find((b) => b.id === STELE_SLAB);
  if (slab) {
    wordBox(stele, slab, steleWords);
    const geo = new PlaneGeometry(slab.size[0], slab.size[1]);
    geos.push(geo);
    const mat = new MeshBasicMaterial({
      map: steleGlow,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    extraMats.push(mat);
    const glow = new Mesh(geo, mat);
    // A little in front of the slab's face, so the two never share a plane.
    glow.position.set(slab.pos[0], slab.pos[1], slab.pos[2] + slab.size[2] / 2 + 0.008);
    stele.add(glow);
    glints.push({ id: 'stele', group: stele, mat, words: true, beat: 2.4, hover: 0 });
  }
  let hot: LandmarkId | null = null;

  // The words of the unknown god's plinth, made once and shared.
  let altarWords: CanvasTexture | null = null;

  return {
    root,
    landmarks: { hearth, treasury, stele },
    eagleBase,
    pythiaBase,
    setFlame(on) {
      flameOn = on;
    },
    setHot(id) {
      hot = id;
    },
    update(dt, t) {
      flameK += ((flameOn ? 1 : 0) - flameK) * Math.min(1, dt * 3);
      flame.visible = flameK > 0.02;
      for (let i = 0; i < flameParts.length; i++) {
        const m = flameParts[i]!.m;
        const f = 1 + Math.sin(t * (9 + i * 3) + i) * 0.12 + Math.sin(t * 23 + i * 2) * 0.05;
        m.scale.set(flameK * (1 - (f - 1) * 0.5), flameK * f, flameK * (1 - (f - 1) * 0.5));
        m.rotation.y += dt * (0.8 + i * 0.6);
      }
      // The glints breathe slowly; the mouse on a landmark makes its glint shine and lifts it.
      const ease = 1 - Math.exp(-dt * 12);
      for (const g of glints) {
        g.hover += ((hot === g.id ? 1 : 0) - g.hover) * ease;
        const k = 0.5 - 0.5 * Math.cos(((t + g.beat) * Math.PI * 2) / GLINT_S);
        const s = Math.max(0.7 * k, g.hover);
        if (g.words) g.mat.opacity = 0.1 + 0.75 * s;
        else g.mat.color.lerpColors(GLINT_DIM, GLINT_BRIGHT, s);
        g.group.scale.setScalar(1 + HOVER_GROW * g.hover);
      }
    },
    makeSlot(kind, radius, ring = GOLD) {
      const slotRoot = new Group();
      const pivot = new Group();
      const own: BufferGeometry[] = [];
      if (kind === 'round') {
        const body = new CylinderGeometry(radius * 0.94, radius, PLINTH_TOP + 0.05, 8);
        const band = new CylinderGeometry(radius + 0.05, radius + 0.05, 0.07, 8);
        own.push(body, band);
        const b = new Mesh(body, paint(MARBLE));
        b.position.y = (PLINTH_TOP - 0.05) / 2;
        const r = new Mesh(band, paint(ring));
        r.position.y = 0.1;
        for (const m of [b, r]) {
          m.castShadow = true;
          m.receiveShadow = true;
          slotRoot.add(m);
        }
      } else if (kind === 'altar') {
        altarWords ??= carved(['ΑΓΝΩΣΤΩ ΘΕΩ'], 512, 128, MARBLE_2);
        const block = altar(radius * 1.8).find((b) => b.id === ALTAR_BLOCK);
        if (block) own.push(wordBox(slotRoot, block, altarWords).geometry);
      }
      pivot.position.y = kind === 'none' ? 0 : PLINTH_TOP;
      slotRoot.add(pivot);
      return {
        root: slotRoot,
        pivot,
        dispose() {
          slotRoot.removeFromParent();
          for (const g of own) {
            g.dispose();
            const i = geos.indexOf(g);
            if (i >= 0) geos.splice(i, 1);
          }
        },
      };
    },
    dispose() {
      root.removeFromParent();
      for (const g of geos) g.dispose();
      for (const m of extraMats) m.dispose();
      for (const t of textures) t.dispose();
      altarWords?.dispose();
      paint.dispose();
    },
  };
}
