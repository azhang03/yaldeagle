// The rings of light that run out from the temple: the gong at a fill slot and the soft ring at
// the deadline. A small pool of flat rings on the cloud floor. Each ring grows, fades, and goes.
import { Color, DoubleSide, Mesh, MeshBasicMaterial, RingGeometry, type Scene } from 'three';
import { TEMPLE_AT } from './layout';

export type RingKind = 'deadline' | 'gong';

export interface Rings {
  /** Starts a ring from the temple. */
  play(kind: RingKind): void;
  update(dt: number): void;
  dispose(): void;
}

interface Look {
  readonly color: Color;
  /** The radius at the start and at the end, in world units. */
  readonly from: number;
  readonly to: number;
  readonly seconds: number;
  readonly opacity: number;
  /** The inner edge of the band as a share of the radius. */
  readonly inner: number;
}

// Warm gold, with normal blending: an added light would vanish on the white cloud floor.
const LOOKS: Readonly<Record<RingKind, Look>> = {
  gong: { color: new Color('#f0a63a'), from: 3.2, to: 13, seconds: 1.8, opacity: 0.7, inner: 0.93 },
  deadline: {
    color: new Color('#f5b94f'),
    from: 3.6,
    to: 22,
    seconds: 3.4,
    opacity: 0.6,
    inner: 0.84,
  },
};

const POOL = 4;
/** Just above the top of the cloud floor, so the ring shows on it. */
const Y = 0.14;

interface Ring {
  mesh: Mesh;
  mat: MeshBasicMaterial;
  look: Look;
  t: number;
}

export function createRings(scene: Scene): Rings {
  // A band out to radius 1, flat on the floor: the mesh scales to the radius.
  const geos = new Map<number, RingGeometry>();
  for (const look of Object.values(LOOKS)) {
    if (geos.has(look.inner)) continue;
    const g = new RingGeometry(look.inner, 1, 128, 1);
    g.rotateX(-Math.PI / 2);
    geos.set(look.inner, g);
  }
  const geoOf = (look: Look): RingGeometry => geos.get(look.inner) ?? new RingGeometry();
  const rings: Ring[] = [];
  for (let i = 0; i < POOL; i++) {
    const mat = new MeshBasicMaterial({
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
      fog: false,
    });
    const mesh = new Mesh(geoOf(LOOKS.gong), mat);
    mesh.position.set(TEMPLE_AT.x, Y, TEMPLE_AT.z);
    mesh.visible = false;
    mesh.renderOrder = 2;
    scene.add(mesh);
    rings.push({ mesh, mat, look: LOOKS.gong, t: -1 });
  }

  return {
    play(kind) {
      // The oldest ring makes room when all run.
      let r = rings.find((x) => x.t < 0);
      if (!r) for (const x of rings) if (!r || x.t > r.t) r = x;
      if (!r) return;
      r.look = LOOKS[kind];
      r.t = 0;
      r.mat.color.copy(r.look.color);
      r.mesh.geometry = geoOf(r.look);
      r.mesh.visible = true;
    },
    update(dt) {
      for (const r of rings) {
        if (r.t < 0) continue;
        r.t += dt;
        const u = r.t / r.look.seconds;
        if (u >= 1) {
          r.t = -1;
          r.mesh.visible = false;
          continue;
        }
        const e = 1 - (1 - u) * (1 - u) * (1 - u);
        const radius = r.look.from + (r.look.to - r.look.from) * e;
        r.mesh.scale.set(radius, 1, radius);
        r.mat.opacity = r.look.opacity * Math.min(1, u * 8) * (1 - u) * (1 - u);
      }
    },
    dispose() {
      for (const r of rings) {
        scene.remove(r.mesh);
        r.mat.dispose();
      }
      for (const g of geos.values()) g.dispose();
    },
  };
}
