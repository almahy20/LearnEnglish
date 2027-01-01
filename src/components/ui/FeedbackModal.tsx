import { useCallback, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { FeedbackModalState } from '@/types';

interface FeedbackModalProps {
  modal: FeedbackModalState | null;
  onDismiss: () => void;
}

export function FeedbackModal({ modal, onDismiss }: FeedbackModalProps) {
  const open = Boolean(modal?.open);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);

  const handleClose = useCallback(() => {
    const cb = modal?.onClose;
    onDismiss();
    if (cb) cb();
  }, [modal, onDismiss]);

  // إتاحة: تركيز ابتدائي، إغلاق بـEsc، وحصر التركيز داخل النافذة
  useEffect(() => {
    if (!open) return;
    buttonRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusables = cardRef.current?.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      if (!focusables || focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, handleClose]);

  if (!modal || !modal.open) return null;

  const isError = modal.tone === 'error';
  const isSuccess = modal.tone === 'success';

  // البوابة إلى body عشان النافذة تغطي الشاشة بالكامل وتكون فوق كل العناصر
  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div ref={cardRef} className="card-le animate-pop-in w-full max-w-sm p-6 text-center">
        <div
          className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl ${
            isError
              ? 'bg-[var(--rose-soft)] text-[var(--rose)]'
              : isSuccess
                ? 'bg-[var(--mint-soft)] text-[var(--mint)]'
                : 'bg-[var(--brand-soft)] text-[var(--brand)]'
          }`}
        >
          {isError ? <AlertCircle className="h-7 w-7" /> : isSuccess ? <CheckCircle2 className="h-7 w-7" /> : <Info className="h-7 w-7" />}
        </div>

        <h3 className="text-lg font-extrabold text-[var(--text)]">{modal.title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-[var(--text-muted)]">{modal.message}</p>

        {modal.detail && (
          <div className="mt-3 rounded-xl bg-[var(--surface-2)] px-4 py-3 text-sm font-bold text-[var(--text)]" dir="ltr">
            {modal.detail}
          </div>
        )}

        <button
          ref={buttonRef}
          type="button"
          onClick={handleClose}
          className="btn-brand mt-5 w-full py-3 text-sm"
        >
          تمام
        </button>
      </div>
    </div>,
    document.body
  );
}
