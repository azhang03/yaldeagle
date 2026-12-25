// The place of the crash: the old firm with the YaldAir plane in it. It joins the broken rooms,
// the plane with its slide and engine, the departures board, the light, and the small motions.
import {
  BoxGeometry,
  Color,
  DoubleSide,
  type Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  type Object3D,
  PlaneGeometry,
  SpotLight,
} from 'three';
import { at, clamp01, deg, kit, smooth } from '../../lib/box-kit';
import type { BoxStage } from '../../lib/box-stage';
import type { Layout } from './layout';
import { beamMaterial, buildEngine, buildPlane, buildSlide, lightBeam } from './plane';
import { PAL, bake, between, paint, pool, poolMat, resetRandom, screenTex } from './wreck-kit';
import { buildRoom, engineSpot } from './wreck-room';

export interface Wreck {
  root: Group;
  /** Runs each frame: the lamp that flickers, the fan, the sparks, and the paper. */
  update(dt: number, t: number): void;
  /** The departures board. The face of `plane` is free for the texture of another module. */
  board: { root: Object3D; plane: Mesh<PlaneGeometry, MeshBasicMaterial>; w: number; h: number };
  /** A place on the cockpit window. +z points out of the glass. */
  windshield: Group;
  /** The red light of an alarm: 0 (off) to 1. */
  setAlarm(k: number): void;
}

const SPARKS = 9;

/** The board hangs from its top left corner. */
function buildBoard(L: Layout): Wreck['board'] {
  const { u, y, w, h } = L.board;
  const k = kit(paint, true);
  k.g.position.set(u, y, L.bounds.v0 + 0.13);
  k.g.rotation.z = deg(-7);
  const frame = '#3c424d';
  k.box([w + 0.14, h + 0.14, 0.08], [0, 0, -0.03], '#14181f');
  for (const s of [-1, 1]) {
    k.box([w + 0.16, 0.08, 0.13], [0, (s * (h + 0.08)) / 2, 0], frame);
    k.box([0.08, h + 0.07, 0.128], [(s * (w + 0.08)) / 2, 0, 0], frame);
  }
  const plane = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: '#10151f' }));
  plane.position.z = 0.025;
  k.g.add(plane);
  // The corner that broke: cracks run out of it, and a piece of the frame is gone.
  const x = w / 2;
  const b = -h / 2;
  k.box([0.3, 0.26, 0.03], [x - 0.08, b + 0.07, 0.04], '#0a0d13', [0, 0, 0.75]);
  k.beam([x - 0.2, b + 0.1, 0.034], [x - 0.52, b + 0.34, 0.034], 0.014, '#9fb0c4');
  k.beam([x - 0.52, b + 0.34, 0.034], [x - 0.56, b + 0.58, 0.034], 0.012, '#9fb0c4');
  k.beam([x - 0.1, b + 0.2, 0.034], [x - 0.2, b + 0.6, 0.034], 0.012, '#9fb0c4');
  k.beam([x - 0.3, b + 0.08, 0.034], [x - 0.74, b + 0.12, 0.034], 0.012, '#9fb0c4');
  // The bracket that holds, and the cable that hangs out of the free corner.
  k.box([0.2, 0.12, 0.05], [-x + 0.1, h / 2 + 0.13, -0.04], '#8a8f98');
  k.beam([x - 0.04, h / 2 + 0.05, -0.02], [x + 0.12, h / 2 - 0.25, 0.04], 0.03, PAL.black);
  k.beam([x + 0.12, h / 2 - 0.25, 0.04], [x + 0.1, h / 2 - 0.8, 0.04], 0.03, PAL.black);
  k.beam([x + 0.1, h / 2 - 0.8, 0.04], [x + 0.2, h / 2 - 1.0, 0.05], 0.03, PAL.black);
  k.box([0.06, 0.08, 0.06], [x + 0.22, h / 2 - 1.05, 0.05], '#c9a227', [0, 0, 0.4]);
  k.fuse();
  return { root: k.g, plane, w, h };
}

