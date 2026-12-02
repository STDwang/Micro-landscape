export type BackgroundMode = 'window' | 'desktop';

export type FishSpecies = 'orange' | 'neonBlue';

export interface RippleEvent {
  /** Normalized X in pool local coords (-1..1) or world XZ */
  x: number;
  z: number;
  /** Time when ripple started (seconds) */
  startTime: number;
  /** Initial amplitude (0.2..1.5) */
  strength: number;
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
  scale: number;
  startleTimer: number;
  turnNoiseSeed: number;
}

export interface EnergyPulseState {
  /** Current glowing/ripple energy level (0..1.5) */
  level: number;
  /** Total pulses received (useful for observable state / tests) */
  pulseCount: number;
  /** Timestamp (seconds) of last user interaction */
  lastInteractionTime: number;
}

export interface SimulationState {
  time: number;
  ripples: RippleEvent[];
  fish: FishAgent[];
  energy: EnergyPulseState;
  poolRadius: number;
  waterY: number;
}

export interface AquariumStateSnapshot {
  backgroundMode: BackgroundMode;
  audioEnabled: boolean;
  targetFps: number;
  isIdlePowerSave: boolean;
  energyLevel: number;
  pulseCount: number;
  activeRipples: number;
  fishCount: number;
}

export interface AquariumApi {
  pulseEnergy: (intensity?: number) => void;
  triggerRipple: (worldX?: number, worldZ?: number, strength?: number) => void;
  setBackgroundMode: (mode: BackgroundMode) => void;
  resetCamera: () => void;
  getState: () => AquariumStateSnapshot;
}

declare global {
  interface Window {
    __AQUARIUM_API__?: AquariumApi;
  }
}
