import * as THREE from 'three';
import { createSeededRandom } from '../../sim/simulation';
import { POOL_RADIUS, WATER_Y } from './buildBasinAndStand';
import { LAMP_LIGHT_POS } from './buildBambooLamp';
import {
  applyUnderwaterCausticsShader,
  createCausticsUniforms,
  createWaterShaderMaterial,
  type CausticsUniforms,
  type WaterShaderUniforms,
} from '../shaders';

export interface PearlweedAndWaterResult {
  group: THREE.Group;
  waterHitTarget: THREE.Mesh;
  waterUniforms: WaterShaderUniforms;
  causticsUniforms: CausticsUniforms;
  dispose: () => void;
}

/**
 * Evaluate undulating height of the deep emerald underwater pearlweed carpet.
 * Sculpted into rich foreground/side mounds around a deeper emerald-jade central well.
 */
export function pearlweedHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const normR = Math.min(1, r / POOL_RADIUS);
  const angle = Math.atan2(z, x);

  const frontHill = Math.pow(Math.max(0, Math.sin(angle)), 1.45) * 0.22;
  const leftMound = Math.pow(Math.max(0, -Math.cos(angle - 0.35)), 1.8) * 0.13;
  const organicRipple =
    Math.sin(x * 3.1 + z * 2.4) * 0.03 + Math.cos(x * 4.7 - z * 3.6) * 0.02;

  const baseBowl = 0.26 + Math.pow(normR, 1.8) * 0.31 + frontHill * normR + leftMound * normR;
  return Math.min(WATER_Y - 0.08, Math.max(0.24, baseBowl + organicRipple));
}

