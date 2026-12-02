import * as THREE from 'three';
import type { FishAgent } from '../../sim/types';
import { applyFishSwimShader, type FishShaderUniforms } from '../shaders';

export interface FishVisual {
  group: THREE.Group;
  uniforms: FishShaderUniforms;
}

export interface FishSchoolResult {
  group: THREE.Group;
  syncFromAgents: (agents: FishAgent[]) => void;
  dispose: () => void;
}

/**
 * Create a sculpted fusiform fish body aligned along +X (nose at +0.095, tail peduncle at -0.09).
 */
function createFishBodyGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(1, 18, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // -1..1
    const y = pos.getY(i);
    const z = pos.getZ(i);

    // Taper gently toward the tail (-X) and round smoothly at the nose (+X)
    const taper = x < 0 ? 0.34 + 0.66 * Math.pow(1 + x, 0.72) : 0.76 + 0.24 * Math.cos(x * Math.PI * 0.45);
    const bodyX = x * 0.096;
    const bodyY = y * 0.029 * taper;
    const bodyZ = z * 0.021 * taper;

    pos.setXYZ(i, bodyX, bodyY, bodyZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Flowing fan/forked caudal tail fin extending from peduncle (-0.075) to (-0.175).
 */
function createTailFinGeometry(isGuppyFan: boolean): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  if (isGuppyFan) {
    // Graceful broad guppy veil-tail
    shape.moveTo(-0.072, 0.008);
    shape.quadraticCurveTo(-0.125, 0.036, -0.175, 0.032);
    shape.quadraticCurveTo(-0.162, 0.0, -0.175, -0.032);
    shape.quadraticCurveTo(-0.125, -0.036, -0.072, -0.008);
    shape.closePath();
  } else {
    // Sleek forked neon-tetra tail
    shape.moveTo(-0.074, 0.007);
    shape.lineTo(-0.158, 0.032);
    shape.quadraticCurveTo(-0.132, 0.0, -0.158, -0.032);
    shape.lineTo(-0.074, -0.007);
    shape.closePath();
  }

  const geo = new THREE.ShapeGeometry(shape, 5);
  return geo;
}

function createDorsalFinGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.022, 0.02);
  shape.quadraticCurveTo(-0.015, 0.056, -0.058, 0.044);
  shape.lineTo(-0.042, 0.016);
  shape.closePath();
  return new THREE.ShapeGeometry(shape, 4);
}

function createPectoralFinGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.028, 0.0);
  shape.quadraticCurveTo(0.005, 0.0, -0.022, 0.036);
  shape.quadraticCurveTo(-0.006, 0.018, 0.028, 0.0);
  const geo = new THREE.ShapeGeometry(shape, 3);
  geo.rotateX(Math.PI / 2);
  return geo;
}

