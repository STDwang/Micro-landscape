import type {
  BackgroundMode,
  EcoParams,
  EnergyPulseState,
  FishAgent,
  FishSpecies,
  FoodPellet,
  GrowthClockState,
  InputEventKind,
  InsectAgent,
  RippleEvent,
  SetupStage,
  SetupStageMeta,
  SimulationState,
  WeatherMode,
} from './types';

export const MAX_RIPPLES = 8;
export const RIPPLE_LIFETIME_SEC = 3.2;
export const IDLE_POWER_SAVE_DELAY_SEC = 10.0;
export const ACTIVE_FPS = 60;
export const IDLE_FPS = 30;
export const AUTO_WEATHER_THRESHOLD_SEC = 10.0;

/** 默认生态缸参数 */
export const DEFAULT_ECO_PARAMS: EcoParams = {
  growthSpeed: 1.0,
  ebbDelaySec: 8,
  ebbSpeed: 1.0,
  rainDelaySec: 10,
  warmth: 1.0,
};

/** 左右外壁垂吊藤蔓草帘刚出现的演变节点（正常不输入时回放到此处，垂蔓缩回 0%，水草与游鱼完整保留） */
export const VINE_START_EVOLUTION = 0.62;
export const INITIAL_POST_SETUP_GROWTH = 0.0;
export const CLOCK_REVERSE_DELAY_SEC = 8.0;
export const PEAK_BLOOM_THRESHOLD = 0.88;
export const MAX_REST_FLOOR = VINE_START_EVOLUTION;

export function deriveStageFromEvolution(evolution: number): SetupStage {
  if (evolution < 0.04) return 0;
  if (evolution < 0.16) return 1;
  if (evolution < 0.30) return 2;
  if (evolution < 0.42) return 3;
  if (evolution < 0.54) return 4;
  return 5;
}

export const SETUP_STAGE_METAS: readonly SetupStageMeta[] = [
  {
    stage: 0,
    shortLabel: '空缸',
    actionLabel: '重置空缸',
    description: '古法粗陶黑缸与原木底座静候开缸',
  },
  {
    stage: 1,
    shortLabel: '铺底床',
    actionLabel: '1. 铺火山石与水草泥',
    description: '落入多孔火山石与黑水草泥颗粒铺平缸底',
  },
  {
    stage: 2,
    shortLabel: '缓流注水',
    actionLabel: '2. 垫膜缓流注水',
    description: '缸底垫起缓冲膜，清澈水流缓缓漫升',
  },
  {
    stage: 3,
    shortLabel: '铺洗脸巾',
    actionLabel: '3. 缸沿外折铺洗脸巾',
    description: '一圈柔顺白巾沿陶缸外缘贴合吸水导流',
  },
  {
    stage: 4,
    shortLabel: '挂苔嵌草',
    actionLabel: '4. 挂毛毛虫苔藓与天胡荽',
    description: '橙红苔藓环绕缸沿，嵌入初期翠绿天胡荽',
  },
  {
    stage: 5,
    shortLabel: '种草亮灯',
    actionLabel: '5. 种高珍珠、放鱼并亮灯',
    description: '铺开水下高珍珠、放进游鱼，悬起竹编暖灯',
  },
] as const;

export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function parseBackgroundModeFromSearch(search: string): BackgroundMode {
  const params = new URLSearchParams(search);
  // 默认纯透明桌面背景，仅当显式传入 ?mode=window 时显示窗台背景
  return params.get('mode') === 'window' ? 'window' : 'desktop';
}

export function parseWeatherModeFromSearch(search: string): WeatherMode {
  const params = new URLSearchParams(search);
  const w = params.get('weather');
  if (w === 'rain' || w === 'night' || w === 'sunny') return w;
  // 默认深夜模式（10s 无输入自动下雨，有输入 10s 后雨渐小转晴）
  return 'night';
}

export function parseInitialSetupFromSearch(search: string): {
  stage: SetupStage;
  growthProgress: number;
} {
  const params = new URLSearchParams(search);
  if (params.get('demo') === 'full') {
    return { stage: 5, growthProgress: 1.0 };
  }
  const rawStage = params.get('stage');
  if (rawStage !== null) {
    const parsed = Number(rawStage);
    if (Number.isInteger(parsed) && parsed >= 0 && parsed <= 5) {
      const mapG = [0.0, 0.14, 0.28, 0.40, 0.52, VINE_START_EVOLUTION][parsed];
      return {
        stage: parsed as SetupStage,
        growthProgress: mapG,
      };
    }
  }
  // 默认打开即处于「左右垂吊藤蔓刚出现的完整生态缸基准态(0.62)」，敲字立刻长出垂蔓爆盆；
  // 随时可在右键点击「重置空缸」从 0% 慢慢靠输入重新养起
  return { stage: 5, growthProgress: VINE_START_EVOLUTION };
}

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
    { species: 'orange', angle: 0.45, radiusFrac: 0.22, depthOffset: -0.085, scale: 1.08, orbitDir: 1 },
    { species: 'orange', angle: 2.35, radiusFrac: 0.46, depthOffset: -0.155, scale: 1.12, orbitDir: -1 },
    { species: 'orange', angle: 4.55, radiusFrac: 0.38, depthOffset: -0.225, scale: 0.94, orbitDir: 1 },
    { species: 'orange', angle: 3.15, radiusFrac: 0.60, depthOffset: -0.275, scale: 0.86, orbitDir: 1 },
    { species: 'neonBlue', angle: 1.35, radiusFrac: 0.42, depthOffset: -0.115, scale: 1.02, orbitDir: -1 },
    { species: 'neonBlue', angle: 5.55, radiusFrac: 0.32, depthOffset: -0.185, scale: 0.96, orbitDir: -1 },
    { species: 'neonBlue', angle: 0.92, radiusFrac: 0.54, depthOffset: -0.245, scale: 0.92, orbitDir: 1 },
    { species: 'neonBlue', angle: 3.85, radiusFrac: 0.28, depthOffset: -0.305, scale: 0.88, orbitDir: -1 },
  ];

  return specs.map((spec, idx) => {
    const r = poolRadius * spec.radiusFrac;
    const x = Math.cos(spec.angle) * r;
    const z = Math.sin(spec.angle) * r;
    const tangentAngle = spec.angle + (spec.orbitDir * Math.PI) / 2;
    const cruiseSpeed = (spec.species === 'orange' ? 0.21 : 0.25) + rand() * 0.045;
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
      preferredRadius: Math.min(poolRadius * 0.70, Math.max(poolRadius * 0.16, r)),
      orbitDir: spec.orbitDir,
      tailPhase: rand() * Math.PI * 2,
      tailAmp: 0.020,
      scale: spec.scale,
      startleTimer: 0,
      turnNoiseSeed: rand() * 100,
      behavior: 'glide',
      burstTimer: 0.8 + rand() * 2.4,
      interestX: 0,
      interestZ: 0,
      interestTimer: 0,
      turnVelocity: 0,
      reactionDelay: 0,
      fleeX: 0,
      fleeZ: 0,
      fleeStrength: 0,
      vy: 0,
      jumpActive: false,
    };
  });
}

