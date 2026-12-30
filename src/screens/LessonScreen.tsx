import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  FileText,
  Headphones,
  Layers,
  MessageSquare,
  Mic,
  PenLine,
  PlayCircle,
  Volume2,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import {
  loadBookLessons,
  loadBookVideos,
  loadReadingQuestions,
  loadRef,
  loadTalkConv,
  loadTalkLib,
  loadTitles,
  loadTopicQuestions,
  loadUnitContent,
  loadZeroImages,
} from '@/lib/dataLoader';
import { findZeroImg, type RawBookExerciseItem, type RawBookLesson } from '@/lib/contentFilter';
import { softMatchAnswer, toArabicDigits } from '@/lib/srs';
import { speakEnglish } from '@/lib/audio';
import { PageHeader } from '@/components/ui/PageHeader';
import type { BookVideo, ReadingQuestion, TalkLibTopic, ZeroImgData } from '@/types';

type BookTab = 'video' | 'rules' | 'words' | 'story' | 'sentences' | 'exercises';

export function LessonScreen() {
  const { navParams, navigate, markLessonDone, showFeedback } = useApp();
  const lessonId = navParams.lessonId || 'grammar-1';

  // Route to dedicated legacy-faithful renderers based on prefix!
  if (lessonId.startsWith('ref:')) {
    return <RefLessonView kind={lessonId === 'ref:preps' ? 'preps' : 'irregular'} onBack={() => navigate('skills')} />;
  }
  if (lessonId.startsWith('talk:')) {
    return <TalkTopicView topicId={lessonId.slice(5)} onBack={() => navigate('skills')} />;
  }
  if (lessonId.startsWith('unit:')) {
    return (
      <PlatformUnitView
        unitId={lessonId.slice(5)}
        onBack={() => navigate('skills')}
        onComplete={(score) => markLessonDone(lessonId, score)}
        showFeedback={showFeedback}
      />
    );
  }
  return (
    <BookEpisodeView
      lessonId={lessonId}
      onBack={() => navigate('skills', { course: navParams.course })}
      onComplete={(score) => markLessonDone(lessonId, score)}
      showFeedback={showFeedback}
    />
  );
}

