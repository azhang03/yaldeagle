// Compiles all shaders of a scene next to the page, so its first picture does not wait for them.
//
// compileAsync of Three.js does not know the shaders of the shadow map. Without this, each of them
// compiles in the first frame, and the page stands still.
import {
  BackSide,
  DoubleSide,
  FrontSide,
  MeshDepthMaterial,
  WebGLRenderTarget,
  type Camera,
  type Material,
  type Mesh,
  type Object3D,
  type Scene,
  type Side,
  type WebGLRenderer,
} from 'three';
import { runBetweenFrames, type Steps } from './steps';

/** The side that the shadow map draws for each side of a material (WebGLShadowMap in Three.js). */
const SHADOW_SIDE: Readonly<Record<Side, Side>> = {
  [FrontSide]: BackSide,
  [BackSide]: FrontSide,
  [DoubleSide]: DoubleSide,
};

/** A material with the same shader as the one that Three.js takes for the shadow of `look`. */
function shadowOf(look: Material): MeshDepthMaterial {
  const { map = null, alphaMap = null } = look as Partial<MeshDepthMaterial>;
  const side = look.shadowSide ?? SHADOW_SIDE[look.side];
  return new MeshDepthMaterial({ side, map, alphaMap, alphaTest: look.alphaTest });
}

/**
 * Starts the shaders of the shadows. For the time of one call, each model that casts a shadow has
 * the material of its shadow, and each other model has none. Nothing disposes these materials, so
 * the shaders of the hidden models stay until their first shadow.
 */
function compileShadows(renderer: WebGLRenderer, scene: Scene, camera: Camera): Promise<unknown> {
  const own: [Mesh, Mesh['material']][] = [];
  // The shadow map is a render target, and that changes the shader.
  const target = new WebGLRenderTarget(1, 1);
  try {
    scene.traverse((o) => {
      const mesh = o as Mesh;
      const look = mesh.material;
      if (!look) return;
      own.push([mesh, look]);
      mesh.material = mesh.castShadow
        ? (mesh.customDepthMaterial ?? [look].flat().map(shadowOf))
        : [];
    });
    renderer.setRenderTarget(target);
    return renderer.compileAsync(scene, camera);
  } finally {
    for (const [mesh, look] of own) mesh.material = look;
    renderer.setRenderTarget(null);
    target.dispose();
  }
}

/** The first use of a shader reads the list of its inputs. That takes time for each shader. */
function* readShaders(renderer: WebGLRenderer): Steps<void> {
  for (const program of renderer.info.programs ?? []) {
    program.getUniforms();
    yield;
  }
}

/** A hidden tab has no frames, so there the work just goes on. */
const nextFrame = (): Promise<unknown> =>
  new Promise((resolve) => {
    if (document.hidden) setTimeout(resolve);
    else requestAnimationFrame(resolve);
  });

/** How many models draw for the first time in one frame of the page. */
const MODELS_PER_FRAME = 4;

/**
 * The graphics card finishes a shader at its first draw, and all of them in one frame hold up the
 * other view. So this draws a few models in each frame of the page.
 */
async function drawInParts(renderer: WebGLRenderer, scene: Scene, camera: Camera): Promise<void> {
  const own: [Object3D, number][] = [];
  scene.traverseVisible((o) => {
    if ((o as Mesh).material) own.push([o, o.layers.mask]);
  });
  for (let i = 0; i < own.length; i += MODELS_PER_FRAME) {
    await nextFrame();
    for (const [o] of own) o.layers.mask = 0;
    for (const [o, mask] of own.slice(i, i + MODELS_PER_FRAME)) o.layers.mask = mask;
    try {
      renderer.render(scene, camera);
    } finally {
      for (const [o, mask] of own) o.layers.mask = mask;
    }
  }
}

/**
 * Compiles the shaders and then calls `draw` for the first picture. `gently`: another view runs, so
 * the first draws take more frames and do not hold it up.
 */
export async function compileScene(
  renderer: WebGLRenderer,
  scene: Scene,
  camera: Camera,
  draw: () => void,
  gently: boolean,
): Promise<void> {
  await Promise.all([
    renderer.compileAsync(scene, camera),
    // To start all of them in one frame would hold up the other view.
    nextFrame().then(() => compileShadows(renderer, scene, camera)),
  ]);
  await runBetweenFrames(readShaders(renderer));
  if (gently) await drawInParts(renderer, scene, camera);
  draw();
}
