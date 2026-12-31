import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  Layers,
  ListChecks,
  Lock,
  MessageSquare,
  PenLine,
  Sparkles,
  Volume2,
  Zap,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { loadBookLessons, loadBusuu, loadTalkLib, loadTitles, loadRef } from '@/lib/dataLoader';
import { isBookMode, isBusuuMode, type RawBookLesson } from '@/lib/contentFilter';
import { toArabicDigits } from '@/lib/srs';
import { PageHeader } from '@/components/ui/PageHeader';
import type { BookLesson, BusuuData, TalkLibTopic } from '@/types';

const BOOK_TRACKS = [
  { key: 'zero', title: 'التعلم من الصفر', icon: Zap, tone: 'bg-[var(--amber-soft)] text-[var(--amber)]' },
  { key: 'reading', title: 'القراءة', icon: BookOpen, tone: 'bg-[var(--brand-soft)] text-[var(--brand)]' },
  { key: 'grammar', title: 'القواعد', icon: Layers, tone: 'bg-[var(--sky-soft)] text-[var(--sky)]' },
  { key: 'writing', title: 'الكتابة', icon: PenLine, tone: 'bg-[var(--mint-soft)] text-[var(--mint)]' },
  { key: 'talk', title: 'المحادثة', icon: MessageSquare, tone: 'bg-[var(--rose-soft)] text-[var(--rose)]' },
  { key: 'phonics', title: 'الصوتيات', icon: Volume2, tone: 'bg-[var(--brand-soft)] text-[var(--brand)]' },
];

