export type ThemeMode = 'light' | 'dark';
export type WorkMode = 'book' | 'platform' | 'busuu';

/* ── Busuu (مصدر المحتوى الثالث — مستوى A1) ────────────────────────────────── */
export type BusuuCard =
  | { t: 'teach'; en: string; ar: string; audio?: string; img?: string; video?: string }
  | {
      t: 'mcq';
      q: string;
      qAr: string;
      options: string[];
      answer: string;
      why?: string;
      whyAr?: string;
      say?: string;
      img?: string;
      video?: string;
    }
  | { t: 'type'; q: string; qAr: string; answer: string; why?: string; say?: string }
  | { t: 'order'; tokens: string[]; textAr: string; why?: string }
  | { t: 'match'; pairs: string[][]; textAr?: string; audio?: string }
  | { t: 'tip'; text: string; textAr: string; examples: string[] }
  | { t: 'video'; video: string; textAr: string }
  | { t: 'reading'; text: string; textAr: string; img?: string }
  | { t: 'write'; prompt: string; promptAr: string; hint?: string; minWords: number; img?: string }
  | { t: 'speak'; text: string; textAr: string; audio?: string; img?: string };

export interface BusuuWord {
  id: number;
  en: string;
  ar: string;
  audio?: string;
  img?: string;
  video?: string;
}

export interface BusuuLesson {
  id: string;
  n: number;
  total?: number;
  lessonNo?: number;
  kind: string;
  titleAr: string;
  titleEn: string;
  descAr: string;
  descEn: string;
  min: number;
  words: BusuuWord[];
  cards: BusuuCard[];
}

export interface BusuuChapter {
  n: number;
  titleAr: string;
  titleEn: string;
  lessons: BusuuLesson[];
}

export interface BusuuData {
  meta: {
    source: string;
    interface_language: string;
    chapters: number;
    lessons: number;
    words: number;
    cards: number;
  };
  chapters: BusuuChapter[];
}

export type RouteKey =
  | 'home'
  | 'skills'
  | 'words'
  | 'play'
  | 'rooms'
  | 'progress'
  | 'coach'
  | 'settings'
  | 'lesson'
  | 'game'
  | 'shadow'
  | 'mistakes';

export type SkillKey =
  | 'vocab'
  | 'grammar'
  | 'reading'
  | 'listening'
  | 'pron'
  | 'writing';

export interface WordItem {
  id: number;
  t: string;
  ta: string;
  en: string;
  ar: string;
  pr?: string;
  ex?: string;
  exAr?: string;
}

export interface UnitItem {
  n: number;
  id: string;
  title: string;
  words: number[];
  topics: string[];
  size: number;
}

export interface BookVideo {
  videoId: string;
  url: string;
  title: string;
  channel?: string;
  verified?: boolean;
}

export interface BookLesson {
  course: string;
  course_key: 'reading' | 'grammar' | 'zero' | 'writing' | 'conversation' | 'phonics' | string;
  n: number;
  book_pages?: [number, number];
  video?: BookVideo;
  sections?: Array<{
    title?: string;
    heading?: string;
    text?: string;
    items?: Array<Record<string, unknown>>;
    [key: string]: unknown;
  }>;
  [key: string]: unknown;
}

export interface UnitSentence {
  id: string;
  en: string;
  ar: string;
  len?: number;
}

export interface UnitSentenceGroup {
  unit: number;
  count: number;
  sentences: UnitSentence[];
}

/* ── Shadowing Stories (نظام التظليل بالقصص) ───────────────────────────────── */
export interface StorySentence {
  en: string;
  ar: string;
}

export interface StoryWord {
  en: string;
  ar: string;
}

export interface Story {
  id: string;
  title: string;
  titleAr: string;
  /** المستوى: A1 | A2 | B1 */
  level: string;
  topic: string;
  sentences: StorySentence[];
  /** مسرد مبسّط للمفردات الصعبة — يُستخدم في ترجمة الكلمات عند النقر */
  words: StoryWord[];
  source: 'builtin' | 'ai';
  createdAt: number;
}

