import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, CheckCircle2, NotebookPen, RotateCcw, Sparkles, Trash2, Volume2 } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { loadBookLessons, loadTitles, loadZeroImages } from '@/lib/dataLoader';
import { extractAllBookWords } from '@/lib/contentFilter';
import { shuffle, softMatchAnswer, toArabicDigits } from '@/lib/srs';
import { speakEnglish } from '@/lib/audio';
import { PageHeader } from '@/components/ui/PageHeader';
import { MicButton } from '@/components/ui/MicButton';
import type { BookLesson, ZeroImgData } from '@/types';

interface WordInfo {
  en: string;
  ar: string;
  ta?: string;
  pr?: string;
}

/**
 * دفتر الأخطاء — صفحة منفصلة:
 * • مراجعة الأخطاء (كلمة: اختيار من متعدد · جملة/قاعدة: كتابة) لحد ما تتمكّن منها فتتحذف تلقائياً.
 * • قائمة كاملة بالأخطاء مع النطق والحذف اليدوي.
 */
export function MistakesScreen() {
  const { state, words, recordGrade, updateState, navigate } = useApp();

  const [bookLessons, setBookLessons] = useState<Record<string, BookLesson>>({});
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [zeroImg, setZeroImg] = useState<ZeroImgData | null>(null);

  const [drilling, setDrilling] = useState(false);
  const [queue, setQueue] = useState<string[]>([]);
  const [qi, setQi] = useState(0);
  const [typed, setTyped] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [result, setResult] = useState<'ok' | 'bad' | null>(null);
  const [startCount, setStartCount] = useState(0);
  const revealTimer = useRef<number | null>(null);

  // نظّف المؤقّت المعلّق عند مغادرة الشاشة
  useEffect(() => () => {
    if (revealTimer.current) window.clearTimeout(revealTimer.current);
  }, []);

  useEffect(() => {
    void Promise.all([loadBookLessons(), loadTitles(), loadZeroImages()]).then(([bl, ti, zi]) => {
      setBookLessons(bl);
      setTitles(ti);
      setZeroImg(zi);
    });
  }, []);

  // خريطة الكلمات (منصة + كتاب) لبناء أسئلة صحيحة لأخطاء الكلمات
  const wordMap = useMemo(() => {
    const map = new Map<string, WordInfo>();
    for (const w of words) map.set(String(w.id), { en: w.en, ar: w.ar, ta: w.ta, pr: w.pr });
    const data = extractAllBookWords(bookLessons, titles, zeroImg);
    for (const w of data.flat) map.set(String(w.id), { en: w.en, ar: w.ar, ta: w.ta, pr: w.pr });
    return map;
  }, [words, bookLessons, titles, zeroImg]);

  const list = useMemo(
    () => Object.values(state.mistakes).sort((a, b) => b.count - a.count || b.t - a.t),
    [state.mistakes]
  );

  const allEns = useMemo(() => {
    const set = new Set<string>();
    for (const info of wordMap.values()) if (info.en) set.add(info.en);
    return Array.from(set);
  }, [wordMap]);

  const remaining = list.length;
  const mastered = Math.max(0, startCount - remaining);

  const removeMistake = (id: string) => {
    updateState((prev) => {
      if (!prev.mistakes[id]) return prev;
      const mistakes = { ...prev.mistakes };
      delete mistakes[id];
      return { ...prev, mistakes, bookDeleted: { ...prev.bookDeleted, [id]: Date.now() } };
    });
  };

  const fmtDate = (t: number) => new Date(t).toLocaleDateString('ar-EG', { day: 'numeric', month: 'short' });

  const startDrill = () => {
    setQueue(list.map((m) => m.id));
    setQi(0);
    setTyped('');
    setPicked(null);
    setResult(null);
    setStartCount(list.length);
    setDrilling(true);
  };

  const curId = queue[qi];
  const cur = curId ? state.mistakes[curId] : undefined;
  const curWord = curId ? wordMap.get(curId) : undefined;

  // لو العنصر اتحذف (اتمكّن) عدّي للي بعده تلقائياً
  useEffect(() => {
    if (!drilling || qi >= queue.length) return;
    if (!state.mistakes[queue[qi]]) {
      const t = window.setTimeout(() => setQi((i) => i + 1), 220);
      return () => window.clearTimeout(t);
    }
  }, [drilling, qi, queue, state.mistakes]);

  const options = useMemo(() => {
    if (!curWord) return [];
    const pool = allEns.filter((e) => e !== curWord.en);
    const pick: string[] = [];
    while (pick.length < 3 && pool.length > 0) {
      pick.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    }
    return shuffle([curWord.en, ...pick]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [curId, allEns]);

  const answer = (choice: string, ok: boolean) => {
    if (!cur || result) return;
    const expected = curWord ? curWord.en : cur.right;
    setPicked(choice);
    setResult(ok ? 'ok' : 'bad');
    recordGrade(cur.id, ok, {
      kind: curWord ? 'produce' : 'recall',
      question: curWord ? curWord.ar : cur.q,
      said: choice,
      right: expected,
      reason: ok ? '' : 'راجعها مرة كمان لحد ما تثبت',
    });
    revealTimer.current = window.setTimeout(() => {
      setPicked(null);
      setResult(null);
      setTyped('');
      setQi((i) => i + 1);
    }, 850);
  };

  const checkTyped = () => {
    if (!cur || result || !typed.trim()) return;
    const expected = curWord ? curWord.en : cur.right;
    const res = softMatchAnswer(typed, expected);
    answer(typed.trim(), res.match);
  };

  /* ── وضع المراجعة (Drill) ─────────────────────────────────────────────── */
  if (drilling) {
    if (qi >= queue.length) {
      return (
        <div className="flex flex-col gap-5">
          <PageHeader title="دفتر الأخطاء" eyebrow="مراجعة" icon={NotebookPen} subtitle="خلّصت جولة المراجعة" />
          <div className="card-le p-8 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--mint-soft)] text-[var(--mint)]">
              <CheckCircle2 className="h-9 w-9" />
            </div>
            <h2 className="mt-4 text-2xl font-extrabold text-[var(--text)]">
              {mastered > 0 ? `عاش! اتخلّصت من ${toArabicDigits(mastered)} غلطة` : 'خلصت الجولة'}
            </h2>
            <p className="mt-2 text-sm font-semibold text-[var(--text-muted)]">
              {remaining > 0
                ? `فاضل ${toArabicDigits(remaining)} غلطة في الدفتر — كمّل لحد ما تتمكّن من الكل.`
                : 'دفترك بقى نضيف! كل الأخطاء اتمكّنت منها.'}
            </p>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-center">
              {remaining > 0 && (
                <button type="button" onClick={startDrill} className="btn-brand btn-shine px-8 py-3 text-sm">
                  جولة تانية
                </button>
              )}
              <button
                type="button"
                onClick={() => setDrilling(false)}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-8 py-3 text-sm font-extrabold text-[var(--brand)]"
              >
                رجوع للدفتر
              </button>
            </div>
          </div>
        </div>
      );
    }

    if (!cur) {
      return (
        <div className="card-le p-8 text-center text-sm font-bold text-[var(--text-muted)]">جاري تجهيز المراجعة…</div>
      );
    }

    const expected = curWord ? curWord.en : cur.right;
    const prompt = curWord ? curWord.ar : cur.q;
    const progress = Math.round((qi / queue.length) * 100);

    return (
      <div className="flex flex-col gap-5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setDrilling(false)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)]"
            aria-label="رجوع"
          >
            <ArrowRight className="h-5 w-5" />
          </button>
          <div className="truncate text-sm font-extrabold text-[var(--text)]">
            مراجعة {curWord ? 'كلمة' : 'جملة/قاعدة'}
          </div>
          <span className="rounded-full bg-[var(--amber-soft)] px-3 py-1 text-xs font-extrabold text-[var(--amber)]">
            باقي {toArabicDigits(remaining)}
          </span>
        </div>

        <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
          <div className="hero-gradient h-full rounded-full transition-all" style={{ width: `${progress}%` }} />
        </div>

        <div className="card-le p-6 text-center">
          <span className="rounded-full bg-[var(--surface-2)] px-3 py-1 text-[11px] font-bold text-[var(--text-muted)]">
            {curWord ? (curWord.pr || curWord.ta || 'كلمة') : 'أكمل الصحيح'}
          </span>

          <h2 className={`mt-4 font-extrabold text-[var(--text)] ${curWord ? 'text-3xl' : 'text-xl'}`}>{prompt}</h2>

          {curWord ? (
            <div className="mt-6 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {options.map((opt) => {
                const isCorrect = opt === expected;
                const show = result != null;
                const cls = !show
                  ? 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)] hover:border-[var(--brand)]/60'
                  : isCorrect
                    ? 'border-[var(--mint)] bg-[var(--mint-soft)] text-[var(--mint)]'
                    : opt === picked
                      ? 'border-[var(--rose)] bg-[var(--rose-soft)] text-[var(--rose)]'
                      : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-subtle)]';
                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={result != null}
                    onClick={() => answer(opt, isCorrect)}
                    className={`rounded-xl border px-4 py-3.5 font-latin text-lg font-extrabold transition-all ${cls}`}
                    dir="ltr"
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          ) : (
            <>
              <input
                type="text"
                dir="ltr"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') checkTyped();
                }}
                placeholder="Type the correct answer..."
                className="mt-6 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3.5 text-center font-latin text-lg font-bold text-[var(--text)] outline-none focus:border-[var(--brand)]"
              />
              <div className="mt-4 flex gap-2">
                <button type="button" disabled={!typed.trim()} onClick={checkTyped} className="btn-brand btn-shine flex-1 py-3.5 text-sm disabled:opacity-60">
                  تحقّق
                </button>
                <MicButton onTranscript={(text) => setTyped((prev) => (prev ? `${prev} ${text}` : text))} />
                <button
                  type="button"
                  onClick={() => speakEnglish(expected)}
                  className="flex h-[50px] w-[50px] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] text-[var(--brand)]"
                  aria-label="اسمع"
                >
                  <Volume2 className="h-5 w-5" />
                </button>
              </div>
            </>
          )}

          {result && (
            <div
              className={`mt-4 rounded-xl px-4 py-3 text-sm font-extrabold ${
                result === 'ok'
                  ? 'bg-[var(--mint-soft)] text-[var(--mint)]'
                  : 'bg-[var(--rose-soft)] text-[var(--rose)]'
              }`}
            >
              {result === 'ok' ? 'إجابة صحيحة!' : `الصح: ${expected}`}
            </div>
          )}
        </div>
      </div>
    );
  }

  /* ── قائمة الدفتر ──────────────────────────────────────────────────────── */
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="دفتر الأخطاء"
        eyebrow="مراجعة شخصية"
        icon={NotebookPen}
        subtitle={
          remaining > 0
            ? `${toArabicDigits(remaining)} غلطة — راجعها لحد ما تتمكّن منها فتتحذف تلقائياً`
            : 'دفترك نضيف، مفيش أخطاء مسجّلة'
        }
      />

      {remaining > 0 ? (
        <>
          <div className="card-le flex flex-col gap-4 p-5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[var(--amber)]/15 text-[var(--amber)]">
                  <NotebookPen className="h-6 w-6" />
                </span>
                <div>
                  <div className="text-lg font-extrabold text-[var(--text)]">{toArabicDigits(remaining)} غلطة</div>
                  <div className="text-xs font-bold text-[var(--text-muted)]">
                    اتمكّن من الغلطة = إجابتين صح على التوالي فتُحذف من الدفتر
                  </div>
                </div>
              </div>
            </div>
            <button type="button" onClick={startDrill} className="btn-brand btn-shine w-full py-3.5 text-sm">
              ابدأ مراجعة الأخطاء
            </button>
          </div>

          <div className="card-le overflow-hidden">
            <ul className="divide-y divide-[var(--border)]">
              {list.map((m) => {
                const info = wordMap.get(m.id);
                const title = info ? info.en : m.right || m.q || m.id;
                const sub = info ? info.ar : m.q || '';
                return (
                  <li key={m.id} className="px-4 py-3.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="truncate font-latin text-sm font-extrabold text-[var(--text)]" dir="ltr">
                            {title}
                          </span>
                          {m.count > 1 && (
                            <span className="shrink-0 rounded-full bg-[var(--rose-soft)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--rose)]">
                              ×{toArabicDigits(m.count)}
                            </span>
                          )}
                        </div>
                        {sub && <div className="mt-0.5 truncate text-xs font-bold text-[var(--text-muted)]">{sub}</div>}
                        {!info && m.said && (
                          <div className="mt-1.5 text-[11px] font-semibold text-[var(--rose)]">
                            إجابتك: <span className="font-latin">{m.said}</span>
                          </div>
                        )}
                        <div className="mt-1 text-[10px] font-bold text-[var(--text-subtle)]">{fmtDate(m.t)}</div>
                      </div>
                      <div className="flex shrink-0 flex-col items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => speakEnglish(info ? info.en : title)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand)] transition-colors hover:brightness-95"
                          aria-label="اسمع النطق الصحيح"
                        >
                          <Volume2 className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeMistake(m.id)}
                          className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface-2)] text-[var(--text-subtle)] transition-colors hover:text-[var(--rose)]"
                          aria-label="حذف من الدفتر"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </>
      ) : (
        <div className="card-le p-10 text-center">
          <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[var(--mint-soft)] text-[var(--mint)]">
            <Sparkles className="h-9 w-9" />
          </div>
          <h2 className="mt-4 text-xl font-extrabold text-[var(--text)]">دفترك نضيف!</h2>
          <p className="mt-2 text-sm font-semibold text-[var(--text-muted)]">
            مفيش أخطاء مسجّلة دلوقتي. لما تغلط في كلمة أو جملة، هتظهر هنا عشان تراجعها وتتمكّن منها.
          </p>
          <button
            type="button"
            onClick={() => navigate('words', { mode: 'learn' })}
            className="btn-brand btn-shine mt-6 px-8 py-3 text-sm"
          >
            تعلّم كلمات جديدة
          </button>
        </div>
      )}

      <button
        type="button"
        onClick={() => navigate('progress')}
        className="mx-auto flex items-center gap-1.5 text-xs font-bold text-[var(--text-muted)] hover:text-[var(--brand)]"
      >
        <RotateCcw className="h-3.5 w-3.5" />
        رجوع للتقدّم
      </button>
    </div>
  );
}
