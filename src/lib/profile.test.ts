import { describe, expect, it } from 'vitest';
import { isSoftwareRenderer } from './profile';

describe('isSoftwareRenderer', () => {
  it('finds the renderers that draw on the CPU', () => {
    expect(
      isSoftwareRenderer(
        'ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)',
      ),
    ).toBe(true);
    expect(isSoftwareRenderer('llvmpipe (LLVM 15.0.7, 256 bits)')).toBe(true);
    expect(isSoftwareRenderer('Microsoft Basic Render Driver')).toBe(true);
  });

  it('does not find GPU renderers', () => {
    expect(isSoftwareRenderer('Apple GPU')).toBe(false);
    expect(
      isSoftwareRenderer('ANGLE (NVIDIA, NVIDIA GeForce RTX 3070 Direct3D11 vs_5_0 ps_5_0, D3D11)'),
    ).toBe(false);
  });
});
