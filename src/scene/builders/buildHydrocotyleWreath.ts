import * as THREE from 'three';
import { createSeededRandom } from '../../sim/simulation';
import type { ProceduralTextureBundle } from '../proceduralTextures';
import { BASIN_RIM_Y } from './buildBasinAndStand';
import { LAMP_LIGHT_POS } from './buildBambooLamp';
import {
  applyFoliageShader,
  createFoliageUniforms,
  type FoliageShaderUniforms,
} from '../shaders';

export interface HydrocotyleWreathResult {
  group: THREE.Group;
  foliageUniforms: FoliageShaderUniforms;
  dispose: () => void;
}

/**
 * Gently domed botanical leaf card carrying [0,1]x[0,1] planar UVs for the high-resolution
 * scalloped 3-lobed Hydrocotyle alphaMap, radial vein normalMap, and waxy cuticle roughnessMap.
 */
function createHydrocotyleLeafGeometry(): THREE.BufferGeometry {
  const radius = 0.058;
  const geo = new THREE.CircleGeometry(radius, 12);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const dist = Math.min(1, Math.hypot(x, z) / radius);
    // Natural shallow umbrella-cup curvature: center slightly dimpled, mid-blade arched
    const y = (Math.sin(dist * Math.PI * 0.85) * 0.34 - dist * dist * 0.16) * 0.022;
    pos.setY(i, y);
    uv.setXY(i, x / (radius * 2) + 0.5, z / (radius * 2) + 0.5);
  }
  geo.computeVertexNormals();
  geo.computeTangents();
  return geo;
}

/**
 * Slender arching bright-green grass blade geometry for the right-front accent cluster.
 */
function createGrassBladeGeometry(): THREE.BufferGeometry {
  const segs = 7;
  const height = 0.56;
  const baseWidth = 0.025;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const halfW = baseWidth * 0.5 * Math.pow(1 - t, 0.78);
    const y = t * height - t * t * 0.065;
    const z = t * t * 0.21;

    positions.push(-halfW, y, z);
    positions.push(halfW, y, z);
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
 * Gently curved slender trailing vine stem geometry (organic S-curve, never stiff sticks).
 */
function createCurvedStemGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0.5, 0),
    new THREE.Vector3(0.018, 0.16, 0.015),
    new THREE.Vector3(-0.015, -0.18, 0.008),
    new THREE.Vector3(0.012, -0.5, -0.012),
  ]);
  return new THREE.TubeGeometry(curve, 8, 0.0028, 4, false);
}

/**
 * Natural pillowy crown height profile around 360° of the basin rim.
 * Matches Image 1: lush full pillowy shoulders on left/back/right, opening cleanly
 * at front-center (+Z, angle ≈ PI/2) so the sleek dark charcoal ceramic bowl belly
 * and calm emerald pool with fish are framed unmistakably.
 */
function crownMoundProfile(angle: number): {
  heightBoost: number;
  radialWidth: number;
  cascadeWeight: number;
  frontOpenMask: number;
} {
  // angle = 0 is +X (right), PI/2 is +Z (front toward camera), PI is -X (left), -PI/2 is -Z (back)
  const frontFactor = Math.max(0, Math.sin(angle));
  const backFactor = Math.max(0, -Math.sin(angle));

  const wave =
    Math.sin(angle * 3.0 + 0.5) * 0.048 +
    Math.cos(angle * 5.0 - 0.8) * 0.032 +
    Math.sin(angle * 7.0 + 1.9) * 0.018;

  // Front opening window directly facing the camera so charcoal bowl front & pool stay clear
  const frontOpenMask = Math.pow(frontFactor, 3.6);
  const heightBoost = 0.25 + backFactor * 0.12 + wave - frontOpenMask * 0.34;
  const radialWidth = 0.48 - frontOpenMask * 0.28 + Math.cos(angle * 2.0) * 0.05;

  // Dramatic hanging vine curtains on left (angle ~ 2.45..3.35) & front-right (angle ~ 0.35..0.95)
  const leftDist = Math.abs(Math.atan2(Math.sin(angle - 2.74), Math.cos(angle - 2.74)));
  const rightDist = Math.abs(Math.atan2(Math.sin(angle - 0.54), Math.cos(angle - 0.54)));
  const backLeftDist = Math.abs(Math.atan2(Math.sin(angle + 2.3), Math.cos(angle + 2.3)));
  const cascadeWeight = Math.max(
    Math.exp(-leftDist * leftDist * 4.2) * 1.08,
    Math.exp(-rightDist * rightDist * 4.6) * 1.12,
    Math.exp(-backLeftDist * backLeftDist * 3.4) * 0.52,
  );

  return { heightBoost, radialWidth, cascadeWeight, frontOpenMask };
}

