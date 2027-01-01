import type { Story, StorySentence, StoryWord } from '@/types';
import { COACH_FN_URL, SUPABASE_ANON_KEY, supabase } from '@/lib/supabase';
import { getCached, setCached } from '@/lib/storage';
import { loadWords } from '@/lib/dataLoader';

/* ── Shadowing Stories ────────────────────────────────────────────────────────
   نظام التظليل بالقصص: قصص مدمجة بمستويات + توليد قصص بالذكاء الاصطناعي على
   مستوى وموضوع يختارهما المتعلّم. القصص المولّدة بتُحفظ محلياً على مستوى المستخدم. */

export const STORY_LEVELS = ['A1', 'A2', 'B1'] as const;

/** مواضيع جاهزة للاختيار السريع عند توليد قصة */
export const STORY_TOPICS = ['الحياة اليومية', 'السفر', 'الطعام', 'العمل', 'العائلة', 'الهوايات'] as const;

export interface StoryProgress {
  best: number;
  attempts: number;
  lastAt: number;
}

const USER_STORIES_KEY = 'le.stories.v1';
const STORY_PROGRESS_KEY = 'le.story-progress.v1';

/* ── قصص مدمجة (بدون إنترنت) ──────────────────────────────────────────────── */
export const BUILTIN_STORIES: Story[] = [
  {
    id: 'st-1',
    title: 'My Morning',
    titleAr: 'صباحي',
    level: 'A1',
    topic: 'الحياة اليومية',
    source: 'builtin',
    createdAt: 0,
    sentences: [
      { en: 'I wake up at seven o’clock.', ar: 'أستيقظ في الساعة السابعة.' },
      { en: 'I wash my face and brush my teeth.', ar: 'أغسل وجهي وأنظّف أسناني.' },
      { en: 'I eat bread and cheese for breakfast.', ar: 'آكل الخبز والجبن في الفطور.' },
      { en: 'I drink a cup of tea.', ar: 'أشرب كوباً من الشاي.' },
      { en: 'Then I go to work by bus.', ar: 'ثم أذهب إلى العمل بالحافلة.' },
    ],
    words: [
      { en: 'wake up', ar: 'يستيقظ' },
      { en: 'brush', ar: 'يُنظّف بالفرشاة' },
      { en: 'teeth', ar: 'أسنان' },
      { en: 'breakfast', ar: 'فطور' },
      { en: 'bus', ar: 'حافلة' },
    ],
  },
  {
    id: 'st-2',
    title: 'The New Cat',
    titleAr: 'القطة الجديدة',
    level: 'A1',
    topic: 'العائلة',
    source: 'builtin',
    createdAt: 0,
    sentences: [
      { en: 'Layla has a small cat.', ar: 'ليلى عندها قطة صغيرة.' },
      { en: 'The cat is white and black.', ar: 'القطة بيضاء وسوداء.' },
      { en: 'It likes to play with a ball.', ar: 'تحب اللعب بالكرة.' },
      { en: 'Every night it sleeps on the bed.', ar: 'كل ليلة تنام على السرير.' },
      { en: 'Layla loves her cat very much.', ar: 'ليلى تحب قطتها كثيراً.' },
    ],
    words: [
      { en: 'cat', ar: 'قطة' },
      { en: 'white', ar: 'أبيض' },
      { en: 'play', ar: 'يلعب' },
      { en: 'ball', ar: 'كرة' },
      { en: 'bed', ar: 'سرير' },
    ],
  },
  {
    id: 'st-3',
    title: 'A Trip to the Market',
    titleAr: 'رحلة إلى السوق',
    level: 'A2',
    topic: 'الحياة اليومية',
    source: 'builtin',
    createdAt: 0,
    sentences: [
      { en: 'On Friday, Omar goes to the old market with his father.', ar: 'يوم الجمعة، يذهب عمر إلى السوق القديم مع والده.' },
      { en: 'The market is always busy in the morning.', ar: 'السوق دائماً مزدحم في الصباح.' },
      { en: 'They buy fresh fruit, vegetables, and bread.', ar: 'يشترون فاكهة طازجة وخضروات وخبزاً.' },
      { en: 'Omar’s father asks for a good price.', ar: 'والد عمر يطلب سعراً جيداً.' },
      { en: 'Finally, they carry the heavy bags home together.', ar: 'في النهاية، يحملان الأكياس الثقيلة إلى المنزل معاً.' },
    ],
    words: [
      { en: 'market', ar: 'سوق' },
      { en: 'busy', ar: 'مزدحم' },
      { en: 'fresh', ar: 'طازج' },
      { en: 'vegetables', ar: 'خضروات' },
      { en: 'heavy', ar: 'ثقيل' },
    ],
  },
  {
    id: 'st-4',
    title: 'Learning to Cook',
    titleAr: 'تعلّم الطبخ',
    level: 'A2',
    topic: 'الطعام',
    source: 'builtin',
    createdAt: 0,
    sentences: [
      { en: 'Nour wants to learn how to cook a simple dinner.', ar: 'نور تريد أن تتعلّم كيف تطبخ عشاءً بسيطاً.' },
      { en: 'Her mother shows her how to cut the onions.', ar: 'والدتها تريها كيف تقطّع البصل.' },
      { en: 'Nour puts the chicken in the hot pan.', ar: 'نور تضع الدجاج في المقلاة الساخنة.' },
      { en: 'She adds salt, pepper, and a little lemon.', ar: 'تضيف الملح والفلفل وقليلاً من الليمون.' },
      { en: 'The dinner smells amazing, and the family is happy.', ar: 'رائحة العشاء رائعة، والعائلة سعيدة.' },
    ],
    words: [
      { en: 'cook', ar: 'يطبخ' },
      { en: 'onion', ar: 'بصل' },
      { en: 'chicken', ar: 'دجاج' },
      { en: 'pan', ar: 'مقلاة' },
      { en: 'lemon', ar: 'ليمون' },
    ],
  },
  {
    id: 'st-5',
    title: 'The Job Interview',
    titleAr: 'مقابلة العمل',
    level: 'B1',
    topic: 'العمل',
    source: 'builtin',
    createdAt: 0,
    sentences: [
      { en: 'Yesterday, Hana had her first job interview at a small company.', ar: 'أمس، أجرت هدى أول مقابلة عمل لها في شركة صغيرة.' },
      { en: 'She arrived early and waited in the quiet office.', ar: 'وصلت مبكراً وانتظرت في المكتب الهادئ.' },
      { en: 'The manager asked her about her skills and experience.', ar: 'سألها المدير عن مهاراتها وخبرتها.' },
      { en: 'Hana answered calmly and explained her ideas clearly.', ar: 'أجابت هدى بهدوء وشرحت أفكارها بوضوح.' },
      { en: 'A week later, she received the good news by email.', ar: 'بعد أسبوع، وصلتها الأخبار السعيدة بالبريد الإلكتروني.' },
    ],
    words: [
      { en: 'interview', ar: 'مقابلة' },
      { en: 'company', ar: 'شركة' },
      { en: 'manager', ar: 'مدير' },
      { en: 'skills', ar: 'مهارات' },
      { en: 'experience', ar: 'خبرة' },
    ],
  },
  {
    id: 'st-6',
    title: 'A Rainy Day in the City',
    titleAr: 'يوم مطير في المدينة',
    level: 'B1',
    topic: 'السفر',
    source: 'builtin',
    createdAt: 0,
    sentences: [
      { en: 'Heavy rain covered the city all morning.', ar: 'غطّى المطر الغزير المدينة طوال الصباح.' },
      { en: 'People opened their umbrellas and walked quickly.', ar: 'فتح الناس مظلاتهم وساروا بسرعة.' },
      { en: 'The streets were wet, and the traffic was slow.', ar: 'كانت الشوارع مبلّلة، والمرور بطيئاً.' },
      { en: 'Inside a warm café, two friends shared a long talk.', ar: 'داخل مقهى دافئ، تشارك صديقان حديثاً طويلاً.' },
      { en: 'They decided to wait until the storm passed.', ar: 'قرّرا الانتظار حتى تمرّ العاصفة.' },
    ],
    words: [
      { en: 'rain', ar: 'مطر' },
      { en: 'umbrella', ar: 'مظلة' },
      { en: 'wet', ar: 'مبلّل' },
      { en: 'traffic', ar: 'مرور' },
      { en: 'storm', ar: 'عاصفة' },
    ],
  },
];

