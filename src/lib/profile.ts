// The render profile. A browser that draws on the CPU gets fewer pixels and frames, so the
// site does not fill the processor. The probe runs on first use, not at module load.

export interface RenderProfile {
  readonly antialias: boolean;
  readonly maxPixelRatio: number;
  readonly shadowMapSize: number;
  readonly targetFps: number;
}

const FULL: RenderProfile = {
  antialias: true,
  maxPixelRatio: 2,
  shadowMapSize: 2048,
  targetFps: 60,
};
const LOW: RenderProfile = {
  antialias: false,
  maxPixelRatio: 1,
  shadowMapSize: 1024,
  targetFps: 30,
};

/** True for the name of a renderer that draws on the CPU. */
export function isSoftwareRenderer(name: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
}

let cached: RenderProfile | undefined;

/** The profile of this browser. It probes once and keeps the result. */
export function renderProfile(): RenderProfile {
  cached ??= pick();
  return cached;
}

function pick(): RenderProfile {
  // The URL option ?profile=low or ?profile=full forces a profile.
  const forced = new URLSearchParams(location.search).get('profile');
  if (forced === 'low') return LOW;
  if (forced === 'full') return FULL;
  const canvas = document.createElement('canvas');
  const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
  if (!gl) return FULL;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return isSoftwareRenderer(name) ? LOW : FULL;
}
