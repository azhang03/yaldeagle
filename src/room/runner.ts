import { PerspectiveCamera, Vector3 } from 'three';
import { ROOM_AZIMUTH } from '../lib/room';
import { cameraPosition, CLOSE } from '../lib/view';
import { createLitScene, type Foreground } from '../stage/stage';
import { createCrossingClock, CROSSING_MS, type Crossing } from './crossings';
import { buildSkeleton } from './skeleton';

interface Lane extends Foreground {
  place(pass: Crossing, now: number, aspect: number): void;
}

// A low view of the runner keeps its face clear without moving the room or its hit targets.
function createLane(): Lane {
  const scene = createLitScene(1024);
  const camera = new PerspectiveCamera(28);
  const { root, pose } = buildSkeleton();
  root.rotation.y = ROOM_AZIMUTH;
  scene.add(root);
  const right = new Vector3(Math.cos(ROOM_AZIMUTH), 0, -Math.sin(ROOM_AZIMUTH));
  let distance = 0;

  function fit(aspect: number): void {
    // Keep room for a full stride on a narrow screen. Feet are in the lower quarter.
    const halfHeight = Math.max(3.6, 2 / aspect);
    const target = { x: 0, y: 0.57 * halfHeight, z: 0 };
    const p = cameraPosition({
      target,
      halfHeight,
      azimuth: ROOM_AZIMUTH,
      elevation: CLOSE.elevation,
      fov: camera.fov,
    });
    camera.position.set(p.x, p.y, p.z);
    camera.lookAt(0, target.y, 0);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    // Project a unit at the feet. Leave room off screen for the hands and the shadow.
    const halfWidth = 1 / right.clone().project(camera).x;
    distance = 2 * (halfWidth + 1.55);
  }

  function place(pass: Crossing, now: number, aspect: number): void {
    if (distance === 0 || camera.aspect !== aspect) fit(aspect);
    const progress = (now - pass.start) / CROSSING_MS;
    root.scale.x = pass.direction;
    root.position.copy(right).multiplyScalar(pass.direction * (progress - 0.5) * distance);
    const strides = Math.max(3.5, distance / 2.45);
    pose((progress * strides) % 1, progress, camera);
  }
  return { scene, camera, place };
}

/** Only build the second scene if the visitor catches a crossing. */
export function createRunner(): (now: number, aspect: number) => Foreground | null {
  const clock = createCrossingClock();
  let lane: Lane | undefined;
  return (now: number, aspect: number) => {
    const pass = clock(now);
    if (!pass) return null;
    lane ??= createLane();
    lane.place(pass, now, aspect);
    return lane;
  };
}
