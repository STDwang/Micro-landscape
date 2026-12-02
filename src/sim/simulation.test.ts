import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVE_FPS,
  IDLE_FPS,
  IDLE_POWER_SAVE_DELAY_SEC,
  MAX_RIPPLES,
  RIPPLE_LIFETIME_SEC,
  addRippleAndScatterFish,
  computeTargetFps,
  createSimulationState,
  parseBackgroundModeFromSearch,
  stepSimulation,
  triggerEnergyPulse,
} from './simulation';

test('parseBackgroundModeFromSearch detects ?mode=desktop and defaults to window', () => {
  assert.equal(parseBackgroundModeFromSearch(''), 'window');
  assert.equal(parseBackgroundModeFromSearch('?foo=bar'), 'window');
  assert.equal(parseBackgroundModeFromSearch('?mode=desktop'), 'desktop');
  assert.equal(parseBackgroundModeFromSearch('?a=1&mode=desktop&b=2'), 'desktop');
  assert.equal(parseBackgroundModeFromSearch('?mode=window'), 'window');
});

test('computeTargetFps throttles down to 30fps after 10s of inactivity', () => {
  const active = computeTargetFps(5.0, 0.0);
  assert.equal(active.targetFps, ACTIVE_FPS);
  assert.equal(active.isIdlePowerSave, false);

  const atBoundary = computeTargetFps(IDLE_POWER_SAVE_DELAY_SEC, 0.0);
  assert.equal(atBoundary.targetFps, IDLE_FPS);
  assert.equal(atBoundary.isIdlePowerSave, true);

  const awakened = computeTargetFps(15.0, 14.5);
  assert.equal(awakened.targetFps, ACTIVE_FPS);
  assert.equal(awakened.isIdlePowerSave, false);
});

test('fish stay smoothly inside pool boundary across 300 simulation steps', () => {
  const state = createSimulationState(1.38, 0.78);
  assert.equal(state.fish.length, 8);
  const orangeCount = state.fish.filter((f) => f.species === 'orange').length;
  const neonCount = state.fish.filter((f) => f.species === 'neonBlue').length;
  assert.equal(orangeCount, 4);
  assert.equal(neonCount, 4);

  for (let i = 0; i < 300; i++) {
    stepSimulation(state, 1 / 60);
    for (const fish of state.fish) {
      const r = Math.hypot(fish.x, fish.z);
      assert.ok(r <= state.poolRadius * 0.77, `fish ${fish.id} escaped pool radius: ${r}`);
      assert.ok(fish.y < state.waterY, `fish ${fish.id} breached water surface: ${fish.y}`);
      assert.ok(Number.isFinite(fish.x) && Number.isFinite(fish.z) && Number.isFinite(fish.heading));
    }
  }
});

test('ripple caps at MAX_RIPPLES, expires after lifetime, and startles nearby fish', () => {
  const state = createSimulationState(1.38, 0.78);
  const targetFish = state.fish[0];
  const initialSpeed = targetFish.currentSpeed;

  addRippleAndScatterFish(state, targetFish.x + 0.05, targetFish.z + 0.05, 1.0, true);
  assert.equal(state.ripples.length, 1);
  assert.ok(targetFish.startleTimer > 0.5, 'nearby fish should become startled');
  assert.ok(targetFish.currentSpeed > initialSpeed, 'startled fish should accelerate');

  for (let i = 0; i < MAX_RIPPLES + 4; i++) {
    addRippleAndScatterFish(state, 0.1 * i, -0.05 * i, 0.7, false);
  }
  assert.equal(state.ripples.length, MAX_RIPPLES);

  // Advance past ripple lifetime
  for (let i = 0; i < 40; i++) {
    stepSimulation(state, (RIPPLE_LIFETIME_SEC + 0.2) / 40);
  }
  assert.equal(state.ripples.length, 0);
});

test('triggerEnergyPulse raises energy, emits ripple, and decays cleanly over time', () => {
  const state = createSimulationState(1.38, 0.78);
  assert.equal(state.energy.pulseCount, 0);
  assert.equal(state.energy.level, 0);

  triggerEnergyPulse(state, 0.9);
  assert.equal(state.energy.pulseCount, 1);
  assert.ok(state.energy.level >= 0.89);
  assert.equal(state.ripples.length, 1);

  for (let i = 0; i < 120; i++) {
    stepSimulation(state, 1 / 30);
  }
  assert.ok(state.energy.level < 0.05, 'energy should exponentially decay');
});
