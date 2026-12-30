import { BookMarked, Layers } from 'lucide-react';
import { useApp } from '@/context/AppContext';

interface WorkModeSwitchProps {
  compact?: boolean;
}

export function WorkModeSwitch({ compact = false }: WorkModeSwitchProps) {
  const { state, setWorkMode } = useApp();
  const isBook = state.workMode === 'book';

  return (
    <div
      className={`grid grid-cols-2 rounded-2xl bg-[var(--surface-2)] p-1 ${compact ? 'text-xs' : 'text-sm'}`}
      role="group"
      aria-label="فلتر مصدر المحتوى"
    >
      <button
        type="button"
        onClick={() => setWorkMode('book')}
        className={`flex items-center justify-center gap-1.5 rounded-xl font-extrabold transition-all ${
          compact ? 'px-3 py-1.5' : 'px-4 py-2.5'
        } ${
          isBook ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm' : 'text-[var(--text-muted)]'
        }`}
      >
        <BookMarked className="h-3.5 w-3.5 shrink-0" />
        <span>كتاب ZAmericanEnglish</span>
      </button>
      <button
        type="button"
        onClick={() => setWorkMode('platform')}
        className={`flex items-center justify-center gap-1.5 rounded-xl font-extrabold transition-all ${
          compact ? 'px-3 py-1.5' : 'px-4 py-2.5'
        } ${
          !isBook ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm' : 'text-[var(--text-muted)]'
        }`}
      >
        <Layers className="h-3.5 w-3.5 shrink-0" />
        <span>محتوى المنصة</span>
      </button>
    </div>
  );
}
