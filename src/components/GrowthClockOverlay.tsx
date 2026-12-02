import type { ClockMode } from '../sim/types';

interface GrowthClockOverlayProps {
  visibleAlpha: number;
  clockMode: ClockMode;
  dialAngle: number;
  growthProgress: number;
  isPeaking: boolean;
}

/**
 * 浮现在生态缸上方的极简治愈时光表盘：
 * - 用户输入时：暖金顺时针加速旋转
 * - 停手退潮时：月光银蓝逆时针轻缓倒转（美好总是霎那）
 */
export function GrowthClockOverlay({
  visibleAlpha,
  clockMode,
  dialAngle,
  growthProgress,
  isPeaking,
}: GrowthClockOverlayProps) {
  if (visibleAlpha <= 0.01) return null;

  const isReversing = clockMode === 'reversing';
  const pct = Math.round(growthProgress * 100);
  const minuteDeg = (dialAngle * 180) / Math.PI;
  const hourDeg = minuteDeg / 12;

  // 外环进度弧线
  const radius = 26;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - Math.max(0, Math.min(1, growthProgress)));

  const accentStroke = isReversing
    ? '#a9c8e8'
    : isPeaking
      ? '#ffe082'
      : '#f4c77b';

  const statusText = isReversing
    ? '美好总是霎那 · 时光回溯'
    : isPeaking
      ? '巅峰绽放 · 小白花已开'
      : `时光加速 · 生长 ${pct}%`;

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed top-7 left-1/2 z-20 flex -translate-x-1/2 flex-col items-center gap-2 select-none"
      style={{
        opacity: Math.min(1, visibleAlpha),
        transform: `translate(-50%, ${(1 - visibleAlpha) * -8}px)`,
        transition: 'transform 180ms ease-out',
      }}
    >
      <div className="relative flex h-16 w-16 items-center justify-center rounded-full border border-amber-100/20 bg-stone-950/45 shadow-lg backdrop-blur-md">
        <svg viewBox="0 0 64 64" className="h-14 w-14 overflow-visible">
          {/* 底环 */}
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            stroke="rgba(255,244,224,0.14)"
            strokeWidth="2"
          />
          {/* 生长进度环 */}
          <circle
            cx="32"
            cy="32"
            r={radius}
            fill="none"
            stroke={accentStroke}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform="rotate(-90 32 32)"
          />
          {/* 12 极简刻度点 */}
          {Array.from({ length: 12 }).map((_, i) => {
            const rad = (i / 12) * Math.PI * 2;
            const x = 32 + Math.cos(rad) * 20.5;
            const y = 32 + Math.sin(rad) * 20.5;
            return (
              <circle
                key={i}
                cx={x}
                cy={y}
                r={i % 3 === 0 ? 1.25 : 0.7}
                fill="rgba(255,244,224,0.52)"
              />
            );
          })}
          {/* 时针 */}
          <line
            x1="32"
            y1="32"
            x2="32"
            y2="21"
            stroke="rgba(255,244,224,0.85)"
            strokeWidth="1.8"
            strokeLinecap="round"
            transform={`rotate(${hourDeg} 32 32)`}
          />
          {/* 分针 */}
          <line
            x1="32"
            y1="32"
            x2="32"
            y2="14.5"
            stroke={accentStroke}
            strokeWidth="1.5"
            strokeLinecap="round"
            transform={`rotate(${minuteDeg} 32 32)`}
          />
          <circle cx="32" cy="32" r="2.2" fill={accentStroke} />
        </svg>
      </div>

      <span
        className={`rounded-full border px-3 py-1 text-xs tracking-wide shadow-sm backdrop-blur-md ${
          isReversing
            ? 'border-sky-200/20 bg-slate-950/55 text-sky-100/90'
            : 'border-amber-200/20 bg-stone-950/55 text-amber-100/95'
        }`}
      >
        {statusText}
      </span>
    </div>
  );
}
