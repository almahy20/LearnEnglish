import { useState, type FormEvent } from 'react';
import { ArrowLeft, Eye, EyeOff, Lock, Mail, ShieldCheck, Sparkles, User as UserIcon, WifiOff } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { Aurora } from '@/components/ui/Aurora';
import { supabase } from '@/lib/supabase';

export function AuthScreen() {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');
    setInfo('');
    const cleanEmail = email.trim();
    if (!cleanEmail || !password) {
      setError('من فضلك أدخل البريد الإلكتروني وكلمة المرور.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const { error: err } = await supabase.auth.signInWithPassword({
          email: cleanEmail,
          password,
        });
        if (err) setError(mapAuthError(err.message));
      } else {
        if (password.length < 6) {
          setError('كلمة المرور يجب أن تكون ٦ أحرف على الأقل.');
          return;
        }
        const { data, error: err } = await supabase.auth.signUp({
          email: cleanEmail,
          password,
          options: {
            data: { display_name: displayName.trim() || cleanEmail.split('@')[0] },
          },
        });
        if (err) setError(mapAuthError(err.message));
        else if (!data.session) {
          setInfo('تم إنشاء حسابك! افتح بريدك الإلكتروني لتأكيد الحساب ثم سجّل الدخول.');
        }
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="app-backdrop relative flex min-h-screen items-center justify-center overflow-hidden bg-[var(--bg)] px-4 py-10">
      <Aurora className="fixed inset-0 z-0" />
      <div className="stagger relative z-10 w-full max-w-md">
        {/* Brand Header */}
        <div className="mb-8 text-center">
          <Logo size="lg" className="animate-float-slow justify-center" />
          <p className="mt-3 text-sm font-semibold text-[var(--text-muted)]">
            منصتك لتعلّم الإنجليزية بكل المهارات · تقدمك محفوظ ومتزامن سحابياً
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {[
              { icon: ShieldCheck, label: 'تشفير آمن' },
              { icon: WifiOff, label: 'يعمل أوفلاين' },
              { icon: Sparkles, label: 'مجاني بالكامل' },
            ].map((t) => {
              const Icon = t.icon;
              return (
                <span
                  key={t.label}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1 text-[11px] font-bold text-[var(--text-muted)]"
                >
                  <Icon className="h-3.5 w-3.5 text-[var(--brand)]" />
                  {t.label}
                </span>
              );
            })}
          </div>
        </div>

        <div className="card-le card-glow p-6 sm:p-8">
          {/* Switcher */}
          <div className="mb-6 grid grid-cols-2 rounded-2xl bg-[var(--surface-2)] p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
                setInfo('');
              }}
              className={`rounded-xl py-2.5 text-sm font-bold transition-all ${
                mode === 'login'
                  ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              تسجيل الدخول
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('signup');
                setError('');
                setInfo('');
              }}
              className={`rounded-xl py-2.5 text-sm font-bold transition-all ${
                mode === 'signup'
                  ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm'
                  : 'text-[var(--text-muted)]'
              }`}
            >
              حساب جديد
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
            {mode === 'signup' && (
              <label className="block">
                <span className="mb-1.5 block text-xs font-bold text-[var(--text-muted)]">الاسم</span>
                <div className="relative">
                  <UserIcon className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-subtle)]" />
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="اكتب اسمك (يظهر لأصحابك في الغرف)"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] py-3 pr-10 pl-4 text-sm font-semibold text-[var(--text)] outline-none focus:border-[var(--brand)]"
                  />
                </div>
              </label>
            )}

            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-[var(--text-muted)]">البريد الإلكتروني</span>
              <div className="relative">
                <Mail className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-subtle)]" />
                <input
                  type="email"
                  required
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] py-3 pr-10 pl-4 text-left text-sm font-semibold text-[var(--text)] outline-none focus:border-[var(--brand)]"
                />
              </div>
            </label>

            <label className="block">
              <span className="mb-1.5 block text-xs font-bold text-[var(--text-muted)]">كلمة المرور</span>
              <div className="relative">
                <Lock className="pointer-events-none absolute top-1/2 right-3.5 h-4 w-4 -translate-y-1/2 text-[var(--text-subtle)]" />
                <input
                  type={showPass ? 'text' : 'password'}
                  required
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] py-3 pr-10 pl-10 text-left text-sm font-semibold text-[var(--text)] outline-none focus:border-[var(--brand)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  className="absolute top-1/2 left-3 -translate-y-1/2 text-[var(--text-subtle)] hover:text-[var(--text)]"
                  aria-label="إظهار أو إخفاء كلمة المرور"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </label>

            {error && (
              <div className="rounded-xl bg-[var(--rose-soft)] px-4 py-3 text-xs font-bold text-[var(--rose)]">
                {error}
              </div>
            )}
            {info && (
              <div className="rounded-xl bg-[var(--mint-soft)] px-4 py-3 text-xs font-bold text-[var(--mint)]">
                {info}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-brand btn-shine mt-1 flex w-full items-center justify-center gap-2 py-3.5 text-sm"
            >
              <span>{loading ? 'جاري التنفيذ...' : mode === 'login' ? 'دخول للمنصة' : 'إنشاء الحساب'}</span>
              {!loading && <ArrowLeft className="h-4 w-4" />}
            </button>
          </form>
        </div>

        <div className="mt-6 flex flex-col items-center gap-1.5 text-center">
          <div className="flex items-center justify-center gap-1.5 text-xs font-semibold text-[var(--text-subtle)]">
            <Sparkles className="h-3.5 w-3.5 text-[var(--brand)]" />
            <span>حساب واحد يحفظ كلماتك، دروسك، ألعابك، ومنافستك مع أصحابك</span>
          </div>
          <div className="text-[10px] font-semibold text-[var(--text-subtle)]">
            الإصدار 1.0.0 · © 2026 Learn English
          </div>
        </div>
      </div>
    </div>
  );
}

function mapAuthError(raw: string): string {
  const m = raw.toLowerCase();
  if (m.includes('invalid login')) return 'البريد الإلكتروني أو كلمة المرور غير صحيحة.';
  if (m.includes('already registered')) return 'البريد الإلكتروني مسجّل بالفعل — جرّب تسجيل الدخول.';
  if (m.includes('email not confirmed')) return 'من فضلك أكّد بريدك الإلكتروني أولاً.';
  if (m.includes('network') || m.includes('fetch')) return 'تأكد من اتصالك بالإنترنت وحاول مرة تانية.';
  return raw;
}
