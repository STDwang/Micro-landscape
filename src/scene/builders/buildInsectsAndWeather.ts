import * as THREE from 'three';
import { createSeededRandom } from '../../sim/simulation';
import type { InsectAgent, WeatherMode } from '../../sim/types';
import { POOL_RADIUS, WATER_Y } from './buildBasinAndStand';

export interface InsectsAndWeatherResult {
  group: THREE.Group;
  update: (
    insects: InsectAgent[],
    weather: WeatherMode,
    rainIntensity: number,
    isWindowMode: boolean,
    hasWater: boolean,
    dt: number,
    time: number,
    onBirdFlyby?: () => void,
    onRainImpact?: (worldX: number, worldZ: number, dropSize: number) => void,
  ) => void;
  dispose: () => void;
}

/**
 * 程序化生成带细密翅脉、翅痣（pterostigma）与虹彩微光的透明蜻蜓薄翅贴图
 */
function createDragonflyWingTexture(): THREE.CanvasTexture {
  const w = 256;
  const h = 96;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, w, h);

    // 柔和半透明翅膜基底（带微弱青金虹彩）
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(6, h * 0.56);
    ctx.bezierCurveTo(w * 0.25, h * 0.14, w * 0.78, h * 0.08, w - 8, h * 0.42);
    ctx.bezierCurveTo(w * 0.82, h * 0.88, w * 0.32, h * 0.92, 6, h * 0.56);
    ctx.closePath();
    ctx.clip();

    const membraneGrad = ctx.createLinearGradient(0, 0, w, h);
    membraneGrad.addColorStop(0, 'rgba(215, 244, 248, 0.36)');
    membraneGrad.addColorStop(0.55, 'rgba(232, 248, 255, 0.22)');
    membraneGrad.addColorStop(1, 'rgba(255, 232, 198, 0.30)');
    ctx.fillStyle = membraneGrad;
    ctx.fillRect(0, 0, w, h);

    // 主纵脉
    ctx.strokeStyle = 'rgba(72, 92, 88, 0.62)';
    ctx.lineWidth = 1.6;
    for (let v = 0; v < 4; v++) {
      ctx.beginPath();
      ctx.moveTo(6, h * (0.48 + v * 0.05));
      ctx.quadraticCurveTo(w * 0.5, h * (0.24 + v * 0.16), w - 10, h * (0.36 + v * 0.11));
      ctx.stroke();
    }

    // 细密横脉网纹
    ctx.strokeStyle = 'rgba(85, 108, 102, 0.34)';
    ctx.lineWidth = 0.85;
    for (let x = 22; x < w - 16; x += 13) {
      ctx.beginPath();
      ctx.moveTo(x, h * 0.16);
      ctx.lineTo(x + 4, h * 0.86);
      ctx.stroke();
    }

    // 前缘近翅尖深琥珀翅痣（真实蜻蜓标志特征）
    ctx.fillStyle = 'rgba(62, 46, 30, 0.78)';
    ctx.fillRect(w * 0.74, h * 0.16, w * 0.11, h * 0.14);

    ctx.restore();

    // 精致前缘翅框线
    ctx.strokeStyle = 'rgba(55, 72, 68, 0.75)';
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(6, h * 0.56);
    ctx.bezierCurveTo(w * 0.25, h * 0.14, w * 0.78, h * 0.08, w - 8, h * 0.42);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 柔和萤火虫发光晕贴图
 */
function createGlowSpriteTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255, 252, 200, 1.0)');
    g.addColorStop(0.32, 'rgba(202, 245, 96, 0.68)');
    g.addColorStop(0.7, 'rgba(136, 224, 62, 0.16)');
    g.addColorStop(1, 'rgba(136, 224, 62, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 柔和虚化的晴天窗台飞鸟掠影贴图（极柔和模糊剪影，留白写意、绝不穿帮）
 */
function createBirdShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    ctx.filter = 'blur(12px)';
    ctx.fillStyle = 'rgba(26, 20, 14, 0.34)';

    // 展翅飞鸟简影
    ctx.beginPath();
    ctx.ellipse(size * 0.5, size * 0.5, 14, 42, 0, 0, Math.PI * 2);
    ctx.fill();

    // 左翅
    ctx.beginPath();
    ctx.moveTo(size * 0.46, size * 0.44);
    ctx.quadraticCurveTo(size * 0.22, size * 0.26, size * 0.08, size * 0.48);
    ctx.quadraticCurveTo(size * 0.26, size * 0.58, size * 0.46, size * 0.56);
    ctx.closePath();
    ctx.fill();

    // 右翅
    ctx.beginPath();
    ctx.moveTo(size * 0.54, size * 0.44);
    ctx.quadraticCurveTo(size * 0.78, size * 0.26, size * 0.92, size * 0.48);
    ctx.quadraticCurveTo(size * 0.74, size * 0.58, size * 0.54, size * 0.56);
    ctx.closePath();
    ctx.fill();
  }
  return new THREE.CanvasTexture(canvas);
}

