/**
 * خلفية «أورورا» متحرّكة بهوية المنصة — تُستخدم في الهيكل العام وشاشة الدخول.
 * عناصر زخرفية فقط (aria-hidden) ولا تعترض التفاعل.
 */
export function Aurora({ className = '' }: { className?: string }) {
  return (
    <div className={`aurora ${className}`} aria-hidden="true">
      <span className="aurora__blob aurora__blob--a" />
      <span className="aurora__blob aurora__blob--b" />
      <span className="aurora__blob aurora__blob--c" />
    </div>
  );
}
