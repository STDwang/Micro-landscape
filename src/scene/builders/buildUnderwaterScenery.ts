import * as THREE from 'three';
import { createSeededRandom } from '../../sim/simulation';
import type { FoodPellet, SetupStage } from '../../sim/types';
import {
  applyUnderwaterCausticsShader,
  type CausticsUniforms,
} from '../shaders';
import { pearlweedHeightAt } from './buildPearlweedAndWater';

export interface UnderwaterSceneryResult {
  group: THREE.Group;
  update: (
    evolution: number,
    time: number,
    foodPellets: FoodPellet[],
  ) => void;
  dispose: () => void;
}

/**
 * 雕琢一块具有自然风化岩层棱角的青龙石几何体
 */
function createSeiryuRockGeometry(
  rx: number,
  ry: number,
  rz: number,
  seed: number,
): THREE.BufferGeometry {
  const rand = createSeededRandom(seed);
  const geo = new THREE.IcosahedronGeometry(1, 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);

  const deepSlate = new THREE.Color('#2d3338');
  const lightVein = new THREE.Color('#5a6368');
  const wetMoss = new THREE.Color('#255c24');
  const brightMoss = new THREE.Color('#4d8e2e');
  const col = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);

    // 阶梯状岩石层理 + 轻微尖锐折面
    const strata = Math.sin(vy * 5.4 + vx * 2.1 + seed) * 0.14;
    const crag =
      Math.cos(vx * 3.8 - vz * 3.2 + seed * 0.7) * 0.11 +
      Math.sin(vz * 5.2 + vy * 2.9) * 0.07;
    const flatBottom = vy < -0.35 ? 0.55 : 1.0;

    const nx = vx * rx * (1 + strata + crag);
    const ny = vy * ry * flatBottom * (1 + crag * 0.6);
    const nz = vz * rz * (1 - strata * 0.5 + crag);
    pos.setXYZ(i, nx, ny, nz);

    // 顶部朝上面自然长满湿润深绿青苔，侧面露出深灰青龙石白纹
    const topMask = THREE.MathUtils.clamp((vy - 0.12) / 0.55, 0, 1);
    const vein = Math.pow(Math.abs(Math.sin(vx * 7.5 + vy * 4.0 + seed)), 5.0);
    col.lerpColors(deepSlate, lightVein, vein * 0.75 + rand() * 0.12);
    if (topMask > 0.05) {
      const mossMix = THREE.MathUtils.clamp(topMask * (0.72 + Math.sin(vx * 6 + vz * 6) * 0.28), 0, 1);
      const mossCol = new THREE.Color().lerpColors(wetMoss, brightMoss, topMask * 0.7 + rand() * 0.2);
      col.lerp(mossCol, mossMix * 0.88);
    }

    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * 构建古法生态缸水底微景观硬景与微生灵：
 * 1. 日式 Iwagumi 青苔三石（主石 + 两块副石，顶部覆湿润青苔并带水底流动焦散）
 * 2. 半埋弯折老沉木（带天然分叉拱洞，供小鱼穿梭）
 * 3. 2 只石上漫游迷你红白樱花虾 + 1 只主石慢爬小黄金蜗牛
 * 4. 双击水面撒落的微鱼粮粒子渲染
 */