export function buildWreck(L: Layout): Wreck {
  resetRandom(L.name === 'wide' ? 11 : 23);
  const wide = L.name === 'wide';
  const root = bake(buildRoom(L));
  const plane = buildPlane(L);
  root.add(plane.root, buildSlide(plane.door, L.slideFoot));

  const engine = buildEngine();
  const [eu, ey, ev] = engineSpot(L);
  engine.root.position.set(eu, ey, ev);
  engine.root.rotation.set(0.12, wide ? -0.22 : -0.3, 0.2);
  root.add(engine.root);

  const board = buildBoard(L);
  root.add(board.root);

  // The light of the scene: the stage in the clearing, the beams of the landing lights, and the
  // lamps that still burn. Each one only adds light, so none of them is a real lamp.
  const [mu, mv] = L.still.michael;
  const [fu, fv] = L.still.freddy;
  const warm = poolMat('#ffcf8f', 0.34);
  const soft = poolMat('#ffb870', 0.2);
  const glow = kit(paint, false);
  const midU = (mu + fu) / 2;
  // Cool light under Peerless, so his black stands out. It lies below his ink.
  const [pu, pv] = L.still.peerless;
  glow.g.add(
    pool(pu, pv, wide ? 2.3 : 2.0, wide ? 1.7 : 1.6, poolMat('#a9c8ff', 0.3), 0.012),
    pool(midU, mv - 0.1, wide ? 4.6 : 3.7, wide ? 2.3 : 2.1, soft, 0.032),
    pool(mu, mv + 0.1, 1.35, 1.0, warm, 0.036),
    pool(fu, fv + 0.1, 1.35, 1.0, warm, 0.04),
    pool(plane.door.x, plane.door.z + 0.5, 0.9, 0.8, soft, 0.044),
  );
  if (wide)
    glow.g.add(
      pool(-6.7, -3.2, 1.5, 1.2, warm),
      pool(eu, ev + 0.9, 2.0, 1.1, poolMat('#7fc8ff', 0.34), 0.034),
      pool(-0.2, -4.6, 0.9, 0.7, warm),
    );
  else
    glow.g.add(
      pool(-2.2, -7.2, 1.2, 1.0, warm),
      pool(eu, ev + 0.9, 1.5, 1.0, poolMat('#7fc8ff', 0.34), 0.034),
      pool(0.4, 6.1, 1.6, 0.9, poolMat('#7fa8ff', 0.16)),
    );
  const [l0, l1, l2] = plane.lights;
  for (const [from, to, r, k] of [
    [l0, [mu - 0.25, mv + 0.1], 0.95, 0.24],
    [l1, [mu + 0.55, mv + 0.25], 0.8, 0.17],
    [l2, [fu, fv + 0.1], 1.05, 0.24],
  ] as const) {
    if (!from) continue;
    const beam = new Mesh(lightBeam(from, to, r, r * 0.72, k), beamMaterial);
    beam.renderOrder = 2;
    root.add(beam);
  }
  root.add(bake(glow.g));

  // The tube that flickers: it hangs from the back wall by one end.
  const tubeOn = new Color('#dff0ff');
  const tubeOff = new Color('#4b5665');
  const tubeMat = new MeshBasicMaterial({ color: tubeOn });
  const tubeAt: readonly [number, number, number] = wide
    ? [1.55, 1.85, L.bounds.v0 + 0.32]
    : [-2.95, 2.05, L.bounds.v0 + 0.4];
  const tube = kit(paint, false);
  tube.g.position.set(...tubeAt);
  tube.g.rotation.z = wide ? 0.62 : -0.5;
  tube.box([1.15, 0.05, 0.12], [0, 0.05, 0], '#8a8f98');
  const upEnd = wide ? 0.52 : -0.52;
  tube.beam([upEnd, 0.06, 0], [upEnd + (wide ? 0.35 : -0.35), 0.55, 0], 0.02, PAL.black);
  tube.fuse();
  const bulb = new Mesh(new BoxGeometry(1.05, 0.06, 0.07), tubeMat);
  tube.g.add(bulb);
  const tubePoolMat = poolMat('#9fd0ff', 0.22, true);
  root.add(tube.g, pool(tubeAt[0], tubeAt[2] + 0.75, 1.3, 0.8, tubePoolMat, 0.038));

  // The screen that still flickers.
  const screenMat = new MeshBasicMaterial({ map: screenTex('crash') });
  const screen = kit(paint, true);
  screen.box([1.0, 0.64, 0.05], [0, 0, 0], PAL.black);
  const face = new Mesh(new PlaneGeometry(0.92, 0.56), screenMat);
  face.position.z = 0.027;
  screen.g.add(face);
  screen.beam([-0.1, 0.28, 0.03], [0.28, -0.06, 0.03], 0.012, '#dfe8f2');
  screen.beam([0.05, 0.14, 0.031], [0.4, 0.2, 0.031], 0.01, '#dfe8f2');
  screen.fuse();
  if (wide) {
    screen.g.position.set(1.62, 1.12, -4.62);
    screen.g.rotation.set(-0.12, -0.3, -0.2);
  } else {
    screen.g.position.set(-0.55, 0.4, 6.35);
    screen.g.rotation.set(-0.5, 0.4, 0.16);
  }
  root.add(screen.g);

  // The alarm: a red lamp on the back wall, and its light on the floor.
  const alarmMat = new MeshBasicMaterial({ color: '#4a1d1d' });
  const alarmPool = poolMat('#ff3b30', 0, true);
  const alarmPools = pool(
    0,
    L.board.u > 3 ? 1.6 : 2.2,
    wide ? 8 : 3.9,
    wide ? 2.9 : 4.6,
    alarmPool,
    0.05,
  );
  alarmPools.visible = false;
  const alarmAt: readonly [number, number, number] = wide
    ? [7.55, 2.55, L.bounds.v0 + 0.08]
    : [0.42, 2.72, L.bounds.v0 + 0.08];
  const alarmLamp = new Mesh(new BoxGeometry(0.2, 0.16, 0.14), alarmMat);
  alarmLamp.position.set(...alarmAt);
  root.add(alarmLamp, alarmPools);
  let alarm = 0;
  const alarmDark = new Color('#4a1d1d');
  const alarmBright = new Color('#ff4a3d');

  // Sparks: small yellow boxes that fall from a broken cable, a few at a time.
  const sparkMesh = new InstancedMesh(
    new BoxGeometry(0.045, 0.045, 0.045),
    new MeshBasicMaterial({ color: '#ffe680' }),
    SPARKS,
  );
  sparkMesh.frustumCulled = false;
  sparkMesh.visible = false;
  root.add(sparkMesh);
  const sparks = Array.from({ length: SPARKS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }));
  const boardX = L.board.w / 2 + 0.22;
  const boardY = L.board.h / 2 - 1.05;
  const c7 = Math.cos(deg(-7));
  const s7 = Math.sin(deg(-7));
  const cable = [
    L.board.u + boardX * c7 - boardY * s7,
    L.board.y + boardX * s7 + boardY * c7,
    L.bounds.v0 + 0.24,
  ] as const;
  const wallCable = [L.bounds.u1 - 0.35, 1.9, plane.floorAt(L.plane.tail - 1.6).z + 1.2] as const;
  let sparkWait = 2.5;
  let sparkAge = 9;
  let fromBoard = false;
  const pose = new Matrix4();

  // One sheet of paper that comes down again and again.
  const sheetMat = new MeshLambertMaterial({ color: '#efece4', side: DoubleSide });
  const paper = new Mesh(new PlaneGeometry(0.26, 0.19), sheetMat);
  root.add(paper);
  // None of them is near Peerless, so no sheet lies on his ink.
  const paperSpots: readonly (readonly [number, number])[] = wide
    ? [
        [-4.9, -4.3],
        [4.3, 1.2],
        [-5.6, 2.9],
        [0.9, -3.6],
      ]
    : [
        [-1.8, -3.8],
        [2.9, 4.8],
        [-2.2, 4.9],
      ];
  let paperIndex = 0;
  let paperAge = 0;
  const FALL = 7;
  const paperRest = 5;

  let flickerWait = 1;
  let flicker = 0;

  return {
    root,
    board,
    windshield: plane.windshield,
    setAlarm(k) {
      alarm = clamp01(k);
      alarmPools.visible = alarm > 0;
      if (!alarm) alarmMat.color.copy(alarmDark);
    },
    update(dt, t) {
      engine.fan.rotation.z -= dt * 0.9;

      // The tube burns most of the time. Now and then it stutters.
      flickerWait -= dt;
      if (flickerWait <= 0) {
        flicker = between(0.35, 0.9);
        flickerWait = flicker + between(1.5, 5);
      }
      flicker = Math.max(0, flicker - dt);
      const lit = flicker > 0 ? 0.5 + 0.5 * Math.sin(flicker * 46) * Math.sin(flicker * 19) : 1;
      tubeMat.color.lerpColors(tubeOff, tubeOn, lit);
      tubePoolMat.opacity = 0.22 * lit;
      screenMat.color.setScalar(flicker > 0.15 ? 0.45 + 0.4 * lit : 0.9 + 0.1 * Math.sin(t * 7));

      if (alarm) {
        const beat = smooth(0.5 + 0.5 * Math.sin(t * 4.2));
        alarmMat.color.lerpColors(alarmDark, alarmBright, alarm * beat);
        alarmPool.opacity = alarm * (0.1 + 0.3 * beat);
      }

      sparkWait -= dt;
      if (sparkWait <= 0) {
        sparkWait = between(6, 12);
        sparkAge = 0;
        fromBoard = !fromBoard;
        const from = fromBoard ? cable : wallCable;
        for (const s of sparks) {
          [s.x, s.y, s.z] = from;
          s.vx = between(-0.7, 0.7);
          s.vy = between(0.1, 1.3);
          s.vz = between(0.1, 0.8);
        }
        sparkMesh.visible = true;
      }
      if (sparkMesh.visible) {
        sparkAge += dt;
        const size = clamp01((1.5 - sparkAge) / 0.6);
        sparks.forEach((s, i) => {
          s.vy -= 5 * dt;
          s.x += s.vx * dt;
          s.y += s.vy * dt;
          s.z += s.vz * dt;
          if (s.y < 0.03) {
            s.y = 0.03;
            s.vy *= -0.35;
            s.vx *= 0.6;
            s.vz *= 0.6;
          }
          pose.makeScale(size, size, size).setPosition(s.x, s.y, s.z);
          sparkMesh.setMatrixAt(i, pose);
        });
        sparkMesh.instanceMatrix.needsUpdate = true;
        if (size <= 0) sparkMesh.visible = false;
      }

      paperAge += dt;
      if (paperAge > FALL + paperRest) {
        paperAge = 0;
        paperIndex = (paperIndex + 1) % paperSpots.length;
      }
      const [pu, pv] = paperSpots[paperIndex] ?? [0, 0];
      const f = Math.min(1, paperAge / FALL);
      // It swings from side to side, and the swing dies at the floor.
      const swing = Math.sin(f * 21) * (1 - f) ** 0.5;
      const leave = clamp01((paperAge - FALL - paperRest + 0.6) / 0.6);
      paper.position.set(
        pu + swing * 0.45,
        0.045 + 3 * (1 - f),
        pv + Math.cos(f * 13) * 0.2 * (1 - f),
      );
      paper.rotation.set(-Math.PI / 2 + swing * 0.25, swing * -0.55, f * 2.4);
      paper.scale.setScalar(Math.min(1, paperAge * 2) * (1 - leave) + 1e-4);
    },
  };
}

const SPOT = 'crash-stage-light';
/**
 * The light of the crash: a dark room, and one wide spot on the clearing. A second call moves the
 * spot to the other floor plan.
 */
export function lightWreck(stage: BoxStage, L: Layout): void {
  const { scene, hemi, sun, ground } = stage;
  scene.background = new Color(PAL.night);
  ground.visible = false;
  hemi.color.set('#e9e6f2');
  hemi.groundColor.set('#3d3a55');
  hemi.intensity = 1.5;
  sun.color.set('#ffe2c0');
  sun.intensity = 1.0;
  const old = scene.getObjectByName(SPOT);
  const spot = old instanceof SpotLight ? old : new SpotLight('#ffdcae', 1.5, 0, 0.3, 1, 0);
  if (spot !== old) {
    spot.name = SPOT;
    scene.add(spot, spot.target);
  }
  const wide = L.name === 'wide';
  const v = L.still.michael[1] - (wide ? 0.9 : 0.8);
  spot.position.copy(at(0, v + 9, 15));
  spot.target.position.copy(at(0, v, 0.6));
  spot.angle = wide ? 0.34 : 0.3;
}
