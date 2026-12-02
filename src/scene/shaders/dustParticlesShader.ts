import * as THREE from 'three';

export interface DustParticlesUniforms {
  uTime: { value: number };
  uPixelRatio: { value: number };
  uEnergyPulse: { value: number };
}

const DUST_VERTEX_SHADER = /* glsl */ `
  attribute float aScale;
  attribute float aPhase;
  attribute float aSpeed;

  uniform float uTime;
  uniform float uPixelRatio;
  uniform float uEnergyPulse;

  varying float vTwinkle;
  varying float vHeightMask;

  void main() {
    vec3 pos = position;

    // Gentle slow floating drift inside the warm sunbeam
    float t = uTime * aSpeed + aPhase;
    pos.x += sin(t * 0.72 + aPhase) * 0.14;
    pos.z += cos(t * 0.64 + aPhase * 1.3) * 0.14;

    float driftRange = 1.45;
    float baseY = 1.08;
    float wrappedY = mod(pos.y - baseY + uTime * (0.04 + aSpeed * 0.028), driftRange) + baseY;
    pos.y = wrappedY;

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    float twinkle = 0.42 + 0.58 * sin(uTime * (1.35 + aSpeed) + aPhase * 3.7);
    vTwinkle = twinkle * (1.0 + clamp(uEnergyPulse, 0.0, 1.2) * 0.45);
    vHeightMask = smoothstep(1.08, 1.32, pos.y) * smoothstep(2.52, 2.22, pos.y);

    float pointSize = aScale * (24.0 + clamp(uEnergyPulse, 0.0, 1.2) * 5.0) * uPixelRatio / max(-mvPosition.z, 0.5);
    gl_PointSize = clamp(pointSize, 2.5, 18.0);
  }
`;

const DUST_FRAGMENT_SHADER = /* glsl */ `
  varying float vTwinkle;
  varying float vHeightMask;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float dist = length(centered);
    if (dist > 0.5) discard;

    // Luminous sunlit golden dust mote (pure warm RGB + clean Gaussian alpha)
    float core = exp(-dist * dist * 20.0);
    float halo = smoothstep(0.5, 0.0, dist) * 0.42;
    float alpha = clamp((core + halo) * vTwinkle * vHeightMask * 0.9, 0.0, 1.0);

    vec3 col = mix(vec3(1.0, 0.84, 0.46), vec3(1.0, 0.98, 0.88), core);
    gl_FragColor = vec4(col, alpha);
  }
`;

export function createDustParticlesMaterial(
  pixelRatio: number,
): { material: THREE.ShaderMaterial; uniforms: DustParticlesUniforms } {
  const uniforms: DustParticlesUniforms = {
    uTime: { value: 0 },
    uPixelRatio: { value: pixelRatio },
    uEnergyPulse: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: DUST_VERTEX_SHADER,
    fragmentShader: DUST_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
  });

  return { material, uniforms };
}
