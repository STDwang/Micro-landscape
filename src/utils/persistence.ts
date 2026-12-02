import { DEFAULT_ECO_PARAMS } from '../sim/simulation';
import type { EcoParams } from '../sim/types';

export interface CompanionMemory {
  firstDate: string; // YYYY-MM-DD
  lastDate: string;
  companionDays: number;
  lifetimeInputs: number;
}

const STORAGE_KEY = 'micro-landscape-companion-memory-v1';
const PARAMS_STORAGE_KEY = 'micro-landscape-eco-params-v1';

export function loadEcoParams(): EcoParams {
  try {
    const raw = window.localStorage.getItem(PARAMS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<EcoParams>;
      return {
        growthSpeed: typeof parsed.growthSpeed === 'number' ? parsed.growthSpeed : DEFAULT_ECO_PARAMS.growthSpeed,
        ebbDelaySec: typeof parsed.ebbDelaySec === 'number' ? parsed.ebbDelaySec : DEFAULT_ECO_PARAMS.ebbDelaySec,
        ebbSpeed: typeof parsed.ebbSpeed === 'number' ? parsed.ebbSpeed : DEFAULT_ECO_PARAMS.ebbSpeed,
        rainDelaySec: typeof parsed.rainDelaySec === 'number' ? parsed.rainDelaySec : DEFAULT_ECO_PARAMS.rainDelaySec,
        warmth: typeof parsed.warmth === 'number' ? parsed.warmth : DEFAULT_ECO_PARAMS.warmth,
      };
    }
  } catch {
    // ignore
  }
  return { ...DEFAULT_ECO_PARAMS };
}

export function saveEcoParams(params: EcoParams): void {
  try {
    window.localStorage.setItem(PARAMS_STORAGE_KEY, JSON.stringify(params));
  } catch {
    // ignore
  }
}

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

export function loadCompanionMemory(): CompanionMemory {
  const today = todayKey();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<CompanionMemory>;
      const firstDate = typeof parsed.firstDate === 'string' ? parsed.firstDate : today;
      const lastDate = typeof parsed.lastDate === 'string' ? parsed.lastDate : today;
      let companionDays =
        typeof parsed.companionDays === 'number' && parsed.companionDays >= 1
          ? Math.floor(parsed.companionDays)
          : 1;
      const lifetimeInputs =
        typeof parsed.lifetimeInputs === 'number' && parsed.lifetimeInputs >= 0
          ? Math.floor(parsed.lifetimeInputs)
          : 0;
      if (lastDate !== today) {
        companionDays += 1;
      }
      const next: CompanionMemory = {
        firstDate,
        lastDate: today,
        companionDays,
        lifetimeInputs,
      };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    }
  } catch {
    // ignore storage errors
  }

  const initial: CompanionMemory = {
    firstDate: today,
    lastDate: today,
    companionDays: 1,
    lifetimeInputs: 0,
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
  } catch {
    // ignore
  }
  return initial;
}

export function saveCompanionMemory(memory: CompanionMemory): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(memory));
  } catch {
    // ignore
  }
}