export interface TalkLine {
  who: string;
  en: string;
  ar: string;
  n?: number;
  bank?: string;
}

export interface TalkLibTopic {
  id: string;
  titleAr: string;
  titleEn: string;
  icon: string;
  level: string;
  conversations: Array<{
    title: string;
    level: string;
    lines: TalkLine[];
  }>;
}

export interface ReadingQuestion {
  q: string;
  options: string[];
  a: number;
}

export interface ZeroImgData {
  map: Record<string, string>;
  cover: Record<string, string>;
}

export interface WordProgress {
  box: number; // -1 unseen, 0..5 Leitner boxes
  seen: number;
  recall: number;
  produce: number;
  bad: number;
  lapses: number;
  reps: number;
  ok: number;
  due: string | null; // YYYY-MM-DD
  last: string | null;
  rev: number;
  dirty?: boolean;
}

export interface MistakeEntry {
  id: string;
  q: string;
  said: string;
  right: string;
  reason?: string;
  kind?: string;
  count: number;
  t: number;
  dirty?: boolean;
}

export interface LessonProgress {
  done: boolean;
  score?: number;
  at: number;
}

export interface AppProgressState {
  words: Record<string, WordProgress>;
  lessons: Record<string, LessonProgress>;
  mistakes: Record<string, MistakeEntry>;
  bookDeleted: Record<string, number>;
  days: Record<string, number>; // YYYY-MM-DD -> words/items practiced
  streak: number;
  lastDay: string | null;
  dailyGoal: number;
  newToday: { day: string; ids: string[] };
  soundEnabled: boolean;
  theme: ThemeMode;
  workMode: WorkMode;
  displayName: string;
  speechVoice: string; // اسم صوت المتصفح المختار (فاضي = اختيار تلقائي)
  lastRoute?: { course?: string; lessonId?: string; unit?: number };
  lastSyncAt: number;
}

export interface FeedbackModalState {
  open: boolean;
  title: string;
  message: string;
  detail?: string;
  tone: 'error' | 'info' | 'success';
  onClose?: () => void;
}

/* ── Rooms, Chat & Competition Types ───────────────────────────────────────── */
export interface Room {
  id: string;
  name: string;
  description: string;
  code: string;
  created_by: string;
  daily_target_words: number;
  decay_per_missed_day: number;
  created_at: string;
}

export interface RoomMember {
  room_id: string;
  user_id: string;
  role: 'owner' | 'member';
  display_name: string;
  competition_points: number;
  streak_days: number;
  missed_days: number;
  recoverable_points: number;
  last_active_day: string | null;
  catchup_done_today: boolean;
  joined_at: string;
}

export interface RoomMessage {
  id: string;
  room_id: string;
  user_id: string;
  sender_name: string;
  body: string;
  kind: 'text' | 'system' | 'quiz_event';
  reply_to_id: string | null;
  created_at: string;
}

export interface RoomQuizQuestion {
  q: string;
  en?: string;
  say?: string; // optional TTS audio text for listening / pronunciation items
  skill?: string;
  options: string[];
  answer: string;
  explain?: string;
}

export interface RoomQuiz {
  id: string;
  room_id: string;
  host_user_id: string;
  title: string;
  topic: string;
  status: 'lobby' | 'active' | 'finished';
  source_mode?: WorkMode;
  course_key?: string | null;
  checkpoint_num?: number;
  selected_skills?: string[];
  selected_lessons?: string[];
  scheduled_at?: string | null;
  ready_user_ids?: string[];
  attendees?: string[];
  catchup_by?: Record<string, number>;
  questions: RoomQuizQuestion[];
  current_index: number;
  turn_order: string[];
  current_turn_user_id: string | null;
  scores: Record<string, number>;
  started_at: string | null;
  ended_at: string | null;
  created_at: string;
}

export interface RoomPointEvent {
  id: string;
  room_id: string;
  user_id: string;
  delta: number;
  kind: 'study' | 'quiz' | 'streak_bonus' | 'decay' | 'catchup';
  note: string;
  created_at: string;
}
