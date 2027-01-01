import { Component, useEffect, useState } from 'react';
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
import { HomeScreen } from '@/screens/HomeScreen';
import { SkillsScreen } from '@/screens/SkillsScreen';
import { LessonScreen } from '@/screens/LessonScreen';
import { WordsScreen } from '@/screens/WordsScreen';
import { CoachScreen } from '@/screens/CoachScreen';
import { GamesScreen } from '@/screens/GamesScreen';
import { ShadowingScreen } from '@/screens/ShadowingScreen';
import { RoomsScreen } from '@/screens/RoomsScreen';
import { ProgressScreen } from '@/screens/ProgressScreen';
import { MistakesScreen } from '@/screens/MistakesScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';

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
