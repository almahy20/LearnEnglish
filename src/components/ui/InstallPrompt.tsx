import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, Download, Share, Smartphone, X } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { getPushPermission, pushSupported, subscribeToPush } from '@/lib/push';
import { LogoMark } from '@/components/ui/Logo';

const DISMISS_KEY = 'le_install_prompt_dismissed_at';
const SNOOZE_DAYS = 3;

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return true;
  const iosStandalone = (window.navigator as { standalone?: boolean }).standalone === true;
  return window.matchMedia('(display-mode: standalone)').matches || iosStandalone;
}

function isIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function snoozedRecent(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ageMs = Date.now() - Number(raw);
    return ageMs < SNOOZE_DAYS * 24 * 60 * 60 * 1000;
  } catch {
    return false;
  }
}

/** يسجّل وقت التأجيل الحالي — تُستخدم عند «لاحقاً» أو الإغلاق أو قفل الصفحة. */
function markDismissedNow(): void {
  try {
    localStorage.setItem(DISMISS_KEY, String(Date.now()));
  } catch {
    /* تجاهل */
  }
}

/**
 * مطالبة أول فتح: تثبيت التطبيق على الشاشة الرئيسية + تفعيل الإشعارات.
 * تظهر فقط عند فتح المنصة من المتصفح (غير مثبّتة).
 */
export function InstallPrompt() {
  const { user, showFeedback } = useApp();
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [visible, setVisible] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushGranted, setPushGranted] = useState(() => getPushPermission() === 'granted');

  // التقاط حدث التثبيت (أندرويد/كروم سطح المكتب)
  useEffect(() => {
    const handler = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  // قرار الظهور: عند أول فتح من المتصفح
  useEffect(() => {
    if (!user?.id) return;
    if (isStandalone()) return;
    if (snoozedRecent()) return;
    const t = window.setTimeout(() => setVisible(true), 1600);
    return () => window.clearTimeout(t);
  }, [user?.id]);

  const dismiss = () => {
    markDismissedNow();
    setVisible(false);
  };

  // لو المستخدم قفل الصفحة أو خرج من غير ما يدوس «لاحقاً»، نعتبره تأجيلاً
  // عشان النافذة ترجع تظهر بعد المدة بدل ما تطارده في كل فتح.
  useEffect(() => {
    if (!visible) return;
    const onHide = () => markDismissedNow();
    window.addEventListener('pagehide', onHide);
    window.addEventListener('beforeunload', onHide);
    return () => {
      window.removeEventListener('pagehide', onHide);
      window.removeEventListener('beforeunload', onHide);
    };
  }, [visible]);

  const handleInstall = async () => {
    if (installEvent) {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === 'accepted') {
        showFeedback({ title: 'تم التثبيت 🎉', message: 'التطبيق اتنزّل على جهازك — افتحه من الأيقونة.', tone: 'success' });
        setVisible(false);
      }
      setInstallEvent(null);
      return;
    }
    showFeedback({
      title: 'تثبيت التطبيق',
      message: isIos()
        ? 'على الآيفون: دوس زر المشاركة (Share) في سفاري ثم «إضافة إلى الشاشة الرئيسية».'
        : 'افتح قائمة المتصفح (⋮) واختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».',
      tone: 'info',
    });
  };

  const handleEnablePush = async () => {
    if (!user?.id) return;
    if (!pushSupported()) {
      showFeedback({ title: 'الإشعارات غير مدعومة', message: 'متصفحك مش بيدعم إشعارات الخلفية.', tone: 'error' });
      return;
    }
    setPushBusy(true);
    const res = await subscribeToPush(user.id);
    setPushGranted(getPushPermission() === 'granted');
    showFeedback({ title: res.ok ? 'تم تفعيل الإشعارات ✓' : 'تنبيه الإشعارات', message: res.message, tone: res.ok ? 'success' : 'error' });
    setPushBusy(false);
  };

  if (!visible) return null;

  const showIosHint = isIos() && !installEvent;

  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 px-3 pb-3 backdrop-blur-md sm:items-center sm:pb-0">
      <div className="animate-pop-out w-full max-w-sm overflow-hidden rounded-3xl border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-card)]">
        <div className="relative p-5">
          <button
            type="button"
            onClick={dismiss}
            className="absolute left-3 top-3 flex h-8 w-8 items-center justify-center rounded-full text-[var(--text-subtle)] transition-colors hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            aria-label="إغلاق"
          >
            <X className="h-4 w-4" />
          </button>

          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)]">
              <LogoMark px={30} />
            </div>
            <div>
              <div className="text-sm font-extrabold text-[var(--text)]">ثبّت المنصة على جهازك</div>
              <div className="text-xs font-semibold text-[var(--text-muted)]">تفتح أسرع من غير متصفح وتشتغل زي أي تطبيق.</div>
            </div>
          </div>

          {/* خطوة التثبيت */}
          <button
            type="button"
            onClick={() => void handleInstall()}
            className="btn-brand mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-sm"
          >
            {showIosHint ? <Share className="h-4 w-4" /> : <Download className="h-4 w-4" />}
            <span>{showIosHint ? 'إضافة إلى الشاشة الرئيسية' : 'تثبيت التطبيق'}</span>
          </button>

          {showIosHint && (
            <div className="mt-2 flex items-start gap-2 rounded-xl bg-[var(--surface-soft)] px-3 py-2 text-[11px] font-semibold text-[var(--text-muted)]">
              <Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--brand)]" />
              <span>افتح زر المشاركة في سفاري ← «إضافة إلى الشاشة الرئيسية».</span>
            </div>
          )}

          {/* خطوة الإشعارات */}
          {!pushGranted && (
            <button
              type="button"
              disabled={pushBusy}
              onClick={() => void handleEnablePush()}
              className="mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-sm font-extrabold text-[var(--text)] transition-colors hover:border-[var(--brand)]/40 disabled:opacity-60"
            >
              <Bell className="h-4 w-4 text-[var(--brand)]" />
              <span>{pushBusy ? 'جاري التفعيل…' : 'فعّل الإشعارات'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={dismiss}
            className="mt-3 w-full text-center text-[11px] font-bold text-[var(--text-subtle)]"
          >
            لاحقاً
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
