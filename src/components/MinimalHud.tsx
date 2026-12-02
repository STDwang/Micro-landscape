import { useState } from 'react';
import {
  Camera,
  CloudRain,
  CloudSun,
  Layers,
  Moon,
  Play,
  RotateCcw,
  SlidersHorizontal,
  Square,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SETUP_STAGE_METAS } from '../sim/simulation';
import type { BackgroundMode, SetupStage, WeatherMode } from '../sim/types';

interface MinimalHudProps {
  backgroundMode: BackgroundMode;
  weather: WeatherMode;
  audioEnabled: boolean;
  stage: SetupStage;
  growthProgress: number;
  isTimelapsePlaying: boolean;
  onToggleBackground: () => void;
  onCycleWeather: () => void;
  onToggleAudio: () => void;
  onResetCamera: () => void;
  onCapturePolaroid: () => void;
  onSelectStage: (stage: SetupStage, immediate?: boolean) => void;
  onChangeGrowth: (value: number) => void;
  onToggleTimelapse: () => void;
}

export function MinimalHud({
  backgroundMode,
  weather,
  audioEnabled,
  stage,
  growthProgress,
  isTimelapsePlaying,
  onToggleBackground,
  onCycleWeather,
  onToggleAudio,
  onResetCamera,
  onCapturePolaroid,
  onSelectStage,
  onChangeGrowth,
  onToggleTimelapse,
}: MinimalHudProps) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const isDesktop = backgroundMode === 'desktop';
  const weatherLabel =
    weather === 'sunny'
      ? '天气：晴日（点击切换细雨）'
      : weather === 'rain'
        ? '天气：细雨（点击切换深夜）'
        : '天气：深夜（点击切换晴日）';

  return (
    <div className="pointer-events-none fixed right-5 bottom-5 z-20 flex flex-col items-end gap-2.5">
      {/* 可折叠的演示时间轴与阶段快切面板（方便随时录 15 秒延时切片） */}
      {drawerOpen && (
        <section
          aria-label="开缸阶段与生长时间轴"
          className="pointer-events-auto w-72 rounded-2xl border border-amber-100/20 bg-stone-950/78 p-3.5 text-amber-50 shadow-2xl backdrop-blur-xl"
        >
          <div className="mb-2 flex items-center justify-between text-[11px] text-amber-200/80">
            <span>开缸阶段 ({stage}/5)</span>
            <button
              type="button"
              onClick={onToggleTimelapse}
              className={`flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] transition-colors ${
                isTimelapsePlaying
                  ? 'bg-amber-300 text-stone-950 font-medium'
                  : 'bg-amber-100/12 text-amber-100 hover:bg-amber-100/22'
              }`}
            >
              {isTimelapsePlaying ? (
                <>
                  <Square className="h-2.5 w-2.5 fill-current" />
                  停止延时
                </>
              ) : (
                <>
                  <Play className="h-2.5 w-2.5 fill-current" />
                  延时演示
                </>
              )}
            </button>
          </div>

          <div className="mb-3 grid grid-cols-6 gap-1">
            {SETUP_STAGE_METAS.map((meta) => {
              const active = stage === meta.stage;
              const passed = stage > meta.stage;
              return (
                <button
                  key={meta.stage}
                  type="button"
                  onClick={() => onSelectStage(meta.stage, false)}
                  title={meta.actionLabel}
                  className={`cursor-pointer rounded-lg py-1 text-[10px] transition-colors ${
                    active
                      ? 'bg-amber-300 font-semibold text-stone-950'
                      : passed
                        ? 'bg-emerald-400/20 text-emerald-100 hover:bg-emerald-400/30'
                        : 'bg-stone-800/70 text-amber-100/60 hover:bg-stone-700/80 hover:text-amber-50'
                  }`}
                >
                  {meta.shortLabel}
                </button>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] text-amber-200/75">
            <span>生长爆盆进度</span>
            <span>{Math.round(growthProgress * 100)}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(growthProgress * 100)}
            onChange={(e) => onChangeGrowth(Number(e.target.value) / 100)}
            aria-label="生长爆盆进度滑块"
            className="mt-1.5 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-amber-100/20 accent-amber-300"
          />
        </section>
      )}

      {/* 右下角极简毛玻璃主图标条 */}
      <nav
        aria-label="场景快捷控制"
        className="pointer-events-auto flex items-center gap-1.5 rounded-full border border-amber-100/20 bg-stone-950/55 p-1.5 shadow-lg backdrop-blur-md"
      >
        <button
          type="button"
          onClick={() => setDrawerOpen((v) => !v)}
          aria-pressed={drawerOpen}
          aria-label="展开开缸阶段与生长时间轴"
          title="开缸阶段与生长时间轴"
          className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-full transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 ${
            drawerOpen
              ? 'bg-amber-300/22 text-amber-200'
              : 'text-amber-50/85 hover:bg-amber-100/15 hover:text-amber-50'
          }`}
        >
          <SlidersHorizontal className="h-[17px] w-[17px]" strokeWidth={1.75} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onCapturePolaroid}
          aria-label="定格这一刻（保存拍立得卡片）"
          title="定格这一刻（保存拍立得卡片）"
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-amber-50/85 transition-colors duration-150 hover:bg-amber-100/15 hover:text-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
        >
          <Camera className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={onCycleWeather}
          aria-label={weatherLabel}
          title={weatherLabel}
          className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-amber-50/85 transition-colors duration-150 hover:bg-amber-100/15 hover:text-amber-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300"
        >
          {weather === 'sunny' ? (
            <CloudSun className="h-[18px] w-[18px]" strokeWidth={1.75} aria-hidden="true" />
          ) : weather === 'rain' ? (
            <CloudRain className="h-[18px] w-[18px] text-sky-200" strokeWidth={1.75} aria-hidden="true" />
          ) : (
            <Moon className="h-[17px] w-[17px] text-indigo-200" strokeWidth={1.75} aria-hidden="true" />
          )}
        </button>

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
    </div>
  );
}