/**
 * 创建生态缸周边微生灵：1 只精致蓝尾豆娘/蜻蜓 + 3 只夏夜萤火虫
 */
export function createInitialInsects(
  poolRadius: number,
  waterY: number,
  seed: number = 992026,
): InsectAgent[] {
  const rand = createSeededRandom(seed);
  const insects: InsectAgent[] = [];

  // 0: 蓝尾豆娘/蜻蜓
  insects.push({
    id: 0,
    kind: 'dragonfly',
    x: -1.35,
    y: waterY + 0.72,
    z: -0.45,
    vx: 0,
    vy: 0,
    vz: 0,
    heading: 0.4,
    wingPhase: 0,
    wingFold: 0,
    glowIntensity: 0,
    behavior: 'cruising',
    stateTimer: 4.5,
    targetX: 0.4,
    targetY: waterY + 0.56,
    targetZ: 0.25,
    seed: rand() * 100,
    active: false,
  });

  // 1..3: 夏夜萤火虫
  for (let i = 1; i <= 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.6;
    const r = poolRadius * (0.75 + rand() * 0.45);
    insects.push({
      id: i,
      kind: 'firefly',
      x: Math.cos(a) * r,
      y: waterY + 0.48 + rand() * 0.45,
      z: Math.sin(a) * r,
      vx: 0,
      vy: 0,
      vz: 0,
      heading: a + Math.PI / 2,
      wingPhase: rand() * Math.PI * 2,
      wingFold: 0,
      glowIntensity: 0.5,
      behavior: 'cruising',
      stateTimer: 2 + rand() * 3,
      targetX: Math.cos(a + 0.5) * r,
      targetY: waterY + 0.52 + rand() * 0.4,
      targetZ: Math.sin(a + 0.5) * r,
      seed: rand() * 100,
      active: false,
    });
  }

  return insects;
}

export function createInitialGrowthState(
  initialStage: SetupStage = 0,
  initialGrowth: number = 0,
): GrowthClockState {
  const fallbackGrowth =
    initialGrowth > 0 ? initialGrowth : [0.0, 0.14, 0.28, 0.40, 0.52, 0.62][initialStage];
  const clampedGrowth = Math.max(0, Math.min(1, fallbackGrowth));
  return {
    stage: deriveStageFromEvolution(clampedGrowth),
    stageAnimProgress: 1,
    growthProgress: clampedGrowth,
    vineOvergrowth: 0,
    peakGrowthReached: clampedGrowth,
    restFloor: computeRestFloor(clampedGrowth),
    inputMomentum: 0,
    clockMode: 'idle',
    dialAngle: 0,
    clockVisibility: 0,
    totalInputs: 0,
    lastGrowthInputTime: 0,
    manualOverride: false,
  };
}

export function computeRestFloor(peakGrowthReached: number): number {
  // 一旦养过“垂蔓刚出现（0.62）”节点，不输入时温柔回放到垂蔓 0% 刚出现的状态；
  // 仍在前期演变阶段（< 0.62）时保持已养成的底床/水体不倒退，只有手动点「重置空缸」才归零
  return Math.min(peakGrowthReached, VINE_START_EVOLUTION);
}

export function createSimulationState(
  poolRadius: number = 1.38,
  waterY: number = 0.78,
  initialStage: SetupStage = 0,
  initialGrowth: number = 0,
  initialWeather: WeatherMode = 'night',
  initialParams: Partial<EcoParams> = {},
): SimulationState {
  return {
    time: 0,
    weather: initialWeather,
    rainIntensity: initialWeather === 'rain' ? 1 : 0,
    sunIntensity: initialWeather === 'sunny' ? 1 : 0,
    activeInputStreakSec: 0,
    lastActivityTime: 0,
    windGust: 0,
    ripples: [],
    foodPellets: [],
    fish: createInitialFishSchool(poolRadius, waterY),
    insects: createInitialInsects(poolRadius, waterY),
    energy: {
      level: 0,
      pulseCount: 0,
      lastInteractionTime: 0,
    },
    growth: createInitialGrowthState(initialStage, initialGrowth),
    params: { ...DEFAULT_ECO_PARAMS, ...initialParams },
    poolRadius,
    waterY,
    pointerWorldX: 99,
    pointerWorldY: 99,
    pointerWorldZ: 99,
    pointerSpeed: 0,
    pointerActive: false,
    nextRainDropTime: 0.4,
  };
}

export function updateEcoParams(state: SimulationState, partial: Partial<EcoParams>): void {
  state.params = {
    growthSpeed: Math.max(0.5, Math.min(3.0, partial.growthSpeed ?? state.params.growthSpeed)),
    ebbDelaySec: Math.max(3, Math.min(30, partial.ebbDelaySec ?? state.params.ebbDelaySec)),
    ebbSpeed: Math.max(0.3, Math.min(3.0, partial.ebbSpeed ?? state.params.ebbSpeed)),
    rainDelaySec: Math.max(5, Math.min(30, partial.rainDelaySec ?? state.params.rainDelaySec)),
    warmth: Math.max(0.6, Math.min(1.4, partial.warmth ?? state.params.warmth)),
  };
}

export function setWeatherMode(state: SimulationState, weather: WeatherMode): void {
  state.weather = weather;
  state.rainIntensity = weather === 'rain' ? 1 : 0;
  state.sunIntensity = weather === 'sunny' ? 1 : 0;
  state.energy.lastInteractionTime = state.time;
  state.nextRainDropTime = state.time + 0.25;
}