/* ── تخزين القصص المولّدة ومتابعة التقدّم ──────────────────────────────────── */
function userStoriesKey(uid?: string | null): string {
  return uid ? `${USER_STORIES_KEY}:${uid}` : USER_STORIES_KEY;
}
function progressKey(uid?: string | null): string {
  return uid ? `${STORY_PROGRESS_KEY}:${uid}` : STORY_PROGRESS_KEY;
}

export async function loadUserStories(uid?: string | null): Promise<Story[]> {
  const list = await getCached<Story[]>(userStoriesKey(uid));
  return Array.isArray(list) ? list : [];
}

export async function saveUserStories(list: Story[], uid?: string | null): Promise<void> {
  await setCached(userStoriesKey(uid), list);
}

export async function addUserStory(story: Story, uid?: string | null): Promise<Story[]> {
  const list = await loadUserStories(uid);
  const next = [story, ...list].slice(0, 50);
  await saveUserStories(next, uid);
  return next;
}

export async function loadStoryProgress(uid?: string | null): Promise<Record<string, StoryProgress>> {
  const map = await getCached<Record<string, StoryProgress>>(progressKey(uid));
  return map && typeof map === 'object' ? map : {};
}

export async function saveStoryProgress(
  storyId: string,
  patch: { score: number; attempts: number },
  uid?: string | null
): Promise<void> {
  const map = await loadStoryProgress(uid);
  const prev = map[storyId];
  map[storyId] = {
    best: Math.max(prev?.best ?? 0, patch.score),
    attempts: (prev?.attempts ?? 0) + patch.attempts,
    lastAt: Date.now(),
  };
  await setCached(progressKey(uid), map);
}