export function buildFishSchool(initialAgents: FishAgent[]): FishSchoolResult {
  const group = new THREE.Group();
  group.name = 'FishSchool';

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const bodyGeo = createFishBodyGeometry();
  const guppyTailGeo = createTailFinGeometry(true);
  const tetraTailGeo = createTailFinGeometry(false);
  const dorsalGeo = createDorsalFinGeometry();
  const pecGeo = createPectoralFinGeometry();
  const eyeGeo = new THREE.SphereGeometry(0.0052, 8, 8);
  const stripeGeo = new THREE.BoxGeometry(0.115, 0.007, 0.035);
  geometries.push(bodyGeo, guppyTailGeo, tetraTailGeo, dorsalGeo, pecGeo, eyeGeo, stripeGeo);

  const eyeMat = new THREE.MeshStandardMaterial({
    color: 0x0b0d10,
    roughness: 0.12,
    metalness: 0.2,
  });
  materials.push(eyeMat);

  const visuals: FishVisual[] = initialAgents.map((agent) => {
    const isOrange = agent.species === 'orange';
    const fishGroup = new THREE.Group();
    fishGroup.name = `Fish_${agent.species}_${agent.id}`;

    const uniforms: FishShaderUniforms = {
      uTailPhase: { value: agent.tailPhase },
      uSwimAmp: { value: 0.024 },
      uIridescenceColor: {
        value: new THREE.Color(isOrange ? '#ff6a28' : '#26e2ff'),
      },
    };

    const bodyMat = new THREE.MeshStandardMaterial({
      color: isOrange ? 0xff5a1f : 0x2692b8,
      roughness: 0.24,
      metalness: isOrange ? 0.14 : 0.38,
    });
    applyFishSwimShader(bodyMat, uniforms, `fish-body-${agent.species}-${agent.id}`);
    materials.push(bodyMat);

    const finMat = new THREE.MeshStandardMaterial({
      color: isOrange ? 0xff9347 : 0xd94b3d,
      roughness: 0.3,
      metalness: 0.08,
      transparent: true,
      opacity: isOrange ? 0.84 : 0.78,
      side: THREE.DoubleSide,
    });
    applyFishSwimShader(finMat, uniforms, `fish-fin-${agent.species}-${agent.id}`);
    materials.push(finMat);

    // 1. Primary body
    const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
    bodyMesh.castShadow = false;
    fishGroup.add(bodyMesh);

    // 2. Flowing caudal tail fin
    const tailMesh = new THREE.Mesh(isOrange ? guppyTailGeo : tetraTailGeo, finMat);
    fishGroup.add(tailMesh);

    // 3. Dorsal fin
    const dorsalMesh = new THREE.Mesh(dorsalGeo, finMat);
    fishGroup.add(dorsalMesh);

    // 4. Paired pectoral fins
    const leftPec = new THREE.Mesh(pecGeo, finMat);
    leftPec.position.set(0.015, -0.008, 0.015);
    fishGroup.add(leftPec);

    const rightPec = new THREE.Mesh(pecGeo, finMat);
    rightPec.position.set(0.015, -0.008, -0.015);
    rightPec.scale.set(1, 1, -1);
    fishGroup.add(rightPec);

    // 5. Neon-blue tetra luminous cyan lateral stripe
    if (!isOrange) {
      const stripeMat = new THREE.MeshStandardMaterial({
        color: 0x38f2ff,
        emissive: new THREE.Color('#19d8ff'),
        emissiveIntensity: 0.75,
        roughness: 0.2,
        metalness: 0.4,
      });
      applyFishSwimShader(stripeMat, uniforms, `fish-stripe-${agent.id}`);
      materials.push(stripeMat);

      const stripeMesh = new THREE.Mesh(stripeGeo, stripeMat);
      stripeMesh.position.set(0.018, 0.005, 0);
      fishGroup.add(stripeMesh);
    }

    // 6. Glossy paired eyes
    const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
    leftEye.position.set(0.068, 0.007, 0.013);
    const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
    rightEye.position.set(0.068, 0.007, -0.013);
    fishGroup.add(leftEye, rightEye);

    fishGroup.scale.setScalar(agent.scale * 1.18);
    fishGroup.position.set(agent.x, agent.y, agent.z);
    fishGroup.rotation.y = -agent.heading;
    group.add(fishGroup);

    return { group: fishGroup, uniforms };
  });

  const syncFromAgents = (agents: FishAgent[]) => {
    for (let i = 0; i < agents.length && i < visuals.length; i++) {
      const agent = agents[i];
      const visual = visuals[i];
      visual.group.position.set(agent.x, agent.y, agent.z);
      // Local fish forward is +X; Three.js Y-rotation maps +X to (cos r, 0, -sin r)
      visual.group.rotation.y = -agent.heading;
      // Subtle pitch & bank feel during darting turns
      visual.group.rotation.z = THREE.MathUtils.clamp((agent.targetY - agent.y) * 2.4, -0.18, 0.18);
      visual.uniforms.uTailPhase.value = agent.tailPhase;
      visual.uniforms.uSwimAmp.value = agent.startleTimer > 0 ? 0.036 : 0.022;
    }
  };

  return {
    group,
    syncFromAgents,
    dispose: () => {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