export function updatePointerSense(
  state: SimulationState,
  x: number,
  y: number,
  z: number,
  speed: number,
  active: boolean,
): void {
  state.pointerWorldX = x;
  state.pointerWorldY = y;
  state.pointerWorldZ = z;
  state.pointerSpeed = speed;
  state.pointerActive = active;
}

export function setSetupStage(
  state: SimulationState,
  targetStage: SetupStage,
  immediate: boolean = false,
): void {
  const prevStage = state.growth.stage;
  state.growth.stage = targetStage;
  state.growth.stageAnimProgress = immediate ? 1 : 0;
  state.growth.manualOverride = false;
  state.energy.lastInteractionTime = state.time;

  if (targetStage < 5) {
    state.growth.growthProgress = 0;
    state.growth.vineOvergrowth = 0;
    state.growth.peakGrowthReached = 0;
    state.growth.restFloor = INITIAL_POST_SETUP_GROWTH;
    state.growth.inputMomentum = 0;
    state.growth.clockMode = 'idle';
    state.growth.clockVisibility = 0;
  } else if (prevStage < 5 || state.growth.growthProgress < INITIAL_POST_SETUP_GROWTH) {
    state.growth.growthProgress = immediate ? 0.92 : INITIAL_POST_SETUP_GROWTH;
    state.growth.peakGrowthReached = state.growth.growthProgress;
    state.growth.restFloor = computeRestFloor(state.growth.peakGrowthReached);
    state.growth.lastGrowthInputTime = state.time;
  }

  if (targetStage === 2 || targetStage === 5) {
    addRippleAndScatterFish(state, 0, 0, targetStage === 2 ? 0.9 : 0.75, targetStage === 5);
  }
}

export function setGrowthProgressValue(
  state: SimulationState,
  value: number,
  manual: boolean = true,
): void {
  const clamped = Math.max(0, Math.min(1, value));
  if (state.growth.stage < 5) {
    state.growth.stage = 5;
    state.growth.stageAnimProgress = 1;
  }
  state.growth.growthProgress = clamped;
  state.growth.peakGrowthReached = Math.max(state.growth.peakGrowthReached, clamped);
  state.growth.restFloor = computeRestFloor(state.growth.peakGrowthReached);
  state.growth.manualOverride = manual;
  state.growth.lastGrowthInputTime = state.time;
  state.energy.lastInteractionTime = state.time;
}

/**
 * 吸引最近的 1~2 条小鱼好奇游向某个水面关注点（如蜻蜓点水、萤火虫低飞或轻柔输入）
 */
function attractCuriousFish(
  state: SimulationState,
  x: number,
  z: number,
  maxFish: number = 2,
  durationSec: number = 3.2,
): void {
  const ranked = state.fish
    .filter((f) => f.startleTimer <= 0.05)
    .map((f) => ({ f, d: Math.hypot(f.x - x, f.z - z) }))
    .sort((a, b) => a.d - b.d);

  for (let i = 0; i < Math.min(maxFish, ranked.length); i++) {
    const fish = ranked[i].f;
    fish.behavior = 'curious';
    fish.interestX = x;
    fish.interestZ = z;
    fish.interestTimer = durationSec;
    fish.targetY = Math.min(state.waterY - 0.062, fish.targetY + 0.025);
  }
}

export function addRippleAndScatterFish(
  state: SimulationState,
  worldX: number,
  worldZ: number,
  strength: number = 0.85,
  scatterFish: boolean = true,
  isAmbientRain: boolean = false,
): void {
  const clampedStrength = Math.max(0.15, Math.min(1.5, strength));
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

  if (!isAmbientRain) {
    state.energy.lastInteractionTime = state.time;
  }

  if (!scatterFish) return;

  const scatterRadius = state.poolRadius * 0.88;
  for (const fish of state.fish) {
    const dx = fish.x - rx;
    const dz = fish.z - rz;
    const d = Math.hypot(dx, dz);
    if (d < scatterRadius) {
      const proximity = 1 - d / scatterRadius;
      const angle =
        d > 0.02
          ? Math.atan2(dz, dx)
          : fish.heading + Math.PI * 0.55;
      // 不再瞬间硬改 heading/速度，而是赋予带错落神经反应延迟的平滑逃离意图
      fish.fleeX = Math.cos(angle);
      fish.fleeZ = Math.sin(angle);
      fish.fleeStrength = Math.max(
        fish.fleeStrength,
        (0.55 + proximity * 0.85) * Math.min(1.15, clampedStrength),
      );
      if (fish.startleTimer <= 0.05) {
        // 每条鱼错开 0.04~0.16 秒反应，极其自然
        fish.reactionDelay = 0.04 + ((fish.id * 0.037 + d * 0.06) % 0.12);
      }
      fish.startleTimer = Math.max(fish.startleTimer, 0.75 + proximity * 0.65);
      fish.interestTimer = 0;
      fish.targetY = Math.max(state.waterY - 0.34, fish.targetY - 0.055 * proximity);
    }
  }
}

/**
 * 双击水面撒下 5 颗缓慢下沉的微鱼粮，吸引缸内所有小鱼游聚抢食
 */
export function dropFoodPellets(
  state: SimulationState,
  worldX: number,
  worldZ: number,
): void {
  const dist = Math.hypot(worldX, worldZ);
  const maxR = state.poolRadius * 0.72;
  const cx = dist > maxR && dist > 1e-5 ? (worldX / dist) * maxR : worldX;
  const cz = dist > maxR && dist > 1e-5 ? (worldZ / dist) * maxR : worldZ;

  const baseId = Math.floor(state.time * 1000) + state.foodPellets.length;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + (state.time % 1.5);
    const spread = 0.06 + (i % 3) * 0.05;
    state.foodPellets.push({
      id: baseId + i,
      x: cx + Math.cos(a) * spread,
      y: state.waterY - 0.015,
      z: cz + Math.sin(a) * spread,
      createdAt: state.time,
      eaten: false,
    });
  }

  if (state.foodPellets.length > 16) {
    state.foodPellets.splice(0, state.foodPellets.length - 16);
  }

  state.energy.lastInteractionTime = state.time;
  state.lastActivityTime = state.time;
  addRippleAndScatterFish(state, cx, cz, 0.55, false, false);

  // 所有水中鱼立刻切换为好奇抢食状态
  for (const fish of state.fish) {
    if (fish.jumpActive) continue;
    fish.startleTimer = 0;
    fish.behavior = 'curious';
    fish.interestX = cx;
    fish.interestZ = cz;
    fish.interestTimer = 6.5;
  }
}