function createPearlweedTuftGeometry(): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const leafCount = 3;
  for (let l = 0; l < leafCount; l++) {
    const baseVert = l * 4;
    const yaw = (l / leafCount) * Math.PI * 2 + 0.3;
    const tilt = 0.38;
    const len = 0.048;
    const w = 0.019;

    const c = Math.cos(yaw);
    const s = Math.sin(yaw);

    const pts = [
      [0, 0, 0],
      [-w, len * 0.45, len * tilt * 0.45],
      [0, len, len * tilt],
      [w, len * 0.45, len * tilt * 0.45],
    ];

    for (const [px, py, pz] of pts) {
      const rx = px * c - pz * s;
      const rz = px * s + pz * c;
      positions.push(rx, py, rz);
    }

    uvs.push(0.5, 0, 0, 0.5, 0.5, 1, 1, 0.5);
    indices.push(baseVert, baseVert + 1, baseVert + 2);
    indices.push(baseVert, baseVert + 2, baseVert + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export function buildPearlweedAndWater(): PearlweedAndWaterResult {
  const group = new THREE.Group();
  group.name = 'EmeraldPoolAndPearlweed';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const rand = createSeededRandom(92837);

  const causticsUniforms = createCausticsUniforms(POOL_RADIUS);

  // 1. Deep Jewel-Like Emerald Pearlweed Bed (#072916 -> #228b22) with sharp animated caustics
  const terrainGeo = new THREE.PlaneGeometry(POOL_RADIUS * 2.04, POOL_RADIUS * 2.04, 44, 44);
  terrainGeo.rotateX(-Math.PI / 2);
  const tPos = terrainGeo.attributes.position;
  const colors = new Float32Array(tPos.count * 3);
  const col = new THREE.Color();
  const deepWellColor = new THREE.Color('#04170d');
  const shadowEmerald = new THREE.Color('#072916');
  const vividPearlweed = new THREE.Color('#228b22');

  for (let i = 0; i < tPos.count; i++) {
    let x = tPos.getX(i);
    let z = tPos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > POOL_RADIUS * 1.01) {
      const s = (POOL_RADIUS * 1.01) / r;
      x *= s;
      z *= s;
      tPos.setX(i, x);
      tPos.setZ(i, z);
    }
    const y = pearlweedHeightAt(x, z);
    tPos.setY(i, y);

    const depthT = THREE.MathUtils.clamp((y - 0.25) / 0.46, 0, 1);
    if (depthT < 0.42) {
      col.lerpColors(deepWellColor, shadowEmerald, depthT / 0.42);
    } else {
      col.lerpColors(shadowEmerald, vividPearlweed, (depthT - 0.42) / 0.58);
    }
    colors[i * 3] = col.r;
    colors[i * 3 + 1] = col.g;
    colors[i * 3 + 2] = col.b;
  }
  terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  terrainGeo.computeVertexNormals();
  geometries.push(terrainGeo);

  const terrainMat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    metalness: 0.02,
  });
  applyUnderwaterCausticsShader(terrainMat, causticsUniforms, 'pearlweed-bed-caustics-v1', 0);
  materials.push(terrainMat);

  const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
  terrainMesh.name = 'PearlweedSubstrateMound';
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // 2. Lush Deep-Contrast Pearlweed Micro-Tufts (~2,600 InstancedMesh clusters + flowing caustics)
  const tuftGeo = createPearlweedTuftGeometry();
  geometries.push(tuftGeo);

  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.58,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  applyUnderwaterCausticsShader(tuftMat, causticsUniforms, 'pearlweed-tufts-caustics-v1', 1.0);
  materials.push(tuftMat);

  const tuftCount = 2600;
  const tuftMesh = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  tuftMesh.name = 'PearlweedCarpet';
  tuftMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const deepTuft = new THREE.Color('#072916');
  const midTuft = new THREE.Color('#15661c');
  const brightTuft = new THREE.Color('#2ca128');

  for (let i = 0; i < tuftCount; i++) {
    const angle = rand() * Math.PI * 2;
    const u = rand();
    // Leave a deep clear emerald hollow in center while packing hills with velvety fuzzy mounds
    const r = (0.24 + Math.pow(u, 0.56) * 0.72) * POOL_RADIUS;
    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;
    const y = pearlweedHeightAt(x, z);

    dummy.position.set(x, y - 0.008, z);
    dummy.rotation.set(
      (rand() - 0.5) * 0.35,
      rand() * Math.PI * 2,
      (rand() - 0.5) * 0.35,
    );
    const heightNorm = THREE.MathUtils.clamp((y - 0.28) / 0.45, 0, 1);
    const s = (0.72 + rand() * 0.62) * (0.72 + heightNorm * 0.62);
    dummy.scale.set(s, s * (0.85 + rand() * 0.45), s);
    dummy.updateMatrix();
    tuftMesh.setMatrixAt(i, dummy.matrix);

    if (heightNorm < 0.52) {
      col.lerpColors(deepTuft, midTuft, heightNorm / 0.52);
    } else {
      col.lerpColors(midTuft, brightTuft, (heightNorm - 0.52) / 0.48);
    }
    col.offsetHSL((rand() - 0.5) * 0.025, 0, (rand() - 0.5) * 0.04);
    tuftMesh.setColorAt(i, col);
  }
  tuftMesh.instanceMatrix.needsUpdate = true;
  if (tuftMesh.instanceColor) tuftMesh.instanceColor.needsUpdate = true;
  tuftMesh.computeBoundingSphere();
  group.add(tuftMesh);

  // 3. Crystal-Clear Fresnel Interactive GLSL Water Surface Disc
  const radialSegs = 28;
  const angularSegs = 64;
  const waterPositions: number[] = [0, 0, 0];
  const waterUvs: number[] = [0.5, 0.5];
  const waterIndices: number[] = [];

  for (let ir = 1; ir <= radialSegs; ir++) {
    const r = (ir / radialSegs) * POOL_RADIUS;
    for (let ia = 0; ia < angularSegs; ia++) {
      const theta = (ia / angularSegs) * Math.PI * 2;
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      waterPositions.push(x, 0, z);
      waterUvs.push(x / (POOL_RADIUS * 2) + 0.5, z / (POOL_RADIUS * 2) + 0.5);
    }
  }

  for (let ia = 0; ia < angularSegs; ia++) {
    const next = (ia + 1) % angularSegs;
    waterIndices.push(0, 1 + next, 1 + ia);
  }
  for (let ir = 1; ir < radialSegs; ir++) {
    const ringStart = 1 + (ir - 1) * angularSegs;
    const nextRingStart = 1 + ir * angularSegs;
    for (let ia = 0; ia < angularSegs; ia++) {
      const next = (ia + 1) % angularSegs;
      const a = ringStart + ia;
      const b = ringStart + next;
      const c = nextRingStart + ia;
      const d = nextRingStart + next;
      waterIndices.push(a, b, d);
      waterIndices.push(a, d, c);
    }
  }

  const polarWaterGeo = new THREE.BufferGeometry();
  polarWaterGeo.setAttribute('position', new THREE.Float32BufferAttribute(waterPositions, 3));
  polarWaterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(waterUvs, 2));
  polarWaterGeo.setIndex(waterIndices);
  polarWaterGeo.computeVertexNormals();
  geometries.push(polarWaterGeo);

  const { material: waterMat, uniforms: waterUniforms } = createWaterShaderMaterial(
    POOL_RADIUS,
    LAMP_LIGHT_POS,
  );
  materials.push(waterMat);

  const waterMesh = new THREE.Mesh(polarWaterGeo, waterMat);
  waterMesh.name = 'CrystalWaterSurface';
  waterMesh.position.y = WATER_Y;
  waterMesh.renderOrder = 4;
  group.add(waterMesh);

  // Dedicated invisible raycast target
  const hitGeo = new THREE.CircleGeometry(POOL_RADIUS * 0.96, 32);
  hitGeo.rotateX(-Math.PI / 2);
  geometries.push(hitGeo);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  materials.push(hitMat);
  const waterHitTarget = new THREE.Mesh(hitGeo, hitMat);
  waterHitTarget.name = 'WaterInteractionTarget';
  waterHitTarget.position.y = WATER_Y;
  group.add(waterHitTarget);

  return {
    group,
    waterHitTarget,
    waterUniforms,
    causticsUniforms,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
