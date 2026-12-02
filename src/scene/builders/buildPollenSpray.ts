import * as THREE from 'three';

export interface PollenSprayResult {
  points: THREE.Points;
  emit: (worldX: number, worldY: number, worldZ: number, count?: number) => void;
  update: (dt: number, time: number) => void;
  dispose: () => void;
}

const MAX_POLLEN = 160;

/**
 * 鼠标轻拂天胡荽花环或橙红苔藓时扬起的极细金色微光花粉/水雾粒子池（零 GC 分配）
 */
export function buildPollenSpray(pixelRatio: number): PollenSprayResult {
  const positions = new Float32Array(MAX_POLLEN * 3);
  const alphas = new Float32Array(MAX_POLLEN);
  const sizes = new Float32Array(MAX_POLLEN);
  const tints = new Float32Array(MAX_POLLEN); // 0 = 暖金花粉, 1 = 嫩绿微光孢子

  const velocities = new Float32Array(MAX_POLLEN * 3);
  const ages = new Float32Array(MAX_POLLEN);
  const lifetimes = new Float32Array(MAX_POLLEN);
  const phases = new Float32Array(MAX_POLLEN);

  // 初始化为非活跃状态
  for (let i = 0; i < MAX_POLLEN; i++) {
    positions[i * 3 + 1] = -999;
    ages[i] = 99;
    lifetimes[i] = 1;
    alphas[i] = 0;
    sizes[i] = 0;
  }

  const geometry = new THREE.BufferGeometry();
  const posAttr = new THREE.BufferAttribute(positions, 3);
  const alphaAttr = new THREE.BufferAttribute(alphas, 1);
  const sizeAttr = new THREE.BufferAttribute(sizes, 1);
  const tintAttr = new THREE.BufferAttribute(tints, 1);

  posAttr.setUsage(THREE.DynamicDrawUsage);
  alphaAttr.setUsage(THREE.DynamicDrawUsage);
  sizeAttr.setUsage(THREE.DynamicDrawUsage);
  tintAttr.setUsage(THREE.DynamicDrawUsage);

  geometry.setAttribute('position', posAttr);
  geometry.setAttribute('aAlpha', alphaAttr);
  geometry.setAttribute('aSize', sizeAttr);
  geometry.setAttribute('aTint', tintAttr);

  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: /* glsl */ `
      uniform float uPixelRatio;
      attribute float aAlpha;
      attribute float aSize;
      attribute float aTint;
      varying float vAlpha;
      varying float vTint;

      void main() {
        vAlpha = aAlpha;
        vTint = aTint;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;
        gl_PointSize = aSize * uPixelRatio * (180.0 / max(-mvPosition.z, 0.5));
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vTint;

      void main() {
        if (vAlpha <= 0.004) discard;
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c);
        if (d > 0.5) discard;
        float core = exp(-d * d * 18.0);
        float halo = smoothstep(0.5, 0.08, d) * 0.45;
        vec3 warmGold = vec3(1.0, 0.86, 0.46);
        vec3 tenderLime = vec3(0.76, 0.96, 0.48);
        vec3 col = mix(warmGold, tenderLime, vTint);
        gl_FragColor = vec4(col, (core + halo) * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(geometry, material);
  points.name = 'PointerPollenSpray';
  points.frustumCulled = false;
  points.renderOrder = 9;

  let cursor = 0;

  const emit = (worldX: number, worldY: number, worldZ: number, count: number = 3) => {
    for (let n = 0; n < count; n++) {
      const i = cursor;
      cursor = (cursor + 1) % MAX_POLLEN;

      const angle = Math.random() * Math.PI * 2;
      const spread = 0.03 + Math.random() * 0.14;
      positions[i * 3] = worldX + Math.cos(angle) * spread;
      positions[i * 3 + 1] = worldY + (Math.random() - 0.25) * 0.12;
      positions[i * 3 + 2] = worldZ + Math.sin(angle) * spread;

      const speed = 0.08 + Math.random() * 0.14;
      velocities[i * 3] = Math.cos(angle) * speed;
      velocities[i * 3 + 1] = 0.11 + Math.random() * 0.14;
      velocities[i * 3 + 2] = Math.sin(angle) * speed;

      ages[i] = 0;
      lifetimes[i] = 1.25 + Math.random() * 1.1;
      phases[i] = Math.random() * Math.PI * 2;
      sizes[i] = 0.045 + Math.random() * 0.065;
      tints[i] = Math.random() * 0.65;
      alphas[i] = 0.01;
    }
    posAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;
    tintAttr.needsUpdate = true;
  };

  const update = (dt: number, time: number) => {
    let anyActive = false;
    for (let i = 0; i < MAX_POLLEN; i++) {
      if (ages[i] >= lifetimes[i]) continue;
      anyActive = true;
      ages[i] += dt;
      const t = ages[i] / lifetimes[i];
      if (t >= 1) {
        alphas[i] = 0;
        positions[i * 3 + 1] = -999;
        continue;
      }

      // 空气阻力 + 柔和上升微风漂浮
      const drag = Math.exp(-1.8 * dt);
      velocities[i * 3] *= drag;
      velocities[i * 3 + 1] *= Math.exp(-0.9 * dt);
      velocities[i * 3 + 2] *= drag;

      positions[i * 3] += (velocities[i * 3] + Math.sin(time * 2.1 + phases[i]) * 0.035) * dt;
      positions[i * 3 + 1] += (velocities[i * 3 + 1] + 0.03) * dt;
      positions[i * 3 + 2] += (velocities[i * 3 + 2] + Math.cos(time * 1.8 + phases[i]) * 0.035) * dt;

      const fadeIn = Math.min(1, t / 0.14);
      const fadeOut = Math.pow(1 - t, 1.6);
      alphas[i] = fadeIn * fadeOut * 0.72;
    }

    if (anyActive) {
      posAttr.needsUpdate = true;
      alphaAttr.needsUpdate = true;
    }
  };

  return {
    points,
    emit,
    update,
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
