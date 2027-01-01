import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  Brain,
  CheckCircle2,
  Gamepad2,
  Grid2x2,
  Headphones,
  Layers,
  ListOrdered,
  Mic,
  Play,
  Shield,
  Sparkles,
  TextCursorInput,
  Volume2,
  Zap,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { loadBookLessons, loadBusuu, loadTitles, loadUnitContent, loadUnitSentences, loadZeroImages } from '@/lib/dataLoader';
import {
  extractAllBookWords,
  extractBookQuizItems,
  extractBookSentenceGroups,
  extractBusuuQuizItems,
  extractBusuuSentenceGroups,
  extractBusuuWords,
  formatPlatformSentenceGroups,
  isBookMode,
  isBusuuMode,
  type GrammarQuizItem,
} from '@/lib/contentFilter';
import { PageHeader, SectionTitle } from '@/components/ui/PageHeader';
import { speakEnglish } from '@/lib/audio';
import { sfx } from '@/lib/gameAudio';
import { shuffle, toArabicDigits } from '@/lib/srs';
import {
  ChoiceButton,
  GameHud,
  GameTopBar,
  ResultScreen,
  useCountdown,
  useGameMusic,
  useReveal,
  useSession,
} from '@/components/games/GameKit';
import { BossEmbers, BossHealthBar, DemonBoss, type BossFx } from '@/components/games/BossArena';
import type { BookLesson, BusuuData, UnitSentence, WordItem, WorkMode, ZeroImgData } from '@/types';

type GameKey = 'match' | 'rain' | 'boss' | 'pairs' | 'missing' | 'gq' | 'listen' | 'ord' | 'ss' | 'sg';

const WORD_GAMES: Array<{ key: GameKey; title: string; desc: string; icon: typeof Grid2x2; tone: string }> = [
  { key: 'match', title: 'طابِق الكلمات', desc: 'وصّل ٤ كلمات إنجليزية بمعانيها العربية بسرعة', icon: Grid2x2, tone: 'bg-[var(--brand-soft)] text-[var(--brand)]' },
  { key: 'rain', title: 'الكلمات المتساقطة', desc: 'اختر المعنى الصحيح قبل ما الكلمة توصل لأسفل الشاشة', icon: ArrowDown, tone: 'bg-[var(--sky-soft)] text-[var(--sky)]' },
  { key: 'boss', title: 'معركة الزعيم', desc: '٨ ضربات تُسقط الزعيم و٣ قلوب ليك — كل إجابة خطأ تفقدك قلب', icon: Shield, tone: 'bg-[var(--rose-soft)] text-[var(--rose)]' },
  { key: 'pairs', title: 'صيّاد الأزواج', desc: 'كروت مقلوبة — افتكر أماكنها واجمع ٤ أزواج', icon: Layers, tone: 'bg-[var(--mint-soft)] text-[var(--mint)]' },
  { key: 'missing', title: 'الحرف الناقص', desc: 'أكمل الحرف الناقص في الكلمة', icon: Zap, tone: 'bg-[var(--amber-soft)] text-[var(--amber)]' },
];

const SKILL_GAMES: Array<{ key: GameKey; title: string; desc: string; icon: typeof Headphones; tone: string }> = [
  { key: 'gq', title: 'القواعد بسرعة', desc: 'أسئلة قواعد من دروسك المكتملة — ١٢ ثانية لكل سؤال', icon: Brain, tone: 'bg-[var(--brand-soft)] text-[var(--brand)]' },
  { key: 'listen', title: 'اسمع واختر', desc: 'تسمع الكلمة وتختار شكلها المكتوب الصحيح', icon: Headphones, tone: 'bg-[var(--sky-soft)] text-[var(--sky)]' },
  { key: 'ord', title: 'رتّب الجملة', desc: 'كلمات مبعثرة — رتّبها لتكوّن جملة صحيحة', icon: ListOrdered, tone: 'bg-[var(--mint-soft)] text-[var(--mint)]' },
  { key: 'ss', title: 'الأصوات المتشابهة', desc: 'كلمات متقاربة في النطق — ميّز الشكل الصح', icon: Mic, tone: 'bg-[var(--rose-soft)] text-[var(--rose)]' },
  { key: 'sg', title: 'الجملة الناقصة', desc: 'اختر الكلمة الصحيحة لإكمال الفراغ في الجملة', icon: TextCursorInput, tone: 'bg-[var(--amber-soft)] text-[var(--amber)]' },
];

