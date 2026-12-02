import * as THREE from 'three';
import { BASIN_RIM_Y, POOL_RADIUS, WATER_Y } from './buildBasinAndStand';
import { pearlweedHeightAt } from './buildPearlweedAndWater';

export interface InputFeedbackResult {
  group: THREE.Group;
  emitInputBurst: (intensity: number, hasWater: boolean, hasFoliage: boolean) => void;
  update: (dt: number, time: number) => void;
  dispose: () => void;
}

const MAX_ORBS = 72;
const MAX_BUBBLES = 96;

/**
 * 用户输入强视觉治愈反馈系统：
 * 1. 光尘养料飞流（Nutrient Orbs）：敲击键盘/点击时，暖金与嫩绿光尘沿螺旋贝塞尔弧线俯冲落入叶冠与水面，化作养料；
 * 2. 水草吐泡（Oxygen Pearling）：水底高珍珠受能量滋养吐出晶莹剔透的氧气微气泡，摇曳上升至水面破裂。
 */
export function buildInputFeedback(pixelRatio: number): InputFeedbackResult {
  const group = new THREE.Group();
  group.name = 'InputVisualFeedback';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  // =========================================================================
  // 1. 光尘养料飞流（Bezier Spiral Nutrient Orbs）
  // =========================================================================
  const orbPos = new Float32Array(MAX_ORBS * 3);
  const orbAlpha = new Float32Array(MAX_ORBS);
  const orbSize = new Float32Array(MAX_ORBS);
  const orbTint = new Float32Array(MAX_ORBS); // 0 = 暖金阳光, 1 = 翡翠养料

  const orbStart = new Float32Array(MAX_ORBS * 3);
  const orbCtrl = new Float32Array(MAX_ORBS * 3);
  const orbEnd = new Float32Array(MAX_ORBS * 3);
  const orbAge = new Float32Array(MAX_ORBS);
  const orbLife = new Float32Array(MAX_ORBS);

  for (let i = 0; i < MAX_ORBS; i++) {
    orbPos[i * 3 + 1] = -999;
    orbAge[i] = 99;
    orbLife[i] = 1;
    orbAlpha[i] = 0;
  }

  const orbGeo = new THREE.BufferGeometry();
  const orbPosAttr = new THREE.BufferAttribute(orbPos, 3);
  const orbAlphaAttr = new THREE.BufferAttribute(orbAlpha, 1);
  const orbSizeAttr = new THREE.BufferAttribute(orbSize, 1);
  const orbTintAttr = new THREE.BufferAttribute(orbTint, 1);
  orbPosAttr.setUsage(THREE.DynamicDrawUsage);
  orbAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  orbSizeAttr.setUsage(THREE.DynamicDrawUsage);
  orbTintAttr.setUsage(THREE.DynamicDrawUsage);

  orbGeo.setAttribute('position', orbPosAttr);
  orbGeo.setAttribute('aAlpha', orbAlphaAttr);
  orbGeo.setAttribute('aSize', orbSizeAttr);
  orbGeo.setAttribute('aTint', orbTintAttr);
  geometries.push(orbGeo);

  const orbMat = new THREE.ShaderMaterial({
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
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPixelRatio * (260.0 / max(-mv.z, 0.5));
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      varying float vTint;
      void main() {
        if (vAlpha <= 0.005) discard;
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c);
        if (d > 0.5) discard;
        float core = exp(-d * d * 24.0);
        float halo = smoothstep(0.5, 0.04, d) * 0.55;
        vec3 sunGold = vec3(1.0, 0.88, 0.44);
        vec3 lifeJade = vec3(0.68, 1.0, 0.48);
        vec3 col = mix(sunGold, lifeJade, vTint);
        gl_FragColor = vec4(col, (core + halo) * vAlpha);
      }
    `,
  });
  materials.push(orbMat);

  const orbPoints = new THREE.Points(orbGeo, orbMat);
  orbPoints.name = 'NutrientLightOrbs';
  orbPoints.frustumCulled = false;
  orbPoints.renderOrder = 10;
  group.add(orbPoints);

  // =========================================================================
  // 2. 水草吐泡（Oxygen Pearling 微气泡，带晶莹透明高光月牙）
  // =========================================================================
  const bubPos = new Float32Array(MAX_BUBBLES * 3);
  const bubAlpha = new Float32Array(MAX_BUBBLES);
  const bubSize = new Float32Array(MAX_BUBBLES);
  const bubSpeed = new Float32Array(MAX_BUBBLES);
  const bubPhase = new Float32Array(MAX_BUBBLES);
  const bubActive = new Uint8Array(MAX_BUBBLES);

  for (let i = 0; i < MAX_BUBBLES; i++) {
    bubPos[i * 3 + 1] = -999;
    bubAlpha[i] = 0;
  }

  const bubGeo = new THREE.BufferGeometry();
  const bubPosAttr = new THREE.BufferAttribute(bubPos, 3);
  const bubAlphaAttr = new THREE.BufferAttribute(bubAlpha, 1);
  const bubSizeAttr = new THREE.BufferAttribute(bubSize, 1);
  bubPosAttr.setUsage(THREE.DynamicDrawUsage);
  bubAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  bubSizeAttr.setUsage(THREE.DynamicDrawUsage);

  bubGeo.setAttribute('position', bubPosAttr);
  bubGeo.setAttribute('aAlpha', bubAlphaAttr);
  bubGeo.setAttribute('aSize', bubSizeAttr);
  geometries.push(bubGeo);

  const bubMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uPixelRatio: { value: pixelRatio },
    },
    vertexShader: /* glsl */ `
      uniform float uPixelRatio;
      attribute float aAlpha;
      attribute float aSize;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * uPixelRatio * (210.0 / max(-mv.z, 0.5));
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.01) discard;
        vec2 c = gl_PointCoord - vec2(0.5);
        float d = length(c);
        if (d > 0.5) discard;
        // 晶莹微气泡：边缘细亮环 + 左上角小高光点
        float rim = smoothstep(0.32, 0.46, d) * smoothstep(0.5, 0.44, d);
        float glint = exp(-dot(c - vec2(-0.14, 0.14), c - vec2(-0.14, 0.14)) * 90.0);
        float fill = smoothstep(0.5, 0.15, d) * 0.22;
        vec3 col = vec3(0.88, 0.99, 0.95) + vec3(0.25) * glint;
        float a = clamp(rim * 0.85 + glint * 0.95 + fill, 0.0, 1.0) * vAlpha;
        gl_FragColor = vec4(col, a);
      }
    `,
  });
  materials.push(bubMat);

  const bubPoints = new THREE.Points(bubGeo, bubMat);
  bubPoints.name = 'OxygenPearlingBubbles';
  bubPoints.frustumCulled = false;
  bubPoints.renderOrder = 6;
  group.add(bubPoints);

  let orbCursor = 0;
  let bubCursor = 0;

  const emitInputBurst = (intensity: number, hasWater: boolean, hasFoliage: boolean) => {
    const clamped = Math.max(0.2, Math.min(1.4, intensity));

    // 1) 释放 3~5 颗螺旋光尘养料飞流，俯冲落入天胡荽花环或水面
    const orbCount = clamped > 0.7 ? 5 : 3;
    for (let k = 0; k < orbCount; k++) {
      const i = orbCursor;
      orbCursor = (orbCursor + 1) % MAX_ORBS;

      const startAngle = Math.random() * Math.PI * 2;
      const startR = 1.65 + Math.random() * 0.95;
      const startY = BASIN_RIM_Y + 0.68 + Math.random() * 0.72;

      const targetFoliage = hasFoliage && Math.random() < 0.62;
      const endAngle = startAngle + (Math.random() - 0.5) * 1.1;
      const endR = targetFoliage
        ? 1.48 + Math.random() * 0.46
        : Math.random() * POOL_RADIUS * 0.72;
      const endY = targetFoliage ? BASIN_RIM_Y + 0.08 : WATER_Y + 0.02;

      const midAngle = (startAngle + endAngle) * 0.5 + 0.45;
      const midR = (startR + endR) * 0.55;
      const midY = (startY + endY) * 0.58 + 0.25;

      orbStart[i * 3] = Math.cos(startAngle) * startR;
      orbStart[i * 3 + 1] = startY;
      orbStart[i * 3 + 2] = Math.sin(startAngle) * startR;

      orbCtrl[i * 3] = Math.cos(midAngle) * midR;
      orbCtrl[i * 3 + 1] = midY;
      orbCtrl[i * 3 + 2] = Math.sin(midAngle) * midR;

      orbEnd[i * 3] = Math.cos(endAngle) * endR;
      orbEnd[i * 3 + 1] = endY;
      orbEnd[i * 3 + 2] = Math.sin(endAngle) * endR;

      orbAge[i] = 0;
      orbLife[i] = 0.55 + Math.random() * 0.38;
      orbSize[i] = 0.055 + Math.random() * 0.055 * clamped;
      orbTint[i] = targetFoliage ? 0.25 + Math.random() * 0.65 : Math.random() * 0.35;
      orbAlpha[i] = 0.01;
    }
    orbSizeAttr.needsUpdate = true;
    orbTintAttr.needsUpdate = true;

    // 2) 若已注水，水底高珍珠吐出 3~5 颗晶莹氧气微气泡
    if (hasWater) {
      const bubCount = clamped > 0.7 ? 5 : 3;
      for (let b = 0; b < bubCount; b++) {
        const i = bubCursor;
        bubCursor = (bubCursor + 1) % MAX_BUBBLES;

        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * POOL_RADIUS * 0.78;
        const bx = Math.cos(a) * r;
        const bz = Math.sin(a) * r;
        const by = pearlweedHeightAt(bx, bz) + 0.02;

        bubPos[i * 3] = bx;
        bubPos[i * 3 + 1] = by;
        bubPos[i * 3 + 2] = bz;
        bubSpeed[i] = 0.16 + Math.random() * 0.18;
        bubPhase[i] = Math.random() * Math.PI * 2;
        bubSize[i] = 0.032 + Math.random() * 0.036;
        bubAlpha[i] = 0.85;
        bubActive[i] = 1;
      }
      bubSizeAttr.needsUpdate = true;
    }
  };

  const update = (dt: number, time: number) => {
    let anyOrb = false;
    for (let i = 0; i < MAX_ORBS; i++) {
      if (orbAge[i] >= orbLife[i]) continue;
      anyOrb = true;
      orbAge[i] += dt;
      const t = orbAge[i] / orbLife[i];
      if (t >= 1) {
        orbAlpha[i] = 0;
        orbPos[i * 3 + 1] = -999;
        continue;
      }
      // 缓入缓出二次贝塞尔弧线俯冲
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      const inv = 1 - e;
      orbPos[i * 3] =
        inv * inv * orbStart[i * 3] + 2 * inv * e * orbCtrl[i * 3] + e * e * orbEnd[i * 3];
      orbPos[i * 3 + 1] =
        inv * inv * orbStart[i * 3 + 1] +
        2 * inv * e * orbCtrl[i * 3 + 1] +
        e * e * orbEnd[i * 3 + 1];
      orbPos[i * 3 + 2] =
        inv * inv * orbStart[i * 3 + 2] +
        2 * inv * e * orbCtrl[i * 3 + 2] +
        e * e * orbEnd[i * 3 + 2];

      const fadeIn = Math.min(1, t / 0.18);
      const fadeOut = t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1;
      orbAlpha[i] = fadeIn * fadeOut * 0.92;
    }
    if (anyOrb) {
      orbPosAttr.needsUpdate = true;
      orbAlphaAttr.needsUpdate = true;
    }

    let anyBub = false;
    for (let i = 0; i < MAX_BUBBLES; i++) {
      if (!bubActive[i]) continue;
      anyBub = true;
      bubPos[i * 3] += Math.sin(time * 5.2 + bubPhase[i]) * 0.025 * dt;
      bubPos[i * 3 + 1] += bubSpeed[i] * dt;
      bubPos[i * 3 + 2] += Math.cos(time * 4.6 + bubPhase[i]) * 0.025 * dt;

      const distToSurface = WATER_Y - bubPos[i * 3 + 1];
      if (distToSurface <= 0.01) {
        bubActive[i] = 0;
        bubAlpha[i] = 0;
        bubPos[i * 3 + 1] = -999;
      } else {
        bubAlpha[i] = Math.min(0.88, distToSurface * 6.5);
      }
    }
    if (anyBub) {
      bubPosAttr.needsUpdate = true;
      bubAlphaAttr.needsUpdate = true;
    }
  };

  return {
    group,
    emitInputBurst,
    update,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
