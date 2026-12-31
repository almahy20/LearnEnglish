import { useEffect, useState } from 'react';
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
import { RoomsScreen } from '@/screens/RoomsScreen';
import { ProgressScreen } from '@/screens/ProgressScreen';
import { MistakesScreen } from '@/screens/MistakesScreen';
import { SettingsScreen } from '@/screens/SettingsScreen';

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
      <AppRouter />
      <Celebration />
      {showSplash && <SplashScreen fading={fadeSplash} />}
    </AppProvider>
  );
}
export default App;
