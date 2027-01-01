import { openDB } from 'idb';
import type { AppProgressState } from '@/types';
import { createInitialState } from './srs';

const DB_NAME = 'learn-english-db';
const STORE_NAME = 'kv';
const STATE_KEY = 'progress_v1';
const LS_FALLBACK_KEY = 'le.progress.v1';

async function getDb() {
  return openDB(DB_NAME, 1, {
    upgrade(db) {
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    },
  });
}

export function storageKeyForUser(userId?: string | null): string {
  return userId ? `${STATE_KEY}:${userId}` : STATE_KEY;
}

/* قراءة المظهر المخزّن بشكل متزامن — تُستخدم لتطبيق الثيم قبل الرسم ومنع وميض الوضع الفاتح */
export function readStoredTheme(): 'light' | 'dark' | null {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (!key || !key.startsWith(LS_FALLBACK_KEY)) continue;
      const parsed = JSON.parse(localStorage.getItem(key) || 'null') as { theme?: string } | null;
      if (parsed?.theme === 'dark') return 'dark';
      if (parsed?.theme === 'light') return 'light';
    }
  } catch {
    // تجاهل أخطاء القراءة
  }
  return null;
}

/* ── كاش محلي عام (Stale-While-Revalidate) ──
   يخزّن أي نسخة JSON فوراً في IndexedDB مع localStorage كاحتياطي،
   عشان الشاشات تفتح فوراً من النسخة القديمة وتتحدّث في الخلفية. */
export async function getCached<T>(key: string): Promise<T | undefined> {
  try {
    const db = await getDb();
    const v = (await db.get(STORE_NAME, key)) as T | undefined;
    if (v !== undefined) return v;
  } catch {
    // تجاهل أخطاء IDB
  }
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // تجاهل أخطاء القراءة
  }
  return undefined;
}

export async function setCached<T>(key: string, value: T): Promise<void> {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // مساحة ممتلئة — IndexedDB هيتكفّل
  }
  try {
    const db = await getDb();
    await db.put(STORE_NAME, value, key);
  } catch {
    // تجاهل أخطاء IDB في السياقات المقيّدة
  }
}

export async function loadLocalState(userId?: string | null): Promise<AppProgressState> {
  const key = storageKeyForUser(userId);
  try {
    const db = await getDb();
    const saved = (await db.get(STORE_NAME, key)) as Partial<AppProgressState> | undefined;
    if (saved) return { ...createInitialState(), ...saved };
  } catch {
    // Fallback to localStorage below
  }
  try {
    const raw = localStorage.getItem(`${LS_FALLBACK_KEY}:${userId || 'anon'}`);
    if (raw) {
      return { ...createInitialState(), ...(JSON.parse(raw) as Partial<AppProgressState>) };
    }
  } catch {
    // Ignore parse errors
  }
  return createInitialState();
}

export async function saveLocalState(state: AppProgressState, userId?: string | null): Promise<void> {
  const key = storageKeyForUser(userId);
  try {
    localStorage.setItem(`${LS_FALLBACK_KEY}:${userId || 'anon'}`, JSON.stringify(state));
  } catch {
    // Quota full — IndexedDB handles durable persistence
  }
  try {
    const db = await getDb();
    await db.put(STORE_NAME, state, key);
  } catch {
    // Ignore IDB errors in restricted contexts
  }
}

export function exportProgressJson(state: AppProgressState): string {
  return JSON.stringify(
    {
      format: 'kalimati-a1/progress',
      version: 2,
      app: 'Learn English',
      exportedAt: new Date().toISOString(),
      state,
    },
    null,
    2
  );
}

export function parseImportedProgress(raw: string): AppProgressState | null {
  try {
    const parsed = JSON.parse(raw) as { state?: Partial<AppProgressState>; words?: unknown };
    const candidate = parsed.state && typeof parsed.state === 'object' ? parsed.state : parsed;
    if (!candidate || typeof candidate !== 'object') return null;
    return { ...createInitialState(), ...(candidate as Partial<AppProgressState>) };
  } catch {
    return null;
  }
}
