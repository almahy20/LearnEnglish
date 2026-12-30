import { useId } from 'react';
import { Flame } from 'lucide-react';
import { toArabicDigits } from '@/lib/srs';
import type { RoomMember } from '@/types';

interface PodiumCharactersProps {
  members: RoomMember[];
  currentUserId?: string;
}

type Rank = 1 | 2 | 3;

/** ألوان الشخصية لكل مركز — بشرطة، شعر، قميص، خلفية، توهّج */
const CHAR: Record<
  Rank,
  { skin: [string, string]; hair: string; hairDark: string; shirt: [string, string]; bg: [string, string] }
> = {
  1: { skin: ['#F7D3A9', '#D69A63'], hair: '#2A2118', hairDark: '#150E08', shirt: ['#8B7CF6', '#5B4BE0'], bg: ['#FDE68A', '#F59E0B'] },
  2: { skin: ['#F3CBA2', '#CE9663'], hair: '#3A2A1E', hairDark: '#241811', shirt: ['#AEB8C6', '#64748B'], bg: ['#E8EDF3', '#94A3B8'] },
  3: { skin: ['#EFC49B', '#C88A5A'], hair: '#4A3527', hairDark: '#2C1F16', shirt: ['#F3BE7C', '#D98324'], bg: ['#FCD9A6', '#D98324'] },
};

/** ألوان إطار وشارة كل مركز */
const RANK_STYLE: Record<Rank, { border: string; glow: string; badge: string; ringShadow: string }> = {
  1: { border: '#F59E0B', glow: 'bg-amber-400/40', badge: 'from-amber-300 to-amber-500', ringShadow: '0 0 26px rgba(245, 158, 11, 0.55)' },
  2: { border: '#CBD5E1', glow: 'bg-slate-300/30', badge: 'from-slate-200 to-slate-400', ringShadow: '0 0 18px rgba(148, 163, 184, 0.5)' },
  3: { border: '#C2783A', glow: 'bg-amber-600/30', badge: 'from-amber-500 to-amber-700', ringShadow: '0 0 18px rgba(194, 120, 58, 0.5)' },
};

const RANK_HEIGHT: Record<Rank, string> = { 1: 'h-16', 2: 'h-11', 3: 'h-8' };

const RANK_BAR_TONE: Record<Rank, string> = {
  1: 'hero-gradient text-white',
  2: 'bg-slate-400/25 text-slate-600 dark:text-slate-300',
  3: 'bg-amber-600/25 text-amber-700 dark:text-amber-300',
};

/**
 * شخصية كاملة مرسومة بالكود (SVG) بإحساس ثلاثي الأبعاد:
 * تدرّجات جلدية + إضاءة، عيون ترمش، جسم بوب خفيف، وتفاعل عند المرور.
 * المتصدّر (الأول) يتفرّد بتاج ذهبي وعباءة وشرارات متلألئة.
 */
