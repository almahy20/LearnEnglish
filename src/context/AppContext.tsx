import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Session, User } from '@supabase/supabase-js';
import type {
  AppProgressState,
  FeedbackModalState,
  RouteKey,
  UnitItem,
  WordItem,
  WorkMode,
} from '@/types';
import { loadUnits, loadWords } from '@/lib/dataLoader';
import { createInitialState, gradeWord } from '@/lib/srs';
import { loadLocalState, readStoredTheme, saveLocalState } from '@/lib/storage';
import { supabase } from '@/lib/supabase';
import { pullProgressFromCloud, pushProgressToCloud } from '@/lib/sync';
import { playTone, setAudioEnabled, setPreferredVoice } from '@/lib/audio';
import { emitCelebration } from '@/lib/celebrate';

/* مفتاح تخزين جلسة Supabase (لازم يطابق storageKey في src/lib/supabase.ts) */
const AUTH_STORAGE_KEY = 'le.supabase.auth';

/* الشاشات المعروفة — بنستخدمها للتنقّل من الإشعارات (deep-link) */
const ROUTES: RouteKey[] = [
  'home', 'skills', 'lesson', 'words', 'coach', 'play', 'game', 'shadow', 'rooms', 'progress', 'mistakes', 'settings',
];

/* يقرأ الجلسة المحفوظة من localStorage بشكل متزامن — عشان التطبيق يفتح أوفلاين
   من غير ما يستنّى أي نداء شبكة، فالمستخدم المسجّل يدخل حتى بدون إنترنت.
   الشروط هنا لازم تطابق تعريف Supabase للجلسة الصالحة (access + refresh + expires_at)
   عشان ما نبنيش حالة React على جلسة العميل نفسه بيرفضها. */