export function GamesScreen() {
  const { words: platformWords, units, state, recordGrade, navigate } = useApp();
  const isBook = isBookMode(state.workMode);
  const busuu = isBusuuMode(state.workMode);
  const [activeGame, setActiveGame] = useState<GameKey | null>(null);
  const [pool, setPool] = useState<WordItem[] | null>(null);
  const [bookLessons, setBookLessons] = useState<Record<string, BookLesson>>({});
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [zeroImg, setZeroImg] = useState<ZeroImgData | null>(null);
  const [busuuData, setBusuuData] = useState<BusuuData | null>(null);

  useEffect(() => {
    setActiveGame(null);
  }, [state.workMode]);

  useEffect(() => {
    void Promise.all([loadBookLessons(), loadTitles(), loadZeroImages(), loadBusuu()]).then(([bl, ti, zi, bu]) => {
      setBookLessons(bl);
      setTitles(ti);
      setZeroImg(zi);
      setBusuuData(bu);
    });
  }, []);

  const busuuWords = useMemo(() => extractBusuuWords(busuuData).flat, [busuuData]);

  const activeWords = useMemo<WordItem[]>(
    () => (busuu ? busuuWords : isBook ? extractAllBookWords(bookLessons, titles, zeroImg).flat : platformWords),
    [busuu, busuuWords, isBook, bookLessons, titles, zeroImg, platformWords]
  );

  // ── فلترة تلقائية بالمحتوى المُنجَز فقط (من الكتاب أو المنصة) ──────────────
  // دروس/وحدات مكتملة
  const completedLessonIds = useMemo(() => {
    const s = new Set<string>();
    for (const [id, l] of Object.entries(state.lessons)) if (l.done) s.add(id);
    return s;
  }, [state.lessons]);

  // معرّفات دروس بوسو المكتملة (مجرّدة من بادئة busuu:)
  const completedBusuuLessonIds = useMemo(() => {
    const s = new Set<string>();
    for (const id of completedLessonIds) if (id.startsWith('busuu:')) s.add(id.slice(6));
    return s;
  }, [completedLessonIds]);

  // أرقام الوحدات المكتملة (لربط رؤوس الجمل بالوحدات) + معرّفاتها
  const { completedUnitNums, completedUnitIds } = useMemo(() => {
    const nums = new Set<number>();
    const ids = new Set<string>();
    for (const u of units) {
      if (state.lessons[`unit:${u.id}`]?.done) {
        nums.add(u.n);
        ids.add(u.id);
      }
    }
    return { completedUnitNums: nums, completedUnitIds: ids };
  }, [state.lessons, units]);

  // الكلمات اللي اتعلّمت/اتمارست فعلاً (خرجت من خانة "غير مرئية")
  const learnedWordIds = useMemo(() => {
    const s = new Set<string>();
    for (const [id, w] of Object.entries(state.words)) if (w.box >= 0) s.add(id);
    return s;
  }, [state.words]);

  // ألعاب الكلمات: كلمات الدروس/الوحدات المكتملة فقط (مع احتياطي لو لسه مفيش محتوى)
  const learnedWords = useMemo(
    () => activeWords.filter((w) => learnedWordIds.has(String(w.id))),
    [activeWords, learnedWordIds]
  );
  const gameWords = useMemo(
    () => (learnedWords.length >= 4 ? learnedWords : activeWords),
    [learnedWords, activeWords]
  );

  const onBack = () => {
    setActiveGame(null);
    setPool(null);
  };

  // تجميد مجموعة الكلمات عند بدء اللعبة — عشان الأسئلة ما تتغيّرش وانت بتجاوب
  const activeWordsPool = pool && pool.length ? pool : gameWords;

  if (activeGame === 'boss') return <BossGame words={activeWordsPool} onBack={onBack} onGrade={recordGrade} />;
  if (activeGame === 'match') return <MatchGame words={activeWordsPool} onBack={onBack} onGrade={recordGrade} />;
  if (activeGame === 'pairs') return <FlipPairsGame words={activeWordsPool} onBack={onBack} onGrade={recordGrade} />;
  if (activeGame === 'rain') return <RainGame words={activeWordsPool} onBack={onBack} onGrade={recordGrade} />;
  if (activeGame === 'missing') return <MissingLetterGame words={activeWordsPool} onBack={onBack} onGrade={recordGrade} />;
  if (activeGame === 'listen' || activeGame === 'ss') {
    return <ListenGame words={activeWordsPool} similarMode={activeGame === 'ss'} onBack={onBack} onGrade={recordGrade} />;
  }
  if (activeGame === 'gq') {
    return (
      <GrammarQuizGame
        workMode={state.workMode}
        bookLessons={bookLessons}
        busuu={busuuData}
        completedLessonIds={completedLessonIds}
        completedUnitIds={completedUnitIds}
        completedBusuuLessonIds={completedBusuuLessonIds}
        onBack={onBack}
        onGrade={recordGrade}
      />
    );
  }
  if (activeGame === 'ord') {
    return (
      <OrderSentenceGame
        workMode={state.workMode}
        bookLessons={bookLessons}
        busuu={busuuData}
        titles={titles}
        units={units}
        completedLessonIds={completedLessonIds}
        completedUnitNums={completedUnitNums}
        completedBusuuLessonIds={completedBusuuLessonIds}
        onBack={onBack}
        onGrade={recordGrade}
      />
    );
  }
  if (activeGame === 'sg') {
    return (
      <SentenceGapGame
        workMode={state.workMode}
        bookLessons={bookLessons}
        busuu={busuuData}
        titles={titles}
        units={units}
        words={activeWordsPool}
        completedLessonIds={completedLessonIds}
        completedUnitNums={completedUnitNums}
        completedBusuuLessonIds={completedBusuuLessonIds}
        onBack={onBack}
        onGrade={recordGrade}
      />
    );
  }

  const learnedCount = learnedWords.length;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="العب وتدرّب"
        eyebrow="مركز الألعاب"
        icon={Gamepad2}
        subtitle={
          learnedCount >= 4
            ? `ألعاب من ${toArabicDigits(learnedCount)} كلمة اتعلّمتها + دروسك المكتملة`
            : 'الأسئلة بتتفلتر تلقائياً على حسب المحتوى اللي خلّصته'
        }
      />

      {learnedCount >= 4 ? (
        <div className="card-le flex items-center gap-3 p-3.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--mint-soft)] text-[var(--mint)]">
            <CheckCircle2 className="h-4 w-4" />
          </span>
          <p className="text-xs font-bold text-[var(--text-muted)]">
            بتلعب من {toArabicDigits(learnedCount)} كلمة خلّصتها — كمّل دروسك في «المهارات» عشان تفتح كلمات أكتر.
          </p>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => navigate('skills')}
          className="card-le flex items-center gap-3 p-3.5 text-right transition-colors hover:border-[var(--brand)]/40"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--amber-soft)] text-[var(--amber)]">
            <Sparkles className="h-4 w-4" />
          </span>
          <span className="text-xs font-bold text-[var(--text-muted)]">
            لسه مكمّلتش محتوى كفاية — ادخل «المهارات» وخلّص درس أو وحدة، وبعدها هتفتح ألعابك تلقائياً.
          </span>
        </button>
      )}

      {[
        { heading: 'ألعاب الكلمات (٥)', list: WORD_GAMES },
        { heading: 'ألعاب المهارات (٥)', list: SKILL_GAMES },
      ].map((section) => (
        <section key={section.heading}>
          <SectionTitle>{section.heading}</SectionTitle>
          <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2">
            {section.list.map((g) => {
              const Icon = g.icon;
              return (
                <button
                  key={g.key}
                  type="button"
                  onClick={() => {
                    setPool(gameWords);
                    setActiveGame(g.key);
                  }}
                  className="card-le group flex items-center gap-4 p-4 text-right transition-all hover:-translate-y-0.5 hover:border-[var(--brand)]/45"
                >
                  <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${g.tone}`}>
                    <Icon className="h-6 w-6" />
                  </div>
                  <div className="flex-1">
                    <div className="text-sm font-extrabold text-[var(--text)]">{g.title}</div>
                    <div className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">{g.desc}</div>
                  </div>
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] text-[var(--brand)] transition-transform group-hover:scale-110">
                    <Play className="h-3.5 w-3.5 fill-current" />
                  </span>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

interface GameProps {
  words: WordItem[];
  onBack: () => void;
  onGrade: (wordId: string, correct: boolean, opts?: { kind?: 'game'; question?: string; said?: string; right?: string }) => void;
}

function sampleWords(pool: WordItem[], count: number): WordItem[] {
  return shuffle(pool).slice(0, count);
}

/* 1. True Flip-Card Memory Pairs Game */
function FlipPairsGame({ words, onBack, onGrade }: GameProps) {
  const session = useSession();
  useGameMusic('pairs');
  const [seed, setSeed] = useState(0);
  const [flipped, setFlipped] = useState<string[]>([]);
  const [solved, setSolved] = useState<Set<number>>(new Set());
  const [moves, setMoves] = useState(0);
  const [seconds, setSeconds] = useState(0);
  const timeoutRef = useRef<number | null>(null);

  // نظّف أي مؤقّت معلّق عند مغادرة اللعبة
  useEffect(() => () => {
    if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
  }, []);

  const deck = useMemo(() => {
    const picked = sampleWords(words, 4);
    const cards = picked.flatMap((w) => [
      { key: `en-${w.id}`, wordId: w.id, text: w.en, lang: 'en' as const },
      { key: `ar-${w.id}`, wordId: w.id, text: w.ar, lang: 'ar' as const },
    ]);
    return shuffle(cards);
  }, [words, seed]);

  const done = solved.size === 4 && deck.length > 0;

  useEffect(() => {
    if (done) return;
    const t = window.setInterval(() => setSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, [done]);

  function flip(card: (typeof deck)[number]) {
    if (done || flipped.length === 2 || flipped.includes(card.key) || solved.has(card.wordId)) return;
    if (card.lang === 'en') speakEnglish(card.text);
    const next = [...flipped, card.key];
    setFlipped(next);

    if (next.length === 2) {
      setMoves((m) => m + 1);
      const c1 = deck.find((c) => c.key === next[0])!;
      const c2 = card;
      const isMatch = c1.wordId === c2.wordId && c1.lang !== c2.lang;
      onGrade(String(c1.wordId), isMatch, { kind: 'game', said: c2.text, right: c1.text });
      session.register(isMatch);
      if (isMatch) {
        setSolved((prev) => new Set(prev).add(c1.wordId));
        setFlipped([]);
      } else {
        timeoutRef.current = window.setTimeout(() => setFlipped([]), 760);
      }
    }
  }

  if (done) {
    const stars = moves <= 6 ? 3 : moves <= 9 ? 2 : 1;
    return (
      <div className="flex flex-col gap-5">
        <GameTopBar title="صيّاد الأزواج" onBack={onBack} />
        <ResultScreen
          title="رائع! لقيت كل الأزواج"
          stars={stars}
          stats={[
            { label: 'نقاط', value: toArabicDigits(session.score) },
            { label: 'محاولات', value: toArabicDigits(moves) },
            { label: 'الوقت', value: `${toArabicDigits(seconds)}ث` },
          ]}
          onReplay={() => {
            setSolved(new Set());
            setFlipped([]);
            setMoves(0);
            setSeconds(0);
            setSeed((s) => s + 1);
          }}
          onBack={onBack}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <GameTopBar title="صيّاد الأزواج" right={`${toArabicDigits(solved.size)} / ٤`} onBack={onBack} />
      <GameHud session={session} timer={seconds} />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {deck.map((c) => {
          const isOpen = flipped.includes(c.key) || solved.has(c.wordId);
          const isSolved = solved.has(c.wordId);
          return (
            <button key={c.key} type="button" onClick={() => flip(c)} className="card-3d h-24" aria-label="كارت">
              <div className={`card-3d-inner ${isOpen ? 'is-flipped' : ''}`}>
                <div className="card-face border border-[var(--brand)] bg-[var(--brand)] text-white">
                  <Sparkles className="h-5 w-5 opacity-80" />
                </div>
                <div
                  className={`card-face card-face-back border ${
                    isSolved
                      ? 'border-[var(--mint)] bg-[var(--mint-soft)] text-[var(--mint)]'
                      : 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)]'
                  }`}
                  dir={c.lang === 'en' ? 'ltr' : 'rtl'}
                >
                  <span className={`text-sm font-extrabold ${c.lang === 'en' ? 'font-latin' : ''}`}>{c.text}</span>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/* 2. Falling Words Game */
function RainGame({ words, onBack, onGrade }: GameProps) {
  const session = useSession();
  useGameMusic('rain');
  const { register } = session;
  const [seed, setSeed] = useState(0);
  const [lives, setLives] = useState(3);
  const [round, setRound] = useState(0);
  const [dropPct, setDropPct] = useState(4);
  const [paused, setPaused] = useState(false);
  const [result, setResult] = useState<{ picked: number; ok: boolean } | null>(null);
  const timeoutRef = useRef<number | null>(null);

  // نظّف أي مؤقّت معلّق عند مغادرة اللعبة
  useEffect(() => () => {
    if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
  }, []);

  const deck = useMemo(() => sampleWords(words, 24), [words, seed]);
  const current = deck[round % Math.max(1, deck.length)];
  const speed = Math.max(120, 260 - round * 10);

  useEffect(() => {
    if (lives <= 0 || paused) return;
    const t = window.setInterval(() => {
      setDropPct((p) => {
        if (p >= 84) {
          register(false);
          sfx('heartLost');
          setLives((l) => l - 1);
          setRound((r) => r + 1);
          return 4;
        }
        return p + 3.4;
      });
    }, speed);
    return () => window.clearInterval(t);
  }, [lives, round, paused, speed, register]);

  const options = useMemo(() => {
    if (!current) return [];
    return shuffle([current, ...sampleWords(words.filter((w) => w.id !== current.id), 3)]);
  }, [current, words]);

  function pick(opt: WordItem) {
    if (!current || lives <= 0 || paused) return;
    const ok = opt.id === current.id;
    onGrade(String(current.id), ok, { kind: 'game', question: current.en, said: opt.ar, right: current.ar });
    register(ok);
    setResult({ picked: opt.id, ok });
    setPaused(true);
    if (!ok) {
      sfx('heartLost');
      setLives((l) => Math.max(0, l - 1));
    }
    timeoutRef.current = window.setTimeout(() => {
      setResult(null);
      setPaused(false);
      setDropPct(4);
      setRound((r) => r + 1);
    }, ok ? 420 : 760);
  }

  if (lives <= 0) {
    const stars = session.score >= 12 ? 3 : session.score >= 7 ? 2 : session.score >= 3 ? 1 : 0;
    return (
      <div className="flex flex-col gap-5">
        <GameTopBar title="الكلمات المتساقطة" onBack={onBack} />
        <ResultScreen
          title="انتهت الجولة!"
          subtitle={`جبت ${toArabicDigits(session.score)} نقطة`}
          stars={stars}
          outcome={stars === 0 ? 'lose' : 'win'}
          stats={[
            { label: 'نقاط', value: toArabicDigits(session.score) },
            { label: 'أفضل كومبو', value: `${toArabicDigits(session.bestStreak)}x` },
            { label: 'دقة', value: `${toArabicDigits(session.accuracy)}%` },
          ]}
          onReplay={() => {
            setSeed((s) => s + 1);
            setLives(3);
            setRound(0);
            setDropPct(4);
            setPaused(false);
            setResult(null);
          }}
          onBack={onBack}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <GameTopBar title="الكلمات المتساقطة" onBack={onBack} />
      <GameHud session={session} lives={lives} maxLives={3} />

      <div className="relative h-56 overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)]">
        <div
          className={`absolute left-1/2 animate-drop rounded-2xl px-5 py-2.5 font-latin text-lg font-extrabold text-white shadow-md transition-[top] duration-200 ${
            result?.ok ? 'bg-[var(--mint)]' : result ? 'bg-[var(--rose)]' : 'hero-gradient'
          }`}
          style={{ top: `${dropPct}%` }}
          dir="ltr"
        >
          {current?.en}
        </div>
        <div className="absolute inset-x-0 bottom-0 h-1.5 bg-[var(--rose)]/70" />
      </div>

      <div className="grid grid-cols-2 gap-2.5">
        {options.map((opt) => {
          let state: 'idle' | 'correct' | 'wrong' | 'dim' = 'idle';
          if (result) {
            if (opt.id === current?.id) state = 'correct';
            else if (opt.id === result.picked) state = 'wrong';
            else state = 'dim';
          }
          return (
            <ChoiceButton key={opt.id} state={state} disabled={Boolean(result)} onClick={() => pick(opt)}>
              {opt.ar}
            </ChoiceButton>
          );
        })}
      </div>
    </div>
  );
}

/* 3. Boss Battle — معركة الزعيم (شيطان الظلام) */
function BossGame({ words, onBack, onGrade }: GameProps) {
  const session = useSession();
  useGameMusic('boss');
  const { reveal, stateFor, revealState } = useReveal(820);
  const [seed, setSeed] = useState(0);
  const [round, setRound] = useState(0);
  const [hearts, setHearts] = useState(3);
  const [bossHp, setBossHp] = useState(8);
  const [fx, setFx] = useState<BossFx>('none');
  const [fxKey, setFxKey] = useState(0);
  const [outcome, setOutcome] = useState<'win' | 'lose' | null>(null);

  const MAX_HP = 8;
  const MAX_HEARTS = 3;

  const aliveRef = useRef(true);
  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
    };
  }, []);
  const later = (ms: number, fn: () => void) => {
    window.setTimeout(() => {
      if (aliveRef.current) fn();
    }, ms);
  };

  const deck = useMemo(() => sampleWords(words, 16), [words, seed]);
  const current = deck[round % Math.max(1, deck.length)];
  const options = useMemo(() => {
    if (!current) return [];
    return shuffle([current, ...sampleWords(words.filter((w) => w.id !== current.id), 3)]);
  }, [current, words]);

  const busy = outcome !== null || fx === 'dying' || fx === 'glory';

  function attack(opt: WordItem) {
    if (!current || busy) return;
    const ok = opt.id === current.id;
    onGrade(String(current.id), ok, { kind: 'game', question: current.en, said: opt.ar, right: current.ar });
    // صوت ضرب الوحش عند الإجابة الصح، وصوت خطأ عند الغلط
    session.register(ok, 10, ok ? 'hit' : 'wrong');
    setFxKey((k) => k + 1);

    if (ok) {
      const hp = Math.max(0, bossHp - 1);
      setBossHp(hp);
      if (hp <= 0) {
        // ضربة قاضية: الوحش يموت بصوت ثقيل
        sfx('heavyHit');
        setFx('dying');
        later(1500, () => setOutcome('win'));
      } else {
        setFx('hurt');
        later(430, () => setFx('none'));
        reveal(opt.id, true, () => setRound((r) => r + 1));
      }
    } else {
      const h = Math.max(0, hearts - 1);
      setHearts(h);
      if (h <= 0) {
        // الزعيم ينتصر: ضحكة ساخرة + أنيميشن الانتصار
        sfx('laugh');
        setFx('glory');
        later(1650, () => setOutcome('lose'));
      } else {
        sfx('heartLost');
        setFx('taunt');
        later(640, () => setFx('none'));
        reveal(opt.id, false, () => setRound((r) => r + 1));
      }
    }
  }

  if (outcome) {
    const stars =
      outcome === 'win' ? (hearts === MAX_HEARTS ? 3 : hearts === MAX_HEARTS - 1 ? 2 : 1) : undefined;
    return (
      <div className="flex flex-col gap-5">
        <GameTopBar title="معركة الزعيم" onBack={onBack} />
        <ResultScreen
          title={outcome === 'win' ? 'انتصرت على شيطان الظلام!' : 'الزعيم انتصر — جرّب تاني'}
          subtitle={outcome === 'win' ? 'الوحش سقط أرضاً' : 'هزمك الزعيم هذه المرة'}
          stars={stars}
          outcome={outcome}
          stats={[
            { label: 'نقاط', value: toArabicDigits(session.score) },
            { label: 'أفضل كومبو', value: `${toArabicDigits(session.bestStreak)}x` },
            { label: 'دقة', value: `${toArabicDigits(session.accuracy)}%` },
          ]}
          onReplay={() => {
            setSeed((s) => s + 1);
            setRound(0);
            setHearts(MAX_HEARTS);
            setBossHp(MAX_HP);
            setFx('none');
            setOutcome(null);
          }}
          onBack={onBack}
        />
      </div>
    );
  }

  const dying = fx === 'dying';
  const glory = fx === 'glory';

  return (
    <div className="flex flex-col gap-4">
      <GameTopBar title="معركة الزعيم" onBack={onBack} />
      <GameHud session={session} lives={hearts} maxLives={MAX_HEARTS} />

      <div className={`boss-arena${fx === 'hurt' || glory ? ' is-shaking' : ''}`}>
        <BossEmbers />

        {dying && (
          <span className="boss-banner">
            <span className="boss-banner-text text-4xl text-amber-300">ضربة قاضية!</span>
          </span>
        )}
        {glory && (
          <span className="boss-banner">
            <span className="boss-banner-text text-3xl text-rose-400">الزعيم انتصر!</span>
          </span>
        )}

        <BossHealthBar hp={bossHp} max={MAX_HP} name="شيطان الظلام" />

        <div className="relative z-[2] mt-3">
          <DemonBoss fx={fx} fxKey={fxKey} />
          {fx === 'hurt' && (
            <span
              key={fxKey}
              className="animate-damage pointer-events-none absolute left-1/2 top-6 -translate-x-1/2 text-2xl font-extrabold text-rose-400"
            >
              -١
            </span>
          )}
        </div>

        <div className="relative z-[3] mt-4 text-center">
          <div className="text-[11px] font-bold text-white/60">اضرب الزعيم بالإجابة الصح</div>
          <div
            className="mt-1.5 inline-block rounded-2xl bg-white/10 px-5 py-2 font-latin text-2xl font-extrabold text-white"
            dir="ltr"
          >
            {current?.en}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2" dir="ltr">
        {options.map((opt) => (
          <ChoiceButton
            key={opt.id}
            state={stateFor(opt.id)}
            disabled={busy || Boolean(revealState)}
            onClick={() => attack(opt)}
            dir="rtl"
          >
            {opt.ar}
          </ChoiceButton>
        ))}
      </div>
    </div>
  );
}

/* 4. Match Game */
function MatchGame({ words, onBack, onGrade }: GameProps) {
  const session = useSession();
  useGameMusic('match');
  const [seed, setSeed] = useState(0);
  const [selEn, setSelEn] = useState<number | null>(null);
  const [matched, setMatched] = useState<Set<number>>(new Set());
  const [feedback, setFeedback] = useState<{ en: number; ar: number; ok: boolean } | null>(null);
  const [moves, setMoves] = useState(0);
  const timeoutRef = useRef<number | null>(null);

  // نظّف أي مؤقّت معلّق عند مغادرة اللعبة
  useEffect(() => () => {
    if (timeoutRef.current) window.clearTimeout(timeoutRef.current);
  }, []);

  const items = useMemo(() => sampleWords(words, 4), [words, seed]);
  const arList = useMemo(() => shuffle(items), [items]);
  const done = matched.size === items.length && items.length > 0;

  function pickAr(w: WordItem) {
    if (selEn == null || matched.has(w.id) || feedback) return;
    const ok = selEn === w.id;
    onGrade(String(selEn), ok, { kind: 'game', question: w.en, said: w.ar, right: w.ar });
    session.register(ok);
    setMoves((m) => m + 1);
    setFeedback({ en: selEn, ar: w.id, ok });
    timeoutRef.current = window.setTimeout(() => {
      setFeedback(null);
      if (ok) setMatched((prev) => new Set(prev).add(w.id));
      setSelEn(null);
    }, ok ? 460 : 720);
  }

  function enClass(id: number) {
    if (matched.has(id)) return 'border-[var(--mint)] bg-[var(--mint-soft)] text-[var(--mint)] opacity-60';
    if (feedback && feedback.en === id) {
      return feedback.ok
        ? 'border-[var(--mint)] bg-[var(--mint-soft)] text-[var(--mint)]'
        : 'animate-shake border-[var(--rose)] bg-[var(--rose-soft)] text-[var(--rose)]';
    }
    if (feedback) return 'border-[var(--border)] bg-[var(--surface)] opacity-55';
    if (selEn === id) return 'border-[var(--brand)] bg-[var(--brand)] text-white';
    return 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--brand)]';
  }

  function arClass(id: number) {
    if (matched.has(id)) return 'border-[var(--mint)] bg-[var(--mint-soft)] text-[var(--mint)] opacity-60';
    if (feedback && feedback.ar === id) {
      return feedback.ok
        ? 'border-[var(--mint)] bg-[var(--mint-soft)] text-[var(--mint)]'
        : 'animate-shake border-[var(--rose)] bg-[var(--rose-soft)] text-[var(--rose)]';
    }
    if (feedback) return 'border-[var(--border)] bg-[var(--surface)] opacity-55';
    return 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--brand)]';
  }

  if (done) {
    const stars = moves <= 4 ? 3 : moves <= 6 ? 2 : 1;
    return (
      <div className="flex flex-col gap-5">
        <GameTopBar title="طابِق الكلمات" onBack={onBack} />
        <ResultScreen
          title="أحسنت! طابقت الكل"
          stars={stars}
          stats={[
            { label: 'نقاط', value: toArabicDigits(session.score) },
            { label: 'محاولات', value: toArabicDigits(moves) },
            { label: 'أفضل كومبو', value: `${toArabicDigits(session.bestStreak)}x` },
          ]}
          onReplay={() => {
            setMatched(new Set());
            setSelEn(null);
            setFeedback(null);
            setMoves(0);
            setSeed((s) => s + 1);
          }}
          onBack={onBack}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <GameTopBar title="طابِق الكلمات" right={`${toArabicDigits(matched.size)} / ${toArabicDigits(items.length)}`} onBack={onBack} />
      <GameHud session={session} />
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-2.5" dir="ltr">
          {items.map((w) => (
            <button
              key={w.id}
              type="button"
              disabled={matched.has(w.id) || Boolean(feedback)}
              onClick={() => {
                setSelEn(w.id);
                speakEnglish(w.en);
              }}
              className={`rounded-2xl border p-4 font-latin text-sm font-extrabold transition-all ${enClass(w.id)}`}
            >
              {w.en}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-2.5">
          {arList.map((w) => (
            <button
              key={w.id}
              type="button"
              disabled={matched.has(w.id) || Boolean(feedback)}
              onClick={() => pickAr(w)}
              className={`rounded-2xl border p-4 text-sm font-extrabold transition-all ${arClass(w.id)}`}
            >
              {w.ar}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/* 5. Missing Letter Game */
function MissingLetterGame({ words, onBack, onGrade }: GameProps) {
  const session = useSession();
  useGameMusic('missing');
  const { reveal, stateFor } = useReveal(760);
  const [seed, setSeed] = useState(0);
  const [round, setRound] = useState(0);

  const deck = useMemo(
    () => sampleWords(words.filter((w) => w.en.length >= 4 && /^[a-z]+$/i.test(w.en)), 10),
    [words, seed]
  );
  const current = deck[round % Math.max(1, deck.length)];
  const hiddenIdx = current ? Math.min(current.en.length - 2, Math.max(1, Math.floor(current.en.length / 2))) : 1;
  const answerChar = current ? current.en[hiddenIdx].toLowerCase() : 'a';
  const letterOpts = useMemo(() => {
    const distractors = shuffle(
      'abcdefghijklmnopqrstuvwxyz'.split('').filter((c) => c !== answerChar)
    ).slice(0, 3);
    return shuffle([answerChar, ...distractors]);
  }, [answerChar]);
  const masked = current ? `${current.en.slice(0, hiddenIdx)}_${current.en.slice(hiddenIdx + 1)}` : '';
  const done = deck.length > 0 && round >= deck.length;

  function choose(ch: string) {
    if (!current) return;
    const ok = ch === answerChar;
    onGrade(String(current.id), ok, { kind: 'game', said: ch, right: current.en });
    session.register(ok);
    reveal(ch, ok, () => setRound((r) => r + 1));
  }

  if (done) {
    return (
      <div className="flex flex-col gap-5">
        <GameTopBar title="الحرف الناقص" onBack={onBack} />
        <ResultScreen
          title="خلصت الكلمات!"
          stars={session.accuracy >= 90 ? 3 : session.accuracy >= 65 ? 2 : 1}
          outcome={session.accuracy >= 50 ? 'win' : 'lose'}
          stats={[
            { label: 'نقاط', value: toArabicDigits(session.score) },
            { label: 'دقة', value: `${toArabicDigits(session.accuracy)}%` },
            { label: 'أفضل كومبو', value: `${toArabicDigits(session.bestStreak)}x` },
          ]}
          onReplay={() => {
            setSeed((s) => s + 1);
            setRound(0);
          }}
          onBack={onBack}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <GameTopBar title="الحرف الناقص" right={`${toArabicDigits(round + 1)} / ${toArabicDigits(deck.length)}`} onBack={onBack} />
      <GameHud session={session} progress={deck.length ? (round / deck.length) * 100 : 0} />
      <div className="card-le p-6 text-center">
        <div className="text-sm font-bold text-[var(--text-muted)]">{current?.ar}</div>
        <div className="mt-4 font-latin text-4xl font-extrabold tracking-[0.2em] text-[var(--brand)]" dir="ltr">
          {masked}
        </div>
        <div className="mt-6 grid grid-cols-4 gap-2.5" dir="ltr">
          {letterOpts.map((ch) => (
            <ChoiceButton
              key={ch}
              state={stateFor(ch)}
              onClick={() => choose(ch)}
              className="py-4 font-latin text-xl"
            >
              {ch}
            </ChoiceButton>
          ))}
        </div>
      </div>
    </div>
  );
}

/* 6 & 9. Listen & Choose / Similar Sounds */
function ListenGame({ words, similarMode, onBack, onGrade }: GameProps & { similarMode?: boolean }) {
  const session = useSession();
  useGameMusic(similarMode ? 'ss' : 'listen');
  const { reveal, stateFor, revealState } = useReveal(780);
  const [seed, setSeed] = useState(0);
  const [round, setRound] = useState(0);
  const [playing, setPlaying] = useState(false);

  const deck = useMemo(() => sampleWords(words, 10), [words, seed]);
  const current = deck[round % Math.max(1, deck.length)];
  const options = useMemo(() => {
    if (!current) return [];
    const pool = similarMode
      ? words.filter((w) => w.id !== current.id && (w.en[0] === current.en[0] || Math.abs(w.en.length - current.en.length) <= 1))
      : words.filter((w) => w.id !== current.id);
    return shuffle([current, ...sampleWords(pool.length >= 3 ? pool : words.filter((w) => w.id !== current.id), 3)]);
  }, [current, words, similarMode]);

  const play = useCallback(() => {
    if (!current) return;
    speakEnglish(current.en);
    setPlaying(true);
    window.setTimeout(() => setPlaying(false), 950);
  }, [current]);

  const playRef = useRef(play);
  playRef.current = play;

  useEffect(() => {
    if (revealState) return;
    const t = window.setTimeout(() => playRef.current(), 250);
    return () => window.clearTimeout(t);
  }, [round, seed, revealState]);

  const done = deck.length > 0 && round >= deck.length;

  function choose(opt: WordItem) {
    if (!current || revealState) return;
    const ok = opt.id === current.id;
    onGrade(String(current.id), ok, { kind: 'game', said: opt.en, right: current.en });
    session.register(ok);
    reveal(opt.id, ok, () => setRound((r) => r + 1));
  }

  if (done) {
    return (
      <div className="flex flex-col gap-5">
        <GameTopBar title={similarMode ? 'الأصوات المتشابهة' : 'اسمع واختر'} onBack={onBack} />
        <ResultScreen
          title="أذنك شغّالة!"
          stars={session.accuracy >= 90 ? 3 : session.accuracy >= 65 ? 2 : 1}
          outcome={session.accuracy >= 50 ? 'win' : 'lose'}
          stats={[
            { label: 'نقاط', value: toArabicDigits(session.score) },
            { label: 'دقة', value: `${toArabicDigits(session.accuracy)}%` },
            { label: 'أفضل كومبو', value: `${toArabicDigits(session.bestStreak)}x` },
          ]}
          onReplay={() => {
            setSeed((s) => s + 1);
            setRound(0);
          }}
          onBack={onBack}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <GameTopBar
        title={similarMode ? 'الأصوات المتشابهة' : 'اسمع واختر'}
        right={`${toArabicDigits(round + 1)} / ${toArabicDigits(deck.length)}`}
        onBack={onBack}
      />
      <GameHud session={session} progress={deck.length ? (round / deck.length) * 100 : 0} />
      <div className="card-le p-6 text-center">
        <button
          type="button"
          onClick={play}
          className={`hero-gradient mx-auto flex h-24 w-24 items-center justify-center rounded-3xl text-white transition-transform active:scale-95 ${
            playing ? 'animate-combo' : ''
          }`}
          aria-label="اسمع الكلمة"
        >
          <Volume2 className="h-10 w-10" />
        </button>
        <p className="mt-3 text-xs font-bold text-[var(--text-muted)]">اضغط للسماع ثم اختر الكلمة المكتوبة صح</p>
        <div className="mt-5 grid grid-cols-2 gap-2.5" dir="ltr">
          {options.map((opt) => (
            <ChoiceButton key={opt.id} state={stateFor(opt.id)} disabled={Boolean(revealState)} onClick={() => choose(opt)} className="font-latin">
              {opt.en}
            </ChoiceButton>
          ))}
        </div>
      </div>
    </div>
  );
}

/* 7. Quick Grammar Quiz — strictly scoped to completed book or platform content */
function GrammarQuizGame({
  workMode,
  bookLessons,
  busuu,
  completedLessonIds,
  completedUnitIds,
  completedBusuuLessonIds,
  onBack,
  onGrade,
}: Omit<GameProps, 'words'> & {
  workMode: WorkMode;
  bookLessons: Record<string, BookLesson>;
  busuu: BusuuData | null;
  completedLessonIds: Set<string>;
  completedUnitIds: Set<string>;
  completedBusuuLessonIds: Set<string>;
}) {
  const session = useSession();
  useGameMusic('gq');
  const { reveal, stateFor, revealState } = useReveal(820);
  const [items, setItems] = useState<GrammarQuizItem[]>([]);
  const [idx, setIdx] = useState(0);
  const [why, setWhy] = useState<string | null>(null);

  useEffect(() => {
    if (workMode === 'busuu') {
      // أسئلة من دروس بوسو المكتملة فقط (مع احتياطي لو مفيش محتوى مكتمل)
      const scoped = extractBusuuQuizItems(busuu, completedBusuuLessonIds);
      const base = scoped.length >= 6 ? scoped : extractBusuuQuizItems(busuu);
      setItems(shuffle(base).slice(0, 12));
    } else if (workMode === 'book') {
      // أسئلة من الدروس المكتملة فقط (مع احتياطي لو مفيش محتوى مكتمل)
      const scoped = extractBookQuizItems(bookLessons, 'grammar', completedLessonIds);
      const base = scoped.length >= 6 ? scoped : extractBookQuizItems(bookLessons, 'grammar');
      const allBook = base.length >= 6 ? base : extractBookQuizItems(bookLessons, undefined, completedLessonIds);
      setItems(shuffle(allBook).slice(0, 12));
    } else {
      void loadUnitContent().then((uc) => {
        const completed = Object.entries(uc).filter(([id]) => completedUnitIds.has(id));
        const source = completed.length ? completed : Object.entries(uc);
        const collected: GrammarQuizItem[] = [];
        for (const [, u] of source) {
          const g = u.grammar as { items?: GrammarQuizItem[] } | undefined;
          if (Array.isArray(g?.items)) collected.push(...g.items);
        }
        setItems(shuffle(collected).slice(0, 12));
      });
    }
  }, [workMode, bookLessons, busuu, completedLessonIds, completedUnitIds, completedBusuuLessonIds]);

  const cur = items[idx];
  const done = items.length > 0 && idx >= items.length;

  const timeLeft = useCountdown(
    12,
    Boolean(cur) && !revealState && !why,
    () => {
      if (!cur) return;
      onGrade(`gq-${idx}`, false, { kind: 'game', question: cur.q, right: cur.opts[cur.a] });
      session.register(false);
      setWhy(cur.why || `الإجابة الصح: ${cur.opts[cur.a]}`);
    },
    `${workMode}-${idx}`
  );

  function choose(i: number) {
    if (!cur || revealState || why) return;
    const ok = i === cur.a;
    onGrade(`gq-${idx}`, ok, { kind: 'game', question: cur.q, said: cur.opts[i], right: cur.opts[cur.a] });
    session.register(ok);
    if (ok) {
      reveal(i, true, () => {
        setWhy(null);
        setIdx((n) => n + 1);
      });
    } else {
      reveal(i, false, () => setWhy(cur.why || `الإجابة الصح: ${cur.opts[cur.a]}`));
    }
  }

  if (done || (!cur && items.length === 0 && (workMode === 'book' || workMode === 'busuu'))) {
    return (
      <div className="flex flex-col gap-5">
        <GameTopBar title="القواعد بسرعة" onBack={onBack} />
        <ResultScreen
          title={items.length === 0 ? 'مفيش أسئلة متاحة' : 'انتهت الجولة!'}
          stars={items.length ? (session.accuracy >= 90 ? 3 : session.accuracy >= 65 ? 2 : 1) : undefined}
          outcome={items.length && session.accuracy < 50 ? 'lose' : 'win'}
          stats={[
            { label: 'نقاط', value: toArabicDigits(session.score) },
            { label: 'صح', value: `${toArabicDigits(session.correct)} / ${toArabicDigits(session.answered)}` },
            { label: 'دقة', value: `${toArabicDigits(session.accuracy)}%` },
          ]}
          onReplay={
            items.length
              ? () => {
                  setItems((prev) => shuffle(prev));
                  setIdx(0);
                  setWhy(null);
                }
              : undefined
          }
          onBack={onBack}
        />
      </div>
    );
  }

  if (!cur) {
    return (
      <div className="flex flex-col gap-5">
        <GameTopBar title="القواعد بسرعة" onBack={onBack} />
        <div className="card-le p-6">
          <div className="h-5 w-2/3 animate-pulse rounded bg-[var(--surface-2)]" />
          <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="h-12 animate-pulse rounded-xl bg-[var(--surface-2)]" />
            <div className="h-12 animate-pulse rounded-xl bg-[var(--surface-2)]" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <GameTopBar title="القواعد بسرعة" right={`${toArabicDigits(idx + 1)} / ${toArabicDigits(items.length)}`} onBack={onBack} />
      <GameHud session={session} progress={(idx / Math.max(1, items.length)) * 100} timer={timeLeft} timerTotal={12} />
      <div className="card-le p-6">
        <h3 className="text-center font-latin text-xl font-extrabold text-[var(--text)]" dir="ltr">
          {cur.q}
        </h3>
        <div className="mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2" dir="ltr">
          {cur.opts.map((opt, i) => (
            <ChoiceButton
              key={opt}
              state={stateFor(i)}
              disabled={Boolean(revealState) || Boolean(why)}
              onClick={() => choose(i)}
              className="font-latin"
            >
              {opt}
            </ChoiceButton>
          ))}
        </div>
        {why && (
          <div className="mt-4 rounded-xl bg-[var(--amber-soft)] p-3.5 text-center text-xs font-bold text-[var(--text)]">
            <p>{why}</p>
            <button
              type="button"
              onClick={() => {
                setWhy(null);
                setIdx((n) => n + 1);
              }}
              className="btn-brand mt-3 px-5 py-2 text-xs"
            >
              تمام — السؤال التالي
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* 8. Order Sentence Game — strictly scoped to completed book or platform sentences */
function OrderSentenceGame({
  workMode,
  bookLessons,
  busuu,
  titles,
  units,
  completedLessonIds,
  completedUnitNums,
  completedBusuuLessonIds,
  onBack,
  onGrade,
}: Omit<GameProps, 'words'> & {
  workMode: WorkMode;
  bookLessons: Record<string, BookLesson>;
  busuu: BusuuData | null;
  titles: Record<string, string>;
  units: ReturnType<typeof useApp>['units'];
  completedLessonIds: Set<string>;
  completedUnitNums: Set<number>;
  completedBusuuLessonIds: Set<string>;
}) {
  const session = useSession();
  useGameMusic('ord');
  const [sents, setSents] = useState<UnitSentence[]>([]);
  const [idx, setIdx] = useState(0);
  const [picked, setPicked] = useState<string[]>([]);
  const [feedback, setFeedback] = useState<'ok' | 'bad' | null>(null);

  useEffect(() => {
    const okLen = (s: UnitSentence) => {
      const w = s.en.split(/\s+/);
      return w.length >= 3 && w.length <= 7;
    };
    if (workMode === 'busuu') {
      // جمل من دروس بوسو المكتملة فقط (مع احتياطي لو مفيش محتوى مكتمل)
      let scoped = extractBusuuSentenceGroups(busuu, completedBusuuLessonIds);
      if (!scoped.some((g) => g.sentences.some(okLen))) scoped = extractBusuuSentenceGroups(busuu);
      const all = scoped.flatMap((g) => g.sentences).filter(okLen);
      setSents(shuffle(all).slice(0, 10));
    } else if (workMode === 'book') {
      // جمل من الدروس المكتملة فقط (مع احتياطي لو مفيش محتوى مكتمل)
      let scoped = extractBookSentenceGroups(bookLessons, titles, completedLessonIds);
      if (!scoped.some((g) => g.sentences.some(okLen))) scoped = extractBookSentenceGroups(bookLessons, titles);
      const all = scoped.flatMap((g) => g.sentences).filter(okLen);
      setSents(shuffle(all).slice(0, 10));
    } else {
      void loadUnitSentences().then((groups) => {
        const scoped = groups.filter((g) => completedUnitNums.has(g.unit));
        const source = scoped.some((g) => g.sentences.some(okLen)) ? scoped : groups;
        const all = formatPlatformSentenceGroups(source, units).flatMap((g) => g.sentences).filter(okLen);
        setSents(shuffle(all).slice(0, 10));
      });
    }
  }, [workMode, bookLessons, busuu, titles, units, completedLessonIds, completedUnitNums, completedBusuuLessonIds]);

  const cur = sents[idx];
  const targetTokens = useMemo(() => (cur ? cur.en.replace(/[.,!?]/g, '').split(/\s+/) : []), [cur]);
  const shuffledTokens = useMemo(() => shuffle(targetTokens), [targetTokens]);
  const done = sents.length > 0 && idx >= sents.length;

  function check() {
    if (!cur || feedback || picked.length !== targetTokens.length) return;
    const ok = picked.join(' ').toLowerCase() === targetTokens.join(' ').toLowerCase();
    onGrade(cur.id, ok, { kind: 'game', question: cur.ar, said: picked.join(' '), right: targetTokens.join(' ') });
    session.register(ok);
    setFeedback(ok ? 'ok' : 'bad');
    if (ok) speakEnglish(cur.en);
    window.setTimeout(() => {
      setFeedback(null);
      setPicked([]);
      if (ok) setIdx((i) => i + 1);
    }, ok ? 850 : 700);
  }

  if (done) {
    return (
      <div className="flex flex-col gap-5">
        <GameTopBar title="رتّب الجملة" onBack={onBack} />
        <ResultScreen
          title="أحسنت! رتّبت كل الجمل"
          stars={session.accuracy >= 90 ? 3 : session.accuracy >= 65 ? 2 : 1}
          outcome={session.accuracy >= 50 ? 'win' : 'lose'}
          stats={[
            { label: 'نقاط', value: toArabicDigits(session.score) },
            { label: 'دقة', value: `${toArabicDigits(session.accuracy)}%` },
            { label: 'أفضل كومبو', value: `${toArabicDigits(session.bestStreak)}x` },
          ]}
          onBack={onBack}
        />
      </div>
    );
  }

  if (!cur) {
    return (
      <div className="flex flex-col gap-5">
        <GameTopBar title="رتّب الجملة" onBack={onBack} />
        <div className="card-le p-6">
          <div className="mx-auto h-4 w-2/3 animate-pulse rounded bg-[var(--surface-2)]" />
          <div className="mt-4 h-14 animate-pulse rounded-2xl bg-[var(--surface-2)]" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <GameTopBar title="رتّب الجملة" right={`${toArabicDigits(idx + 1)} / ${toArabicDigits(sents.length)}`} onBack={onBack} />
      <GameHud session={session} progress={(idx / Math.max(1, sents.length)) * 100} />
      <div className="card-le p-5">
        <p className="text-center text-sm font-bold text-[var(--text-muted)]">{cur.ar}</p>
        <div
          className={`mt-4 flex min-h-[56px] flex-wrap items-center justify-center gap-2 rounded-2xl border border-dashed p-3 transition-colors ${
            feedback === 'bad'
              ? 'animate-shake border-[var(--rose)] bg-[var(--rose-soft)]'
              : feedback === 'ok'
                ? 'border-[var(--mint)] bg-[var(--mint-soft)]'
                : 'border-[var(--brand)]/50 bg-[var(--surface-soft)]'
          }`}
          dir="ltr"
        >
          {picked.length === 0 && <span className="text-xs font-bold text-[var(--text-subtle)]">اضغط الكلمات بالترتيب الصح</span>}
          {picked.map((tok, i) => (
            <button
              key={`${tok}-${i}`}
              type="button"
              disabled={Boolean(feedback)}
              onClick={() => setPicked((p) => p.filter((_, j) => j !== i))}
              className="rounded-xl bg-[var(--brand)] px-3 py-1.5 font-latin text-sm font-extrabold text-white transition-transform active:scale-95"
            >
              {tok}
            </button>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2" dir="ltr">
          {shuffledTokens.map((tok, i) => (
            <button
              key={`${tok}-${i}`}
              type="button"
              disabled={Boolean(feedback)}
              onClick={() => setPicked((p) => [...p, tok])}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 font-latin text-sm font-extrabold text-[var(--text)] transition-all hover:border-[var(--brand)] active:scale-95"
            >
              {tok}
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={check}
          disabled={picked.length !== targetTokens.length || Boolean(feedback)}
          className="btn-brand mt-5 w-full py-3.5 text-sm disabled:opacity-50"
        >
          تحقّق من الترتيب
        </button>
      </div>
    </div>
  );
}

/* 10. Fill-in-the-blank Sentence Gap Game — strictly scoped to completed book or platform */
function SentenceGapGame({
  workMode,
  bookLessons,
  busuu,
  titles,
  units,
  words,
  completedLessonIds,
  completedUnitNums,
  completedBusuuLessonIds,
  onBack,
  onGrade,
}: GameProps & {
  workMode: WorkMode;
  bookLessons: Record<string, BookLesson>;
  busuu: BusuuData | null;
  titles: Record<string, string>;
  units: ReturnType<typeof useApp>['units'];
  completedLessonIds: Set<string>;
  completedUnitNums: Set<number>;
  completedBusuuLessonIds: Set<string>;
}) {
  const session = useSession();
  useGameMusic('sg');
  const { reveal, stateFor, revealState } = useReveal(780);
  const [sents, setSents] = useState<UnitSentence[]>([]);
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const okLen = (s: UnitSentence) => s.en.split(/\s+/).length >= 4;
    if (workMode === 'busuu') {
      // جمل من دروس بوسو المكتملة فقط (مع احتياطي لو مفيش محتوى مكتمل)
      let scoped = extractBusuuSentenceGroups(busuu, completedBusuuLessonIds);
      if (!scoped.some((g) => g.sentences.some(okLen))) scoped = extractBusuuSentenceGroups(busuu);
      const all = scoped.flatMap((g) => g.sentences).filter(okLen);
      setSents(shuffle(all).slice(0, 10));
    } else if (workMode === 'book') {
      // جمل من الدروس المكتملة فقط (مع احتياطي لو مفيش محتوى مكتمل)
      let scoped = extractBookSentenceGroups(bookLessons, titles, completedLessonIds);
      if (!scoped.some((g) => g.sentences.some(okLen))) scoped = extractBookSentenceGroups(bookLessons, titles);
      const all = scoped.flatMap((g) => g.sentences).filter(okLen);
      setSents(shuffle(all).slice(0, 10));
    } else {
      void loadUnitSentences().then((groups) => {
        const scoped = groups.filter((g) => completedUnitNums.has(g.unit));
        const source = scoped.some((g) => g.sentences.some(okLen)) ? scoped : groups;
        const all = formatPlatformSentenceGroups(source, units).flatMap((g) => g.sentences).filter(okLen);
        setSents(shuffle(all).slice(0, 10));
      });
    }
  }, [workMode, bookLessons, busuu, titles, units, completedLessonIds, completedUnitNums, completedBusuuLessonIds]);

  const cur = sents[idx];
  const tokens = cur ? cur.en.replace(/[.,!?]/g, '').split(/\s+/) : [];
  const gapPos = Math.min(Math.max(1, tokens.length - 2), 2);
  const answer = tokens[gapPos] || '';
  const displaySent = tokens.map((t, i) => (i === gapPos ? '______' : t)).join(' ');

  const options = useMemo(() => {
    if (!answer) return [];
    const distractors = sampleWords(words, 3).map((w) => w.en.split(' ')[0]);
    return shuffle([answer, ...distractors]);
  }, [answer, words]);

  const done = sents.length > 0 && idx >= sents.length;

  const timeLeft = useCountdown(
    15,
    Boolean(cur) && !revealState,
    () => {
      if (!cur) return;
      onGrade(cur.id, false, { kind: 'game', question: displaySent, right: answer });
      session.register(false);
      setIdx((n) => n + 1);
    },
    `${workMode}-${idx}`
  );

  function choose(opt: string, i: number) {
    if (!cur || revealState) return;
    const ok = opt.toLowerCase() === answer.toLowerCase();
    onGrade(cur.id, ok, { kind: 'game', question: displaySent, said: opt, right: answer });
    session.register(ok);
    reveal(i, ok, () => setIdx((n) => n + 1));
  }

  if (done) {
    return (
      <div className="flex flex-col gap-5">
        <GameTopBar title="الجملة الناقصة" onBack={onBack} />
        <ResultScreen
          title="ممتاز! أكملت كل الجمل"
          stars={session.accuracy >= 90 ? 3 : session.accuracy >= 65 ? 2 : 1}
          outcome={session.accuracy >= 50 ? 'win' : 'lose'}
          stats={[
            { label: 'نقاط', value: toArabicDigits(session.score) },
            { label: 'دقة', value: `${toArabicDigits(session.accuracy)}%` },
            { label: 'أفضل كومبو', value: `${toArabicDigits(session.bestStreak)}x` },
          ]}
          onBack={onBack}
        />
      </div>
    );
  }

  if (!cur) {
    return (
      <div className="flex flex-col gap-5">
        <GameTopBar title="الجملة الناقصة" onBack={onBack} />
        <div className="card-le p-6">
          <div className="mx-auto h-4 w-2/3 animate-pulse rounded bg-[var(--surface-2)]" />
          <div className="mt-4 grid grid-cols-2 gap-2.5">
            <div className="h-12 animate-pulse rounded-xl bg-[var(--surface-2)]" />
            <div className="h-12 animate-pulse rounded-xl bg-[var(--surface-2)]" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <GameTopBar title="الجملة الناقصة" right={`${toArabicDigits(idx + 1)} / ${toArabicDigits(sents.length)}`} onBack={onBack} />
      <GameHud session={session} progress={(idx / Math.max(1, sents.length)) * 100} timer={timeLeft} timerTotal={15} />
      <div className="card-le p-6 text-center">
        <p className="text-xs font-bold text-[var(--text-muted)]">{cur.ar}</p>
        <div className="mt-4 font-latin text-xl font-extrabold text-[var(--brand)]" dir="ltr">
          {displaySent}
        </div>
        <div className="mt-5 grid grid-cols-2 gap-2.5" dir="ltr">
          {options.map((opt, i) => (
            <ChoiceButton key={`${opt}-${i}`} state={stateFor(i)} disabled={Boolean(revealState)} onClick={() => choose(opt, i)} className="font-latin">
              {opt}
            </ChoiceButton>
          ))}
        </div>
      </div>
    </div>
  );
}