/**
 * 触发 1 条小鱼优雅跃出水面（鼠标点击专属生物反馈）
 */
export function triggerFishJump(
  state: SimulationState,
  nearX?: number,
  nearZ?: number,
): FishAgent | null {
  const candidates = state.fish.filter((f) => !f.jumpActive);
  if (candidates.length === 0) return null;

  let chosen = candidates[state.energy.pulseCount % candidates.length];
  if (nearX !== undefined && nearZ !== undefined) {
    let bestDist = Infinity;
    for (const f of candidates) {
      const d = Math.hypot(f.x - nearX, f.z - nearZ);
      if (d < bestDist) {
        bestDist = d;
        chosen = f;
      }
    }
  }

  // 若离缸壁太近，转向朝缸中心跃起，防止跳出陶缸外
  const r = Math.hypot(chosen.x, chosen.z);
  if (r > state.poolRadius * 0.45) {
    chosen.heading = Math.atan2(-chosen.z, -chosen.x) + (chosen.id % 2 === 0 ? 0.22 : -0.22);
  }
  chosen.jumpActive = true;
  chosen.behavior = 'jumping';
  chosen.y = Math.max(chosen.y, state.waterY - 0.04);
  chosen.vy = 1.65 + (chosen.id % 3) * 0.14;
  chosen.currentSpeed = Math.max(chosen.currentSpeed, chosen.cruiseSpeed * 1.65);
  chosen.tailAmp = 0.038;
  chosen.startleTimer = 0;

  // 破水跃出瞬间激起一圈清澈涟漪
  addRippleAndScatterFish(state, chosen.x, chosen.z, 0.72, false, false);
  return chosen;
}

export function triggerEnergyPulse(
  state: SimulationState,
  intensity: number = 0.75,
  rippleX?: number,
  rippleZ?: number,
  kind: InputEventKind = 'key',
): void {
  const boosted = kind === 'enter' ? intensity * 1.32 : intensity;
  const clamped = Math.max(0.1, Math.min(1.5, boosted));
  state.energy.level = Math.min(1.5, Math.max(state.energy.level * 0.45, 0) + clamped);
  state.energy.pulseCount += 1;
  state.energy.lastInteractionTime = state.time;
  state.lastActivityTime = state.time;

  // 空格键触发一阵温柔清风草浪
  if (kind === 'space') {
    state.windGust = Math.min(1.0, state.windGust + 0.85);
  }

  // 任何阶段的用户输入都平滑注入成长动能（缓慢连续演变，无突兀跳变）
  state.growth.manualOverride = false;
  state.growth.totalInputs += 1;
  state.growth.lastGrowthInputTime = state.time;
  const speedMul = state.params.growthSpeed;
  state.growth.inputMomentum = Math.min(1.0, state.growth.inputMomentum + 0.28 * clamped);
  const immediateStep = (kind === 'enter' ? 0.011 : 0.007) * clamped * speedMul;
  if (state.growth.growthProgress >= 0.98) {
    // 满盆后继续打字：触发垂蔓溢出延伸，一直打字一直往下长！
    state.growth.vineOvergrowth = Math.min(
      1.0,
      state.growth.vineOvergrowth + immediateStep * 1.45,
    );
  }
  state.growth.growthProgress = Math.min(1.0, state.growth.growthProgress + immediateStep);
  state.growth.stage = deriveStageFromEvolution(state.growth.growthProgress);
  if (state.growth.growthProgress > state.growth.peakGrowthReached) {
    state.growth.peakGrowthReached = state.growth.growthProgress;
    state.growth.restFloor = computeRestFloor(state.growth.peakGrowthReached);
  }
  state.growth.clockMode = 'accelerating';

  const angle = state.energy.pulseCount * 2.39996;
  const radius = state.poolRadius * (0.14 + ((state.energy.pulseCount * 0.29) % 0.36));
  const rx = rippleX ?? Math.cos(angle) * radius;
  const rz = rippleZ ?? Math.sin(angle) * radius;

  if (state.growth.stage === 5) {
    const jumpingCount = state.fish.filter((f) => f.jumpActive).length;
    if (kind === 'click') {
      triggerFishJump(state, rx, rz);
    } else if (kind === 'enter') {
      // 回车键：1~2 条小鱼欢快齐跃水面
      if (jumpingCount < 3) triggerFishJump(state, rx, rz);
      if (jumpingCount < 2) triggerFishJump(state, -rx, -rz);
    } else if (kind === 'space') {
      // 空格键：清风拂过 + 1 条小鱼轻盈跃水
      if (jumpingCount < 2) triggerFishJump(state, rx, rz);
      addRippleAndScatterFish(state, rx, rz, clamped * 0.55, false);
    } else {
      // 敲击普通键盘：小鱼随着打字节奏欢快地轮流跃出水面跳来跳去（最多同时 2 条在空中保持美感）
      if (jumpingCount < 2 && state.energy.pulseCount % 2 === 1) {
        triggerFishJump(state, rx, rz);
      } else {
        addRippleAndScatterFish(state, rx, rz, clamped * 0.62, false);
        attractCuriousFish(state, rx, rz, 2, 2.4);
      }
    }
  } else {
    addRippleAndScatterFish(state, rx, rz, clamped * 0.62, false);
  }
}

