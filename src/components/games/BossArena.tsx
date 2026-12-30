import { toArabicDigits } from '@/lib/srs';

/** حالات الوحش البصرية داخل ساحة المعركة */
export type BossFx = 'none' | 'hurt' | 'taunt' | 'dying' | 'glory';

/* شرارات صاعدة من أرض الساحة — مواضع وسرعات متفاوتة */
const EMBERS = Array.from({ length: 12 }, (_, i) => ({
  left: `${6 + i * 8}%`,
  delay: `${(i * 0.53) % 3.4}s`,
  duration: `${3.2 + (i % 4) * 0.7}s`,
  size: 4 + (i % 3) * 2,
}));

export function BossEmbers() {
  return (
    <div className="pointer-events-none absolute inset-0 z-[1] overflow-hidden rounded-[24px]" aria-hidden>
      {EMBERS.map((e, i) => (
        <span
          key={i}
          className="boss-ember"
          style={{
            left: e.left,
            width: e.size,
            height: e.size,
            animationDelay: e.delay,
            animationDuration: e.duration,
          }}
        />
      ))}
    </div>
  );
}

/** شريط صحة الزعيم المقسّم */
export function BossHealthBar({ hp, max, name }: { hp: number; max: number; name: string }) {
  return (
    <div className="relative z-[3]">
      <div className="flex items-center justify-between px-0.5">
        <span className="text-xs font-extrabold text-white/85">{name}</span>
        <span className="font-latin text-[11px] font-extrabold text-white/55">
          {toArabicDigits(hp)} / {toArabicDigits(max)}
        </span>
      </div>
      <div className="mt-1.5 flex gap-1">
        {Array.from({ length: max }).map((_, i) => (
          <span
            key={i}
            className={`h-2.5 flex-1 rounded-full transition-all duration-300 ${
              i < hp
                ? 'bg-[var(--rose)] shadow-[0_0_9px_rgba(225,29,72,0.65)]'
                : 'bg-white/10'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * شيطان الظلام — وحش SVG متحرك بالكود.
 * fx === 'none'  : تنفّس وطيران هادئ
 * fx === 'hurt'  : ارتداد + وميض أحمر + موجة صدمة
 * fx === 'taunt' : ينتفخ ويهتز عند إجابة خاطئة
 * fx === 'dying' : يسقط ويموت (عيون X)
 * fx === 'glory' : ينتصر (يتضخّم ويتوهّج)
 */
export function DemonBoss({ fx, fxKey = 0 }: { fx: BossFx; fxKey?: number }) {
  const dead = fx === 'dying';
  const stageClass = `boss-stage${fx === 'none' ? '' : ` is-${fx}`}`;

  return (
    <div className={stageClass}>
      {fx === 'hurt' && <span key={`flash-${fxKey}`} className="boss-hitflash" />}
      {(fx === 'hurt' || fx === 'taunt') && <span key={`wave-${fxKey}`} className="boss-shockwave" />}
      {fx === 'glory' && (
        <>
          <span className="boss-shockwave" />
          <span className="boss-shockwave" style={{ animationDelay: '0.18s' }} />
          <span className="boss-shockwave" style={{ animationDelay: '0.36s' }} />
        </>
      )}

      <svg className="boss-svg" viewBox="0 0 220 220" role="img" aria-label="شيطان الظلام">
        <defs>
          <radialGradient id="bbAura" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#8A7BFF" stopOpacity="0.5" />
            <stop offset="55%" stopColor="#5B4BE0" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#5B4BE0" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="bbBody" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#4E42A0" />
            <stop offset="55%" stopColor="#2A2352" />
            <stop offset="100%" stopColor="#171331" />
          </linearGradient>
          <linearGradient id="bbWing" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#372E74" />
            <stop offset="100%" stopColor="#171331" />
          </linearGradient>
          <linearGradient id="bbHorn" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#9A8CFF" />
            <stop offset="100%" stopColor="#2A2352" />
          </linearGradient>
          <radialGradient id="bbEye" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FFF3CC" />
            <stop offset="40%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#E11D48" />
          </radialGradient>
          <filter id="bbBlur" x="-60%" y="-60%" width="220%" height="220%">
            <feGaussianBlur stdDeviation="4" />
          </filter>
        </defs>

        <ellipse className="boss-aura" cx="110" cy="118" rx="98" ry="92" fill="url(#bbAura)" />

        <g className="boss-body">
          {/* الأجنحة */}
          <path
            className="boss-wing boss-wing-l"
            d="M88 100 C 58 84, 26 84, 6 104 C 30 108, 44 124, 52 142 C 60 126, 74 116, 88 116 Z"
            fill="url(#bbWing)"
          />
          <path
            className="boss-wing boss-wing-r"
            d="M132 100 C 162 84, 194 84, 214 104 C 190 108, 176 124, 168 142 C 160 126, 146 116, 132 116 Z"
            fill="url(#bbWing)"
          />

          {/* الذيل */}
          <path d="M110 186 C 136 192, 154 206, 150 218" stroke="#2A2352" strokeWidth="6" strokeLinecap="round" fill="none" />

          {/* الأذرع والمخالب */}
          <path d="M74 152 C 54 160, 44 176, 46 192" stroke="#2A2352" strokeWidth="12" strokeLinecap="round" fill="none" />
          <path d="M146 152 C 166 160, 176 176, 174 192" stroke="#2A2352" strokeWidth="12" strokeLinecap="round" fill="none" />
          <path d="M42 190 L 46 202 L 50 190 Z M36 186 L 40 198 L 44 188 Z" fill="#B9AFFF" />
          <path d="M178 190 L 174 202 L 170 190 Z M184 186 L 180 198 L 176 188 Z" fill="#B9AFFF" />

          {/* الجذع */}
          <path
            d="M68 150 C 72 176, 92 190, 110 190 C 128 190, 148 176, 152 150 C 138 162, 82 162, 68 150 Z"
            fill="url(#bbBody)"
          />

          {/* الأذنان */}
          <path d="M72 92 L 52 84 L 68 108 Z" fill="url(#bbBody)" />
          <path d="M148 92 L 168 84 L 152 108 Z" fill="url(#bbBody)" />

          {/* القرنان */}
          <path className="boss-horn" d="M84 70 C 68 56, 58 38, 60 16 C 72 36, 84 50, 96 62 Z" fill="url(#bbHorn)" />
          <path className="boss-horn" d="M136 70 C 152 56, 162 38, 160 16 C 148 36, 136 50, 124 62 Z" fill="url(#bbHorn)" />

          {/* الرأس */}
          <ellipse cx="110" cy="104" rx="44" ry="50" fill="url(#bbBody)" />

          {/* الحواجب */}
          <path d="M78 86 L 104 96" stroke="#120F26" strokeWidth="8" strokeLinecap="round" />
          <path d="M142 86 L 116 96" stroke="#120F26" strokeWidth="8" strokeLinecap="round" />

          {/* العينان — تتوهّج، وتتحوّل X عند الموت */}
          {dead ? (
            <g stroke="#8B85A6" strokeWidth="5" strokeLinecap="round">
              <path d="M86 97 L 100 110" />
              <path d="M100 97 L 86 110" />
              <path d="M120 97 L 134 110" />
              <path d="M134 97 L 120 110" />
            </g>
          ) : (
            <>
              <ellipse cx="93" cy="103" rx="13" ry="9" transform="rotate(16 93 103)" fill="#FB7185" opacity="0.5" filter="url(#bbBlur)" />
              <ellipse cx="127" cy="103" rx="13" ry="9" transform="rotate(-16 127 103)" fill="#FB7185" opacity="0.5" filter="url(#bbBlur)" />
              <ellipse className="boss-eye" cx="93" cy="103" rx="10.5" ry="7" transform="rotate(16 93 103)" fill="url(#bbEye)" />
              <ellipse className="boss-eye" cx="127" cy="103" rx="10.5" ry="7" transform="rotate(-16 127 103)" fill="url(#bbEye)" />
            </>
          )}

          {/* الأنف */}
          <path d="M106 116 L 110 120 L 114 116" stroke="#120F26" strokeWidth="4" fill="none" strokeLinecap="round" strokeLinejoin="round" />

          {/* الفم والأنياب */}
          <path d="M84 130 Q110 152 136 130" stroke="#120F26" strokeWidth="5" fill="none" strokeLinecap="round" />
          <path d="M90 133 L 95 145 L 100 133 Z" fill="#EFEBFF" />
          <path d="M120 133 L 125 145 L 130 133 Z" fill="#EFEBFF" />
        </g>
      </svg>
    </div>
  );
}
