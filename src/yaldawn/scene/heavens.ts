// The heavens: the sky dome with its gradient, the sun (or the moon), and the stars. They follow
// the camera, so they always sit at the same far distance, inside the far plane of the camera.
// They write no depth, so everything in the scene draws over them.
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  Points,
  PointsMaterial,
  type Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
} from 'three';
import { createRandom } from '../../lib/rng';
import type { Look } from './light';

export interface Heavens {
  /** Places the heavens around the camera and colors them from the look. */
  update(camera: PerspectiveCamera, look: Look, veil: number): void;
  dispose(): void;
}

const DOME_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

// Below the horizon the dome has the fog color, so the far cloud floor fades into it with no seam.
const DOME_FRAG = /* glsl */ `
uniform vec3 uTop;
uniform vec3 uMid;
uniform vec3 uLow;
uniform vec3 uHorizon;
uniform vec3 uDisc;
uniform vec3 uDiscDir;
uniform float uHalo;
uniform vec3 uMist;
uniform float uVeil;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 c = mix(uHorizon, uLow, smoothstep(0.0, 0.09, h));
  c = mix(c, uMid, smoothstep(0.06, 0.32, h));
  c = mix(c, uTop, smoothstep(0.26, 0.9, h));
  float s = max(dot(d, uDiscDir), 0.0);
  c += uDisc * uHalo * (0.3 * pow(s, 5.0) + 0.45 * pow(s, 48.0)) * smoothstep(-0.02, 0.03, h);
  c = mix(c, uMist, uVeil);
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
}`;

const STAR_COUNT = 700;

export function createHeavens(scene: Scene): Heavens {
  const uniforms = {
    uTop: { value: new Color() },
    uMid: { value: new Color() },
    uLow: { value: new Color() },
    uHorizon: { value: new Color() },
    uDisc: { value: new Color() },
    uDiscDir: { value: new Vector3() },
    uHalo: { value: 0 },
    uMist: { value: new Color() },
    uVeil: { value: 0 },
  };
  const domeGeo = new SphereGeometry(1, 40, 24);
  const domeMat = new ShaderMaterial({
    uniforms,
    vertexShader: DOME_VERT,
    fragmentShader: DOME_FRAG,
    side: BackSide,
    depthWrite: false,
    fog: false,
  });
  const dome = new Mesh(domeGeo, domeMat);
  dome.renderOrder = -10;
  dome.frustumCulled = false;

  // The stars: square points on the upper half of the dome. A few are larger.
  const rand = createRandom(11);
  const pos = new Float32Array(STAR_COUNT * 3);
  for (let i = 0; i < STAR_COUNT; i++) {
    const a = rand() * Math.PI * 2;
    const y = 0.015 + rand() ** 1.7 * 0.985;
    const r = Math.sqrt(1 - y * y);
    pos.set([Math.cos(a) * r, y, Math.sin(a) * r], i * 3);
  }
  const starGeo = new BufferGeometry();
  starGeo.setAttribute('position', new BufferAttribute(pos, 3));
  const starMat = new PointsMaterial({
    color: '#ffffff',
    size: 2,
    sizeAttenuation: false,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  });
  const stars = new Points(starGeo, starMat);
  stars.renderOrder = -9;
  stars.frustumCulled = false;

  // The disc: a 12-sided sun in the blocky style, with a soft halo behind it.
  const discGeo = new CircleGeometry(1, 12);
  const discMat = new MeshBasicMaterial({ color: '#ffffff', fog: false, depthWrite: false });
  const disc = new Mesh(discGeo, discMat);
  disc.renderOrder = -8;
  const haloGeo = new CircleGeometry(2.3, 12);
  const haloMat = new MeshBasicMaterial({
    color: '#ffffff',
    fog: false,
    transparent: true,
    opacity: 0.3,
    depthWrite: false,
  });
  const halo = new Mesh(haloGeo, haloMat);
  halo.position.z = -0.01;
  disc.add(halo);
  scene.add(dome, stars, disc);

  return {
    update(camera, look, veil) {
      // The heavens sit just inside the far plane.
      const r = camera.far * 0.9;
      dome.position.copy(camera.position);
      dome.scale.setScalar(r);
      stars.position.copy(camera.position);
      stars.scale.setScalar(r * 0.97);
      uniforms.uTop.value.copy(look.skyTop);
      uniforms.uMid.value.copy(look.skyMid);
      uniforms.uLow.value.copy(look.skyLow);
      uniforms.uHorizon.value.copy(look.horizon);
      uniforms.uDisc.value.copy(look.disc);
      uniforms.uDiscDir.value.copy(look.discDir);
      uniforms.uHalo.value = look.halo;
      uniforms.uMist.value.copy(look.mist);
      uniforms.uVeil.value = veil;
      starMat.opacity = look.stars * (1 - veil);
      stars.visible = starMat.opacity > 0.01;

      const dr = r * 0.94;
      disc.position.copy(camera.position).addScaledVector(look.discDir, dr);
      disc.scale.setScalar(dr * look.discSize);
      disc.lookAt(camera.position);
      discMat.color.copy(look.disc).lerp(look.mist, veil);
      haloMat.color.copy(look.disc);
      haloMat.opacity = 0.28 * look.halo * (1 - veil);
    },
    dispose() {
      scene.remove(dome, stars, disc);
      for (const x of [domeGeo, starGeo, discGeo, haloGeo]) x.dispose();
      for (const x of [domeMat, starMat, discMat, haloMat]) x.dispose();
    },
  };
}
