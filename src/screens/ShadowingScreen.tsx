import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  Clock,
  Loader2,
  Mic,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Star,
  TrendingDown,
  TrendingUp,
  Turtle,
  Volume2,
  X,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { PageHeader, SectionTitle } from '@/components/ui/PageHeader';
import { MicButton, isSpeechRecognizerSupported } from '@/components/ui/MicButton';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { speakEnglish, stopSpeech } from '@/lib/audio';
import { emitCelebration } from '@/lib/celebrate';
import { toArabicDigits } from '@/lib/srs';
import {
  addUserStory,
  BUILTIN_STORIES,
  generateStory,
  loadDictionary,
  loadStoryProgress,
  loadUserStories,
  saveStoryProgress,
  STORY_LEVELS,
  STORY_TOPICS,
  translateWord,
  type Dictionary,
  type StoryProgress,
} from '@/lib/stories';
import type { Story } from '@/types';

/* ── مقارنة كلمة بكلمة بين ما قاله المستخدم والجملة الأصلية ──────────────── */
function normWord(w: string): string {
  return w.toLowerCase().replace(/[^a-z0-9']/g, '');
}

function normalize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9'\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
}

/* مسافة تحرير (Levenshtein) مع حد أقصى — تُستخدم للتسامح مع أخطاء محرّك التعرّف */
function editDistance(a: string, b: string, max: number): number {
  const n = a.length;
  const m = b.length;
  if (Math.abs(n - m) > max) return max + 1;
  let prev = new Array<number>(m + 1);
  let cur = new Array<number>(m + 1);
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    cur[0] = i;
    for (let j = 1; j <= m; j++) {
      const cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
    }
    const swap = prev;
    prev = cur;
    cur = swap;
  }
  return prev[m];
}

/* كم خطأ نقبله؟ الكلمات القصيرة («the» / «walk») لازم تتطابق بالحرف عشان مايتحسبش
   نطق مختلف على إنه صح، والكلمات الطويلة بنسامح فيها خطأ أو خطأين. */
function toleranceFor(a: string, b: string): number {
  const minLen = Math.min(a.length, b.length);
  const maxLen = Math.max(a.length, b.length);
  if (minLen < 4 || maxLen <= 4) return 0;
  return maxLen <= 6 ? 1 : 2;
}

/* مُطابِق بذاكرة مؤقتة — الكلمات بتتكرر كتير («the», «I») فبنوفّر إعادة الحساب */
function makeMatcher(): (a: string, b: string) => boolean {
  const cache = new Map<string, boolean>();
  return (a, b) => {
    if (a === b) return true;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;
    const tol = toleranceFor(a, b);
    const ok = tol > 0 && editDistance(a, b, tol) <= tol;
    cache.set(key, ok);
    return ok;
  };
}

/* محاذاة تسلسلية (LCS) بتحترم ترتيب الكلمات، بدل مطابقة الكلمات مبعثرة:
   «seven I wake up at» مالهاش نفس نتيجة «I wake up at seven». */
function compareWords(target: string[], said: string[]): { marks: boolean[]; score: number } {
  const n = target.length;
  const m = said.length;
  const marks = new Array<boolean>(n).fill(false);
  if (!n || !m) return { marks, score: 0 };

  const same = makeMatcher();
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      dp[i][j] = same(target[i - 1], said[j - 1])
        ? dp[i - 1][j - 1] + 1
        : Math.max(dp[i - 1][j], dp[i][j - 1]);
    }
  }
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    if (same(target[i - 1], said[j - 1])) {
      marks[i - 1] = true;
      i--;
      j--;
    } else if (dp[i - 1][j] >= dp[i][j - 1]) {
      i--;
    } else {
      j--;
    }
  }
  return { marks, score: Math.round((dp[n][m] / n) * 100) };
}

function starsFor(score: number): number {
  return score >= 85 ? 3 : score >= 60 ? 2 : 1;
}

/* ── تفكيك القصة لنص متّصل: كلمات قابلة للنقر + علامات ترقيم ─────────────── */
interface StoryToken {
  text: string;
  /** الكلمة المُنقّاة للمقارنة (موجودة فقط لو النص كلمة) */
  word?: string;
  /** ترتيب الكلمة داخل قائمة كلمات القصة (للتلوين) */
  wi?: number;
}

