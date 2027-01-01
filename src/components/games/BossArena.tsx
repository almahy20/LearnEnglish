import type { ReactNode } from 'react';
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

/* ── سلسلة الزعماء: كل مستوى له زعيم بشكل ونوع مختلف، وآخرهم ملك الشياطين ──── */
export type BossKind = 'imp' | 'ogre' | 'ghost' | 'dragon' | 'king';

export interface BossInfo {
  kind: BossKind;
  name: string;
  /** قوة الزعيم (عدد الضربات المطلوبة لإسقاطه) */
  hp: number;
}

export const BOSS_CHAIN: BossInfo[] = [
  { kind: 'imp', name: 'عفريت الظلام', hp: 6 },
  { kind: 'ogre', name: 'الغول الحجري', hp: 8 },
  { kind: 'ghost', name: 'شبح الضباب', hp: 9 },
  { kind: 'dragon', name: 'تنين الجحيم', hp: 11 },
  { kind: 'king', name: 'ملك الشياطين', hp: 14 },
];

/** إطار مشترك لكل الزعماء: يحمل تأثيرات الإصابة/الاستفزاز/الموت/الانتصار */
function BossStage({ fx, fxKey, children }: { fx: BossFx; fxKey: number; children: ReactNode }) {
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
      {children}
    </div>
  );
}

/** العيون: تتوهّج أثناء القتال وتتحوّل X عند الموت */
function Eyes({ dead, cx1, cx2, cy, rx, ry, rotate = 0 }: { dead: boolean; cx1: number; cx2: number; cy: number; rx: number; ry: number; rotate?: number }) {
  if (dead) {
    return (
      <g stroke="#8B85A6" strokeWidth="5" strokeLinecap="round">
        <path d={`M${cx1 - 7} ${cy - 6} L${cx1 + 7} ${cy + 6}`} />
        <path d={`M${cx1 + 7} ${cy - 6} L${cx1 - 7} ${cy + 6}`} />
        <path d={`M${cx2 - 7} ${cy - 6} L${cx2 + 7} ${cy + 6}`} />
        <path d={`M${cx2 + 7} ${cy - 6} L${cx2 - 7} ${cy + 6}`} />
      </g>
    );
  }
  return (
    <>
      <ellipse cx={cx1} cy={cy} rx={rx} ry={ry} transform={`rotate(${rotate} ${cx1} ${cy})`} fill="#FB7185" opacity="0.5" filter="url(#bossBlur)" />
      <ellipse cx={cx2} cy={cy} rx={rx} ry={ry} transform={`rotate(${-rotate} ${cx2} ${cy})`} fill="#FB7185" opacity="0.5" filter="url(#bossBlur)" />
      <ellipse className="boss-eye" cx={cx1} cy={cy} rx={rx * 0.8} ry={ry * 0.78} transform={`rotate(${rotate} ${cx1} ${cy})`} fill="url(#bossEye)" />
      <ellipse className="boss-eye" cx={cx2} cy={cy} rx={rx * 0.8} ry={ry * 0.78} transform={`rotate(${-rotate} ${cx2} ${cy})`} fill="url(#bossEye)" />
    </>
  );
}

/** تدرّجات وتأثيرات مشتركة (تُعرَّف مرة واحدة داخل كل SVG عبر معرّفات موحّدة) */
function BossDefs({ c1, c2, c3, horn }: { c1: string; c2: string; c3: string; horn: string }) {
  return (
    <defs>
      <radialGradient id="bossAura" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor={c1} stopOpacity="0.5" />
        <stop offset="55%" stopColor={c2} stopOpacity="0.22" />
        <stop offset="100%" stopColor={c2} stopOpacity="0" />
      </radialGradient>
      <linearGradient id="bossBody" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={c1} />
        <stop offset="55%" stopColor={c2} />
        <stop offset="100%" stopColor={c3} />
      </linearGradient>
      <linearGradient id="bossHorn" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stopColor={horn} />
        <stop offset="100%" stopColor={c3} />
      </linearGradient>
      <radialGradient id="bossEye" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stopColor="#FFF3CC" />
        <stop offset="40%" stopColor="#FBBF24" />
        <stop offset="100%" stopColor="#E11D48" />
      </radialGradient>
      <filter id="bossBlur" x="-60%" y="-60%" width="220%" height="220%">
        <feGaussianBlur stdDeviation="4" />
      </filter>
    </defs>
  );
}

