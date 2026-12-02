import * as THREE from 'three';
import type { ProceduralTextureBundle } from '../proceduralTextures';
import { createSeededRandom } from '../../sim/simulation';
import type { SetupStage } from '../../sim/types';
import {
  createDustParticlesMaterial,
  createVolumetricLightMaterial,
  type DustParticlesUniforms,
  type VolumetricLightUniforms,
} from '../shaders';

// Raised cleanly so only the bottom ~1/5 rim & diamond weave peek into the top edge of the hero frame
export const LAMP_BOTTOM_Y = 2.58;
export const LAMP_LIGHT_POS = new THREE.Vector3(0, 3.04, 0);

export interface BambooLampResult {
  group: THREE.Group;
  volumetricUniforms: VolumetricLightUniforms;
  dustUniforms: DustParticlesUniforms;
  updateState: (stage: SetupStage, stageAnimProgress: number, growthProgress: number) => void;
  dispose: () => void;
}

export function buildBambooLamp(
  textures: ProceduralTextureBundle,
  pixelRatio: number,
): BambooLampResult {
  const group = new THREE.Group();
  group.name = 'WovenBambooLampRig';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const shadeGroup = new THREE.Group();
  shadeGroup.name = 'BambooShade';
  shadeGroup.position.y = LAMP_BOTTOM_Y;
  // 去掉顶部竹编吊灯与围栏实体，仅保留其暖金主光照、空气微尘与极淡暖光晕
  shadeGroup.visible = false;
  group.add(shadeGroup);

  const bottomRadius = 1.26;
  const topRadius = 1.48;
  const shadeHeight = 1.05;

  const bambooMat = new THREE.MeshStandardMaterial({
    color: 0xe6ba7e,
    map: textures.bambooMap,
    bumpMap: textures.bambooBump,
    bumpScale: 0.018,
    roughnessMap: textures.bambooRoughness,
    roughness: 0.85,
    metalness: 0.04,
    envMapIntensity: 0.78,
    emissive: new THREE.Color('#7a4212'),
    emissiveIntensity: 0.24,
  });
  materials.push(bambooMat);

  const bambooRimMat = new THREE.MeshStandardMaterial({
    color: 0xc99254,
    map: textures.bambooMap,
    bumpMap: textures.bambooBump,
    bumpScale: 0.022,
    roughnessMap: textures.bambooRoughness,
    roughness: 0.8,
    metalness: 0.04,
    envMapIntensity: 0.85,
    emissive: new THREE.Color('#5a2f0c'),
    emissiveIntensity: 0.18,
  });
  materials.push(bambooRimMat);

  // 1. Thick rounded lower woven bamboo rim hoop + inner lip ring
  const lowerHoopGeo = new THREE.TorusGeometry(bottomRadius, 0.048, 16, 84);
  lowerHoopGeo.rotateX(Math.PI / 2);
  geometries.push(lowerHoopGeo);
  const lowerHoop = new THREE.Mesh(lowerHoopGeo, bambooRimMat);
  lowerHoop.position.y = 0.0;
  lowerHoop.castShadow = true;
  shadeGroup.add(lowerHoop);

  const lowerInnerHoopGeo = new THREE.TorusGeometry(bottomRadius - 0.032, 0.024, 12, 84);
  lowerInnerHoopGeo.rotateX(Math.PI / 2);
  geometries.push(lowerInnerHoopGeo);
  const lowerInnerHoop = new THREE.Mesh(lowerInnerHoopGeo, bambooMat);
  lowerInnerHoop.position.y = 0.06;
  shadeGroup.add(lowerInnerHoop);

  const upperHoopGeo = new THREE.TorusGeometry(topRadius, 0.042, 14, 72);
  upperHoopGeo.rotateX(Math.PI / 2);
  geometries.push(upperHoopGeo);
  const upperHoop = new THREE.Mesh(upperHoopGeo, bambooRimMat);
  upperHoop.position.y = shadeHeight;
  shadeGroup.add(upperHoop);

  // 2. Criss-Crossing Diamond Lattice Woven Bamboo Strips (cast subtle woven shadows from SpotLight!)
  const strandCount = 36;
  const twistAngle = Math.PI * 0.28;
  const samplePoints = 12;

  const buildHelixGeo = (dir: 1 | -1, radialOffset: number): THREE.TubeGeometry => {
    const pts: THREE.Vector3[] = [];
    for (let s = 0; s <= samplePoints; s++) {
      const t = s / samplePoints;
      const y = t * shadeHeight;
      const r =
        THREE.MathUtils.lerp(bottomRadius, topRadius, Math.pow(t, 0.85)) +
        Math.sin(t * Math.PI) * 0.04 +
        radialOffset;
      const theta = dir * t * twistAngle;
      pts.push(new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r));
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    return new THREE.TubeGeometry(curve, 14, 0.0145, 5, false);
  };

  const cwStripGeo = buildHelixGeo(1, 0.005);
  const ccwStripGeo = buildHelixGeo(-1, -0.008);
  geometries.push(cwStripGeo, ccwStripGeo);

  const cwInstanced = new THREE.InstancedMesh(cwStripGeo, bambooMat, strandCount);
  const ccwInstanced = new THREE.InstancedMesh(ccwStripGeo, bambooMat, strandCount);
  cwInstanced.castShadow = true;
  ccwInstanced.castShadow = true;

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  for (let i = 0; i < strandCount; i++) {
    const angle = (i / strandCount) * Math.PI * 2;
    dummy.position.set(0, 0, 0);
    dummy.rotation.set(0, angle, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    cwInstanced.setMatrixAt(i, dummy.matrix);
    ccwInstanced.setMatrixAt(i, dummy.matrix);

    const shadeVar = 0.9 + ((i * 7) % 5) * 0.04;
    tint.setRGB(shadeVar, shadeVar * 0.94, shadeVar * 0.84);
    cwInstanced.setColorAt(i, tint);
    tint.setRGB(shadeVar * 0.92, shadeVar * 0.86, shadeVar * 0.76);
    ccwInstanced.setColorAt(i, tint);
  }
  cwInstanced.instanceMatrix.needsUpdate = true;
  ccwInstanced.instanceMatrix.needsUpdate = true;
  if (cwInstanced.instanceColor) cwInstanced.instanceColor.needsUpdate = true;
  if (ccwInstanced.instanceColor) ccwInstanced.instanceColor.needsUpdate = true;
  cwInstanced.computeBoundingSphere();
  ccwInstanced.computeBoundingSphere();

  shadeGroup.add(cwInstanced, ccwInstanced);

  // 3. Warm Glowing Inner Bulb Core
  const bulbGeo = new THREE.SphereGeometry(0.24, 20, 16);
  geometries.push(bulbGeo);
  const bulbMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#fff2cc'),
  });
  materials.push(bulbMat);
  const bulbMesh = new THREE.Mesh(bulbGeo, bulbMat);
  bulbMesh.position.y = 0.46;
  shadeGroup.add(bulbMesh);

  // 4. Ultra-Subtle Volumetric Golden Air Whisper (opacity 0.042, kept strictly above y = 1.65 so water stays crystal clear!)
  const outerConeGeo = new THREE.CylinderGeometry(1.16, 1.92, 0.88, 48, 1, true);
  geometries.push(outerConeGeo);

  const { material: outerVolMat, uniforms: volumetricUniforms } =
    createVolumetricLightMaterial(0.042);
  materials.push(outerVolMat);

  const outerCone = new THREE.Mesh(outerConeGeo, outerVolMat);
  outerCone.name = 'VolumetricGodRaysOuter';
  outerCone.position.y = LAMP_BOTTOM_Y - 0.42;
  outerCone.renderOrder = 6;
  group.add(outerCone);

  // 5. Delicate Floating Golden Air Dust Motes (hovering softly right above the foliage canopy)
  const dustCount = 68;
  const rand = createSeededRandom(8842);
  const dustPositions = new Float32Array(dustCount * 3);
  const dustScales = new Float32Array(dustCount);
  const dustPhases = new Float32Array(dustCount);
  const dustSpeeds = new Float32Array(dustCount);

  for (let i = 0; i < dustCount; i++) {
    const tY = rand();
    const y = 1.08 + tY * 1.05;
    const maxR = THREE.MathUtils.lerp(2.15, 1.45, tY);
    const r = Math.sqrt(rand()) * maxR;
    const angle = rand() * Math.PI * 2;
    dustPositions[i * 3] = Math.cos(angle) * r;
    dustPositions[i * 3 + 1] = y;
    dustPositions[i * 3 + 2] = Math.sin(angle) * r;

    dustScales[i] = 0.42 + Math.pow(rand(), 1.8) * 1.1;
    dustPhases[i] = rand() * Math.PI * 2;
    dustSpeeds[i] = 0.35 + rand() * 0.72;
  }

  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  dustGeo.setAttribute('aScale', new THREE.BufferAttribute(dustScales, 1));
  dustGeo.setAttribute('aPhase', new THREE.BufferAttribute(dustPhases, 1));
  dustGeo.setAttribute('aSpeed', new THREE.BufferAttribute(dustSpeeds, 1));
  geometries.push(dustGeo);

  const { material: dustMat, uniforms: dustUniforms } = createDustParticlesMaterial(pixelRatio);
  materials.push(dustMat);

  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.name = 'GoldenDustMotes';
  dustPoints.renderOrder = 8;
  group.add(dustPoints);

  const updateState = (
    _stage: SetupStage,
    _stageAnimProgress: number,
    evolution: number,
  ) => {
    const glowFactor = Math.max(0, Math.min(1, (evolution - 0.35) / 0.65));
    group.visible = glowFactor > 0.02;
    if (!group.visible) return;
    shadeGroup.visible = false;
    outerCone.visible = glowFactor > 0.14;
    dustPoints.visible = glowFactor > 0.20;
  };

  return {
    group,
    volumetricUniforms,
    dustUniforms,
    updateState,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
