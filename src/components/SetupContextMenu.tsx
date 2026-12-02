import { useEffect, useRef } from 'react';
import {
  Camera,
  Check,
  Pin,
  Power,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Star,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { EcoParams } from '../sim/types';

interface SetupContextMenuProps {
  position: { x: number; y: number } | null;
  companionDays: number;
  ecoParams: EcoParams;
  showKeyGlyphs: boolean;
  audioEnabled: boolean;
  isTauriDesktop: boolean;
  alwaysOnTop: boolean;
  onChangeEcoParams: (partial: Partial<EcoParams>) => void;
  onResetEcoParams: () => void;
  onResetEmpty: () => void;
  onToggleKeyGlyphs: () => void;
  onToggleAudio: () => void;
  onResetCamera: () => void;
  onCapturePolaroid: () => void;
  onOpenGitHubStar: () => void;
  onTogglePin: () => void;
  onCloseDesktopWindow: () => void;
  onClose: () => void;
}

/**
 * 极简 KuroCat 风格右键菜单：
 * 去掉离散开缸步骤和爆缸进度条，提供「生态缸参数设置 + 重置空缸 + 荧光落字/声音/拍立得/置顶」。
 */
export function SetupContextMenu({
  position,
  companionDays,
  ecoParams,
  showKeyGlyphs,
  audioEnabled,
  isTauriDesktop,
  alwaysOnTop,
  onChangeEcoParams,
  onResetEcoParams,
  onResetEmpty,
  onToggleKeyGlyphs,
  onToggleAudio,
  onResetCamera,
  onCapturePolaroid,
  onOpenGitHubStar,
  onTogglePin,
  onCloseDesktopWindow,
  onClose,
}: SetupContextMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!position) return;
    const handleDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('mousedown', handleDown);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleDown);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [position, onClose]);

  if (!position) return null;

  const menuWidth = 270;
  const maxMenuHeight = Math.min(window.innerHeight - 16, 440);
  const left = Math.max(8, Math.min(window.innerWidth - menuWidth - 8, position.x));
  const top = Math.max(8, Math.min(window.innerHeight - maxMenuHeight - 8, position.y));

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label="生态缸右键控制菜单"
      style={{ left, top, width: menuWidth, maxHeight: maxMenuHeight }}
      className="fixed z-40 overflow-y-auto rounded-2xl border border-amber-100/20 bg-stone-950/92 p-2.5 text-amber-50 shadow-2xl backdrop-blur-xl"
    >
      <div className="mb-2 flex items-center justify-between px-1.5 text-[11px] tracking-wider text-amber-200/80">
        <span>古法生态缸 · 陪伴第 {companionDays} 天</span>
      </div>

      {/* 生态缸参数调节面板 */}
      <div className="mb-2 rounded-xl bg-stone-900/75 p-2.5">
        <div className="mb-2 flex items-center justify-between text-[11px] text-amber-100/80">
          <span className="flex items-center gap-1.5 font-medium">
            <SlidersHorizontal className="h-3 w-3 text-amber-300" />
            生态缸参数
          </span>
          <button
            type="button"
            onClick={onResetEcoParams}
            className="cursor-pointer text-[10px] text-amber-200/70 hover:text-amber-100"
          >
            恢复默认
          </button>
        </div>

        <div className="flex flex-col gap-2">
          <div>
            <div className="flex justify-between text-[10px] text-amber-100/65">
              <span>输入生长速度</span>
              <span>{ecoParams.growthSpeed.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={5}
              max={30}
              value={Math.round(ecoParams.growthSpeed * 10)}
              onChange={(e) => onChangeEcoParams({ growthSpeed: Number(e.target.value) / 10 })}
              className="mt-0.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-amber-100/20 accent-amber-300"
            />
          </div>

          <div>
            <div className="flex justify-between text-[10px] text-amber-100/65">
              <span>停手回溯等待</span>
              <span>{Math.round(ecoParams.ebbDelaySec)}s</span>
            </div>
            <input
              type="range"
              min={3}
              max={30}
              value={Math.round(ecoParams.ebbDelaySec)}
              onChange={(e) => onChangeEcoParams({ ebbDelaySec: Number(e.target.value) })}
              className="mt-0.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-amber-100/20 accent-amber-300"
            />
          </div>

          <div>
            <div className="flex justify-between text-[10px] text-amber-100/65">
              <span>垂蔓回缩速度</span>
              <span>{ecoParams.ebbSpeed.toFixed(1)}x</span>
            </div>
            <input
              type="range"
              min={3}
              max={30}
              value={Math.round(ecoParams.ebbSpeed * 10)}
              onChange={(e) => onChangeEcoParams({ ebbSpeed: Number(e.target.value) / 10 })}
              className="mt-0.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-amber-100/20 accent-amber-300"
            />
          </div>

          <div>
            <div className="flex justify-between text-[10px] text-amber-100/65">
              <span>自动起雨/转晴间隔</span>
              <span>{Math.round(ecoParams.rainDelaySec)}s</span>
            </div>
            <input
              type="range"
              min={5}
              max={30}
              value={Math.round(ecoParams.rainDelaySec)}
              onChange={(e) => onChangeEcoParams({ rainDelaySec: Number(e.target.value) })}
              className="mt-0.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-amber-100/20 accent-amber-300"
            />
          </div>

          <div>
            <div className="flex justify-between text-[10px] text-amber-100/65">
              <span>暖光氛围</span>
              <span>{Math.round(ecoParams.warmth * 100)}%</span>
            </div>
            <input
              type="range"
              min={60}
              max={140}
              value={Math.round(ecoParams.warmth * 100)}
              onChange={(e) => onChangeEcoParams({ warmth: Number(e.target.value) / 100 })}
              className="mt-0.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-amber-100/20 accent-amber-300"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            onResetEmpty();
            onClose();
          }}
          className="mt-2.5 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-stone-800/90 py-1.5 text-[11px] text-amber-100/85 transition-colors hover:bg-stone-700 hover:text-amber-50"
        >
          <RotateCcw className="h-3 w-3" />
          重置空缸（重新靠输入慢慢养成）
        </button>
      </div>

      {/* 常用开关与留念 */}
      <div className="flex flex-col gap-0.5 border-t border-amber-100/12 pt-1.5 text-xs">
        <button
          type="button"
          onClick={onToggleKeyGlyphs}
          className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-amber-50/85 hover:bg-amber-100/12"
        >
          <span className="flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5 text-amber-300" />
            荧光落字入缸
          </span>
          {showKeyGlyphs && <Check className="h-3.5 w-3.5 text-amber-300" />}
        </button>

        <button
          type="button"
          onClick={() => {
            onToggleAudio();
            onClose();
          }}
          className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-amber-50/85 hover:bg-amber-100/12"
        >
          <span className="flex items-center gap-2">
            {audioEnabled ? <Volume2 className="h-3.5 w-3.5 text-amber-300" /> : <VolumeX className="h-3.5 w-3.5" />}
            环境白噪音与水声
          </span>
          <span className="text-[10px] text-amber-200/70">{audioEnabled ? '已开启' : '静音'}</span>
        </button>

        <button
          type="button"
          onClick={() => {
            onCapturePolaroid();
            onClose();
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-amber-50/85 hover:bg-amber-100/12"
        >
          <Camera className="h-3.5 w-3.5" />
          定格这一刻（保存拍立得）
        </button>

        <button
          type="button"
          onClick={() => {
            onResetCamera();
            onClose();
          }}
          className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-amber-50/85 hover:bg-amber-100/12"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          重置默认视角
        </button>

        <button
          type="button"
          onClick={() => {
            onOpenGitHubStar();
            onClose();
          }}
          className="mt-1 flex w-full cursor-pointer items-center justify-between rounded-lg border border-amber-300/25 bg-amber-300/10 px-2 py-1.5 text-amber-100 transition-colors hover:bg-amber-300/22"
        >
          <span className="flex items-center gap-2 font-medium">
            <Star className="h-3.5 w-3.5 fill-amber-300 text-amber-300" />
            喜欢这口缸？点个 Star 支持
          </span>
          <span className="text-[10px] text-amber-200/75">GitHub ↗</span>
        </button>
      </div>

      {isTauriDesktop && (
        <div className="mt-1.5 flex flex-col gap-0.5 border-t border-amber-100/12 pt-1.5 text-xs">
          <button
            type="button"
            onClick={() => {
              onTogglePin();
              onClose();
            }}
            className="flex w-full cursor-pointer items-center justify-between rounded-lg px-2 py-1.5 text-amber-50/85 hover:bg-amber-100/12"
          >
            <span className="flex items-center gap-2">
              <Pin className="h-3.5 w-3.5" />
              始终置顶
            </span>
            {alwaysOnTop && <Check className="h-3.5 w-3.5 text-amber-300" />}
          </button>

          <button
            type="button"
            onClick={onCloseDesktopWindow}
            className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-red-300/90 hover:bg-red-500/20 hover:text-red-200"
          >
            <Power className="h-3.5 w-3.5" />
            退出生态缸
          </button>

          <div className="mt-1 px-2 text-center text-[10px] text-amber-100/45">
            左键拖走 · 双击喂鱼 · 中键旋转 · 滚轮缩放
          </div>
        </div>
      )}
    </div>
  );
}
