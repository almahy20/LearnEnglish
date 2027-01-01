import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Flame, Heart, RotateCcw, Star, Timer, Trophy } from 'lucide-react';
import { toArabicDigits } from '@/lib/srs';
import { emitCelebration } from '@/lib/celebrate';
import { sfx, startMusic, stopMusic, type SfxKind, type TrackKey } from '@/lib/gameAudio';

/* ── موسيقى خلفية خاصة بكل لعبة (تُشغَّل عند الدخول وتُوقف عند الخروج) ───────── */
export function useGameMusic(track: TrackKey): void {
  useEffect(() => {
    startMusic(track);
    return () => stopMusic();
  }, [track]);
}

/* ── نظام المستويات (Campaign) — كل لعبة تمرّ بعدّة مستويات تتزايد صعوبتها ───── */
export const MAX_LEVEL = 5;

export interface Campaign {
  level: number;
  maxLevel: number;
  isLast: boolean;
  /** ينتقل للمستوى التالي (لا يتجاوز الحد الأقصى) */
  advance: () => void;
  reset: () => void;
}

export function useCampaign(maxLevel = MAX_LEVEL): Campaign {
  const [level, setLevel] = useState(1);
  const advance = useCallback(() => setLevel((l) => Math.min(maxLevel, l + 1)), [maxLevel]);
  const reset = useCallback(() => setLevel(1), []);
  return { level, maxLevel, isLast: level >= maxLevel, advance, reset };
}

/** عدد الجولات في كل مستوى قبل الانتقال للمستوى الأصعب */
export const ROUNDS_PER_LEVEL = 5;

/** الوقت المسموح لكل سؤال حسب المستوى (٠ = بدون عدّاد) — يقل كل ما المستوى يعلى */
export function questionTime(level: number): number {
  return level <= 1 ? 0 : Math.max(6, 15 - level * 2);
}

/* ── تدفّق المستويات: إتمام محتوى المستوى ← غلاف ترقية ← المستوى التالي ──────── */
export interface LevelFlow {
  level: number;
  maxLevel: number;
  isLast: boolean;
  /** يُعرض غلاف الترقية أثناء الانتقال للمستوى الأصعب */
  levelUp: boolean;
  /** اكتملت كل المستويات — تظهر شاشة النتيجة النهائية */
  finished: boolean;
  /** يُنادى عند إتمام محتوى المستوى الحالي */
  completeLevel: () => void;
  /** إعادة اللعبة من المستوى الأول */
  replay: () => void;
}

export function useLevelFlow(maxLevel = MAX_LEVEL, holdMs = 1600): LevelFlow {
  const campaign = useCampaign(maxLevel);
  const [levelUp, setLevelUp] = useState(false);
  const [finished, setFinished] = useState(false);
  const timerRef = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    },
    []
  );

  const completeLevel = useCallback(() => {
    if (campaign.isLast) {
      setFinished(true);
      return;
    }
    sfx('levelUp');
    setLevelUp(true);
    timerRef.current = window.setTimeout(() => {
      setLevelUp(false);
      campaign.advance();
    }, holdMs);
  }, [campaign, holdMs]);

  const replay = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    campaign.reset();
    setLevelUp(false);
    setFinished(false);
  }, [campaign]);

  return {
    level: campaign.level,
    maxLevel: campaign.maxLevel,
    isLast: campaign.isLast,
    levelUp,
    finished,
    completeLevel,
    replay,
  };
}

/** شارة صغيرة تُظهر رقم المستوى الحالي وعدده الكلي */
export function LevelBadge({ level, maxLevel = MAX_LEVEL }: { level: number; maxLevel?: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-soft)] px-2.5 py-1.5 text-xs font-extrabold text-[var(--brand)]">
      <Star className="h-3 w-3 fill-current" />
      مستوى {toArabicDigits(level)}/{toArabicDigits(maxLevel)}
    </span>
  );
}

