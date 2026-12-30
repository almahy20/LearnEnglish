import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { subscribeCelebration, type CelebrationKind } from '@/lib/celebrate';

const COLORS = ['#5B4BE0', '#7C6DF0', '#16A377', '#D97706', '#E11D48', '#0284C7', '#FACC15'];

interface Piece {
  left: number;
  delay: number;
  drift: number;
  spin: number;
  dur: number;
  color: string;
  size: number;
  round: boolean;
}

function buildConfetti(): Piece[] {
  return Array.from({ length: 70 }, () => ({
    left: Math.random() * 100,
    delay: Math.random() * 900,
    drift: (Math.random() - 0.5) * 220,
    spin: 360 + Math.random() * 720,
    dur: 1900 + Math.random() * 1300,
    color: COLORS[Math.floor(Math.random() * COLORS.length)],
    size: 7 + Math.random() * 8,
    round: Math.random() > 0.5,
  }));
}

function BurstOverlay() {
  const dots = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => ({
        angle: (360 / 12) * i,
        color: COLORS[i % COLORS.length],
      })),
    []
  );
  return (
    <div className="pointer-events-none fixed inset-0 z-[90] flex items-center justify-center">
      <div className="relative">
        <div className="animate-burst-ring absolute left-1/2 top-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-[var(--brand)]" />
        <div
          className="animate-burst-ring absolute left-1/2 top-1/2 h-16 w-16 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--mint)]"
          style={{ animationDelay: '0.12s' }}
        />
        {dots.map((d, i) => (
          <span
            key={i}
            className="animate-burst-ring absolute left-1/2 top-1/2 h-2.5 w-2.5 rounded-full"
            style={{
              background: d.color,
              transform: `rotate(${d.angle}deg) translateY(-72px)`,
              animationDelay: `${i * 0.012}s`,
            }}
          />
        ))}
      </div>
    </div>
  );
}

function ConfettiOverlay() {
  const pieces = useMemo(() => buildConfetti(), []);
  return (
    <div className="pointer-events-none fixed inset-0 z-[90] overflow-hidden">
      {pieces.map((p, i) => {
        const style = {
          left: `${p.left}%`,
          width: `${p.size}px`,
          height: `${p.size * (p.round ? 1 : 1.6)}px`,
          background: p.color,
          borderRadius: p.round ? '999px' : '2px',
          animation: `confettiFall ${p.dur}ms linear ${p.delay}ms both`,
          '--drift': `${p.drift}px`,
          '--spin': `${p.spin}deg`,
        } as CSSProperties;
        return <span key={i} className="absolute top-0" style={style} />;
      })}
    </div>
  );
}

export function Celebration() {
  const [active, setActive] = useState<{ kind: CelebrationKind; token: number } | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    const unsubscribe = subscribeCelebration((kind) => {
      if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      if (timerRef.current) window.clearTimeout(timerRef.current);
      setActive({ kind, token: Date.now() });
      timerRef.current = window.setTimeout(() => setActive(null), kind === 'confetti' ? 3000 : 900);
    });
    return () => {
      unsubscribe();
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  if (!active) return null;
  return active.kind === 'confetti' ? <ConfettiOverlay key={active.token} /> : <BurstOverlay key={active.token} />;
}
