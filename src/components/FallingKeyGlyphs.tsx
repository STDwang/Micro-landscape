import type { InputEventKind } from '../sim/types';

export interface FallingGlyphItem {
  id: number;
  label: string;
  kind: InputEventKind;
  /** 水平起点百分比 (32%..68%) */
  startX: number;
  /** 水平轻微漂移像素 (-22..22) */
  driftX: number;
}

interface FallingKeyGlyphsProps {
  items: FallingGlyphItem[];
}

const SPARK_VECTORS = [
  { dx: -26, dy: -16, s: 1.0 },
  { dx: 26, dy: -14, s: 0.95 },
  { dx: -18, dy: -28, s: 0.8 },
  { dx: 18, dy: -26, s: 0.85 },
  { dx: -30, dy: 4, s: 0.75 },
  { dx: 30, dy: 6, s: 0.75 },
];

/**
 * 治愈风格荧光字落入水缸 + 入水瞬间轻盈星光迸发动效层：
 * 1. 荧光字轻盈飘落坠入缸口水面；
 * 2. 触水瞬间（~560ms）在落点绽放柔和光环与 6 颗飞散星芒！
 */
export function FallingKeyGlyphs({ items }: FallingKeyGlyphsProps) {
  if (items.length === 0) return null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-20 overflow-hidden select-none"
    >
      <style>{`
        @keyframes eco-glyph-fall {
          0% {
            opacity: 0;
            transform: translate(-50%, 0px) scale(0.72);
            filter: blur(2px);
          }
          18% {
            opacity: 0.96;
            transform: translate(calc(-50% + var(--drift-x) * 0.35), 24px) scale(1.06);
            filter: blur(0px);
          }
          78% {
            opacity: 0.9;
            transform: translate(calc(-50% + var(--drift-x) * 0.95), 116px) scale(0.92);
            filter: blur(0px);
          }
          100% {
            opacity: 0;
            transform: translate(calc(-50% + var(--drift-x)), 134px) scale(0.35);
            filter: blur(3px);
          }
        }
        @keyframes eco-water-ring {
          0% {
            opacity: 0;
            transform: translate(-50%, -50%) scale(0.25, 0.14);
          }
          22% {
            opacity: 0.88;
            transform: translate(-50%, -50%) scale(0.85, 0.42);
          }
          100% {
            opacity: 0;
            transform: translate(-50%, -50%) scale(2.15, 0.95);
          }
        }
        @keyframes eco-star-burst {
          0% {
            opacity: 0;
            transform: translate(-50%, -50%) scale(0.3) rotate(0deg);
          }
          20% {
            opacity: 1;
            transform: translate(calc(-50% + var(--sx) * 0.45), calc(-50% + var(--sy) * 0.45)) scale(1.1) rotate(35deg);
          }
          100% {
            opacity: 0;
            transform: translate(calc(-50% + var(--sx)), calc(-50% + var(--sy))) scale(0.2) rotate(95deg);
          }
        }
      `}</style>

      {items.map((item) => {
        const theme =
          item.kind === 'click'
            ? {
                color: '#a8ffdf',
                ring: 'rgba(130, 255, 212, 0.85)',
                shadow:
                  '0 0 8px rgba(104, 255, 198, 0.88), 0 0 18px rgba(64, 224, 168, 0.55)',
              }
            : item.kind === 'enter'
              ? {
                  color: '#ffe08a',
                  ring: 'rgba(255, 218, 120, 0.92)',
                  shadow:
                    '0 0 10px rgba(255, 206, 92, 0.95), 0 0 22px rgba(255, 164, 48, 0.65)',
                }
              : item.kind === 'space'
                ? {
                    color: '#dff6ff',
                    ring: 'rgba(195, 240, 255, 0.88)',
                    shadow:
                      '0 0 9px rgba(176, 232, 255, 0.9), 0 0 18px rgba(120, 205, 255, 0.5)',
                  }
                : {
                    color: '#f4f8c4',
                    ring: 'rgba(220, 248, 145, 0.88)',
                    shadow:
                      '0 0 8px rgba(212, 245, 118, 0.9), 0 0 18px rgba(154, 224, 72, 0.5)',
                  };

        const sizeClass =
          item.kind === 'enter'
            ? 'text-sm font-semibold tracking-wider'
            : item.kind === 'space' || item.kind === 'click'
              ? 'text-xs font-medium tracking-widest'
              : 'text-base font-medium';

        return (
          <div key={item.id}>
            {/* 下落荧光字 */}
            <span
              className={`absolute top-[16%] whitespace-nowrap font-serif ${sizeClass}`}
              style={
                {
                  left: `${item.startX}%`,
                  '--drift-x': `${item.driftX}px`,
                  color: theme.color,
                  textShadow: theme.shadow,
                  animation: 'eco-glyph-fall 680ms cubic-bezier(0.22, 0.68, 0.36, 1) forwards',
                } as React.CSSProperties
              }
            >
              {item.label}
            </span>

            {/* 入水瞬间轻盈星光迸发 + 水波光环 */}
            <div
              className="absolute"
              style={{
                left: `calc(${item.startX}% + ${item.driftX}px)`,
                top: 'calc(16% + 132px)',
              }}
            >
              <span
                className="absolute h-7 w-7 rounded-full border"
                style={{
                  borderColor: theme.ring,
                  boxShadow: `0 0 12px ${theme.ring}`,
                  opacity: 0,
                  animation: 'eco-water-ring 520ms ease-out 510ms forwards',
                }}
              />
              {SPARK_VECTORS.map((sp, idx) => (
                <span
                  key={idx}
                  className="absolute text-[10px] leading-none"
                  style={
                    {
                      color: theme.color,
                      textShadow: theme.shadow,
                      opacity: 0,
                      '--sx': `${sp.dx * sp.s}px`,
                      '--sy': `${sp.dy * sp.s}px`,
                      animation: 'eco-star-burst 480ms cubic-bezier(0.16, 0.84, 0.44, 1) 500ms forwards',
                    } as React.CSSProperties
                  }
                >
                  ✦
                </span>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
