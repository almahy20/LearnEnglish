import { useId } from 'react';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg';
  showText?: boolean;
  className?: string;
}

function markSize(size: 'sm' | 'md' | 'lg'): number {
  return size === 'sm' ? 32 : size === 'lg' ? 52 : 38;
}

/** العلامة الرسمية للمنصة — كتاب مفتوح داخل مربّع متدرّج (SVG نقي، يعمل أوفلاين) */
export function LogoMark({ px, className = '' }: { px: number; className?: string }) {
  const raw = useId().replace(/[:]/g, '');
  const gid = `le-grad-${raw}`;
  const shineId = `le-shine-${raw}`;

  return (
    <svg
      width={px}
      height={px}
      viewBox="0 0 48 48"
      className={`shrink-0 ${className}`}
      role="img"
      aria-label="Learn English"
    >
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#7C6DF0" />
          <stop offset="52%" stopColor="#5B4BE0" />
          <stop offset="100%" stopColor="#4332C2" />
        </linearGradient>
        <linearGradient id={shineId} x1="0" y1="0" x2="0.7" y2="1">
          <stop offset="0%" stopColor="rgba(255,255,255,0.5)" />
          <stop offset="55%" stopColor="rgba(255,255,255,0)" />
        </linearGradient>
      </defs>

      <rect x="1" y="1" width="46" height="46" rx="14" fill={`url(#${gid})`} />
      <rect x="1" y="1" width="46" height="46" rx="14" fill={`url(#${shineId})`} />
      <rect
        x="1"
        y="1"
        width="46"
        height="46"
        rx="14"
        fill="none"
        stroke="rgba(255,255,255,0.3)"
        strokeWidth="1"
      />

      {/* كتاب مفتوح */}
      <path d="M12 17.5c4-1.7 8-1.6 12 .7v14.6c-4-2.3-8-2.4-12-.7z" fill="#fff" opacity="0.97" />
      <path d="M36 17.5c-4-1.7-8-1.6-12 .7v14.6c4-2.3 8-2.4 12-.7z" fill="#fff" opacity="0.8" />
      <path d="M24 18.2v14.6" stroke="rgba(91,75,224,0.45)" strokeWidth="1.2" strokeLinecap="round" />

      {/* شرارة المعرفة */}
      <path
        d="M33.6 12.4l.95 2.15 2.15.95-2.15.95-.95 2.15-.95-2.15-2.15-.95 2.15-.95z"
        fill="#FFD166"
      />
    </svg>
  );
}

export function Logo({ size = 'md', showText = true, className = '' }: LogoProps) {
  const px = markSize(size);
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`} dir="ltr">
      <LogoMark px={px} className="drop-shadow-[0_6px_16px_rgba(91,75,224,0.35)]" />
      {showText && (
        <span className={`${textSize} font-latin font-extrabold tracking-tight text-[var(--text)]`}>
          Learn <span className="text-gradient-brand">English</span>
        </span>
      )}
    </div>
  );
}
