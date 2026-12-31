import { useState, useEffect } from 'react';
import { Bell, X } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { getPushPermission, pushSupported, subscribeToPush } from '@/lib/push';

const SNOOZE_KEY = 'le_push_nudge_snoozed_at';
const SNOOZE_DAYS = 1;

function isSnoozed(): boolean {
  try {
    const raw = localStorage.getItem(SNOOZE_KEY);
    if (!raw) return false;
    return Date.now() - Number(raw) < SNOOZE_DAYS * 86400e3;
  } catch { return false; }
}

function snooze(): void {
  try { localStorage.setItem(SNOOZE_KEY, String(Date.now())); } catch { /* */ }
}

/**
 * شريط تنبيه صغير يظهر في أعلى التطبيق لأي مستخدم مسجّل دخول
 * ولم يفعّل إشعارات الخلفية بعد — بغض النظر عن التثبيت.
 * يختفي لمدة 7 أيام لو ضغط «لاحقاً»، ويختفي نهائياً لو فعّل الإشعارات.
 */
export function PushNudge() {
  const { user, showFeedback } = useApp();
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    if (!pushSupported()) return;
    if (getPushPermission() === 'granted') return;
    if (isSnoozed()) return;
    // تأخير بسيط عشان ما يظهرش وهو بيلود
    const t = window.setTimeout(() => setVisible(true), 2500);
    return () => window.clearTimeout(t);
  }, [user?.id]);

  if (!visible) return null;

  const handleEnable = async () => {
    if (!user?.id) return;
    setBusy(true);
    const res = await subscribeToPush(user.id);
    setBusy(false);
    if (res.ok) {
      setVisible(false);
      showFeedback({ title: 'تم تفعيل الإشعارات ✓', message: res.message, tone: 'success' });
    } else {
      showFeedback({ title: 'تنبيه الإشعارات', message: res.message, tone: 'error' });
    }
  };

  const handleDismiss = () => {
    snooze();
    setVisible(false);
  };

  return (
    <div className="mb-3 flex items-center gap-3 rounded-2xl border border-[var(--brand)]/30 bg-[var(--brand-soft)] px-4 py-3">
      <Bell className="h-4 w-4 shrink-0 text-[var(--brand)]" />
      <p className="min-w-0 flex-1 text-xs font-extrabold text-[var(--brand)]">
        فعّل الإشعارات عشان توصلك تذكيرات جلسات الغرف حتى لو التطبيق مقفول
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void handleEnable()}
        className="shrink-0 rounded-xl bg-[var(--brand)] px-3 py-1.5 text-[11px] font-extrabold text-white disabled:opacity-60"
      >
        {busy ? '…' : 'فعّل'}
      </button>
      <button
        type="button"
        onClick={handleDismiss}
        className="shrink-0 text-[var(--text-subtle)] hover:text-[var(--text)]"
        aria-label="لاحقاً"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
