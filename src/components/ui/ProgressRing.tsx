import { toArabicDigits } from '@/lib/srs';

interface ProgressRingProps {
  value: number;
  max: number;
  size?: number;
  strokeWidth?: number;
  label?: string;
  inverted?: boolean;
}

export function ProgressRing({
  value,
  max,
  size = 104,
  strokeWidth = 9,
  label = 'كلمة',
  inverted = true,
}: ProgressRingProps) {
  const safeMax = Math.max(1, max);
  const ratio = Math.max(0, Math.min(1, value / safeMax));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - ratio);

  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={inverted ? 'rgba(255,255,255,0.22)' : 'var(--surface-2)'}
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={inverted ? '#FFFFFF' : 'var(--brand)'}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: 'stroke-dashoffset 0.55s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center leading-tight">
        <span
          className={`text-lg font-extrabold tracking-tight ${inverted ? 'text-white' : 'text-[var(--text)]'}`}
          dir="ltr"
        >
          {toArabicDigits(value)} / {toArabicDigits(safeMax)}
        </span>
        {label && (
          <span className={`mt-0.5 text-[11px] font-semibold ${inverted ? 'text-white/85' : 'text-[var(--text-muted)]'}`}>
            {label}
          </span>
        )}
      </div>
    </div>
  );
}