/** غلاف يظهر لحظياً عند إتمام المستوى قبل الانتقال للمستوى الأصعب */
export function LevelUpOverlay({ level, maxLevel = MAX_LEVEL }: { level: number; maxLevel?: number }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-6 backdrop-blur-sm" role="alert">
      <div className="card-le animate-pop-in px-8 py-6 text-center">
        <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-[var(--amber-soft)] text-[var(--amber)]">
          <Trophy className="h-7 w-7" />
        </span>
        <h3 className="mt-3 text-xl font-extrabold text-[var(--text)]">
          خلّصت المستوى {toArabicDigits(Math.max(1, level - 1))}!
        </h3>
        <p className="mt-1 text-sm font-bold text-[var(--brand)]">
          المستوى {toArabicDigits(level)} من {toArabicDigits(maxLevel)} — التحدّي بيزيد
        </p>
      </div>
    </div>
  );
}

/* ── جلسة اللعبة: نقاط + سلسلة (Combo) + مكافآت + دقة ───────────────────────── */
export interface GameSession {
  score: number;
  streak: number;
  bestStreak: number;
  answered: number;
  correct: number;
  accuracy: number;
  lastGain: number;
  gainToken: number;
  /** سجّل إجابة؛ النقاط تتضاعف مع الكومبو. `sound` لتخصيص صوت الإجابة (مثل ضرب الزعيم) */
  register: (correct: boolean, points?: number, sound?: SfxKind) => void;
}

export function useSession(): GameSession {
  const [score, setScore] = useState(0);
  const [streak, setStreak] = useState(0);
  const [bestStreak, setBestStreak] = useState(0);
  const [answered, setAnswered] = useState(0);
  const [correct, setCorrect] = useState(0);
  const [lastGain, setLastGain] = useState(0);
  const [gainToken, setGainToken] = useState(0);
  const streakRef = useRef(0);

  const register = useCallback((ok: boolean, points = 10, sound?: SfxKind) => {
    sfx(sound ?? (ok ? 'correct' : 'wrong'));
    setAnswered((a) => a + 1);
    if (ok) {
      streakRef.current += 1;
      const ns = streakRef.current;
      const gain = points + Math.floor(ns / 3) * 5;
      setStreak(ns);
      setBestStreak((b) => Math.max(b, ns));
      setCorrect((c) => c + 1);
      setScore((s) => s + gain);
      setLastGain(gain);
      setGainToken((t) => t + 1);
      if (ns > 0 && ns % 5 === 0) sfx('combo');
    } else {
      streakRef.current = 0;
      setStreak(0);
    }
  }, []);

  return {
    score,
    streak,
    bestStreak,
    answered,
    correct,
    accuracy: answered ? Math.round((correct / answered) * 100) : 0,
    lastGain,
    gainToken,
    register,
  };
}

/* ── كشف الإجابة (صح/غلط) مع تأخير قبل الانتقال ────────────────────────────── */
export interface RevealState {
  key: string | number;
  ok: boolean;
}

export function useReveal(delay = 720) {
  const [state, setState] = useState<RevealState | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
  }, []);

  const reveal = useCallback(
    (key: string | number, ok: boolean, after?: () => void) => {
      setState({ key, ok });
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        setState(null);
        after?.();
      }, delay);
    },
    [delay]
  );

  const stateFor = useCallback(
    (key: string | number): ChoiceState => {
      if (!state) return 'idle';
      if (state.key === key) return state.ok ? 'correct' : 'wrong';
      return 'dim';
    },
    [state]
  );

  return { revealState: state, reveal, stateFor };
}

/* ── شريط علوي موحّد ───────────────────────────────────────────────────────── */
export function GameTopBar({ title, right, onBack }: { title: string; right?: ReactNode; onBack: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={onBack}
        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] transition-transform active:scale-95"
        aria-label="رجوع"
      >
        <ArrowRight className="h-5 w-5" />
      </button>
      <h2 className="truncate text-lg font-extrabold text-[var(--text)]">{title}</h2>
      <span className="min-w-[3rem] text-left text-xs font-extrabold text-[var(--brand)]">{right}</span>
    </div>
  );
}