/** ١. عفريت الظلام — كائن أخضر صغير بأذنين طويلتين وقرن واحد */
function ImpBoss({ dead }: { dead: boolean }) {
  return (
    <svg className="boss-svg" viewBox="0 0 220 220" role="img" aria-label="عفريت الظلام">
      <BossDefs c1="#6EE7A8" c2="#1F7A4D" c3="#0B3A25" horn="#CEF9DC" />
      <ellipse className="boss-aura" cx="110" cy="120" rx="94" ry="88" fill="url(#bossAura)" />
      <g className="boss-body">
        <ellipse cx="110" cy="150" rx="46" ry="44" fill="url(#bossBody)" />
        <path d="M70 96 L 34 74 L 62 118 Z" fill="url(#bossBody)" />
        <path d="M150 96 L 186 74 L 158 118 Z" fill="url(#bossBody)" />
        <path className="boss-horn" d="M110 58 C 108 40, 116 28, 126 22 C 122 40, 118 50, 118 60 Z" fill="url(#bossHorn)" />
        <ellipse cx="110" cy="100" rx="44" ry="42" fill="url(#bossBody)" />
        <path d="M84 84 L 104 92" stroke="#0B3A25" strokeWidth="7" strokeLinecap="round" />
        <path d="M136 84 L 116 92" stroke="#0B3A25" strokeWidth="7" strokeLinecap="round" />
        <Eyes dead={dead} cx1={95} cx2={125} cy={100} rx={12} ry={9} rotate={10} />
        <path d="M88 122 Q110 142 132 122" stroke="#0B3A25" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path d="M96 125 L 100 136 L 104 125 Z" fill="#EFEBFF" />
        <path d="M116 125 L 120 136 L 124 125 Z" fill="#EFEBFF" />
      </g>
    </svg>
  );
}

/** ٢. الغول الحجري — جبّار ضخم من الصخر */
function OgreBoss({ dead }: { dead: boolean }) {
  return (
    <svg className="boss-svg" viewBox="0 0 220 220" role="img" aria-label="الغول الحجري">
      <BossDefs c1="#B9A88B" c2="#6B5B45" c3="#2E2418" horn="#E7DCC4" />
      <ellipse className="boss-aura" cx="110" cy="120" rx="100" ry="90" fill="url(#bossAura)" />
      <g className="boss-body">
        <path d="M52 190 C 46 150, 60 118, 110 118 C 160 118, 174 150, 168 190 Z" fill="url(#bossBody)" />
        <path d="M54 176 C 30 178, 20 196, 30 208" stroke="#2E2418" strokeWidth="16" strokeLinecap="round" fill="none" />
        <path d="M166 176 C 190 178, 200 196, 190 208" stroke="#2E2418" strokeWidth="16" strokeLinecap="round" fill="none" />
        <ellipse cx="110" cy="86" rx="40" ry="36" fill="url(#bossBody)" />
        <path d="M78 70 L 60 60" stroke="#2E2418" strokeWidth="9" strokeLinecap="round" />
        <path d="M142 70 L 160 60" stroke="#2E2418" strokeWidth="9" strokeLinecap="round" />
        <Eyes dead={dead} cx1={96} cx2={124} cy={86} rx={11} ry={8} />
        <path d="M84 106 Q110 122 136 106" stroke="#2E2418" strokeWidth="6" fill="none" strokeLinecap="round" />
        <path d="M88 108 L 92 122 L 98 108 Z" fill="#EFEBFF" />
        <path d="M122 108 L 128 122 L 132 108 Z" fill="#EFEBFF" />
      </g>
    </svg>
  );
}

/** ٣. شبح الضباب — كائن أثيري بلا أرجل */
function GhostBoss({ dead }: { dead: boolean }) {
  return (
    <svg className="boss-svg" viewBox="0 0 220 220" role="img" aria-label="شبح الضباب">
      <BossDefs c1="#7FE3F0" c2="#2B7A96" c3="#0C2A38" horn="#D6F7FF" />
      <ellipse className="boss-aura" cx="110" cy="112" rx="92" ry="96" fill="url(#bossAura)" />
      <g className="boss-body">
        <path
          d="M110 34 C 74 34, 56 66, 56 104 C 56 140, 52 168, 42 194 C 66 184, 78 196, 96 186 C 106 202, 114 202, 124 186 C 142 196, 154 184, 178 194 C 168 168, 164 140, 164 104 C 164 66, 146 34, 110 34 Z"
          fill="url(#bossBody)"
          opacity="0.94"
        />
        <path d="M74 96 C 86 84, 134 84, 146 96 C 140 74, 80 74, 74 96 Z" fill="#0C2A38" opacity="0.55" />
        <Eyes dead={dead} cx1={94} cx2={126} cy={106} rx={14} ry={11} />
        <path d="M94 138 Q110 152 126 138 Q110 146 94 138 Z" fill="#0C2A38" />
      </g>
    </svg>
  );
}

