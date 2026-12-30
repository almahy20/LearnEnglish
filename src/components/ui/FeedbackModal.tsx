import { createPortal } from 'react-dom';
import { AlertCircle, CheckCircle2, Info } from 'lucide-react';
import type { FeedbackModalState } from '@/types';

interface FeedbackModalProps {
  modal: FeedbackModalState | null;
  onDismiss: () => void;
}

export function FeedbackModal({ modal, onDismiss }: FeedbackModalProps) {
  if (!modal || !modal.open) return null;

  const isError = modal.tone === 'error';
  const isSuccess = modal.tone === 'success';

  // البوابة إلى body عشان النافذة تغطي الشاشة بالكامل وتكون فوق كل العناصر
  return createPortal(
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center bg-black/45 p-5 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
    >
      <div className="card-le animate-pop-in w-full max-w-sm p-6 text-center">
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
          type="button"
          onClick={() => {
            const cb = modal.onClose;
            onDismiss();
            if (cb) cb();
          }}
          className="btn-brand mt-5 w-full py-3 text-sm"
        >
          تمام
        </button>
      </div>
    </div>,
    document.body
  );
}