/* ── 1. ZAmericanEnglish Book Episode (Video + Rules + Words/Imgs + Story + Sentences + ALL Exercises) ── */
function BookEpisodeView({
  lessonId,
  onBack,
  onComplete,
  showFeedback,
}: {
  lessonId: string;
  onBack: () => void;
  onComplete: (score: number) => void;
  showFeedback: ReturnType<typeof useApp>['showFeedback'];
}) {
  const [lesson, setLesson] = useState<RawBookLesson | null>(null);
  const [video, setVideo] = useState<BookVideo | null>(null);
  const [title, setTitle] = useState('');
  const [zeroImg, setZeroImg] = useState<ZeroImgData | null>(null);
  const [extraReadingQs, setExtraReadingQs] = useState<ReadingQuestion[]>([]);
  const [tab, setTab] = useState<BookTab>('video');
  const [exIdx, setExIdx] = useState(0);
  const [typed, setTyped] = useState('');
  const [score, setScore] = useState(0);

  useEffect(() => {
    void Promise.all([loadBookLessons(), loadBookVideos(), loadTitles(), loadZeroImages(), loadReadingQuestions()]).then(
      ([bl, bv, ti, zi, rq]) => {
        const l = (bl[lessonId] as RawBookLesson | undefined) || null;
        setLesson(l);
        setVideo(l?.video || bv[lessonId] || null);
        setTitle(ti[lessonId] || lessonId);
        setZeroImg(zi);
        setExtraReadingQs(rq[lessonId] || []);
        setTab(l?.video || bv[lessonId] ? 'video' : 'rules');
        setExIdx(0);
        setScore(0);
        setTyped('');
      }
    );
  }, [lessonId]);

  const rules = useMemo(() => {
    const out: Array<{ title: string; note: string }> = [];
    for (const e of lesson?.extras || []) {
      const note = String(e.note || '').trim();
      if (note) out.push({ title: e.title_ar || 'قاعدة وملاحظات', note });
    }
    const notes = lesson?.notes;
    if (Array.isArray(notes)) {
      for (const n of notes) if (String(n).trim()) out.push({ title: 'ملاحظة', note: String(n) });
    } else if (typeof notes === 'string' && notes.trim()) {
      out.push({ title: 'ملاحظة', note: notes });
    }
    return out;
  }, [lesson]);

  const words = useMemo(() => lesson?.words || [], [lesson]);
  const sentences = useMemo(() => lesson?.sentences || [], [lesson]);
  const storyText = useMemo(() => {
    if (!lesson?.story) return '';
    return typeof lesson.story === 'string' ? lesson.story : lesson.story.en || lesson.story.text || '';
  }, [lesson]);

  const exercises = useMemo<Array<{ groupTitle: string; item: RawBookExerciseItem }>>(() => {
    const out: Array<{ groupTitle: string; item: RawBookExerciseItem }> = [];
    for (const ex of lesson?.exercises || []) {
      for (const it of ex.items || []) {
        if (it.q) out.push({ groupTitle: ex.title_ar || 'تمرين', item: it });
      }
    }
    for (const q of extraReadingQs) {
      out.push({
        groupTitle: 'أسئلة فهم القراءة',
        item: { kind: 'mcq', q: q.q, options: q.options, answer: q.a },
      });
    }
    return out;
  }, [lesson, extraReadingQs]);

  const tabs: Array<{ key: BookTab; label: string; show: boolean }> = [
    { key: 'video', label: 'فيديو', show: Boolean(video?.videoId) },
    { key: 'rules', label: 'الشرح', show: rules.length > 0 },
    { key: 'words', label: `كلمات (${toArabicDigits(words.length)})`, show: words.length > 0 },
    { key: 'story', label: 'القصة', show: Boolean(storyText) },
    { key: 'sentences', label: `جمل (${toArabicDigits(sentences.length)})`, show: sentences.length > 0 },
    { key: 'exercises', label: `تمارين (${toArabicDigits(exercises.length)})`, show: exercises.length > 0 },
  ];
  const visibleTabs = tabs.filter((t) => t.show);

  const curEx = exercises[exIdx];

  function advanceEx(wasRight: boolean) {
    const nextScore = score + (wasRight ? 1 : 0);
    setScore(nextScore);
    setTyped('');
    if (exIdx + 1 >= exercises.length) {
      const pct = exercises.length ? Math.round((nextScore / exercises.length) * 100) : 100;
      onComplete(pct);
      showFeedback({
        title: 'أحسنت! خلّصت الحلقة',
        message: `أنجزت ${toArabicDigits(exercises.length)} تمرين بنتيجة ${toArabicDigits(pct)}%.`,
        tone: 'success',
        onClose: onBack,
      });
    } else {
      setExIdx((i) => i + 1);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        onBack={onBack}
        title={title}
        subtitle={`${lesson?.course || 'حلقة الكتاب'} · حلقة ${toArabicDigits(lesson?.n || 0)}`}
      />

      {/* Panel Pills matching legacy bookPanels */}
      <div className="flex flex-wrap gap-2">
        {visibleTabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-extrabold transition-all ${
              tab === t.key ? 'bg-[var(--brand)] text-white' : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'video' && (
        <div className="card-le p-4">
          {video?.videoId ? (
            <div className="aspect-video w-full overflow-hidden rounded-2xl bg-black">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${video.videoId}?rel=0`}
                title={video.title || title}
                className="h-full w-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          ) : (
            <div className="flex flex-col items-center p-8 text-center">
              <PlayCircle className="h-10 w-10 text-[var(--brand)]" />
              <p className="mt-2 text-sm font-bold text-[var(--text-muted)]">مفيش فيديو لهذه الحلقة.</p>
            </div>
          )}
          {video?.title && <p className="mt-3 text-sm font-bold text-[var(--text)]">{video.title}</p>}
          {visibleTabs.length > 1 && (
            <button
              type="button"
              onClick={() => {
                const next = visibleTabs[1];
                if (next) setTab(next.key);
              }}
              className="btn-brand btn-shine mt-4 w-full py-3 text-sm"
            >
              التالي: {visibleTabs[1]?.label}
            </button>
          )}
        </div>
      )}

      {tab === 'rules' && (
        <div className="stagger flex flex-col gap-3">
          {rules.map((r, i) => (
            <div key={i} className="card-le p-5">
              <h3 className="text-sm font-extrabold text-[var(--brand)]">{r.title}</h3>
              <p className="mt-2 whitespace-pre-line text-sm font-semibold leading-relaxed text-[var(--text)]">{r.note}</p>
            </div>
          ))}
        </div>
      )}

      {tab === 'words' && (
        <div className="card-le divide-y divide-[var(--border)] overflow-hidden">
          {words.map((w, i) => {
            const en = String(w.en || '');
            const ar = String(w.ar || '');
            const { img, fit } = findZeroImg(zeroImg, lessonId, en);
            return (
              <button
                key={`${en}-${i}`}
                type="button"
                onClick={() => speakEnglish(en)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-right hover:bg-[var(--surface-soft)]"
              >
                <div className="flex items-center gap-3">
                  {img ? (
                    <img
                      src={img}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className={`h-11 w-11 shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface-soft)] ${
                        fit === 'cover' ? 'object-cover' : 'object-contain p-0.5'
                      }`}
                    />
                  ) : (
                    <span className="font-latin flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[var(--brand-soft)] font-extrabold text-[var(--brand)]">
                      {en.charAt(0).toUpperCase()}
                    </span>
                  )}
                  <div>
                    <div className="font-latin text-sm font-extrabold text-[var(--text)]" dir="ltr">{en}</div>
                    <div className="text-xs font-semibold text-[var(--text-muted)]">{ar}</div>
                  </div>
                </div>
                <Volume2 className="h-4 w-4 text-[var(--brand)]" />
              </button>
            );
          })}
        </div>
      )}

      {tab === 'story' && storyText && (
        <div className="card-le p-5">
          <div className="mb-3 flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-sm font-extrabold text-[var(--brand)]">
              <FileText className="h-4 w-4" />
              <span>القصة / النص</span>
            </span>
            <button
              type="button"
              onClick={() => speakEnglish(storyText)}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-soft)] px-3 py-1 text-xs font-bold text-[var(--brand)]"
            >
              <Volume2 className="h-3.5 w-3.5" />
              <span>اسمع النص</span>
            </button>
          </div>
          <p className="font-latin text-sm font-semibold leading-loose text-[var(--text)]" dir="ltr">{storyText}</p>
        </div>
      )}

      {tab === 'sentences' && (
        <div className="card-le divide-y divide-[var(--border)] overflow-hidden">
          {sentences.map((s, i) => (
            <div key={i} className="flex items-center justify-between gap-3 px-4 py-3">
              <div>
                <div className="font-latin text-sm font-bold text-[var(--text)]" dir="ltr">{s.en}</div>
                {s.ar && <div className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">{s.ar}</div>}
              </div>
              <button
                type="button"
                onClick={() => speakEnglish(String(s.en || ''))}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand)]"
              >
                <Volume2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}

      {tab === 'exercises' && curEx && (
        <div className="card-le p-5">
          <div className="mb-3 flex items-center justify-between text-xs font-bold text-[var(--text-muted)]">
            <span>{curEx.groupTitle}</span>
            <span>{toArabicDigits(exIdx + 1)} / {toArabicDigits(exercises.length)}</span>
          </div>
          <p className="text-base font-extrabold text-[var(--text)]" dir="auto">{curEx.item.q}</p>

          {Array.isArray(curEx.item.options) && curEx.item.options.length > 0 ? (
            <div className="stagger mt-5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {curEx.item.options.map((opt, oi) => {
                const expected =
                  typeof curEx.item.answer === 'number'
                    ? curEx.item.options?.[curEx.item.answer]
                    : curEx.item.answer != null
                      ? String(curEx.item.answer)
                      : null;
                return (
                  <button
                    key={oi}
                    type="button"
                    onClick={() => {
                      if (!expected) {
                        advanceEx(true);
                        return;
                      }
                      const ok = String(opt).trim() === String(expected).trim();
                      if (ok) advanceEx(true);
                      else {
                        showFeedback({
                          title: 'راجع الإجابة الصح',
                          message: curEx.item.why || String(curEx.item.q || ''),
                          detail: String(expected),
                          tone: 'error',
                          onClose: () => advanceEx(false),
                        });
                      }
                    }}
                    className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-sm font-bold text-[var(--text)] hover:border-[var(--brand)] hover:bg-[var(--brand-soft)]"
                  >
                    {opt}
                  </button>
                );
              })}
            </div>
          ) : curEx.item.answer != null ? (
            <div className="mt-4">
              <input
                type="text"
                dir="ltr"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    const ok = softMatchAnswer(typed, String(curEx.item.answer)).match;
                    if (ok) advanceEx(true);
                    else {
                      showFeedback({
                        title: 'راجع الإجابة الصح',
                        message: String(curEx.item.q || ''),
                        detail: String(curEx.item.answer),
                        tone: 'error',
                        onClose: () => advanceEx(false),
                      });
                    }
                  }
                }}
                placeholder="Type your answer..."
                className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-center font-latin text-sm font-bold outline-none focus:border-[var(--brand)]"
              />
              <button
                type="button"
                onClick={() => {
                  const ok = softMatchAnswer(typed, String(curEx.item.answer)).match;
                  if (ok) advanceEx(true);
                  else {
                    showFeedback({
                      title: 'راجع الإجابة الصح',
                      message: String(curEx.item.q || ''),
                      detail: String(curEx.item.answer),
                      tone: 'error',
                      onClose: () => advanceEx(false),
                    });
                  }
                }}
                className="btn-brand btn-shine mt-3 w-full py-3 text-sm"
              >
                تحقّق
              </button>
            </div>
          ) : (
            <button type="button" onClick={() => advanceEx(true)} className="btn-brand btn-shine mt-5 w-full py-3 text-sm">
              التالي (تمرين كتاب مطبوع)
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ── 2. Platform Unit View (all 7 interactive sections from ucontent.json!) ── */
interface UnitContentShape {
  mission?: string;
  grammar?: { title?: string; explain?: string[]; table?: { head?: string[]; rows?: string[][] }; items?: Array<{ q: string; opts: string[]; a: number; why?: string }> };
  listen?: { items?: Array<{ say: string; q: string; opts: string[]; a: number; why?: string }> };
  read?: { title?: string; text?: string; items?: Array<{ q: string; opts: string[]; a: number; why?: string }> };
  write?: { items?: Array<{ kind?: string; ar?: string; words?: string[]; a?: string; before?: string; after?: string }> };
  pron?: { items?: Array<{ say: string; opts: string[]; a: number; tip?: string }> };
  speak?: { items?: Array<{ q: string; model: string; ar?: string; tip?: string }> };
}

type UnitTab = 'grammar' | 'listen' | 'read' | 'write' | 'pron' | 'speak';

function PlatformUnitView({
  unitId,
  onBack,
  onComplete,
  showFeedback,
}: {
  unitId: string;
  onBack: () => void;
  onComplete: (score: number) => void;
  showFeedback: ReturnType<typeof useApp>['showFeedback'];
}) {
  const [data, setData] = useState<UnitContentShape | null>(null);
  const [unitConv, setUnitConv] = useState<{ place: string; lines: Array<{ n: number; who: string; en: string; ar: string }> } | null>(null);
  const [tab, setTab] = useState<UnitTab>('grammar');
  const [writeInputs, setWriteInputs] = useState<Record<number, string>>({});

  useEffect(() => {
    const unitNum = Number(unitId.replace('u', '')) || 0;
    void Promise.all([loadUnitContent(), loadTalkConv()]).then(([all, convs]) => {
      setData((all[unitId] as UnitContentShape) || null);
      const found = convs.find((c) => Number(c.unit) === unitNum) || null;
      setUnitConv(found ? { place: found.place, lines: found.lines } : null);
      setTab('grammar');
      setWriteInputs({});
    });
  }, [unitId]);

  const unitTabs: Array<{ key: UnitTab; label: string; icon: typeof Layers }> = [
    { key: 'grammar', label: 'القواعد', icon: Layers },
    { key: 'listen', label: 'استماع', icon: Headphones },
    { key: 'read', label: 'قراءة', icon: BookOpen },
    { key: 'write', label: 'كتابة', icon: PenLine },
    { key: 'pron', label: 'نطق', icon: Mic },
    { key: 'speak', label: 'تحدث', icon: MessageSquare },
  ];

  const handleMcq = (selected: number, correctIdx: number, correctText: string, why?: string) => {
    if (selected === correctIdx) {
      showFeedback({ title: 'إجابة ممتازة ✓', message: why || 'أحسنت، إجابتك صح!', tone: 'success' });
    } else {
      showFeedback({
        title: 'راجع الإجابة الصح',
        message: why || 'حاول تفتكر القاعدة دي:',
        detail: correctText,
        tone: 'error',
      });
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader onBack={onBack} title={`وحدة ${unitId.replace('u', '')}`} subtitle={data?.mission} />

      <div className="flex flex-wrap gap-2">
        {unitTabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-extrabold ${
                tab === t.key ? 'bg-[var(--brand)] text-white' : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {!data ? (
        <div className="card-le p-8 text-center text-sm font-bold text-[var(--text-muted)]">جاري تحميل محتوى الوحدة...</div>
      ) : (
        <>
          {tab === 'grammar' && data.grammar && (
            <div className="stagger flex flex-col gap-4">
              <div className="card-le p-5">
                <h2 className="text-base font-extrabold text-[var(--brand)]">{data.grammar.title}</h2>
                <ul className="mt-3 list-inside list-disc space-y-1.5 text-sm font-semibold text-[var(--text)]">
                  {(data.grammar.explain || []).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
                {data.grammar.table?.head && data.grammar.table?.rows && (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full rounded-xl border border-[var(--border)] text-center text-xs">
                      <thead className="bg-[var(--surface-2)] font-extrabold">
                        <tr>{data.grammar.table.head.map((h, i) => <th key={i} className="p-2">{h}</th>)}</tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--border)]">
                        {data.grammar.table.rows.map((r, i) => (
                          <tr key={i}>{r.map((c, j) => <td key={j} className="p-2 font-bold" dir="auto">{c}</td>)}</tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              {(data.grammar.items || []).map((it, idx) => (
                <div key={idx} className="card-le p-4">
                  <p className="font-latin text-sm font-extrabold text-[var(--text)]" dir="ltr">{it.q}</p>
                  <div className="stagger mt-3 grid grid-cols-3 gap-2" dir="ltr">
                    {it.opts.map((opt, oi) => (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => handleMcq(oi, it.a, it.opts[it.a], it.why)}
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] py-2.5 text-xs font-extrabold hover:border-[var(--brand)]"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'listen' && (
            <div className="stagger flex flex-col gap-3">
              {(data.listen?.items || []).map((it, idx) => (
                <div key={idx} className="card-le p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-extrabold text-[var(--text)]">{it.q}</p>
                    <button
                      type="button"
                      onClick={() => speakEnglish(it.say)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[var(--brand-soft)] px-3 py-1.5 text-xs font-extrabold text-[var(--brand)]"
                    >
                      <Volume2 className="h-4 w-4" />
                      <span>اسمع</span>
                    </button>
                  </div>
                  <div className="stagger mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {it.opts.map((opt, oi) => (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => handleMcq(oi, it.a, it.opts[it.a], it.why)}
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] py-2.5 text-xs font-extrabold hover:border-[var(--brand)]"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'read' && data.read && (
            <div className="stagger flex flex-col gap-4">
              <div className="card-le p-5">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="font-latin text-base font-extrabold text-[var(--brand)]" dir="ltr">{data.read.title}</h2>
                  <button
                    type="button"
                    onClick={() => speakEnglish(data.read?.text || '')}
                    className="inline-flex items-center gap-1 rounded-lg bg-[var(--brand-soft)] px-2.5 py-1 text-xs font-bold text-[var(--brand)]"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>اسمع</span>
                  </button>
                </div>
                <p className="font-latin text-sm font-semibold leading-loose text-[var(--text)]" dir="ltr">{data.read.text}</p>
              </div>
              {(data.read.items || []).map((it, idx) => (
                <div key={idx} className="card-le p-4">
                  <p className="text-sm font-extrabold text-[var(--text)]">{it.q}</p>
                  <div className="stagger mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {it.opts.map((opt, oi) => (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => handleMcq(oi, it.a, it.opts[it.a], it.why)}
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] py-2.5 text-xs font-extrabold hover:border-[var(--brand)]"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'write' && (
            <div className="stagger flex flex-col gap-3">
              {(data.write?.items || []).map((it, idx) => {
                const target = it.a || '';
                const val = writeInputs[idx] || '';
                return (
                  <div key={idx} className="card-le p-4">
                    <p className="text-sm font-extrabold text-[var(--text)]">{it.ar || `${it.before || ''} ___ ${it.after || ''}`}</p>
                    {it.words && (
                      <div className="mt-2 flex flex-wrap gap-1.5" dir="ltr">
                        {it.words.map((w, wi) => (
                          <span key={wi} className="rounded-lg bg-[var(--brand-soft)] px-2.5 py-1 font-latin text-xs font-bold text-[var(--brand)]">
                            {w}
                          </span>
                        ))}
                      </div>
                    )}
                    <div className="mt-3 flex gap-2">
                      <input
                        type="text"
                        dir="ltr"
                        value={val}
                        onChange={(e) => setWriteInputs((prev) => ({ ...prev, [idx]: e.target.value }))}
                        placeholder="Type the English sentence..."
                        className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2.5 font-latin text-xs font-bold outline-none focus:border-[var(--brand)]"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const ok = softMatchAnswer(val, target).match;
                          handleMcq(ok ? 1 : 0, 1, target);
                        }}
                        className="btn-brand btn-shine px-4 py-2 text-xs"
                      >
                        تحقّق
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'pron' && (
            <div className="stagger flex flex-col gap-3">
              {(data.pron?.items || []).map((it, idx) => (
                <div key={idx} className="card-le p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--text-muted)]">اسمع واختار الكلمة الصح</span>
                    <button
                      type="button"
                      onClick={() => speakEnglish(it.say)}
                      className="inline-flex items-center gap-1 rounded-xl bg-[var(--brand-soft)] px-3 py-1.5 text-xs font-extrabold text-[var(--brand)]"
                    >
                      <Volume2 className="h-4 w-4" />
                      <span>اسمع</span>
                    </button>
                  </div>
                  <div className="stagger mt-3 grid grid-cols-2 gap-2" dir="ltr">
                    {it.opts.map((opt, oi) => (
                      <button
                        key={oi}
                        type="button"
                        onClick={() => handleMcq(oi, it.a, it.opts[it.a], it.tip)}
                        className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] py-3 font-latin text-sm font-extrabold hover:border-[var(--brand)]"
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {tab === 'speak' && (
            <div className="stagger flex flex-col gap-3">
              {unitConv && (
                <section className="card-le p-4">
                  <h2 className="mb-3 text-sm font-extrabold text-[var(--brand)]">
                    محادثة الوحدة · {unitConv.place}
                  </h2>
                  <div className="flex flex-col gap-2">
                    {unitConv.lines.map((l, li) => (
                      <div key={li} className="flex items-start justify-between gap-3 rounded-xl bg-[var(--surface-soft)] px-3.5 py-2.5">
                        <div className="min-w-0 flex-1">
                          <div className="text-[10px] font-extrabold text-[var(--brand)]">
                            {l.who === 'a' ? 'المتحدث أ' : 'المتحدث ب'}
                          </div>
                          <div className="font-latin text-sm font-bold text-[var(--text)]" dir="ltr">{l.en}</div>
                          <div className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">{l.ar}</div>
                        </div>
                        <button type="button" onClick={() => speakEnglish(l.en)} className="text-[var(--brand)]">
                          <Volume2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              )}
              {(data.speak?.items || []).map((it, idx) => (
                <div key={idx} className="card-le p-4">
                  <p className="text-sm font-extrabold text-[var(--text)]">{it.q}</p>
                  <div className="mt-3 rounded-xl bg-[var(--brand-soft)] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-latin text-sm font-extrabold text-[var(--brand)]" dir="ltr">{it.model}</span>
                      <button type="button" onClick={() => speakEnglish(it.model)} className="text-[var(--brand)]">
                        <Volume2 className="h-4 w-4" />
                      </button>
                    </div>
                    {it.ar && <p className="mt-1 text-xs font-semibold text-[var(--text-muted)]">{it.ar}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              onComplete(100);
              showFeedback({ title: 'عاش! أتممت الوحدة', message: 'اتحفظت واتزامنت على حسابك.', tone: 'success', onClose: onBack });
            }}
            className="btn-brand btn-shine mt-2 flex w-full items-center justify-center gap-2 py-3.5 text-sm"
          >
            <CheckCircle2 className="h-4 w-4" />
            <span>اعتماد إكمال الوحدة</span>
          </button>
        </>
      )}
    </div>
  );
}

/* ── 3. Platform Talk Library Topic (talklib.json + topicq.json) ───────────── */
function TalkTopicView({ topicId, onBack }: { topicId: string; onBack: () => void }) {
  const [topic, setTopic] = useState<TalkLibTopic | null>(null);
  const [qs, setQs] = useState<Array<{ qEn: string; qAr: string; aEn: string; aAr: string }>>([]);

  useEffect(() => {
    void Promise.all([loadTalkLib(), loadTopicQuestions()]).then(([tl, tq]) => {
      setTopic(tl.find((x) => x.id === topicId) || null);
      setQs(tq.find((x) => x.id === topicId)?.questions || []);
    });
  }, [topicId]);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader onBack={onBack} title={topic?.titleAr || 'محادثة'} subtitle={topic?.titleEn} />

      {topic?.conversations?.map((conv, ci) => (
        <section key={ci} className="card-le p-4">
          <h2 className="mb-3 text-sm font-extrabold text-[var(--brand)]">{conv.title}</h2>
          <div className="flex flex-col gap-2.5">
            {conv.lines.map((l, li) => (
              <div key={li} className="flex items-start justify-between gap-3 rounded-xl bg-[var(--surface-soft)] px-3.5 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="text-[10px] font-extrabold text-[var(--brand)]">{l.who}</div>
                  <div className="font-latin text-sm font-bold text-[var(--text)]" dir="ltr">{l.en}</div>
                  <div className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">{l.ar}</div>
                </div>
                <button type="button" onClick={() => speakEnglish(l.en)} className="text-[var(--brand)]">
                  <Volume2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      ))}

      {qs.length > 0 && (
        <section className="card-le p-4">
          <h2 className="mb-3 text-sm font-extrabold text-[var(--brand)]">أسئلة وإجابات للموضوع</h2>
          <div className="flex flex-col gap-2.5">
            {qs.map((q, qi) => (
              <div key={qi} className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-latin text-sm font-extrabold text-[var(--text)]" dir="ltr">{q.qEn}</span>
                  <button type="button" onClick={() => speakEnglish(q.qEn)} className="text-[var(--brand)]"><Volume2 className="h-4 w-4" /></button>
                </div>
                <p className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">{q.qAr}</p>
                <div className="mt-2 rounded-lg bg-[var(--brand-soft)] px-3 py-1.5 font-latin text-xs font-bold text-[var(--brand)]" dir="ltr">
                  {q.aEn} — <span dir="rtl">{q.aAr}</span>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ── 4. Platform Reference (Irregular Verbs & Prepositions from ref.json) ─── */
function RefLessonView({ kind, onBack }: { kind: 'irregular' | 'preps'; onBack: () => void }) {
  const [irregular, setIrregular] = useState<Array<{ b: string; p: string; pp: string; ar: string }>>([]);
  const [preps, setPreps] = useState<Array<Record<string, string>>>([]);

  useEffect(() => {
    void loadRef().then((r) => {
      setIrregular(r.irregular || []);
      setPreps(r.preps || []);
    });
  }, []);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader onBack={onBack} title={kind === 'irregular' ? 'الأفعال الشاذة' : 'حروف الجر'} />

      {kind === 'irregular' ? (
        <div className="card-le overflow-x-auto">
          <table className="w-full text-center text-xs">
            <thead className="bg-[var(--surface-2)] font-extrabold">
              <tr>
                <th className="p-3">المصدر</th>
                <th className="p-3">الماضي</th>
                <th className="p-3">التصريف ٣</th>
                <th className="p-3">المعنى</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {irregular.map((v, i) => (
                <tr key={i} className="hover:bg-[var(--surface-soft)]">
                  <td className="p-3 font-latin font-extrabold text-[var(--brand)]" dir="ltr">
                    <button type="button" onClick={() => speakEnglish(`${v.b}, ${v.p}, ${v.pp}`)}>{v.b}</button>
                  </td>
                  <td className="p-3 font-latin font-bold" dir="ltr">{v.p}</td>
                  <td className="p-3 font-latin font-bold" dir="ltr">{v.pp}</td>
                  <td className="p-3 font-bold text-[var(--text-muted)]">{v.ar}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card-le divide-y divide-[var(--border)] overflow-hidden">
          {preps.map((p, i) => (
            <div key={i} className="flex items-start justify-between gap-3 p-4">
              <div>
                <div className="font-latin text-base font-extrabold text-[var(--brand)]" dir="ltr">{p.prep}</div>
                <div className="text-xs font-bold text-[var(--text)]">{p.ar}</div>
                {p.ex && <div className="mt-1 font-latin text-xs font-semibold text-[var(--text-muted)]" dir="ltr">{p.ex}</div>}
                {p.exAr && <div className="text-[11px] font-semibold text-[var(--text-subtle)]">{p.exAr}</div>}
              </div>
              <button type="button" onClick={() => speakEnglish(p.ex || p.prep || '')} className="text-[var(--brand)]">
                <Volume2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