function readStoredSession(): Session | null {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Session | null;
    if (
      parsed &&
      parsed.access_token &&
      parsed.refresh_token &&
      typeof parsed.expires_at === 'number' &&
      parsed.user &&
      parsed.user.id
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

/* يمسح الجلسة المحفوظة محلياً */
function clearStoredSession(): void {
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

interface NavParams {
  course?: string;
  lessonId?: string;
  mode?: 'learn' | 'review' | 'mistakes' | 'test';
  gameKey?: string;
  roomId?: string;
  unit?: number;
}

interface AppContextValue {
  session: Session | null;
  user: User | null;
  authLoading: boolean;
  state: AppProgressState;
  words: WordItem[];
  units: UnitItem[];
  dataLoading: boolean;
  route: RouteKey;
  navParams: NavParams;
  navigate: (route: RouteKey, params?: NavParams) => void;
  /** وضع ملء الشاشة: تخفي الشاشة شريط التنقل السفلي والهيدر العلوي وتدير اسكرولها بنفسها (زي الدردشة) */
  immersive: boolean;
  setImmersive: (value: boolean) => void;
  updateState: (updater: (prev: AppProgressState) => AppProgressState) => void;
  recordGrade: (
    wordId: string,
    correct: boolean,
    options?: {
      kind?: 'recall' | 'produce' | 'game';
      question?: string;
      said?: string;
      right?: string;
      reason?: string;
    }
  ) => void;
  markLessonDone: (lessonId: string, score?: number) => void;
  toggleTheme: () => void;
  setWorkMode: (mode: WorkMode) => void;
  syncNow: () => Promise<void>;
  syncing: boolean;
  signOut: () => Promise<void>;
  feedback: FeedbackModalState | null;
  showFeedback: (modal: Omit<FeedbackModalState, 'open'>) => void;
  dismissFeedback: () => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [state, setState] = useState<AppProgressState>(() => {
    const base = createInitialState();
    const storedTheme = readStoredTheme();
    return {
      ...base,
      ...(storedTheme ? { theme: storedTheme } : {}),
    };
  });
  const [words, setWords] = useState<WordItem[]>([]);
  const [units, setUnits] = useState<UnitItem[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [route, setRoute] = useState<RouteKey>('home');
  const [navParams, setNavParams] = useState<NavParams>({});
  const [immersive, setImmersive] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackModalState | null>(null);

  const syncTimerRef = useRef<number | null>(null);
  const firstDirtyAtRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  const persistReadyRef = useRef(false);
  const pushedNameRef = useRef('');

  // حدّث الـref بعد الـcommit بدل الكتابة أثناء الرسم
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // احفظ الحالة محلياً بعد أي تغيير (جانب خارج مُحدّث setState)
  useEffect(() => {
    if (!persistReadyRef.current) return;
    void saveLocalState(state, session?.user?.id);
  }, [state, session?.user?.id]);

  // Apply light/dark theme to document element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
  }, [state.theme]);

  // زامن إعداد «الأصوات» مع محرّك صوت الألعاب (موسيقى + مؤثرات)
  useEffect(() => {
    setAudioEnabled(state.soundEnabled);
  }, [state.soundEnabled]);

  // زامن صوت المتصفح المختار مع محرّك النطق
  useEffect(() => {
    setPreferredVoice(state.speechVoice);
  }, [state.speechVoice]);

  // احفظ اسم العرض على حسابك (metadata) ليبقى ثابتاً على كل أجهزتك
  useEffect(() => {
    if (!session?.user) return;
    const name = state.displayName?.trim();
    if (!name || name === 'متعلّم' || pushedNameRef.current === name) return;
    const t = window.setTimeout(() => {
      pushedNameRef.current = name;
      void supabase.auth.updateUser({ data: { display_name: name } });
    }, 900);
    return () => window.clearTimeout(t);
  }, [state.displayName, session?.user?.id]);

  // Lazy-load core word bank & units once
  useEffect(() => {
    let active = true;
    Promise.all([loadWords(), loadUnits()])
      .then(([w, u]) => {
        if (!active) return;
        setWords(w);
        setUnits(u);
      })
      .finally(() => {
        if (active) setDataLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Auth listener (Mandatory Supabase Login) — أوفلاين-أولاً:
  // نعتمد الجلسة المحفوظة فوراً، ونفحص السحابة في الخلفية بمهلة قصيرة،
  // عشان التطبيق مايتعلّقش على شاشة التحميل لما الجهاز يبقى بدون إنترنت.
  useEffect(() => {
    let active = true;
    let authoritative = false; // خلّص نداء getSession؟ (وقتها المهلة القصيرة مالهاش لزمة)
    let repairing = false;
    let needRepair = false;

    /* الجلسة موجودة في التخزين لكن عميل Supabase مش شايفها (تجديث التوكن فشل
       مؤقتاً بسبب الشبكة). لازم نعيد تأسيسها داخل العميل نفسه، مش في حالة React
       بس — لأن المزامنة والمدرّب وإشعارات الدفع كلهم بيقروا جلسة العميل مباشرة،
       فمن غير كده بيقولوا «سجّل الدخول أولاً» رغم إن الواجهة بتبيّن إنك مسجّل. */
    const repairClientSession = (stored: Session) => {
      if (repairing || !stored.refresh_token) return;
      repairing = true;
      void supabase.auth
        .setSession({ access_token: stored.access_token, refresh_token: stored.refresh_token })
        .then(({ data, error }) => {
          if (!active) return;
          if (data.session) {
            needRepair = false;
            setSession(data.session);
            setAuthLoading(false);
            return;
          }
          // خطأ شبكة مؤقت → نسيب الجلسة كما هي وهنعيد المحاولة لما الشبكة ترجع
          if (error && (error as { name?: string }).name === 'AuthRetryableFetchError') return;
          // توكن التجديد مرفوض فعلاً → الجلسة خلصت بجد، نرجع لشاشة الدخول
          needRepair = false;
          clearStoredSession();
          setSession(null);
          setAuthLoading(false);
        })
        .catch(() => {
          /* ignore */
        })
        .finally(() => {
          repairing = false;
        });
    };

    /* بنقبل أي جلسة جديدة، لكن بنرفض «null» طالما لسه فيه جلسة محفوظة في التخزين،
       وبنسجّل إننا محتاجين نعيد تأسيس جلسة العميل.
       الاستثناء الوحيد: حدث خروج حقيقي (SIGNED_OUT). */
    const apply = (next: Session | null, force = false) => {
      if (!active) return;
      if (!next && !force) {
        const stored = readStoredSession();
        if (stored) {
          needRepair = true;
          setSession(stored);
          setAuthLoading(false);
          repairClientSession(stored);
          return;
        }
      }
      needRepair = false;
      setSession(next);
      setAuthLoading(false);
    };

    // فيه جلسة محفوظة؟ افتح التطبيق على طول من غير انتظار الشبكة.
    const cached = readStoredSession();
    if (cached) apply(cached);

    // لو النداء اتعلّق (أوفلاين)، ما نسيبهوش على شاشة التحميل.
    const timer = window.setTimeout(() => {
      if (authoritative) return;
      setAuthLoading(false);
    }, 2500);

    supabase.auth
      .getSession()
      .then(({ data }) => {
        authoritative = true;
        window.clearTimeout(timer);
        apply(data.session ?? null);
      })
      .catch(() => {
        authoritative = true;
        window.clearTimeout(timer);
        setAuthLoading(false);
      });

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        apply(null, true);
        return;
      }
      apply(nextSession ?? null);
    });

    // لما الشبكة ترجع أو التاب يبان تاني، نعيد محاولة تأسيس الجلسة لو لسه محتاجة.
    const retry = () => {
      if (!needRepair) return;
      const stored = readStoredSession();
      if (stored) repairClientSession(stored);
    };
    window.addEventListener('online', retry);
    document.addEventListener('visibilitychange', retry);

    return () => {
      active = false;
      window.clearTimeout(timer);
      window.removeEventListener('online', retry);
      document.removeEventListener('visibilitychange', retry);
      sub.subscription.unsubscribe();
    };
  }, []);

  // Hydrate local state & pull from Supabase after auth
  useEffect(() => {
    const uid = session?.user?.id;
    if (!uid) return;
    let active = true;
    (async () => {
      const local = await loadLocalState(uid);
      if (!active) return;
      const metaName =
        (session.user.user_metadata?.display_name as string | undefined) ||
        session.user.email?.split('@')[0] ||
        local.displayName;
      const initial: AppProgressState = {
        ...local,
        displayName: local.displayName === 'متعلّم' ? metaName : local.displayName,
      };
      persistReadyRef.current = true;
      setState(initial);

      try {
        setSyncing(true);
        const { state: merged } = await pullProgressFromCloud(uid, initial);
        if (!active) return;
        setState(merged);
      } catch {
        // Offline — keep local state seamlessly
      } finally {
        if (active) setSyncing(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [session?.user?.id]);

  const scheduleCloudPush = useCallback((uid: string) => {
    // trailing debounce 2.5s مع سقف أقصى 10s عشان المزامنة ما تتأجّلش للأبد أثناء الاستخدام المكثّف
    const MAX_WAIT_MS = 10000;
    const now = Date.now();
    if (firstDirtyAtRef.current == null) firstDirtyAtRef.current = now;
    const delay = Math.max(0, Math.min(2500, MAX_WAIT_MS - (now - firstDirtyAtRef.current)));
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
      firstDirtyAtRef.current = null;
      void (async () => {
        setSyncing(true);
        try {
          const res = await pushProgressToCloud(uid, stateRef.current);
          if (res.ok) {
            setState(res.state);
            await saveLocalState(res.state, uid);
          }
        } finally {
          setSyncing(false);
        }
      })();
    }, delay);
  }, []);

  const updateState = useCallback(
    (updater: (prev: AppProgressState) => AppProgressState) => {
      const uid = session?.user?.id;
      persistReadyRef.current = true;
      setState((prev) => updater(prev));
      if (uid) scheduleCloudPush(uid);
    },
    [session?.user?.id, scheduleCloudPush]
  );

  const recordGrade = useCallback(
    (
      wordId: string,
      correct: boolean,
      options?: {
        kind?: 'recall' | 'produce' | 'game';
        question?: string;
        said?: string;
        right?: string;
        reason?: string;
      }
    ) => {
      // الألعاب لها محرّك صوت خاص (موسيقى + مؤثرات) فلا نكرّر النغمة البسيطة
      if (options?.kind !== 'game') playTone(correct ? 'ok' : 'bad', stateRef.current.soundEnabled);
      if (correct) emitCelebration('burst');
      updateState((prev) => gradeWord(prev, wordId, correct, options));
    },
    [updateState]
  );

  const markLessonDone = useCallback(
    (lessonId: string, score?: number) => {
      playTone('win', stateRef.current.soundEnabled);
      emitCelebration('confetti');
      updateState((prev) => ({
        ...prev,
        lessons: {
          ...prev.lessons,
          [lessonId]: { done: true, score, at: Date.now() },
        },
      }));
    },
    [updateState]
  );

  const toggleTheme = useCallback(() => {
    updateState((prev) => ({ ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' }));
  }, [updateState]);

  const setWorkMode = useCallback(
    (mode: WorkMode) => {
      updateState((prev) => ({ ...prev, workMode: mode }));
    },
    [updateState]
  );

  const syncNow = useCallback(async () => {
    const uid = session?.user?.id;
    if (!uid) return;
    setSyncing(true);
    try {
      const pushed = await pushProgressToCloud(uid, stateRef.current);
      const pulled = await pullProgressFromCloud(uid, pushed.state);
      setState(pulled.state);
      await saveLocalState(pulled.state, uid);
    } finally {
      setSyncing(false);
    }
  }, [session?.user?.id]);

  const signOut = useCallback(async () => {
    // scope: 'local' بيمسح الجلسة من الجهاز فوراً من غير ما يعتمد على الشبكة
    // (وبعدها بيحاول يلغيها على السيرفر). كده زرار الخروج يشتغل دايماً حتى لو
    // عميل Supabase نفسه فقد الجلسة أو النت واقع.
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      /* ignore */
    }
    clearStoredSession();
    setSession(null);
    setAuthLoading(false);
    setRoute('home');
    setNavParams({});
  }, []);

  const navigate = useCallback((nextRoute: RouteKey, params: NavParams = {}) => {
    setRoute(nextRoute);
    setNavParams(params);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    // أضف entry في history عشان زر الرجوع يشتغل
    window.history.pushState({ route: nextRoute, params }, '', window.location.pathname);
  }, []);

  // استمع لزر الرجوع في الموبايل
  useEffect(() => {
    // لو التطبيق اتفتح من إشعار (مثلاً #/rooms)، ابدأ من الشاشة المطلوبة
    const hash = window.location.hash.replace(/^#\/?/, '').trim();
    const startRoute = (ROUTES as string[]).includes(hash) ? (hash as RouteKey) : 'home';

    // entry أولي عشان يكون فيه حاجة نرجعلها
    window.history.replaceState({ route: startRoute, params: {} }, '', window.location.pathname);
    if (startRoute !== 'home') setRoute(startRoute);

    const handlePop = (e: PopStateEvent) => {
      const prev = e.state as { route: RouteKey; params: NavParams } | null;
      if (prev?.route) {
        setRoute(prev.route);
        setNavParams(prev.params || {});
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      } else {
        // مفيش history قبلها — ارجع للهوم
        setRoute('home');
        setNavParams({});
        window.history.replaceState({ route: 'home', params: {} }, '', window.location.pathname);
      }
    };

    window.addEventListener('popstate', handlePop);
    return () => window.removeEventListener('popstate', handlePop);
  }, []);

  const showFeedback = useCallback((modal: Omit<FeedbackModalState, 'open'>) => {
    setFeedback({ ...modal, open: true });
  }, []);

  const dismissFeedback = useCallback(() => {
    setFeedback(null);
  }, []);

  return (
    <AppContext.Provider
      value={{
        session,
        user: session?.user ?? null,
        authLoading,
        state,
        words,
        units,
        dataLoading,
        route,
        navParams,
        navigate,
        immersive,
        setImmersive,
        updateState,
        recordGrade,
        markLessonDone,
        toggleTheme,
        setWorkMode,
        syncNow,
        syncing,
        signOut,
        feedback,
        showFeedback,
        dismissFeedback,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
