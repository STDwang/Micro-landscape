import { useCallback, useEffect, useRef, useState } from 'react';
import { AquariumEngine } from './scene/AquariumEngine';
import { GrowthClockOverlay } from './components/GrowthClockOverlay';
import { SetupContextMenu } from './components/SetupContextMenu';
import { FallingKeyGlyphs, type FallingGlyphItem } from './components/FallingKeyGlyphs';
import {
  DEFAULT_ECO_PARAMS,
  parseBackgroundModeFromSearch,
  parseInitialSetupFromSearch,
  parseWeatherModeFromSearch,
} from './sim/simulation';
import type { AquariumStateSnapshot, EcoParams, InputEventKind } from './sim/types';
import { composePolaroidCard, triggerImageDownload } from './utils/polaroid';
import {
  loadCompanionMemory,
  loadEcoParams,
  saveCompanionMemory,
  saveEcoParams,
} from './utils/persistence';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AquariumEngine | null>(null);
  const polaroidTimerRef = useRef<number | null>(null);
  const glyphIdRef = useRef(0);

  const initialSetup = parseInitialSetupFromSearch(window.location.search);
  const initialWeather = parseWeatherModeFromSearch(window.location.search);
  const initialParams = loadEcoParams();

  const [snapshot, setSnapshot] = useState<AquariumStateSnapshot>({
    backgroundMode: parseBackgroundModeFromSearch(window.location.search),
    weather: initialWeather,
    audioEnabled: true,
    targetFps: 60,
    isIdlePowerSave: false,
    energyLevel: 0,
    pulseCount: 0,
    activeRipples: 0,
    fishCount: 8,
    stage: initialSetup.stage,
    stageAnimProgress: 1,
    growthProgress: initialSetup.growthProgress,
    restFloor: initialSetup.growthProgress,
    clockMode: 'idle',
    dialAngle: 0,
    clockVisibility: 0,
    totalInputs: 0,
    isPeaking: initialSetup.growthProgress >= 0.88,
    manualOverride: false,
    params: initialParams,
  });

  const [contextLost, setContextLost] = useState(false);
  const [contextMenuPos, setContextMenuPos] = useState<{ x: number; y: number } | null>(null);
  const [polaroidPreview, setPolaroidPreview] = useState<string | null>(null);
  const [isTauriDesktop] = useState<boolean>(
    () => typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window,
  );
  const [alwaysOnTop, setAlwaysOnTop] = useState(true);
  const [showKeyGlyphs, setShowKeyGlyphs] = useState(true);
  const [glyphs, setGlyphs] = useState<FallingGlyphItem[]>([]);
  const [showBriefHint, setShowBriefHint] = useState(false);

  const memoryRef = useRef(loadCompanionMemory());
  const lastSavedInputsRef = useRef(0);
  const lastZoomMsRef = useRef(0);
  const desktopWidthRef = useRef(500);
  const showKeyGlyphsRef = useRef(showKeyGlyphs);
  showKeyGlyphsRef.current = showKeyGlyphs;

  const spawnFallingGlyph = useCallback((label: string, kind: InputEventKind) => {
    if (!showKeyGlyphsRef.current) return;
    const id = ++glyphIdRef.current;
    const startX = 32 + Math.random() * 36;
    const driftX = (Math.random() - 0.5) * 44;
    setGlyphs((prev) => [...prev.slice(-14), { id, label, kind, startX, driftX }]);
    window.setTimeout(() => {
      setGlyphs((prev) => prev.filter((item) => item.id !== id));
    }, 1120);
  }, []);

  const handleStateChange = useCallback((next: AquariumStateSnapshot) => {
    setSnapshot(next);
    const delta = next.totalInputs - lastSavedInputsRef.current;
    if (delta >= 10) {
      lastSavedInputsRef.current = next.totalInputs;
      memoryRef.current.lifetimeInputs += delta;
      saveCompanionMemory(memoryRef.current);
    }
  }, []);

  const handleContextMenuRequest = useCallback((clientX: number, clientY: number) => {
    setShowBriefHint(false);
    setContextMenuPos({ x: clientX, y: clientY });
  }, []);

  const handleWindowDragStart = useCallback(async () => {
    if (!isTauriDesktop) return;
    setContextMenuPos(null);
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().startDragging();
    } catch {
      // ignore
    }
  }, [isTauriDesktop]);

  const handleDesktopZoomDelta = useCallback(
    async (deltaY: number) => {
      if (!isTauriDesktop) return;
      const now = performance.now();
      if (now - lastZoomMsRef.current < 45) return;
      lastZoomMsRef.current = now;

      try {
        const { getCurrentWindow, LogicalSize } = await import('@tauri-apps/api/window');
        const { PhysicalPosition } = await import('@tauri-apps/api/dpi');
        const win = getCurrentWindow();
        const factor = deltaY < 0 ? 1.07 : 1 / 1.07;
        const nextW = Math.round(
          Math.max(300, Math.min(860, desktopWidthRef.current * factor)),
        );
        if (nextW === desktopWidthRef.current) return;
        const prevW = desktopWidthRef.current;
        const prevH = Math.round((prevW * 420) / 500);
        const nextH = Math.round((nextW * 420) / 500);
        desktopWidthRef.current = nextW;

        const scaleFactor = window.devicePixelRatio || 1;
        const pos = await win.outerPosition();
        const dx = Math.round(((prevW - nextW) * scaleFactor) / 2);
        const dy = Math.round(((prevH - nextH) * scaleFactor) / 2);

        await win.setSize(new LogicalSize(nextW, nextH));
        await win.setPosition(new PhysicalPosition(pos.x + dx, pos.y + dy));
      } catch {
        // ignore
      }
    },
    [isTauriDesktop],
  );

  const callbacksRef = useRef({
    onStateChange: handleStateChange,
    onWebGLContextLost: setContextLost,
    onContextMenuRequest: handleContextMenuRequest,
    onWindowDragStart: handleWindowDragStart,
    onDesktopZoomDelta: handleDesktopZoomDelta,
  });
  callbacksRef.current.onStateChange = handleStateChange;
  callbacksRef.current.onWebGLContextLost = setContextLost;
  callbacksRef.current.onContextMenuRequest = handleContextMenuRequest;
  callbacksRef.current.onWindowDragStart = handleWindowDragStart;
  callbacksRef.current.onDesktopZoomDelta = handleDesktopZoomDelta;

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const initialMode = parseBackgroundModeFromSearch(window.location.search);
    const setup = parseInitialSetupFromSearch(window.location.search);
    const weather = parseWeatherModeFromSearch(window.location.search);
    const savedParams = loadEcoParams();

    const engine = new AquariumEngine(
      mountEl,
      initialMode,
      {
        onStateChange: (snap) => callbacksRef.current.onStateChange(snap),
        onWebGLContextLost: (lost) => callbacksRef.current.onWebGLContextLost(lost),
        onContextMenuRequest: (x, y) => callbacksRef.current.onContextMenuRequest(x, y),
        onWindowDragStart: () => void callbacksRef.current.onWindowDragStart(),
        onDesktopZoomDelta: (dy) => void callbacksRef.current.onDesktopZoomDelta(dy),
      },
      setup.stage,
      setup.growthProgress,
      weather,
      isTauriDesktop,
      savedParams,
    );
    engineRef.current = engine;

    return () => {
      if (polaroidTimerRef.current !== null) {
        window.clearTimeout(polaroidTimerRef.current);
      }
      engine.dispose();
      engineRef.current = null;
    };
  }, [isTauriDesktop]);

  // 浏览器焦点内按键/点击也能触发同样精致的荧光落字入缸
  useEffect(() => {
    const onWinKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'].includes(e.key)) return;
      if (e.key === 'Enter') {
        spawnFallingGlyph('↵ Enter', 'enter');
      } else if (e.key === ' ') {
        spawnFallingGlyph('Space', 'space');
      } else if (e.key === 'Backspace') {
        spawnFallingGlyph('⌫', 'key');
      } else if (e.key.length === 1) {
        spawnFallingGlyph(e.key.toUpperCase(), 'key');
      }
    };
    window.addEventListener('keydown', onWinKeyDown);
    return () => window.removeEventListener('keydown', onWinKeyDown);
  }, [spawnFallingGlyph]);

  // Tauri 桌面伴侣模式：监听 Rust 全局键鼠脉冲并触发治愈荧光落字
  useEffect(() => {
    if (!isTauriDesktop) return;
    let unlisten: (() => void) | undefined;
    let active = true;

    void import('@tauri-apps/api/event')
      .then(({ listen }) =>
        listen<{ kind?: InputEventKind; intensity?: number; label?: string } | number>(
          'global-input-pulse',
          (event) => {
            if (!active) return;
            const payload = event.payload;
            if (typeof payload === 'number') {
              engineRef.current?.pulseEnergy(payload, 'key');
              spawnFallingGlyph('✦', 'key');
            } else if (payload && typeof payload === 'object') {
              const kind: InputEventKind =
                payload.kind === 'click' ||
                payload.kind === 'enter' ||
                payload.kind === 'space' ||
                payload.kind === 'key'
                  ? payload.kind
                  : 'key';
              const intensity = typeof payload.intensity === 'number' ? payload.intensity : 0.6;
              const label =
                typeof payload.label === 'string' && payload.label.length > 0
                  ? payload.label
                  : kind === 'click'
                    ? '✦ Click'
                    : kind === 'enter'
                      ? '↵ Enter'
                      : kind === 'space'
                        ? 'Space'
                        : '✦';
              engineRef.current?.pulseEnergy(intensity, kind);
              spawnFallingGlyph(label, kind);
            }
          },
        ),
      )
      .then((fn) => {
        if (active) {
          unlisten = fn;
        } else {
          fn();
        }
      })
      .catch(() => {
        // ignore outside Tauri
      });

    return () => {
      active = false;
      unlisten?.();
    };
  }, [isTauriDesktop, spawnFallingGlyph]);

  const onTogglePin = useCallback(async () => {
    if (!isTauriDesktop) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const next = !alwaysOnTop;
      await getCurrentWindow().setAlwaysOnTop(next);
      setAlwaysOnTop(next);
    } catch {
      // ignore
    }
  }, [alwaysOnTop, isTauriDesktop]);

  const onCloseDesktopWindow = useCallback(async () => {
    if (!isTauriDesktop) return;
    try {
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      await getCurrentWindow().close();
    } catch {
      // ignore
    }
  }, [isTauriDesktop]);

  const onChangeEcoParams = useCallback((partial: Partial<EcoParams>) => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setEcoParams(partial);
    saveEcoParams(engine.getState().params);
  }, []);

  const onResetEcoParams = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.resetEcoParams();
    saveEcoParams({ ...DEFAULT_ECO_PARAMS });
  }, []);

  const onResetEmpty = useCallback(() => {
    engineRef.current?.resetToEmpty();
  }, []);

  const onToggleAudio = useCallback(() => {
    engineRef.current?.toggleAudio();
  }, []);

  const onResetCamera = useCallback(() => {
    engineRef.current?.resetCamera();
  }, []);

  const onOpenGitHubStar = useCallback(async () => {
    const repoUrl = 'https://github.com/STDwang/Micro-landscape';
    if (isTauriDesktop) {
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('open_external_url', { url: repoUrl });
        return;
      } catch {
        // fallback below
      }
    }
    window.open(repoUrl, '_blank', 'noopener,noreferrer');
  }, [isTauriDesktop]);

  const onCapturePolaroid = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    const raw = engine.captureCanvasDataUrl();
    if (!raw) return;

    const current = engine.getState();
    const cardUrl = await composePolaroidCard(raw, {
      growthProgress: current.growthProgress,
      totalInputs: current.totalInputs,
      companionDays: memoryRef.current.companionDays,
      isPeaking: current.isPeaking,
    });

    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    triggerImageDownload(cardUrl, `micro-landscape-${stamp}.png`);

    setPolaroidPreview(cardUrl);
    if (polaroidTimerRef.current !== null) {
      window.clearTimeout(polaroidTimerRef.current);
    }
    polaroidTimerRef.current = window.setTimeout(() => {
      setPolaroidPreview(null);
    }, 3600);
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-transparent select-none">
      <div
        ref={canvasMountRef}
        data-testid="aquarium-viewport"
        className="h-full w-full"
      />

      {/* 治愈风格荧光字落入水缸动画层 */}
      <FallingKeyGlyphs items={glyphs} />

      {/* 缸上方浮现时钟：仅在输入加速或停手回溯时优雅浮现，平时隐身 */}
      <GrowthClockOverlay
        visibleAlpha={snapshot.clockVisibility}
        clockMode={snapshot.clockMode}
        dialAngle={snapshot.dialAngle}
        growthProgress={snapshot.growthProgress}
        isPeaking={snapshot.isPeaking}
      />

      {showBriefHint && (
        <div className="pointer-events-none fixed bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-full border border-amber-100/18 bg-stone-950/55 px-3.5 py-1 text-[11px] text-amber-100/85 backdrop-blur-md">
          右键生态缸可调整参数或重置空缸
        </div>
      )}

      {/* KuroCat 风格极简右键菜单 */}
      <SetupContextMenu
        position={contextMenuPos}
        companionDays={memoryRef.current.companionDays}
        ecoParams={snapshot.params}
        showKeyGlyphs={showKeyGlyphs}
        audioEnabled={snapshot.audioEnabled}
        isTauriDesktop={isTauriDesktop}
        alwaysOnTop={alwaysOnTop}
        onChangeEcoParams={onChangeEcoParams}
        onResetEcoParams={onResetEcoParams}
        onResetEmpty={onResetEmpty}
        onToggleKeyGlyphs={() => setShowKeyGlyphs((v) => !v)}
        onToggleAudio={onToggleAudio}
        onResetCamera={onResetCamera}
        onCapturePolaroid={onCapturePolaroid}
        onOpenGitHubStar={onOpenGitHubStar}
        onTogglePin={onTogglePin}
        onCloseDesktopWindow={onCloseDesktopWindow}
        onClose={() => setContextMenuPos(null)}
      />

      {polaroidPreview && (
        <div className="pointer-events-none fixed bottom-4 left-4 z-30 flex items-center gap-2.5 rounded-2xl border border-amber-100/25 bg-stone-950/85 p-2 text-amber-50 shadow-2xl backdrop-blur-xl">
          <img
            src={polaroidPreview}
            alt="已保存的拍立得留念"
            className="h-16 w-14 rounded-md object-cover shadow"
          />
          <div className="pr-2">
            <div className="text-xs font-medium text-amber-100">已定格这一刻</div>
            <div className="mt-0.5 text-[10px] text-amber-200/70">拍立得已保存</div>
          </div>
        </div>
      )}

      {contextLost && (
        <div
          role="status"
          className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-stone-950/75 text-sm text-amber-100"
        >
          正在恢复 WebGL 渲染上下文…
        </div>
      )}
    </main>
  );
}
