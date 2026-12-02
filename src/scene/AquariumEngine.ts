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
  SimulationState,
} from '../sim/types';
import {
  addRippleAndScatterFish,
  computeTargetFps,
  createSimulationState,
  MAX_RIPPLES,
  stepSimulation,
  triggerEnergyPulse,
} from '../sim/simulation';
import { createProceduralTextureBundle } from './proceduralTextures';
import {
  buildBasinAndStand,
  POOL_RADIUS,
  WATER_Y,
} from './builders/buildBasinAndStand';
import { buildBambooLamp, LAMP_LIGHT_POS } from './builders/buildBambooLamp';
import { buildHydrocotyleWreath } from './builders/buildHydrocotyleWreath';
import { buildPearlweedAndWater } from './builders/buildPearlweedAndWater';
import { buildFishSchool } from './builders/buildFishSchool';
import { AmbientAudioEngine } from './audio/ambientAudio';

const DEFAULT_CAMERA_POS = new THREE.Vector3(0.0, 2.74, 5.26);
const DEFAULT_CAMERA_TARGET = new THREE.Vector3(0.0, 0.98, 0.0);
const WINDOW_BG_COLOR = new THREE.Color('#a68b6d');

export interface AquariumEngineCallbacks {
  onStateChange?: (snapshot: AquariumStateSnapshot) => void;
  onWebGLContextLost?: (lost: boolean) => void;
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
  private waterHitTarget: THREE.Mesh;
  private syncFish: (agents: SimulationState['fish']) => void;
  private updateUniforms: (sim: SimulationState) => void;
  private disposables: Array<() => void> = [];

