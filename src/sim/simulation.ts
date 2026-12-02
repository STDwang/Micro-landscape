import type {
  BackgroundMode,
  EnergyPulseState,
  FishAgent,
  FishSpecies,
  RippleEvent,
  SimulationState,
} from './types';

export const MAX_RIPPLES = 8;
export const RIPPLE_LIFETIME_SEC = 3.2;
export const IDLE_POWER_SAVE_DELAY_SEC = 10.0;
export const ACTIVE_FPS = 60;
export const IDLE_FPS = 30;

/**
 * Deterministic PRNG (Mulberry32) so procedural placement and simulation are repeatable.
 */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Parse initial background mode from URL query string (`?mode=desktop`).
 */
export function parseBackgroundModeFromSearch(search: string): BackgroundMode {
  const params = new URLSearchParams(search);
  return params.get('mode') === 'desktop' ? 'desktop' : 'window';
}

/**
 * Compute target FPS based on time elapsed since last interaction.
 * Drops to 30fps after 10 seconds of idle time to save desktop battery/CPU.
 */
export function computeTargetFps(
  nowSec: number,
  lastInteractionSec: number,
  idleDelaySec: number = IDLE_POWER_SAVE_DELAY_SEC,
): { targetFps: number; isIdlePowerSave: boolean } {
  const idleDuration = Math.max(0, nowSec - lastInteractionSec);
  const isIdlePowerSave = idleDuration >= idleDelaySec;
  return {
    targetFps: isIdlePowerSave ? IDLE_FPS : ACTIVE_FPS,
    isIdlePowerSave,
  };
}

/**
 * Create the initial school of 8 graceful fish (4 warm orange-red, 4 neon-blue).
 */
export function createInitialFishSchool(
  poolRadius: number,
  waterY: number,
  seed: number = 20260401,
): FishAgent[] {
  const rand = createSeededRandom(seed);
  const specs: Array<{
    species: FishSpecies;
    angle: number;
    radiusFrac: number;
    depthOffset: number;
    scale: number;
    orbitDir: 1 | -1;
  }> = [
    // Prominent warm orange-red guppies / medaka near upper-mid clear zone
    { species: 'orange', angle: 0.45, radiusFrac: 0.22, depthOffset: -0.075, scale: 1.08, orbitDir: 1 },
    { species: 'orange', angle: 2.35, radiusFrac: 0.46, depthOffset: -0.095, scale: 1.12, orbitDir: -1 },
    { species: 'orange', angle: 4.55, radiusFrac: 0.38, depthOffset: -0.105, scale: 0.94, orbitDir: 1 },
    { species: 'orange', angle: 3.15, radiusFrac: 0.62, depthOffset: -0.135, scale: 0.86, orbitDir: 1 },
    // Shimmering neon-blue tetras / ricefish schooling smoothly
    { species: 'neonBlue', angle: 1.35, radiusFrac: 0.42, depthOffset: -0.088, scale: 1.02, orbitDir: -1 },
    { species: 'neonBlue', angle: 5.55, radiusFrac: 0.32, depthOffset: -0.115, scale: 0.96, orbitDir: -1 },
    { species: 'neonBlue', angle: 0.92, radiusFrac: 0.56, depthOffset: -0.125, scale: 0.92, orbitDir: 1 },
    { species: 'neonBlue', angle: 3.85, radiusFrac: 0.28, depthOffset: -0.145, scale: 0.88, orbitDir: -1 },
  ];

  return specs.map((spec, idx) => {
    const r = poolRadius * spec.radiusFrac;
    const x = Math.cos(spec.angle) * r;
    const z = Math.sin(spec.angle) * r;
    const tangentAngle = spec.angle + (spec.orbitDir * Math.PI) / 2;
    const cruiseSpeed = (spec.species === 'orange' ? 0.24 : 0.29) + rand() * 0.06;
    const y = waterY + spec.depthOffset;
    return {
      id: idx,
      species: spec.species,
      x,
      y,
      z,
      vx: Math.cos(tangentAngle) * cruiseSpeed,
      vz: Math.sin(tangentAngle) * cruiseSpeed,
      heading: tangentAngle,
      targetY: y,
      cruiseSpeed,
      currentSpeed: cruiseSpeed,
      preferredRadius: Math.min(poolRadius * 0.72, Math.max(poolRadius * 0.16, r)),
      orbitDir: spec.orbitDir,
      tailPhase: rand() * Math.PI * 2,
      scale: spec.scale,
      startleTimer: 0,
      turnNoiseSeed: rand() * 100,
    };
  });
}

