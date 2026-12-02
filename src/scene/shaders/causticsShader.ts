import * as THREE from 'three';
import { MAX_RIPPLES, RIPPLE_LIFETIME_SEC } from '../../sim/simulation';

export interface CausticsUniforms {
  uTime: { value: number };
  uPoolRadius: { value: number };
  uEnergyPulse: { value: number };
  uRipples: { value: THREE.Vector4[] };
  uRippleCount: { value: number };
}

/**
 * Modular GLSL organic underwater caustics chunk.
 * Uses domain-warped non-orthogonal wave interference with soft liquid feathered edges
 * (no geometric grid artifacts), naturally bent by active surface ripples.
 */
export const UNDERWATER_CAUSTICS_FUNCTIONS = /* glsl */ `
  float organicCausticField(vec2 p, float t) {
    // Domain warp with slow fluid drift so filaments never form a regular grid
    vec2 w = p;
    w.x += 0.36 * sin(p.y * 1.9 + t * 0.72) + 0.18 * cos(p.x * 2.7 - p.y * 1.4 - t * 0.54);
    w.y += 0.36 * cos(p.x * 2.1 - t * 0.65) + 0.18 * sin(p.y * 2.5 + p.x * 1.6 + t * 0.48);

    // Three non-orthogonal golden-angle projections (0°, 68°, 131°) for natural liquid web cells
    vec2 d1 = vec2(0.95, 0.31);
    vec2 d2 = vec2(-0.38, 0.92);
    vec2 d3 = vec2(-0.66, -0.75);

    float s1 = sin(dot(w, d1) * 4.4 + t * 0.92 + sin(dot(w, d2) * 2.3 - t * 0.64));
    float s2 = sin(dot(w, d2) * 4.8 - t * 0.86 + cos(dot(w, d3) * 2.6 + t * 0.58));
    float s3 = sin(dot(w, d3) * 4.1 + t * 0.74 + sin(dot(w, d1) * 2.2 - t * 0.51));

    float ridge = abs((s1 + s2 + s3) / 3.0);
    // Soft feathered caustic light edge (natural optical water focus rather than harsh lines)
    float filament = pow(clamp(1.0 - ridge, 0.0, 1.0), 4.2);
    return smoothstep(0.14, 0.94, filament);
  }

  float evaluateCaustics(vec2 xz, float t, vec4 ripples[${MAX_RIPPLES}], int rippleCount) {
    vec2 refracted = xz;
    float rippleBoost = 0.0;
    for (int i = 0; i < ${MAX_RIPPLES}; i++) {
      if (i >= rippleCount) break;
      vec4 rip = ripples[i];
      float age = t - rip.z;
      if (age >= 0.0 && age < ${RIPPLE_LIFETIME_SEC.toFixed(2)}) {
        vec2 diff = xz - rip.xy;
        float dist = length(diff) + 0.0001;
        float radius = age * 0.56;
        float ringDelta = dist - radius;
        float env = exp(-ringDelta * ringDelta * 28.0) * exp(-age * 1.02) * rip.w;
        float bend = cos(ringDelta * 25.0 - age * 4.4) * env * 0.16;
        refracted += (diff / dist) * bend;
        rippleBoost += env * 0.42;
      }
    }

    // Two drifting fluid scales rotated irregularly so patterns shimmer organically
    mat2 rot = mat2(0.82, -0.57, 0.57, 0.82);
    float c1 = organicCausticField(refracted * 1.95, t * 0.85);
    float c2 = organicCausticField(rot * refracted * 2.65 + vec2(1.4, -2.1), -t * 0.72);
    float combined = (c1 * 0.62 + c2 * 0.44 + c1 * c2 * 0.35) * (1.0 + rippleBoost);
    return clamp(combined, 0.0, 1.15);
  }
`;

export function createCausticsUniforms(poolRadius: number): CausticsUniforms {
  const rippleSlots: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_RIPPLES; i++) {
    rippleSlots.push(new THREE.Vector4(0, 0, -999, 0));
  }
  return {
    uTime: { value: 0 },
    uPoolRadius: { value: poolRadius },
    uEnergyPulse: { value: 0 },
    uRipples: { value: rippleSlots },
    uRippleCount: { value: 0 },
  };
}

/**
 * Patch a submerged MeshStandardMaterial (pearlweed bed or tufts) with organic soft-edged caustics
 * and gentle underwater current sway.
 */
export function applyUnderwaterCausticsShader(
  material: THREE.MeshStandardMaterial,
  uniforms: CausticsUniforms,
  cacheKey: string = 'underwater-caustics-v2',
  swayStrength: number = 0.0,
): void {
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uPoolRadius = uniforms.uPoolRadius;
    shader.uniforms.uEnergyPulse = uniforms.uEnergyPulse;
    shader.uniforms.uRipples = uniforms.uRipples;
    shader.uniforms.uRippleCount = uniforms.uRippleCount;

    shader.vertexShader =
      /* glsl */ `
      uniform float uTime;
      varying vec3 vSubWorldPos;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vec4 subWp = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        subWp = instanceMatrix * subWp;
      #endif
      subWp = modelMatrix * subWp;
      ${
        swayStrength > 0
          ? `
      float wPhase = uTime * 1.1 + subWp.x * 3.0 + subWp.z * 2.6;
      float tipW = clamp(uv.y, 0.0, 1.0);
      transformed.x += sin(wPhase) * ${(0.005 * swayStrength).toFixed(5)} * tipW;
      transformed.z += cos(wPhase * 0.85) * ${(0.005 * swayStrength).toFixed(5)} * tipW;
      `
          : ''
      }
      vSubWorldPos = subWp.xyz;
      `,
    );

    shader.fragmentShader =
      /* glsl */ `
      uniform float uTime;
      uniform float uPoolRadius;
      uniform float uEnergyPulse;
      uniform vec4 uRipples[${MAX_RIPPLES}];
      uniform int uRippleCount;
      varying vec3 vSubWorldPos;
      ${UNDERWATER_CAUSTICS_FUNCTIONS}
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      // 水下 Beer-Lambert 景深吸收：潭底越深越幽碧深邃，与表层水草拉开立体纵深
      float waterDepth = clamp(0.86 - vSubWorldPos.y, 0.0, 0.78);
      float depthAtten = 1.0 - exp(-waterDepth * 2.45);
      vec3 abyssEmerald = vec3(0.008, 0.048, 0.030);
      diffuseColor.rgb = mix(diffuseColor.rgb, abyssEmerald, depthAtten * 0.74);
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `
      #include <emissivemap_fragment>
      float poolDist = length(vSubWorldPos.xz);
      float waterDepthE = clamp(0.86 - vSubWorldPos.y, 0.0, 0.78);
      float depthCausticFade = exp(-waterDepthE * 0.85);
      // Natural sunlit spotlight aperture fading softly under the overhanging wreath shadow
      float spotMask = smoothstep(uPoolRadius * 0.94, uPoolRadius * 0.20, poolDist);
      float caust = evaluateCaustics(vSubWorldPos.xz, uTime, uRipples, uRippleCount);
      vec3 causticColor = vec3(0.54, 0.94, 0.36);
      totalEmissiveRadiance += causticColor * caust * spotMask * depthCausticFade * (0.28 + clamp(uEnergyPulse, 0.0, 1.0) * 0.20);
      `,
    );
  };
}
