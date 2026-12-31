import { BookMarked, Layers, Sparkles } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import type { WorkMode } from '@/types';

interface WorkModeSwitchProps {
  compact?: boolean;
}

const MODES: Array<{ key: WorkMode; label: string; icon: typeof BookMarked }> = [
  { key: 'book', label: 'كتاب ZAmericanEnglish', icon: BookMarked },
  { key: 'platform', label: 'محتوى المنصة', icon: Layers },
  { key: 'busuu', label: 'بوسو A1', icon: Sparkles },
];

export function WorkModeSwitch({ compact = false }: WorkModeSwitchProps) {
  const { state, setWorkMode } = useApp();

  return (
    <div
      className={`grid grid-cols-3 rounded-2xl bg-[var(--surface-2)] p-1 ${compact ? 'text-xs' : 'text-sm'}`}
      role="group"
      aria-label="فلتر مصدر المحتوى"
    >
      {MODES.map((m) => {
        const Icon = m.icon;
        const active = state.workMode === m.key;
        return (
          <button
            key={m.key}
            type="button"
            onClick={() => setWorkMode(m.key)}
            className={`flex items-center justify-center gap-1.5 rounded-xl font-extrabold transition-all ${
              compact ? 'px-2 py-1.5' : 'px-3 py-2.5'
            } ${active ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm' : 'text-[var(--text-muted)]'}`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}
