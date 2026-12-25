// The printed words of the dead staff: one texture and one mesh for all of them.
import { Color, Mesh, MeshLambertMaterial, type Object3D, PlaneGeometry } from 'three';
import { type Vec3, deg, texture } from '../../lib/box-kit';
import { mergeParts } from '../../lib/fuse';
import type { BufferGeometry } from 'three';
import { deadGrey, goesAway } from './dead-kit';

export type Word = 'odds' | 'fills' | 'demo' | 'overdue';

const W = 1024;
const H = 256;
interface Print {
  text: string;
  /** The place in the texture: x, y, width, height. */
  at: readonly [number, number, number, number];
  fg: string;
  bg: string;
}
const PRINTS: Record<Word, Print> = {
  odds: { text: '1 in 11,000,000', at: [0, 0, 1024, 144], fg: '#000000', bg: '#ffffff' },
  fills: { text: 'FILLS', at: [0, 148, 336, 108], fg: '#ffffff', bg: '#3a2c1c' },
  demo: { text: 'DEMO', at: [340, 148, 336, 108], fg: '#ffffff', bg: '#5a4a3a' },
  overdue: { text: 'OVERDUE', at: [680, 148, 344, 108], fg: '#000000', bg: '#ffffff' },
};

function sheet(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  if (!x) return c;
  const css = (hex: string): string => `#${deadGrey(hex).getHexString()}`;
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  for (const {
    text,
    at: [l, t, w, h],
    fg,
    bg,
  } of Object.values(PRINTS)) {
    x.fillStyle = css(bg);
    x.fillRect(l, t, w, h);
    x.fillStyle = css(fg);
    let px = h * 0.82;
    x.font = `900 ${px}px system-ui, sans-serif`;
    const wide = x.measureText(text).width;
    if (wide > w * 0.94) px *= (w * 0.94) / wide;
    x.font = `900 ${px}px system-ui, sans-serif`;
    x.fillText(text, l + w / 2, t + h * 0.53);
  }
  return c;
}

/** Sets the uv of a grid geometry to the place of a word. */
function aim(g: BufferGeometry, word: Word): void {
  const [l, t, w, h] = PRINTS[word].at;
  const uv = g.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    uv.setXY(i, (l + 2 + uv.getX(i) * (w - 4)) / W, 1 - (t + 2 + (1 - uv.getY(i)) * (h - 4)) / H);
  }
}

export interface DeadText {
  /** A word on a flat label that faces +z. */
  word(word: Word, w: number, h: number, p: Vec3, parent: Object3D, r?: Vec3): void;
  /**
   * The paper strip: it follows a path of [x, y, z], and its width goes along z. The words fill the
   * last part of the path, from the point `from` on.
   */
  strip(path: readonly Vec3[], from: number, width: number, parent: Object3D): void;
  merge(space: Object3D): Mesh;
}

export function deadText(): DeadText {
  const all: { geometry: BufferGeometry; node: Object3D }[] = [];
  const put = (geometry: BufferGeometry, parent: Object3D): Object3D => {
    const node = new Mesh(geometry);
    parent.add(node);
    all.push({ geometry, node });
    return node;
  };
  return {
    word(word, w, h, p, parent, r) {
      const g = new PlaneGeometry(w, h);
      aim(g, word);
      const node = put(g, parent);
      node.position.set(...p);
      if (r) node.rotation.set(deg(r[0]), deg(r[1]), deg(r[2]));
    },
    strip(path, from, width, parent) {
      const n = path.length - 1;
      const g = new PlaneGeometry(1, 1, n, 1);
      const run = [0];
      for (let i = 1; i <= n; i++) {
        const a = path[i - 1];
        const b = path[i];
        if (a && b) run.push((run[i - 1] ?? 0) + Math.hypot(b[0] - a[0], b[1] - a[1]));
      }
      const start = run[from] ?? 0;
      const length = (run[n] ?? 1) - start;
      const pos = g.getAttribute('position');
      const uv = g.getAttribute('uv');
      for (let row = 0; row < 2; row++) {
        for (let i = 0; i <= n; i++) {
          const at = row * (n + 1) + i;
          const q = path[i] ?? [0, 0, 0];
          pos.setXYZ(at, q[0], q[1], q[2] + (row ? width / 2 : -width / 2));
          // Before the words, the strip shows the blank left edge.
          uv.setX(at, Math.max(0, ((run[i] ?? 0) - start) / length));
        }
      }
      g.computeVertexNormals();
      aim(g, 'odds');
      put(g, parent);
    },
    merge(space) {
      space.updateWorldMatrix(true, true);
      const inverse = space.matrixWorld.clone().invert();
      const parts = all.map(({ geometry, node }) => ({
        geometry,
        matrix: inverse.clone().multiply(node.matrixWorld),
      }));
      for (const { node } of all) node.removeFromParent();
      return new Mesh(
        mergeParts(parts),
        goesAway(new MeshLambertMaterial({ color: new Color('#ffffff'), map: texture(sheet()) })),
      );
    },
  };
}
