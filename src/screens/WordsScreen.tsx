import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ClipboardCheck,
  Lock,
  RotateCcw,
  Search,
  Volume2,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { loadBookLessons, loadBusuu, loadTitles, loadUnitSentences, loadZeroImages } from '@/lib/dataLoader';
import {
  extractAllBookWords,
  extractBookSentenceGroups,
  extractBusuuSentenceGroups,
  extractBusuuWords,
  formatPlatformSentenceGroups,
  groupPlatformWordsByUnit,
  isBookMode,
  isBusuuMode,
  type EnhancedWordItem,
  type ModeSentenceGroup,
  type WordGroup,
} from '@/lib/contentFilter';
import { getDueWords, softMatchAnswer, toArabicDigits } from '@/lib/srs';
import { speakEnglish } from '@/lib/audio';
import { PageHeader } from '@/components/ui/PageHeader';
import { MicButton } from '@/components/ui/MicButton';
import type { BookLesson, BusuuData, UnitSentence, ZeroImgData } from '@/types';

type SubTab = 'words' | 'sentences';
type SessionMode = null | 'learn' | 'review' | 'mistakes' | 'test';

function arNorm(x: string): string {
  return String(x || '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/[ىئ]/g, 'ي')
    .replace(/ؤ/g, 'و')
    .toLowerCase()
    .trim();
}

export function WordsScreen() {
  const { words: platformWords, units, state, navParams, recordGrade, showFeedback, markLessonDone } = useApp();
  const book = isBookMode(state.workMode);
  const busuu = isBusuuMode(state.workMode);

  const [tab, setTab] = useState<SubTab>('words');
  const [query, setQuery] = useState('');
  const [bookLessons, setBookLessons] = useState<Record<string, BookLesson>>({});
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [zeroImg, setZeroImg] = useState<ZeroImgData | null>(null);
  const [platformSents, setPlatformSents] = useState<ModeSentenceGroup[]>([]);
  const [busuuData, setBusuuData] = useState<BusuuData | null>(null);
  // صفحات مستقلة لمجموعات الكلمات والجمل (بدل الأكورديون المزدحم داخل الكارت)
  const [wordGroupPage, setWordGroupPage] = useState<{
    title: string;
    items: EnhancedWordItem[];
    lessonKey?: string;
  } | null>(null);
  const [sentGroupPage, setSentGroupPage] = useState<{ label: string; sentences: UnitSentence[] } | null>(null);
  const [sessionMode, setSessionMode] = useState<SessionMode>(navParams.mode || null);
  const [idx, setIdx] = useState(0);
  const [answer, setAnswer] = useState('');
  const [sessionDone, setSessionDone] = useState(false);
  // نطاق اختبار درس/مجموعة معيّنة (كلمات أو جمل)
  const [wordScope, setWordScope] = useState<{ title: string; words: EnhancedWordItem[]; lessonKey?: string } | null>(null);
  const [sessionErrors, setSessionErrors] = useState(0);
  const [sentTest, setSentTest] = useState<{ label: string; items: UnitSentence[] } | null>(null);
  const [sentIdx, setSentIdx] = useState(0);
  const [sentAnswer, setSentAnswer] = useState('');
  const [sentDone, setSentDone] = useState(false);
  const passRef = useRef(false);

  // صفّر عدّاد أخطاء الجلسة عند بدء جلسة جديدة أو نطاق جديد
  useEffect(() => {
    setSessionErrors(0);
    passRef.current = false;
  }, [sessionMode, wordScope]);

  // عند إنهاء اختبار درس بنجاح (≤ ٢٠٪ أخطاء) يُحفظ الدرس كمُجتاز ويُفتح التالي
  useEffect(() => {
    if (!sessionDone || passRef.current) return;
    const scope = wordScope;
    if (!scope?.lessonKey || scope.words.length === 0) return;
    if (sessionErrors <= Math.floor(scope.words.length * 0.2)) {
      passRef.current = true;
      markLessonDone(scope.lessonKey);
    }
  }, [sessionDone, sessionErrors, wordScope, markLessonDone]);

  useEffect(() => {
    setQuery('');
    setSessionMode(null);
    setWordGroupPage(null);
    setSentGroupPage(null);
    setWordScope(null);
    setSentTest(null);
  }, [state.workMode]);

  useEffect(() => {
    if (navParams.mode) {
      setSessionMode(navParams.mode);
      setIdx(0);
      setAnswer('');
      setSessionDone(false);
    }
  }, [navParams.mode]);

  useEffect(() => {
    void Promise.all([loadBookLessons(), loadTitles(), loadZeroImages(), loadUnitSentences(), loadBusuu()]).then(
      ([bl, ti, zi, us, bu]) => {
        setBookLessons(bl);
        setTitles(ti);
        setZeroImg(zi);
        setPlatformSents(formatPlatformSentenceGroups(us, units));
        setBusuuData(bu);
      }
    );
  }, [units]);

  // Strict Book vs Platform word sets (images attached inline, NO separate images tab!)
  const bookData = useMemo(
    () => extractAllBookWords(bookLessons, titles, zeroImg),
    [bookLessons, titles, zeroImg]
  );

  const busuuData2 = useMemo(() => extractBusuuWords(busuuData), [busuuData]);
  const busuuSents = useMemo(() => extractBusuuSentenceGroups(busuuData), [busuuData]);

  const activeWords = useMemo<EnhancedWordItem[]>(
    () => (busuu ? busuuData2.flat : book ? bookData.flat : platformWords.map((w) => ({ ...w }))),
    [busuu, busuuData2.flat, book, bookData.flat, platformWords]
  );

  const activeWordGroups = useMemo<WordGroup[]>(
    () => (busuu ? busuuData2.groups : book ? bookData.groups : groupPlatformWordsByUnit(platformWords, units)),
    [busuu, busuuData2.groups, book, bookData.groups, platformWords, units]
  );

  const activeSentences = useMemo<ModeSentenceGroup[]>(
    () => (busuu ? busuuSents : book ? extractBookSentenceGroups(bookLessons, titles) : platformSents),
    [busuu, busuuSents, book, bookLessons, titles, platformSents]
  );

  const searchWords = useMemo(() => {
    const raw = query.trim();
    if (!raw) return null;
    const qEn = raw.toLowerCase();
    const qAr = arNorm(raw);
    return activeWords
      .filter((w) => w.en.toLowerCase().includes(qEn) || arNorm(w.ar).includes(qAr) || arNorm(w.ta).includes(qAr))
      .slice(0, 60);
  }, [activeWords, query]);

  const searchSents = useMemo(() => {
    const raw = query.trim();
    if (!raw) return null;
    const qEn = raw.toLowerCase();
    const qAr = arNorm(raw);
    const hits: Array<{ id: string; en: string; ar: string; label: string }> = [];
    for (const g of activeSentences) {
      for (const s of g.sentences) {
        if (s.en.toLowerCase().includes(qEn) || arNorm(s.ar).includes(qAr)) {
          hits.push({ ...s, label: g.label });
          if (hits.length >= 60) return hits;
        }
      }
    }
    return hits;
  }, [activeSentences, query]);

  // معرّفات كلمات الحلقات/الدروس اللي خلّصتها فعلاً (لتقييد المراجعة عليها فقط)
  const completedGroupWordIds = useMemo(() => {
    const ids = new Set<string>();
    for (const grp of activeWordGroups) {
      let key: string | null = null;
      if (busuu) {
        key = grp.key;
      } else if (book) {
        key = grp.key.startsWith('ep:') ? grp.key.slice(3) : null;
      } else {
        const n = grp.items[0]?.unitNum;
        const u = n ? units.find((x) => x.n === n) : undefined;
        key = u ? `unit:${u.id}` : null;
      }
      if (key && state.lessons[key]?.done) {
        for (const w of grp.items) ids.add(String(w.id));
      }
    }
    return ids;
  }, [activeWordGroups, busuu, book, units, state.lessons]);

  const sessionPool = useMemo<EnhancedWordItem[]>(() => {
    // لو في نطاق درس محدّد، الجلسة عليه فقط
    const scopePool = wordScope?.words?.length ? wordScope.words : activeWords;

    // تعلّم جديد: كلمات لم تُرَ بعد فقط (استثناء مقصود لفتح كلمات جديدة)
    if (sessionMode === 'learn') {
      const unseen = scopePool.filter((w) => !state.words[String(w.id)] || state.words[String(w.id)].box < 0);
      return (unseen.length > 0 ? unseen : scopePool).slice(0, 12);
    }

    // دفتر الأخطاء له صفحة مستقلة الآن (MistakesScreen)

    // المراجعة: كلمات الحلقات اللي خلّصتها فقط
    if (sessionMode === 'review') {
      const completedPool = scopePool.filter((w) => completedGroupWordIds.has(String(w.id)));
      return getDueWords(completedPool, state).slice(0, 20);
    }

    // الاختبار: من المحتوى المُنجَز فقط (كلمات اتعلّمتها فعلاً)
    const learnedPool = scopePool.filter((w) => (state.words[String(w.id)]?.box ?? -1) >= 0);
    const pool = learnedPool.length > 0 ? learnedPool : scopePool;
    const shuffled = [...pool].sort(() => Math.random() - 0.5);
    return wordScope?.words?.length ? shuffled : shuffled.slice(0, 12);
  }, [sessionMode, activeWords, wordScope, state, completedGroupWordIds]);

  // ── اختبار جمل مجموعة معيّنة (ترجمة من العربي للإنجليزي) ─────────────────
  if (sentTest) {
    const current = sentTest.items[sentIdx];

    if (sentDone || !current) {
      return (
        <div className="card-le p-8 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--mint-soft)] text-[var(--mint)]">
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <h2 className="mt-4 text-2xl font-extrabold text-[var(--text)]">عاش! خلّصت اختبار الجمل</h2>
          <p className="mt-2 text-sm font-semibold text-[var(--text-muted)]">
            {toArabicDigits(sentTest.items.length)} جملة · اتحسبت في تقدمك واتزامنت مع حسابك.
          </p>
          <button
            type="button"
            onClick={() => {
              setSentTest(null);
              setSentIdx(0);
              setSentDone(false);
            }}
            className="btn-brand btn-shine mt-6 px-8 py-3 text-sm"
          >
            رجوع للجمل
          </button>
        </div>
      );
    }

    const handleCheck = () => {
      if (!sentAnswer.trim()) return;
      const res = softMatchAnswer(sentAnswer, current.en);
      recordGrade(current.id, res.match, {
        kind: 'produce',
        question: current.ar,
        said: sentAnswer.trim(),
        right: current.en,
        reason: res.match ? '' : 'راجع ترتيب وكلمات الجملة',
      });
      if (res.match) {
        setSentAnswer('');
        if (sentIdx + 1 >= sentTest.items.length) setSentDone(true);
        else setSentIdx((i) => i + 1);
      } else {
        showFeedback({
          title: 'الجملة الصح',
          message: `معنى «${current.ar}» هو:`,
          detail: current.en,
          tone: 'error',
          onClose: () => {
            setSentAnswer('');
            if (sentIdx + 1 >= sentTest.items.length) setSentDone(true);
            else setSentIdx((i) => i + 1);
          },
        });
        speakEnglish(current.en);
      }
    };

    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setSentTest(null)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)]"
            aria-label="رجوع"
          >
            <ArrowRight className="h-5 w-5" />
          </button>
          <div className="truncate text-sm font-extrabold text-[var(--text)]">اختبار جمل: {sentTest.label}</div>
          <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-xs font-extrabold text-[var(--brand)]">
            {toArabicDigits(sentIdx + 1)} / {toArabicDigits(sentTest.items.length)}
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
          <div
            className="hero-gradient h-full rounded-full transition-all"
            style={{ width: `${((sentIdx + 1) / sentTest.items.length) * 100}%` }}
          />
        </div>

        <div className="card-le p-6 text-center">
          <p className="text-lg font-extrabold text-[var(--text)]">{current.ar}</p>
          <div className="mt-6 flex items-center gap-2">
            <input
              type="text"
              dir="ltr"
              value={sentAnswer}
              onChange={(e) => setSentAnswer(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCheck();
              }}
              placeholder="Type the English sentence..."
              className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3.5 text-center font-latin text-lg font-bold text-[var(--text)] outline-none focus:border-[var(--brand)]"
            />
            <MicButton onTranscript={(text) => setSentAnswer((prev) => (prev ? `${prev} ${text}` : text))} />
          </div>
          <div className="mt-4 flex gap-2">
            <button type="button" disabled={!sentAnswer.trim()} onClick={handleCheck} className="btn-brand btn-shine flex-1 py-3.5 text-sm disabled:opacity-60">
              تحقّق
            </button>
            <button
              type="button"
              onClick={() => speakEnglish(current.en)}
              className="flex h-[50px] w-[50px] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] text-[var(--brand)]"
              aria-label="اسمع الجملة"
            >
              <Volume2 className="h-5 w-5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (sessionMode) {
    const current = sessionPool[idx];

    if (sessionDone || !current) {
      const scopeTotal = wordScope?.words.length ?? 0;
      const scoped = Boolean(wordScope?.lessonKey) && scopeTotal > 0;
      const passedScoped = scoped && sessionErrors <= Math.floor(scopeTotal * 0.2);
      return (
        <div className="card-le p-8 text-center">
          <div
            className={`mx-auto flex h-16 w-16 items-center justify-center rounded-2xl ${
              scoped && !passedScoped
                ? 'bg-[var(--amber-soft)] text-[var(--amber)]'
                : 'bg-[var(--mint-soft)] text-[var(--mint)]'
            }`}
          >
            <CheckCircle2 className="h-9 w-9" />
          </div>
          <h2 className="mt-4 text-2xl font-extrabold text-[var(--text)]">
            {sessionPool.length === 0
              ? 'مفيش كلمات مستحقة دلوقتي!'
              : scoped
                ? passedScoped
                  ? 'نجحت في اختبار الدرس!'
                  : 'قريب أوي… جرّب الاختبار تاني'
                : 'عاش! خلّصت الجلسة'}
          </h2>
          <p className="mt-2 text-sm font-semibold text-[var(--text-muted)]">
            {scoped
              ? passedScoped
                ? 'اجتزت الاختبار — الدرس اللي بعده اتفتح، والتقدم محفوظ على حسابك.'
                : `محتاج ${toArabicDigits(Math.ceil(scopeTotal * 0.8))} إجابة صحيحة من ${toArabicDigits(scopeTotal)} عشان الدرس يتفتح.`
              : 'كل إجاباتك اتحسبت في المراجعة المتباعدة واتزامنت مع حسابك.'}
          </p>
          <button
            type="button"
            onClick={() => {
              setSessionMode(null);
              setWordScope(null);
              setIdx(0);
              setSessionDone(false);
            }}
            className="btn-brand btn-shine mt-6 px-8 py-3 text-sm"
          >
            رجوع للكلمات
          </button>
        </div>
      );
    }

    const handleCheck = () => {
      if (!answer.trim()) return;
      const res = softMatchAnswer(answer, current.en);
      recordGrade(String(current.id), res.match, {
        kind: 'produce',
        question: current.ar,
        said: answer.trim(),
        right: current.en,
        reason: res.match ? '' : 'راجع الإملاء والنطق',
      });

      if (res.match) {
        setAnswer('');
        if (idx + 1 >= sessionPool.length) setSessionDone(true);
        else setIdx((i) => i + 1);
      } else {
        setSessionErrors((e) => e + 1);
        showFeedback({
          title: 'الإجابة الصح',
          message: `معنى «${current.ar}» هو:`,
          detail: current.en,
          tone: 'error',
          onClose: () => {
            setAnswer('');
            if (idx + 1 >= sessionPool.length) setSessionDone(true);
            else setIdx((i) => i + 1);
          },
        });
        speakEnglish(current.en);
      }
    };

    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              setSessionMode(null);
              setWordScope(null);
            }}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)]"
            aria-label="رجوع"
          >
            <ArrowRight className="h-5 w-5" />
          </button>
          <div className="truncate text-sm font-extrabold text-[var(--text)]">
            {wordScope
              ? `اختبار: ${wordScope.title}`
              : sessionMode === 'learn'
                ? 'تعلّم كلمات جديدة'
                : sessionMode === 'review'
                  ? 'مراجعة مستحقة'
                  : 'اختبار المفردات'}
          </div>
          <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-xs font-extrabold text-[var(--brand)]">
            {toArabicDigits(idx + 1)} / {toArabicDigits(sessionPool.length)}
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
          <div className="hero-gradient h-full rounded-full transition-all" style={{ width: `${((idx + 1) / sessionPool.length) * 100}%` }} />
        </div>

        <div className="card-le p-6 text-center">
          <span className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-[11px] font-bold text-[var(--text-muted)]">
            {current.ta}
          </span>

          {current.img && sessionMode === 'learn' && (
            <img
              src={current.img}
              alt={current.en}
              loading="lazy"
              decoding="async"
              className={`mx-auto mt-4 h-36 w-36 rounded-2xl shadow-sm ${current.imgFit === 'cover' ? 'object-cover' : 'object-contain bg-[var(--surface-soft)] p-2'}`}
            />
          )}

          <h2 className="mt-4 text-3xl font-extrabold text-[var(--text)]">{current.ar}</h2>

          {sessionMode === 'learn' && (
            <div className="mt-4 rounded-2xl bg-[var(--brand-soft)] px-4 py-3">
              <div className="flex items-center justify-center gap-2">
                <span className="font-latin text-2xl font-extrabold text-[var(--brand)]" dir="ltr">
                  {current.en}
                </span>
                <button
                  type="button"
                  onClick={() => speakEnglish(current.en)}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-[var(--surface)] text-[var(--brand)] shadow-sm"
                  aria-label="نطق الكلمة"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
              {current.pr && <p className="mt-1 text-xs font-bold text-[var(--text-muted)]">النطق: {current.pr}</p>}
              {current.ex && (
                <p className="mt-2 text-xs font-semibold text-[var(--text)]" dir="ltr">
                  {current.ex}
                </p>
              )}
            </div>
          )}

          {sessionMode !== 'learn' ? (
            <>
              <div className="mt-6 flex items-center gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={answer}
                  onChange={(e) => setAnswer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') handleCheck();
                  }}
                  placeholder="Type the English word..."
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3.5 text-center font-latin text-lg font-bold text-[var(--text)] outline-none focus:border-[var(--brand)]"
                />
                <MicButton onTranscript={(text) => setAnswer((prev) => (prev ? `${prev} ${text}` : text))} />
              </div>
              <div className="mt-4 flex gap-2">
                <button type="button" disabled={!answer.trim()} onClick={handleCheck} className="btn-brand btn-shine flex-1 py-3.5 text-sm disabled:opacity-60">
                  تحقّق
                </button>
                <button
                  type="button"
                  onClick={() => speakEnglish(current.en)}
                  className="flex h-[50px] w-[50px] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] text-[var(--brand)]"
                  aria-label="اسمع تلميح النطق"
                >
                  <Volume2 className="h-5 w-5" />
                </button>
              </div>
              {sessionMode === 'review' && (
                <button
                  type="button"
                  onClick={() => {
                    recordGrade(String(current.id), true, { kind: 'recall', right: current.en });
                    if (idx + 1 >= sessionPool.length) setSessionDone(true);
                    else setIdx((i) => i + 1);
                  }}
                  className="mt-3 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--brand)]"
                >
                  فاكرها كويس — عدّي للّي بعدها
                </button>
              )}
            </>
          ) : (
            <button
              type="button"
              onClick={() => {
                recordGrade(String(current.id), true, { kind: 'recall', right: current.en });
                if (idx + 1 >= sessionPool.length) setSessionDone(true);
                else setIdx((i) => i + 1);
              }}
              className="btn-brand btn-shine mt-6 w-full py-3.5 text-sm"
            >
              فهمتها — الكلمة التالية
            </button>
          )}
        </div>
      </div>
    );
  }

  const dueCount = getDueWords(
    activeWords.filter((w) => completedGroupWordIds.has(String(w.id))),
    state
  ).length;
  const totalSentences = activeSentences.reduce((sum, g) => sum + g.count, 0);

  // مفتاح الدرس المقابل لمجموعة الكلمات (كتاب: ep:lessonId · منصة: unit:u.id)
  const lessonKeyForGroup = (grp: WordGroup): string | null => {
    if (busuu) return grp.key;
    if (book) return grp.key.startsWith('ep:') ? grp.key.slice(3) : null;
    const n = grp.items[0]?.unitNum;
    const u = n ? units.find((x) => x.n === n) : undefined;
    return u ? `unit:${u.id}` : null;
  };

  // الدرس مقفول لحد ما تنجح في اختبار الدرس اللي قبله
  const isGroupUnlocked = (i: number): boolean => {
    const key = lessonKeyForGroup(activeWordGroups[i]);
    if (key && state.lessons[key]?.done) return true;
    if (i === 0) return true;
    const prevKey = lessonKeyForGroup(activeWordGroups[i - 1]);
    if (!prevKey) return true;
    return !!state.lessons[prevKey]?.done;
  };

  const renderWordCard = (w: EnhancedWordItem) => {
    const p = state.words[String(w.id)];
    const mastered = (p?.box ?? -1) >= 3;
    const initial = String(w.en || '').trim().charAt(0).toUpperCase();
    return (
      <button
        key={w.id}
        type="button"
        onClick={() => speakEnglish(w.en)}
        className="card-le flex aspect-square flex-col overflow-hidden p-0 text-center transition-all hover:-translate-y-0.5 hover:border-[var(--brand)]/45"
      >
        <div className="relative flex flex-1 items-center justify-center overflow-hidden bg-[var(--surface-soft)]">
          {w.img ? (
            <img
              src={w.img}
              alt=""
              loading="lazy"
              decoding="async"
              className={`h-full w-full ${w.imgFit === 'cover' ? 'object-cover' : 'object-contain p-2'}`}
            />
          ) : (
            <span className="font-latin text-3xl font-extrabold text-[var(--brand)]" dir="ltr">
              {initial}
            </span>
          )}
          {mastered && (
            <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--mint)] text-white">
              <CheckCircle2 className="h-3.5 w-3.5" />
            </span>
          )}
          <span className="absolute bottom-1.5 left-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-[var(--surface)]/90 text-[var(--brand)] shadow-sm">
            <Volume2 className="h-3.5 w-3.5" />
          </span>
        </div>
        <div className="shrink-0 px-1.5 py-2">
          <div className="truncate font-latin text-sm font-extrabold text-[var(--text)]" dir="ltr">
            {w.en}
          </div>
          <div className="truncate text-[11px] font-bold text-[var(--text-muted)]">{w.ar}</div>
        </div>
      </button>
    );
  };

  /* ── صفحة مجموعة كلمات مستقلة (بدل الفتح الداخلي المزدحم) ───────────────── */
  if (wordGroupPage) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          onBack={() => setWordGroupPage(null)}
          title={wordGroupPage.title}
          eyebrow="مجموعة كلمات"
          icon={BookOpen}
          subtitle={`${toArabicDigits(wordGroupPage.items.length)} كلمة · اضغط أي كلمة لسماع نطقها`}
          actions={
            <button
              type="button"
              onClick={() => {
                setWordScope({
                  title: wordGroupPage.title,
                  words: wordGroupPage.items,
                  lessonKey: wordGroupPage.lessonKey,
                });
                setSessionMode('test');
                setIdx(0);
                setAnswer('');
                setSessionDone(false);
              }}
              className="btn-brand btn-shine inline-flex items-center gap-1.5 px-4 py-2 text-xs"
            >
              <ClipboardCheck className="h-4 w-4" />
              اختبار المجموعة
            </button>
          }
        />

        <div className="stagger grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
          {wordGroupPage.items.map(renderWordCard)}
        </div>
      </div>
    );
  }

  /* ── صفحة مجموعة جمل مستقلة ────────────────────────────────────────────── */
  if (sentGroupPage) {
    const testable = sentGroupPage.sentences.filter((s) => s.ar && s.en).slice(0, 10);
    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          onBack={() => setSentGroupPage(null)}
          title={sentGroupPage.label}
          eyebrow="مجموعة جمل"
          icon={BookOpen}
          subtitle={`${toArabicDigits(sentGroupPage.sentences.length)} جملة · اضغط أي جملة لسماعها`}
          actions={
            <button
              type="button"
              disabled={testable.length === 0}
              onClick={() => {
                setSentTest({ label: sentGroupPage.label, items: testable });
                setSentIdx(0);
                setSentAnswer('');
                setSentDone(false);
              }}
              className="btn-brand btn-shine inline-flex items-center gap-1.5 px-4 py-2 text-xs disabled:opacity-50"
            >
              <ClipboardCheck className="h-4 w-4" />
              اختبار المجموعة
            </button>
          }
        />

        <div className="card-le divide-y divide-[var(--border)] overflow-hidden">
          {sentGroupPage.sentences.slice(0, 40).map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="font-latin text-sm font-bold text-[var(--text)]" dir="ltr">
                  {s.en}
                </div>
                {s.ar && <div className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">{s.ar}</div>}
              </div>
              <button
                type="button"
                onClick={() => speakEnglish(s.en)}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand)]"
                aria-label="نطق الجملة"
              >
                <Volume2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title={busuu ? 'كلمات وجمل بوسو' : book ? 'كلمات وجمل الكتاب' : 'كلمات وجمل المنصة'}
        eyebrow="بنك الكلمات"
        icon={BookOpen}
        subtitle={
          busuu
            ? `بوسو A1 (٣٧ فصل) · ${toArabicDigits(activeWords.length)} كلمة · ${toArabicDigits(totalSentences)} جملة`
            : book
              ? `كتاب إبراهيم عادل (٦ مسارات) · ${toArabicDigits(activeWords.length)} كلمة · ${toArabicDigits(totalSentences)} جملة`
              : `بنك المنصة (٤٥ وحدة) · ${toArabicDigits(activeWords.length)} كلمة · ${toArabicDigits(totalSentences)} جملة`
        }
      />

      {/* Strictly TWO clean tabs: كلمات | جمل (images appear inline on words automatically!) */}
      <div className="grid grid-cols-2 rounded-2xl bg-[var(--surface-2)] p-1">
        <button
          type="button"
          onClick={() => {
            setTab('words');
            setWordGroupPage(null);
            setSentGroupPage(null);
          }}
          className={`rounded-xl py-2.5 text-sm font-extrabold transition-all ${
            tab === 'words' ? 'bg-[var(--brand)] text-white shadow-sm' : 'text-[var(--text-muted)]'
          }`}
        >
          كلمات ({toArabicDigits(activeWords.length)})
        </button>
        <button
          type="button"
          onClick={() => {
            setTab('sentences');
            setWordGroupPage(null);
            setSentGroupPage(null);
          }}
          className={`rounded-xl py-2.5 text-sm font-extrabold transition-all ${
            tab === 'sentences' ? 'bg-[var(--brand)] text-white shadow-sm' : 'text-[var(--text-muted)]'
          }`}
        >
          جمل ({toArabicDigits(totalSentences)})
        </button>
      </div>

      {/* Search scoped to active mode */}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-subtle)]" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={
            tab === 'words'
              ? busuu
                ? 'ابحث في كلمات بوسو...'
                : book
                  ? 'ابحث في كلمات الكتاب...'
                  : 'ابحث في كلمات المنصة...'
              : busuu
                ? 'ابحث في جمل بوسو...'
                : book
                  ? 'ابحث في جمل الكتاب...'
                  : 'ابحث في جمل المنصة...'
          }
          className="w-full rounded-2xl border border-[var(--border)] bg-[var(--surface)] py-3 pr-10 pl-4 text-sm font-semibold text-[var(--text)] outline-none focus:border-[var(--brand)]"
        />
      </div>

      {tab === 'words' ? (
        <>
          <div className="stagger grid grid-cols-3 gap-2.5">
            <button
              type="button"
              onClick={() => {
                setWordScope(null);
                setSessionMode('learn');
                setIdx(0);
                setSessionDone(false);
              }}
              className="btn-brand btn-shine px-2 py-3 text-xs"
            >
              تعلّم جديد
            </button>
            <button
              type="button"
              onClick={() => {
                setWordScope(null);
                setSessionMode('review');
                setIdx(0);
                setSessionDone(false);
              }}
              className="flex items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-3 text-xs font-extrabold text-[var(--brand)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>مراجعة ({toArabicDigits(dueCount)})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setWordScope(null);
                setSessionMode('test');
                setIdx(0);
                setSessionDone(false);
              }}
              className="flex items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-3 text-xs font-extrabold text-[var(--mint)]"
            >
              <ClipboardCheck className="h-3.5 w-3.5" />
              <span>اختبار</span>
            </button>
          </div>

          {searchWords ? (
            searchWords.length === 0 ? (
              <div className="card-le p-8 text-center text-sm font-bold text-[var(--text-muted)]">
                مفيش نتيجة — جرّب كلمة تانية.
              </div>
            ) : (
              <div className="stagger grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {searchWords.map(renderWordCard)}
              </div>
            )
          ) : (
            <div className="stagger flex flex-col gap-3">
              {activeWordGroups.map((grp, gi) => {
                const unlocked = isGroupUnlocked(gi);
                const lessonKey = lessonKeyForGroup(grp);
                const done = !!lessonKey && !!state.lessons[lessonKey]?.done;

                if (!unlocked) {
                  return (
                    <section key={grp.key} className="card-le flex items-center gap-3 p-3.5 opacity-70">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-2)] text-[var(--text-subtle)]">
                        <Lock className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-extrabold text-[var(--text-muted)]">{grp.title}</div>
                        <div className="mt-0.5 text-[11px] font-bold text-[var(--text-subtle)]">
                          مقفول · نجّح في اختبار الدرس السابق عشان يفتح
                        </div>
                      </div>
                      <span className="shrink-0 rounded-full bg-[var(--surface-2)] px-2.5 py-0.5 text-[11px] font-bold text-[var(--text-subtle)]">
                        {toArabicDigits(grp.items.length)} كلمة
                      </span>
                    </section>
                  );
                }

                return (
                  <section key={grp.key} className="card-le p-3">
                    <div className="flex w-full items-center gap-2.5">
                      <span
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                          done ? 'bg-[var(--mint-soft)] text-[var(--mint)]' : 'bg-[var(--brand-soft)] text-[var(--brand)]'
                        }`}
                      >
                        {done ? <CheckCircle2 className="h-5 w-5" /> : <BookOpen className="h-5 w-5" />}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setWordGroupPage({ title: grp.title, items: grp.items, lessonKey: lessonKey || undefined })
                        }
                        className="flex min-w-0 flex-1 items-center justify-between gap-2 text-right"
                        aria-label={`فتح مجموعة ${grp.title}`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-extrabold text-[var(--brand)]">{grp.title}</span>
                          <span className="mt-0.5 block truncate text-[11px] font-bold text-[var(--text-muted)]">
                            {toArabicDigits(grp.items.length)} كلمة{done ? ' · تم اجتياز الاختبار' : ''}
                          </span>
                        </span>
                        <ChevronLeft className="h-5 w-5 shrink-0 text-[var(--text-subtle)]" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setWordScope({ title: grp.title, words: grp.items, lessonKey: lessonKey || undefined });
                          setSessionMode('test');
                          setIdx(0);
                          setAnswer('');
                          setSessionDone(false);
                        }}
                        className="flex shrink-0 items-center gap-1 rounded-lg bg-[var(--mint-soft)] px-2.5 py-1.5 text-[11px] font-extrabold text-[var(--mint)] transition-colors hover:brightness-95"
                        aria-label={`اختبار كلمات ${grp.title}`}
                      >
                        <ClipboardCheck className="h-3.5 w-3.5" />
                        اختبار
                      </button>
                    </div>
                  </section>
                );
              })}
            </div>
          )}
        </>
      ) : searchSents ? (
        <div className="card-le divide-y divide-[var(--border)] overflow-hidden">
          {searchSents.length === 0 ? (
            <div className="p-8 text-center text-sm font-bold text-[var(--text-muted)]">مفيش جملة مطابقة.</div>
          ) : (
            searchSents.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-extrabold text-[var(--brand)]">{s.label}</div>
                  <div className="mt-0.5 font-latin text-sm font-bold text-[var(--text)]" dir="ltr">
                    {s.en}
                  </div>
                  {s.ar && <div className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">{s.ar}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => speakEnglish(s.en)}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand)]"
                  aria-label="نطق الجملة"
                >
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="stagger flex flex-col gap-3">
          {activeSentences.length === 0 ? (
            <div className="card-le p-8 text-center text-sm font-bold text-[var(--text-muted)]">جاري تحميل الجمل...</div>
          ) : (
            activeSentences.map((grp) => (
              <section key={grp.key} className="card-le p-3">
                <div className="flex w-full items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => setSentGroupPage({ label: grp.label, sentences: grp.sentences })}
                    className="flex min-w-0 flex-1 items-center justify-between gap-2 text-right"
                    aria-label={`فتح مجموعة ${grp.label}`}
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-extrabold text-[var(--brand)]">{grp.label}</span>
                      <span className="mt-0.5 block truncate text-[11px] font-bold text-[var(--text-muted)]">
                        {toArabicDigits(grp.count)} جملة
                      </span>
                    </span>
                    <ChevronLeft className="h-5 w-5 shrink-0 text-[var(--text-subtle)]" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const testable = grp.sentences.filter((s) => s.ar && s.en).slice(0, 10);
                      if (testable.length === 0) {
                        showFeedback({
                          title: 'مفيش جمل للاختبار',
                          message: 'هذه المجموعة لا تحتوي على جمل قابلة للاختبار.',
                          tone: 'error',
                        });
                        return;
                      }
                      setSentTest({ label: grp.label, items: testable });
                      setSentIdx(0);
                      setSentAnswer('');
                      setSentDone(false);
                    }}
                    className="flex shrink-0 items-center gap-1 rounded-lg bg-[var(--brand-soft)] px-2.5 py-1.5 text-[11px] font-extrabold text-[var(--brand)] transition-colors hover:brightness-95"
                    aria-label={`اختبار جمل ${grp.label}`}
                  >
                    <ClipboardCheck className="h-3.5 w-3.5" />
                    اختبار
                  </button>
                </div>
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
}