function buildTokens(story: Story): { tokens: StoryToken[]; targets: string[] } {
  const tokens: StoryToken[] = [];
  const targets: string[] = [];
  for (const s of story.sentences) {
    for (const part of s.en.split(/(\s+)/)) {
      if (!part) continue;
      const word = normWord(part);
      if (/[A-Za-z]/.test(part) && word) {
        tokens.push({ text: part, word, wi: targets.length });
        targets.push(word);
      } else {
        tokens.push({ text: part });
      }
    }
  }
  return { tokens, targets };
}

type View = 'list' | 'story';

/**
 * شاشة التظليل بالقصص (Shadowing) — صفحة واحدة فول سكرين:
 *  - نص القصة متّصل (مش جملة جملة)، والضغط على أي كلمة يعرض ترجمتها في شريط.
 *  - مشغّل صوت في الأسفل يشغّل القصة كاملة (زي مشغّل الموسيقى).
 *  - في نفس الصفحة: اضغط المايك وكرّر → يتظلّل فوراً مع مؤقّت لكل محاولة.
 */
export function ShadowingScreen() {
  const { navigate, user, setImmersive } = useApp();
  const uid = user?.id;
  const [view, setView] = useState<View>('list');
  const [level, setLevel] = useState<string>('A1');
  const [userStories, setUserStories] = useState<Story[]>([]);
  const [progress, setProgress] = useState<Record<string, StoryProgress>>({});
  const [dict, setDict] = useState<Dictionary>(() => new Map());
  const [story, setStory] = useState<Story | null>(null);
  const [loading, setLoading] = useState(true);

  // الشاشة فول سكرين (تخفي شريط التنقل السفلي والهيدر العلوي)
  useEffect(() => {
    setImmersive(true);
    return () => {
      setImmersive(false);
      stopSpeech();
    };
  }, [setImmersive]);

  // تحميل القصص المحفوظة + التقدّم + القاموس مرة واحدة
  useEffect(() => {
    let active = true;
    (async () => {
      const [list, prog, d] = await Promise.all([loadUserStories(uid), loadStoryProgress(uid), loadDictionary()]);
      if (!active) return;
      setUserStories(list);
      setProgress(prog);
      setDict(d);
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [uid]);

  const allStories = useMemo(
    () => [...userStories, ...BUILTIN_STORIES].sort((a, b) => b.createdAt - a.createdAt),
    [userStories]
  );
  const levelStories = useMemo(() => allStories.filter((s) => s.level === level), [allStories, level]);

  const openStory = (s: Story) => {
    setStory(s);
    setView('story');
  };

  const backToList = () => {
    stopSpeech();
    setStory(null);
    setView('list');
    void loadStoryProgress(uid).then(setProgress);
  };

  const exit = () => {
    stopSpeech();
    navigate('home');
  };

  if (view === 'list' || !story) {
    return (
      <StoryListView
        level={level}
        setLevel={setLevel}
        loading={loading}
        stories={levelStories}
        progress={progress}
        uid={uid}
        onOpen={openStory}
        onGenerated={(s) => setUserStories((prev) => [s, ...prev])}
        onBack={exit}
      />
    );
  }

  return <StoryView key={story.id} story={story} dict={dict} uid={uid} onBack={backToList} />;
}

/* ══════════════════════════════════════════════════════════════════════════
   قائمة القصص: اختيار المستوى + توليد بالـAI + قصص المستوى
   ══════════════════════════════════════════════════════════════════════════ */
interface ListProps {
  level: string;
  setLevel: (l: string) => void;
  loading: boolean;
  stories: Story[];
  progress: Record<string, StoryProgress>;
  uid?: string;
  onOpen: (s: Story) => void;
  onGenerated: (s: Story) => void;
  onBack: () => void;
}

function StoryListView({ level, setLevel, loading, stories, progress, uid, onOpen, onGenerated, onBack }: ListProps) {
  const [topic, setTopic] = useState<string>(STORY_TOPICS[0]);
  const [custom, setCustom] = useState('');
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const finalTopic = custom.trim() || topic;

  const generate = async () => {
    if (generating) return;
    setGenerating(true);
    setError(null);
    const res = await generateStory(level, finalTopic);
    setGenerating(false);
    if (!res.ok) {
      setError(res.error);
      return;
    }
    await addUserStory(res.story, uid);
    onGenerated(res.story);
    onOpen(res.story);
  };

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="shrink-0 px-4 pt-4 lg:px-8 lg:pt-6">
        <PageHeader
          eyebrow="النطق"
          title="النطق والتظليل"
          icon={Mic}
          subtitle="اقرأ القصة، ظلّلها بصوتك، وقارن تحسّنك"
          onBack={onBack}
        />
      </div>

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-4 pb-10 pt-4 lg:px-8">
        {/* اختيار المستوى */}
        <div className="card-le p-4">
          <SectionTitle>مستواك</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {STORY_LEVELS.map((lv) => (
              <button
                key={lv}
                type="button"
                onClick={() => setLevel(lv)}
                className={`rounded-xl px-4 py-2 text-sm font-extrabold transition-all ${
                  level === lv
                    ? 'bg-[var(--brand)] text-white shadow-sm'
                    : 'border border-[var(--border)] bg-[var(--surface-soft)] text-[var(--text-muted)]'
                }`}
              >
                {lv}
              </button>
            ))}
          </div>
        </div>

        {/* توليد قصة بالذكاء الاصطناعي */}
        <div className="card-le p-4">
          <SectionTitle>ولّد قصة جديدة بالذكاء الاصطناعي</SectionTitle>
          <p className="text-xs font-semibold text-[var(--text-muted)]">
            اختار المستوى فوق، وحدّد الموضوع — والمولّد يكتبلك قصة قصيرة على مقاسك.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {STORY_TOPICS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  setTopic(t);
                  setCustom('');
                }}
                className={`rounded-full px-3 py-1.5 text-xs font-extrabold transition-all ${
                  !custom && topic === t
                    ? 'bg-[var(--brand-soft)] text-[var(--brand)] ring-1 ring-[var(--brand)]/40'
                    : 'border border-[var(--border)] bg-[var(--surface-soft)] text-[var(--text-muted)]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-2">
            <input
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
              placeholder="أو اكتب موضوع بالعربي (اختياري)"
              className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2.5 text-sm font-semibold text-[var(--text)] outline-none focus:border-[var(--brand)]"
            />
            <button
              type="button"
              onClick={generate}
              disabled={generating}
              className="btn-brand inline-flex shrink-0 items-center gap-1.5 px-4 py-2.5 text-sm disabled:opacity-60"
            >
              {generating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {generating ? 'بيكتب...' : 'ولّد'}
            </button>
          </div>
          {error && <p className="mt-2 text-xs font-bold text-[var(--rose)]">{error}</p>}
        </div>

        {/* قصص المستوى */}
        <div className="card-le p-4">
          <SectionTitle>قصص مستوى {level}</SectionTitle>
          {loading ? (
            <div className="space-y-3">
              <div className="skeleton-shimmer h-20 rounded-2xl" />
              <div className="skeleton-shimmer h-20 rounded-2xl" />
            </div>
          ) : stories.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--border)] p-6 text-center">
              <BookOpen className="mx-auto h-7 w-7 text-[var(--text-subtle)]" />
              <p className="mt-2 text-xs font-semibold text-[var(--text-muted)]">
                مفيش قصص بالمستوى ده لسه — ولّد واحدة فوق أو غيّر المستوى.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              {stories.map((s) => {
                const pr = progress[s.id];
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => onOpen(s)}
                    className="card-hover flex items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] p-3.5 text-right"
                  >
                    <div className="hero-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white">
                      {s.source === 'ai' ? <Sparkles className="h-5 w-5" /> : <BookOpen className="h-5 w-5" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-extrabold text-[var(--text)]">{s.titleAr}</div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] font-semibold text-[var(--text-subtle)]">
                        <span className="font-latin" dir="ltr">
                          {s.title}
                        </span>
                        <span>·</span>
                        <span>{toArabicDigits(s.sentences.length)} جُمل</span>
                        <span>·</span>
                        <span>{s.topic}</span>
                      </div>
                    </div>
                    {pr && pr.attempts > 0 && (
                      <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[var(--mint-soft)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--mint)]">
                        <Star className="h-3 w-3 fill-current" />
                        {toArabicDigits(pr.best)}٪
                      </span>
                    )}
                    <ChevronLeft className="h-5 w-5 shrink-0 text-[var(--text-subtle)]" />
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ══════════════════════════════════════════════════════════════════════════
   صفحة القصة: قراءة + تظليل مباشر + مشغّل صوت — كلها في مكان واحد
   ══════════════════════════════════════════════════════════════════════════ */
interface StoryViewProps {
  story: Story;
  dict: Dictionary;
  uid?: string;
  onBack: () => void;
}

interface Attempt {
  score: number;
  secs: number;
  marks: boolean[];
}

/* مؤشّر صوت نابض يظهر أثناء التظليل المباشر */
function VoiceBars() {
  return (
    <div className="flex h-8 items-center justify-center gap-[3px]" aria-hidden>
      {[40, 70, 100, 60, 90, 45, 75].map((h, i) => (
        <span
          key={i}
          className="animate-voice-bar w-1 rounded-full bg-[var(--brand)]/70"
          style={{ height: `${h}%`, animationDelay: `${i * 90}ms` }}
        />
      ))}
    </div>
  );
}

function StoryView({ story, dict, uid, onBack }: StoryViewProps) {
  const { tokens, targets } = useMemo(() => buildTokens(story), [story]);
  const fullText = useMemo(() => story.sentences.map((s) => s.en).join(' '), [story]);

  const [picked, setPicked] = useState<string | null>(null);
  const [said, setSaid] = useState('');
  const [live, setLive] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [playing, setPlaying] = useState(false);
  const [slow, setSlow] = useState(false);
  const [speechOk] = useState(() => isSpeechRecognizerSupported());

  const startRef = useRef(0);
  const saidRef = useRef('');
  const celebratedRef = useRef(false);

  const liveResult = useMemo(() => compareWords(targets, normalize(said)), [targets, said]);
  const first = attempts[0];
  const last = attempts[attempts.length - 1];
  const marks = live ? liveResult.marks : last?.marks ?? null;
  const score = live ? liveResult.score : last?.score ?? 0;
  const done = attempts.length > 0;
  const improved = attempts.length > 1 && last.score > first.score;

  /* الكلمات اللي المستخدم مالّهاش في آخر محاولة — لعرضها مع ترجمتها وزر سماع.
     بنستخدم marks الخاصة بآخر محاولة مكتملة (مش نتيجة التظليل المباشر) عشان
     القائمة مايرقصش وهي بيعدّل المحاولة الجديدة. */
  const missedWords = useMemo(() => {
    const m = last?.marks;
    if (!m) return [];
    const out: { text: string; ar: string | null }[] = [];
    const seen = new Set<string>();
    for (const tk of tokens) {
      if (tk.wi === undefined || m[tk.wi] || !tk.word || seen.has(tk.word)) continue;
      seen.add(tk.word);
      out.push({ text: tk.word, ar: translateWord(tk.word, story.words, dict) });
    }
    return out;
  }, [last, tokens, story.words, dict]);

  // المؤقّت: يحسب زمن كل محاولة تظليل
  useEffect(() => {
    if (!live) return;
    const id = window.setInterval(() => {
      setElapsed(startRef.current ? (Date.now() - startRef.current) / 1000 : 0);
    }, 100);
    return () => window.clearInterval(id);
  }, [live]);

  useEffect(() => () => stopSpeech(), []);

  // احتفال بسيط عند أول نتيجة جيدة
  useEffect(() => {
    if (!done || celebratedRef.current) return;
    if (Math.max(...attempts.map((a) => a.score)) >= 75) {
      celebratedRef.current = true;
      emitCelebration('burst');
    }
  }, [done, attempts]);

  const onPartial = useCallback((text: string) => {
    saidRef.current = text;
    setSaid(text);
  }, []);

  const onMicStart = useCallback(() => {
    startRef.current = Date.now();
    saidRef.current = '';
    setSaid('');
    setElapsed(0);
    setLive(true);
  }, []);

  const onMicEnd = useCallback(() => {
    const secs = startRef.current ? Math.round((Date.now() - startRef.current) / 100) / 10 : 0;
    const text = saidRef.current;
    setLive(false);
    if (!text.trim()) return;
    const r = compareWords(targets, normalize(text));
    setAttempts((prev) => [...prev, { score: r.score, secs, marks: r.marks }]);
    void saveStoryProgress(story.id, { score: r.score, attempts: 1 }, uid);
  }, [targets, story.id, uid]);

  const togglePlay = () => {
    if (playing) {
      stopSpeech();
      setPlaying(false);
      return;
    }
    setPlaying(true);
    speakEnglish(fullText, slow ? 0.6 : 0.92, () => setPlaying(false));
  };

  const reset = () => {
    setAttempts([]);
    setSaid('');
    saidRef.current = '';
    setElapsed(0);
    celebratedRef.current = false;
  };

  const meaning = picked ? translateWord(picked, story.words, dict) : null;
  const stars = starsFor(last?.score ?? 0);
  const bestScore = attempts.length ? Math.max(...attempts.map((a) => a.score)) : 0;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      {/* الهيدر */}
      <div className="shrink-0 px-4 pt-4 lg:px-8 lg:pt-6">
        <PageHeader
          eyebrow={`تظليل · ${story.level}`}
          title={story.titleAr}
          icon={Mic}
          subtitle={story.title}
          onBack={onBack}
          actions={
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--brand)]/20 bg-[var(--brand-soft)] px-3 py-1.5 text-[11px] font-extrabold text-[var(--brand)]">
              <BookOpen className="h-3.5 w-3.5" />
              {toArabicDigits(story.sentences.length)} جُمل · {toArabicDigits(targets.length)} كلمة
            </span>
          }
        />
      </div>

      {/* محتوى قابل للتمرير */}
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-6 pt-4 lg:px-8">
        {/* سطح القراءة */}
        <section className="card-le overflow-hidden">
          <div className="hero-gradient h-1.5 w-full" />
          <div className="p-4 sm:p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[11px] font-extrabold text-[var(--text-subtle)]">
                <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-[var(--brand-soft)] text-[var(--brand)]">
                  <Volume2 className="h-3.5 w-3.5" />
                </span>
                اضغط على أي كلمة تسمع نطقها وتشوف ترجمتها
              </div>
              {done && (
                <div className="flex items-center gap-2.5 text-[10px] font-extrabold text-[var(--text-subtle)]">
                  <span className="inline-flex items-center gap-1">
                    <i className="h-2 w-2 rounded-full bg-[var(--mint)]" />
                    صح
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <i className="h-2 w-2 rounded-full bg-[var(--rose)]" />
                    محتاج تدريب
                  </span>
                </div>
              )}
            </div>

            <p
              className="font-latin text-[1.3rem] font-semibold leading-[2.05] text-[var(--text)] sm:text-[1.45rem]"
              dir="ltr"
            >
              {tokens.map((tk, i) => {
                if (tk.wi === undefined) return <span key={i}>{tk.text}</span>;
                const marked = marks ? marks[tk.wi] : undefined;
                const cls =
                  marked === true
                    ? 'bg-[var(--mint-soft)] text-[var(--mint)]'
                    : marked === false && !live
                      ? 'bg-[var(--rose-soft)] text-[var(--rose)] underline decoration-[var(--rose)]/40 decoration-wavy decoration-2 underline-offset-4'
                      : 'text-[var(--text)]';
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setPicked(tk.text);
                      speakEnglish(tk.text.replace(/[^A-Za-z']/g, ''));
                    }}
                    className={`mx-[1px] inline-block rounded-lg px-[5px] py-[1px] font-bold transition-all duration-200 hover:-translate-y-0.5 hover:bg-[var(--brand-soft)] hover:shadow-[var(--shadow-card)] ${cls}`}
                  >
                    {tk.text}
                  </button>
                );
              })}
            </p>
          </div>
        </section>

        {/* لوحة التظليل */}
        <section className="card-le overflow-hidden">
          <div className="flex items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--brand-soft)] text-[var(--brand)]">
                <Mic className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-extrabold text-[var(--text)]">التظليل بصوتك</div>
                <div className="truncate text-[11px] font-bold text-[var(--text-subtle)]">
                  اسمع القصة، كرّرها، وشوف دقتك لحظة بلحظة
                </div>
              </div>
            </div>
            <span
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-extrabold transition-colors ${
                live
                  ? 'bg-[var(--rose-soft)] text-[var(--rose)]'
                  : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {toArabicDigits(elapsed.toFixed(1))} ث
            </span>
          </div>

          <div className="flex flex-col items-center gap-4 px-4 py-6">
            {speechOk ? (
              <MicButton
                variant="hero"
                continuous
                interim
                onPartial={onPartial}
                onStart={onMicStart}
                onEnd={onMicEnd}
                label={live ? 'وقف التظليل' : 'ابدأ التظليل'}
              />
            ) : (
              <div className="w-full rounded-2xl border border-dashed border-[var(--border)] bg-[var(--surface-soft)] p-4 text-center">
                <p className="text-xs font-bold text-[var(--text-muted)]">
                  المتصفّح ده مش بيدعم التعرّف على الصوت. افتح المنصة على Chrome أو Edge عشان تقدر تسجّل صوتك،
                  وفي الوقت الحالي استخدم زرّ التشغيل للاستماع والترديد.
                </p>
              </div>
            )}

            <div className="text-center">
              <div className="text-sm font-extrabold text-[var(--text)]">
                {live ? 'بسمعك… اتكلم عادي' : done ? 'كرّر المحاولة وحسّن دقتك' : 'اضغط المايك وابدأ التظليل'}
              </div>
              <div className="mt-1 text-[11px] font-bold text-[var(--text-subtle)]">
                {live ? 'التلوين بيتغيّر أثناء كلامك' : 'كل كلمة تنطقها صح هتتلون أخضر فوراً'}
              </div>
            </div>

            {live && <VoiceBars />}

            {live && (
              <div className="w-full animate-fade-in">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-extrabold text-[var(--text-subtle)]">
                  <span>الدقة المباشرة</span>
                  <span className="font-latin text-[var(--brand)]" dir="ltr">
                    {toArabicDigits(liveResult.score)}%
                  </span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--surface-2)]">
                  <div
                    className="h-full rounded-full transition-[width] duration-300 ease-out"
                    style={{
                      width: `${liveResult.score}%`,
                      background: 'linear-gradient(90deg, var(--brand-light), var(--brand))',
                    }}
                  />
                </div>
              </div>
            )}

            {said.trim() && (
              <div className="w-full animate-fade-in rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3">
                <div className="text-[10px] font-extrabold tracking-wide text-[var(--text-subtle)]">اللي سمعناه</div>
                <p className="font-latin mt-1 text-sm font-semibold leading-relaxed text-[var(--text)]" dir="ltr">
                  {said}
                </p>
              </div>
            )}
          </div>

          {/* النتيجة */}
          {done && !live && (
            <div className="animate-fade-in border-t border-[var(--border)] bg-[var(--surface-soft)]/70 p-4 sm:p-5">
              <div className="flex items-center gap-4">
                <ProgressRing value={score} max={100} size={92} label="دقة" inverted={false} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-0.5">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <Star
                        key={i}
                        className={`h-[18px] w-[18px] ${
                          i < stars ? 'fill-[var(--amber)] text-[var(--amber)]' : 'text-[var(--border)]'
                        }`}
                      />
                    ))}
                  </div>
                  <div className="mt-1 text-sm font-extrabold text-[var(--text)]">
                    {stars === 3 ? 'نطق ممتاز 🎯' : stars === 2 ? 'قريب جدًا من المطلوب' : 'محتاج تكرار تاني'}
                  </div>
                  <div className="mt-2 flex flex-wrap items-center gap-1.5" dir="rtl">
                    {attempts.map((a, i) => (
                      <span
                        key={i}
                        className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--text)]"
                      >
                        <span className="text-[var(--text-subtle)]">{toArabicDigits(i + 1)}</span>
                        {toArabicDigits(a.score)}٪
                        <span className="text-[var(--text-subtle)]">· {toArabicDigits(a.secs)}ث</span>
                      </span>
                    ))}
                  </div>
                  {attempts.length > 1 && (
                    <div
                      className={`mt-2.5 inline-flex items-center gap-1 text-[11px] font-extrabold ${
                        improved ? 'text-[var(--mint)]' : 'text-[var(--amber)]'
                      }`}
                    >
                      {improved ? <TrendingUp className="h-3.5 w-3.5" /> : <TrendingDown className="h-3.5 w-3.5" />}
                      {improved
                        ? `تحسّنت من ${toArabicDigits(first.score)}٪ إلى ${toArabicDigits(last.score)}٪`
                        : `أفضل محاولة ${toArabicDigits(bestScore)}٪ — كرّر تاني`}
                    </div>
                  )}
                </div>
              </div>

              {missedWords.length > 0 && (
                <div className="mt-4 rounded-2xl border border-[var(--rose)]/25 bg-[var(--rose-soft)]/45 p-3.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-extrabold text-[var(--rose)]">
                    <Volume2 className="h-3.5 w-3.5" />
                    كلمات محتاجة تدريب ({toArabicDigits(missedWords.length)}) — اضغط عليها تسمع النطق الصح
                  </div>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {missedWords.map((w) => (
                      <button
                        key={w.text}
                        type="button"
                        onClick={() => speakEnglish(w.text)}
                        title="اسمع النطق"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5 text-[11px] font-extrabold text-[var(--text)] transition-all hover:-translate-y-0.5 hover:border-[var(--brand)]/50 hover:shadow-[var(--shadow-card)]"
                      >
                        <span className="font-latin" dir="ltr">
                          {w.text}
                        </span>
                        <span className="font-bold text-[var(--text-subtle)]">{w.ar ?? '—'}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={reset}
                className="btn-brand mt-4 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs"
              >
                <RotateCcw className="h-4 w-4" />
                محاولة جديدة
              </button>
            </div>
          )}
        </section>

        <button
          type="button"
          onClick={onBack}
          className="mx-auto flex w-fit items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs font-extrabold text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
        >
          <ArrowLeft className="h-4 w-4" />
          كل القصص
        </button>
      </div>

      {/* شريط ترجمة الكلمة المختارة */}
      {picked && (
        <div className="shrink-0 border-t border-[var(--border)] bg-[var(--glass-strong)] px-4 py-3 backdrop-blur-xl lg:px-8">
          <div className="mx-auto flex max-w-md items-center gap-3">
            <button
              type="button"
              onClick={() => speakEnglish(picked.replace(/[^A-Za-z']/g, ''))}
              aria-label="اسمع الكلمة"
              className="hero-gradient flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white"
            >
              <Volume2 className="h-5 w-5" />
            </button>
            <div className="min-w-0 flex-1">
              <div className="font-latin text-lg font-extrabold leading-tight text-[var(--text)]" dir="ltr">
                {picked}
              </div>
              <div className="text-sm font-bold text-[var(--brand)]">
                {meaning || 'مفيش ترجمة للكلمة دي — اسمع نطقها بالزر'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setPicked(null)}
              aria-label="إغلاق"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[var(--text-subtle)] transition-colors hover:text-[var(--text)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* مشغّل القصة */}
      <div
        className="shrink-0 border-t border-[var(--border)] bg-[var(--glass-strong)] px-4 pt-3 backdrop-blur-xl lg:px-8"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 0.75rem)' }}
      >
        <div className="mx-auto flex max-w-md items-center gap-3">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={playing ? 'إيقاف' : 'تشغيل القصة'}
            className="hero-gradient flex h-14 w-14 shrink-0 items-center justify-center rounded-full text-white transition-transform active:scale-95"
          >
            {playing ? <Pause className="h-5 w-5" /> : <Play className="ms-0.5 h-5 w-5" />}
          </button>

          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <span className="truncate text-sm font-extrabold text-[var(--text)]">{story.titleAr}</span>
              <span className="shrink-0 rounded-md bg-[var(--brand-soft)] px-1.5 py-0.5 text-[10px] font-extrabold text-[var(--brand)]">
                {story.level}
              </span>
            </div>
            {playing ? (
              <div className="mt-1.5 flex h-3 items-end gap-0.5">
                {[55, 100, 40, 85, 65].map((h, i) => (
                  <span
                    key={i}
                    className="animate-voice-bar w-0.5 rounded-full bg-[var(--brand)]"
                    style={{ height: `${h}%`, animationDelay: `${i * 110}ms` }}
                  />
                ))}
              </div>
            ) : (
              <div className="font-latin mt-0.5 truncate text-[11px] font-semibold text-[var(--text-subtle)]" dir="ltr">
                {story.title}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setSlow((v) => !v)}
            aria-label="سرعة التشغيل"
            className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-extrabold transition-colors ${
              slow
                ? 'border-[var(--brand)] bg-[var(--brand-soft)] text-[var(--brand)]'
                : 'border-[var(--border)] bg-[var(--surface-soft)] text-[var(--text-muted)]'
            }`}
          >
            <Turtle className="h-4 w-4" />
            {slow ? 'بطيء' : 'عادي'}
          </button>
        </div>
      </div>
    </div>
  );
}