/* ── قاموس بسيط (إنجليزي → عربي) من بنك الكلمات ──────────────────────────── */
export type Dictionary = Map<string, string>;

export function normalizeWord(word: string): string {
  return word.toLowerCase().replace(/[^a-z']/g, '').trim();
}

let dictPromise: Promise<Dictionary> | null = null;

/** يبني قاموساً من بنك كلمات المنصة (مرة واحدة، مخزّن في الذاكرة). */
export function loadDictionary(): Promise<Dictionary> {
  if (!dictPromise) {
    dictPromise = loadWords()
      .then((words) => {
        const map: Dictionary = new Map();
        for (const w of words) {
          const key = normalizeWord(w.en || '');
          if (key && w.ar && !map.has(key)) map.set(key, w.ar);
        }
        return map;
      })
      .catch(() => new Map<string, string>());
  }
  return dictPromise;
}

/** يترجم كلمة: الأولوية لمسرد القصة ثم القاموس العام. */
export function translateWord(word: string, glossary: StoryWord[], dict: Dictionary): string | null {
  const key = normalizeWord(word);
  if (!key) return null;
  const hit = glossary.find((g) => normalizeWord(g.en) === key);
  if (hit) return hit.ar;
  return dict.get(key) || null;
}

/* ── توليد قصة بالذكاء الاصطناعي ─────────────────────────────────────────── */
const STORY_SYSTEM_PROMPT = [
  'You are an English story writer for an Arabic-speaking learner.',
  'Create ONE very short, simple English story at the requested CEFR level and topic.',
  'Reply with ONLY valid minified JSON — no markdown, no code fences, no explanation.',
  'JSON shape: {"title":"...","titleAr":"...","sentences":[{"en":"...","ar":"..."}],"words":[{"en":"...","ar":"..."}]}',
  'Rules: 6 to 8 sentences, each 5 to 12 words, natural correct English matching the level.',
  'Each "ar" is the Arabic translation of its "en". "words" holds 6 to 8 key vocabulary items from the story with Arabic meanings.',
].join(' ');

interface RawStory {
  title?: unknown;
  titleAr?: unknown;
  sentences?: unknown;
  words?: unknown;
}

function extractJson(raw: string): unknown {
  let t = String(raw || '').trim();
  t = t.replace(/```[a-z]*/gi, '').replace(/```/g, ' ');
  const start = t.indexOf('{');
  const end = t.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(t.slice(start, end + 1));
  } catch {
    return null;
  }
}

function toStory(raw: unknown, level: string, topic: string): Story | null {
  const o = raw as RawStory | null;
  if (!o || !Array.isArray(o.sentences)) return null;
  const sentences: StorySentence[] = [];
  for (const s of o.sentences) {
    const en = String((s as StorySentence)?.en || '').trim();
    const ar = String((s as StorySentence)?.ar || '').trim();
    if (en && ar) sentences.push({ en, ar });
  }
  if (sentences.length < 3) return null;
  const words: StoryWord[] = Array.isArray(o.words)
    ? (o.words as StoryWord[])
        .map((w) => ({ en: String(w?.en || '').trim(), ar: String(w?.ar || '').trim() }))
        .filter((w) => w.en && w.ar)
    : [];
  return {
    id: `ai-${Date.now()}`,
    title: String(o.title || `${topic} story`).trim(),
    titleAr: String(o.titleAr || o.title || topic).trim(),
    level,
    topic,
    sentences,
    words,
    source: 'ai',
    createdAt: Date.now(),
  };
}

async function callStoryModel(level: string, topic: string): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return null;
  const res = await fetch(COACH_FN_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      messages: [
        { role: 'system', content: STORY_SYSTEM_PROMPT },
        { role: 'user', content: `Level: ${level}. Topic: ${topic}.` },
      ],
      max_tokens: 800,
      temperature: 0.6,
    }),
  });
  if (!res.ok) return null;
  const j = (await res.json().catch(() => null)) as { content?: string } | null;
  const content = j?.content;
  return typeof content === 'string' && content.trim() ? content : null;
}

/** يولّد قصة قصيرة جديدة بمستوى وموضوع محدّدين. */
export async function generateStory(
  level: string,
  topic: string
): Promise<{ ok: true; story: Story } | { ok: false; error: string }> {
  const cleanLevel = STORY_LEVELS.includes(level as (typeof STORY_LEVELS)[number]) ? level : 'A1';
  const cleanTopic = topic.trim() || 'الحياة اليومية';
  const { data } = await supabase.auth.getSession();
  if (!data.session?.access_token) return { ok: false, error: 'سجّل دخول أولاً عشان تولّد قصة.' };
  try {
    let lastRaw: string | null = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const raw = await callStoryModel(cleanLevel, cleanTopic);
      if (!raw) continue;
      lastRaw = raw;
      const story = toStory(extractJson(raw), cleanLevel, cleanTopic);
      if (story) return { ok: true, story };
    }
    if (lastRaw == null) {
      return { ok: false, error: 'المولّد مشغول دلوقتي — جرّب تاني بعد لحظة.' };
    }
    return { ok: false, error: 'القصة اللي وصلت مش منظمة — جرّب تولّد تاني.' };
  } catch {
    return { ok: false, error: 'تعذّر الاتصال بالمولّد — تأكد من الإنترنت.' };
  }
}
