import { ArrowLeft, BarChart3, BookOpen, Calendar, Flame, NotebookPen, TrendingUp } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { addDaysISO, getMasteredCount, toArabicDigits, todayISO } from '@/lib/srs';
import { PageHeader, SectionTitle } from '@/components/ui/PageHeader';

export function ProgressScreen() {
  const { state, words, navigate } = useApp();
  const mastered = getMasteredCount(state);
  const doneLessons = Object.values(state.lessons).filter((l) => l.done).length;
  const today = todayISO();
  const mistakesCount = Object.keys(state.mistakes).length;

  const heatDays = Array.from({ length: 28 }, (_, i) => {
    const day = addDaysISO(today, -(27 - i));
    const count = state.days[day] || 0;
    return { day, count };
  });

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="تقدّمي"
        subtitle="إحصاءاتك الحقيقية المتزامنة على السحابة"
        eyebrow="لوحة الإحصاءات"
        icon={BarChart3}
      />

      <div className="stagger grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="card-le card-hover card-glow p-4 text-center">
          <BookOpen className="mx-auto h-5 w-5 text-[var(--brand)]" />
          <div className="mt-2 text-2xl font-extrabold text-[var(--text)]">{toArabicDigits(mastered)}</div>
          <div className="text-[11px] font-bold text-[var(--text-muted)]">كلمة متقنة</div>
        </div>
        <div className="card-le card-hover card-glow p-4 text-center">
          <Flame className="mx-auto h-5 w-5 text-[var(--amber)]" />
          <div className="mt-2 text-2xl font-extrabold text-[var(--text)]">{toArabicDigits(state.streak)}</div>
          <div className="text-[11px] font-bold text-[var(--text-muted)]">أيام متتالية</div>
        </div>
        <div className="card-le card-hover card-glow p-4 text-center">
          <TrendingUp className="mx-auto h-5 w-5 text-[var(--mint)]" />
          <div className="mt-2 text-2xl font-extrabold text-[var(--text)]">{toArabicDigits(doneLessons)}</div>
          <div className="text-[11px] font-bold text-[var(--text-muted)]">درس مكتمل</div>
        </div>
        <div className="card-le card-hover card-glow p-4 text-center">
          <Calendar className="mx-auto h-5 w-5 text-[var(--sky)]" />
          <div className="mt-2 text-2xl font-extrabold text-[var(--text)]">{toArabicDigits(words.length)}</div>
          <div className="text-[11px] font-bold text-[var(--text-muted)]">إجمالي الكلمات</div>
        </div>
      </div>

      {/* 28-Day Activity Heatmap */}
      <section className="card-le p-5">
        <SectionTitle>أيام المذاكرة (آخر ٤ أسابيع)</SectionTitle>
        <div className="grid grid-cols-7 gap-2">
          {heatDays.map((d, i) => (
            <div
              key={d.day}
              title={`${d.day}: ${d.count}`}
              style={{ animationDelay: `${i * 18}ms` }}
              className={`animate-pop-out aspect-square rounded-lg transition-transform hover:scale-110 ${
                d.count >= 15
                  ? 'bg-[var(--brand)] shadow-[var(--shadow-glow)]'
                  : d.count >= 5
                    ? 'bg-[var(--brand-light)]/70'
                    : d.count > 0
                      ? 'bg-[var(--brand-soft)]'
                      : 'bg-[var(--surface-2)]'
              }`}
            />
          ))}
        </div>
      </section>

      {mistakesCount > 0 && (
        <button
          type="button"
          onClick={() => navigate('mistakes')}
          className="card-le card-hover flex w-full items-center justify-between gap-3 p-4 text-right"
        >
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[var(--amber)]/15 text-[var(--amber)]">
              <NotebookPen className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <div className="text-sm font-extrabold text-[var(--text)]">دفتر الأخطاء</div>
              <div className="text-[11px] font-bold text-[var(--text-muted)]">
                {toArabicDigits(mistakesCount)} غلطة — صفحة مستقلة تراجعها لحد ما تتمكّن منها
              </div>
            </div>
          </div>
          <ArrowLeft className="h-5 w-5 shrink-0 text-[var(--brand)]" />
        </button>
      )}
    </div>
  );
}
