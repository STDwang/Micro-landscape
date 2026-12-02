import * as THREE from 'three';

export interface FoliageShaderUniforms {
  uTime: { value: number };
  uWindStrength: { value: number };
  uEnergyPulse: { value: number };
  uLampPosition: { value: THREE.Vector3 };
}

/**
 * Modular GLSL vertex sway + world-normal forwarding for instanced foliage.
 */
export const FOLIAGE_SWAY_VERTEX_CHUNK = /* glsl */ `
  vec4 folWorldPos = vec4(transformed, 1.0);
  vec3 folNormal = objectNormal;
  #ifdef USE_INSTANCING
    folWorldPos = instanceMatrix * folWorldPos;
    folNormal = mat3(instanceMatrix) * folNormal;
  #endif
  folWorldPos = modelMatrix * folWorldPos;
  folNormal = normalize(mat3(modelMatrix) * folNormal);

  float swayPhase = uTime * 1.42 + folWorldPos.x * 2.15 + folWorldPos.z * 1.9 + folWorldPos.y * 1.45;
  float tipMask = uCenteredRadialUv > 0.5
    ? clamp(length(uv - vec2(0.5)) * 1.65 + 0.25, 0.0, 1.0)
    : clamp(uv.y * 0.85 + 0.15, 0.0, 1.0);
  float breezeX = sin(swayPhase) * 0.010 + sin(swayPhase * 2.2 + 1.1) * 0.0038;
  float breezeZ = cos(swayPhase * 0.88 + 0.7) * 0.009;
  float pulseLift = uEnergyPulse * 0.007 * sin(uTime * 5.0 + length(folWorldPos.xz) * 3.5);

  transformed.x += breezeX * uWindStrength * tipMask;
  transformed.z += breezeZ * uWindStrength * tipMask;
  transformed.y += pulseLift * tipMask;

  vFolWorldPos = folWorldPos.xyz;
  vFolWorldNormal = folNormal;
  vFolLocalUv = uv;
  vFolTipMask = tipMask;
`;

/**
 * Rich height + normal + cushion-depth AO & botanical leaf relief shading.
 * Deepens shadowed inner/lower undersides to ink-emerald (#092012) while
 * keeping sunlit upper crowns radiant, translucent chartreuse-green (#a8e64c).
 */
export const FOLIAGE_ALBEDO_DETAIL_CHUNK = /* glsl */ `
  vec3 wn = normalize(vFolWorldNormal);
  // Flip normal if rendering underside of DoubleSide leaf
  if (!gl_FrontFacing) wn = -wn;

  // Height & directional normal exposure toward overhead bamboo spotlight
  float heightFactor = smoothstep(0.42, 1.24, vFolWorldPos.y);
  float upNormal = clamp(dot(wn, vec3(0.0, 1.0, 0.0)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 toLampDir = normalize(uLampPosition - vFolWorldPos);
  float lampFacing = clamp(dot(wn, toLampDir) * 0.65 + 0.35, 0.0, 1.0);

  // Inner rim & crevice ambient occlusion (tucked inner wall & lower overhangs darken dramatically)
  float radialDist = length(vFolWorldPos.xz);
  float rimCreviceAO = smoothstep(1.30, 1.74, radialDist) * 0.26 + 0.74;
  float outerHangAO = smoothstep(0.16, 0.98, vFolWorldPos.y);
  float directionalAO = mix(0.22, 1.0, heightFactor * (0.36 + 0.64 * upNormal) * (0.48 + 0.52 * lampFacing));
  float totalAO = clamp(directionalAO * rimCreviceAO * mix(0.40, 1.0, outerHangAO), 0.13, 1.02);

  // Per-leaf botanical relief: petiole center darker, translucent scalloped edge slightly brighter
  float radialUv = uCenteredRadialUv > 0.5
    ? clamp(length(vFolLocalUv - vec2(0.5)) * 2.1, 0.0, 1.0)
    : vFolLocalUv.y;
  float leafRelief = mix(0.76, 1.04, smoothstep(0.06, 0.90, radialUv));

  // Blend shadowed ink-emerald (#092012) into crevices & rich saturated sunlit yellow-green (#a8e64c) on top crown
  vec3 deepInkEmerald = vec3(0.006, 0.032, 0.014); // linear ~#092012
  vec3 sunlitLime = vec3(0.24, 0.54, 0.045);       // saturated sunlit #a8e64c without white-clipping under IBL

  float crownExposure = smoothstep(0.56, 1.02, heightFactor * upNormal * lampFacing);
  vec3 sculptedAlbedo = mix(deepInkEmerald, diffuseColor.rgb * leafRelief * 0.74, smoothstep(0.14, 0.80, totalAO));
  sculptedAlbedo = mix(sculptedAlbedo, mix(sculptedAlbedo, sunlitLime, 0.44), crownExposure * smoothstep(2.35, 1.15, radialDist));

  diffuseColor.rgb = sculptedAlbedo;
`;

