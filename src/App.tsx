import { Component, lazy, Suspense, useEffect, useState } from 'react';
import type { ErrorInfo, ReactNode } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { AppProvider, useApp } from '@/context/AppContext';
import { AppShell } from '@/components/layout/AppShell';
import { FeedbackModal } from '@/components/ui/FeedbackModal';
import { SplashScreen } from '@/components/ui/SplashScreen';
import { Celebration } from '@/components/ui/Celebration';
import { InstallPrompt } from '@/components/ui/InstallPrompt';
import { PushNudge } from '@/components/ui/PushNudge';
import { LogoMark } from '@/components/ui/Logo';
import { AuthScreen } from '@/screens/AuthScreen';

// الشاشات بتتحمّل عند الطلب (code-splitting) عشان ننزّل بس الشاشة المفتوحة، مش المنصة كلها مرة واحدة.
const HomeScreen = lazy(() => import('@/screens/HomeScreen').then((m) => ({ default: m.HomeScreen })));
const SkillsScreen = lazy(() => import('@/screens/SkillsScreen').then((m) => ({ default: m.SkillsScreen })));
const LessonScreen = lazy(() => import('@/screens/LessonScreen').then((m) => ({ default: m.LessonScreen })));
const WordsScreen = lazy(() => import('@/screens/WordsScreen').then((m) => ({ default: m.WordsScreen })));
const CoachScreen = lazy(() => import('@/screens/CoachScreen').then((m) => ({ default: m.CoachScreen })));
const GamesScreen = lazy(() => import('@/screens/GamesScreen').then((m) => ({ default: m.GamesScreen })));
const ShadowingScreen = lazy(() => import('@/screens/ShadowingScreen').then((m) => ({ default: m.ShadowingScreen })));
const RoomsScreen = lazy(() => import('@/screens/RoomsScreen').then((m) => ({ default: m.RoomsScreen })));
const ProgressScreen = lazy(() => import('@/screens/ProgressScreen').then((m) => ({ default: m.ProgressScreen })));
const MistakesScreen = lazy(() => import('@/screens/MistakesScreen').then((m) => ({ default: m.MistakesScreen })));
const SettingsScreen = lazy(() => import('@/screens/SettingsScreen').then((m) => ({ default: m.SettingsScreen })));

interface ErrorBoundaryState {
  error: Error | null;
}

/** حاجز أخطاء يمنع اختفاء التطبيق وراء شاشة بيضاء لو حصل خطأ في أي شاشة. */
class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('خطأ غير متوقع في التطبيق:', error, info);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="app-backdrop flex min-h-screen flex-col items-center justify-center gap-6 px-6 text-center">
        <LogoMark px={64} className="drop-shadow-[0_10px_28px_rgba(91,75,224,0.35)]" />
        <div>
          <h1 className="text-lg font-extrabold text-[var(--text)]">حصل خطأ غير متوقع</h1>
          <p className="mt-2 max-w-sm text-sm leading-relaxed text-[var(--text-muted)]">
            حصلت مشكلة أثناء عرض الشاشة. جرّب إعادة المحاولة، ولو استمرت حدّث الصفحة.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="btn-brand px-5 py-2.5 text-sm"
          >
            إعادة المحاولة
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-sm font-extrabold text-[var(--text)]"
          >
            تحديث الصفحة
          </button>
        </div>
      </div>
    );
  }
}

function AuthLoadingSkeleton() {
  return (
    <div className="app-backdrop flex min-h-screen flex-col items-center justify-center gap-6 px-6">
      <div className="animate-float-slow">
        <LogoMark px={64} className="drop-shadow-[0_10px_28px_rgba(91,75,224,0.35)]" />
      </div>
      <div className="w-full max-w-sm space-y-3">
        <div className="skeleton-shimmer h-24 rounded-[20px]" />
        <div className="grid grid-cols-3 gap-3">
          <div className="skeleton-shimmer h-24 rounded-[20px]" />
          <div className="skeleton-shimmer h-24 rounded-[20px]" />
          <div className="skeleton-shimmer h-24 rounded-[20px]" />
        </div>
      </div>
    </div>
  );
}

/** بديل بسيط يبان لحظة تحميل الشاشات المؤجّلة (code-splitting). */
function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center" role="status" aria-live="polite">
      <span className="h-8 w-8 animate-spin rounded-full border-2 border-[var(--border)] border-t-[var(--brand)]" />
      <span className="sr-only">جارٍ التحميل…</span>
    </div>
  );
}

function AppRouter() {
  const { session, authLoading, route, feedback, dismissFeedback } = useApp();
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (authLoading) {
    return <AuthLoadingSkeleton />;
  }

  // Mandatory Supabase Login — nobody opens the platform without an account
  if (!session) {
    return <AuthScreen />;
  }

  return (
    <AppShell>
      {needRefresh && (
        <div className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-[var(--brand)]/30 bg-[var(--brand-soft)] px-4 py-3">
          <span className="text-xs font-extrabold text-[var(--brand)]">فيه تحديث جديد جاهز للمنصة!</span>
          <button
            type="button"
            onClick={() => void updateServiceWorker(true)}
            className="btn-brand px-4 py-1.5 text-xs"
          >
            تحديث الآن
          </button>
        </div>
      )}

      <PushNudge />

      <Suspense fallback={<RouteFallback />}>
        {route === 'home' && <HomeScreen />}
        {route === 'skills' && <SkillsScreen />}
        {route === 'lesson' && <LessonScreen />}
        {route === 'words' && <WordsScreen />}
        {route === 'coach' && <CoachScreen />}
        {(route === 'play' || route === 'game') && <GamesScreen />}
        {route === 'shadow' && <ShadowingScreen />}
        {route === 'rooms' && <RoomsScreen />}
        {route === 'progress' && <ProgressScreen />}
        {route === 'mistakes' && <MistakesScreen />}
        {route === 'settings' && <SettingsScreen />}
      </Suspense>

      <FeedbackModal modal={feedback} onDismiss={dismissFeedback} />
      <InstallPrompt />
    </AppShell>
  );
}

export function App() {
  const [showSplash, setShowSplash] = useState(true);
  const [fadeSplash, setFadeSplash] = useState(false);

  useEffect(() => {
    const fadeTimer = window.setTimeout(() => setFadeSplash(true), 1300);
    const hideTimer = window.setTimeout(() => setShowSplash(false), 1850);
    return () => {
      window.clearTimeout(fadeTimer);
      window.clearTimeout(hideTimer);
    };
  }, []);

  return (
    <AppProvider>
      <ErrorBoundary>
        <AppRouter />
        <Celebration />
      </ErrorBoundary>
      {showSplash && <SplashScreen fading={fadeSplash} />}
    </AppProvider>
  );
}
export default App;