function stepInsects(state: SimulationState, dt: number): void {
  const g = state.growth;
  const isIdle = state.time - state.energy.lastInteractionTime > 4.5;
  const rimR = state.poolRadius + 0.16;

  for (const ins of state.insects) {
    if (ins.kind === 'dragonfly') {
      // 晴天和细雨天（阶段>=4）有豆娘/蜻蜓，深夜休息
      ins.active = g.stage >= 4 && state.weather !== 'night';
      if (!ins.active) continue;

      const distToPointer = state.pointerActive
        ? Math.hypot(
            ins.x - state.pointerWorldX,
            (ins.y - state.pointerWorldY) * 0.8,
            ins.z - state.pointerWorldZ,
          )
        : 99;

      // 鼠标靠近或急促连续输入时，蜻蜓受惊拉高飞离
      const shouldStartle =
        (distToPointer < 0.78 && ins.behavior !== 'startled') ||
        (g.inputMomentum > 0.75 && ins.behavior === 'perching');

      if (shouldStartle) {
        ins.behavior = 'startled';
        ins.stateTimer = 2.6;
        const awayAngle = Math.atan2(ins.z - state.pointerWorldZ, ins.x - state.pointerWorldX);
        ins.targetX = Math.cos(awayAngle) * (rimR + 0.55);
        ins.targetY = state.waterY + 1.18;
        ins.targetZ = Math.sin(awayAngle) * (rimR + 0.55);
      }

      ins.stateTimer -= dt;

      if (ins.stateTimer <= 0) {
        const pseudo = Math.abs(Math.sin(state.time * 1.7 + ins.seed));
        if (ins.behavior === 'startled') {
          ins.behavior = 'cruising';
          ins.stateTimer = 3.5 + pseudo * 3.0;
        } else if (ins.behavior === 'perching') {
          // 停歇结束：起飞巡航或直接点水
          ins.behavior = g.stage === 5 && pseudo > 0.45 ? 'skimming' : 'cruising';
          ins.stateTimer = ins.behavior === 'skimming' ? 2.6 : 4.2;
          if (ins.behavior === 'skimming') {
            const skimA = state.time * 0.9 + ins.seed;
            const skimR = state.poolRadius * (0.2 + pseudo * 0.35);
            ins.targetX = Math.cos(skimA) * skimR;
            ins.targetY = state.waterY + 0.045;
            ins.targetZ = Math.sin(skimA) * skimR;
          }
        } else if (ins.behavior === 'skimming') {
          // 点水动作结束，拉起回到巡航
          ins.behavior = 'cruising';
          ins.stateTimer = 3.6 + pseudo * 2.5;
        } else {
          // cruising -> 待机或细雨更偏爱停歇在天胡荽叶尖，活跃时偏爱点水逗鱼
          const preferPerch = isIdle || state.weather === 'rain' || g.stage < 5;
          if (preferPerch && pseudo > 0.3) {
            ins.behavior = 'perching';
            ins.stateTimer = 4.5 + pseudo * 4.5;
            const perchA = (Math.floor(pseudo * 7) * 0.85) - 2.3;
            ins.targetX = Math.cos(perchA) * rimR;
            ins.targetY = state.waterY + 0.36;
            ins.targetZ = Math.sin(perchA) * rimR;
          } else if (g.stage === 5) {
            ins.behavior = 'skimming';
            ins.stateTimer = 2.6;
            const skimA = state.time * 1.1 + ins.seed;
            const skimR = state.poolRadius * (0.18 + pseudo * 0.38);
            ins.targetX = Math.cos(skimA) * skimR;
            ins.targetY = state.waterY + 0.045;
            ins.targetZ = Math.sin(skimA) * skimR;
          } else {
            ins.stateTimer = 3.5;
          }
        }
      }

      if (ins.behavior === 'cruising') {
        // 蜻蜓特有的“悬停 + 优雅 8 字横移”轨迹
        const hoverWave = Math.sin(state.time * 0.65 + ins.seed);
        const angle = state.time * 0.38 + Math.sin(state.time * 0.95) * 0.45 + ins.seed;
        const r = state.poolRadius * (0.45 + 0.38 * Math.abs(hoverWave));
        ins.targetX = Math.cos(angle) * r;
        ins.targetZ = Math.sin(angle * 1.5) * r * 0.85;
        ins.targetY = state.waterY + 0.46 + Math.sin(state.time * 1.4 + ins.seed) * 0.14;
      }

      // 物理阻尼趋近目标点（受惊时加速爆发，点水时精准俯冲）
      const responsiveness =
        ins.behavior === 'startled'
          ? 6.2
          : ins.behavior === 'skimming'
            ? 4.6
            : ins.behavior === 'perching'
              ? 3.8
              : 2.6;
      const blend = 1 - Math.exp(-responsiveness * dt);
      const prevX = ins.x;
      const prevZ = ins.z;
      ins.x += (ins.targetX - ins.x) * blend;
      ins.y += (ins.targetY - ins.y) * blend;
      ins.z += (ins.targetZ - ins.z) * blend;
      ins.vx = (ins.x - prevX) / Math.max(dt, 1e-4);
      ins.vy = 0;
      ins.vz = (ins.z - prevZ) / Math.max(dt, 1e-4);

      // 触水瞬间触发“蜻蜓点水”涟漪 + 吸引小鱼游过去追看
      if (ins.behavior === 'skimming' && Math.hypot(ins.x - ins.targetX, ins.z - ins.targetZ) < 0.16 && ins.y < state.waterY + 0.09) {
        addRippleAndScatterFish(state, ins.x, ins.z, 0.52, false, true);
        attractCuriousFish(state, ins.x, ins.z, 2, 3.6);
        // 点水完毕立刻弹起，模拟真实蜻蜓轻点即走
        ins.behavior = 'cruising';
        ins.stateTimer = 4.0;
        ins.targetY = state.waterY + 0.62;
      }

      const hSpeed = Math.hypot(ins.vx, ins.vz);
      if (hSpeed > 0.05) {
        const targetHead = Math.atan2(ins.vz, ins.vx);
        let diff = targetHead - ins.heading;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        ins.heading += diff * (1 - Math.exp(-8.5 * dt));
      }

      // 停歇时翅膀微合，飞行时高频振翅（38–48 rad/s）
      const nearPerch =
        ins.behavior === 'perching' &&
        Math.hypot(ins.x - ins.targetX, ins.y - ins.targetY, ins.z - ins.targetZ) < 0.08;
      const targetFold = nearPerch ? 0.86 : 0;
      ins.wingFold += (targetFold - ins.wingFold) * (1 - Math.exp(-7.0 * dt));
      const wingRate = nearPerch ? 2.2 : ins.behavior === 'startled' ? 56 : 42;
      ins.wingPhase += dt * wingRate;
    } else {
      // 萤火虫：深夜全部活跃；非深夜仅在巅峰爆盆时偶现第 1 只
      ins.active =
        g.stage >= 4 &&
        (state.weather === 'night' || (ins.id === 1 && g.stage === 5 && g.growthProgress >= PEAK_BLOOM_THRESHOLD));
      if (!ins.active) {
        ins.glowIntensity = 0;
        continue;
      }

      // 缓慢优雅的绕缸漫游
      const t = state.time * (0.28 + ins.id * 0.06) + ins.seed;
      const r = state.poolRadius * (0.48 + 0.55 * Math.sin(t * 0.63) * 0.5 + 0.25);
      let tx = Math.cos(t) * r;
      let tz = Math.sin(t * 0.82 + ins.id) * r;
      let ty = state.waterY + 0.26 + (Math.sin(t * 1.35) * 0.5 + 0.5) * 0.65;

      // 鼠标靠近时萤火虫轻盈避让上浮
      if (state.pointerActive) {
        const dx = ins.x - state.pointerWorldX;
        const dz = ins.z - state.pointerWorldZ;
        const d = Math.hypot(dx, dz);
        if (d < 0.72 && d > 0.01) {
          const push = (0.72 - d) * 1.15;
          tx += (dx / d) * push;
          tz += (dz / d) * push;
          ty += push * 0.45;
        }
      }

      const blend = 1 - Math.exp(-2.1 * dt);
      const prevX = ins.x;
      const prevZ = ins.z;
      ins.x += (tx - ins.x) * blend;
      ins.y += (ty - ins.y) * blend;
      ins.z += (tz - ins.z) * blend;
      ins.vx = (ins.x - prevX) / Math.max(dt, 1e-4);
      ins.vz = (ins.z - prevZ) / Math.max(dt, 1e-4);
      ins.heading = Math.atan2(ins.vz, ins.vx);
      ins.wingPhase += dt * 28;

      // 真实萤火虫生物冷光脉冲节律（亮约 0.9s，暗约 2.1s）
      const cycle = (state.time * 0.34 + ins.id * 0.37) % 1;
      ins.glowIntensity = cycle < 0.36 ? Math.sin((cycle / 0.36) * Math.PI) : 0.06;

      // 当萤火虫低空亮光掠过水面时，吸引最近 1 条小鱼好奇抬头追随
      if (
        g.stage === 5 &&
        ins.glowIntensity > 0.7 &&
        ins.y < state.waterY + 0.38 &&
        Math.hypot(ins.x, ins.z) < state.poolRadius * 0.78
      ) {
        attractCuriousFish(state, ins.x, ins.z, 1, 2.2);
      }
    }
  }
}

