import type {
  BookLesson,
  BusuuData,
  UnitItem,
  UnitSentence,
  UnitSentenceGroup,
  WordItem,
  WorkMode,
  ZeroImgData,
} from '@/types';

/**
 * Exact legacy data separation matching app.js:
 * - BOOK ('book'): ALL 6 ZAmericanEnglish courses in booklessons.json
 *   (zero 24 + reading 16 + grammar 23 + writing 9 + talk 8 + phonics 12 = 92 lessons,
 *    1,066 words with inline zeroimg.json WebP images, 1,156 sentences, 3,979 exercises).
 * - PLATFORM ('platform'): Kalimati platform bank
 *   (words.json 1,183 words, units.json 45 units, unitsent.json 454 sentences,
 *    ucontent.json 45 units x 7 interactive sections, talklib.json 12 topics, ref.json).
 */
export const BOOK_COURSE_KEYS = new Set(['zero', 'reading', 'grammar', 'writing', 'talk', 'phonics']);

export const COURSE_LABELS_AR: Record<string, string> = {
  zero: 'التعلم من الصفر',
  reading: 'القراءة',
  grammar: 'القواعد',
  writing: 'الكتابة',
  talk: 'المحادثة',
  phonics: 'الصوتيات',
};

export interface RawBookExerciseItem {
  kind?: string;
  q?: string;
  options?: string[];
  answer?: string | number | null;
  why?: string;
}

export interface RawBookExercise {
  title_ar?: string;
  instruction_ar?: string;
  source?: string;
  note?: string;
  items?: RawBookExerciseItem[];
}

export interface RawBookExtra {
  type?: string;
  title_ar?: string;
  page?: number;
  note?: string;
}

export interface RawBookLesson extends BookLesson {
  words?: Array<{ en?: string; ar?: string; sound?: string; pr?: string; image_drawing?: string; image_card?: string }>;
  sentences?: Array<{ en?: string; ar?: string }>;
  story?: string | { en?: string; text?: string };
  exercises?: RawBookExercise[];
  extras?: RawBookExtra[];
  notes?: string | string[];
}

export interface EnhancedWordItem extends WordItem {
  ep?: string;
  epNum?: number;
  img?: string;
  imgFit?: 'cover' | 'contain';
  unitNum?: number;
}

export interface WordGroup {
  key: string;
  title: string;
  order: number;
  items: EnhancedWordItem[];
}

export interface ModeSentenceGroup {
  key: string;
  label: string;
  count: number;
  sentences: UnitSentence[];
}

export interface GrammarQuizItem {
  q: string;
  opts: string[];
  a: number;
  why?: string;
}