/* ── شريط الحالة: نقاط + كومبو + قلوب + مؤقّت ─────────────────────────────── */
export function GameHud({
  session,
  lives,
  maxLives = 3,
  timer,
  timerTotal = 0,
  progress,
  level,
  maxLevel = MAX_LEVEL,
}: {
  session: GameSession;
  lives?: number;
  maxLives?: number;
  timer?: number;
  timerTotal?: number;
  progress?: number;
  level?: number;
  maxLevel?: number;
}) {
  const [flashGain, setFlashGain] = useState(false);
  useEffect(() => {
    if (session.gainToken === 0) return;
    setFlashGain(true);
    const t = window.setTimeout(() => setFlashGain(false), 800);
    return () => window.clearTimeout(t);
  }, [session.gainToken]);

  const lowTime = timer != null && timerTotal > 0 && timer <= Math.max(3, timerTotal * 0.25);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="relative flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-soft)] px-3 py-1.5 text-xs font-extrabold text-[var(--brand)]">
            <Trophy className="h-3.5 w-3.5" />
            {toArabicDigits(session.score)}
          </span>
          {level != null && <LevelBadge level={level} maxLevel={maxLevel} />}
          {session.streak > 1 && (
            <span key={session.streak} className="animate-combo inline-flex items-center gap-1 rounded-full bg-[var(--amber-soft)] px-2.5 py-1.5 text-xs font-extrabold text-[var(--amber)]">
              <Flame className="h-3.5 w-3.5 fill-current" />
              {toArabicDigits(session.streak)}x
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {lives != null && (
            <span className="flex items-center gap-1">
              {Array.from({ length: maxLives }).map((_, i) => (
                <Heart
                  key={i}
                  className={`h-4 w-4 ${i < lives ? 'fill-rose-500 text-rose-500' : 'text-[var(--border)]'}`}
                />
              ))}
            </span>
          )}
          {timer != null && (
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1.5 text-xs font-extrabold ${
                lowTime ? 'animate-timer-pulse bg-[var(--rose-soft)] text-[var(--rose)]' : 'bg-[var(--sky-soft)] text-[var(--sky)]'
              }`}
            >
              <Timer className="h-3.5 w-3.5" />
              {toArabicDigits(Math.max(0, Math.ceil(timer)))}
            </span>
          )}
        </div>

        {flashGain && (
          <span
            key={session.gainToken}
            className="animate-damage pointer-events-none absolute -top-1 right-1/2 translate-x-1/2 text-sm font-extrabold text-[var(--mint)]"
          >
            +{toArabicDigits(session.lastGain)}
          </span>
        )}
      </div>

      {progress != null && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
          <div
            className="h-full rounded-full bg-[var(--brand)] transition-all duration-300"
            style={{ width: `${Math.min(100, Math.max(0, progress))}%` }}
          />
        </div>
      )}
    </div>
  );
}

/* ── زر اختيار بحالة (صح/غلط/خافت) ─────────────────────────────────────────── */
export type ChoiceState = 'idle' | 'correct' | 'wrong' | 'dim';

export function ChoiceButton({
  children,
  state = 'idle',
  onClick,
  disabled,
  dir,
  className = '',
}: {
  children: ReactNode;
  state?: ChoiceState;
  onClick?: () => void;
  disabled?: boolean;
  dir?: 'ltr' | 'rtl';
  className?: string;
}) {
  const styles: Record<ChoiceState, string> = {
    idle: 'border-[var(--border)] bg-[var(--surface-soft)] text-[var(--text)] hover:border-[var(--brand)]',
    correct: 'border-[var(--mint)] bg-[var(--mint-soft)] text-[var(--mint)]',
    wrong: 'animate-shake border-[var(--rose)] bg-[var(--rose-soft)] text-[var(--rose)]',
    dim: 'border-[var(--border)] bg-[var(--surface-soft)] text-[var(--text-subtle)] opacity-55',
  };
  return (
    <button
      type="button"
      dir={dir}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-xl border px-4 py-3.5 text-sm font-extrabold transition-all duration-150 active:scale-[0.98] disabled:cursor-default ${styles[state]} ${className}`}
    >
      {children}
    </button>
  );
}

/* ── شاشة النتيجة الاحترافية ──────────────────────────────────────────────── */
export function ResultScreen({
  title,
  subtitle,
  stats,
  stars,
  outcome = 'win',
  onReplay,
  onBack,
  replayLabel = 'العب تاني',
}: {
  title: string;
  subtitle?: string;
  stats: Array<{ label: string; value: string }>;
  stars?: number;
  /** نغمة النهاية: فوز (افتراضي) أو خسارة */
  outcome?: 'win' | 'lose';
  onReplay?: () => void;
  onBack: () => void;
  replayLabel?: string;
}) {
  useEffect(() => {
    if (outcome === 'lose') {
      sfx('lose');
      return;
    }
    sfx('win');
    if (stars != null && stars >= 2) emitCelebration('confetti');
  }, [stars, outcome]);

  return (
    <div className="card-le animate-pop-in p-6 text-center">
      {stars != null && (
        <div className="flex items-center justify-center gap-1.5">
          {[0, 1, 2].map((i) => (
            <Star
              key={i}
              className={`h-8 w-8 ${
                i < stars ? 'animate-pop-out fill-amber-400 text-amber-400' : 'text-[var(--border)]'
              }`}
              style={{ animationDelay: `${i * 0.12}s` }}
            />
          ))}
        </div>
      )}

      <h3 className="mt-3 text-2xl font-extrabold text-[var(--text)]">{title}</h3>
      {subtitle && <p className="mt-1 text-sm font-semibold text-[var(--text-muted)]">{subtitle}</p>}

      <div className="mt-5 grid grid-cols-3 gap-2.5">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl bg-[var(--surface-2)] px-2 py-3">
            <div className="text-lg font-extrabold text-[var(--brand)]">{s.value}</div>
            <div className="mt-0.5 text-[11px] font-bold text-[var(--text-muted)]">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="mt-6 flex flex-col gap-2.5">
        {onReplay && (
          <button type="button" onClick={onReplay} className="btn-brand inline-flex items-center justify-center gap-2 py-3.5 text-sm">
            <RotateCcw className="h-4 w-4" />
            {replayLabel}
          </button>
        )}
        <button
          type="button"
          onClick={onBack}
          className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] py-3 text-sm font-extrabold text-[var(--text-muted)] hover:text-[var(--text)]"
        >
          رجوع للألعاب
        </button>
      </div>
    </div>
  );
}

/* ── عدّاد تنازلي للسؤال ───────────────────────────────────────────────────── */
export function useCountdown(
  seconds: number,
  active: boolean,
  onExpire: () => void,
  /** عند تغيّر هذه القيمة (مثلاً رقم السؤال) يُعاد العدّاد من البداية */
  resetKey?: string | number
) {
  const [remaining, setRemaining] = useState(seconds);
  const cbRef = useRef(onExpire);
  cbRef.current = onExpire;

  useEffect(() => {
    if (!active) return;
    setRemaining(seconds);
    const started = Date.now();
    const interval = window.setInterval(() => {
      const left = seconds - (Date.now() - started) / 1000;
      if (left <= 0) {
        setRemaining(0);
        window.clearInterval(interval);
        cbRef.current();
      } else {
        setRemaining(left);
      }
    }, 100);
    return () => window.clearInterval(interval);
  }, [seconds, active, resetKey]);

  return remaining;
}
