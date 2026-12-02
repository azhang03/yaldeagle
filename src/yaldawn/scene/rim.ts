// The warm edge light of the sky: Lambert materials with one extra term. Side faces that turn
// toward the sun, and side faces seen at a low angle, get a little of the rim color. Top faces
// get none, so the cloud floor stays white. The clouds and the set share these materials.
import {
  Color,
  type Material,
  MeshLambertMaterial,
  type PerspectiveCamera,
  type Texture,
  Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import type { Paint } from '../../yaldaq/scene/kit';
import type { Look } from './light';

const uniforms = {
  uRim: { value: new Color() },
  uSunView: { value: new Vector3(0, 1, 0) },
  uUpView: { value: new Vector3(0, 1, 0) },
};

function patch(shader: WebGLProgramParametersWithUniforms): void {
  Object.assign(shader.uniforms, uniforms);
  shader.fragmentShader = shader.fragmentShader
    .replace(
      'void main() {',
      'uniform vec3 uRim;\nuniform vec3 uSunView;\nuniform vec3 uUpView;\nvoid main() {',
    )
    .replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
  {
    float side = 1.0 - abs(dot(normal, uUpView));
    float grazing = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.0);
    float toSun = max(dot(normal, uSunView), 0.0);
    totalEmissiveRadiance += uRim * side * (0.25 * grazing + toSun * (0.35 + 0.65 * grazing));
  }`,
    );
}

/** A Lambert material with the rim term. */
export function rimMaterial(
  color: string | Color,
  map: Texture | null = null,
): MeshLambertMaterial {
  const m = new MeshLambertMaterial({ color, map });
  m.onBeforeCompile = patch;
  m.customProgramCacheKey = () => 'yd-rim';
  return m;
}

/** A painter for the firm's box kit that makes rim materials, one for each color. */
export function rimPaint(): Paint & { dispose(): void } {
  const cache = new Map<string, Material>();
  const paint = (c: string, map?: Texture | null): Material => {
    const key = c + (map ? map.uuid : '');
    let m = cache.get(key);
    if (!m) {
      m = rimMaterial(c, map ?? null);
      cache.set(key, m);
    }
    return m;
  };
  return Object.assign(paint, {
    tone: (c: string) => c,
    // The sky's set merges its boxes already.
    solid: () => null,
    dispose() {
      for (const m of cache.values()) m.dispose();
      cache.clear();
    },
  });
}

const tmp = new Vector3();

/** Sets the rim color and the sun direction in view space. Call it after the camera moved. */
export function updateRim(camera: PerspectiveCamera, look: Look): void {
  uniforms.uRim.value.copy(look.rim).multiplyScalar(look.rimI);
  camera.updateMatrixWorld();
  const inv = camera.matrixWorldInverse;
  uniforms.uSunView.value.copy(look.sunDir).transformDirection(inv);
  uniforms.uUpView.value.copy(tmp.set(0, 1, 0)).transformDirection(inv);
}