export function createSimulationState(
  poolRadius: number = 1.38,
  waterY: number = 0.78,
): SimulationState {
  return {
    time: 0,
    ripples: [],
    fish: createInitialFishSchool(poolRadius, waterY),
    energy: {
      level: 0,
      pulseCount: 0,
      lastInteractionTime: 0,
    },
    poolRadius,
    waterY,
  };
}

/**
 * Add a concentric water ripple and gently startle fish near the impact point.
 */
export function addRippleAndScatterFish(
  state: SimulationState,
  worldX: number,
  worldZ: number,
  strength: number = 0.85,
  scatterFish: boolean = true,
): void {
  const clampedStrength = Math.max(0.15, Math.min(1.5, strength));
  // Clamp ripple origin inside the open water pool
  const dist = Math.hypot(worldX, worldZ);
  const maxR = state.poolRadius * 0.88;
  const rx = dist > maxR && dist > 1e-5 ? (worldX / dist) * maxR : worldX;
  const rz = dist > maxR && dist > 1e-5 ? (worldZ / dist) * maxR : worldZ;

  state.ripples.push({
    x: rx,
    z: rz,
    startTime: state.time,
    strength: clampedStrength,
  });

  if (state.ripples.length > MAX_RIPPLES) {
    state.ripples.splice(0, state.ripples.length - MAX_RIPPLES);
  }

  state.energy.lastInteractionTime = state.time;

  if (!scatterFish) return;

  const scatterRadius = state.poolRadius * 0.95;
  for (const fish of state.fish) {
    const dx = fish.x - rx;
    const dz = fish.z - rz;
    const d = Math.hypot(dx, dz);
    if (d < scatterRadius) {
      const proximity = 1 - d / scatterRadius;
      const pushMag = (0.55 + proximity * 0.85) * Math.min(1.2, clampedStrength);
      // If ripple lands right on top of the fish, scatter in a deterministic angle
      const angle =
        d > 0.02
          ? Math.atan2(dz, dx)
          : fish.heading + Math.PI * 0.65;
      const boostSpeed = fish.cruiseSpeed * (2.1 + proximity * 1.4);
      fish.vx = Math.cos(angle) * boostSpeed * pushMag + fish.vx * 0.25;
      fish.vz = Math.sin(angle) * boostSpeed * pushMag + fish.vz * 0.25;
      fish.currentSpeed = Math.hypot(fish.vx, fish.vz);
      fish.heading = Math.atan2(fish.vz, fish.vx);
      fish.startleTimer = Math.max(fish.startleTimer, 0.75 + proximity * 0.7);
      // Dive very slightly when startled
      fish.targetY = Math.max(state.waterY - 0.185, fish.targetY - 0.025 * proximity);
    }
  }
}

/**
 * Trigger an ambient energy pulse (keyboard stroke, clock tick, or external API call).
 */
export function triggerEnergyPulse(
  state: SimulationState,
  intensity: number = 0.75,
  rippleX?: number,
  rippleZ?: number,
): void {
  const clamped = Math.max(0.1, Math.min(1.5, intensity));
  state.energy.level = Math.min(1.5, Math.max(state.energy.level * 0.45, 0) + clamped);
  state.energy.pulseCount += 1;
  state.energy.lastInteractionTime = state.time;

  // Pick a graceful point in the inner pool if not explicitly supplied
  const angle = state.energy.pulseCount * 2.39996; // Golden angle distribution
  const radius = state.poolRadius * (0.14 + ((state.energy.pulseCount * 0.29) % 0.36));
  const rx = rippleX ?? Math.cos(angle) * radius;
  const rz = rippleZ ?? Math.sin(angle) * radius;

  addRippleAndScatterFish(state, rx, rz, clamped * 0.72, clamped >= 0.6);
}

/**
 * Advance simulation by delta seconds: decays energy, prunes expired ripples,
 * and updates smooth boid-like circular swimming for all fish inside the basin.
 */
