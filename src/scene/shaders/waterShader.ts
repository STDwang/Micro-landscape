import * as THREE from 'three';
import { MAX_RIPPLES, RIPPLE_LIFETIME_SEC } from '../../sim/simulation';

export interface WaterShaderUniforms {
  uTime: { value: number };
  uPoolRadius: { value: number };
  uEnergyPulse: { value: number };
  uLampPosition: { value: THREE.Vector3 };
  uRipples: { value: THREE.Vector4[] };
  uRippleCount: { value: number };
}

/**
 * Physical IBL-reflective crystal water material built on MeshPhysicalMaterial + onBeforeCompile.
 * Samples Three.js scene.environment (RoomEnvironment PMREM) with authentic Fresnel (IOR 1.333),
 * real clearcoat speculars, localized overhead bamboo lamp & Hydrocotyle wreath reflections,
 * subtle capillary surface-tension bright meniscus rim, and interactive concentric ripple distortion.
 */
export function createWaterShaderMaterial(
  poolRadius: number,
  lampPosition: THREE.Vector3,
): { material: THREE.MeshPhysicalMaterial; uniforms: WaterShaderUniforms } {
  const rippleSlots: THREE.Vector4[] = [];
  for (let i = 0; i < MAX_RIPPLES; i++) {
    rippleSlots.push(new THREE.Vector4(0, 0, -999, 0));
  }

  const uniforms: WaterShaderUniforms = {
    uTime: { value: 0 },
    uPoolRadius: { value: poolRadius },
    uEnergyPulse: { value: 0 },
    uLampPosition: { value: lampPosition.clone() },
    uRipples: { value: rippleSlots },
    uRippleCount: { value: 0 },
  };

  const material = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color('#07291b'),
    roughness: 0.04,
    metalness: 0.0,
    ior: 1.333,
    reflectivity: 0.96,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.55,
    transparent: true,
    opacity: 1.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  material.customProgramCacheKey = () => 'physical-ibl-water-v2';

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uPoolRadius = uniforms.uPoolRadius;
    shader.uniforms.uEnergyPulse = uniforms.uEnergyPulse;
    shader.uniforms.uLampPosition = uniforms.uLampPosition;
    shader.uniforms.uRipples = uniforms.uRipples;
    shader.uniforms.uRippleCount = uniforms.uRippleCount;

    shader.vertexShader =
      /* glsl */ `
      uniform float uTime;
      uniform vec4 uRipples[${MAX_RIPPLES}];
      uniform int uRippleCount;
      varying vec3 vWaterWorldPos;
      varying vec2 vWaterLocalXZ;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vec4 wPos0 = modelMatrix * vec4(transformed, 1.0);
      vec2 wXZ = wPos0.xz;
      float wH = sin(wXZ.x * 4.8 + uTime * 0.95) * cos(wXZ.y * 4.5 - uTime * 0.82) * 0.0012;
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        if (i >= uRippleCount) break;
        vec4 rip = uRipples[i];
        float age = uTime - rip.z;
        if (age >= 0.0 && age < ${RIPPLE_LIFETIME_SEC.toFixed(2)}) {
          float dist = length(wXZ - rip.xy);
          float radius = age * 0.56;
          float ringDelta = dist - radius;
          float env = exp(-ringDelta * ringDelta * 30.0) * exp(-age * 1.02);
          wH += sin(ringDelta * 26.0 - age * 4.8) * env * 0.015 * rip.w;
        }
      }
      transformed.y += wH;
      vec4 wPosFinal = modelMatrix * vec4(transformed, 1.0);
      vWaterWorldPos = wPosFinal.xyz;
      vWaterLocalXZ = wPosFinal.xz;
      `,
    );

    shader.fragmentShader =
      /* glsl */ `
      uniform float uTime;
      uniform float uPoolRadius;
      uniform float uEnergyPulse;
      uniform vec3 uLampPosition;
      uniform vec4 uRipples[${MAX_RIPPLES}];
      uniform int uRippleCount;
      varying vec3 vWaterWorldPos;
      varying vec2 vWaterLocalXZ;

      vec2 computeWaterRippleGrad(vec2 xz) {
        // Gentle organic capillary micro-undulation
        vec2 g = vec2(
          cos(xz.x * 4.8 + uTime * 0.95) * 0.005 + sin(xz.x * 9.5 + xz.y * 5.2 + uTime * 1.2) * 0.0025,
          -sin(xz.y * 4.5 - uTime * 0.82) * 0.005 + cos(xz.y * 8.8 - xz.x * 4.8 - uTime * 1.05) * 0.0025
        );
        for (int i = 0; i < ${MAX_RIPPLES}; i++) {
          if (i >= uRippleCount) break;
          vec4 rip = uRipples[i];
          float age = uTime - rip.z;
          if (age >= 0.0 && age < ${RIPPLE_LIFETIME_SEC.toFixed(2)}) {
            vec2 diff = xz - rip.xy;
            float dist = length(diff) + 0.0001;
            float radius = age * 0.56;
            float ringDelta = dist - radius;
            float env = exp(-ringDelta * ringDelta * 26.0) * exp(-age * 0.94);
            float slope = cos(ringDelta * 25.0 - age * 4.6) * env * 0.40 * rip.w;
            g += (diff / dist) * slope;
          }
        }
        return g;
      }
      ` + shader.fragmentShader;

    // 1. Perturb real PBR view-space shading normal so scene.environment (RoomEnvironment) & lights reflect ripples!
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      /* glsl */ `
      #include <normal_fragment_maps>
      float wPoolDist = length(vWaterLocalXZ);
      float wNormR = wPoolDist / max(uPoolRadius, 0.001);
      if (wNormR > 1.015) discard;

      vec2 wGrad = computeWaterRippleGrad(vWaterLocalXZ);
      vec3 wWorldN = normalize(vec3(-wGrad.x, 1.0, -wGrad.y));
      vec3 wViewN = normalize((viewMatrix * vec4(wWorldN, 0.0)).xyz);
      normal = gl_FrontFacing ? wViewN : -wViewN;
      `,
    );

    // 2. Layer crisp local lamp & foliage Fresnel reflection, capillary meniscus bright rim, and crystal-clear alpha
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `
      #include <emissivemap_fragment>
      vec3 wV = normalize(cameraPosition - vWaterWorldPos);
      vec3 wR = reflect(-wV, wWorldN);
      float wNdotV = clamp(dot(wWorldN, wV), 0.0, 1.0);
      // Physical water Schlick Fresnel (F0 = 0.02)
      float wFresnel = 0.022 + 0.978 * pow(1.0 - wNdotV, 4.4);

      // Local overhead bamboo lampshade hoop/lattice & warm bulb reflection
      float wPlaneT = (2.54 - vWaterWorldPos.y) / max(wR.y, 0.05);
      vec2 wLampReflXZ = vWaterWorldPos.xz + wR.xz * clamp(wPlaneT, 0.0, 8.0);
      float wLampReflR = length(wLampReflXZ);
      float wBulbRefl = exp(-wLampReflR * wLampReflR * 2.6) * 0.56;
      float wHoopRefl = exp(-pow(wLampReflR - 1.24, 2.0) * 32.0) * 0.36;
      float wLatAng = atan(wLampReflXZ.y, wLampReflXZ.x);
      float wLatPat = 0.5 + 0.5 * sin(wLatAng * 18.0 + wLampReflR * 10.0) * sin(wLatAng * 18.0 - wLampReflR * 10.0);
      float wLatRefl = smoothstep(0.95, 1.45, wLampReflR) * smoothstep(1.85, 1.35, wLampReflR) * wLatPat * 0.18;

      // Crisp surrounding Hydrocotyle green canopy reflection around pool edge
      float wWreathR = length(vWaterWorldPos.xz + wR.xz * 0.52);
      float wFoliageMask = smoothstep(1.08, 1.66, wWreathR);
      float wFolNoise = 0.72 + 0.28 * sin(vWaterLocalXZ.x * 13.0 + wGrad.x * 10.0) * cos(vWaterLocalXZ.y * 13.0 + wGrad.y * 10.0);
      vec3 wFolCol = mix(vec3(0.05, 0.20, 0.08), vec3(0.28, 0.52, 0.12), wFolNoise);

      // Luminous concentric ripple ring highlights
      float wRippleRing = 0.0;
      for (int i = 0; i < ${MAX_RIPPLES}; i++) {
        if (i >= uRippleCount) break;
        vec4 rip = uRipples[i];
        float age = uTime - rip.z;
        if (age >= 0.0 && age < ${RIPPLE_LIFETIME_SEC.toFixed(2)}) {
          float dist = length(vWaterLocalXZ - rip.xy);
          float radius = age * 0.56;
          float r1 = exp(-pow(dist - radius, 2.0) * 125.0);
          float r2 = exp(-pow(dist - max(0.0, radius - 0.13), 2.0) * 150.0) * 0.46;
          wRippleRing += (r1 + r2) * exp(-age * 1.0) * rip.w;
        }
      }

      // Subtle capillary surface-tension bright meniscus rim where water meets basin wall & overhanging stems
      float wMeniscus = exp(-pow(wNormR - 0.945, 2.0) * 520.0);
      float wMeniscusGlint = wMeniscus * (0.38 + 0.62 * pow(max(dot(normalize(vec3(vWaterLocalXZ.x, 0.35, vWaterLocalXZ.y)), normalize(wV)), 0.0), 2.0));
      vec3 wMeniscusCol = vec3(0.76, 0.92, 0.72) * wMeniscusGlint * 0.26;

      vec3 wWarmGold = vec3(1.0, 0.89, 0.66);
      vec3 wLocalReflect = wFolCol * wFoliageMask * (0.28 + wFresnel * 1.35)
        + wWarmGold * (wBulbRefl + wHoopRefl + wLatRefl) * (0.24 + wFresnel * 1.25);

      totalEmissiveRadiance += wLocalReflect;
      totalEmissiveRadiance += vec3(0.92, 0.98, 0.80) * wRippleRing * (0.58 + clamp(uEnergyPulse, 0.0, 1.0) * 0.24);
      totalEmissiveRadiance += wMeniscusCol;

      // Crystal-clear alpha: super transparent center looking down at fish & pearlweed, reflective at grazing angles
      float wEdgeFade = smoothstep(1.015, 0.96, wNormR);
      float wAlpha = (0.09 + wFresnel * 0.64 + wFoliageMask * wFresnel * 0.28 + (wBulbRefl + wHoopRefl) * 0.28 + wRippleRing * 0.44 + wMeniscusGlint * 0.34) * wEdgeFade;
      diffuseColor.a = clamp(wAlpha, 0.0, 0.86);
      `,
    );
  };

  return { material, uniforms };
}