export function normKey(s: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/[^a-z0-9' ]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function findZeroImg(
  zeroImg: ZeroImgData | null,
  lessonId: string,
  en: string
): { img: string; fit: 'cover' | 'contain' } {
  if (!zeroImg?.map) return { img: '', fit: 'contain' };
  const map = zeroImg.map;
  const cleanEn = String(en || '').trim();
  const k1 = `${lessonId}|${cleanEn}`;
  let rel = map[k1] || '';
  if (!rel) {
    const low = cleanEn.toLowerCase();
    const hit = Object.keys(map).find((k) => {
      const part = k.split('|')[1];
      return part && part.toLowerCase() === low;
    });
    if (hit) rel = map[hit];
  }
  if (!rel) return { img: '', fit: 'contain' };
  const cleanRel = rel.replace(/^\.?\//, '');
  const cover = zeroImg.cover;
  const isCover = Array.isArray(cover)
    ? cover.includes(k1) || cover.some((c) => c.split('|')[1]?.toLowerCase() === cleanEn.toLowerCase())
    : Boolean((cover as unknown as Record<string, unknown>)?.[k1]);
  return { img: `./${cleanRel}`, fit: isCover ? 'cover' : 'contain' };
}

export function extractAllBookWords(
  bookLessons: Record<string, BookLesson>,
  titles: Record<string, string>,
  zeroImg: ZeroImgData | null
): { flat: EnhancedWordItem[]; groups: WordGroup[] } {
  const courseRank: Record<string, number> = {
    zero: 0,
    reading: 1,
    grammar: 2,
    writing: 3,
    talk: 4,
    phonics: 5,
  };

  const sortedIds = Object.keys(bookLessons)
    .filter((id) => BOOK_COURSE_KEYS.has(bookLessons[id].course_key))
    .sort((a, b) => {
      const la = bookLessons[a];
      const lb = bookLessons[b];
      const ra = courseRank[la.course_key] ?? 99;
      const rb = courseRank[lb.course_key] ?? 99;
      if (ra !== rb) return ra - rb;
      return (la.n || 0) - (lb.n || 0);
    });

  const seenGlobal = new Set<string>();
  const flat: EnhancedWordItem[] = [];
  const groups: WordGroup[] = [];
  let syntheticId = 100000;

  for (const lessonId of sortedIds) {
    const l = bookLessons[lessonId] as RawBookLesson;
    if (!Array.isArray(l.words) || l.words.length === 0) continue;

    const groupItems: EnhancedWordItem[] = [];
    for (const w of l.words) {
      const en = String(w.en || '').trim();
      const ar = String(w.ar || '').trim();
      if (!en || !ar || /[\u0600-\u06FF]/.test(en)) continue;
      const key = normKey(en);
      if (!key || seenGlobal.has(key)) continue;
      seenGlobal.add(key);

      const { img, fit } = findZeroImg(zeroImg, lessonId, en);
      const item: EnhancedWordItem = {
        id: syntheticId++,
        t: l.course_key,
        ta: `${COURSE_LABELS_AR[l.course_key] || l.course} · حلقة ${l.n}`,
        en,
        ar,
        pr: w.sound || w.pr,
        ep: lessonId,
        epNum: l.n || 0,
        img: img || undefined,
        imgFit: fit,
      };
      groupItems.push(item);
      flat.push(item);
    }

    if (groupItems.length > 0) {
      const courseLabel = COURSE_LABELS_AR[l.course_key] || l.course;
      const epTitle = titles[lessonId] ? ` · ${titles[lessonId]}` : '';
      groups.push({
        key: `ep:${lessonId}`,
        title: `${courseLabel} · حلقة ${l.n}${epTitle}`,
        order: (courseRank[l.course_key] ?? 99) * 1000 + (l.n || 0),
        items: groupItems,
      });
    }
  }

  return { flat, groups };
}

export function groupPlatformWordsByUnit(
  words: WordItem[],
  units: UnitItem[]
): WordGroup[] {
  if (!units.length) {
    return [
      {
        key: 'all',
        title: 'كلمات المنصة',
        order: 0,
        items: words.map((w) => ({ ...w })),
      },
    ];
  }
  const byId = new Map<number, WordItem>();
  for (const w of words) byId.set(w.id, w);

  return units
    .map((u) => ({
      key: `u:${u.n}`,
      title: `وحدة ${u.n} · ${u.title}`,
      order: u.n,
      items: u.words
        .map((id) => byId.get(id))
        .filter((w): w is WordItem => Boolean(w))
        .map((w) => ({ ...w, unitNum: u.n })),
    }))
    .filter((g) => g.items.length > 0);
}

export function extractBookSentenceGroups(
  bookLessons: Record<string, BookLesson>,
  titles: Record<string, string>,
  lessonIds?: Set<string>
): ModeSentenceGroup[] {
  const courseRank: Record<string, number> = {
    zero: 0,
    reading: 1,
    grammar: 2,
    writing: 3,
    talk: 4,
    phonics: 5,
  };
  const byCourse: Record<string, UnitSentence[]> = {};
  let idx = 0;

  const sortedIds = Object.keys(bookLessons)
    .filter((id) => BOOK_COURSE_KEYS.has(bookLessons[id].course_key))
    .sort((a, b) => {
      const la = bookLessons[a];
      const lb = bookLessons[b];
      const ra = courseRank[la.course_key] ?? 99;
      const rb = courseRank[lb.course_key] ?? 99;
      if (ra !== rb) return ra - rb;
      return (la.n || 0) - (lb.n || 0);
    });

  for (const lessonId of sortedIds) {
    if (lessonIds && !lessonIds.has(lessonId)) continue;
    const l = bookLessons[lessonId] as RawBookLesson;
    if (!Array.isArray(l.sentences) || l.sentences.length === 0) continue;
    const ck = l.course_key;
    if (!byCourse[ck]) byCourse[ck] = [];
    for (const s of l.sentences) {
      const en = String(s.en || '').trim();
      const ar = String(s.ar || '').trim();
      if (!en) continue;
      byCourse[ck].push({
        id: `bs-${lessonId}-${idx++}`,
        en,
        ar: ar || (titles[lessonId] ? `(${titles[lessonId]})` : ''),
      });
    }
  }

  return Object.entries(byCourse)
    .sort((a, b) => (courseRank[a[0]] ?? 99) - (courseRank[b[0]] ?? 99))
    .map(([courseKey, sentences]) => ({
      key: courseKey,
      label: COURSE_LABELS_AR[courseKey] || courseKey,
      count: sentences.length,
      sentences,
    }));
}

export function formatPlatformSentenceGroups(
  groups: UnitSentenceGroup[],
  units: UnitItem[] = []
): ModeSentenceGroup[] {
  const titleByNum = new Map<number, string>();
  for (const u of units) titleByNum.set(u.n, u.title);
  return groups.map((g) => {
    const t = titleByNum.get(g.unit);
    return {
      key: `u-${g.unit}`,
      label: t ? `الوحدة ${g.unit} · ${t}` : `الوحدة ${g.unit}`,
      count: g.count,
      sentences: g.sentences,
    };
  });
}

export function extractBookQuizItems(
  bookLessons: Record<string, BookLesson>,
  courseFilter?: string,
  lessonIds?: Set<string>
): GrammarQuizItem[] {
  const out: GrammarQuizItem[] = [];
  for (const [id, raw] of Object.entries(bookLessons)) {
    const l = raw as RawBookLesson;
    if (!BOOK_COURSE_KEYS.has(l.course_key)) continue;
    if (courseFilter && l.course_key !== courseFilter) continue;
    if (lessonIds && !lessonIds.has(id)) continue;
    for (const ex of l.exercises || []) {
      for (const it of ex.items || []) {
        const q = String(it.q || '').trim();
        const opts = Array.isArray(it.options) ? it.options.map((o) => String(o)) : [];
        if (!q || opts.length < 2 || it.answer == null) continue;
        const aIdx = typeof it.answer === 'number' ? it.answer : opts.findIndex((o) => o === String(it.answer));
        if (aIdx >= 0 && aIdx < opts.length) {
          out.push({ q, opts, a: aIdx, why: it.why });
        }
      }
    }
  }
  return out;
}

export function isBookMode(mode: WorkMode): boolean {
  return mode === 'book';
}

export function isBusuuMode(mode: WorkMode): boolean {
  return mode === 'busuu';
}

/* ── Busuu Source Extractors (third content source, level A1) ──────────────── */

export function extractBusuuWords(busuu: BusuuData | null): { flat: EnhancedWordItem[]; groups: WordGroup[] } {
  if (!busuu) return { flat: [], groups: [] };
  const flat: EnhancedWordItem[] = [];
  const groups: WordGroup[] = [];

  for (const ch of busuu.chapters) {
    for (const l of ch.lessons) {
      if (!l.words.length) continue;
      const label = l.titleAr || l.titleEn || `درس ${l.n}`;
      const items: EnhancedWordItem[] = l.words.map((w) => ({
        id: w.id,
        t: 'busuu',
        ta: `فصل ${ch.n} · ${ch.titleAr || ch.titleEn} · ${label}`,
        en: w.en,
        ar: w.ar,
        img: w.img,
        imgFit: 'cover',
        ep: l.id,
        epNum: l.n,
      }));
      flat.push(...items);
      groups.push({
        key: `busuu:${l.id}`,
        title: `فصل ${ch.n} · ${label}`,
        order: ch.n * 1000 + l.n,
        items,
      });
    }
  }
  return { flat, groups };
}

export function extractBusuuSentenceGroups(busuu: BusuuData | null, lessonIds?: Set<string>): ModeSentenceGroup[] {
  if (!busuu) return [];
  const out: ModeSentenceGroup[] = [];
  let idx = 0;
  for (const ch of busuu.chapters) {
    const sentences: UnitSentence[] = [];
    for (const l of ch.lessons) {
      if (lessonIds && !lessonIds.has(l.id)) continue;
      for (const c of l.cards) {
        if (c.t === 'order' && c.tokens.length >= 2) {
          sentences.push({ id: `bu-${l.id}-${idx++}`, en: c.tokens.join(' '), ar: c.textAr || '' });
        }
      }
    }
    if (sentences.length) {
      out.push({
        key: `busuu-ch-${ch.n}`,
        label: `فصل ${ch.n} · ${ch.titleAr || ch.titleEn}`,
        count: sentences.length,
        sentences,
      });
    }
  }
  return out;
}

export function extractBusuuQuizItems(busuu: BusuuData | null, lessonIds?: Set<string>): GrammarQuizItem[] {
  if (!busuu) return [];
  const out: GrammarQuizItem[] = [];
  for (const ch of busuu.chapters) {
    for (const l of ch.lessons) {
      if (lessonIds && !lessonIds.has(l.id)) continue;
      for (const c of l.cards) {
        if (c.t === 'mcq' && c.options.length >= 2 && c.options.includes(c.answer)) {
          out.push({ q: c.q, opts: c.options, a: c.options.indexOf(c.answer), why: c.whyAr || c.why });
        }
      }
    }
  }
  return out;
}