export function stepSimulation(state: SimulationState, rawDt: number): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.1);
  state.time += dt;

  // Smooth exponential decay of leaf/water energy pulse
  state.energy.level *= Math.exp(-2.1 * dt);
  if (state.energy.level < 0.001) {
    state.energy.level = 0;
  }

  // Prune finished ripples
  if (state.ripples.length > 0) {
    state.ripples = state.ripples.filter(
      (r) => state.time - r.startTime < RIPPLE_LIFETIME_SEC,
    );
  }

  const maxSwimRadius = state.poolRadius * 0.76;
  const minDepthY = state.waterY - 0.19;
  const maxDepthY = state.waterY - 0.065;
  const fishList = state.fish;

  for (let i = 0; i < fishList.length; i++) {
    const f = fishList[i];
    const radialDist = Math.hypot(f.x, f.z);
    const radialAngle = Math.atan2(f.z, f.x);

    // 1) Gentle orbital cruising force around preferred radius
    const desiredTangent = radialAngle + (f.orbitDir * Math.PI) / 2;
    const wander =
      Math.sin(state.time * 0.55 + f.turnNoiseSeed) * 0.34 +
      Math.cos(state.time * 0.27 + f.turnNoiseSeed * 1.7) * 0.22;

    const radialError = f.preferredRadius - radialDist;
    const targetDirX =
      Math.cos(desiredTangent + wander) + Math.cos(radialAngle) * radialError * 0.7;
    const targetDirZ =
      Math.sin(desiredTangent + wander) + Math.sin(radialAngle) * radialError * 0.7;

    let steerX = targetDirX;
    let steerZ = targetDirZ;

    // 2) Soft separation from other fish so they never clip through each other
    for (let j = 0; j < fishList.length; j++) {
      if (i === j) continue;
      const other = fishList[j];
      const dx = f.x - other.x;
      const dz = f.z - other.z;
      const d = Math.hypot(dx, dz);
      const minSep = 0.26;
      if (d > 1e-4 && d < minSep) {
        const push = ((minSep - d) / minSep) * 1.85;
        steerX += (dx / d) * push;
        steerZ += (dz / d) * push;
      }
    }

    // 3) Smooth pool boundary containment (turn smoothly inward before hitting pearlweed rim)
    if (radialDist > maxSwimRadius * 0.82) {
      const wallFactor = (radialDist - maxSwimRadius * 0.82) / (maxSwimRadius * 0.22);
      const inwardStrength = Math.max(0, wallFactor) * 4.5;
      steerX -= (f.x / Math.max(radialDist, 1e-4)) * inwardStrength;
      steerZ -= (f.z / Math.max(radialDist, 1e-4)) * inwardStrength;
    }

    // 4) Relax startle speed back down to calm cruise speed
    if (f.startleTimer > 0) {
      f.startleTimer = Math.max(0, f.startleTimer - dt);
    }
    const desiredSpeed =
      f.startleTimer > 0
        ? f.cruiseSpeed * (1.0 + f.startleTimer * 1.35)
        : f.cruiseSpeed;
    f.currentSpeed += (desiredSpeed - f.currentSpeed) * (1 - Math.exp(-3.2 * dt));

    const steerLen = Math.hypot(steerX, steerZ);
    if (steerLen > 1e-4) {
      const desiredVx = (steerX / steerLen) * f.currentSpeed;
      const desiredVz = (steerZ / steerLen) * f.currentSpeed;
      const turnRate = f.startleTimer > 0 ? 4.8 : 2.1;
      const blend = 1 - Math.exp(-turnRate * dt);
      f.vx += (desiredVx - f.vx) * blend;
      f.vz += (desiredVz - f.vz) * blend;
    }

    // Integrate position
    f.x += f.vx * dt;
    f.z += f.vz * dt;

    // Hard safety clamp inside pool radius so fish never escape the ceramic basin
    const nextR = Math.hypot(f.x, f.z);
    if (nextR > maxSwimRadius) {
      const scale = maxSwimRadius / nextR;
      f.x *= scale;
      f.z *= scale;
      // Reflect outward radial velocity gently inward
      const nx = f.x / maxSwimRadius;
      const nz = f.z / maxSwimRadius;
      const radialDot = f.vx * nx + f.vz * nz;
      if (radialDot > 0) {
        f.vx -= 1.4 * radialDot * nx;
        f.vz -= 1.4 * radialDot * nz;
      }
    }

    // Smoothly orient heading along velocity vector
    const speedNow = Math.hypot(f.vx, f.vz);
    if (speedNow > 1e-4) {
      const velAngle = Math.atan2(f.vz, f.vx);
      let diff = velAngle - f.heading;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      f.heading += diff * (1 - Math.exp(-8.5 * dt));
    }

    // Gentle vertical bobbing between pearlweed mounds and water surface
    const restY =
      state.waterY -
      0.085 -
      (f.id % 4) * 0.022 +
      Math.sin(state.time * 0.65 + f.turnNoiseSeed) * 0.014;
    f.targetY += (restY - f.targetY) * (1 - Math.exp(-1.1 * dt));
    const clampedTargetY = Math.min(maxDepthY, Math.max(minDepthY, f.targetY));
    f.y += (clampedTargetY - f.y) * (1 - Math.exp(-2.8 * dt));

    // Advance swimming tail phase proportional to swimming speed
    const tailFreq = 6.5 + (f.currentSpeed / Math.max(f.cruiseSpeed, 0.1)) * 4.5;
    f.tailPhase += dt * tailFreq;
  }
}

export function getEnergySnapshot(energy: EnergyPulseState): EnergyPulseState {
  return { ...energy };
}