interface DragonflyVisual {
  root: THREE.Group;
  foreLeft: THREE.Mesh;
  foreRight: THREE.Mesh;
  hindLeft: THREE.Mesh;
  hindRight: THREE.Mesh;
}

interface FireflyVisual {
  root: THREE.Group;
  abdomenMat: THREE.MeshStandardMaterial;
  haloMat: THREE.SpriteMaterial;
  leftWing: THREE.Mesh;
  rightWing: THREE.Mesh;
}

export function buildInsectsAndWeather(initialInsects: InsectAgent[]): InsectsAndWeatherResult {
  const group = new THREE.Group();
  group.name = 'InsectsAndWeather';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const wingTex = createDragonflyWingTexture();
  const glowTex = createGlowSpriteTexture();
  const birdShadowTex = createBirdShadowTexture();
  textures.push(wingTex, glowTex, birdShadowTex);

  // =========================================================================
  // 1. 精致写实蓝尾豆娘/蜻蜓（金属青蓝分节躯干 + 四片独立翅脉薄翅）
  // =========================================================================
  let dragonflyVisual: DragonflyVisual | null = null;
  const fireflyVisuals = new Map<number, FireflyVisual>();

  const dfThoraxGeo = new THREE.CapsuleGeometry(0.015, 0.032, 6, 10);
  dfThoraxGeo.rotateZ(Math.PI / 2);
  const dfHeadGeo = new THREE.SphereGeometry(0.014, 10, 10);
  const dfEyeGeo = new THREE.SphereGeometry(0.009, 8, 8);
  const dfSegGeo = new THREE.CylinderGeometry(0.0055, 0.0068, 0.030, 8);
  dfSegGeo.rotateZ(Math.PI / 2);

  // 翅根在原点 (0,0,0) 沿 +Z 展开，方便绕 X 轴精准振翅与向上背合
  const dfWingGeo = new THREE.PlaneGeometry(0.042, 0.155);
  dfWingGeo.rotateX(-Math.PI / 2);
  dfWingGeo.rotateY(Math.PI / 2);
  dfWingGeo.translate(0, 0, 0.078);

  geometries.push(dfThoraxGeo, dfHeadGeo, dfEyeGeo, dfSegGeo, dfWingGeo);

  const dfBodyMat = new THREE.MeshPhysicalMaterial({
    color: 0x169cb5,
    metalness: 0.65,
    roughness: 0.22,
    clearcoat: 0.9,
    envMapIntensity: 1.2,
  });
  const dfDarkSegMat = new THREE.MeshStandardMaterial({
    color: 0x142c34,
    metalness: 0.55,
    roughness: 0.28,
  });
  const dfEyeMat = new THREE.MeshPhysicalMaterial({
    color: 0x1e5c4a,
    metalness: 0.35,
    roughness: 0.1,
    clearcoat: 1.0,
  });
  const dfWingMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: wingTex,
    transparent: true,
    opacity: 0.92,
    roughness: 0.14,
    metalness: 0.12,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materials.push(dfBodyMat, dfDarkSegMat, dfEyeMat, dfWingMat);

  // 萤火虫共享几何体
  const ffBodyGeo = new THREE.CapsuleGeometry(0.0085, 0.016, 4, 8);
  ffBodyGeo.rotateZ(Math.PI / 2);
  const ffAbdomenGeo = new THREE.SphereGeometry(0.0095, 8, 8);
  const ffWingGeo = new THREE.PlaneGeometry(0.014, 0.028);
  ffWingGeo.rotateX(-Math.PI / 2);
  ffWingGeo.translate(0, 0, 0.014);
  geometries.push(ffBodyGeo, ffAbdomenGeo, ffWingGeo);

  const ffShellMat = new THREE.MeshStandardMaterial({
    color: 0x2b2016,
    roughness: 0.52,
    metalness: 0.12,
  });
  const ffWingMat = new THREE.MeshBasicMaterial({
    color: 0xfff5d6,
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  materials.push(ffShellMat, ffWingMat);

  for (const ins of initialInsects) {
    if (ins.kind === 'dragonfly') {
      const root = new THREE.Group();
      root.name = 'BlueDamselfly';
      root.visible = false;

      // 胸部 + 头部 + 复眼（朝 +X）
      const thorax = new THREE.Mesh(dfThoraxGeo, dfBodyMat);
      root.add(thorax);

      const head = new THREE.Mesh(dfHeadGeo, dfBodyMat);
      head.position.set(0.032, 0.003, 0);
      root.add(head);

      const eyeL = new THREE.Mesh(dfEyeGeo, dfEyeMat);
      eyeL.position.set(0.037, 0.005, 0.009);
      const eyeR = new THREE.Mesh(dfEyeGeo, dfEyeMat);
      eyeR.position.set(0.037, 0.005, -0.009);
      root.add(eyeL, eyeR);

      // 5 节渐细环纹细腹（沿 -X 延伸）
      for (let s = 0; s < 5; s++) {
        const seg = new THREE.Mesh(dfSegGeo, s % 2 === 0 ? dfBodyMat : dfDarkSegMat);
        seg.position.set(-0.036 - s * 0.028, -0.002 - s * 0.001, 0);
        const taper = 1 - s * 0.09;
        seg.scale.set(1, taper, taper);
        root.add(seg);
      }

      // 四片独立薄翅（前翅略长，后翅略靠后错相振翅）
      const foreLeft = new THREE.Mesh(dfWingGeo, dfWingMat);
      foreLeft.position.set(0.008, 0.011, 0.004);
      const foreRight = new THREE.Mesh(dfWingGeo, dfWingMat);
      foreRight.position.set(0.008, 0.011, -0.004);
      foreRight.scale.z = -1;

      const hindLeft = new THREE.Mesh(dfWingGeo, dfWingMat);
      hindLeft.position.set(-0.008, 0.010, 0.004);
      hindLeft.scale.set(0.92, 1, 0.92);
      const hindRight = new THREE.Mesh(dfWingGeo, dfWingMat);
      hindRight.position.set(-0.008, 0.010, -0.004);
      hindRight.scale.set(0.92, 1, -0.92);

      root.add(foreLeft, foreRight, hindLeft, hindRight);
      group.add(root);

      dragonflyVisual = { root, foreLeft, foreRight, hindLeft, hindRight };
    } else {
      const root = new THREE.Group();
      root.name = `Firefly_${ins.id}`;
      root.visible = false;

      const body = new THREE.Mesh(ffBodyGeo, ffShellMat);
      root.add(body);

      const abdomenMat = new THREE.MeshStandardMaterial({
        color: 0xd9ff66,
        emissive: new THREE.Color('#c6ff4a'),
        emissiveIntensity: 1.6,
        roughness: 0.25,
      });
      materials.push(abdomenMat);

      const abdomen = new THREE.Mesh(ffAbdomenGeo, abdomenMat);
      abdomen.position.set(-0.014, -0.002, 0);
      root.add(abdomen);

      const leftWing = new THREE.Mesh(ffWingGeo, ffWingMat);
      leftWing.position.set(0.002, 0.007, 0.002);
      const rightWing = new THREE.Mesh(ffWingGeo, ffWingMat);
      rightWing.position.set(0.002, 0.007, -0.002);
      rightWing.scale.z = -1;
      root.add(leftWing, rightWing);

      const haloMat = new THREE.SpriteMaterial({
        map: glowTex,
        color: 0xdfff78,
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      materials.push(haloMat);
      const halo = new THREE.Sprite(haloMat);
      halo.position.set(-0.015, 0, 0);
      halo.scale.setScalar(0.16);
      root.add(halo);

      group.add(root);
      fireflyVisuals.set(ins.id, { root, abdomenMat, haloMat, leftWing, rightWing });
    }
  }

  // =========================================================================
  // 2. 真实物理 3D 细雨丝 + 水面撞击水花跳珠（雨滴大小与水花/涟漪一一对应）
  // =========================================================================
  const rainCount = 96;
  const rainRand = createSeededRandom(314159);
  const rainPositions = new Float32Array(rainCount * 6);
  const rainSpeeds = new Float32Array(rainCount);
  const rainSizes = new Float32Array(rainCount);

  const respawnRainDrop = (i: number, yStart: number) => {
    // 约 48% 的雨丝落在水缸及周边焦点区域，其余点缀在窗台空间，雨势密度自然且物理对应
    const inBasinZone = i % 2 === 0;
    const x = inBasinZone
      ? (rainRand() - 0.5) * (POOL_RADIUS * 2.15)
      : (rainRand() - 0.5) * 6.2;
    const z = inBasinZone
      ? (rainRand() - 0.5) * (POOL_RADIUS * 2.15)
      : (rainRand() - 0.5) * 4.4;
    const size = 0.45 + Math.pow(rainRand(), 1.35) * 0.85; // 0.45..1.30
    rainSizes[i] = size;
    rainSpeeds[i] = 3.2 + size * 2.1;
    const len = 0.14 + size * 0.13;

    rainPositions[i * 6] = x;
    rainPositions[i * 6 + 1] = yStart;
    rainPositions[i * 6 + 2] = z;
    rainPositions[i * 6 + 3] = x - 0.028 * size;
    rainPositions[i * 6 + 4] = yStart - len;
    rainPositions[i * 6 + 5] = z + 0.01 * size;
  };

  for (let i = 0; i < rainCount; i++) {
    respawnRainDrop(i, WATER_Y + 0.15 + rainRand() * 3.4);
  }

  const rainGeo = new THREE.BufferGeometry();
  const rainPosAttr = new THREE.BufferAttribute(rainPositions, 3);
  rainPosAttr.setUsage(THREE.DynamicDrawUsage);
  rainGeo.setAttribute('position', rainPosAttr);
  geometries.push(rainGeo);

  const rainMat = new THREE.LineBasicMaterial({
    color: 0xdce8f2,
    transparent: true,
    opacity: 0.28,
    depthWrite: false,
  });
  materials.push(rainMat);

  const rainLines = new THREE.LineSegments(rainGeo, rainMat);
  rainLines.name = 'AmbientRainStreaks';
  rainLines.visible = false;
  rainLines.renderOrder = 7;
  group.add(rainLines);

  // 物理水花跳珠粒子池（每次雨滴撞击水面，按 dropSize 弹出 3~5 颗受重力抛物线下落的微水珠）
  const maxSplashDroplets = 120;
  const spPos = new Float32Array(maxSplashDroplets * 3);
  const spVel = new Float32Array(maxSplashDroplets * 3);
  const spAge = new Float32Array(maxSplashDroplets);
  const spLife = new Float32Array(maxSplashDroplets);
  const spAlpha = new Float32Array(maxSplashDroplets);
  const spSize = new Float32Array(maxSplashDroplets);
  for (let i = 0; i < maxSplashDroplets; i++) {
    spPos[i * 3 + 1] = -999;
    spAge[i] = 99;
    spLife[i] = 1;
    spAlpha[i] = 0;
  }

  const splashGeo = new THREE.BufferGeometry();
  const spPosAttr = new THREE.BufferAttribute(spPos, 3);
  const spAlphaAttr = new THREE.BufferAttribute(spAlpha, 1);
  const spSizeAttr = new THREE.BufferAttribute(spSize, 1);
  spPosAttr.setUsage(THREE.DynamicDrawUsage);
  spAlphaAttr.setUsage(THREE.DynamicDrawUsage);
  spSizeAttr.setUsage(THREE.DynamicDrawUsage);
  splashGeo.setAttribute('position', spPosAttr);
  splashGeo.setAttribute('aAlpha', spAlphaAttr);
  splashGeo.setAttribute('aSize', spSizeAttr);
  geometries.push(splashGeo);

  const splashMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      attribute float aSize;
      varying float vAlpha;
      void main() {
        vAlpha = aAlpha;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = aSize * (220.0 / max(-mv.z, 0.5));
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vAlpha;
      void main() {
        if (vAlpha <= 0.01) discard;
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float alpha = smoothstep(0.5, 0.12, d) * vAlpha;
        gl_FragColor = vec4(0.92, 0.97, 1.0, alpha);
      }
    `,
  });
  materials.push(splashMat);

  const splashPoints = new THREE.Points(splashGeo, splashMat);
  splashPoints.name = 'RainWaterSplashes';
  splashPoints.frustumCulled = false;
  splashPoints.renderOrder = 8;
  group.add(splashPoints);

  let splashCursor = 0;
  const emitWaterSplash = (wx: number, wz: number, dropSize: number) => {
    const count = dropSize > 0.9 ? 5 : 3;
    for (let k = 0; k < count; k++) {
      const idx = splashCursor;
      splashCursor = (splashCursor + 1) % maxSplashDroplets;
      const a = (k / count) * Math.PI * 2 + Math.random() * 0.9;
      const horiz = (0.14 + Math.random() * 0.22) * dropSize;
      spPos[idx * 3] = wx;
      spPos[idx * 3 + 1] = WATER_Y + 0.008;
      spPos[idx * 3 + 2] = wz;
      spVel[idx * 3] = Math.cos(a) * horiz;
      spVel[idx * 3 + 1] = (0.42 + Math.random() * 0.38) * dropSize;
      spVel[idx * 3 + 2] = Math.sin(a) * horiz;
      spAge[idx] = 0;
      spLife[idx] = 0.24 + dropSize * 0.16;
      spSize[idx] = 0.045 + dropSize * 0.05;
      spAlpha[idx] = 0.85;
    }
  };

  // =========================================================================
  // 3. 晴天偶发窗台飞鸟柔和掠影（零穿帮写意生机）
  // =========================================================================
  const birdShadowGeo = new THREE.PlaneGeometry(1.9, 1.9);
  birdShadowGeo.rotateX(-Math.PI / 2);
  geometries.push(birdShadowGeo);

  const birdShadowMat = new THREE.MeshBasicMaterial({
    map: birdShadowTex,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  materials.push(birdShadowMat);

  const birdShadowMesh = new THREE.Mesh(birdShadowGeo, birdShadowMat);
  birdShadowMesh.name = 'WindowBirdFlybyShadow';
  birdShadowMesh.position.set(-5, 0.02, 0.2);
  birdShadowMesh.rotation.y = 0.35;
  birdShadowMesh.renderOrder = 3;
  birdShadowMesh.visible = false;
  group.add(birdShadowMesh);

  let nextBirdFlybyTime = 14.0;
  let birdFlybyProgress = -1; // >= 0 表示正在掠过

  const update = (
    insects: InsectAgent[],
    weather: WeatherMode,
    rainIntensity: number,
    isWindowMode: boolean,
    hasWater: boolean,
    dt: number,
    time: number,
    onBirdFlyby?: () => void,
    onRainImpact?: (worldX: number, worldZ: number, dropSize: number) => void,
  ) => {
    // 1) 更新豆娘与萤火虫 3D 形态与振翅
    for (const ins of insects) {
      if (ins.kind === 'dragonfly' && dragonflyVisual) {
        dragonflyVisual.root.visible = ins.active;
        if (!ins.active) continue;

        dragonflyVisual.root.position.set(ins.x, ins.y, ins.z);
        dragonflyVisual.root.rotation.y = -ins.heading;
        // 俯冲点水时微前倾，停歇时略微抬头翘尾
        const pitch =
          ins.behavior === 'skimming' ? -0.26 : ins.behavior === 'perching' ? 0.14 : -0.05;
        dragonflyVisual.root.rotation.z = pitch;

        // 真实前后翅错相振翅 + 停歇时向上背合收拢
        const flapAmp = (1 - ins.wingFold * 0.88) * 0.56;
        const foldBias = ins.wingFold * 0.88;
        const foreFlap = Math.sin(ins.wingPhase) * flapAmp + foldBias;
        const hindFlap = Math.sin(ins.wingPhase - 1.05) * flapAmp + foldBias;

        dragonflyVisual.foreLeft.rotation.x = -foreFlap;
        dragonflyVisual.foreRight.rotation.x = foreFlap;
        dragonflyVisual.hindLeft.rotation.x = -hindFlap;
        dragonflyVisual.hindRight.rotation.x = hindFlap;
      } else if (ins.kind === 'firefly') {
        const vis = fireflyVisuals.get(ins.id);
        if (!vis) continue;
        vis.root.visible = ins.active;
        if (!ins.active) continue;

        vis.root.position.set(ins.x, ins.y, ins.z);
        vis.root.rotation.y = -ins.heading;

        const ffFlap = Math.sin(ins.wingPhase) * 0.55;
        vis.leftWing.rotation.x = -ffFlap;
        vis.rightWing.rotation.x = ffFlap;

        const g = ins.glowIntensity;
        vis.abdomenMat.emissiveIntensity = 0.15 + g * 2.4;
        vis.haloMat.opacity = g * 0.85;
      }
    }

    // 2) 更新物理 3D 细雨丝（按连续 rainIntensity 0..1 控制雨丝数量、透明度与水花频率，实现渐起渐收）
    const activeRainCount = Math.floor(rainCount * Math.max(0, Math.min(1, rainIntensity)));
    const isRain = activeRainCount > 0;
    rainLines.visible = isRain;
    rainMat.opacity = 0.06 + 0.24 * rainIntensity;
    if (isRain) {
      for (let i = 0; i < rainCount; i++) {
        if (i >= activeRainCount) {
          // 随雨势变小，多余雨丝平滑藏到视野外
          rainPositions[i * 6 + 1] = -999;
          rainPositions[i * 6 + 4] = -999;
          continue;
        }
        if (rainPositions[i * 6 + 1] < -100) {
          respawnRainDrop(i, WATER_Y + 0.6 + rainRand() * 3.0);
        }
        const speed = rainSpeeds[i];
        const size = rainSizes[i] * (0.65 + 0.35 * rainIntensity);
        const len = 0.14 + size * 0.13;
        const prevTipY = rainPositions[i * 6 + 4];
        const x = rainPositions[i * 6] - speed * 0.085 * dt;
        const y = rainPositions[i * 6 + 1] - speed * dt;
        const z = rainPositions[i * 6 + 2] + speed * 0.03 * dt;
        const tipY = y - len;

        // 精确物理撞击缸内水面：生成对应大小的水花跳珠与同心圆涟漪，并立即复位雨丝
        const radial = Math.hypot(x, z);
        if (hasWater && prevTipY >= WATER_Y && tipY < WATER_Y && radial < POOL_RADIUS * 0.93) {
          emitWaterSplash(x, z, size);
          onRainImpact?.(x, z, size);
          respawnRainDrop(i, 3.3 + rainRand() * 0.9);
          continue;
        }

        if (tipY < 0.02) {
          respawnRainDrop(i, 3.4 + rainRand() * 0.9);
          continue;
        }

        rainPositions[i * 6] = x;
        rainPositions[i * 6 + 1] = y;
        rainPositions[i * 6 + 2] = z;
        rainPositions[i * 6 + 3] = x - 0.028 * size;
        rainPositions[i * 6 + 4] = tipY;
        rainPositions[i * 6 + 5] = z + 0.01 * size;
      }
      rainPosAttr.needsUpdate = true;
    }

    // 更新抛物线水花跳珠重力物理
    let anySplash = false;
    for (let i = 0; i < maxSplashDroplets; i++) {
      if (spAge[i] >= spLife[i]) continue;
      anySplash = true;
      spAge[i] += dt;
      const t = spAge[i] / spLife[i];
      if (t >= 1) {
        spAlpha[i] = 0;
        spPos[i * 3 + 1] = -999;
        continue;
      }
      spVel[i * 3 + 1] -= 3.6 * dt; // 重力加速度
      spPos[i * 3] += spVel[i * 3] * dt;
      spPos[i * 3 + 1] = Math.max(WATER_Y + 0.002, spPos[i * 3 + 1] + spVel[i * 3 + 1] * dt);
      spPos[i * 3 + 2] += spVel[i * 3 + 2] * dt;
      spAlpha[i] = (1 - t) * 0.85;
    }
    if (anySplash) {
      spPosAttr.needsUpdate = true;
      spAlphaAttr.needsUpdate = true;
      spSizeAttr.needsUpdate = true;
    }

    // 3) 晴天窗台偶发飞鸟柔和掠影 + 远鸟鸣
    if (weather === 'sunny' && isWindowMode) {
      if (birdFlybyProgress < 0 && time >= nextBirdFlybyTime) {
        birdFlybyProgress = 0;
        nextBirdFlybyTime = time + 20 + ((time * 3.7) % 12);
        onBirdFlyby?.();
      }
      if (birdFlybyProgress >= 0) {
        birdFlybyProgress += dt / 1.55;
        if (birdFlybyProgress >= 1) {
          birdFlybyProgress = -1;
          birdShadowMesh.visible = false;
          birdShadowMat.opacity = 0;
        } else {
          birdShadowMesh.visible = true;
          birdShadowMesh.position.x = THREE.MathUtils.lerp(-4.6, 4.8, birdFlybyProgress);
          birdShadowMesh.position.z = THREE.MathUtils.lerp(1.4, -1.2, birdFlybyProgress);
          birdShadowMat.opacity = Math.sin(birdFlybyProgress * Math.PI) * 0.52;
        }
      }
    } else {
      birdFlybyProgress = -1;
      birdShadowMesh.visible = false;
      birdShadowMat.opacity = 0;
    }
  };

  return {
    group,
    update,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
