import { useCallback, useEffect, useRef, useState } from 'react';
import { AquariumEngine } from './scene/AquariumEngine';
import { MinimalHud } from './components/MinimalHud';
import { parseBackgroundModeFromSearch } from './sim/simulation';
import type { AquariumStateSnapshot, BackgroundMode } from './sim/types';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<AquariumEngine | null>(null);

  const [backgroundMode, setBackgroundMode] = useState<BackgroundMode>(() =>
    parseBackgroundModeFromSearch(window.location.search),
  );
  const [audioEnabled, setAudioEnabled] = useState(false);
  const [contextLost, setContextLost] = useState(false);

  const handleStateChange = useCallback((snapshot: AquariumStateSnapshot) => {
    setBackgroundMode(snapshot.backgroundMode);
    setAudioEnabled(snapshot.audioEnabled);
  }, []);

  const callbacksRef = useRef({
    onStateChange: handleStateChange,
    onWebGLContextLost: setContextLost,
  });
  callbacksRef.current.onStateChange = handleStateChange;
  callbacksRef.current.onWebGLContextLost = setContextLost;

  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const initialMode = parseBackgroundModeFromSearch(window.location.search);
    const engine = new AquariumEngine(mountEl, initialMode, {
      onStateChange: (snap) => callbacksRef.current.onStateChange(snap),
      onWebGLContextLost: (lost) => callbacksRef.current.onWebGLContextLost(lost),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const onToggleBackground = useCallback(() => {
    const engine = engineRef.current;
    if (!engine) return;
    const next: BackgroundMode =
      engine.getState().backgroundMode === 'window' ? 'desktop' : 'window';
    engine.setBackgroundMode(next);
  }, []);

  const onToggleAudio = useCallback(() => {
    engineRef.current?.toggleAudio();
  }, []);

  const onResetCamera = useCallback(() => {
    engineRef.current?.resetCamera();
  }, []);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-transparent">
      <div
        ref={canvasMountRef}
        data-testid="aquarium-viewport"
        className="h-full w-full"
      />

      {contextLost && (
        <div
          role="status"
          className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-stone-950/75 text-sm text-amber-100"
        >
          正在恢复 WebGL 渲染上下文…
        </div>
      )}

      <MinimalHud
        backgroundMode={backgroundMode}
        audioEnabled={audioEnabled}
        onToggleBackground={onToggleBackground}
        onToggleAudio={onToggleAudio}
        onResetCamera={onResetCamera}
      />
    </main>
  );
}
