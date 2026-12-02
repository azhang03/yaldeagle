import {
  BoxGeometry,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { describe, expect, it } from 'vitest';
import { fuseSiblings, mergeParts } from './fuse';
import { sameSoup, soup } from './test-soup';

const unit = new BoxGeometry(1, 1, 1);

function boxMesh(
  material: MeshLambertMaterial | MeshBasicMaterial,
  position: [number, number, number],
): Mesh {
  const m = new Mesh(unit, material);
  m.position.set(...position);
  m.scale.set(0.3, 0.5, 0.7);
  m.rotation.set(0.2, 0.4, 0.1);
  m.castShadow = true;
  return m;
}

describe('mergeParts', () => {
  const a = new Matrix4().compose(
    new Vector3(1, 2, 3),
    new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.7),
    new Vector3(0.5, 2, 3),
  );
  const b = new Matrix4().compose(
    new Vector3(-1, 0, 0.5),
    new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.3),
    new Vector3(1, 0.2, 4),
  );

  it('gives the vertices and indices of both boxes, with unit normals', () => {
    const g = mergeParts([
      { geometry: unit, matrix: a },
      { geometry: unit, matrix: b },
    ]);
    expect(g.getAttribute('position').count).toBe(48);
    expect(g.index?.count).toBe(72);
    expect(g.getAttribute('uv').count).toBe(48);
    expect(g.getAttribute('color')).toBeUndefined();
    const n = g.getAttribute('normal');
    const v = new Vector3();
    for (let i = 0; i < n.count; i++)
      expect(v.fromBufferAttribute(n, i).length()).toBeCloseTo(1, 6);
  });

  it('puts the color of each part on each of its vertices', () => {
    const red = new Color('#d9443a');
    const blue = new Color('#2a6fdb');
    const g = mergeParts(
      [
        { geometry: unit, matrix: a, color: red },
        { geometry: unit, matrix: b, color: blue },
      ],
      true,
    );
    expect(g.getAttribute('uv')).toBeUndefined();
    const c = g.getAttribute('color');
    expect(c.count).toBe(48);
    for (let i = 0; i < 48; i++) {
      const want = i < 24 ? red : blue;
      expect([c.getX(i), c.getY(i), c.getZ(i)]).toEqual([
        Math.fround(want.r),
        Math.fround(want.g),
        Math.fround(want.b),
      ]);
    }
  });
});

describe('fuseSiblings', () => {
  it('merges the plain boxes into one mesh and leaves the others', () => {
    const solid = new MeshLambertMaterial({ vertexColors: true });
    const make = () => {
      const red = new MeshLambertMaterial({ color: '#d9443a' });
      const blue = new MeshLambertMaterial({ color: '#2a6fdb' });
      const glass = new MeshLambertMaterial({ color: '#aaddff', transparent: true, opacity: 0.5 });
      const g = new Group();
      g.position.set(0.5, 0.2, -1);
      g.rotation.y = 0.8;
      const plainBoxes = [
        boxMesh(red, [0, 0, 0]),
        boxMesh(blue, [1, 0, 0]),
        boxMesh(red, [0, 1, 0]),
      ];
      const hidden = boxMesh(red, [2, 0, 0]);
      hidden.visible = false;
      const noShadow = boxMesh(blue, [0, 2, 0]);
      noShadow.castShadow = false;
      const others = [boxMesh(glass, [0, 0, 1]), hidden, noShadow];
      g.add(...plainBoxes, ...others);
      return { g, plain: new Set([red, blue]), plainBoxes, others };
    };
    const ref = make();
    const { g, plain, plainBoxes, others } = make();
    const out = fuseSiblings([...plainBoxes, ...others], (m) =>
      m instanceof MeshLambertMaterial && plain.has(m) ? solid : null,
    );
    expect(out).toHaveLength(1);
    const [fused] = out;
    expect(fused?.material).toBe(solid);
    expect(fused?.castShadow).toBe(true);
    expect(fused?.userData.fused).toBe(true);
    expect(g.children).toHaveLength(4);
    expect(g.children).toContain(fused);
    for (const m of others) expect(m.parent).toBe(g);
    for (const m of plainBoxes) expect(m.parent).toBeNull();
    expect(sameSoup(soup(ref.g), soup(g))).toBe(true);
  });

  it('merges boxes with one opaque material that is not plain under that material', () => {
    const lit = new MeshBasicMaterial({ color: '#ffcc00' });
    const make = (): Group => {
      const g = new Group();
      g.add(boxMesh(lit, [0, 0, 0]), boxMesh(lit, [1, 0.5, 0]));
      return g;
    };
    const ref = make();
    const g = make();
    const out = fuseSiblings(
      g.children.filter((o): o is Mesh => o instanceof Mesh),
      () => null,
    );
    expect(out).toHaveLength(1);
    expect(out[0]?.material).toBe(lit);
    expect(g.children).toEqual(out);
    expect(sameSoup(soup(ref), soup(g))).toBe(true);
  });
});

describe('sameSoup', () => {
  /** One box with a turn and a non-uniform scale, on its own geometry. */
  const turnedBox = (geometry: BoxGeometry): Mesh => {
    const m = new Mesh(geometry, new MeshLambertMaterial({ color: '#d9443a' }));
    m.scale.set(0.3, 0.5, 0.7);
    m.rotation.set(0.2, 0.4, 0.1);
    return m;
  };

  it('sees a wrong normal', () => {
    const geometry = new BoxGeometry(1, 1, 1);
    const normal = geometry.getAttribute('normal');
    normal.setXYZ(0, normal.getY(0), normal.getX(0), normal.getZ(0));
    expect(sameSoup(soup(turnedBox(new BoxGeometry(1, 1, 1))), soup(turnedBox(geometry)))).toBe(
      false,
    );
  });

  it('sees a flipped winding', () => {
    const geometry = new BoxGeometry(1, 1, 1);
    const index = geometry.index;
    if (!index) throw new Error('A box geometry has an index.');
    const a = index.getX(1);
    index.setX(1, index.getX(2));
    index.setX(2, a);
    expect(sameSoup(soup(turnedBox(new BoxGeometry(1, 1, 1))), soup(turnedBox(geometry)))).toBe(
      false,
    );
  });
});
