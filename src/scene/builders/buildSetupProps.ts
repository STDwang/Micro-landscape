import * as THREE from 'three';
import { createSeededRandom } from '../../sim/simulation';
import type { SetupStage } from '../../sim/types';
import { BASIN_OUTER_RIM_RADIUS, BASIN_RIM_Y, POOL_RADIUS, WATER_Y } from './buildBasinAndStand';

export interface SetupPropsResult {
  group: THREE.Group;
  updateState: (
    stage: SetupStage,
    stageAnimProgress: number,
    growthProgress: number,
    time: number,
  ) => void;
  setPointerInteraction: (worldPos: THREE.Vector3, strength: number) => void;
  dispose: () => void;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

/**
 * 程序化生成柔顺白洗脸巾的微棉织物纹理（低饱和暖白，带细密压花格纹）
 */
function createTowelTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#e6e1d6';
    ctx.fillRect(0, 0, size, size);

    // 细密珍珠纹/棉纤维压花
    for (let y = 0; y < size; y += 8) {
      for (let x = 0; x < size; x += 8) {
        const offset = (y / 8) % 2 === 0 ? 0 : 4;
        ctx.fillStyle = 'rgba(190, 184, 172, 0.36)';
        ctx.beginPath();
        ctx.arc((x + offset) % size, y, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // 底部微湿吸水变暗渐变
    const grad = ctx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, 'rgba(255, 255, 255, 0.04)');
    grad.addColorStop(0.5, 'rgba(145, 138, 126, 0.14)');
    grad.addColorStop(1, 'rgba(82, 88, 78, 0.42)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.repeat.set(7, 1);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 极轻量 3 段弯曲苔藓绒丝几何体（单根仅 6 个三角形，支持数千根高密度实例化）
 * UV.y 从根部 0.0 到尖端 1.0，用于根暗尖亮渐变与风吹/拨草顶点弯曲
 */
function createMossFilamentGeometry(): THREE.BufferGeometry {
  const segs = 3;
  const length = 0.088;
  const baseHalfW = 0.0046;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const halfW = baseHalfW * Math.pow(1 - t * 0.86, 1.1);
    const y = t * length;
    // 自然向外微弯的丝状弧度
    const z = t * t * 0.036;
    const xCurve = Math.sin(t * Math.PI) * 0.005;

    positions.push(-halfW + xCurve, y, z);
    positions.push(halfW + xCurve, y, z);
    uvs.push(0, t);
    uvs.push(1, t);

    if (i < segs) {
      const row = i * 2;
      indices.push(row, row + 1, row + 2);
      indices.push(row + 1, row + 3, row + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 给高密度丝状苔藓附加根部暗部 AO、尖端琥珀微光、微风轻拂与鼠标拨开交互着色器
 */
function applyMossFilamentShader(
  material: THREE.MeshStandardMaterial,
  uniforms: {
    uTime: { value: number };
    uGrowth: { value: number };
    uPointerWorldPos: { value: THREE.Vector3 };
    uPointerStrength: { value: number };
  },
): void {
  material.customProgramCacheKey = () => 'caterpillar-moss-filament-v1';
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uGrowth = uniforms.uGrowth;
    shader.uniforms.uPointerWorldPos = uniforms.uPointerWorldPos;
    shader.uniforms.uPointerStrength = uniforms.uPointerStrength;

    shader.vertexShader =
      /* glsl */ `
      uniform float uTime;
      uniform float uGrowth;
      uniform vec3 uPointerWorldPos;
      uniform float uPointerStrength;
      varying float vMossTip;
      ` + shader.vertexShader;

    shader.vertexShader = shader.vertexShader.replace(
      '#include <begin_vertex>',
      /* glsl */ `
      #include <begin_vertex>
      vMossTip = uv.y;

      vec4 mInstOrigin = vec4(0.0, 0.0, 0.0, 1.0);
      #ifdef USE_INSTANCING
        mInstOrigin = instanceMatrix * mInstOrigin;
      #endif
      vec3 mWorldOrigin = (modelMatrix * mInstOrigin).xyz;

      // 随吸水成长，绒丝微微舒展变丰满
      transformed.y *= (0.76 + 0.34 * uGrowth);

      // 微风轻拂苔藓尖端
      float mPhase = uTime * 1.65 + mWorldOrigin.x * 3.4 + mWorldOrigin.z * 3.1;
      transformed.x += sin(mPhase) * 0.0055 * uv.y;
      transformed.z += cos(mPhase * 0.9) * 0.0045 * uv.y;

      // 鼠标拂过时，毛茸茸苔藓丝顺滑向四周分开
      vec3 mDelta = mWorldOrigin - uPointerWorldPos;
      float mDist = length(mDelta.xz);
      float mVert = smoothstep(0.85, 0.12, abs(mDelta.y));
      float mPart = smoothstep(0.55, 0.04, mDist) * mVert * uPointerStrength;
      if (mPart > 0.001) {
        vec2 mDir = mDist > 0.001 ? normalize(mDelta.xz) : vec2(1.0, 0.0);
        vec3 mPush = vec3(mDir.x * 0.075 * mPart, -0.022 * mPart, mDir.y * 0.075 * mPart);
        #ifdef USE_INSTANCING
          transformed += (transpose(mat3(instanceMatrix)) * mPush) * (0.2 + 0.8 * uv.y);
        #else
          transformed += mPush * (0.2 + 0.8 * uv.y);
        #endif
      }
      `,
    );

    shader.fragmentShader =
      /* glsl */ `
      uniform float uGrowth;
      varying float vMossTip;
      ` + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <color_fragment>',
      /* glsl */ `
      #include <color_fragment>
      // 根部压暗出绒毯深色缝隙 AO，尖端呈现水润火焰橙金光泽
      float rootAO = mix(0.24, 1.08, smoothstep(0.0, 0.88, vMossTip));
      vec3 warmAmberTip = vec3(0.95, 0.42, 0.08);
      diffuseColor.rgb *= rootAO;
      diffuseColor.rgb = mix(diffuseColor.rgb, warmAmberTip, smoothstep(0.55, 1.0, vMossTip) * (0.22 + 0.34 * uGrowth));
      `,
    );
  };
}

/**
 * 构建古法生态缸开缸 5 步道具与巅峰小白花：
 * 1. 火山石 + 黑水草泥底床
 * 2. 缓流注水缓冲膜
 * 3. 缸沿外折白洗脸巾（随吸水与爆盆自然浸润融合）
 * 4. 高密度极细弯曲绒丝橙红“毛毛虫苔藓”花环（支持鼠标拂过拨开）
 * 5. 巅峰霎那奶白水草小花
 */
export function buildSetupProps(isSoftwareGl: boolean = false): SetupPropsResult {
  const group = new THREE.Group();
  group.name = 'SetupStageProps';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];
  const rand = createSeededRandom(55109);

  // =========================================================================
  // 1. 铺底床：黑水草泥底盘 + 火山石 & 水草泥颗粒 (Stage >= 1)
  // =========================================================================
  const substrateGroup = new THREE.Group();
  substrateGroup.name = 'VolcanicSubstrateBed';
  group.add(substrateGroup);

  const bedGeo = new THREE.CylinderGeometry(POOL_RADIUS * 0.94, POOL_RADIUS * 0.72, 0.16, 48, 3);
  const bedPos = bedGeo.attributes.position;
  for (let i = 0; i < bedPos.count; i++) {
    const y = bedPos.getY(i);
    if (y > 0) {
      const x = bedPos.getX(i);
      const z = bedPos.getZ(i);
      const bump =
        Math.sin(x * 3.2 + z * 2.6) * 0.024 +
        Math.cos(x * 5.1 - z * 4.2) * 0.015;
      bedPos.setY(i, y + bump);
    }
  }
  bedGeo.computeVertexNormals();
  geometries.push(bedGeo);

  const bedMat = new THREE.MeshStandardMaterial({
    color: 0x261f1b,
    roughness: 0.94,
    metalness: 0.03,
  });
  materials.push(bedMat);
  const bedMesh = new THREE.Mesh(bedGeo, bedMat);
  bedMesh.position.y = 0.20;
  bedMesh.receiveShadow = true;
  substrateGroup.add(bedMesh);

  const pebbleGeo = new THREE.DodecahedronGeometry(0.036, 1);
  geometries.push(pebbleGeo);
  const pebbleMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.9,
    metalness: 0.04,
  });
  materials.push(pebbleMat);

  const pebbleCount = 420;
  const pebbleMesh = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
  pebbleMesh.name = 'VolcanicPebblesAndAquasoil';
  pebbleMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  const darkSoil = new THREE.Color('#1f1a17');
  const volcanicRed = new THREE.Color('#5a2c22');
  const volcanicBrown = new THREE.Color('#3d2b24');

  for (let i = 0; i < pebbleCount; i++) {
    const angle = rand() * Math.PI * 2;
    const r = Math.sqrt(rand()) * (POOL_RADIUS * 0.88);
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const isVolcanic = rand() < 0.38;
    const s = isVolcanic ? 0.85 + rand() * 1.15 : 0.48 + rand() * 0.55;
    const y = 0.35 + (isVolcanic ? 0.014 : 0.004) + Math.sin(x * 3.2 + z * 2.6) * 0.02;

    dummy.position.set(x, y, z);
    dummy.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
    dummy.scale.set(
      s * (0.85 + rand() * 0.35),
      s * (0.65 + rand() * 0.3),
      s * (0.85 + rand() * 0.35),
    );
    dummy.updateMatrix();
    pebbleMesh.setMatrixAt(i, dummy.matrix);

    if (isVolcanic) {
      color.lerpColors(volcanicBrown, volcanicRed, rand());
    } else {
      color.copy(darkSoil).offsetHSL(0, 0, (rand() - 0.5) * 0.04);
    }
    pebbleMesh.setColorAt(i, color);
  }
  pebbleMesh.instanceMatrix.needsUpdate = true;
  if (pebbleMesh.instanceColor) pebbleMesh.instanceColor.needsUpdate = true;
  substrateGroup.add(pebbleMesh);

  // =========================================================================
  // 2. 缓流注水缓冲膜 (仅在 Stage === 2 动画期间浮现并柔和淡出)
  // =========================================================================
  const filmGeo = new THREE.CircleGeometry(POOL_RADIUS * 0.82, 40);
  filmGeo.rotateX(-Math.PI / 2);
  geometries.push(filmGeo);
  const filmMat = new THREE.MeshPhysicalMaterial({
    color: 0xeef7f5,
    roughness: 0.28,
    metalness: 0.0,
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  materials.push(filmMat);
  const bufferFilmMesh = new THREE.Mesh(filmGeo, filmMat);
  bufferFilmMesh.name = 'WaterBufferFilm';
  bufferFilmMesh.position.y = 0.42;
  bufferFilmMesh.renderOrder = 3;
  group.add(bufferFilmMesh);

  // =========================================================================
  // 3. 缸沿外折白洗脸巾 (Stage >= 3，随吸水与爆盆自然变湿浸润，不再刺眼死白)
  // =========================================================================
  const towelGroup = new THREE.Group();
  towelGroup.name = 'RimCottonTowel';
  group.add(towelGroup);

  const towelTex = createTowelTexture();
  textures.push(towelTex);

  const towelProfile = [
    new THREE.Vector2(1.70, 0.74),
    new THREE.Vector2(1.74, 0.96),
    new THREE.Vector2(1.77, 1.044),
    new THREE.Vector2(1.855, 1.066),
    new THREE.Vector2(1.93, 1.036),
    new THREE.Vector2(1.942, 0.955),
    new THREE.Vector2(1.912, 0.84),
    new THREE.Vector2(1.868, 0.76),
  ];
  const towelGeo = new THREE.LatheGeometry(towelProfile, 84);
  towelGeo.computeVertexNormals();
  geometries.push(towelGeo);

  const dryTowelColor = new THREE.Color('#ece7dc');
  const wetTowelColor = new THREE.Color('#847f74');
  const towelMat = new THREE.MeshStandardMaterial({
    color: dryTowelColor.clone(),
    map: towelTex,
    roughness: 0.9,
    metalness: 0.0,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.92,
  });
  materials.push(towelMat);

  const towelMesh = new THREE.Mesh(towelGeo, towelMat);
  towelMesh.castShadow = true;
  towelMesh.receiveShadow = true;
  towelGroup.add(towelMesh);

  // =========================================================================
  // 4. 高密度极细绒丝橙红“毛毛虫苔藓”花环 (Stage >= 4)
  // =========================================================================
  const mossGroup = new THREE.Group();
  mossGroup.name = 'OrangeCaterpillarMossRing';
  group.add(mossGroup);

  const mossUniforms = {
    uTime: { value: 0 },
    uGrowth: { value: 0.5 },
    uPointerWorldPos: { value: new THREE.Vector3(99, 99, 99) },
    uPointerStrength: { value: 0 },
  };

  const mossFilamentGeo = createMossFilamentGeometry();
  geometries.push(mossFilamentGeo);

  const mossMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.02,
    side: THREE.DoubleSide,
    emissive: new THREE.Color('#6b1f05'),
    emissiveIntensity: 0.06,
  });
  applyMossFilamentShader(mossMat, mossUniforms);
  materials.push(mossMat);

  // 团簇 + 细丝排布：先布 135 个苔藓绒团中心，每团放射状密铺细丝，形成天鹅绒质感
  const clusterCount = 135;
  const bladesPerCluster = isSoftwareGl ? 18 : 48;
  const totalBlades = clusterCount * bladesPerCluster;
  const mossMesh = new THREE.InstancedMesh(mossFilamentGeo, mossMat, totalBlades);
  mossMesh.name = 'CaterpillarMossFilaments';
  mossMesh.receiveShadow = true;

  const deepRust = new THREE.Color('#5c240c');
  const flameOrange = new THREE.Color('#cf4714');
  const mossyOlive = new THREE.Color('#5a5e1e');
  const amberTip = new THREE.Color('#eb8626');

  let idx = 0;
  for (let c = 0; c < clusterCount; c++) {
    const baseAngle = (c / clusterCount) * Math.PI * 2 + (rand() - 0.5) * 0.05;
    const frontFactor = Math.max(0, Math.sin(baseAngle));
    const frontOpen = Math.pow(frontFactor, 2.8);
    // 在缸沿外唇与洗脸巾上沿交界处形成错落起伏的苔藓绒带
    const clusterR = BASIN_OUTER_RIM_RADIUS - 0.02 + (rand() - 0.42) * 0.11;
    const clusterDrop = (0.02 + rand() * 0.16) * (0.55 + 0.45 * (1 - frontOpen));
    const clusterY = BASIN_RIM_Y + 0.015 - clusterDrop;
    const clusterRadius = 0.055 + rand() * 0.055;

    for (let b = 0; b < bladesPerCluster; b++) {
      const aLocal = rand() * Math.PI * 2;
      const rLocal = Math.sqrt(rand()) * clusterRadius;
      const worldAngle = baseAngle + (Math.cos(aLocal) * rLocal) / clusterR;
      const r = clusterR + Math.sin(aLocal) * rLocal * 0.48;
      const y = clusterY + (rand() - 0.5) * 0.065;

      dummy.position.set(Math.cos(worldAngle) * r, y, Math.sin(worldAngle) * r);

      // 绒丝沿缸壁法线向外、微微向下垂散并带蓬松随机角度
      const outwardYaw = Math.atan2(Math.cos(worldAngle), Math.sin(worldAngle));
      const tiltOut = 0.52 + rand() * 0.85;
      dummy.rotation.set(
        tiltOut,
        outwardYaw + (rand() - 0.5) * 1.1,
        (rand() - 0.5) * 0.65,
      );

      const lenScale = (0.68 + rand() * 0.92) * (1 - frontOpen * 0.22);
      const wScale = 0.72 + rand() * 0.65;
      dummy.scale.set(wScale, lenScale, wScale);
      dummy.updateMatrix();
      mossMesh.setMatrixAt(idx, dummy.matrix);

      // 80% 橙红毛毛虫苔藓 + 20% 过渡橄榄青苔底色，避免色块单调
      const roll = rand();
      if (roll < 0.20) {
        color.lerpColors(mossyOlive, deepRust, rand() * 0.7);
      } else if (roll < 0.55) {
        color.lerpColors(deepRust, flameOrange, rand());
      } else {
        color.lerpColors(flameOrange, amberTip, rand());
      }
      mossMesh.setColorAt(idx, color);
      idx++;
    }
  }
  mossMesh.instanceMatrix.needsUpdate = true;
  if (mossMesh.instanceColor) mossMesh.instanceColor.needsUpdate = true;
  mossMesh.computeBoundingSphere();
  mossGroup.add(mossMesh);

  // =========================================================================
  // 5. 巅峰霎那小白花 (仅在 Stage === 5 且 growthProgress > 0.78 时绽放)
  // =========================================================================
  const blossomGroup = new THREE.Group();
  blossomGroup.name = 'PeakMomentBlossoms';
  group.add(blossomGroup);

  const petalGeo = new THREE.CircleGeometry(0.022, 7);
  geometries.push(petalGeo);
  const petalMat = new THREE.MeshStandardMaterial({
    color: 0xfffdf5,
    emissive: new THREE.Color('#fff2c6'),
    emissiveIntensity: 0.36,
    roughness: 0.45,
    side: THREE.DoubleSide,
  });
  materials.push(petalMat);

  const stamenGeo = new THREE.SphereGeometry(0.0085, 8, 8);
  geometries.push(stamenGeo);
  const stamenMat = new THREE.MeshStandardMaterial({
    color: 0xffcf48,
    emissive: new THREE.Color('#ffaa1d'),
    emissiveIntensity: 0.45,
    roughness: 0.35,
  });
  materials.push(stamenMat);

  interface BlossomItem {
    pivot: THREE.Group;
    threshold: number;
    baseScale: number;
    phase: number;
  }

  const blossoms: BlossomItem[] = [];
  const blossomAngles = [
    -0.55, -0.92, -1.35, -1.78, -2.18, -2.62, 0.12, 0.42, 2.75, 3.05, -0.22, -1.12, -2.42, 0.72,
    2.48, -1.56,
  ];

  for (let i = 0; i < blossomAngles.length; i++) {
    const a = blossomAngles[i] + (rand() - 0.5) * 0.12;
    const r = 1.62 + rand() * 0.34;
    const y = BASIN_RIM_Y + 0.22 + rand() * 0.14;

    const flower = new THREE.Group();
    flower.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    flower.rotation.set((rand() - 0.5) * 0.35, rand() * Math.PI * 2, (rand() - 0.5) * 0.35);

    for (let p = 0; p < 5; p++) {
      const pa = (p / 5) * Math.PI * 2;
      const petal = new THREE.Mesh(petalGeo, petalMat);
      petal.position.set(Math.cos(pa) * 0.017, 0.004, Math.sin(pa) * 0.017);
      petal.rotation.set(-Math.PI * 0.42, -pa, 0);
      flower.add(petal);
    }

    const stamen = new THREE.Mesh(stamenGeo, stamenMat);
    stamen.position.y = 0.008;
    flower.add(stamen);

    flower.scale.setScalar(0.0001);
    blossomGroup.add(flower);

    blossoms.push({
      pivot: flower,
      threshold: 0.78 + (i / blossomAngles.length) * 0.17,
      baseScale: 0.85 + rand() * 0.45,
      phase: rand() * Math.PI * 2,
    });
  }

  const setPointerInteraction = (worldPos: THREE.Vector3, strength: number) => {
    mossUniforms.uPointerWorldPos.value.copy(worldPos);
    mossUniforms.uPointerStrength.value = strength;
  };

  const updateState = (
    _stage: SetupStage,
    _stageAnimProgress: number,
    evolution: number,
    time: number,
  ) => {
    const smoothRange = (v: number, a: number, b: number) => {
      const t = Math.max(0, Math.min(1, (v - a) / Math.max(1e-4, b - a)));
      return t * t * (3 - 2 * t);
    };

    mossUniforms.uTime.value = time;

    // 1. 底床火山石与水草泥 (0.01 -> 0.16 平滑浮现铺平，无突兀跳变)
    const bedT = smoothRange(evolution, 0.01, 0.16);
    substrateGroup.visible = bedT > 0.005;
    if (substrateGroup.visible) {
      substrateGroup.position.y = THREE.MathUtils.lerp(-0.16, 0, bedT);
      substrateGroup.scale.set(
        THREE.MathUtils.lerp(0.72, 1, bedT),
        THREE.MathUtils.lerp(0.15, 1, bedT),
        THREE.MathUtils.lerp(0.72, 1, bedT),
      );
    }

    // 2. 缓流缓冲膜 (0.12 -> 0.30 注水漫升过程中柔和出现再淡出)
    const waterT = smoothRange(evolution, 0.12, 0.32);
    if (waterT > 0.04 && waterT < 0.92) {
      bufferFilmMesh.visible = true;
      const bell = Math.sin(waterT * Math.PI);
      filmMat.opacity = bell * 0.38;
      bufferFilmMesh.position.y = THREE.MathUtils.lerp(0.28, WATER_Y - 0.08, waterT);
    } else {
      bufferFilmMesh.visible = false;
      filmMat.opacity = 0;
    }

    // 3. 缸沿外折白洗脸巾 (0.24 -> 0.40 柔和贴合显现，随后随 0.40 -> 0.72 自然吸湿浸润融合)
    const towelAppear = smoothRange(evolution, 0.24, 0.40);
    const towelSoak = smoothRange(evolution, 0.40, 0.74);
    towelGroup.visible = towelAppear > 0.01;
    if (towelGroup.visible) {
      towelGroup.position.y = THREE.MathUtils.lerp(0.10, 0, towelAppear);
      towelGroup.scale.set(
        THREE.MathUtils.lerp(1.03, 1, towelAppear),
        THREE.MathUtils.lerp(0.45, 1, towelAppear),
        THREE.MathUtils.lerp(1.03, 1, towelAppear),
      );
      towelMat.color.lerpColors(dryTowelColor, wetTowelColor, towelSoak);
      towelMat.opacity = towelAppear * THREE.MathUtils.lerp(0.88, 0.36, towelSoak);
    }

    // 4. 高密度丝状橙红毛毛虫苔藓环 (0.34 -> 0.58 平滑舒展长出)
    const mossT = smoothRange(evolution, 0.34, 0.58);
    mossGroup.visible = mossT > 0.01;
    if (mossGroup.visible) {
      mossGroup.position.y = 0;
      mossGroup.scale.set(
        THREE.MathUtils.lerp(0.92, 1, mossT),
        Math.max(0.02, mossT),
        THREE.MathUtils.lerp(0.92, 1, mossT),
      );
      mossUniforms.uGrowth.value = mossT * (0.45 + 0.55 * evolution);
      mossMat.emissiveIntensity = 0.04 + mossT * 0.16;
    }

    // 5. 巅峰霎那小白花 (0.84 -> 1.0 悄然绽放，倒转时优雅合拢)
    const showBlossoms = evolution > 0.80;
    blossomGroup.visible = showBlossoms;
    if (showBlossoms) {
      for (const item of blossoms) {
        const bloomT = THREE.MathUtils.clamp((evolution - item.threshold) / 0.14, 0, 1);
        const easedBloom = easeOutCubic(bloomT);
        const sway = Math.sin(time * 1.8 + item.phase) * 0.04;
        item.pivot.scale.setScalar(Math.max(0.0001, easedBloom * item.baseScale));
        item.pivot.rotation.z = sway;
      }
    }
  };

  return {
    group,
    updateState,
    setPointerInteraction,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