/**
 * Moist leaf subsurface scattering translucency + subtle botanical cuticle micro-sheen
 * directly beneath the overhead warm spotlight (calibrated to avoid white glare under Bloom).
 */
export const FOLIAGE_SSS_FRAGMENT_CHUNK = /* glsl */ `
  vec3 fN = normalize(vFolWorldNormal);
  if (!gl_FrontFacing) fN = -fN;
  vec3 fV = normalize(cameraPosition - vFolWorldPos);
  vec3 toLampVec = uLampPosition - vFolWorldPos;
  float lampDist = length(toLampVec);
  vec3 fL = toLampVec / max(lampDist, 0.001);
  vec3 fH = normalize(fL + fV);

  float fRadial = length(vFolWorldPos.xz);
  float topCrownMask = smoothstep(0.86, 1.28, vFolWorldPos.y) * smoothstep(2.30, 1.08, fRadial);
  float lampFalloff = clamp(1.0 / (0.76 + lampDist * lampDist * 0.24), 0.0, 1.0);

  // Subsurface warm golden-lime translucency on thin backlit leaves under the lamp
  float backLight = pow(clamp(dot(fV, -fL + fN * 0.45), 0.0, 1.0), 2.5);
  float upLit = clamp(dot(fN, fL), 0.0, 1.0);
  float sssFactor = topCrownMask * lampFalloff * (0.28 * upLit + 0.72 * backLight);
  vec3 sssTint = vec3(0.42, 0.78, 0.08);

  // Subtle moist botanical leaf-cuticle specular glint (real IBL carries the rest naturally)
  float leafSpec = pow(max(dot(fN, fH), 0.0), 64.0) * (0.14 + 0.32 * topCrownMask) * lampFalloff;
  vec3 warmSpecCol = vec3(0.95, 0.89, 0.64);

  // Energy pulse warm golden shimmer
  vec3 pulseGold = vec3(0.94, 0.78, 0.26);
  float pulseWave = clamp(uEnergyPulse, 0.0, 1.2) * (0.30 + 0.70 * topCrownMask);

  totalEmissiveRadiance += diffuseColor.rgb * sssTint * sssFactor * 0.28;
  totalEmissiveRadiance += warmSpecCol * leafSpec * 0.16;
  totalEmissiveRadiance += pulseGold * (0.04 + 0.18 * topCrownMask) * pulseWave * (0.35 + 0.65 * vFolTipMask);
`;

export function createFoliageUniforms(
  lampPosition: THREE.Vector3,
  windStrength: number = 1.0,
): FoliageShaderUniforms {
  return {
    uTime: { value: 0 },
    uWindStrength: { value: windStrength },
    uEnergyPulse: { value: 0 },
    uLampPosition: { value: lampPosition.clone() },
  };
}

/**
 * Patch a MeshStandardMaterial in-place with breeze sway, deep crevice AO (#092012),
 * sunlit golden-lime translucency (#a8e64c), and moist cuticle speculars.
 */
export function applyFoliageShader(
  material: THREE.MeshStandardMaterial,
  uniforms: FoliageShaderUniforms,
  cacheKey: string = 'hydrocotyle-foliage-v4',
  centeredRadialUv: boolean = false,
): void {
  const radialFlag = centeredRadialUv ? 1.0 : 0.0;
  material.customProgramCacheKey = () => `${cacheKey}-${centeredRadialUv ? 'rad' : 'lin'}`;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uWindStrength = uniforms.uWindStrength;
    shader.uniforms.uEnergyPulse = uniforms.uEnergyPulse;
    shader.uniforms.uLampPosition = uniforms.uLampPosition;
    shader.uniforms.uCenteredRadialUv = { value: radialFlag };

    shader.vertexShader =
      /* glsl */ `
      uniform float uTime;
      uniform float uWindStrength;
      uniform float uEnergyPulse;
      uniform float uCenteredRadialUv;
      varying vec3 vFolWorldPos;
      varying vec3 vFolWorldNormal;
      varying vec2 vFolLocalUv;
      varying float vFolTipMask;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      ${FOLIAGE_SWAY_VERTEX_CHUNK}
      `,
    );

    shader.fragmentShader =
      /* glsl */ `
      uniform vec3 uLampPosition;
      uniform float uEnergyPulse;
      uniform float uCenteredRadialUv;
      varying vec3 vFolWorldPos;
      varying vec3 vFolWorldNormal;
      varying vec2 vFolLocalUv;
      varying float vFolTipMask;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      ${FOLIAGE_ALBEDO_DETAIL_CHUNK}
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      /* glsl */ `
      #include <emissivemap_fragment>
      ${FOLIAGE_SSS_FRAGMENT_CHUNK}
      `,
    );
  };
}
