import * as THREE from 'three';

export interface FishShaderUniforms {
  uTailPhase: { value: number };
  uSwimAmp: { value: number };
  uIridescenceColor: { value: THREE.Color };
}

/**
 * Apply natural sinusoidal body & tail-fin undulation to a fish MeshStandardMaterial.
 * Assumes fish local geometry faces +X (head near +0.12, tail fin extending to -0.16).
 */
export function applyFishSwimShader(
  material: THREE.MeshStandardMaterial,
  uniforms: FishShaderUniforms,
  cacheKey: string,
): void {
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTailPhase = uniforms.uTailPhase;
    shader.uniforms.uSwimAmp = uniforms.uSwimAmp;
    shader.uniforms.uIridescenceColor = uniforms.uIridescenceColor;

    shader.vertexShader =
      /* glsl */ `
      uniform float uTailPhase;
      uniform float uSwimAmp;
      varying float vFishBodyT;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      // Head is at +x (~0.10), tail extends toward -x (~-0.16)
      float tailWeight = clamp((0.065 - position.x) / 0.22, 0.0, 1.0);
      float wag = sin(uTailPhase - position.x * 24.0) * (tailWeight * tailWeight) * uSwimAmp;
      transformed.z += wag;
      vFishBodyT = clamp((position.x + 0.14) / 0.24, 0.0, 1.0);
      `,
    );

    shader.fragmentShader =
      /* glsl */ `
      uniform vec3 uIridescenceColor;
      varying float vFishBodyT;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `
      #include <emissivemap_fragment>
      // Gentle underwater luminous shimmer so fish read vividly under the overhead lamp
      totalEmissiveRadiance += uIridescenceColor * (0.22 + 0.24 * vFishBodyT);
      `,
    );
  };
}
