// The set of the sky: the temple of Apollo with the sun on its gable, the omphalos, the hearth
// with its flame, the treasury, the stele of Delphi, and the plinths of the figures. The boxes
// come from set-specs.ts. The still boxes of each landmark merge into one mesh for each color,
// so the draw count stays low. The cloud floor is in clouds.ts, the sky in heavens.ts.
import {
  BoxGeometry,
  CanvasTexture,
  CylinderGeometry,
  type BufferGeometry,
  Euler,
  Group,
  type Material,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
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
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d');
  if (g) {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    // The largest size at which each line fits 80% of the width.
    const font = (px: number): string =>
      `600 ${px}px 'Palatino Linotype', Palatino, Georgia, serif`;
    let px = h / (lines.length + 1);
    g.font = font(px);
    const widest = Math.max(...lines.map((l) => g.measureText(l).width));
    if (widest > w * 0.8) px *= (w * 0.8) / widest;
    g.font = font(px);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    for (const [i, line] of lines.entries()) {
      const y = (h * (i + 1)) / (lines.length + 1);
      g.fillStyle = 'rgba(255, 255, 255, 0.85)';
      g.fillText(line, w / 2, y + px * 0.06);
      g.fillStyle = '#7d705f';
      g.fillText(line, w / 2, y);
    }
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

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

  // The hearth and its flame.
  const hearth = placed(HEARTH_AT);
  addBoxes(hearth, SET_SPECS.hearth);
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
  addBoxes(treasury, SET_SPECS.treasury);

  // The stele of Delphi, with the words "know yourself".
  const stele = placed(STELE_AT);
  addBoxes(stele, SET_SPECS.stele, [STELE_SLAB]);
  const steleWords = carved(['ΓΝΩΘΙ', 'ΣΑΥΤΟΝ'], 256, 512, MARBLE);
  textures.push(steleWords);
  const slab = SET_SPECS.stele.find((b) => b.id === STELE_SLAB);
  if (slab) wordBox(stele, slab, steleWords);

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
    update(dt, t) {
      flameK += ((flameOn ? 1 : 0) - flameK) * Math.min(1, dt * 3);
      flame.visible = flameK > 0.02;
      for (let i = 0; i < flameParts.length; i++) {
        const m = flameParts[i]!.m;
        const f = 1 + Math.sin(t * (9 + i * 3) + i) * 0.12 + Math.sin(t * 23 + i * 2) * 0.05;
        m.scale.set(flameK * (1 - (f - 1) * 0.5), flameK * f, flameK * (1 - (f - 1) * 0.5));
        m.rotation.y += dt * (0.8 + i * 0.6);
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
