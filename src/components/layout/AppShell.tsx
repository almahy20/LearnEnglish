import { type ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  Cloud,
  Compass,
  Gamepad2,
  Home,
  MessageCircle,
  Mic,
  Settings,
  Users,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import type { RouteKey } from '@/types';
import { Logo } from '@/components/ui/Logo';
import { Aurora } from '@/components/ui/Aurora';

const APP_VERSION = '1.0.0';

interface NavItem {
  key: RouteKey;
  label: string;
  icon: typeof Home;
}

const MOBILE_NAV: NavItem[] = [
  { key: 'home', label: 'الرئيسية', icon: Home },
  { key: 'skills', label: 'المهارات', icon: Compass },
  { key: 'words', label: 'الكلمات', icon: BookOpen },
  { key: 'rooms', label: 'الغرف', icon: Users },
  { key: 'play', label: 'العب', icon: Gamepad2 },
];

const DESKTOP_NAV: NavItem[] = [
  { key: 'home', label: 'الرئيسية', icon: Home },
  { key: 'skills', label: 'المهارات', icon: Compass },
  { key: 'words', label: 'الكلمات والجمل', icon: BookOpen },
  { key: 'coach', label: 'المدرّب الذكي', icon: MessageCircle },
  { key: 'rooms', label: 'الغرف والمنافسة', icon: Users },
  { key: 'play', label: 'العب وتدرّب', icon: Gamepad2 },
  { key: 'shadow', label: 'النطق والتظليل', icon: Mic },
  { key: 'progress', label: 'تقدّمي', icon: BarChart3 },
  { key: 'settings', label: 'الإعدادات', icon: Settings },
];

export function AppShell({ children }: { children: ReactNode }) {
  const { route, navigate, state, user, immersive } = useApp();

  const activeKey: RouteKey = route === 'lesson' ? 'skills' : route === 'game' ? 'play' : route;
  const initial = (state.displayName?.trim()?.[0] || user?.email?.[0] || 'L').toUpperCase();

  return (
    <div
      className={`relative text-[var(--text)] lg:flex ${
        immersive ? 'h-[100dvh] overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* خلفية الأورورا المتحركة بهوية المنصة */}
      <Aurora className="fixed inset-0 z-0" />

      {/* Desktop persistent RTL Sidebar */}
      <aside className="relative z-10 hidden lg:sticky lg:top-0 lg:flex lg:h-screen lg:w-64 lg:shrink-0 lg:flex-col lg:border-l lg:border-[var(--border)] lg:bg-[var(--glass-strong)] lg:px-4 lg:py-6 lg:backdrop-blur-xl">
        <div className="shrink-0 px-1 pb-5">
          <Logo size="md" />
          <p className="mt-2 px-1 text-[11px] font-semibold text-[var(--text-subtle)]">
            منصة تعلّم الإنجليزية الشاملة
          </p>
          <div className="hero-gradient mt-4 h-1 w-12 rounded-full" />
        </div>

        <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto pr-0.5">
          {DESKTOP_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeKey === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigate(item.key)}
                className={`group relative flex shrink-0 items-center gap-3 overflow-hidden rounded-2xl px-4 py-2.5 text-sm font-bold transition-all duration-200 ${
                  active
                    ? 'bg-[var(--brand-soft)] text-[var(--brand)] shadow-[var(--shadow-card)]'
                    : 'text-[var(--text-muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]'
                }`}
              >
                {active && (
                  <span className="animate-pop-out absolute inset-y-2 right-0 w-1 rounded-full bg-[var(--brand)]" />
                )}
                <Icon
                  className={`icon-nudge h-5 w-5 shrink-0 ${active ? 'text-[var(--brand)]' : ''}`}
                  strokeWidth={active ? 2.4 : 2}
                />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-4 shrink-0 border-t border-[var(--border)] pt-4">
          {/* بطاقة المستخدم */}
          <button
            type="button"
            onClick={() => navigate('settings')}
            className="flex w-full items-center gap-2.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2.5 text-right transition-colors hover:border-[var(--brand)]/40"
          >
            <div className="hero-gradient flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold text-white ring-2 ring-white/25">
              {initial}
            </div>
            <div className="min-w-0 flex-1">
              <div className="truncate text-xs font-extrabold text-[var(--text)]">{state.displayName}</div>
              <div className="flex items-center gap-1 text-[10px] font-semibold text-[var(--text-subtle)]">
                <Cloud className="h-3 w-3 text-[var(--mint)]" />
                <span className="truncate" dir="ltr">
                  {user?.email}
                </span>
              </div>
            </div>
          </button>

          <div className="mt-3 px-1 text-center text-[10px] font-semibold text-[var(--text-subtle)]">
            الإصدار {APP_VERSION} · © 2026 Learn English
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div
        className={`relative z-10 flex flex-1 flex-col ${
          immersive ? 'h-full min-h-0 overflow-hidden' : 'min-h-screen'
        }`}
      >
        {/* Mobile top app bar */}
        {!immersive && (
          <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--glass-strong)] lg:hidden">
            <div className="mx-auto flex max-w-md items-center justify-between gap-3 px-4 py-2.5 sm:max-w-xl">
              <button
                type="button"
                onClick={() => navigate('settings')}
                className="hero-gradient flex h-9 w-9 items-center justify-center rounded-full text-sm font-extrabold text-white ring-2 ring-white/25 transition-transform active:scale-95"
                aria-label="الحساب والإعدادات"
              >
                {initial}
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => navigate('progress')}
                  aria-label="تقدّمي"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface-soft)] text-[var(--text-muted)] transition-transform hover:text-[var(--brand)] active:scale-95"
                >
                  <BarChart3 className="h-5 w-5" />
                </button>
                <Logo size="sm" />
              </div>
            </div>
          </header>
        )}

        <main
          className={
            immersive
              ? 'flex min-h-0 flex-1 flex-col overflow-hidden lg:mx-auto lg:w-full lg:max-w-3xl'
              : 'app-backdrop mx-auto w-full max-w-md flex-1 px-4 pt-5 pb-28 sm:max-w-xl md:max-w-2xl lg:max-w-4xl lg:px-8 lg:pt-8 lg:pb-12'
          }
        >
          <div key={route} className={immersive ? 'flex min-h-0 flex-1 flex-col' : 'animate-page'}>
            {children}
          </div>
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar */}
      <nav
        className={`fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--glass-strong)] lg:hidden ${
          immersive ? 'hidden' : ''
        }`}
        style={{ boxShadow: 'var(--shadow-nav)', paddingBottom: 'env(safe-area-inset-bottom)' }}
        aria-label="التنقل الرئيسي"
      >
        <div className="mx-auto grid max-w-md grid-cols-5 px-2 py-2 sm:max-w-xl">
          {MOBILE_NAV.map((item) => {
            const Icon = item.icon;
            const active = activeKey === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => navigate(item.key)}
                className={`group relative flex flex-col items-center justify-center gap-1 rounded-2xl py-1.5 ${
                  active ? 'text-[var(--brand)]' : 'text-[var(--text-subtle)]'
                }`}
              >
                <span
                  className={`absolute inset-x-3 inset-y-0.5 rounded-2xl bg-[var(--brand-soft)] transition-all duration-300 ${
                    active ? 'scale-100 opacity-100' : 'scale-75 opacity-0'
                  }`}
                />
                <Icon
                  className={`relative z-10 h-[22px] w-[22px] transition-transform duration-300 ${
                    active ? 'scale-110' : 'group-active:scale-95'
                  }`}
                  strokeWidth={active ? 2.5 : 1.9}
                />
                <span className={`relative z-10 text-[11px] ${active ? 'font-extrabold' : 'font-semibold'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
