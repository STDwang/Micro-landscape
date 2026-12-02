import * as THREE from 'three';
import type { FishAgent } from '../../sim/types';
import { applyFishSwimShader, type FishShaderUniforms } from '../shaders';
import { WATER_Y } from './buildBasinAndStand';
import { pearlweedHeightAt } from './buildPearlweedAndWater';

export interface FishVisual {
  group: THREE.Group;
  shadow: THREE.Mesh;
  leftPec: THREE.Mesh;
  rightPec: THREE.Mesh;
  uniforms: FishShaderUniforms;
}

export interface FishSchoolResult {
  group: THREE.Group;
  syncFromAgents: (agents: FishAgent[]) => void;
  dispose: () => void;
}

/**
 * 程序化生成写实观赏鱼体表鳞片与斑纹贴图（橙红米鱼/小锦鲤 & 霓虹蓝灯鱼）
 */
function createFishBodyTexture(isOrange: boolean): THREE.CanvasTexture {
  const w = 256;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    // 纵向渐变：背部深色 -> 侧身鲜艳 -> 腹部珠光银白
    const bodyGrad = ctx.createLinearGradient(0, 0, 0, h);
    if (isOrange) {
      bodyGrad.addColorStop(0.0, '#c8340c');
      bodyGrad.addColorStop(0.32, '#f25c19');
      bodyGrad.addColorStop(0.62, '#ff8f3a');
      bodyGrad.addColorStop(0.84, '#ffe1bd');
      bodyGrad.addColorStop(1.0, '#fff4e6');
    } else {
      bodyGrad.addColorStop(0.0, '#123e54');
      bodyGrad.addColorStop(0.28, '#1e8db5');
      bodyGrad.addColorStop(0.54, '#2be4ff');
      bodyGrad.addColorStop(0.76, '#b8d8e6');
      bodyGrad.addColorStop(1.0, '#edf5f8');
    }
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(0, 0, w, h);

    // 霓虹蓝灯鱼标志性尾部猩红斑块；橙红鱼头部微红斑与白腹点缀
    if (!isOrange) {
      const redPatch = ctx.createRadialGradient(w * 0.28, h * 0.68, 6, w * 0.28, h * 0.68, w * 0.26);
      redPatch.addColorStop(0, 'rgba(235, 48, 36, 0.92)');
      redPatch.addColorStop(0.6, 'rgba(218, 42, 32, 0.55)');
      redPatch.addColorStop(1, 'rgba(218, 42, 32, 0)');
      ctx.fillStyle = redPatch;
      ctx.fillRect(0, 0, w, h);
    } else {
      const pearlSpot = ctx.createRadialGradient(w * 0.52, h * 0.42, 4, w * 0.52, h * 0.42, 42);
      pearlSpot.addColorStop(0, 'rgba(255, 244, 224, 0.48)');
      pearlSpot.addColorStop(1, 'rgba(255, 244, 224, 0)');
      ctx.fillStyle = pearlSpot;
      ctx.fillRect(0, 0, w, h);
    }

    // 细密鱼鳞网格微光
    ctx.strokeStyle = isOrange ? 'rgba(255, 226, 178, 0.16)' : 'rgba(185, 248, 255, 0.18)';
    ctx.lineWidth = 1;
    for (let y = 10; y < h - 10; y += 9) {
      for (let x = 8; x < w - 8; x += 11) {
        const ox = (Math.floor(y / 9) % 2) * 5.5;
        ctx.beginPath();
        ctx.arc(x + ox, y, 5.2, -Math.PI * 0.42, Math.PI * 0.42);
        ctx.stroke();
      }
    }

    // 柔和鳃盖弧线
    ctx.strokeStyle = 'rgba(20, 12, 8, 0.22)';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.arc(w * 0.72, h * 0.52, 22, Math.PI * 0.68, Math.PI * 1.32);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 程序化生成带放射状鳍条纹理与羽化透明边缘的半透明流纱鱼鳍贴图
 */
function createFishFinTexture(isOrange: boolean): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const grad = ctx.createLinearGradient(size, size * 0.5, 0, size * 0.5);
    if (isOrange) {
      grad.addColorStop(0.0, 'rgba(255, 132, 60, 0.88)');
      grad.addColorStop(0.55, 'rgba(255, 178, 108, 0.58)');
      grad.addColorStop(1.0, 'rgba(255, 232, 198, 0.14)');
    } else {
      grad.addColorStop(0.0, 'rgba(225, 76, 58, 0.82)');
      grad.addColorStop(0.55, 'rgba(130, 218, 240, 0.45)');
      grad.addColorStop(1.0, 'rgba(215, 248, 255, 0.10)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // 细密鳍条
    ctx.strokeStyle = isOrange ? 'rgba(255, 238, 214, 0.34)' : 'rgba(210, 248, 255, 0.30)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i < 11; i++) {
      const yEnd = (i / 10) * size;
      ctx.beginPath();
      ctx.moveTo(size, size * 0.5);
      ctx.lineTo(0, yEnd);
      ctx.stroke();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 柔和椭圆水下投影贴图（让鱼游在水底草毯上方时有逼真的悬浮深度感）
 */
function createFishShadowTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(2, 14, 7, 0.46)');
    grad.addColorStop(0.55, 'rgba(2, 14, 7, 0.22)');
    grad.addColorStop(1, 'rgba(2, 14, 7, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  return new THREE.CanvasTexture(canvas);
}

/**
 * Create a sculpted fusiform fish body aligned along +X (nose at +0.098, tail peduncle at -0.092).
 */
function createFishBodyGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 22, 14);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // -1..1
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const taper =
      x < 0
        ? 0.28 + 0.72 * Math.pow(1 + x, 0.76)
        : 0.72 + 0.28 * Math.cos(x * Math.PI * 0.48);
    // 腹部略圆润，背部流线型
    const dorsalCurve = y > 0 ? 1.04 : 0.96;
    const bodyX = x * 0.098;
    const bodyY = y * 0.030 * taper * dorsalCurve;
    const bodyZ = z * 0.020 * taper;

    pos.setXYZ(i, bodyX, bodyY, bodyZ);
  }
  geo.computeVertexNormals();
  return geo;
}

