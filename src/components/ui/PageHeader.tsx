import type { ReactNode } from 'react';
import { ChevronRight, type LucideIcon } from 'lucide-react';

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  /** وسم صغير فوق العنوان (اسم القسم) */
  eyebrow?: string;
  /** أيقونة القسم داخل شارة متدرّجة */
  icon?: LucideIcon;
  /** زر رجوع اختياري (للشاشات الفرعية) */
  onBack?: () => void;
  /** محتوى الجهة المقابلة (شارات / أزرار) */
  actions?: ReactNode;
  align?: 'start' | 'center';
}

/**
 * رأس صفحة موحّد لكل شاشات المنصة:
 * عنوان + وصف + أيقونة القسم + إجراءات على الطرف المقابل.
 */
export function PageHeader({ title, subtitle, eyebrow, icon: Icon, onBack, actions, align = 'start' }: PageHeaderProps) {
  const centered = align === 'center';

  return (
    <header
      className={`animate-slide-down flex gap-3 ${
        centered ? 'flex-col items-center text-center' : 'flex-wrap items-center justify-between'
      }`}
    >
      <div className={`flex min-w-0 items-center gap-3 ${centered ? 'flex-col' : ''}`}>
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            aria-label="رجوع"
            className="card-hover flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]"
          >
            <ChevronRight className="h-5 w-5" />
          </button>
        )}

        {Icon && (
          <div className="hero-gradient flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white shadow-[var(--shadow-glow)] ring-1 ring-white/20">
            <Icon className="h-5 w-5" />
          </div>
        )}

        <div className="min-w-0">
          {eyebrow && (
            <div className="text-[11px] font-extrabold tracking-wide text-[var(--brand)]">{eyebrow}</div>
          )}
          <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text)]">{title}</h1>
          {subtitle && <p className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">{subtitle}</p>}
        </div>
      </div>

      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
}

interface SectionTitleProps {
  children: ReactNode;
  action?: ReactNode;
}

/** عنوان قسم داخلي مع إجراء اختياري على الطرف المقابل */
export function SectionTitle({ children, action }: SectionTitleProps) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 className="section-title">{children}</h2>
      {action}
    </div>
  );
}
