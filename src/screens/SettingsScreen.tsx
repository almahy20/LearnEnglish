import { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  Cloud,
  LogOut,
  Moon,
  Settings,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { getPushPermission, subscribeToPush, unsubscribeFromPush } from '@/lib/push';
import { PageHeader, SectionTitle } from '@/components/ui/PageHeader';
import { WorkModeSwitch } from '@/components/ui/WorkModeSwitch';

export function SettingsScreen() {
  const { state, user, updateState, toggleTheme, signOut, showFeedback, syncing } = useApp();
  const [pushPerm, setPushPerm] = useState(() => getPushPermission());
  const [pushBusy, setPushBusy] = useState(false);

  // تحقق من الحالة الفعلية عند فتح الشاشة — الـstate الأولي ممكن يكون قديم
  useEffect(() => {
    setPushPerm(getPushPermission());
    // لو الإذن ممنوح تحقق كمان إن الـsubscription موجودة فعلاً
    if (getPushPermission() === 'granted' && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.ready.then((reg) =>
        reg.pushManager.getSubscription().then((sub) => {
          if (!sub) setPushPerm('default');
        })
      );
    }
  }, []);

  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="الإعدادات"
        subtitle="حسابك وتفضيلاتك — تقدّمك محفوظ على حسابك تلقائياً"
        eyebrow="إدارة الحساب"
        icon={Settings}
      />

      <section>
        <SectionTitle>التفضيلات</SectionTitle>
        <div className="card-le divide-y divide-[var(--border)] overflow-hidden">
          {/* Display Name */}
          <div className="p-4">
            <label className="block text-xs font-bold text-[var(--text-muted)]">اسم العرض (في الغرف والمنافسة)</label>
            <input
              type="text"
              value={state.displayName}
              onChange={(e) => updateState((prev) => ({ ...prev, displayName: e.target.value }))}
              placeholder="اكتب اسمك"
              className="mt-2 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-2.5 text-sm font-bold text-[var(--text)] outline-none focus:border-[var(--brand)]"
            />
            <div className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-[var(--text-subtle)]">
              <Cloud className={`h-3.5 w-3.5 ${syncing ? 'animate-pulse text-[var(--brand)]' : 'text-[var(--mint)]'}`} />
              <span>{syncing ? 'جاري الحفظ على حسابك…' : 'محفوظ تلقائياً على حسابك'}</span>
            </div>
          </div>

          {/* Theme */}
          <div className="flex items-center justify-between p-4">
            <div>
              <div className="text-sm font-extrabold text-[var(--text)]">المظهر</div>
              <div className="text-xs font-semibold text-[var(--text-muted)]">
                {state.theme === 'dark' ? 'الوضع الغامق' : 'الوضع الفاتح (الافتراضي)'}
              </div>
            </div>
            <button
              type="button"
              onClick={toggleTheme}
              className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-2 text-xs font-extrabold"
            >
              {state.theme === 'dark' ? <Sun className="h-4 w-4 text-[var(--amber)]" /> : <Moon className="h-4 w-4 text-[var(--brand)]" />}
              <span>{state.theme === 'dark' ? 'فاتح' : 'غامق'}</span>
            </button>
          </div>

          {/* Work Mode Filter: ZAmericanEnglish Book vs Platform Content */}
          <div className="p-4">
            <div className="text-sm font-extrabold text-[var(--text)]">مصدر المحتوى (وضع الشغل)</div>
            <p className="mt-1 text-xs font-semibold text-[var(--text-muted)]">
              {state.workMode === 'book'
                ? 'الكتاب: كل حلقات وتمارين كتاب إبراهيم عادل (٦ مسارات / ٩٢ حلقة / ٣,٩٧٩ تمرين) بكلماتها وصورها وجملها.'
                : state.workMode === 'busuu'
                  ? 'بوسو: منهج A1 الكامل (٣٧ فصل / ٣١٩ درس / ٤,١٤٤ بطاقة تفاعلية) بكلماته واختباراته وألعاب مهاراته.'
                  : 'المنصة: بنك كلمات المنصة (١,١٨٣ كلمة / ٤٥ وحدة تفاعلية / ٤٥٤ جملة) ومكتبة المحادثات والمراجع.'}
            </p>
            <div className="mt-3">
              <WorkModeSwitch />
            </div>
          </div>

          {/* Push Notifications */}
          <div className="flex items-center justify-between gap-3 p-4">
            <div>
              <div className="text-sm font-extrabold text-[var(--text)]">إشعارات التطبيق</div>
              <div className="text-xs font-semibold text-[var(--text-muted)]">
                رسائل الغرف، تذكيرات الجلسات، والأخبار — حتى لو التطبيق مقفول
              </div>
            </div>
            <button
              type="button"
              disabled={pushBusy}
              onClick={() => {
                if (!user?.id) return;
                setPushBusy(true);
                void (async () => {
                  if (pushPerm === 'granted') {
                    await unsubscribeFromPush();
                    setPushPerm('default');
                    showFeedback({ title: 'تم الإيقاف', message: 'اتوقف إرسال الإشعارات لهذا الجهاز.', tone: 'info' });
                  } else {
                    const res = await subscribeToPush(user.id);
                    setPushPerm(getPushPermission());
                    showFeedback({
                      title: res.ok ? 'تم تفعيل الإشعارات ✓' : 'تنبيه الإشعارات',
                      message: res.message,
                      tone: res.ok ? 'success' : 'error',
                    });
                  }
                  setPushBusy(false);
                })();
              }}
              className="flex shrink-0 items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-2 text-xs font-extrabold disabled:opacity-60"
            >
              {pushPerm === 'granted' ? (
                <Bell className="h-4 w-4 text-[var(--mint)]" />
              ) : (
                <BellOff className="h-4 w-4 text-[var(--text-subtle)]" />
              )}
              <span>{pushBusy ? '...' : pushPerm === 'granted' ? 'مفعّلة' : 'تفعيل'}</span>
            </button>
          </div>

          {/* Sound */}
          <div className="flex items-center justify-between p-4">
            <div>
              <div className="text-sm font-extrabold text-[var(--text)]">المؤثرات الصوتية</div>
              <div className="text-xs font-semibold text-[var(--text-muted)]">أصوات الصح والغلط والرسائل</div>
            </div>
            <button
              type="button"
              onClick={() => updateState((prev) => ({ ...prev, soundEnabled: !prev.soundEnabled }))}
              className="flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-2 text-xs font-extrabold"
            >
              {state.soundEnabled ? <Volume2 className="h-4 w-4 text-[var(--mint)]" /> : <VolumeX className="h-4 w-4 text-[var(--text-subtle)]" />}
              <span>{state.soundEnabled ? 'شغّال' : 'مقفول'}</span>
            </button>
          </div>
        </div>
      </section>

      <button
        type="button"
        onClick={() => void signOut()}
        className="flex w-full items-center justify-center gap-2 rounded-2xl border border-[var(--rose)]/30 bg-[var(--rose-soft)] p-3.5 text-sm font-extrabold text-[var(--rose)]"
      >
        <LogOut className="h-4 w-4" />
        <span>تسجيل الخروج</span>
      </button>

      <p className="text-center text-[11px] font-semibold text-[var(--text-subtle)]">
        Learn English · الإصدار 1.0.0
      </p>
    </div>
  );
}
