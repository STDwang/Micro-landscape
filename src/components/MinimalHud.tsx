import { Layers, RotateCcw, Sun, Volume2, VolumeX } from 'lucide-react';
import type { BackgroundMode } from '../sim/types';

interface MinimalHudProps {
  backgroundMode: BackgroundMode;
  audioEnabled: boolean;
  onToggleBackground: () => void;
  onToggleAudio: () => void;
  onResetCamera: () => void;
}

export function MinimalHud({
  backgroundMode,
  audioEnabled,
  onToggleBackground,
  onToggleAudio,
  onResetCamera,
}: MinimalHudProps) {
  const isDesktop = backgroundMode === 'desktop';

  return (
    <nav
      aria-label="场景快捷控制"
      className="pointer-events-auto fixed right-5 bottom-5 z-20 flex items-center gap-2 rounded-full border border-amber-100/20 bg-stone-950/55 p-1.5 shadow-lg"
    >
      <button
        type="button"
        onClick={onToggleBackground}
        aria-pressed={isDesktop}
        aria-label={isDesktop ? '切换为暖木窗台背景' : '切换为纯透明桌面背景'}
        title={isDesktop ? '切换为暖木窗台背景' : '切换为纯透明桌面背景'}
        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-amber-50/85 transition-colors duration-150 hover:bg-amber-100/15 hover:text-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
      >
        {isDesktop ? (
          <Sun className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <Layers className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        )}
      </button>

      <button
        type="button"
        onClick={onToggleAudio}
        aria-pressed={audioEnabled}
        aria-label={audioEnabled ? '关闭水流与微风音效' : '开启水流与微风音效'}
        title={audioEnabled ? '关闭水流与微风音效' : '开启水流与微风音效'}
        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-amber-50/85 transition-colors duration-150 hover:bg-amber-100/15 hover:text-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
      >
        {audioEnabled ? (
          <Volume2 className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        ) : (
          <VolumeX className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        )}
      </button>

      <button
        type="button"
        onClick={onResetCamera}
        aria-label="重置视角"
        title="重置视角"
        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-amber-50/85 transition-colors duration-150 hover:bg-amber-100/15 hover:text-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
      >
        <RotateCcw className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
      </button>
    </nav>
  );
}
