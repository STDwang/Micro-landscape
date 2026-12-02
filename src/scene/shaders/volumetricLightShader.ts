import * as THREE from 'three';

export interface VolumetricLightUniforms {
  uTime: { value: number };
  uColor: { value: THREE.Color };
  uIntensity: { value: number };
  uEnergyPulse: { value: number };
}

const VOLUMETRIC_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const VOLUMETRIC_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uColor;
  uniform float uIntensity;
  uniform float uEnergyPulse;

  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;

  void main() {
    // Strictly stays in the upper air gap right below the bamboo shade; fades to 0 well above water!
    float verticalFade = smoothstep(0.08, 0.78, vUv.y) * smoothstep(1.0, 0.88, vUv.y);

    // Ultra-soft silhouette edge feathering
    vec3 viewDir = normalize(cameraPosition - vWorldPos);
    float facing = abs(dot(normalize(vWorldNormal), viewDir));
    float edgeFeather = pow(facing, 2.2);

    // Delicate whisper-thin golden shafts filtering from bamboo lattice
    float angle = vUv.x * 6.2831853;
    float shaft1 = 0.5 + 0.5 * sin(angle * 9.0 + uTime * 0.12);
    float shaft2 = 0.5 + 0.5 * sin(angle * 16.0 - uTime * 0.08 + 1.1);
    float rays = 0.35 + 0.45 * pow(shaft1, 2.2) + 0.20 * shaft2;

    float pulseBoost = 1.0 + clamp(uEnergyPulse, 0.0, 1.2) * 0.25;
    float alpha = clamp(verticalFade * edgeFeather * rays * uIntensity * pulseBoost, 0.0, 0.12);

    vec3 warmGold = mix(uColor, vec3(1.0, 0.94, 0.74), smoothstep(0.4, 0.95, vUv.y) * 0.45);
    gl_FragColor = vec4(warmGold, alpha);
  }
`;

export function createVolumetricLightMaterial(
  intensity: number = 0.045,
): { material: THREE.ShaderMaterial; uniforms: VolumetricLightUniforms } {
  const uniforms: VolumetricLightUniforms = {
    uTime: { value: 0 },
    uColor: { value: new THREE.Color('#ffd98c') },
    uIntensity: { value: intensity },
    uEnergyPulse: { value: 0 },
  };

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    vertexShader: VOLUMETRIC_VERTEX_SHADER,
    fragmentShader: VOLUMETRIC_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
  });

  return { material, uniforms };
}