  private raycaster = new THREE.Raycaster();
  private pointerNdc = new THREE.Vector2();
  private lastHoverRippleMs = 0;
  private isPointerDown = false;
  private pointerDownPos = new THREE.Vector2();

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
  ) {
    this.container = container;
    this.callbacks = callbacks;
    this.backgroundMode = initialMode;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.audio = new AmbientAudioEngine();
    this.sim = createSimulationState(POOL_RADIUS, WATER_Y);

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

    // 3. Camera (tighter 3/4 intimate framing: basin is dominant hero, bamboo lamp bottom 1/5 peeks at top)
    const width = container.clientWidth || window.innerWidth;
    const height = container.clientHeight || window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(35, width / Math.max(height, 1), 0.1, 45);
    this.camera.position.copy(DEFAULT_CAMERA_POS);
    this.camera.lookAt(DEFAULT_CAMERA_TARGET);

    // 4. Damped OrbitControls
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(DEFAULT_CAMERA_TARGET);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.065;
    this.controls.enablePan = false;
    this.controls.minDistance = 3.5;
    this.controls.maxDistance = 8.6;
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

    this.updateUniforms = (sim: SimulationState) => {
      const t = sim.time;
      const energy = sim.energy.level;
      const rippleCount = Math.min(sim.ripples.length, MAX_RIPPLES);

      hydrocotyleResult.foliageUniforms.uTime.value = t;
      hydrocotyleResult.foliageUniforms.uEnergyPulse.value = energy;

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

    // Restrained warm golden-hour side window directional accent (sculpts wood stand & leaves without washing shadows)
    const sunAccent = new THREE.DirectionalLight('#ffdfb0', 0.52);
    sunAccent.position.set(4.5, 4.4, 3.8);
    this.scene.add(sunAccent);

    // Warm grazing Rim Light from back-left/right-back to outline the dark matte-glazed stoneware basin
    const warmCeramicRim = new THREE.DirectionalLight('#ffb969', 0.68);
    warmCeramicRim.position.set(-4.2, 2.2, -3.6);
    this.scene.add(warmCeramicRim);

    // Subtle localized underwater emerald glow to accentuate clear depth & swimming fish
    const poolGlow = new THREE.PointLight('#3ad970', 0.68, 2.4, 2.0);
    poolGlow.position.set(0, WATER_Y - 0.16, 0.12);
    this.scene.add(poolGlow);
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

  private applyBackgroundMode(mode: BackgroundMode): void {
    const isWindow = mode === 'window';
    this.environmentGroup.visible = isWindow;
    if (isWindow) {
      this.scene.background = WINDOW_BG_COLOR;
      this.scene.fog = new THREE.FogExp2('#9f8567', 0.036);
      this.renderer.setClearColor(WINDOW_BG_COLOR, 1);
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

  public pulseEnergy(intensity: number = 0.75): void {
    triggerEnergyPulse(this.sim, intensity);
    this.audio.playWaterRipple(intensity * 0.75);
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

  public getState(): AquariumStateSnapshot {
    return {
      backgroundMode: this.backgroundMode,
      audioEnabled: this.audio.isEnabled(),
      targetFps: this.currentTargetFps,
      isIdlePowerSave: this.isIdlePowerSave,
      energyLevel: Number(this.sim.energy.level.toFixed(3)),
      pulseCount: this.sim.energy.pulseCount,
      activeRipples: this.sim.ripples.length,
      fishCount: this.sim.fish.length,
    };
  }

  private markInteraction(): void {
    this.sim.energy.lastInteractionTime = this.sim.time;
  }

  private registerGlobalApi(): void {
    window.__AQUARIUM_API__ = {
      pulseEnergy: (intensity = 0.75) => this.pulseEnergy(intensity),
      triggerRipple: (worldX, worldZ, strength = 0.9) =>
        this.triggerRipple(worldX, worldZ, strength),
      setBackgroundMode: (mode: BackgroundMode) => this.setBackgroundMode(mode),
      resetCamera: () => this.resetCamera(),
      getState: () => this.getState(),
    };
  }

  private syncBodyDataAttributes(): void {
    document.body.dataset.bgMode = this.backgroundMode;
    document.body.dataset.audio = this.audio.isEnabled() ? 'on' : 'off';
    document.body.dataset.fpsMode = this.isIdlePowerSave ? 'idle-30fps' : 'active-60fps';
    document.body.dataset.energyPulses = String(this.sim.energy.pulseCount);
  }

  private broadcastState(force: boolean = false): void {
    if (!this.callbacks.onStateChange) return;
    const now = performance.now();
    if (!force && now - this.lastStateBroadcastMs < 250) return;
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
    dom.addEventListener('wheel', this.onWheel, { passive: true });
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
    this.camera.aspect = width / Math.max(height, 1);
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
    this.pulseEnergy(0.65);
  };

  private onWheel = (): void => {
    this.resettingCamera = false;
    this.markInteraction();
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
    this.isPointerDown = true;
    this.pointerDownPos.set(e.clientX, e.clientY);
  };

  private onPointerMove = (e: PointerEvent): void => {
    this.markInteraction();
    // Skip hover ripple if actively orbiting with mouse button dragged
    if (this.isPointerDown) return;

    const now = performance.now();
    if (now - this.lastHoverRippleMs < 130) return;

    const hit = this.raycastWater(e.clientX, e.clientY);
    if (hit) {
      this.lastHoverRippleMs = now;
      addRippleAndScatterFish(this.sim, hit.x, hit.z, 0.45, true);
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const wasDown = this.isPointerDown;
    this.isPointerDown = false;
    if (!wasDown) return;

    // Distinguish crisp tap/click from camera orbit drag
    const dragDist = Math.hypot(
      e.clientX - this.pointerDownPos.x,
      e.clientY - this.pointerDownPos.y,
    );
    if (dragDist < 8) {
      const hit = this.raycastWater(e.clientX, e.clientY);
      if (hit) {
        triggerEnergyPulse(this.sim, 0.85, hit.x, hit.z);
        this.audio.playWaterRipple(0.85);
        this.syncBodyDataAttributes();
        this.broadcastState(true);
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

    // Step pure simulation (fish swimming, ripple decay, energy decay)
    stepSimulation(this.sim, Math.max(dt, simDt));
    this.syncFish(this.sim.fish);
    this.updateUniforms(this.sim);

    // Smooth camera reset damping
    if (this.resettingCamera) {
      const lambda = 5.5;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, DEFAULT_CAMERA_POS.x, lambda, simDt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, DEFAULT_CAMERA_POS.y, lambda, simDt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, DEFAULT_CAMERA_POS.z, lambda, simDt);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, DEFAULT_CAMERA_TARGET.x, lambda, simDt);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, DEFAULT_CAMERA_TARGET.y, lambda, simDt);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, DEFAULT_CAMERA_TARGET.z, lambda, simDt);

      if (
        this.camera.position.distanceTo(DEFAULT_CAMERA_POS) < 0.015 &&
        this.controls.target.distanceTo(DEFAULT_CAMERA_TARGET) < 0.015
      ) {
        this.camera.position.copy(DEFAULT_CAMERA_POS);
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