/** ٤. تنين الجحيم — مجنّح بأنياب ونار */
function DragonBoss({ dead }: { dead: boolean }) {
  return (
    <svg className="boss-svg" viewBox="0 0 220 220" role="img" aria-label="تنين الجحيم">
      <BossDefs c1="#FF9A5A" c2="#B4301E" c3="#3A0D08" horn="#FFD9A0" />
      <ellipse className="boss-aura" cx="110" cy="120" rx="102" ry="94" fill="url(#bossAura)" />
      <g className="boss-body">
        <path className="boss-wing boss-wing-l" d="M84 108 C 50 88, 18 90, 2 116 C 28 118, 42 138, 50 160 C 60 138, 76 122, 84 124 Z" fill="url(#bossBody)" />
        <path className="boss-wing boss-wing-r" d="M136 108 C 170 88, 202 90, 218 116 C 192 118, 178 138, 170 160 C 160 138, 144 122, 136 124 Z" fill="url(#bossBody)" />
        <path d="M110 190 C 140 196, 156 210, 152 218" stroke="#3A0D08" strokeWidth="7" strokeLinecap="round" fill="none" />
        <ellipse cx="110" cy="150" rx="42" ry="42" fill="url(#bossBody)" />
        <ellipse cx="110" cy="100" rx="46" ry="44" fill="url(#bossBody)" />
        <path className="boss-horn" d="M78 66 C 60 50, 52 30, 58 10 C 68 32, 80 46, 92 60 Z" fill="url(#bossHorn)" />
        <path className="boss-horn" d="M142 66 C 160 50, 168 30, 162 10 C 152 32, 140 46, 128 60 Z" fill="url(#bossHorn)" />
        <path d="M126 108 C 150 106, 176 116, 190 132 L 150 134 Z" fill="url(#bossBody)" />
        <Eyes dead={dead} cx1={92} cx2={124} cy={98} rx={12} ry={9} rotate={14} />
        <path d="M82 122 Q110 146 138 122" stroke="#3A0D08" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path d="M90 126 L 94 140 L 100 126 Z" fill="#FFE9C9" />
        <path d="M120 126 L 126 140 L 130 126 Z" fill="#FFE9C9" />
      </g>
    </svg>
  );
}

/** ٥. ملك الشياطين — زعيم الزعماء بتاجه الذهبي */
function KingBoss({ dead }: { dead: boolean }) {
  return (
    <svg className="boss-svg" viewBox="0 0 220 220" role="img" aria-label="ملك الشياطين">
      <BossDefs c1="#8A7BFF" c2="#3A2F7A" c3="#140F2E" horn="#FFE08A" />
      <ellipse className="boss-aura" cx="110" cy="118" rx="102" ry="96" fill="url(#bossAura)" />
      <g className="boss-body">
        <path className="boss-wing boss-wing-l" d="M84 104 C 52 84, 20 86, 4 112 C 30 114, 44 134, 52 156 C 62 134, 78 118, 84 120 Z" fill="url(#bossBody)" />
        <path className="boss-wing boss-wing-r" d="M136 104 C 168 84, 200 86, 216 112 C 190 114, 176 134, 168 156 C 158 134, 142 118, 136 120 Z" fill="url(#bossBody)" />
        <path d="M110 186 C 138 192, 154 206, 150 218" stroke="#140F2E" strokeWidth="6" strokeLinecap="round" fill="none" />
        <ellipse cx="110" cy="152" rx="46" ry="44" fill="url(#bossBody)" />
        <path className="boss-horn" d="M82 66 C 62 50, 52 28, 58 6 C 70 30, 84 46, 96 60 Z" fill="url(#bossHorn)" />
        <path className="boss-horn" d="M138 66 C 158 50, 168 28, 162 6 C 150 30, 136 46, 124 60 Z" fill="url(#bossHorn)" />
        <ellipse cx="110" cy="102" rx="46" ry="46" fill="url(#bossBody)" />
        <path d="M78 84 L 104 94" stroke="#0B0820" strokeWidth="8" strokeLinecap="round" />
        <path d="M142 84 L 116 94" stroke="#0B0820" strokeWidth="8" strokeLinecap="round" />
        <Eyes dead={dead} cx1={94} cx2={126} cy={102} rx={11} ry={8} rotate={16} />
        <path d="M86 128 Q110 150 134 128" stroke="#0B0820" strokeWidth="5" fill="none" strokeLinecap="round" />
        <path d="M92 131 L 97 144 L 102 131 Z" fill="#EFEBFF" />
        <path d="M118 131 L 123 144 L 128 131 Z" fill="#EFEBFF" />
        {/* التاج الذهبي */}
        <path d="M80 62 L 88 40 L 98 56 L 110 34 L 122 56 L 132 40 L 140 62 Z" fill="#FFD24A" stroke="#B8791A" strokeWidth="2" />
      </g>
    </svg>
  );
}

const BOSS_RENDERERS: Record<BossKind, (p: { dead: boolean }) => ReactNode> = {
  imp: ImpBoss,
  ogre: OgreBoss,
  ghost: GhostBoss,
  dragon: DragonBoss,
  king: KingBoss,
};

/** يعرض زعيم السلسلة المطلوب بتأثيراته الحالية */
export function BossAvatar({ boss, fx, fxKey = 0 }: { boss: BossInfo; fx: BossFx; fxKey?: number }) {
  const Renderer = BOSS_RENDERERS[boss.kind];
  return (
    <BossStage fx={fx} fxKey={fxKey}>
      <Renderer dead={fx === 'dying'} />
    </BossStage>
  );
}

