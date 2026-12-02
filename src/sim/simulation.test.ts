import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACTIVE_FPS,
  CLOCK_REVERSE_DELAY_SEC,
  IDLE_FPS,
  IDLE_POWER_SAVE_DELAY_SEC,
  INITIAL_POST_SETUP_GROWTH,
  MAX_RIPPLES,
  RIPPLE_LIFETIME_SEC,
  addRippleAndScatterFish,
  computeTargetFps,
  createSimulationState,
  dropFoodPellets,
  parseBackgroundModeFromSearch,
  parseInitialSetupFromSearch,
  setSetupStage,
  setWeatherMode,
  stepSimulation,
  triggerEnergyPulse,
  updatePointerSense,
} from './simulation';

test('parseBackgroundModeFromSearch defaults to desktop and supports ?mode=window', () => {
  assert.equal(parseBackgroundModeFromSearch(''), 'desktop');
  assert.equal(parseBackgroundModeFromSearch('?foo=bar'), 'desktop');
  assert.equal(parseBackgroundModeFromSearch('?mode=desktop'), 'desktop');
  assert.equal(parseBackgroundModeFromSearch('?a=1&mode=window&b=2'), 'window');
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
  // 新版带自然神经反应延迟（0.04~0.16s），推进 0.35s 后应平滑加速游离
  for (let i = 0; i < 12; i++) {
    stepSimulation(state, 0.03);
  }
  assert.ok(targetFish.currentSpeed > initialSpeed, 'startled fish should accelerate smoothly after reaction delay');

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

test('setup stage 5 activates input clock acceleration and gentle reverse ebb with restFloor', () => {
  const state = createSimulationState(1.38, 0.78, 0, 0);
  assert.equal(state.growth.stage, 0);
  assert.equal(state.growth.growthProgress, 0);

  // 连续输入推动生态缸从空缸缓慢演变至巅峰爆盆
  for (let i = 0; i < 120; i++) {
    triggerEnergyPulse(state, 1.0, undefined, undefined, 'enter');
    stepSimulation(state, 0.1);
  }
  const peakedGrowth = state.growth.growthProgress;
  const dialAtPeak = state.growth.dialAngle;
  assert.ok(peakedGrowth > 0.85, `expected growth > 0.85, got ${peakedGrowth}`);
  assert.equal(state.growth.clockMode, 'accelerating');
  assert.ok(dialAtPeak > 1.0, 'dial should rotate clockwise while accelerating');

  // 停手超过 ebbDelaySec 后时钟逆转退潮，回落到垂蔓刚出现的 restFloor (0.62)
  const stepsToWait = Math.ceil((CLOCK_REVERSE_DELAY_SEC + 35) / 0.1);
  for (let i = 0; i < stepsToWait; i++) {
    stepSimulation(state, 0.1);
  }
  assert.ok(state.growth.growthProgress < peakedGrowth, 'growth should ebb when idle');
  assert.ok(
    state.growth.growthProgress >= state.growth.restFloor - 1e-4,
    'growth must stop at vine-start restFloor when idle',
  );
  assert.ok(state.growth.dialAngle < dialAtPeak, 'dial should reverse counter-clockwise during ebb');
});

test('parseInitialSetupFromSearch supports default vine-start baseline, ?stage=N, and ?demo=full', () => {
  assert.deepEqual(parseInitialSetupFromSearch(''), { stage: 5, growthProgress: 0.62 });
  assert.deepEqual(parseInitialSetupFromSearch('?stage=0'), { stage: 0, growthProgress: 0 });
  assert.deepEqual(parseInitialSetupFromSearch('?demo=full'), { stage: 5, growthProgress: 1.0 });
  assert.equal(parseInitialSetupFromSearch('?stage=3').stage, 3);
});

test('weather mode drives rain ripples, daytime dragonfly pointer-startle, and night fireflies', () => {
  const state = createSimulationState(1.38, 0.78, 5, 0.8, 'sunny');
  stepSimulation(state, 0.1);
  const dragonfly = state.insects.find((i) => i.kind === 'dragonfly')!;
  const firefly = state.insects.find((i) => i.kind === 'firefly')!;
  assert.equal(dragonfly.active, true);
  assert.equal(firefly.active, false);

  // 鼠标贴近蜻蜓时应触发受惊起飞
  updatePointerSense(state, dragonfly.x + 0.1, dragonfly.y, dragonfly.z + 0.1, 1.5, true);
  stepSimulation(state, 0.1);
  assert.equal(dragonfly.behavior, 'startled');

  // 切换到细雨模式：自动生成落雨涟漪
  setWeatherMode(state, 'rain');
  state.ripples = [];
  for (let i = 0; i < 15; i++) {
    stepSimulation(state, 0.1);
  }
  assert.ok(state.ripples.length > 0, 'rain weather should emit ambient ripples');

  // 切换到深夜模式：蜻蜓休息，萤火虫全部点亮
  setWeatherMode(state, 'night');
  stepSimulation(state, 0.1);
  assert.equal(dragonfly.active, false);
  assert.equal(firefly.active, true);
});

test('auto weather transitions night -> rain after 10s idle -> sunny after 10s active input, and click makes fish jump', () => {
  const state = createSimulationState(1.38, 0.78, 5, 0.65, 'night');
  assert.equal(state.weather, 'night');

  // 停手无输入 12 秒 -> 自动进入细雨
  for (let i = 0; i < 120; i++) {
    stepSimulation(state, 0.1);
  }
  assert.equal(state.weather, 'rain');
  assert.ok(state.rainIntensity > 0.3, 'rain should ramp up after 10s idle');

  // 鼠标点击触发 1 条小鱼跃出水面
  triggerEnergyPulse(state, 0.85, 0, 0, 'click');
  const jumping = state.fish.some((f) => f.jumpActive);
  assert.equal(jumping, true, 'mouse click should make a fish leap out of water');

  // 持续活跃输入超过 16 秒 -> 雨势逐渐变小并转为晴天
  for (let i = 0; i < 170; i++) {
    if (i % 10 === 0) triggerEnergyPulse(state, 0.7, undefined, undefined, 'key');
    stepSimulation(state, 0.1);
  }
  assert.equal(state.weather, 'sunny');
  assert.ok(state.rainIntensity < 0.2, 'rain should subside as weather turns sunny');
});

test('dropFoodPellets spawns sinking pellets and attracts fish to feed', () => {
  const state = createSimulationState(1.38, 0.78, 5, 0.5, 'sunny');
  dropFoodPellets(state, 0.1, -0.1);
  assert.equal(state.foodPellets.length, 5);
  assert.ok(
    state.fish.some((f) => f.behavior === 'curious'),
    'fish should become curious and swim toward food pellets',
  );
  const initialY = state.foodPellets[0].y;
  stepSimulation(state, 0.5);
  assert.ok(
    state.foodPellets.length < 5 || state.foodPellets[0].y < initialY,
    'food pellets should sink or get eaten by fish',
  );
});
