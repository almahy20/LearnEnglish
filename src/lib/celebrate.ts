export type CelebrationKind = 'burst' | 'confetti';

type Listener = (kind: CelebrationKind) => void;

const listeners = new Set<Listener>();

/** أطلق احتفالاً بصرياً (burst = نبضة سريعة، confetti = احتفال كامل) */
export function emitCelebration(kind: CelebrationKind): void {
  listeners.forEach((listener) => listener(kind));
}

export function subscribeCelebration(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
