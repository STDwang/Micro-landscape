export type BackgroundMode = 'window' | 'desktop';

export type WeatherMode = 'sunny' | 'rain' | 'night';

export type InputEventKind = 'key' | 'space' | 'enter' | 'click';

export type FishSpecies = 'orange' | 'neonBlue';

export type FishBehavior = 'glide' | 'burst' | 'curious' | 'dart' | 'jumping';

export type InsectKind = 'dragonfly' | 'firefly';

export type InsectBehavior = 'cruising' | 'perching' | 'skimming' | 'startled';

/**
 * 6 个古法生态缸开缸阶段：
 * 0: 空缸（黑陶粗陶缸 + 原木底座）
 * 1: 铺底床（火山石 + 黑水草泥）
 * 2: 缓流注水（缓冲膜 + 清澈水面漫升）
 * 3: 铺洗脸巾（缸沿外折白巾贴合）
 * 4: 挂苔藓 & 嵌天胡荽（橙红毛毛虫苔藓 + 初期天胡荽芽簇）
 * 5: 种高珍珠 + 放小鱼 + 亮藤编灯（开缸完成，进入输入时钟加速生长）
 */
export type SetupStage = 0 | 1 | 2 | 3 | 4 | 5;

export type ClockMode = 'idle' | 'accelerating' | 'reversing';

export interface SetupStageMeta {
  stage: SetupStage;
  shortLabel: string;
  actionLabel: string;
  description: string;
}

export interface RippleEvent {
  /** Normalized X in pool local coords (-1..1) or world XZ */
  x: number;
  z: number;
  /** Time when ripple started (seconds) */
  startTime: number;
  /** Initial amplitude (0.2..1.5) */
  strength: number;
}

export interface FoodPellet {
  id: number;
  x: number;
  y: number;
  z: number;
  createdAt: number;
  eaten: boolean;
}

export interface FishAgent {
  id: number;
  species: FishSpecies;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  targetY: number;
  cruiseSpeed: number;
  currentSpeed: number;
  preferredRadius: number;
  orbitDir: 1 | -1;
  tailPhase: number;
  tailAmp: number;
  scale: number;
  startleTimer: number;
  turnNoiseSeed: number;
  /** 生物学游动状态：滑行 / 摆尾突进 / 好奇追看 / 受惊四散 */
  behavior: FishBehavior;
  /** Burst-and-Coast 阶段倒计时（秒） */
  burstTimer: number;
  /** 好奇关注目标点（如昆虫点水处或轻柔输入涟漪） */
  interestX: number;
  interestZ: number;
  interestTimer: number;
  /** 当前转向角速度（rad/s），驱动鱼身弧线弯曲与侧倾 */
  turnVelocity: number;
  /** 受惊神经反应延迟（秒），避免所有鱼同一帧机械同步弹开 */
  reactionDelay: number;
  /** 平滑逃离意图方向与强度 */
  fleeX: number;
  fleeZ: number;
  fleeStrength: number;
  /** 跃出水面抛物线垂直速度（>0 表示跃起阶段，非 0 且 behavior==='jumping' 表示腾空中） */
  vy: number;
  /** 跳跃状态标记：0=水中, 1=跃出水面空中抛物线 */
  jumpActive: boolean;
}

export interface InsectAgent {
  id: number;
  kind: InsectKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number;
  wingPhase: number;
  /** 翅膀收拢程度 (0=完全展开振翅, 1=停歇微合) */
  wingFold: number;
  /** 萤火虫发光呼吸强度 (0..1) */
  glowIntensity: number;
  behavior: InsectBehavior;
  stateTimer: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  seed: number;
  active: boolean;
}

export interface EnergyPulseState {
  /** Current glowing/ripple energy level (0..1.5) */
  level: number;
  /** Total pulses received (useful for observable state / tests) */
  pulseCount: number;
  /** Timestamp (seconds) of last user interaction */
  lastInteractionTime: number;
}

export interface EcoParams {
  /** 输入推动演变/生长速度倍率 (0.5..3.0，默认 1.0) */
  growthSpeed: number;
  /** 停手后开始倒转缩回的等待秒数 (3..30，默认 8) */
  ebbDelaySec: number;
  /** 不输入时倒转缩回 0% 的速度倍率 (0.3..3.0，默认 1.0) */
  ebbSpeed: number;
  /** 无输入自动起雨 / 有输入转晴的切换秒数 (5..30，默认 10) */
  rainDelaySec: number;
  /** 暖金光影氛围强度 (0.6..1.4，默认 1.0) */
  warmth: number;
}

