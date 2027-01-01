import type { AppProgressState, MistakeEntry, WordItem, WordProgress } from '@/types';

const BOX_INTERVALS_DAYS = [0, 1, 3, 7, 14, 30];

export function todayISO(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function addDaysISO(iso: string, days: number): string {
  const dt = new Date(`${iso}T00:00:00`);
  dt.setDate(dt.getDate() + days);
  return todayISO(dt);
}

export function createEmptyWordProgress(): WordProgress {
  return {
    box: -1,
    seen: 0,
    recall: 0,
    produce: 0,
    bad: 0,
    lapses: 0,
    reps: 0,
    ok: 0,
    due: null,
    last: null,
    rev: 0,
    dirty: false,
  };
}

export function createInitialState(): AppProgressState {
  const today = todayISO();
  return {
    words: {},
    lessons: {},
    mistakes: {},
    bookDeleted: {},
    days: {},
    streak: 0,
    lastDay: null,
    dailyGoal: 40,
    newToday: { day: today, ids: [] },
    soundEnabled: true,
    theme: 'light',
    workMode: 'book',
    displayName: 'متعلّم',
    speechVoice: '',
    lastSyncAt: 0,
  };
}

export function updateStreak(state: AppProgressState, day = todayISO()): { streak: number; lastDay: string } {
  if (!state.lastDay) return { streak: 1, lastDay: day };
  if (state.lastDay === day) return { streak: Math.max(1, state.streak), lastDay: day };
  const yesterday = addDaysISO(day, -1);
  if (state.lastDay === yesterday) {
    return { streak: Math.max(1, state.streak) + 1, lastDay: day };
  }
  return { streak: 1, lastDay: day };
}

export function gradeWord(
  state: AppProgressState,
  wordId: string,
  correct: boolean,
  options?: {
    kind?: 'recall' | 'produce' | 'game';
    question?: string;
    said?: string;
    right?: string;
    reason?: string;
  }
): AppProgressState {
  const now = Date.now();
  const today = todayISO();
  const prev = state.words[wordId] || createEmptyWordProgress();
  const kind = options?.kind || 'recall';

  let box = prev.box;
  let lapses = prev.lapses;
  let bad = prev.bad;
  let recall = prev.recall;
  let produce = prev.produce;
  let ok = prev.ok;

  if (correct) {
    box = Math.min(5, box < 0 ? 1 : box + 1);
    ok += 1;
    if (kind === 'produce') produce += 1;
    else recall += 1;
  } else {
    if (box >= 1) lapses += 1;
    box = 0;
    bad += 1;
  }

  const due = addDaysISO(today, BOX_INTERVALS_DAYS[Math.max(0, Math.min(5, box))]);
  const updatedWord: WordProgress = {
    box,
    seen: prev.seen + 1,
    recall,
    produce,
    bad,
    lapses,
    reps: prev.reps + 1,
    ok,
    due,
    last: today,
    rev: now,
    dirty: true,
  };

  const newToday =
    state.newToday.day === today
      ? state.newToday
      : { day: today, ids: [] };
  const ids =
    prev.box === -1 && !newToday.ids.includes(wordId)
      ? [...newToday.ids, wordId]
      : newToday.ids;

  const days = {
    ...state.days,
    [today]: (state.days[today] || 0) + 1,
  };

  const mistakes: Record<string, MistakeEntry> = { ...state.mistakes };
  const bookDeleted = { ...state.bookDeleted };

  if (!correct) {
    const existing = mistakes[wordId];
    mistakes[wordId] = {
      id: wordId,
      q: options?.question || existing?.q || options?.right || wordId,
      said: options?.said || existing?.said || '',
      right: options?.right || existing?.right || '',
      reason: options?.reason || existing?.reason || '',
      kind,
      count: (existing?.count || 0) + 1,
      t: now,
      dirty: true,
    };
    delete bookDeleted[wordId];
  } else if (mistakes[wordId] && box >= 2) {
    delete mistakes[wordId];
    bookDeleted[wordId] = now;
  }

  const streakUpdate = updateStreak(state, today);

  return {
    ...state,
    words: { ...state.words, [wordId]: updatedWord },
    mistakes,
    bookDeleted,
    days,
    newToday: { day: today, ids },
    streak: streakUpdate.streak,
    lastDay: streakUpdate.lastDay,
  };
}

export function isWordDue(w: WordProgress | undefined, day = todayISO()): boolean {
  if (!w || w.box < 0) return false;
  if (!w.due) return true;
  return w.due <= day;
}

export function getDueWords(words: WordItem[], state: AppProgressState, day = todayISO()): WordItem[] {
  return words.filter((w) => isWordDue(state.words[String(w.id)], day));
}

export function getMasteredCount(state: AppProgressState): number {
  return Object.values(state.words).filter((w) => w.box >= 3).length;
}

export function getTodayPracticed(state: AppProgressState, day = todayISO()): number {
  return state.days[day] || 0;
}

export function normalizeText(s: string): string {
  return s
    .trim()
    .toLowerCase()
    .replace(/[’‘`]/g, "'")
    .replace(/[.,!?;:"()\-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function softMatchAnswer(userAnswer: string, expected: string): { match: boolean; close: boolean } {
  const a = normalizeText(userAnswer);
  const b = normalizeText(expected);
  if (!a || !b) return { match: false, close: false };
  if (a === b) return { match: true, close: false };

  // Tolerate tiny typos (Levenshtein distance <= 1 for short, <= 2 for longer strings)
  const dist = levenshtein(a, b);
  const maxAllowed = b.length <= 5 ? 1 : 2;
  if (dist <= maxAllowed) return { match: true, close: true };
  return { match: false, close: false };
}

function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

export function toArabicDigits(n: number | string): string {
  return String(n).replace(/\d/g, (d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
}

export function computeWordCloudState(w: WordProgress): 'new' | 'learning' | 'review' | 'mastered' {
  if (w.box < 0 || w.reps === 0) return 'new';
  if (w.box >= 3) return 'mastered';
  if (w.box >= 1) return 'review';
  return 'learning';
}

/** خلط عشوائي غير متحيّز (Fisher–Yates) — بيعيد مصفوفة جديدة بدون تعديل الأصل. */
export function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
