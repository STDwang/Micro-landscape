import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import type {
  AquariumStateSnapshot,
  BackgroundMode,
  EcoParams,
  InputEventKind,
  SetupStage,
  SimulationState,
  WeatherMode,
} from '../sim/types';
import {
  addRippleAndScatterFish,
  computeTargetFps,
  createSimulationState,
  DEFAULT_ECO_PARAMS,
  dropFoodPellets,
  MAX_RIPPLES,
  PEAK_BLOOM_THRESHOLD,
  setGrowthProgressValue,
  setSetupStage as applySetupStage,
  setWeatherMode as applyWeatherMode,
  stepSimulation,
  triggerEnergyPulse,
  updateEcoParams,
  updatePointerSense,
} from '../sim/simulation';
import { createProceduralTextureBundle } from './proceduralTextures';
import {
  BASIN_RIM_Y,
  buildBasinAndStand,
  POOL_RADIUS,
  WATER_Y,
} from './builders/buildBasinAndStand';
import { buildBambooLamp, LAMP_LIGHT_POS } from './builders/buildBambooLamp';
import { buildHydrocotyleWreath } from './builders/buildHydrocotyleWreath';
import { buildPearlweedAndWater } from './builders/buildPearlweedAndWater';
import { buildFishSchool } from './builders/buildFishSchool';
import { buildSetupProps } from './builders/buildSetupProps';
import { buildPollenSpray, type PollenSprayResult } from './builders/buildPollenSpray';
import {
  buildInsectsAndWeather,
  type InsectsAndWeatherResult,
} from './builders/buildInsectsAndWeather';
import {
  buildInputFeedback,
  type InputFeedbackResult,
} from './builders/buildInputFeedback';
import {
  buildUnderwaterScenery,
  type UnderwaterSceneryResult,
} from './builders/buildUnderwaterScenery';
import { AmbientAudioEngine } from './audio/ambientAudio';

const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0.0, 0.68, 0.0);
const WINDOW_BG_SUNNY = new THREE.Color('#a68b6d');
const WINDOW_BG_RAIN = new THREE.Color('#5a6570');
const WINDOW_BG_NIGHT = new THREE.Color('#161b24');

/**
 * 根据视口宽高比自适应计算默认相机位置，确保在小桌面透明悬浮窗（接近正方形）
 * 和宽屏浏览器里，整口生态缸连同垂蔓和底座都能完整居中、绝不被窗口边缘裁切！
 */
function computeDefaultCameraPos(aspect: number): THREE.Vector3 {
  const safeAspect = Math.max(0.55, Math.min(2.4, aspect));
  // 留出充足的呼吸边距，确保 360° 任意角度旋转时垂蔓、花环和底座都绝不触碰透明窗口边缘
  const zoomOutScale = safeAspect < 1.55 ? 1.55 / safeAspect : 1.0;
  const distScale = Math.min(2.05, Math.max(1.08, zoomOutScale * 1.18));
  return new THREE.Vector3(0.0, 2.86 * distScale, 5.55 * distScale);
}