export interface GrowthClockState {
  /** 兼容保留的派生开缸阶段 (0..5)，由连续 growthProgress 自动平滑映射 */
  stage: SetupStage;
  /** 兼容保留字段（连续模式下始终平滑为 1） */
  stageAnimProgress: number;
  /** 全局连续生态演变进度 (0.0 空缸 -> 1.0 巅峰爆盆开花) */
  growthProgress: number;
  /** 满盆后继续打字的垂蔓溢出延伸值 (0.0 -> 1.0)，营造一直打字一直长的爽感 */
  vineOvergrowth: number;
  /** 历史曾达到的最高演变值 */
  peakGrowthReached: number;
  /** 退潮底线（连续缩回模式下为 0） */
  restFloor: number;
  /** 当前连续输入动能 (0..1) */
  inputMomentum: number;
  /** 时钟运行模式：静止 / 顺时针加速 / 逆时针倒转退潮 */
  clockMode: ClockMode;
  /** 时钟分针累计角度（弧度） */
  dialAngle: number;
  /** 缸上方时钟浮层显隐透明度 (0..1) */
  clockVisibility: number;
  /** 累计键盘/鼠标输入次数 */
  totalInputs: number;
  /** 上一次有效输入（推动成长）的仿真时间戳（秒） */
  lastGrowthInputTime: number;
  /** 兼容保留字段 */
  manualOverride: boolean;
}

export interface SimulationState {
  time: number;
  weather: WeatherMode;
  /** 平滑过渡的雨势强度 (0=无雨, 1=绵密细雨)，驱动雨丝数量与雨声白噪音平滑渐变 */
  rainIntensity: number;
  /** 平滑过渡的晴日暖阳强度 (0=深夜/阴雨, 1=晴朗暖阳) */
  sunIntensity: number;
  /** 当前连续有输入活跃累计时长（秒），用于“有输入 10s 后雨渐小转晴” */
  activeInputStreakSec: number;
  /** 上一次有输入的时间戳（秒），用于“10s 无输入开始下雨” */
  lastActivityTime: number;
  /** 空格键触发的清风阵风强度 (0..1) */
  windGust: number;
  ripples: RippleEvent[];
  foodPellets: FoodPellet[];
  fish: FishAgent[];
  insects: InsectAgent[];
  energy: EnergyPulseState;
  growth: GrowthClockState;
  params: EcoParams;
  poolRadius: number;
  waterY: number;
  /** 鼠标当前在世界空间中的感知位置（供昆虫受惊与小鱼好奇/躲避使用） */
  pointerWorldX: number;
  pointerWorldY: number;
  pointerWorldZ: number;
  pointerSpeed: number;
  pointerActive: boolean;
  /** 雨天自动落雨涟漪计时器 */
  nextRainDropTime: number;
}

export interface AquariumStateSnapshot {
  backgroundMode: BackgroundMode;
  weather: WeatherMode;
  audioEnabled: boolean;
  targetFps: number;
  isIdlePowerSave: boolean;
  energyLevel: number;
  pulseCount: number;
  activeRipples: number;
  fishCount: number;
  stage: SetupStage;
  stageAnimProgress: number;
  growthProgress: number;
  restFloor: number;
  clockMode: ClockMode;
  dialAngle: number;
  clockVisibility: number;
  totalInputs: number;
  isPeaking: boolean;
  manualOverride: boolean;
  params: EcoParams;
}

export interface AquariumApi {
  pulseEnergy: (intensity?: number, kind?: InputEventKind) => void;
  triggerRipple: (worldX?: number, worldZ?: number, strength?: number) => void;
  setBackgroundMode: (mode: BackgroundMode) => void;
  setWeatherMode: (weather: WeatherMode) => void;
  setEcoParams: (partial: Partial<EcoParams>) => void;
  resetEcoParams: () => void;
  resetCamera: () => void;
  advanceSetupStage: () => SetupStage;
  setSetupStage: (stage: SetupStage, immediate?: boolean) => void;
  setGrowthProgress: (value: number, manual?: boolean) => void;
  resetToEmpty: () => void;
  getState: () => AquariumStateSnapshot;
}

declare global {
  interface Window {
    __AQUARIUM_API__?: AquariumApi;
  }
}
