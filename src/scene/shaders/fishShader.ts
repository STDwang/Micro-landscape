import * as THREE from 'three';

export interface FishShaderUniforms {
  uTailPhase: { value: number };
  uSwimAmp: { value: number };
  uTurnBend: { value: number };
  uWaterY: { value: number };
  uIridescenceColor: { value: THREE.Color };
}

/**
 * Apply natural sinusoidal body/tail undulation, realistic turning C-bend,
 * and Beer-Lambert underwater depth absorption so deeper fish read with rich emerald depth-of-field.
 */
export function applyFishSwimShader(
  material: THREE.MeshStandardMaterial,
  uniforms: FishShaderUniforms,
  cacheKey: string,
): void {
  material.customProgramCacheKey = () => `${cacheKey}-depth-v2`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTailPhase = uniforms.uTailPhase;
    shader.uniforms.uSwimAmp = uniforms.uSwimAmp;
    shader.uniforms.uTurnBend = uniforms.uTurnBend;
    shader.uniforms.uWaterY = uniforms.uWaterY;
    shader.uniforms.uIridescenceColor = uniforms.uIridescenceColor;

    shader.vertexShader =
      /* glsl */ `
      uniform float uTailPhase;
      uniform float uSwimAmp;
      uniform float uTurnBend;
      varying float vFishBodyT;
      varying float vFishWorldY;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      // Head is at +x (~0.10), tail extends toward -x (~-0.18)
      float tailWeight = clamp((0.068 - position.x) / 0.23, 0.0, 1.0);
      float wag = sin(uTailPhase - position.x * 23.0) * (tailWeight * tailWeight) * uSwimAmp;
      // 真实弧线转向弯曲（鱼尾随转弯方向自然摆弧）
      float turnArc = uTurnBend * (tailWeight * tailWeight) * 0.048;
      transformed.z += wag + turnArc;
      vFishBodyT = clamp((position.x + 0.14) / 0.24, 0.0, 1.0);
      vFishWorldY = (modelMatrix * vec4(transformed, 1.0)).y;
      `,
    );

    shader.fragmentShader =
      /* glsl */ `
      uniform vec3 uIridescenceColor;
      uniform float uWaterY;
      varying float vFishBodyT;
      varying float vFishWorldY;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      // 水下 Beer-Lambert 景深吸收：游得越深越染上一层通透的幽翠水色，拉出缸内立体纵深
      float subDepth = clamp(uWaterY - vFishWorldY, 0.0, 0.65);
      float depthFog = 1.0 - exp(-subDepth * 2.35);
      vec3 deepPoolTint = vec3(0.018, 0.115, 0.075);
      diffuseColor.rgb = mix(diffuseColor.rgb, deepPoolTint, depthFog * 0.62);
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `
      #include <emissivemap_fragment>
      float subDepthE = clamp(uWaterY - vFishWorldY, 0.0, 0.65);
      float shallowPop = exp(-subDepthE * 1.9);
      totalEmissiveRadiance += uIridescenceColor * (0.18 + 0.22 * vFishBodyT) * shallowPop;
      `,
    );
  };
}