export function buildUnderwaterScenery(
  causticsUniforms: CausticsUniforms,
): UnderwaterSceneryResult {
  const group = new THREE.Group();
  group.name = 'UnderwaterHardscapeAndCritters';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const hardscapeGroup = new THREE.Group();
  hardscapeGroup.name = 'IwagumiMossRocksAndDriftwood';
  group.add(hardscapeGroup);

  // =========================================================================
  // 1. 青苔三石（Iwagumi 黄金分割三石：左后主石 + 右前/左前副石）
  // =========================================================================
  const rockMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.86,
    metalness: 0.04,
  });
  applyUnderwaterCausticsShader(rockMat, causticsUniforms, 'seiryu-moss-rocks-v1', 0);
  materials.push(rockMat);

  const rockSpecs = [
    // 主石（Oyaishi）：左后方沉稳隆起
    { x: -0.58, z: -0.36, rx: 0.36, ry: 0.26, rz: 0.28, rotY: 0.45, rotZ: -0.14, seed: 101 },
    // 副石（Fukuishi）：右中偏后呼应主石
    { x: 0.54, z: -0.28, rx: 0.25, ry: 0.18, rz: 0.22, rotY: -0.62, rotZ: 0.12, seed: 202 },
    // 添石（Soeishi）：左前溪流弯道旁小苔石
    { x: -0.42, z: 0.44, rx: 0.19, ry: 0.12, rz: 0.16, rotY: 1.1, rotZ: 0.06, seed: 303 },
    // 碎石点缀
    { x: 0.36, z: 0.48, rx: 0.13, ry: 0.085, rz: 0.11, rotY: -0.3, rotZ: 0.0, seed: 404 },
  ];

  for (const r of rockSpecs) {
    const geo = createSeiryuRockGeometry(r.rx, r.ry, r.rz, r.seed);
    geometries.push(geo);
    const mesh = new THREE.Mesh(geo, rockMat);
    const baseBedY = pearlweedHeightAt(r.x, r.z);
    mesh.position.set(r.x, baseBedY + r.ry * 0.42, r.z);
    mesh.rotation.set(0, r.rotY, r.rotZ);
    mesh.receiveShadow = true;
    hardscapeGroup.add(mesh);
  }

  // =========================================================================
  // 2. 半埋弯折老沉木（从左后主石斜伸向潭心形成自然拱洞）
  // =========================================================================
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x3f2818,
    roughness: 0.88,
    metalness: 0.02,
  });
  applyUnderwaterCausticsShader(woodMat, causticsUniforms, 'submerged-driftwood-v1', 0);
  materials.push(woodMat);

  const mainTrunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.78, 0.28, -0.42),
    new THREE.Vector3(-0.36, 0.44, -0.18),
    new THREE.Vector3(0.06, 0.34, 0.02),
    new THREE.Vector3(0.32, 0.24, 0.12),
  ]);
  const trunkGeo = new THREE.TubeGeometry(mainTrunkCurve, 22, 0.052, 8, false);
  // 沿曲线渐细，呈现真实枯枝根系感
  const tPos = trunkGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const x = tPos.getX(i);
    const taper = THREE.MathUtils.clamp((0.45 - x) / 1.25, 0.35, 1.15);
    const y = tPos.getY(i);
    tPos.setY(i, y + Math.sin(x * 14) * 0.006 * taper);
  }
  trunkGeo.computeVertexNormals();
  geometries.push(trunkGeo);
  const trunkMesh = new THREE.Mesh(trunkGeo, woodMat);
  trunkMesh.receiveShadow = true;
  hardscapeGroup.add(trunkMesh);

  // 沉木侧分叉枝丫
  const branchCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.32, 0.42, -0.16),
    new THREE.Vector3(-0.08, 0.50, -0.34),
    new THREE.Vector3(0.16, 0.46, -0.44),
  ]);
  const branchGeo = new THREE.TubeGeometry(branchCurve, 14, 0.024, 7, false);
  geometries.push(branchGeo);
  const branchMesh = new THREE.Mesh(branchGeo, woodMat);
  hardscapeGroup.add(branchMesh);

  // =========================================================================
  // 3. 2 只石上漫游迷你红白樱花虾 + 1 只主石慢爬小黄金蜗牛
  // =========================================================================
  const crittersGroup = new THREE.Group();
  crittersGroup.name = 'ShrimpAndSnail';
  group.add(crittersGroup);

  const shrimpBodyGeo = new THREE.CapsuleGeometry(0.011, 0.036, 4, 8);
  shrimpBodyGeo.rotateZ(Math.PI / 2);
  const shrimpTailGeo = new THREE.ConeGeometry(0.011, 0.022, 5);
  shrimpTailGeo.rotateZ(Math.PI / 2);
  const shrimpMat = new THREE.MeshPhysicalMaterial({
    color: 0xe63522,
    emissive: new THREE.Color('#661108'),
    emissiveIntensity: 0.25,
    roughness: 0.18,
    transparent: true,
    opacity: 0.9,
  });
  geometries.push(shrimpBodyGeo, shrimpTailGeo);
  materials.push(shrimpMat);

  const shrimps: Array<{ pivot: THREE.Group; centerX: number; centerZ: number; baseY: number; radius: number; phase: number }> = [];
  const shrimpHomes = [
    { x: -0.52, z: -0.30, y: 0.46, r: 0.12, phase: 0.4 },
    { x: 0.50, z: -0.24, y: 0.41, r: 0.10, phase: 2.8 },
  ];

  for (const h of shrimpHomes) {
    const pivot = new THREE.Group();
    const body = new THREE.Mesh(shrimpBodyGeo, shrimpMat);
    const tail = new THREE.Mesh(shrimpTailGeo, shrimpMat);
    tail.position.set(-0.026, -0.003, 0);
    pivot.add(body, tail);
    crittersGroup.add(pivot);
    shrimps.push({ pivot, centerX: h.x, centerZ: h.z, baseY: h.y, radius: h.r, phase: h.phase });
  }

  // 小黄金蜗牛（在左前青苔副石上极慢爬行）
  const snailGroup = new THREE.Group();
  const shellGeo = new THREE.SphereGeometry(0.022, 10, 10);
  const snailBodyGeo = new THREE.CapsuleGeometry(0.009, 0.022, 4, 6);
  snailBodyGeo.rotateZ(Math.PI / 2);
  const shellMat = new THREE.MeshStandardMaterial({
    color: 0xd9a13b,
    roughness: 0.35,
    metalness: 0.15,
  });
  const snailBodyMat = new THREE.MeshStandardMaterial({
    color: 0xf2dfaa,
    roughness: 0.65,
  });
  geometries.push(shellGeo, snailBodyGeo);
  materials.push(shellMat, snailBodyMat);

  const shell = new THREE.Mesh(shellGeo, shellMat);
  shell.position.set(-0.006, 0.015, 0);
  const sBody = new THREE.Mesh(snailBodyGeo, snailBodyMat);
  sBody.position.set(0.004, 0.005, 0);
  snailGroup.add(shell, sBody);
  crittersGroup.add(snailGroup);

  // =========================================================================
  // 4. 双击水面撒落的微鱼粮粒子渲染池（最多 16 颗）
  // =========================================================================
  const maxFood = 16;
  const foodGeo = new THREE.SphereGeometry(0.014, 8, 8);
  const foodMat = new THREE.MeshStandardMaterial({
    color: 0xe6b566,
    emissive: new THREE.Color('#6b4815'),
    emissiveIntensity: 0.22,
    roughness: 0.6,
  });
  geometries.push(foodGeo);
  materials.push(foodMat);

  const foodMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < maxFood; i++) {
    const m = new THREE.Mesh(foodGeo, foodMat);
    m.visible = false;
    group.add(m);
    foodMeshes.push(m);
  }

  const update = (
    evolution: number,
    time: number,
    foodPellets: FoodPellet[],
  ) => {
    const smoothRange = (v: number, a: number, b: number) => {
      const t = Math.max(0, Math.min(1, (v - a) / Math.max(1e-4, b - a)));
      return t * t * (3 - 2 * t);
    };

    // 青苔三石与老沉木：0.04 -> 0.22 随底床平滑沉稳浮现
    const rockT = smoothRange(evolution, 0.04, 0.22);
    hardscapeGroup.visible = rockT > 0.01;
    if (hardscapeGroup.visible) {
      hardscapeGroup.position.y = THREE.MathUtils.lerp(-0.20, 0, rockT);
      hardscapeGroup.scale.setScalar(Math.max(0.05, rockT));
    }

    // 樱花虾与黄金蜗牛：0.52 -> 0.66 平滑现身
    const critterT = smoothRange(evolution, 0.52, 0.66);
    crittersGroup.visible = critterT > 0.01;
    if (crittersGroup.visible) {
      crittersGroup.scale.setScalar(Math.max(0.05, critterT));
      for (const s of shrimps) {
        const a = time * 0.22 + s.phase;
        const sx = s.centerX + Math.cos(a) * s.radius;
        const sz = s.centerZ + Math.sin(a * 0.8) * s.radius * 0.75;
        s.pivot.position.set(sx, s.baseY + Math.sin(time * 3.5 + s.phase) * 0.004, sz);
        s.pivot.rotation.y = -a - Math.PI / 2;
      }

      const sa = time * 0.055;
      const snailX = -0.42 + Math.cos(sa) * 0.11;
      const snailZ = 0.44 + Math.sin(sa) * 0.09;
      snailGroup.position.set(snailX, pearlweedHeightAt(snailX, snailZ) + 0.11, snailZ);
      snailGroup.rotation.y = -sa - Math.PI / 2;
    }

    // 同步鱼粮粒子
    for (let i = 0; i < maxFood; i++) {
      const m = foodMeshes[i];
      if (i < foodPellets.length && !foodPellets[i].eaten) {
        const p = foodPellets[i];
        m.visible = true;
        m.position.set(p.x, p.y, p.z);
      } else {
        m.visible = false;
      }
    }
  };

  return {
    group,
    update,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