function CodeAvatar({ rank, name }: { rank: Rank; name: string }) {
  const uid = useId().replace(/[:]/g, '');
  const c = CHAR[rank];
  const isChamp = rank === 1;

  return (
    <div className="char-3d h-full w-full" role="img" aria-label={name}>
      <svg viewBox="0 0 100 100" className="h-full w-full">
        <defs>
          <radialGradient id={`skin-${uid}`} cx="42%" cy="32%" r="74%">
            <stop offset="0%" stopColor={c.skin[0]} />
            <stop offset="100%" stopColor={c.skin[1]} />
          </radialGradient>
          <linearGradient id={`shirt-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.shirt[0]} />
            <stop offset="100%" stopColor={c.shirt[1]} />
          </linearGradient>
          <radialGradient id={`bg-${uid}`} cx="50%" cy="32%" r="80%">
            <stop offset="0%" stopColor={c.bg[0]} />
            <stop offset="100%" stopColor={c.bg[1]} />
          </radialGradient>
          <linearGradient id={`hair-${uid}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={c.hair} />
            <stop offset="100%" stopColor={c.hairDark} />
          </linearGradient>
          {isChamp && (
            <linearGradient id={`crown-${uid}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFF4BE" />
              <stop offset="45%" stopColor="#FFD166" />
              <stop offset="100%" stopColor="#E8A200" />
            </linearGradient>
          )}
        </defs>

        {/* الخلفية الدائرية */}
        <circle cx="50" cy="50" r="49" fill={`url(#bg-${uid})`} />
        <ellipse cx="50" cy="28" rx="34" ry="19" fill="rgba(255,255,255,0.22)" />
        <circle cx="50" cy="50" r="48.5" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="1.4" />

        <g className="char-bob">
          {/* عباءة المتصدّر */}
          {isChamp && <path d="M13 100 C13 74 26 64 50 64 C74 64 87 74 87 100 Z" fill="#B45309" opacity="0.85" />}

          {/* الجسد */}
          <path d="M16 100 C16 78 29 68 50 68 C71 68 84 78 84 100 Z" fill={`url(#shirt-${uid})`} />
          <path d="M42 69 L50 80 L58 69" fill="none" stroke="rgba(0,0,0,0.16)" strokeWidth="2" strokeLinecap="round" />
          {isChamp && <circle cx="50" cy="91" r="4.4" fill="#FFD166" stroke="#E8A200" strokeWidth="1" />}

          {/* الرقبة */}
          <rect x="44" y="57" width="12" height="13" rx="5.5" fill={c.skin[1]} />

          {/* الأذنان */}
          <circle cx="28.5" cy="45" r="5" fill={`url(#skin-${uid})`} />
          <circle cx="71.5" cy="45" r="5" fill={`url(#skin-${uid})`} />

          {/* الرأس */}
          <ellipse cx="50" cy="43" rx="21.5" ry="23" fill={`url(#skin-${uid})`} />
          <ellipse cx="39.5" cy="35.5" rx="7" ry="9" fill="rgba(255,255,255,0.22)" />

          {/* شعر حسب المركز */}
          <path d="M29 42 C26 22 74 22 71 42 C70 33 63 28 50 28 C37 28 30 33 29 42 Z" fill={`url(#hair-${uid})`} />
          {rank === 2 && (
            <>
              <circle cx="50" cy="18.5" r="9" fill={`url(#hair-${uid})`} />
              <path d="M26.5 42 C24 57 26 66 30.5 70 C28 59 28 49 30.5 43 Z" fill={c.hairDark} />
              <path d="M73.5 42 C76 57 74 66 69.5 70 C72 59 72 49 69.5 43 Z" fill={c.hairDark} />
            </>
          )}
          {rank === 3 && (
            <>
              <circle cx="33" cy="31" r="6" fill={`url(#hair-${uid})`} />
              <circle cx="50" cy="26" r="7" fill={`url(#hair-${uid})`} />
              <circle cx="67" cy="31" r="6" fill={`url(#hair-${uid})`} />
            </>
          )}

          {/* العيون (مع رمشة) */}
          <g className="char-blink">
            <ellipse cx="42" cy="44" rx="3" ry="3.6" fill="#2B2118" />
            <ellipse cx="58" cy="44" rx="3" ry="3.6" fill="#2B2118" />
            <circle cx="43" cy="42.8" r="1" fill="#fff" opacity="0.9" />
            <circle cx="59" cy="42.8" r="1" fill="#fff" opacity="0.9" />
          </g>
          <path d="M38 38.4 Q42 36.4 45.5 38" fill="none" stroke={c.hairDark} strokeWidth="1.6" strokeLinecap="round" />
          <path d="M54.5 38 Q58 36.4 62 38.4" fill="none" stroke={c.hairDark} strokeWidth="1.6" strokeLinecap="round" />

          {/* الفم والخدود */}
          <path d="M43 51.5 Q50 58 57 51.5" fill="none" stroke="#8A4B2A" strokeWidth="2" strokeLinecap="round" />
          <circle cx="34" cy="49.5" r="4" fill="#FF9AA2" opacity="0.33" />
          <circle cx="66" cy="49.5" r="4" fill="#FF9AA2" opacity="0.33" />

          {/* نظارة المركز الثالث */}
          {rank === 3 && (
            <g fill="none" stroke="#3B3B3B" strokeWidth="1.6">
              <circle cx="42" cy="44" r="6.2" fill="rgba(255,255,255,0.18)" />
              <circle cx="58" cy="44" r="6.2" fill="rgba(255,255,255,0.18)" />
              <path d="M48.2 44 h3.6" />
              <path d="M35.8 43 L31 41.6" />
              <path d="M64.2 43 L69 41.6" />
            </g>
          )}

          {/* تاج المتصدّر */}
          {isChamp && (
            <g className="char-crown-shine">
              <path
                d="M36 24.5 L40 14 L45.5 20 L50 9.5 L54.5 20 L60 14 L64 24.5 Z"
                fill={`url(#crown-${uid})`}
                stroke="#B8860B"
                strokeWidth="1"
                strokeLinejoin="round"
              />
              <circle cx="50" cy="12" r="1.6" fill="#FFF8D6" />
              <circle cx="40" cy="15.5" r="1.2" fill="#FFF8D6" />
              <circle cx="60" cy="15.5" r="1.2" fill="#FFF8D6" />
            </g>
          )}
        </g>

        {/* شرارات المتصدّر */}
        {isChamp && (
          <>
            <path className="char-twinkle" d="M21 29 l1.4 3 3 1.4 -3 1.4 -1.4 3 -1.4 -3 -3 -1.4 3 -1.4 z" fill="#FFF3C4" />
            <path className="char-twinkle" style={{ animationDelay: '0.6s' }} d="M81 25 l1.1 2.4 2.4 1.1 -2.4 1.1 -1.1 2.4 -1.1 -2.4 -2.4 -1.1 2.4 -1.1 z" fill="#FFF3C4" />
            <path className="char-twinkle" style={{ animationDelay: '1.1s' }} d="M75 68 l0.9 2 2 0.9 -2 0.9 -0.9 2 -0.9 -2 -2 -0.9 2 -0.9 z" fill="#FFF3C4" />
          </>
        )}
      </svg>
    </div>
  );
}

/** إطار شخصية دائرية بإطار متوهّج وبادج المركز + هالة للأول */
function AvatarPhoto({ rank, name }: { rank: Rank; name: string }) {
  const size = rank === 1 ? 96 : 68;
  const style = RANK_STYLE[rank];

  return (
    <div className="relative" style={{ width: size, height: size }}>
      {/* هالة نبض — للمركز الأول فقط */}
      {rank === 1 && <span className={`podium-champion-glow absolute -inset-2 rounded-full blur-md ${style.glow}`} />}

      <div
        className="relative h-full w-full overflow-hidden rounded-full bg-[var(--surface-2)]"
        style={{ border: `3px solid ${style.border}`, boxShadow: style.ringShadow }}
      >
        <CodeAvatar rank={rank} name={name} />
        {/* لمعان يمرّ على الإطار */}
        <span className="podium-ring-shine pointer-events-none absolute inset-0 rounded-full" />
      </div>

      {/* بادج المركز */}
      <span
        className={`absolute -bottom-0.5 -left-0.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br ${style.badge} text-[11px] font-extrabold text-white shadow-md`}
        style={{ border: '2px solid var(--surface)' }}
      >
        {toArabicDigits(rank)}
      </span>
    </div>
  );
}

/** عمود واحد في منصة الصدارة (شخصية + اسم + نقاط + مسطبة) */
function PodiumSlot({
  rank,
  member,
  currentUserId,
  delay,
}: {
  rank: Rank;
  member?: RoomMember;
  currentUserId?: string;
  delay: number;
}) {
  const isChampion = rank === 1;

  if (!member) {
    return (
      <div className="animate-podium-rise flex flex-col items-center" style={{ animationDelay: `${delay}ms` }}>
        <div
          className={`flex w-full items-center justify-center rounded-t-2xl bg-[var(--surface-2)]/70 text-[10px] font-semibold text-[var(--text-subtle)] ${RANK_HEIGHT[rank]}`}
        >
          بانتظار {toArabicDigits(rank)}
        </div>
      </div>
    );
  }

  return (
    <div className="animate-podium-rise flex flex-col items-center" style={{ animationDelay: `${delay}ms` }}>
      <div className={isChampion ? 'animate-float-slow' : ''}>
        <AvatarPhoto rank={rank} name={member.display_name} />
      </div>

      <div
        className={`mt-2.5 truncate ${
          isChampion ? 'text-sm font-extrabold text-[var(--brand)]' : 'text-xs font-bold text-[var(--text)]'
        }`}
        style={{ maxWidth: isChampion ? 116 : 96 }}
      >
        {member.user_id === currentUserId ? (isChampion ? 'أنت 👑' : 'أنت') : member.display_name}
      </div>

      <div
        className={`mt-0.5 flex items-center gap-1 ${
          isChampion ? 'text-xs font-extrabold text-[var(--text)]' : 'text-[11px] font-bold text-[var(--text-muted)]'
        }`}
      >
        <span>
          {toArabicDigits(member.competition_points)} {isChampion ? 'نقطة' : 'ن'}
        </span>
        {member.streak_days > 0 && (
          <span className="inline-flex items-center text-[var(--amber)]">
            <Flame className={isChampion ? 'h-3.5 w-3.5' : 'h-3 w-3'} />
            {toArabicDigits(member.streak_days)}
          </span>
        )}
      </div>

      <div
        className={`animate-podium-bar mt-2 flex w-full items-center justify-center rounded-t-2xl text-xs font-extrabold ${RANK_HEIGHT[rank]} ${RANK_BAR_TONE[rank]}`}
        style={{ animationDelay: `${delay + 160}ms` }}
      >
        {isChampion ? 'الأول' : toArabicDigits(rank)}
      </div>
    </div>
  );
}

export function PodiumCharacters({ members, currentUserId }: PodiumCharactersProps) {
  const sorted = [...members].sort(
    (a, b) => b.competition_points - a.competition_points || b.streak_days - a.streak_days
  );
  const first = sorted[0];
  const second = sorted[1];
  const third = sorted[2];

  if (!first) return null;

  return (
    <div className="relative overflow-hidden rounded-2xl border border-[var(--border)] bg-gradient-to-b from-[var(--brand-soft)] via-[var(--surface-soft)] to-[var(--surface)] px-3 pt-6 pb-0">
      <div className="mb-3 flex items-center justify-between px-2">
        <span className="text-xs font-extrabold text-[var(--brand)]">منصة الصدارة</span>
        <span className="text-[11px] font-semibold text-[var(--text-muted)]">
          الترتيب يتحدّث مباشرة مع كل تدريب ومسابقة
        </span>
      </div>

      {/* ترتيب بصري (RTL-friendly): #3 يسار · #1 الأكبر في الوسط · #2 يمين */}
      <div className="grid grid-cols-3 items-end gap-2 pt-7" dir="ltr">
        <PodiumSlot rank={3} member={third} currentUserId={currentUserId} delay={180} />
        <PodiumSlot rank={1} member={first} currentUserId={currentUserId} delay={0} />
        <PodiumSlot rank={2} member={second} currentUserId={currentUserId} delay={90} />
      </div>
    </div>
  );
}
