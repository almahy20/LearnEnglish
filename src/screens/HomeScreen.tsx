import { useEffect, useMemo, useState } from 'react';
import {
  AudioLines,
  BookOpen,
  BookText,
  ClipboardCheck,
  Flame,
  Headphones,
  Layers,
  Mic,
  NotebookPen,
  PenLine,
  Play,
  RotateCcw,
  Sparkles,
  Users,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { loadBookLessons, loadBusuu, loadTitles, loadZeroImages } from '@/lib/dataLoader';
import { extractAllBookWords, extractBusuuWords, isBookMode, isBusuuMode } from '@/lib/contentFilter';
import { getDueWords, getTodayPracticed, toArabicDigits } from '@/lib/srs';
import { PageHeader, SectionTitle } from '@/components/ui/PageHeader';
import { ProgressRing } from '@/components/ui/ProgressRing';
import type { BookLesson, BusuuData, ZeroImgData } from '@/types';

export function HomeScreen() {
  const { state, words: platformWords, units, navigate } = useApp();
  const isBook = isBookMode(state.workMode);
  const busuu = isBusuuMode(state.workMode);
  const [bookLessons, setBookLessons] = useState<Record<string, BookLesson>>({});
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [zeroImg, setZeroImg] = useState<ZeroImgData | null>(null);
  const [busuuData, setBusuuData] = useState<BusuuData | null>(null);
  const [courseTotals, setCourseTotals] = useState<Record<string, number>>({
    grammar: 23,
    reading: 16,
    writing: 9,
    phonics: 12,
    talk: 8,
    zero: 24,
  });

  useEffect(() => {
    void Promise.all([loadBookLessons(), loadTitles(), loadZeroImages(), loadBusuu()]).then(([all, ti, zi, bu]) => {
      setBookLessons(all);
      setTitles(ti);
      setZeroImg(zi);
      setBusuuData(bu);
      const counts: Record<string, number> = {};
      for (const l of Object.values(all)) {
        counts[l.course_key] = (counts[l.course_key] || 0) + 1;
      }
      setCourseTotals(counts);
    });
  }, []);

  const busuuWords = useMemo(() => extractBusuuWords(busuuData).flat, [busuuData]);

  const activeWords = useMemo(
    () => (busuu ? busuuWords : isBook ? extractAllBookWords(bookLessons, titles, zeroImg).flat : platformWords),
    [busuu, busuuWords, isBook, bookLessons, titles, zeroImg, platformWords]
  );

  const practicedToday = getTodayPracticed(state);
  const dueCount = useMemo(() => getDueWords(activeWords, state).length, [activeWords, state]);
  const mistakesCount = Object.keys(state.mistakes).length;
  const totalWords = activeWords.length || (busuu ? 323 : isBook ? 1066 : 1183);
  const seenWords = activeWords.filter((w) => (state.words[String(w.id)]?.seen || 0) > 0).length;
  const vocabPct = Math.round((seenWords / Math.max(1, totalWords)) * 100);

  const coursePct = (key: string) => {
    const done = Object.entries(state.lessons).filter(([id, v]) => v.done && id.startsWith(`${key}-`)).length;
    const total = courseTotals[key] || 1;
    return Math.min(100, Math.round((done / total) * 100));
  };

  const unitsDone = units.filter((u) => state.lessons[`unit:${u.id}`]?.done).length;
  const unitsPct = Math.round((unitsDone / Math.max(1, units.length || 45)) * 100);

  const busuuLessonsTotal = busuuData?.chapters.reduce((a, c) => a + c.lessons.length, 0) || 319;
  const busuuDone = Object.keys(state.lessons).filter((id) => id.startsWith('busuu:') && state.lessons[id]?.done).length;
  const busuuPct = Math.round((busuuDone / Math.max(1, busuuLessonsTotal)) * 100);

  const bookSkills = [
    {
      key: 'vocab',
      title: 'مفردات',
      stat: `${toArabicDigits(vocabPct)}% مكتمل`,
      icon: BookOpen,
      tone: 'bg-[var(--brand-soft)] text-[var(--brand)]',
      onClick: () => navigate('words'),
    },
    {
      key: 'grammar',
      title: 'قواعد',
      stat: `${toArabicDigits(coursePct('grammar'))}% مكتمل`,
      icon: Layers,
      tone: 'bg-[var(--sky-soft)] text-[var(--sky)]',
      onClick: () => navigate('skills', { course: 'grammar' }),
    },
    {
      key: 'reading',
      title: 'قراءة',
      stat: `${toArabicDigits(coursePct('reading'))}% مكتمل`,
      icon: BookText,
      tone: 'bg-[var(--mint-soft)] text-[var(--mint)]',
      onClick: () => navigate('skills', { course: 'reading' }),
    },
    {
      key: 'listening',
      title: 'استماع',
      stat: `${toArabicDigits(coursePct('talk'))}% مكتمل`,
      icon: Headphones,
      tone: 'bg-[var(--amber-soft)] text-[var(--amber)]',
      onClick: () => navigate('skills', { course: 'talk' }),
    },
    {
      key: 'pron',
      title: 'نطق',
      stat: `${toArabicDigits(coursePct('phonics'))}% مكتمل`,
      icon: Mic,
      tone: 'bg-[var(--rose-soft)] text-[var(--rose)]',
      onClick: () => navigate('skills', { course: 'phonics' }),
    },
    {
      key: 'writing',
      title: 'كتابة',
      stat: `${toArabicDigits(coursePct('writing'))}% مكتمل`,
      icon: PenLine,
      tone: 'bg-[var(--brand-soft)] text-[var(--brand)]',
      onClick: () => navigate('skills', { course: 'writing' }),
    },
  ];

  const platformSkills = [
    {
      key: 'vocab',
      title: 'مفردات',
      stat: `${toArabicDigits(vocabPct)}% مكتمل`,
      icon: BookOpen,
      tone: 'bg-[var(--brand-soft)] text-[var(--brand)]',
      onClick: () => navigate('words'),
    },
    {
      key: 'units',
      title: 'الوحدات',
      stat: `${toArabicDigits(unitsPct)}% مكتمل`,
      icon: Layers,
      tone: 'bg-[var(--sky-soft)] text-[var(--sky)]',
      onClick: () => navigate('skills'),
    },
    {
      key: 'talklib',
      title: 'محادثات',
      stat: '١٢ موضوع',
      icon: Headphones,
      tone: 'bg-[var(--mint-soft)] text-[var(--mint)]',
      onClick: () => navigate('skills'),
    },
    {
      key: 'irregular',
      title: 'أفعال شاذة',
      stat: 'مرجع',
      icon: BookText,
      tone: 'bg-[var(--amber-soft)] text-[var(--amber)]',
      onClick: () => navigate('lesson', { lessonId: 'ref:irregular' }),
    },
    {
      key: 'preps',
      title: 'حروف الجر',
      stat: 'مرجع',
      icon: Mic,
      tone: 'bg-[var(--rose-soft)] text-[var(--rose)]',
      onClick: () => navigate('lesson', { lessonId: 'ref:preps' }),
    },
    {
      key: 'games',
      title: 'الألعاب',
      stat: '١٠ ألعاب',
      icon: PenLine,
      tone: 'bg-[var(--brand-soft)] text-[var(--brand)]',
      onClick: () => navigate('play'),
    },
  ];

  const busuuSkills = [
    {
      key: 'vocab',
      title: 'مفردات',
      stat: `${toArabicDigits(vocabPct)}% مكتمل`,
      icon: BookOpen,
      tone: 'bg-[var(--brand-soft)] text-[var(--brand)]',
      onClick: () => navigate('words'),
    },
    {
      key: 'lessons',
      title: 'الدروس',
      stat: `${toArabicDigits(busuuPct)}% مكتمل`,
      icon: Layers,
      tone: 'bg-[var(--sky-soft)] text-[var(--sky)]',
      onClick: () => navigate('skills'),
    },
    {
      key: 'listen',
      title: 'استماع',
      stat: 'بطاقات نطق',
      icon: Headphones,
      tone: 'bg-[var(--amber-soft)] text-[var(--amber)]',
      onClick: () => navigate('skills'),
    },
    {
      key: 'quizzes',
      title: 'اختبارات',
      stat: 'بنك أسئلة',
      icon: ClipboardCheck,
      tone: 'bg-[var(--mint-soft)] text-[var(--mint)]',
      onClick: () => navigate('rooms'),
    },
    {
      key: 'games',
      title: 'الألعاب',
      stat: '١٠ ألعاب',
      icon: Sparkles,
      tone: 'bg-[var(--rose-soft)] text-[var(--rose)]',
      onClick: () => navigate('play'),
    },
    {
      key: 'coach',
      title: 'تحدّث',
      stat: 'مدرّب آلي',
      icon: Mic,
      tone: 'bg-[var(--brand-soft)] text-[var(--brand)]',
      onClick: () => navigate('coach'),
    },
  ];

  const skills = busuu ? busuuSkills : isBook ? bookSkills : platformSkills;

  const totalBookLessons = Object.keys(bookLessons).length || 92;
  const doneBookLessons = Object.keys(bookLessons).filter((id) => state.lessons[id]?.done).length;
  const completedLessons = busuu ? busuuDone : isBook ? doneBookLessons : unitsDone;
  const totalLessons = busuu ? busuuLessonsTotal : isBook ? totalBookLessons : units.length || 45;

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="تقدّمك"
        subtitle={`أهلاً يا ${state.displayName} · كل مهاراتك في مكان واحد`}
        actions={
          <div className="inline-flex items-center gap-1.5 rounded-full bg-[var(--amber-soft)] px-3 py-1.5 text-xs font-extrabold text-[var(--amber)]">
            <Flame className="h-3.5 w-3.5 fill-current" />
            <span>{toArabicDigits(state.streak)} أيام متتالية</span>
          </div>
        }
      />

      {/* Hero Session Card — matches reference mockup */}
      <section className="hero-gradient relative overflow-hidden rounded-[24px] p-5 text-white sm:p-6">
        <div className="animate-float pointer-events-none absolute -top-10 -left-10 h-36 w-36 rounded-full bg-white/10" />
        <div
          className="animate-float pointer-events-none absolute -bottom-12 -right-8 h-40 w-40 rounded-full bg-white/10"
          style={{ animationDelay: '1.4s' }}
        />

        <div className="relative flex flex-row-reverse items-center justify-between gap-4">
          <div className="flex flex-1 flex-col items-start">
            <h2 className="text-xl font-extrabold sm:text-2xl">جلستك النهاردة</h2>
            <p className="mt-1 text-xs font-semibold text-white/85 sm:text-sm">
              {busuu
                ? `وضع بوسو · واقف عند ${toArabicDigits(completedLessons)} من ${toArabicDigits(totalLessons)} درس`
                : isBook
                  ? `وضع الكتاب · واقف عند ${toArabicDigits(completedLessons)} من ${toArabicDigits(totalLessons)} حلقة`
                  : `وضع المنصة · واقف عند ${toArabicDigits(completedLessons)} من ${toArabicDigits(totalLessons)} وحدة`}
            </p>
            <button
              type="button"
              onClick={() => navigate('words', { mode: 'learn' })}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-sm font-extrabold text-[var(--brand)] shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-lg active:scale-95"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>ابدأ الجلسة</span>
            </button>
          </div>

          <div className="flex flex-col items-center">
            <ProgressRing value={practicedToday} max={state.dailyGoal} size={102} label="كلمة" inverted />
            <span className="mt-1.5 text-[11px] font-semibold text-white/85">
              هدف اليوم: {toArabicDigits(state.dailyGoal)} كلمة
            </span>
          </div>
        </div>

        {/* Review Pill inside hero */}
        <div className="relative mt-4 flex items-center justify-between rounded-2xl bg-white/14 px-4 py-2.5 backdrop-blur-sm">
          <div className="flex items-center gap-2 text-xs font-bold text-white">
            <RotateCcw className="h-4 w-4" />
            <span>مراجعة مستحقة: {toArabicDigits(dueCount)} كلمة</span>
          </div>
          <button
            type="button"
            onClick={() => navigate('words', { mode: 'review' })}
            className="rounded-lg bg-white/20 px-3 py-1 text-xs font-extrabold text-white transition-colors hover:bg-white/30"
          >
            راجع الآن
          </button>
        </div>
      </section>

      {/* Core Skills Grid — strictly filtered by active workMode */}
      <section>
        <SectionTitle
          action={
            <button
              type="button"
              onClick={() => navigate('skills')}
              className="text-xs font-extrabold text-[var(--brand)] hover:underline"
            >
              عرض الكل
            </button>
          }
        >
          {busuu ? 'مهارات بوسو' : isBook ? 'مهارات الكتاب' : 'مسارات المنصة'}
        </SectionTitle>

        <div className="stagger grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4">
          {skills.map((sk) => {
            const Icon = sk.icon;
            return (
              <button
                key={sk.key}
                type="button"
                onClick={sk.onClick}
                className="card-le card-glow group flex flex-col items-center justify-center px-2 py-4 text-center transition-all hover:-translate-y-1 hover:border-[var(--brand)]/40 hover:shadow-[var(--shadow-md)] sm:py-5"
              >
                <div className={`icon-nudge flex h-11 w-11 items-center justify-center rounded-2xl ${sk.tone}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <span className="mt-2.5 text-sm font-extrabold text-[var(--text)]">{sk.title}</span>
                {/* نص الشارة غامق مقصود لضمان تباين AA على خلفيات الألوان الفاتحة */}
                <span className={`mt-1.5 rounded-full px-2.5 py-0.5 text-[10px] font-bold text-[var(--text)]! ${sk.tone}`}>
                  {sk.stat}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Conversation & AI Coach Row */}
      <section className="card-le card-hover group flex items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <div className="icon-nudge flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)]">
            <AudioLines className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[var(--text)]">محادثة وتحدث</h3>
            <p className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">
              تحدث مع المدرّب الآلي بتصحيح حقيقي زي مدرّس
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('coach')}
          className="shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-2 text-xs font-extrabold text-[var(--brand)] hover:border-[var(--brand)]"
        >
          تحدث
        </button>
      </section>

      {/* Shadowing & Pronunciation Shortcut */}
      <section className="card-le card-hover group flex items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <div className="icon-nudge flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--rose-soft)] text-[var(--rose)]">
            <Mic className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[var(--text)]">النطق والتظليل</h3>
            <p className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">
              اسمع الجملة وكرّرها بالمايك مع تقييم نطقك كلمة بكلمة
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('shadow')}
          className="shrink-0 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-2 text-xs font-extrabold text-[var(--rose)] hover:border-[var(--rose)]"
        >
          ابدأ
        </button>
      </section>

      {/* Rooms & Friendly Competition Shortcut */}
      <section className="card-le card-hover group flex items-center justify-between gap-3 border-[var(--brand)]/25 bg-[var(--surface-soft)] p-4">
        <div className="flex items-center gap-3">
          <div className="icon-nudge flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--sky-soft)] text-[var(--sky)]">
            <Users className="h-6 w-6" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold text-[var(--text)]">غرف الدردشة والمنافسة</h3>
            <p className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">
              ادخل بكود الغرفة، دردش مع أصحابك وتنافسوا في اختبارات جماعية
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => navigate('rooms')}
          className="btn-brand btn-shine shrink-0 px-4 py-2 text-xs"
        >
          ادخل
        </button>
      </section>

      {/* Mistakes Notebook — ONLY shown when there are actual recorded mistakes (per PDF rule!) */}
      {mistakesCount > 0 && (
        <section className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--amber)]/30 bg-[var(--amber-soft)] px-4 py-3.5">
          <div className="flex items-center gap-3">
            <NotebookPen className="h-5 w-5 shrink-0 text-[var(--amber)]" />
            <span className="text-sm font-extrabold text-[var(--text)]">
              دفتر الأخطاء: {toArabicDigits(mistakesCount)} غلطة
            </span>
          </div>
          <button
            type="button"
            onClick={() => navigate('mistakes')}
            className="text-xs font-extrabold text-[var(--amber)] hover:underline"
          >
            راجع أخطاءك
          </button>
        </section>
      )}
    </div>
  );
}
