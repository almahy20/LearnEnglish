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
import { loadLocalState, saveLocalState } from '@/lib/storage';
import { supabase } from '@/lib/supabase';
import { pullProgressFromCloud, pushProgressToCloud } from '@/lib/sync';
import { playTone, setAudioEnabled } from '@/lib/audio';
import { emitCelebration } from '@/lib/celebrate';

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
  const [state, setState] = useState<AppProgressState>(() => createInitialState());
  const [words, setWords] = useState<WordItem[]>([]);
  const [units, setUnits] = useState<UnitItem[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [route, setRoute] = useState<RouteKey>('home');
  const [navParams, setNavParams] = useState<NavParams>({});
  const [immersive, setImmersive] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<FeedbackModalState | null>(null);

  const syncTimerRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  const pushedNameRef = useRef('');

  // Apply light/dark theme to document element
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme);
  }, [state.theme]);

  // زامن إعداد «الأصوات» مع محرّك صوت الألعاب (موسيقى + مؤثرات)
  useEffect(() => {
    setAudioEnabled(state.soundEnabled);
  }, [state.soundEnabled]);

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

  // Auth listener (Mandatory Supabase Login)
  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setSession(data.session ?? null);
      setAuthLoading(false);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!active) return;
      setSession(nextSession ?? null);
      setAuthLoading(false);
    });
    return () => {
      active = false;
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
      setState(initial);

      try {
        setSyncing(true);
        const { state: merged } = await pullProgressFromCloud(uid, initial);
        if (!active) return;
        setState(merged);
        await saveLocalState(merged, uid);
      } catch {
        // Offline — keep local state seamlessly
      } finally {
        if (active) setSyncing(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [session?.user?.id, session?.user?.email, session?.user?.user_metadata]);

  const scheduleCloudPush = useCallback((uid: string) => {
    if (syncTimerRef.current) window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => {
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
    }, 2500);
  }, []);

  const updateState = useCallback(
    (updater: (prev: AppProgressState) => AppProgressState) => {
      const uid = session?.user?.id;
      setState((prev) => {
        const next = updater(prev);
        void saveLocalState(next, uid);
        return next;
      });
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
    await supabase.auth.signOut();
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
    // entry أولي عشان يكون فيه حاجة نرجعلها
    window.history.replaceState({ route: 'home', params: {} }, '', window.location.pathname);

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