export function buildHydrocotyleWreath(
  textures: ProceduralTextureBundle,
): HydrocotyleWreathResult {
  const group = new THREE.Group();
  group.name = 'HydrocotyleVelvetWreath';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const rand = createSeededRandom(314159);

  const foliageUniforms = createFoliageUniforms(LAMP_LIGHT_POS, 1.0);

  // 1. Dark mossy shadow cushion hugging the back & side rim (carved low in front-center)
  const cushionGeo = new THREE.TorusGeometry(1.78, 0.26, 18, 72);
  cushionGeo.rotateX(Math.PI / 2);
  const cPos = cushionGeo.attributes.position;
  for (let i = 0; i < cPos.count; i++) {
    const x = cPos.getX(i);
    const y = cPos.getY(i);
    const z = cPos.getZ(i);
    const a = Math.atan2(z, x);
    const prof = crownMoundProfile(a);
    // Keep front-center cushion very low & slim so the matte charcoal rim and pearlweed show cleanly
    const yScale = 0.62 * (1 - prof.frontOpenMask * 0.78);
    const radialScale = 1.0 + (prof.radialWidth - 0.42) * 0.26 - prof.frontOpenMask * 0.04;
    const lump = Math.sin(a * 9.0 + y * 5.0) * 0.022;
    cPos.setXYZ(
      i,
      x * radialScale + Math.cos(a) * lump,
      y * yScale + BASIN_RIM_Y + prof.heightBoost * 0.22 - 0.04 - prof.frontOpenMask * 0.09,
      z * radialScale + Math.sin(a) * lump,
    );
  }
  cushionGeo.computeVertexNormals();
  geometries.push(cushionGeo);

  const cushionMat = new THREE.MeshStandardMaterial({
    color: 0x071a0e,
    roughness: 0.96,
    metalness: 0.0,
  });
  materials.push(cushionMat);
  const cushionMesh = new THREE.Mesh(cushionGeo, cushionMat);
  cushionMesh.name = 'MossUnderCushion';
  cushionMesh.receiveShadow = true;
  group.add(cushionMesh);

  // 2. Dense 360° Instanced Hydrocotyle Leaf Cloud with Scalloped Alpha + Vein Normal + Waxy Roughness
  const leafGeo = createHydrocotyleLeafGeometry();
  geometries.push(leafGeo);

  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: textures.leafMap,
    alphaMap: textures.leafAlpha,
    alphaTest: 0.44,
    normalMap: textures.leafNormal,
    normalScale: new THREE.Vector2(0.85, 0.85),
    roughnessMap: textures.leafRoughness,
    roughness: 0.82,
    metalness: 0.02,
    envMapIntensity: 0.72,
    side: THREE.DoubleSide,
  });
  applyFoliageShader(leafMat, foliageUniforms, 'hydrocotyle-leaves-v4', true);
  materials.push(leafMat);

  const crownLeafCount = 3100;
  const cascadeLeafCount = 1250;
  const waterEdgeLeafCount = 450;
  const totalLeaves = crownLeafCount + cascadeLeafCount + waterEdgeLeafCount;

  const leafMesh = new THREE.InstancedMesh(leafGeo, leafMat, totalLeaves);
  leafMesh.name = 'HydrocotyleLeaves';
  leafMesh.castShadow = true;
  leafMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();
  // Organic botanical palette: deep ink-emerald -> olive-moss -> lush mid green -> sprout chartreuse + subtle dry-tip accents
  const sunlitYellowGreen = new THREE.Color('#a4de44');
  const sproutChartreuse = new THREE.Color('#b8e64c');
  const warmChartreuse = new THREE.Color('#66b028');
  const midEmeraldGreen = new THREE.Color('#215d1a');
  const deepOliveGreen = new THREE.Color('#2f4a19');
  const deepForestGreen = new THREE.Color('#092012');
  const dryOchreTip = new THREE.Color('#867d2c');

  let idx = 0;

  const assignLeafColor = (x: number, y: number, z: number, sunBias: number) => {
    const r = Math.hypot(x, z);
    const heightT = THREE.MathUtils.clamp((y - 0.56) / 0.84, 0, 1);
    const coneT = THREE.MathUtils.clamp(1.0 - (r - 1.15) / 1.35, 0, 1);
    const lightScore = THREE.MathUtils.clamp(
      heightT * 0.68 + coneT * 0.24 + sunBias + (rand() - 0.5) * 0.24,
      0,
      1,
    );

    if (lightScore > 0.70) {
      color.lerpColors(warmChartreuse, sunlitYellowGreen, (lightScore - 0.70) / 0.30);
    } else if (lightScore > 0.36) {
      color.lerpColors(midEmeraldGreen, warmChartreuse, (lightScore - 0.36) / 0.34);
    } else {
      color.lerpColors(deepForestGreen, midEmeraldGreen, lightScore / 0.36);
    }

    // Natural organic botanical leaf-to-leaf variation (breaks CG uniform green!)
    const variantRoll = rand();
    if (variantRoll < 0.14) {
      // Deep olive-green mature leaves
      color.lerp(deepOliveGreen, 0.38 + rand() * 0.25);
    } else if (variantRoll < 0.30 && lightScore > 0.45) {
      // Tender young sunlit sprout shoots
      color.lerp(sproutChartreuse, 0.32 + rand() * 0.28);
    } else if (variantRoll > 0.955) {
      // Occasional subtly aged / delicately dried warm ochre-olive margin leaf
      color.lerp(dryOchreTip, 0.42 + rand() * 0.24);
    }

    color.offsetHSL((rand() - 0.5) * 0.028, (rand() - 0.5) * 0.07, (rand() - 0.5) * 0.055);
    leafMesh.setColorAt(idx, color);
  };

  // Layer A: Thick pillowy 360° velvet cloud wreath (carved open cleanly at front-center!)
  for (let i = 0; i < crownLeafCount; i++) {
    // Reject most dense high leaves right across front-center so the sleek dark bowl rim & pool shine through
    let angle = rand() * Math.PI * 2;
    let prof = crownMoundProfile(angle);
    if (prof.frontOpenMask > 0.52 && rand() < 0.78) {
      // Redistribute onto the lush side & back shoulders
      angle = rand() < 0.5 ? (rand() * Math.PI * 1.15 - Math.PI) : (rand() * 0.95 - 0.2);
      prof = crownMoundProfile(angle);
    }

    const phi = -0.38 + rand() * (Math.PI * 1.48);
    // Hug the pillowy cushion surface tightly so zero smooth cushion or floating air gaps appear
    const shell = 0.72 + Math.pow(rand(), 0.75) * 0.34;
    const tubeR = prof.radialWidth * shell;

    const ringCenterR = 1.79 - prof.frontOpenMask * 0.05;
    const radialOffset = Math.cos(phi) * tubeR * (0.98 + (rand() - 0.5) * 0.14);
    const r = ringCenterR + radialOffset;

    const verticalSpan = (0.22 + Math.max(0, prof.heightBoost) * 0.32) * shell;
    const y =
      BASIN_RIM_Y +
      0.01 +
      prof.heightBoost * 0.24 +
      Math.sin(phi) * verticalSpan +
      (rand() - 0.5) * 0.045;

    const finalY = prof.frontOpenMask > 0.4 ? Math.min(BASIN_RIM_Y + 0.04, Math.max(0.88, y)) : y;

    const x = Math.cos(angle) * r;
    const z = Math.sin(angle) * r;

    dummy.position.set(x, finalY, z);
    const tiltOut = (Math.PI / 2 - phi) * 0.52;
    dummy.rotation.set(
      (rand() - 0.5) * 0.65 + Math.sin(angle) * tiltOut,
      rand() * Math.PI * 2,
      (rand() - 0.5) * 0.65 - Math.cos(angle) * tiltOut,
    );
    const scale = (0.82 + rand() * 0.56) * (1.0 + Math.max(0, Math.sin(phi)) * 0.14);
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    leafMesh.setMatrixAt(idx, dummy.matrix);

    // Outer/top leaves get sunlit bias; deeper inner shell gets darker crevice shading for 3D depth!
    const depthShade = (shell - 0.72) * 0.45;
    const sunBias = Math.sin(phi) * 0.22 + depthShade;
    assignLeafColor(x, finalY, z, sunBias);
    idx++;
  }

  // Layer B: Graceful cascading tendrils draping down the left & front-right dark ceramic flanks
  const vineCount = 128;
  const vineStemPositions: THREE.Matrix4[] = [];
  const vineStemColors: THREE.Color[] = [];
  const leavesPerVine = Math.floor(cascadeLeafCount / vineCount);

  for (let v = 0; v < vineCount; v++) {
    let angle = 0;
    const bucket = rand();
    if (bucket < 0.46) {
      // Left cascade curtain (7:30–9:30 o'clock)
      angle = 2.66 + (rand() - 0.5) * 0.86;
    } else if (bucket < 0.90) {
      // Front-right cascade curtain (3:30–5:00 o'clock)
      angle = 0.48 + (rand() - 0.5) * 0.74;
    } else {
      // Back & side shorter cascades
      angle = -1.5 + (rand() - 0.5) * 2.2;
    }

    const prof = crownMoundProfile(angle);
    const vineLength = (0.38 + rand() * 0.68) * (0.56 + prof.cascadeWeight * 0.56);
    const startY = BASIN_RIM_Y + 0.08 + rand() * 0.14;
    const startR = 1.96 + rand() * 0.22;
    const swayDrift = (rand() - 0.5) * 0.18;

    // Delicate curved stem tucked slightly inside the leaf curtain
    const midY = startY - vineLength * 0.48;
    const midR = startR - 0.015;
    dummy.position.set(
      Math.cos(angle + swayDrift * 0.4) * midR,
      midY,
      Math.sin(angle + swayDrift * 0.4) * midR,
    );
    dummy.rotation.set(
      Math.sin(angle) * 0.08,
      -angle + rand() * 0.6,
      -Math.cos(angle) * 0.08,
    );
    dummy.scale.set(1, vineLength * 0.92, 1);
    dummy.updateMatrix();
    vineStemPositions.push(dummy.matrix.clone());
    vineStemColors.push(new THREE.Color('#1c4213').offsetHSL(0, 0, (rand() - 0.5) * 0.04));

    for (let k = 0; k < leavesPerVine && idx < crownLeafCount + cascadeLeafCount; k++) {
      const t = (k + rand() * 0.65) / leavesPerVine;
      const y = Math.max(0.05, startY - t * vineLength);
      const bowlContourR = 1.92 - Math.pow(Math.max(0, 1.0 - y / BASIN_RIM_Y), 1.45) * 0.24;
      const drapeOut = 0.08 + (1 - t) * 0.14 + Math.sin(t * Math.PI) * 0.07;
      const r = Math.max(bowlContourR + 0.05, startR * (1 - t * 0.05) + drapeOut * 0.22);
      const localAngle = angle + swayDrift * t + (rand() - 0.5) * 0.05;

      const x = Math.cos(localAngle) * r + (rand() - 0.5) * 0.055;
      const z = Math.sin(localAngle) * r + (rand() - 0.5) * 0.055;

      dummy.position.set(x, y, z);
      dummy.rotation.set(
        Math.sin(localAngle) * (0.72 + t * 0.45) + (rand() - 0.5) * 0.55,
        rand() * Math.PI * 2,
        -Math.cos(localAngle) * (0.72 + t * 0.45) + (rand() - 0.5) * 0.55,
      );
      const scale = (0.74 + rand() * 0.52) * (1.06 - t * 0.26);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      leafMesh.setMatrixAt(idx, dummy.matrix);

      assignLeafColor(x, y, z, -0.16 - t * 0.30);
      idx++;
    }
  }

  // Layer C: Overhanging inner leaves softly framing the calm emerald pool edge
  while (idx < totalLeaves) {
    let angle = rand() * Math.PI * 2;
    const frontFactor = Math.max(0, Math.sin(angle));
    if (frontFactor > 0.85 && rand() < 0.72) {
      angle = angle + Math.PI; // Keep front-center pool edge clean so pearlweed shines
    }
    const innerR = 1.24 + rand() * 0.36;
    const y = 0.90 + rand() * 0.22;
    const x = Math.cos(angle) * innerR;
    const z = Math.sin(angle) * innerR;

    dummy.position.set(x, y, z);
    dummy.rotation.set(
      (rand() - 0.5) * 0.5,
      rand() * Math.PI * 2,
      (rand() - 0.5) * 0.5,
    );
    const scale = 0.62 + rand() * 0.46;
    dummy.scale.set(scale, scale, scale);
    dummy.updateMatrix();
    leafMesh.setMatrixAt(idx, dummy.matrix);

    assignLeafColor(x, y, z, -0.02);
    idx++;
  }

  leafMesh.instanceMatrix.needsUpdate = true;
  if (leafMesh.instanceColor) leafMesh.instanceColor.needsUpdate = true;
  leafMesh.computeBoundingSphere();
  group.add(leafMesh);

  // Delicate curved trailing vine stems
  const stemGeo = createCurvedStemGeometry();
  geometries.push(stemGeo);
  const stemMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.0,
  });
  applyFoliageShader(stemMat, foliageUniforms, 'hydrocotyle-stems-v2');
  materials.push(stemMat);

  const stemInstanced = new THREE.InstancedMesh(stemGeo, stemMat, vineStemPositions.length);
  stemInstanced.name = 'TrailingVineStems';
  for (let i = 0; i < vineStemPositions.length; i++) {
    stemInstanced.setMatrixAt(i, vineStemPositions[i]);
    stemInstanced.setColorAt(i, vineStemColors[i]);
  }
  stemInstanced.instanceMatrix.needsUpdate = true;
  if (stemInstanced.instanceColor) stemInstanced.instanceColor.needsUpdate = true;
  stemInstanced.computeBoundingSphere();
  group.add(stemInstanced);

  // 3. Distinctive Front-Right Slender Arching Grass & Mini Fern Tuft (matches Image 1 & 3!)
  const grassGeo = createGrassBladeGeometry();
  geometries.push(grassGeo);

  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  applyFoliageShader(grassMat, foliageUniforms, 'accent-grass-v3');
  materials.push(grassMat);

  const bladeCount = 190;
  const grassInstanced = new THREE.InstancedMesh(grassGeo, grassMat, bladeCount);
  grassInstanced.name = 'AccentGrassTuft';
  grassInstanced.castShadow = true;
  grassInstanced.receiveShadow = true;

  // Positioned cleanly on the front-right rim (~4:30 o'clock) between the pool & right cascade
  const tuftCenterX = 0.88;
  const tuftCenterZ = 1.24;
  const tuftCenterY = BASIN_RIM_Y - 0.14;

  for (let i = 0; i < bladeCount; i++) {
    const spreadR = Math.pow(rand(), 0.72) * 0.34;
    const spreadA = rand() * Math.PI * 2;
    const bx = tuftCenterX + Math.cos(spreadA) * spreadR;
    const bz = tuftCenterZ + Math.sin(spreadA) * spreadR * 0.82;
    const by = tuftCenterY + (rand() - 0.5) * 0.05;

    dummy.position.set(bx, by, bz);
    const yaw = Math.atan2(bx - tuftCenterX, bz - tuftCenterZ) + (rand() - 0.5) * 0.75;
    const lean = 0.12 + (spreadR / 0.34) * 0.58 + rand() * 0.24;
    dummy.rotation.set(lean, yaw, (rand() - 0.5) * 0.24);

    const hScale = 0.65 + rand() * 0.78;
    const wScale = 0.75 + rand() * 0.55;
    dummy.scale.set(wScale, hScale, hScale);
    dummy.updateMatrix();
    grassInstanced.setMatrixAt(i, dummy.matrix);

    color.lerpColors(
      new THREE.Color('#0c3815'),
      new THREE.Color('#9be042'),
      0.22 + rand() * 0.78,
    );
    grassInstanced.setColorAt(i, color);
  }
  grassInstanced.instanceMatrix.needsUpdate = true;
  if (grassInstanced.instanceColor) grassInstanced.instanceColor.needsUpdate = true;
  grassInstanced.computeBoundingSphere();
  group.add(grassInstanced);

  return {
    group,
    foliageUniforms,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