function createTailFinGeometry(isGuppyFan: boolean): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  if (isGuppyFan) {
    shape.moveTo(-0.070, 0.008);
    shape.quadraticCurveTo(-0.130, 0.042, -0.188, 0.038);
    shape.quadraticCurveTo(-0.168, 0.0, -0.188, -0.038);
    shape.quadraticCurveTo(-0.130, -0.042, -0.070, -0.008);
    shape.closePath();
  } else {
    shape.moveTo(-0.074, 0.007);
    shape.lineTo(-0.166, 0.036);
    shape.quadraticCurveTo(-0.134, 0.0, -0.166, -0.036);
    shape.lineTo(-0.074, -0.007);
    shape.closePath();
  }

  const geo = new THREE.ShapeGeometry(shape, 6);
  // 归一化 UV 到 [0,1] 方便流纱鳍条纹理采样
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, THREE.MathUtils.clamp((x + 0.19) / 0.12, 0, 1), THREE.MathUtils.clamp((y + 0.042) / 0.084, 0, 1));
  }
  return geo;
}

function createDorsalFinGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.024, 0.020);
  shape.quadraticCurveTo(-0.014, 0.060, -0.062, 0.048);
  shape.lineTo(-0.044, 0.015);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 5);
}

function createPectoralFinGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.0, 0.0);
  shape.quadraticCurveTo(-0.012, 0.016, -0.046, 0.036);
  shape.quadraticCurveTo(-0.032, 0.006, 0.0, -0.004);
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape, 4);
  geo.rotateX(Math.PI / 2);
  return geo;
}