export function stepSimulation(state: SimulationState, rawDt: number): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.1);
  state.time += dt;

  // 1. 阶段入场动画平滑推进 & 空格清风衰减
  if (state.growth.stageAnimProgress < 1) {
    state.growth.stageAnimProgress = Math.min(1, state.growth.stageAnimProgress + dt * 0.88);
  }
  state.windGust *= Math.exp(-1.9 * dt);
  if (state.windGust < 0.005) state.windGust = 0;

  // 2. 全自动输入驱动天气流转：
  //    默认深夜 -> 停手 rainDelaySec 秒无输入自动渐强下雨 -> 有输入累计 rainDelaySec 秒后雨逐渐变小转晴
  const rainThreshold = state.params.rainDelaySec;
  const idleSinceActivity = Math.max(0, state.time - state.lastActivityTime);
  if (idleSinceActivity >= rainThreshold) {
    state.activeInputStreakSec = 0;
    state.rainIntensity = Math.min(1, state.rainIntensity + dt * 0.22);
    state.sunIntensity = Math.max(0, state.sunIntensity - dt * 0.22);
    if (state.rainIntensity > 0.15) {
      state.weather = 'rain';
    }
  } else {
    if (idleSinceActivity < 4.0 && state.energy.pulseCount > 0) {
      state.activeInputStreakSec += dt;
    }
    if (state.activeInputStreakSec >= rainThreshold) {
      state.rainIntensity = Math.max(0, state.rainIntensity - dt * 0.16);
      state.sunIntensity = Math.min(1, state.sunIntensity + dt * 0.16);
      state.weather = state.rainIntensity > 0.25 ? 'rain' : 'sunny';
    }
  }

  // 2b. 纯无渲染环境雨天兜底涟漪
  if (state.rainIntensity > 0.2 && state.growth.stage >= 2 && state.time >= state.nextRainDropTime) {
    const a = (state.time * 7.31) % (Math.PI * 2);
    const r = state.poolRadius * (0.12 + ((state.time * 1.93) % 0.74));
    addRippleAndScatterFish(state, Math.cos(a) * r, Math.sin(a) * r, 0.28 * state.rainIntensity, false, true);
    state.nextRainDropTime = state.time + 1.15;
  }

  // 3. 输入时钟连续缓慢演变 & 停手倒转慢慢缩回至 0%
  const g = state.growth;
  if (!g.manualOverride) {
    const idleSinceGrowthInput = Math.max(0, state.time - g.lastGrowthInputTime);

    if (g.inputMomentum > 0.015) {
      g.clockMode = 'accelerating';
      g.dialAngle += dt * (2.4 + g.inputMomentum * 6.0);
      // 缓慢平滑地按开缸顺序演变，无突兀跳变
      const growthDelta = dt * (0.012 + g.inputMomentum * 0.026) * state.params.growthSpeed;
      if (g.growthProgress >= 0.98) {
        g.vineOvergrowth = Math.min(1.0, g.vineOvergrowth + growthDelta * 1.35);
      }
      g.growthProgress = Math.min(1.0, g.growthProgress + growthDelta);
      if (g.growthProgress > g.peakGrowthReached) {
        g.peakGrowthReached = g.growthProgress;
        g.restFloor = computeRestFloor(g.peakGrowthReached);
      }
      g.inputMomentum *= Math.exp(-1.35 * dt);
      if (g.inputMomentum < 0.015) g.inputMomentum = 0;
    } else if (
      idleSinceGrowthInput >= state.params.ebbDelaySec &&
      (g.vineOvergrowth > 0.001 || g.growthProgress > g.restFloor + 0.001)
    ) {
      // 停止输入超过 ebbDelaySec 秒，先将超长垂蔓温柔收回，再回落到垂蔓刚出现的基准态
      g.clockMode = 'reversing';
      g.dialAngle -= dt * 1.45;
      const reverseRate = 0.015 * state.params.ebbSpeed;
      if (g.vineOvergrowth > 0.001) {
        g.vineOvergrowth = Math.max(0, g.vineOvergrowth - dt * reverseRate * 2.0);
      } else {
        g.growthProgress = Math.max(g.restFloor, g.growthProgress - dt * reverseRate);
      }
    } else {
      g.clockMode = 'idle';
      g.dialAngle += dt * 0.12;
    }

    g.stage = deriveStageFromEvolution(g.growthProgress);
    const wantClockVisible = g.clockMode === 'accelerating' || g.clockMode === 'reversing' ? 1 : 0;
    const visLambda = wantClockVisible > 0.5 ? 6.5 : 2.2;
    g.clockVisibility += (wantClockVisible - g.clockVisibility) * (1 - Math.exp(-visLambda * dt));
    if (g.clockVisibility < 0.005) g.clockVisibility = 0;
  } else {
    g.inputMomentum = 0;
    g.clockMode = 'idle';
    g.stage = deriveStageFromEvolution(g.growthProgress);
    g.clockVisibility *= Math.exp(-4.0 * dt);
    if (g.clockVisibility < 0.005) g.clockVisibility = 0;
  }

  // 4. 能量衰减与过期涟漪清理
  state.energy.level *= Math.exp(-2.1 * dt);
  if (state.energy.level < 0.001) {
    state.energy.level = 0;
  }

  if (state.ripples.length > 0) {
    state.ripples = state.ripples.filter(
      (r) => state.time - r.startTime < RIPPLE_LIFETIME_SEC,
    );
  }

  // 4b. 更新缓慢下沉的微鱼粮与小鱼抢食判定
  if (state.foodPellets.length > 0) {
    for (const p of state.foodPellets) {
      if (p.eaten) continue;
      p.y = Math.max(state.waterY - 0.42, p.y - 0.048 * dt);
      for (const f of state.fish) {
        if (f.jumpActive) continue;
        const d = Math.hypot(f.x - p.x, (f.y - p.y) * 1.4, f.z - p.z);
        if (d < 0.14) {
          p.eaten = true;
          f.tailAmp = 0.036;
          f.burstTimer = 0.45;
          break;
        }
      }
    }
    state.foodPellets = state.foodPellets.filter(
      (p) => !p.eaten && state.time - p.createdAt < 12.0,
    );

    // 若仍有未吃完的鱼粮，持续引导最近的小鱼精准游向各自目标鱼粮
    if (state.foodPellets.length > 0) {
      for (const f of state.fish) {
        if (f.jumpActive || f.startleTimer > 0) continue;
        let best = state.foodPellets[0];
        let bestD = Infinity;
        for (const p of state.foodPellets) {
          const d = Math.hypot(f.x - p.x, f.z - p.z);
          if (d < bestD) {
            bestD = d;
            best = p;
          }
        }
        f.behavior = 'curious';
        f.interestX = best.x;
        f.interestZ = best.z;
        f.interestTimer = 2.0;
        f.targetY = best.y;
      }
    }
  }

  // 5. 更新豆娘与萤火虫生物学行为（可能触发点水涟漪和鱼群好奇）
  stepInsects(state, dt);

  // 6. 小鱼非完整约束弧线游动 + 神经反应延迟 + Burst-and-Coast + 立体深潭分层
  const isNight = state.weather === 'night';
  const vitality =
    (g.stage === 5 ? 0.62 + 0.38 * g.growthProgress : 0.7) * (isNight ? 0.82 : 1.0);
  const maxSwimRadius = state.poolRadius * 0.75;
  const minDepthY = state.waterY - 0.36;
  const maxDepthY = state.waterY - 0.068;
  const fishList = state.fish;

  for (let i = 0; i < fishList.length; i++) {
    const f = fishList[i];

    // 0) 跃出水面抛物线空中物理（鼠标点击专属灵动跃水）
    if (f.jumpActive) {
      f.vy -= 5.6 * dt; // 柔和重力弧线
      f.y += f.vy * dt;
      f.vx = Math.cos(f.heading) * f.currentSpeed;
      f.vz = Math.sin(f.heading) * f.currentSpeed;
      f.x += f.vx * dt;
      f.z += f.vz * dt;
      const jr = Math.hypot(f.x, f.z);
      if (jr > maxSwimRadius * 0.92) {
        const s = (maxSwimRadius * 0.92) / jr;
        f.x *= s;
        f.z *= s;
      }
      f.tailPhase += dt * 14.0;

      // 落回水面瞬间：激起入水涟漪并平滑转入水中滑行
      if (f.vy < 0 && f.y <= state.waterY - 0.04) {
        f.jumpActive = false;
        f.vy = 0;
        f.behavior = 'glide';
        f.y = state.waterY - 0.05;
        f.targetY = state.waterY - 0.14;
        addRippleAndScatterFish(state, f.x, f.z, 0.85, false, false);
      }
      continue;
    }

    const radialDist = Math.hypot(f.x, f.z);
    const radialAngle = Math.atan2(f.z, f.x);

    // 更新神经反应延迟与行为周期
    if (f.reactionDelay > 0) {
      f.reactionDelay = Math.max(0, f.reactionDelay - dt);
    }

    const isReactingToStartle = f.startleTimer > 0 && f.reactionDelay <= 0;
    if (f.startleTimer > 0) {
      if (f.reactionDelay <= 0) {
        f.startleTimer = Math.max(0, f.startleTimer - dt);
        f.fleeStrength *= Math.exp(-2.4 * dt);
        f.behavior = f.startleTimer > 0 ? 'dart' : 'glide';
      }
    } else if (f.interestTimer > 0) {
      f.interestTimer = Math.max(0, f.interestTimer - dt);
      f.behavior = f.interestTimer > 0 ? 'curious' : 'glide';
    } else {
      f.burstTimer -= dt;
      if (f.burstTimer <= 0) {
        if (f.behavior === 'burst') {
          f.behavior = 'glide';
          f.burstTimer = 1.5 + ((f.turnNoiseSeed + state.time * 0.7) % 1.9);
        } else {
          f.behavior = 'burst';
          f.burstTimer = 0.42 + ((f.turnNoiseSeed + state.time * 0.3) % 0.45);
        }
      }
    }

    // 1) 基础转向向量
    let steerX = 0;
    let steerZ = 0;

    if (isReactingToStartle && f.fleeStrength > 0.05) {
      // 平滑弧线游离惊扰源，而不是原地瞬移掉头
      steerX = f.fleeX * (2.2 + f.fleeStrength);
      steerZ = f.fleeZ * (2.2 + f.fleeStrength);
    } else if (f.behavior === 'curious') {
      const dx = f.interestX - f.x;
      const dz = f.interestZ - f.z;
      const d = Math.hypot(dx, dz);
      if (d > 0.16) {
        steerX = (dx / d) * 1.35;
        steerZ = (dz / d) * 1.35;
      } else {
        const orbitA = Math.atan2(dz, dx) + Math.PI * 0.52;
        steerX = Math.cos(orbitA) * 0.75;
        steerZ = Math.sin(orbitA) * 0.75;
      }
    } else {
      const desiredTangent = radialAngle + (f.orbitDir * Math.PI) / 2;
      const wander =
        Math.sin(state.time * 0.52 + f.turnNoiseSeed) * 0.34 +
        Math.cos(state.time * 0.25 + f.turnNoiseSeed * 1.7) * 0.22;

      const radialError = f.preferredRadius - radialDist;
      steerX = Math.cos(desiredTangent + wander) + Math.cos(radialAngle) * radialError * 0.68;
      steerZ = Math.sin(desiredTangent + wander) + Math.sin(radialAngle) * radialError * 0.68;
    }

    // 2) 同种微对齐 + 软防碰撞分离
    for (let j = 0; j < fishList.length; j++) {
      if (i === j) continue;
      const other = fishList[j];
      const dx = f.x - other.x;
      const dz = f.z - other.z;
      const d = Math.hypot(dx, dz);
      const minSep = 0.26;
      if (d > 1e-4 && d < minSep) {
        const push = ((minSep - d) / minSep) * 1.8;
        steerX += (dx / d) * push;
        steerZ += (dz / d) * push;
      } else if (other.species === f.species && d < 0.64) {
        steerX += Math.cos(other.heading) * 0.18;
        steerZ += Math.sin(other.heading) * 0.18;
      }
    }

    // 3) 鼠标在水面附近慢移时，柔和产生好奇偏向
    if (
      state.pointerActive &&
      f.startleTimer <= 0 &&
      Math.hypot(state.pointerWorldX, state.pointerWorldZ) < state.poolRadius * 0.88
    ) {
      const pdx = state.pointerWorldX - f.x;
      const pdz = state.pointerWorldZ - f.z;
      const pd = Math.hypot(pdx, pdz);
      if (pd < 0.55 && pd > 0.14 && state.pointerSpeed < 1.2) {
        steerX += (pdx / pd) * 0.28;
        steerZ += (pdz / pd) * 0.28;
      }
    }

    // 4) 池壁平滑回转约束
    if (radialDist > maxSwimRadius * 0.78) {
      const wallFactor = (radialDist - maxSwimRadius * 0.78) / (maxSwimRadius * 0.24);
      const inwardStrength = Math.max(0, wallFactor) * 4.2;
      steerX -= (f.x / Math.max(radialDist, 1e-4)) * inwardStrength;
      steerZ -= (f.z / Math.max(radialDist, 1e-4)) * inwardStrength;
    }

    // 5) 非完整约束：按有限角速度平滑转动 heading，再沿车头方向推进（彻底杜绝横滑与生硬掉头）
    const baseCruise = f.cruiseSpeed * vitality;
    let desiredSpeed = baseCruise;
    let desiredTailAmp = 0.018;
    let maxTurnRate = 2.4;

    if (isReactingToStartle) {
      desiredSpeed = baseCruise * (1.35 + f.fleeStrength * 1.25);
      desiredTailAmp = 0.036;
      maxTurnRate = 6.2;
    } else if (f.behavior === 'burst') {
      desiredSpeed = baseCruise * 1.38;
      desiredTailAmp = 0.030;
      maxTurnRate = 2.9;
    } else if (f.behavior === 'curious') {
      desiredSpeed = baseCruise * 1.04;
      desiredTailAmp = 0.022;
      maxTurnRate = 3.2;
    } else {
      desiredSpeed = baseCruise * 0.72;
      desiredTailAmp = 0.014;
      maxTurnRate = 2.0;
    }

    const steerLen = Math.hypot(steerX, steerZ);
    if (steerLen > 1e-4) {
      const desiredHeading = Math.atan2(steerZ, steerX);
      let angleDiff = desiredHeading - f.heading;
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

      const targetTurnVel = Math.max(-maxTurnRate, Math.min(maxTurnRate, angleDiff * 3.4));
      f.turnVelocity += (targetTurnVel - f.turnVelocity) * (1 - Math.exp(-9.0 * dt));
      f.heading += f.turnVelocity * dt;
    } else {
      f.turnVelocity *= Math.exp(-6.0 * dt);
    }

    // 急转弯时自然略微减速（真实水体阻力），摆尾瞬间推力增强
    const turnDrag = 1 - Math.min(0.28, Math.abs(f.turnVelocity) * 0.05);
    const speedLambda = isReactingToStartle ? 4.8 : 2.6;
    f.currentSpeed += (desiredSpeed * turnDrag - f.currentSpeed) * (1 - Math.exp(-speedLambda * dt));
    f.tailAmp += (desiredTailAmp - f.tailAmp) * (1 - Math.exp(-5.5 * dt));

    f.vx = Math.cos(f.heading) * f.currentSpeed;
    f.vz = Math.sin(f.heading) * f.currentSpeed;
    f.x += f.vx * dt;
    f.z += f.vz * dt;

    const nextR = Math.hypot(f.x, f.z);
    if (nextR > maxSwimRadius) {
      const scale = maxSwimRadius / nextR;
      f.x *= scale;
      f.z *= scale;
    }

    // 立体深潭分层：8 条鱼自然分布在 0.08~0.33 深度的上中下水层
    const depthAdjust =
      f.behavior === 'curious' ? 0.038 : g.clockMode === 'reversing' || isNight ? -0.042 : 0;
    const restY =
      state.waterY -
      0.095 -
      (f.id % 4) * 0.055 +
      depthAdjust +
      Math.sin(state.time * 0.58 + f.turnNoiseSeed) * 0.022;
    f.targetY += (restY - f.targetY) * (1 - Math.exp(-1.1 * dt));
    const clampedTargetY = Math.min(maxDepthY, Math.max(minDepthY, f.targetY));
    f.y += (clampedTargetY - f.y) * (1 - Math.exp(-2.2 * dt));

    const tailFreq =
      f.behavior === 'glide'
        ? 4.4
        : 6.0 + (f.currentSpeed / Math.max(f.cruiseSpeed, 0.1)) * 4.8;
    f.tailPhase += dt * tailFreq;
  }
}

export function getEnergySnapshot(energy: EnergyPulseState): EnergyPulseState {
  return { ...energy };
}