export function SkillsScreen() {
  const { state, units, navParams, navigate } = useApp();
  const book = isBookMode(state.workMode);
  const busuu = isBusuuMode(state.workMode);

  const [lessons, setLessons] = useState<Record<string, BookLesson>>({});
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [talkTopics, setTalkTopics] = useState<TalkLibTopic[]>([]);
  const [refCounts, setRefCounts] = useState({ irregular: 0, preps: 0 });
  const [busuuData, setBusuuData] = useState<BusuuData | null>(null);
  const [selectedCourse, setSelectedCourse] = useState<string | null>(navParams.course || null);
  const [selectedChapter, setSelectedChapter] = useState<number | null>(null);
  // صفحات مستقلة داخل وضع المنصة (بدل حشر الوحدات ومكتبة المحادثات في شاشة واحدة)
  const [platformView, setPlatformView] = useState<null | 'units' | 'talk'>(null);

  useEffect(() => {
    setSelectedCourse(navParams.course || null);
  }, [navParams.course]);

  useEffect(() => {
    setSelectedCourse(null);
    setSelectedChapter(null);
    setPlatformView(null);
  }, [state.workMode]);

  useEffect(() => {
    void Promise.all([loadBookLessons(), loadTitles(), loadTalkLib(), loadRef(), loadBusuu()]).then(
      ([bl, ti, tl, rf, bu]) => {
        setLessons(bl);
        setTitles(ti);
        setTalkTopics(tl);
        setRefCounts({ irregular: rf.irregular?.length || 0, preps: rf.preps?.length || 0 });
        setBusuuData(bu);
      }
    );
  }, []);

  const grouped = useMemo(() => {
    const map: Record<string, Array<{ id: string; lesson: RawBookLesson; title: string; exCount: number; wCount: number }>> = {};
    for (const [id, raw] of Object.entries(lessons)) {
      const lesson = raw as RawBookLesson;
      const key = lesson.course_key || 'other';
      if (!map[key]) map[key] = [];
      const exCount = (lesson.exercises || []).reduce((acc, ex) => acc + (ex.items?.length || 0), 0);
      const wCount = Array.isArray(lesson.words) ? lesson.words.length : 0;
      map[key].push({ id, lesson, title: titles[id] || `حلقة ${toArabicDigits(lesson.n)}`, exCount, wCount });
    }
    for (const key of Object.keys(map)) {
      map[key].sort((a, b) => (a.lesson.n || 0) - (b.lesson.n || 0));
    }
    return map;
  }, [lessons, titles]);

  /* ── Book Course Episode List ───────────────────────────────────────────── */
  if (book && selectedCourse) {
    const track = BOOK_TRACKS.find((t) => t.key === selectedCourse);
    const list = grouped[selectedCourse] || [];
    return (
      <div className="flex flex-col gap-4">
        <PageHeader
          onBack={() => setSelectedCourse(null)}
          title={track?.title || 'الحلقات'}
          subtitle={`${toArabicDigits(list.length)} حلقة · فيديو ← شرح وقواعد ← كلمات ← تمارين`}
          icon={track?.icon}
        />

        <div className="stagger flex flex-col gap-3">
          {list.map(({ id, lesson, title, exCount, wCount }, index) => {
            const isDone = !!state.lessons[id]?.done;
            const prevDone = index === 0 ? true : !!state.lessons[list[index - 1].id]?.done;
            const unlocked = isDone || prevDone;

            if (!unlocked) {
              return (
                <div key={id} className="card-le flex items-center gap-3 p-4 opacity-70">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-2)] text-[var(--text-subtle)]">
                    <Lock className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-extrabold text-[var(--text-muted)]">{title}</div>
                    <div className="mt-0.5 text-[11px] font-semibold text-[var(--text-subtle)]">
                      مقفول · نجّح في اختبار الحلقة السابقة عشان يفتح
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <button
                key={id}
                type="button"
                onClick={() => navigate('lesson', { lessonId: id, course: selectedCourse })}
                className="card-le card-hover flex items-center justify-between gap-3 p-4 text-right hover:border-[var(--brand)]/40"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${
                      isDone
                        ? 'bg-[var(--mint-soft)] text-[var(--mint)]'
                        : 'bg-[var(--brand-soft)] text-[var(--brand)]'
                    }`}
                  >
                    {isDone ? <CheckCircle2 className="h-5 w-5" /> : toArabicDigits(lesson.n)}
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-[var(--text)]">{title}</div>
                    <div className="mt-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                      {toArabicDigits(wCount)} كلمة · {toArabicDigits(exCount)} تمرين
                    </div>
                  </div>
                </div>
                <ChevronLeft className="h-5 w-5 shrink-0 text-[var(--text-subtle)]" />
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  /* ── Book Mode Main View (ALL 6 ZAmericanEnglish courses, 92 lessons) ──── */
  if (book) {
    const totalLessons = Object.keys(lessons).length || 92;
    const doneLessons = Object.keys(lessons).filter((id) => state.lessons[id]?.done).length;
    const overallPct = Math.round((doneLessons / Math.max(1, totalLessons)) * 100);
    const totalExercises = Object.values(grouped).flat().reduce((a, x) => a + x.exCount, 0);

    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          title="المهارات"
          eyebrow="مسار الكتاب"
          icon={BookOpen}
          subtitle={`كتاب إبراهيم عادل (٦ مسارات) · ${toArabicDigits(totalLessons)} حلقة · ${toArabicDigits(totalExercises)} تمرين`}
        />

        <section className="card-le p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-block rounded-full bg-[var(--brand-soft)] px-3 py-0.5 text-[11px] font-extrabold text-[var(--brand)]">
                مسارك الحالي
              </span>
              <h2 className="mt-2 text-lg font-extrabold text-[var(--text)]">تقدمك في الكتاب</h2>
              <p className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">
                {toArabicDigits(doneLessons)} من {toArabicDigits(totalLessons)} حلقة
              </p>
            </div>
            <span className="text-2xl font-extrabold text-[var(--brand)]">{toArabicDigits(overallPct)}%</span>
          </div>
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
            <div className="hero-gradient h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(4, overallPct)}%` }} />
          </div>
        </section>

        <div className="stagger flex flex-col gap-3">
          {BOOK_TRACKS.map((track) => {
            const Icon = track.icon;
            const list = grouped[track.key] || [];
            const done = list.filter((x) => state.lessons[x.id]?.done).length;
            const exSum = list.reduce((a, x) => a + x.exCount, 0);
            const pct = list.length ? Math.round((done / list.length) * 100) : 0;
            const nextLesson = list.find((x) => !state.lessons[x.id]?.done) || list[0];

            return (
              <button
                key={track.key}
                type="button"
                onClick={() => setSelectedCourse(track.key)}
                className="card-le card-hover flex items-center justify-between gap-4 p-4 text-right hover:border-[var(--brand)]/40"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl ${track.tone}`}>
                    <Icon className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-extrabold text-[var(--text)]">{track.title}</div>
                    <div className="mt-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                      {toArabicDigits(list.length)} حلقة · {toArabicDigits(exSum)} تمرين · أنجزت {toArabicDigits(done)}
                    </div>
                    {nextLesson && (
                      <div className="mt-0.5 truncate text-[11px] font-bold text-[var(--text-subtle)]">
                        التالي: {nextLesson.title}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <div className="h-2 w-16 overflow-hidden rounded-full bg-[var(--surface-2)] sm:w-20">
                    <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${Math.max(pct, done > 0 ? 10 : 4)}%` }} />
                  </div>
                  <ChevronLeft className="h-4 w-4 text-[var(--text-subtle)]" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  /* ── Busuu Mode Main View (37 chapters × 319 lessons, level A1) ────────── */
  if (busuu) {
    const chapters = busuuData?.chapters || [];
    const totalLessons = chapters.reduce((a, c) => a + c.lessons.length, 0);
    const doneLessons = chapters.reduce(
      (a, c) => a + c.lessons.filter((l) => state.lessons[`busuu:${l.id}`]?.done).length,
      0
    );
    const overallPct = Math.round((doneLessons / Math.max(1, totalLessons)) * 100);

    /* ── صفحة دروس الفصل ──────────────────────────────────────────────────── */
    if (selectedChapter != null) {
      const ch = chapters.find((c) => c.n === selectedChapter);
      if (ch) {
        return (
          <div className="flex flex-col gap-4">
            <PageHeader
              onBack={() => setSelectedChapter(null)}
              title={`فصل ${toArabicDigits(ch.n)} · ${ch.titleAr || ch.titleEn}`}
              subtitle={`${toArabicDigits(ch.lessons.length)} درس · شرح + اختيار + ترتيب + توصيل + نطق`}
              icon={Layers}
            />

            <div className="stagger flex flex-col gap-3">
              {ch.lessons.map((l, index) => {
                const key = `busuu:${l.id}`;
                const isDone = !!state.lessons[key]?.done;
                const prevDone = index === 0 ? true : !!state.lessons[`busuu:${ch.lessons[index - 1].id}`]?.done;
                const unlocked = isDone || prevDone;

                if (!unlocked) {
                  return (
                    <div key={key} className="card-le flex items-center gap-3 p-4 opacity-70">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-2)] text-[var(--text-subtle)]">
                        <Lock className="h-5 w-5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-extrabold text-[var(--text-muted)]">
                          {l.titleAr || l.titleEn}
                        </div>
                        <div className="mt-0.5 text-[11px] font-semibold text-[var(--text-subtle)]">
                          مقفول · خلّص الدرس السابق عشان يفتح
                        </div>
                      </div>
                    </div>
                  );
                }

                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => navigate('lesson', { lessonId: key })}
                    className="card-le card-hover flex items-center justify-between gap-3 p-4 text-right hover:border-[var(--brand)]/40"
                  >
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${
                          isDone ? 'bg-[var(--mint-soft)] text-[var(--mint)]' : 'bg-[var(--brand-soft)] text-[var(--brand)]'
                        }`}
                      >
                        {isDone ? <CheckCircle2 className="h-5 w-5" /> : toArabicDigits(l.n)}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-extrabold text-[var(--text)]">{l.titleAr || l.titleEn}</div>
                        <div className="mt-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                          {toArabicDigits(l.words.length)} كلمة · {toArabicDigits(l.cards.length)} بطاقة
                        </div>
                      </div>
                    </div>
                    <ChevronLeft className="h-5 w-5 shrink-0 text-[var(--text-subtle)]" />
                  </button>
                );
              })}
            </div>
          </div>
        );
      }
    }

    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          title="مسارات بوسو"
          eyebrow="منهج بوسو A1"
          icon={Sparkles}
          subtitle={`بوسو A1 (٣٧ فصل) · ${toArabicDigits(totalLessons)} درس · بطاقات تفاعلية بكلماتها واختباراتها وألعابها`}
        />

        <section className="card-le p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <span className="inline-block rounded-full bg-[var(--brand-soft)] px-3 py-0.5 text-[11px] font-extrabold text-[var(--brand)]">
                مسارك الحالي
              </span>
              <h2 className="mt-2 text-lg font-extrabold text-[var(--text)]">تقدمك في بوسو</h2>
              <p className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">
                {toArabicDigits(doneLessons)} من {toArabicDigits(totalLessons)} درس
              </p>
            </div>
            <span className="text-2xl font-extrabold text-[var(--brand)]">{toArabicDigits(overallPct)}%</span>
          </div>
          <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
            <div className="hero-gradient h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(4, overallPct)}%` }} />
          </div>
        </section>

        <div className="stagger flex flex-col gap-3">
          {chapters.map((ch) => {
            const done = ch.lessons.filter((l) => state.lessons[`busuu:${l.id}`]?.done).length;
            const pct = ch.lessons.length ? Math.round((done / ch.lessons.length) * 100) : 0;
            return (
              <button
                key={ch.n}
                type="button"
                onClick={() => setSelectedChapter(ch.n)}
                className="card-le card-hover flex items-center justify-between gap-4 p-4 text-right hover:border-[var(--brand)]/40"
              >
                <div className="flex min-w-0 flex-1 items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-sm font-extrabold text-[var(--brand)]">
                    {toArabicDigits(ch.n)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-extrabold text-[var(--text)]">{ch.titleAr || ch.titleEn}</div>
                    <div className="mt-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                      {toArabicDigits(ch.lessons.length)} درس · أنجزت {toArabicDigits(done)}
                    </div>
                    <div className="mt-0.5 truncate font-latin text-[10px] font-semibold text-[var(--text-subtle)]" dir="ltr">
                      {ch.titleEn}
                    </div>
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2.5">
                  <div className="h-2 w-16 overflow-hidden rounded-full bg-[var(--surface-2)] sm:w-20">
                    <div className="h-full rounded-full bg-[var(--brand)]" style={{ width: `${Math.max(pct, done > 0 ? 10 : 4)}%` }} />
                  </div>
                  <ChevronLeft className="h-4 w-4 text-[var(--text-subtle)]" />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  /* ── Platform Mode Main View (45 units ucontent + Talk Library + Ref) ──── */
  const doneUnits = units.filter((u) => state.lessons[`unit:${u.id}`]?.done).length;
  const unitPct = Math.round((doneUnits / Math.max(1, units.length || 45)) * 100);

  /* ── صفحة الوحدات مستقلة (بدل حشر ٤٥ وحدة في الشاشة الرئيسية) ──────────── */
  if (platformView === 'units') {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          onBack={() => setPlatformView(null)}
          title="الوحدات"
          eyebrow="منهج المنصة"
          icon={Layers}
          subtitle={`${toArabicDigits(units.length)} وحدة تفاعلية · قواعد + استماع + قراءة + كتابة + نطق + تحدث`}
        />
        <div className="stagger flex flex-col gap-2.5">
          {units.map((u, index) => {
            const done = !!state.lessons[`unit:${u.id}`]?.done;
            const prevDone = index === 0 ? true : !!state.lessons[`unit:${units[index - 1].id}`]?.done;
            const unlocked = done || prevDone;

            if (!unlocked) {
              return (
                <div key={u.id} className="card-le flex items-center gap-3 p-4 opacity-70">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-2)] text-[var(--text-subtle)]">
                    <Lock className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-extrabold text-[var(--text-muted)]">{u.title}</div>
                    <div className="mt-0.5 text-[11px] font-semibold text-[var(--text-subtle)]">
                      مقفول · نجّح في اختبار الوحدة السابقة عشان يفتح
                    </div>
                  </div>
                </div>
              );
            }

            return (
              <button
                key={u.id}
                type="button"
                onClick={() => navigate('lesson', { lessonId: `unit:${u.id}` })}
                className="card-le card-hover flex items-center justify-between gap-3 p-4 text-right hover:border-[var(--brand)]/40"
              >
                <div className="flex items-center gap-3">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-sm font-extrabold ${
                      done ? 'bg-[var(--mint-soft)] text-[var(--mint)]' : 'bg-[var(--brand-soft)] text-[var(--brand)]'
                    }`}
                  >
                    {done ? <CheckCircle2 className="h-5 w-5" /> : toArabicDigits(u.n)}
                  </div>
                  <div>
                    <div className="text-sm font-extrabold text-[var(--text)]">{u.title}</div>
                    <div className="text-[11px] font-semibold text-[var(--text-muted)]">
                      {toArabicDigits(u.size)} كلمة · قواعد + استماع + قراءة + كتابة + نطق + تحدث
                    </div>
                  </div>
                </div>
                <ChevronLeft className="h-4 w-4 shrink-0 text-[var(--text-subtle)]" />
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  /* ── صفحة مكتبة المحادثات مستقلة ────────────────────────────────────────── */
  if (platformView === 'talk') {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          onBack={() => setPlatformView(null)}
          title="مكتبة المحادثات"
          eyebrow="تحدث"
          icon={MessageSquare}
          subtitle={`${toArabicDigits(talkTopics.length)} موضوع محادثة تفاعلي · اضغط أي موضوع للتدريب`}
        />
        <div className="stagger grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          {talkTopics.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => navigate('lesson', { lessonId: `talk:${t.id}` })}
              className="card-le card-hover flex items-center gap-2.5 p-3 text-right hover:border-[var(--brand)]/40"
            >
              <MessageSquare className="h-4 w-4 shrink-0 text-[var(--brand)]" />
              <div className="min-w-0">
                <div className="truncate text-xs font-extrabold text-[var(--text)]">{t.titleAr}</div>
                <div className="truncate font-latin text-[10px] font-semibold text-[var(--text-subtle)]" dir="ltr">
                  {t.titleEn}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="مسارات المنصة"
        eyebrow="منهج المنصة"
        icon={Layers}
        subtitle="٤٥ وحدة تفاعلية (قواعد + استماع + قراءة + كتابة + نطق + تحدث) + مكتبة المحادثات والمراجع"
      />

      <section className="card-le p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="inline-block rounded-full bg-[var(--brand-soft)] px-3 py-0.5 text-[11px] font-extrabold text-[var(--brand)]">
              منهج المنصة
            </span>
            <h2 className="mt-2 text-lg font-extrabold text-[var(--text)]">تقدمك في الوحدات</h2>
            <p className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">
              {toArabicDigits(doneUnits)} من {toArabicDigits(units.length || 45)} وحدة مكتملة
            </p>
          </div>
          <span className="text-2xl font-extrabold text-[var(--brand)]">{toArabicDigits(unitPct)}%</span>
        </div>
        <div className="mt-4 h-2.5 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
          <div className="hero-gradient h-full rounded-full transition-all duration-500" style={{ width: `${Math.max(4, unitPct)}%` }} />
        </div>
      </section>

      {/* Platform Quick References (Irregular verbs + Prepositions) */}
      <section className="stagger grid grid-cols-2 gap-3">
        <button
          type="button"
          onClick={() => navigate('lesson', { lessonId: 'ref:irregular' })}
          className="card-le card-hover flex items-center gap-3 p-4 text-right hover:border-[var(--brand)]/40"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--sky-soft)] text-[var(--sky)]">
            <ListChecks className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold text-[var(--text)]">الأفعال الشاذة</div>
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">{toArabicDigits(refCounts.irregular)} فعل</div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => navigate('lesson', { lessonId: 'ref:preps' })}
          className="card-le card-hover flex items-center gap-3 p-4 text-right hover:border-[var(--brand)]/40"
        >
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--mint-soft)] text-[var(--mint)]">
            <BookOpen className="h-5 w-5" />
          </div>
          <div>
            <div className="text-sm font-extrabold text-[var(--text)]">حروف الجر</div>
            <div className="text-[11px] font-semibold text-[var(--text-muted)]">{toArabicDigits(refCounts.preps)} حرف</div>
          </div>
        </button>
      </section>

      {/* مداخل مستقلة للوحدات ومكتبة المحادثات (بدل الحشر في نفس الشاشة) */}
      <section className="stagger flex flex-col gap-3">
        <button
          type="button"
          onClick={() => setPlatformView('units')}
          className="card-le card-hover flex items-center justify-between gap-4 p-4 text-right hover:border-[var(--brand)]/40"
        >
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <div className="bg-[var(--brand-soft)] text-[var(--brand)] flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
              <Layers className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-extrabold text-[var(--text)]">الوحدات التفاعلية</div>
              <div className="mt-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                {toArabicDigits(units.length)} وحدة · أنجزت {toArabicDigits(doneUnits)}
              </div>
            </div>
          </div>
          <ChevronLeft className="h-4 w-4 shrink-0 text-[var(--text-subtle)]" />
        </button>

        {talkTopics.length > 0 && (
          <button
            type="button"
            onClick={() => setPlatformView('talk')}
            className="card-le card-hover flex items-center justify-between gap-4 p-4 text-right hover:border-[var(--brand)]/40"
          >
            <div className="flex min-w-0 flex-1 items-center gap-3.5">
              <div className="bg-[var(--rose-soft)] text-[var(--rose)] flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl">
                <MessageSquare className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-extrabold text-[var(--text)]">مكتبة المحادثات</div>
                <div className="mt-0.5 text-[11px] font-semibold text-[var(--text-muted)]">
                  {toArabicDigits(talkTopics.length)} موضوع محادثة تفاعلي
                </div>
              </div>
            </div>
            <ChevronLeft className="h-4 w-4 shrink-0 text-[var(--text-subtle)]" />
          </button>
        )}
      </section>
    </div>
  );
}