export function buildFishSchool(initialAgents: FishAgent[]): FishSchoolResult {
  const group = new THREE.Group();
  group.name = 'FishSchool';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const bodyGeo = createFishBodyGeometry();
  const guppyTailGeo = createTailFinGeometry(true);
  const tetraTailGeo = createTailFinGeometry(false);
  const dorsalGeo = createDorsalFinGeometry();
  const pecGeo = createPectoralFinGeometry();
  const eyeGeo = new THREE.SphereGeometry(0.0054, 10, 10);
  const eyeRingGeo = new THREE.TorusGeometry(0.0056, 0.0012, 6, 12);
  const stripeGeo = new THREE.BoxGeometry(0.118, 0.0065, 0.034);
  const shadowGeo = new THREE.PlaneGeometry(0.24, 0.095);
  shadowGeo.rotateX(-Math.PI / 2);

  geometries.push(
    bodyGeo,
    guppyTailGeo,
    tetraTailGeo,
    dorsalGeo,
    pecGeo,
    eyeGeo,
    eyeRingGeo,
    stripeGeo,
    shadowGeo,
  );

  const orangeBodyTex = createFishBodyTexture(true);
  const blueBodyTex = createFishBodyTexture(false);
  const orangeFinTex = createFishFinTexture(true);
  const blueFinTex = createFishFinTexture(false);
  const shadowTex = createFishShadowTexture();
  textures.push(orangeBodyTex, blueBodyTex, orangeFinTex, blueFinTex, shadowTex);

  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x090b0e,
    roughness: 0.08,
    metalness: 0.25,
  });
  const eyeIrisMat = new THREE.MeshStandardMaterial({
    color: 0xe6c88c,
    roughness: 0.22,
    metalness: 0.45,
  });
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  materials.push(eyeMat, eyeIrisMat, shadowMat);

  const visuals: FishVisual[] = initialAgents.map((agent) => {
    const isOrange = agent.species === 'orange';
    const fishGroup = new THREE.Group();
    fishGroup.name = `Fish_${agent.species}_${agent.id}`;

    const uniforms: FishShaderUniforms = {
      uTailPhase: { value: agent.tailPhase },
      uSwimAmp: { value: agent.tailAmp },
      uTurnBend: { value: 0 },
      uWaterY: { value: WATER_Y },
      uIridescenceColor: {
        value: new THREE.Color(isOrange ? '#ff8438' : '#26e8ff'),
      },
    };

    const bodyMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: isOrange ? orangeBodyTex : blueBodyTex,
      roughness: 0.16,
      metalness: isOrange ? 0.12 : 0.34,
      clearcoat: 0.85,
      clearcoatRoughness: 0.14,
      envMapIntensity: 1.15,
    });
    applyFishSwimShader(bodyMat, uniforms, `fish-body-pbr-${agent.species}-${agent.id}`);
    materials.push(bodyMat);

    const finMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: isOrange ? orangeFinTex : blueFinTex,
      roughness: 0.26,
      metalness: 0.06,
      transparent: true,
      opacity: isOrange ? 0.88 : 0.82,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    applyFishSwimShader(finMat, uniforms, `fish-fin-pbr-${agent.species}-${agent.id}`);
    materials.push(finMat);

    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    fishGroup.add(bodyMesh);

    const tailMesh = new THREE.Mesh(isOrange ? guppyTailGeo : tetraTailGeo, finMat);
    fishGroup.add(tailMesh);

    const dorsalMesh = new THREE.Mesh(dorsalGeo, finMat);
    fishGroup.add(dorsalMesh);

    // 独立胸鳍（随呼吸和游速轻柔划动）
    const leftPec = new THREE.Mesh(pecGeo, finMat);
    leftPec.position.set(0.026, -0.008, 0.015);
    fishGroup.add(leftPec);

    const rightPec = new THREE.Mesh(pecGeo, finMat);
    rightPec.position.set(0.026, -0.008, -0.015);
    rightPec.scale.set(1, 1, -1);
    fishGroup.add(rightPec);

    if (!isOrange) {
      const stripeMat = new THREE.MeshStandardMaterial({
        color: 0x3ef4ff,
        emissive: new THREE.Color('#18dcff'),
        emissiveIntensity: 0.68,
        roughness: 0.18,
        metalness: 0.45,
      });
      applyFishSwimShader(stripeMat, uniforms, `fish-stripe-pbr-${agent.id}`);
      materials.push(stripeMat);

      const stripeMesh = new THREE.Mesh(stripeGeo, stripeMat);
      stripeMesh.position.set(0.02, 0.005, 0);
      fishGroup.add(stripeMesh);
    }

    // 写实鱼眼（瞳孔 + 金色虹膜环）
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(0.068, 0.007, 0.013);
    const leftIris = new THREE.Mesh(eyeRingGeo, eyeIrisMat);
    leftIris.position.set(0.068, 0.007, 0.0165);

    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.068, 0.007, -0.013);
    const rightIris = new THREE.Mesh(eyeRingGeo, eyeIrisMat);
    rightIris.position.set(0.068, 0.007, -0.0165);

    fishGroup.add(leftEye, leftIris, rightEye, rightIris);

    fishGroup.scale.setScalar(agent.scale * 1.18);
    fishGroup.position.set(agent.x, agent.y, agent.z);
    fishGroup.rotation.y = -agent.heading;
    group.add(fishGroup);

    // 水底贴地柔和投影
    const shadow = new THREE.Mesh(shadowGeo, shadowMat);
    shadow.position.set(agent.x, pearlweedHeightAt(agent.x, agent.z) + 0.016, agent.z);
    shadow.rotation.y = -agent.heading;
    shadow.scale.setScalar(agent.scale * 1.1);
    shadow.renderOrder = 2;
    group.add(shadow);

    return { group: fishGroup, shadow, leftPec, rightPec, uniforms };
  });

  const syncFromAgents = (agents: FishAgent[]) => {
    for (let i = 0; i < agents.length && i < visuals.length; i++) {
      const agent = agents[i];
      const visual = visuals[i];
      visual.group.position.set(agent.x, agent.y, agent.z);
      visual.group.rotation.y = -agent.heading;
      if (agent.jumpActive) {
        // 跃出水面时按抛物线速度方向优雅仰起/俯冲
        visual.group.rotation.z = THREE.MathUtils.clamp(
          Math.atan2(agent.vy, Math.max(0.25, agent.currentSpeed)),
          -0.85,
          0.85,
        );
        visual.group.rotation.x = 0;
      } else {
        visual.group.rotation.z = THREE.MathUtils.clamp((agent.targetY - agent.y) * 2.2, -0.22, 0.22);
        // 转向时鱼体自然微微侧倾（Roll Bank）
        visual.group.rotation.x = THREE.MathUtils.clamp(-agent.turnVelocity * 0.08, -0.32, 0.32);
      }

      // 胸鳍随游泳相位优雅划动（滑行时轻摆维持平衡）
      const pecStroke = Math.sin(agent.tailPhase * 0.72) * (agent.behavior === 'glide' ? 0.28 : 0.42);
      visual.leftPec.rotation.y = 0.22 + pecStroke;
      visual.rightPec.rotation.y = -0.22 - pecStroke;

      visual.uniforms.uTailPhase.value = agent.tailPhase;
      visual.uniforms.uSwimAmp.value = agent.tailAmp;
      visual.uniforms.uTurnBend.value = THREE.MathUtils.clamp(agent.turnVelocity * 0.32, -1.2, 1.2);

      // 同步水底投影位置（略微沿灯光方向偏移）
      const bedY = pearlweedHeightAt(agent.x, agent.z) + 0.018;
      const heightAboveBed = Math.max(0.04, agent.y - bedY);
      visual.shadow.position.set(agent.x * 1.03, bedY, agent.z * 1.03);
      visual.shadow.rotation.y = -agent.heading;
      visual.shadow.scale.setScalar(agent.scale * (1.0 + heightAboveBed * 0.45));
    }
  };

  return {
    group,
    syncFromAgents,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
    },
  };
}