export interface AquariumEngineCallbacks {
  onStateChange?: (snapshot: AquariumStateSnapshot) => void;
  onWebGLContextLost?: (lost: boolean) => void;
  onContextMenuRequest?: (clientX: number, clientY: number) => void;
  onWindowDragStart?: () => void;
  onDesktopZoomDelta?: (deltaY: number) => void;
}

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class AquariumEngine {
  private container: HTMLElement;
  private callbacks: AquariumEngineCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private envRT: THREE.WebGLRenderTarget;

  private sim: SimulationState;
  private backgroundMode: BackgroundMode;
  private audio: AmbientAudioEngine;

  private environmentGroup: THREE.Group;
  private setBasinWeatherAtmosphere: (weather: WeatherMode) => void;
  private waterHitTarget: THREE.Mesh;
  private lampSpot: THREE.SpotLight | null = null;
  private poolGlow: THREE.PointLight | null = null;
  private sunAccent: THREE.DirectionalLight | null = null;
  private syncFish: (agents: SimulationState['fish']) => void;
  private updateUniforms: (sim: SimulationState) => void;
  private disposables: Array<() => void> = [];

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private foliagePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(BASIN_RIM_Y + 0.08));
  private foliagePlaneHit = new THREE.Vector3();
  private pointerFoliageTarget = new THREE.Vector3(99, 99, 99);
  private pointerFoliageCurrent = new THREE.Vector3(99, 99, 99);
  private pointerFoliageStrength = 0;
  private lastPollenEmitPos = new THREE.Vector3(99, 99, 99);
  private lastPointerWorldPos = new THREE.Vector3(99, 99, 99);
  private lastPointerMoveMs = 0;
  private pollenSpray: PollenSprayResult;
  private insectsWeather: InsectsAndWeatherResult;
  private inputFeedback: InputFeedbackResult;
  private underwaterScenery: UnderwaterSceneryResult;
  private defaultCameraPos: THREE.Vector3;
  private lastHoverRippleMs = 0;
  private isPointerDown = false;
  private pointerDownButton = 0;
  private pointerDownPos = new THREE.Vector2();
  private desktopDragTriggered = false;
  private isDesktopWidget: boolean;

  private resettingCamera = false;
  private frameId = 0;
  private disposed = false;
  private lastTickPerfMs = 0;
  private lastRenderPerfMs = 0;
  private lastStateBroadcastMs = 0;
  private currentTargetFps = 60;
  private isIdlePowerSave = false;

  constructor(
    container: HTMLElement,
    initialMode: BackgroundMode,
    callbacks: AquariumEngineCallbacks = {},
    initialStage: SetupStage = 5,
    initialGrowth: number = 0.62,
    initialWeather: WeatherMode = 'night',
    isDesktopWidget: boolean = false,
    initialParams: Partial<EcoParams> = {},
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.backgroundMode = initialMode;
    this.isDesktopWidget = isDesktopWidget;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.audio = new AmbientAudioEngine();
    this.audio.setWeather(initialWeather);
    // 默认开启环境雨声与水声白噪音（若 WebView 暂停则首次点击/按键自动唤醒）
    this.audio.setEnabled(true);
    this.sim = createSimulationState(
      POOL_RADIUS,
      WATER_Y,
      initialStage,
      initialGrowth,
      initialWeather,
      initialParams,
    );

    // 1. Renderer configured with alpha:true for seamless desktop transparent overlay
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      alpha: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.15;
    const pixelRatio = this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2);
    this.renderer.setPixelRatio(pixelRatio);
    this.renderer.setSize(container.clientWidth || window.innerWidth, container.clientHeight || window.innerHeight);
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.setClearColor(0x000000, 0);

    container.appendChild(this.renderer.domElement);

    // 2. Scene & Studio PMREM Environment (IBL intensity 0.52 for realistic interior window reflections across stoneware, waxy leaves, water & wood)
    this.scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.envRT = pmrem.fromScene(new RoomEnvironment(), 0.04);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.52;
    pmrem.dispose();

    // 3. Camera (responsive 3/4 framing so the entire bonsai & trailing vines fit with breathing room in desktop widgets)
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    const aspect = width / Math.max(height, 1);
    this.defaultCameraPos = computeDefaultCameraPos(aspect);
    this.camera = new THREE.PerspectiveCamera(35, aspect, 0.1, 50);
    this.camera.position.copy(this.defaultCameraPos);
    this.camera.lookAt(DEFAULT_CAMERA_TARGET);

    // 4. Damped OrbitControls
    // 桌面悬浮版：左键留给点击交互 & 拖动整口缸移动位置，中键旋转视角，滚轮等比缩放透明窗口（彻底杜绝场景裁切）
    // 网页浏览版：保持常规左键旋转 + 滚轮缩放相机
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(DEFAULT_CAMERA_TARGET);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.enableZoom = !this.isDesktopWidget;
    this.controls.mouseButtons = this.isDesktopWidget
      ? {
          LEFT: null as unknown as THREE.MOUSE,
          MIDDLE: THREE.MOUSE.ROTATE,
          RIGHT: null as unknown as THREE.MOUSE,
        }
      : {
          LEFT: THREE.MOUSE.ROTATE,
          MIDDLE: THREE.MOUSE.DOLLY,
          RIGHT: null as unknown as THREE.MOUSE,
        };
    this.controls.minDistance = 3.6;
    this.controls.maxDistance = 12.0;
    this.controls.minPolarAngle = 0.22;
    this.controls.maxPolarAngle = Math.PI * 0.47;
    this.controls.rotateSpeed = 0.72;
    this.controls.zoomSpeed = 0.85;
    this.controls.addEventListener('start', this.onControlsStart);
    this.controls.update();

    // 5. Warm/Cool Golden-Hour Studio Lighting Rig
    this.setupLighting();

    // 6. Procedural Textures & Scene Builders
    const textures = createProceduralTextureBundle(
      this.renderer.capabilities.getMaxAnisotropy(),
    );
    this.disposables.push(() => textures.dispose());

    const basinResult = buildBasinAndStand(textures);
    this.scene.add(basinResult.basinGroup);
    this.scene.add(basinResult.environmentGroup);
    this.environmentGroup = basinResult.environmentGroup;
    this.setBasinWeatherAtmosphere = basinResult.setWeatherAtmosphere;
    this.disposables.push(() => basinResult.dispose());

    const lampResult = buildBambooLamp(textures, pixelRatio);
    this.scene.add(lampResult.group);
    this.disposables.push(() => lampResult.dispose());

    const hydrocotyleResult = buildHydrocotyleWreath(textures);
    this.scene.add(hydrocotyleResult.group);
    this.disposables.push(() => hydrocotyleResult.dispose());

    const poolResult = buildPearlweedAndWater();
    this.scene.add(poolResult.group);
    this.waterHitTarget = poolResult.waterHitTarget;
    this.disposables.push(() => poolResult.dispose());

    const fishResult = buildFishSchool(this.sim.fish);
    this.scene.add(fishResult.group);
    this.syncFish = fishResult.syncFromAgents;
    this.disposables.push(() => fishResult.dispose());

    const setupProps = buildSetupProps(this.isSoftwareGl);
    this.scene.add(setupProps.group);
    this.disposables.push(() => setupProps.dispose());

    this.pollenSpray = buildPollenSpray(pixelRatio);
    this.scene.add(this.pollenSpray.points);
    this.disposables.push(() => this.pollenSpray.dispose());

    this.insectsWeather = buildInsectsAndWeather(this.sim.insects);
    this.scene.add(this.insectsWeather.group);
    this.disposables.push(() => this.insectsWeather.dispose());

    this.inputFeedback = buildInputFeedback(pixelRatio);
    this.scene.add(this.inputFeedback.group);
    this.disposables.push(() => this.inputFeedback.dispose());

    this.underwaterScenery = buildUnderwaterScenery(poolResult.causticsUniforms);
    this.scene.add(this.underwaterScenery.group);
    this.disposables.push(() => this.underwaterScenery.dispose());

    this.updateUniforms = (sim: SimulationState) => {
      const t = sim.time;
      const energy = sim.energy.level;
      const rippleCount = Math.min(sim.ripples.length, MAX_RIPPLES);
      const { stage, stageAnimProgress, growthProgress: evolution } = sim.growth;
      const smoothRange = (v: number, a: number, b: number) => {
        const x = Math.max(0, Math.min(1, (v - a) / Math.max(1e-4, b - a)));
        return x * x * (3 - 2 * x);
      };

      // 全场景基于单一连续 evolution (0..1) 缓慢平滑演变，无任何突兀跳变
      setupProps.updateState(stage, stageAnimProgress, evolution, t);
      setupProps.setPointerInteraction(this.pointerFoliageCurrent, this.pointerFoliageStrength);
      this.underwaterScenery.update(evolution, t, sim.foodPellets);
      poolResult.updateState(stage, stageAnimProgress, evolution);
      lampResult.updateState(stage, stageAnimProgress, evolution);

      // 天胡荽叶环与左右外壁垂吊藤蔓草帘：
      // 0.36 -> 0.62 缸沿浅浅一层天胡荽慢慢铺开；0.62 -> 1.00 左右垂蔓从 0 一点点向下长出
      const foliageGrowth = smoothRange(evolution, 0.36, 1.0);
      hydrocotyleResult.group.visible = foliageGrowth > 0.005;
      hydrocotyleResult.foliageUniforms.uGrowth.value = foliageGrowth;
      hydrocotyleResult.foliageUniforms.uVineOvergrowth.value = sim.growth.vineOvergrowth;
      hydrocotyleResult.foliageUniforms.uWindStrength.value = 1.0 + sim.windGust * 2.4;
      hydrocotyleResult.foliageUniforms.uPointerWorldPos.value.copy(this.pointerFoliageCurrent);
      hydrocotyleResult.foliageUniforms.uPointerStrength.value = this.pointerFoliageStrength;
      hydrocotyleResult.foliageUniforms.uTime.value = t;
      hydrocotyleResult.foliageUniforms.uEnergyPulse.value = energy;

      // 鱼群：0.48 -> 0.62 平滑浮现入水
      const fishAppear = smoothRange(evolution, 0.48, 0.62);
      fishResult.group.visible = fishAppear > 0.01;
      if (fishResult.group.visible) {
        fishResult.group.scale.setScalar(Math.max(0.05, fishAppear));
      }

      // 动态光照：按连续的 evolution、sunIntensity、rainIntensity 与用户参数 warmth 丝滑呼吸
      const sunT = sim.sunIntensity;
      const rainT = sim.rainIntensity;
      const warmth = sim.params.warmth;
      const lampGrow = smoothRange(evolution, 0.28, 0.85);
      const lampWeatherBoost = (THREE.MathUtils.lerp(1.24, 1.0, sunT) + rainT * 0.08) * warmth;
      if (this.lampSpot) {
        this.lampSpot.intensity = (2.8 + lampGrow * 13.4) * lampWeatherBoost;
      }
      if (this.poolGlow) {
        this.poolGlow.intensity = smoothRange(evolution, 0.40, 0.85) * 0.68 * lampWeatherBoost;
      }
      if (this.sunAccent) {
        const weatherSunScale = THREE.MathUtils.lerp(0.10, 1.05, sunT) * (1 - rainT * 0.55);
        this.sunAccent.intensity = 0.68 * weatherSunScale * warmth;
      }
      this.scene.environmentIntensity =
        THREE.MathUtils.lerp(0.24, 0.54, sunT) * (1 - rainT * 0.25);

      poolResult.causticsUniforms.uTime.value = t;
      poolResult.causticsUniforms.uEnergyPulse.value = energy;
      poolResult.causticsUniforms.uRippleCount.value = rippleCount;

      poolResult.waterUniforms.uTime.value = t;
      poolResult.waterUniforms.uEnergyPulse.value = energy;
      poolResult.waterUniforms.uRippleCount.value = rippleCount;

      for (let i = 0; i < MAX_RIPPLES; i++) {
        const wSlot = poolResult.waterUniforms.uRipples.value[i];
        const cSlot = poolResult.causticsUniforms.uRipples.value[i];
        if (i < sim.ripples.length) {
          const r = sim.ripples[i];
          wSlot.set(r.x, r.z, r.startTime, r.strength);
          cSlot.set(r.x, r.z, r.startTime, r.strength);
        } else {
          wSlot.set(0, 0, -999, 0);
          cSlot.set(0, 0, -999, 0);
        }
      }

      lampResult.volumetricUniforms.uTime.value = t;
      lampResult.volumetricUniforms.uEnergyPulse.value = energy;

      lampResult.dustUniforms.uTime.value = t;
      lampResult.dustUniforms.uEnergyPulse.value = energy;
    };

    // 7. Restrained Post-Processing Bloom (GPU hardware path; desktop alpha renders direct)
    if (!this.isSoftwareGl) {
      this.setupPostProcessing(width, height);
    }

    // Apply initial background mode
    this.applyBackgroundMode(this.backgroundMode);

    // Pre-warm shader programs on hardware GPU
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // 8. Bind Events & Global Desktop/Clock Energy API
    this.bindEvents();
    this.registerGlobalApi();
    this.syncBodyDataAttributes();

    // Kick off gentle initial simulation sync & render loop
    this.syncFish(this.sim.fish);
    this.updateUniforms(this.sim);
    this.lastTickPerfMs = performance.now();
    this.lastRenderPerfMs = this.lastTickPerfMs;
    this.tick();
  }

  private setupLighting(): void {
    // Minimal ambient fill since RoomEnvironment IBL (0.52) now provides realistic directional indoor bounce
    const ambient = new THREE.AmbientLight('#ffeed4', 0.13);
    this.scene.add(ambient);

    const hemi = new THREE.HemisphereLight('#ffe9c4', '#16100b', 0.17);
    hemi.position.set(0, 6, 0);
    this.scene.add(hemi);

    // HERO LIGHT: Overhead warm golden bamboo SpotLight with crisp 2048x2048 PCFSoftShadowMap
    const lampSpot = new THREE.SpotLight(
      '#ffd384',
      15.5,
      11.5,
      Math.PI * 0.34,
      0.66,
      1.8,
    );
    lampSpot.position.copy(LAMP_LIGHT_POS);
    lampSpot.target.position.set(0, 0.65, 0);
    lampSpot.castShadow = !this.isSoftwareGl;
    lampSpot.shadow.mapSize.set(2048, 2048);
    lampSpot.shadow.camera.near = 0.6;
    lampSpot.shadow.camera.far = 7.8;
    lampSpot.shadow.bias = -0.0004;
    lampSpot.shadow.normalBias = 0.025;
    lampSpot.shadow.radius = 2.6;
    this.scene.add(lampSpot);
    this.scene.add(lampSpot.target);
    this.lampSpot = lampSpot;

    // Restrained warm golden-hour side window directional accent (sculpts wood stand & leaves without washing shadows)
    const sunAccent = new THREE.DirectionalLight('#ffdfb0', 0.52);
    sunAccent.position.set(4.5, 4.4, 3.8);
    this.scene.add(sunAccent);
    this.sunAccent = sunAccent;

    // Warm grazing Rim Light from back-left/right-back to outline the dark matte-glazed stoneware basin
    const warmCeramicRim = new THREE.DirectionalLight('#ffb969', 0.68);
    warmCeramicRim.position.set(-4.2, 2.2, -3.6);
    this.scene.add(warmCeramicRim);

    // Subtle localized underwater emerald glow to accentuate clear depth & swimming fish
    const poolGlow = new THREE.PointLight('#3ad970', 0.68, 2.4, 2.0);
    poolGlow.position.set(0, WATER_Y - 0.16, 0.12);
    this.scene.add(poolGlow);
    this.poolGlow = poolGlow;
  }

  private setupPostProcessing(width: number, height: number): void {
    const composer = new EffectComposer(this.renderer);
    const renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(renderPass);

    // Calibrated UnrealBloomPass: threshold 0.90 + strength 0.28 eliminates harsh white glare on sunlit leaves
    const bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.28, // strength: restrained natural golden bloom
      0.50, // radius: smooth natural falloff
      0.90, // threshold: >0.88 so sunlit leaf textures stay crisp without pure-white clipping
    );
    composer.addPass(bloomPass);

    const outputPass = new OutputPass();
    composer.addPass(outputPass);

    this.composer = composer;
    this.bloomPass = bloomPass;
  }

  public setBackgroundMode(mode: BackgroundMode): void {
    if (this.backgroundMode === mode) return;
    this.backgroundMode = mode;
    this.markInteraction();
    this.applyBackgroundMode(mode);
    this.syncBodyDataAttributes();
    this.broadcastState(true);
  }

  public setWeatherMode(weather: WeatherMode): void {
    if (this.sim.weather === weather) return;
    applyWeatherMode(this.sim, weather);
    this.audio.setWeather(weather);
    this.applyBackgroundMode(this.backgroundMode);
    this.syncBodyDataAttributes();
    this.broadcastState(true);
  }

  private applyBackgroundMode(mode: BackgroundMode): void {
    const isWindow = mode === 'window';
    const weather = this.sim.weather;
    this.environmentGroup.visible = isWindow;
    this.setBasinWeatherAtmosphere(weather);
    this.scene.environmentIntensity =
      weather === 'night' ? 0.22 : weather === 'rain' ? 0.36 : 0.52;

    if (isWindow) {
      const bgColor =
        weather === 'night'
          ? WINDOW_BG_NIGHT
          : weather === 'rain'
            ? WINDOW_BG_RAIN
            : WINDOW_BG_SUNNY;
      const fogColor =
        weather === 'night' ? '#141922' : weather === 'rain' ? '#56626e' : '#9f8567';
      this.scene.background = bgColor;
      this.scene.fog = new THREE.FogExp2(fogColor, weather === 'rain' ? 0.048 : 0.036);
      this.renderer.setClearColor(bgColor, 1);
    } else {
      // Pure transparent background mode (`alpha: true`) for desktop widget overlay
      this.scene.background = null;
      this.scene.fog = null;
      this.renderer.setClearColor(0x000000, 0);
    }
  }

  public toggleAudio(): boolean {
    this.markInteraction();
    const enabled = this.audio.toggle();
    this.syncBodyDataAttributes();
    this.broadcastState(true);
    return enabled;
  }

  public resetCamera(): void {
    this.markInteraction();
    this.resettingCamera = true;
  }

  public pulseEnergy(intensity: number = 0.75, kind: InputEventKind = 'key'): void {
    this.audio.resumeIfNeeded();
    triggerEnergyPulse(this.sim, intensity, undefined, undefined, kind);
    const burstScale = kind === 'enter' ? intensity * 1.45 : kind === 'click' ? intensity * 1.1 : intensity;
    this.inputFeedback.emitInputBurst(
      burstScale,
      this.sim.growth.stage >= 2,
      this.sim.growth.stage >= 4,
    );
    this.audio.playWaterRipple(kind === 'click' ? 0.95 : intensity * 0.55);
    // 配合荧光字飘落入水星光迸发的瞬间，奏响清脆治愈的五声音阶水琴音
    window.setTimeout(() => {
      if (!this.disposed) {
        this.audio.playGlyphChime(kind);
      }
    }, 520);
    this.syncBodyDataAttributes();
    this.broadcastState(true);
  }

  public triggerRipple(worldX?: number, worldZ?: number, strength: number = 0.9): void {
    const rx = worldX ?? 0;
    const rz = worldZ ?? 0;
    addRippleAndScatterFish(this.sim, rx, rz, strength, true);
    this.audio.playWaterRipple(strength);
    this.syncBodyDataAttributes();
    this.broadcastState(true);
  }

  public advanceSetupStage(): SetupStage {
    const next = Math.min(5, this.sim.growth.stage + 1) as SetupStage;
    this.setSetupStage(next, false);
    return next;
  }

  public setSetupStage(stage: SetupStage, immediate: boolean = false): void {
    applySetupStage(this.sim, stage, immediate);
    this.audio.playWaterRipple(stage === 2 ? 1.0 : 0.7);
    this.syncBodyDataAttributes();
    this.broadcastState(true);
  }

  public setGrowthProgress(value: number, manual: boolean = true): void {
    setGrowthProgressValue(this.sim, value, manual);
    this.syncBodyDataAttributes();
    this.broadcastState(true);
  }

  public resetToEmpty(): void {
    this.setSetupStage(0, true);
  }

  public setEcoParams(partial: Partial<EcoParams>): void {
    updateEcoParams(this.sim, partial);
    this.broadcastState(true);
  }

  public resetEcoParams(): void {
    updateEcoParams(this.sim, DEFAULT_ECO_PARAMS);
    this.broadcastState(true);
  }

  /**
   * 截取当前 WebGL 画布图像（用于“定格这一刻”拍立得卡片合成）
   */
  public captureCanvasDataUrl(): string | null {
    try {
      // 确保当前帧已渲染到缓冲区
      if (!this.isSoftwareGl && this.composer && this.backgroundMode === 'window') {
        this.composer.render();
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      return this.renderer.domElement.toDataURL('image/png');
    } catch {
      return null;
    }
  }

  public getState(): AquariumStateSnapshot {
    const g = this.sim.growth;
    return {
      backgroundMode: this.backgroundMode,
      weather: this.sim.weather,
      audioEnabled: this.audio.isEnabled(),
      targetFps: this.currentTargetFps,
      isIdlePowerSave: this.isIdlePowerSave,
      energyLevel: Number(this.sim.energy.level.toFixed(3)),
      pulseCount: this.sim.energy.pulseCount,
      activeRipples: this.sim.ripples.length,
      fishCount: this.sim.fish.length,
      stage: g.stage,
      stageAnimProgress: Number(g.stageAnimProgress.toFixed(3)),
      growthProgress: Number(g.growthProgress.toFixed(3)),
      restFloor: Number(g.restFloor.toFixed(3)),
      clockMode: g.clockMode,
      dialAngle: g.dialAngle,
      clockVisibility: Number(g.clockVisibility.toFixed(3)),
      totalInputs: g.totalInputs,
      isPeaking: g.stage === 5 && g.growthProgress >= PEAK_BLOOM_THRESHOLD,
      manualOverride: g.manualOverride,
      params: { ...this.sim.params },
    };
  }

  private markInteraction(): void {
    this.sim.energy.lastInteractionTime = this.sim.time;
  }

  private registerGlobalApi(): void {
    window.__AQUARIUM_API__ = {
      pulseEnergy: (intensity = 0.75, kind: InputEventKind = 'key') =>
        this.pulseEnergy(intensity, kind),
      triggerRipple: (worldX, worldZ, strength = 0.9) =>
        this.triggerRipple(worldX, worldZ, strength),
      setBackgroundMode: (mode: BackgroundMode) => this.setBackgroundMode(mode),
      setWeatherMode: (weather: WeatherMode) => this.setWeatherMode(weather),
      setEcoParams: (partial: Partial<EcoParams>) => this.setEcoParams(partial),
      resetEcoParams: () => this.resetEcoParams(),
      resetCamera: () => this.resetCamera(),
      advanceSetupStage: () => this.advanceSetupStage(),
      setSetupStage: (stage: SetupStage, immediate = false) =>
        this.setSetupStage(stage, immediate),
      setGrowthProgress: (value: number, manual = true) =>
        this.setGrowthProgress(value, manual),
      resetToEmpty: () => this.resetToEmpty(),
      getState: () => this.getState(),
    };
  }

  private syncBodyDataAttributes(): void {
    document.body.dataset.bgMode = this.backgroundMode;
    document.body.dataset.weather = this.sim.weather;
    document.body.dataset.audio = this.audio.isEnabled() ? 'on' : 'off';
    document.body.dataset.fpsMode = this.isIdlePowerSave ? 'idle-30fps' : 'active-60fps';
    document.body.dataset.energyPulses = String(this.sim.energy.pulseCount);
    document.body.dataset.setupStage = String(this.sim.growth.stage);
    document.body.dataset.clockMode = this.sim.growth.clockMode;
  }

  private broadcastState(force: boolean = false): void {
    if (!this.callbacks.onStateChange) return;
    const now = performance.now();
    const interval = this.sim.growth.clockVisibility > 0.01 ? 50 : 250;
    if (!force && now - this.lastStateBroadcastMs < interval) return;
    this.lastStateBroadcastMs = now;
    this.callbacks.onStateChange(this.getState());
  }

  private bindEvents(): void {
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    dom.addEventListener('pointermove', this.onPointerMove);
    dom.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('dblclick', this.onDoubleClick);
    dom.addEventListener('contextmenu', this.onContextMenu);
    dom.addEventListener('wheel', this.onWheel, { passive: !this.isDesktopWidget });
    dom.addEventListener('webglcontextlost', this.onContextLost);
    dom.addEventListener('webglcontextrestored', this.onContextRestored);
  }

  private onControlsStart = (): void => {
    this.resettingCamera = false;
    this.markInteraction();
  };

  private onResize = (): void => {
    if (this.disposed) return;
    const width = this.container.clientWidth || window.innerWidth;
    const height = this.container.clientHeight || window.innerHeight;
    const aspect = width / Math.max(height, 1);
    this.defaultCameraPos = computeDefaultCameraPos(aspect);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width, height);
    }
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
    const kind: InputEventKind =
      e.key === 'Enter' ? 'enter' : e.key === ' ' ? 'space' : 'key';
    const intensity = kind === 'enter' ? 1.05 : kind === 'space' ? 0.75 : 0.65;
    this.pulseEnergy(intensity, kind);
  };

  private onWheel = (e: WheelEvent): void => {
    this.markInteraction();
    if (this.isDesktopWidget) {
      e.preventDefault();
      this.callbacks.onDesktopZoomDelta?.(e.deltaY);
      return;
    }
    this.resettingCamera = false;
  };

  private raycastWater(clientX: number, clientY: number): THREE.Vector3 | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);
    const hits = this.raycaster.intersectObject(this.waterHitTarget, false);
    return hits.length > 0 ? hits[0].point : null;
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.markInteraction();
    this.audio.resumeIfNeeded();
    this.isPointerDown = true;
    this.pointerDownButton = e.button;
    this.desktopDragTriggered = false;
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.markInteraction();
    // 桌面模式下：左键按住并移动超过 6px，直接触发原生窗口拖动（丝滑拖着整口生态缸走）
    if (this.isPointerDown) {
      if (this.isDesktopWidget && this.pointerDownButton === 0 && !this.desktopDragTriggered) {
        const dragDist = Math.hypot(
          e.clientX - this.pointerDownPos.x,
          e.clientY - this.pointerDownPos.y,
        );
        if (dragDist >= 6) {
          this.desktopDragTriggered = true;
          this.isPointerDown = false;
          this.callbacks.onWindowDragStart?.();
        }
      }
      return;
    }

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    this.raycaster.setFromCamera(this.pointerNdc, this.camera);

    // 1. 鼠标在缸沿草冠/水面上方感知（同时驱动拨草、惊飞蜻蜓、微避萤火虫与小鱼好奇/惊散）
    const now = performance.now();
    const hitPlane = this.raycaster.ray.intersectPlane(this.foliagePlane, this.foliagePlaneHit);
    if (hitPlane) {
      const moveDt = Math.max(0.016, (now - this.lastPointerMoveMs) / 1000);
      const speed =
        this.lastPointerWorldPos.x < 50
          ? hitPlane.distanceTo(this.lastPointerWorldPos) / moveDt
          : 0;
      this.lastPointerWorldPos.copy(hitPlane);
      this.lastPointerMoveMs = now;
      updatePointerSense(this.sim, hitPlane.x, hitPlane.y, hitPlane.z, speed, true);

      if (this.sim.growth.stage >= 4) {
        const r = Math.hypot(hitPlane.x, hitPlane.z);
        if (r >= 1.12 && r <= 2.48) {
          this.pointerFoliageTarget.copy(hitPlane);
          this.pointerFoliageStrength = Math.min(1, this.pointerFoliageStrength + 0.42);
          if (hitPlane.distanceTo(this.lastPollenEmitPos) > 0.11) {
            this.lastPollenEmitPos.copy(hitPlane);
            this.pollenSpray.emit(hitPlane.x, hitPlane.y + 0.04, hitPlane.z, 3);
          }
        }
      }
    }

    // 2. 鼠标轻划水面：慢移轻起波纹，快速划过才会惊散小鱼
    if (now - this.lastHoverRippleMs < 130) return;
    if (this.sim.growth.stage < 2) return;

    const hits = this.raycaster.intersectObject(this.waterHitTarget, false);
    if (hits.length > 0) {
      this.lastHoverRippleMs = now;
      const shouldScatter = this.sim.pointerSpeed > 1.85;
      addRippleAndScatterFish(this.sim, hits[0].point.x, hits[0].point.z, 0.42, shouldScatter);
    }
  };

  private onDoubleClick = (e: MouseEvent): void => {
    this.markInteraction();
    this.audio.resumeIfNeeded();
    if (this.sim.growth.stage < 5) return;
    const hit = this.raycastWater(e.clientX, e.clientY);
    const fx = hit ? hit.x : 0;
    const fz = hit ? hit.z : 0;
    dropFoodPellets(this.sim, fx, fz);
    this.audio.playWaterRipple(0.65);
    this.broadcastState(true);
  };

  private onContextMenu = (e: MouseEvent): void => {
    e.preventDefault();
    this.markInteraction();
    this.callbacks.onContextMenuRequest?.(e.clientX, e.clientY);
  };

  private onPointerUp = (e: PointerEvent): void => {
    const wasDown = this.isPointerDown;
    const triggeredDrag = this.desktopDragTriggered;
    this.isPointerDown = false;
    this.desktopDragTriggered = false;
    if (!wasDown || triggeredDrag) return;
    // 仅左键短按触发水面点击互动（右键打开菜单、中键旋转视角）
    if (e.button !== 0) return;

    // Distinguish crisp tap/click from camera orbit drag
    const dragDist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    if (dragDist < 8) {
      const hit = this.raycastWater(e.clientX, e.clientY);
      if (hit && this.sim.growth.stage >= 2) {
        triggerEnergyPulse(this.sim, 0.88, hit.x, hit.z, 'click');
        this.inputFeedback.emitInputBurst(0.95, true, this.sim.growth.stage >= 4);
        this.audio.playWaterRipple(0.95);
        this.syncBodyDataAttributes();
        this.broadcastState(true);
      } else if (this.sim.growth.stage === 5) {
        this.pulseEnergy(0.85, 'click');
      }
    }
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
    this.callbacks.onWebGLContextLost?.(true);
  };

  private onContextRestored = (): void => {
    this.callbacks.onWebGLContextLost?.(false);
  };

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;

    const nowMs = performance.now();
    const dt = Math.min((nowMs - this.lastTickPerfMs) / 1000, 0.1);
    this.lastTickPerfMs = nowMs;

    // Check 10-second idle 30fps power-save mode
    const fpsStatus = computeTargetFps(this.sim.time, this.sim.energy.lastInteractionTime);
    if (fpsStatus.isIdlePowerSave !== this.isIdlePowerSave) {
      this.isIdlePowerSave = fpsStatus.isIdlePowerSave;
      this.currentTargetFps = fpsStatus.targetFps;
      this.syncBodyDataAttributes();
      this.broadcastState(true);
    }

    // On hardware GPU, throttle render frequency cleanly to 30fps when idle
    const minFrameIntervalMs = 1000 / this.currentTargetFps;
    if (!this.isSoftwareGl && this.isIdlePowerSave && nowMs - this.lastRenderPerfMs < minFrameIntervalMs - 2) {
      this.frameId = requestAnimationFrame(this.tick);
      return;
    }
    const simDt = Math.min((nowMs - this.lastRenderPerfMs) / 1000, 0.1);
    this.lastRenderPerfMs = nowMs;

    // Step pure simulation (fish swimming, insect behavior, rain drops, growth clock)
    const stepDt = Math.max(dt, simDt);
    // 若鼠标超过 1.6 秒未移动，释放鼠标感知状态让昆虫敢于飞回停歇
    if (this.sim.pointerActive && nowMs - this.lastPointerMoveMs > 1600) {
      updatePointerSense(this.sim, 99, 99, 99, 0, false);
    }
    stepSimulation(this.sim, stepDt);

    // 平滑插值草丛拨开光标位置，并在停手/移开时弹性回弹
    const followBlend = 1 - Math.exp(-14 * stepDt);
    this.pointerFoliageCurrent.lerp(this.pointerFoliageTarget, followBlend);
    this.pointerFoliageStrength *= Math.exp(-3.4 * stepDt);
    if (this.pointerFoliageStrength < 0.005) {
      this.pointerFoliageStrength = 0;
    }
    this.pollenSpray.update(stepDt, this.sim.time);
    this.inputFeedback.update(stepDt, this.sim.time);
    // 实时平滑同步雨势与自动天气到白噪音引擎
    this.audio.setWeather(this.sim.weather, this.sim.rainIntensity);
    this.insectsWeather.update(
      this.sim.insects,
      this.sim.weather,
      this.sim.rainIntensity,
      this.backgroundMode === 'window',
      this.sim.growth.stage >= 2,
      stepDt,
      this.sim.time,
      () => this.audio.playBirdChirp(),
      (wx, wz, dropSize) => {
        const rippleStrength = Math.max(0.22, Math.min(0.88, dropSize * 0.56));
        addRippleAndScatterFish(this.sim, wx, wz, rippleStrength, false, true);
      },
    );

    this.syncFish(this.sim.fish);
    this.updateUniforms(this.sim);
    this.broadcastState(false);

    // Smooth camera reset damping
    if (this.resettingCamera) {
      const lambda = 5.5;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.defaultCameraPos.x, lambda, simDt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.defaultCameraPos.y, lambda, simDt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.defaultCameraPos.z, lambda, simDt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, DEFAULT_CAMERA_TARGET.x, lambda, simDt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, DEFAULT_CAMERA_TARGET.y, lambda, simDt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, DEFAULT_CAMERA_TARGET.z, lambda, simDt);

      if (
        this.camera.position.distanceTo(this.defaultCameraPos) < 0.015 &&
        this.controls.target.distanceTo(DEFAULT_CAMERA_TARGET) < 0.015
      ) {
        this.camera.position.copy(this.defaultCameraPos);
        this.controls.target.copy(DEFAULT_CAMERA_TARGET);
        this.resettingCamera = false;
      }
    }

    this.controls.update();

    // Render: use subtle UnrealBloomPass in warm window mode on GPU;
    // render direct in desktop transparent mode (preserves pure alpha=0) or software WebGL.
    if (!this.isSoftwareGl && this.composer && this.backgroundMode === 'window') {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);

    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    dom.removeEventListener('pointermove', this.onPointerMove);
    dom.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('dblclick', this.onDoubleClick);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    dom.removeEventListener('webglcontextrestored', this.onContextRestored);

    this.controls.removeEventListener('start', this.onControlsStart);
    this.controls.dispose();
    this.audio.dispose();

    this.disposables.forEach((fn) => fn());
    this.envRT.dispose();
    this.composer?.dispose();
    this.renderer.dispose();

    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }

    if (window.__AQUARIUM_API__) {
      delete window.__AQUARIUM_API__;
    }
  }
}
