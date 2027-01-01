import type {
  BookLesson,
  BusuuData,
  ReadingQuestion,
  RoomQuizQuestion,
  UnitItem,
  WordItem,
  WorkMode,
} from '@/types';
import type { RawBookLesson } from './contentFilter';
import { COURSE_LABELS_AR } from './contentFilter';

interface UnitContentEntry {
  grammar?: { items?: Array<{ q: string; opts: string[]; a: number; why?: string }> };
  listen?: { items?: Array<{ say: string; q: string; opts: string[]; a: number; why?: string }> };
  read?: { items?: Array<{ q: string; opts: string[]; a: number; why?: string }> };
  pron?: { items?: Array<{ say: string; opts: string[]; a: number; tip?: string }> };
}

export interface SkillOption {
  key: string;
  label: string;
  count: number;
}

export interface LessonChoice {
  id: string;
  label: string;
  n: number;
  courseKey?: string;
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

const PLATFORM_SKILL_LABELS: Record<string, string> = {
  vocab: 'الكلمات',
  grammar: 'القواعد',
  listen: 'الاستماع',
  read: 'القراءة',
  pron: 'النطق',
};

const BOOK_SKILL_LABELS: Record<string, string> = {
  vocab: 'الكلمات',
  zero: 'التعلم من الصفر',
  reading: 'القراءة',
  grammar: 'القواعد',
  writing: 'الكتابة',
  talk: 'المحادثة',
  phonics: 'الصوتيات',
};

const BUSUU_SKILL_LABELS: Record<string, string> = {
  vocab: 'الكلمات',
  choice: 'الاختيار',
  listen: 'الاستماع',
};

export interface SessionBuildInput {
  sourceMode: WorkMode;
  selectedLessonIds: string[];
  selectedSkills: string[];
  count: number;
  bookLessons: Record<string, BookLesson>;
  readingQuestions: Record<string, ReadingQuestion[]>;
  platformWords: WordItem[];
  units: UnitItem[];
  unitContent: Record<string, Record<string, unknown>>;
  busuu?: BusuuData | null;
}

/**
 * Inspects ACTUAL loaded datasets and returns the full list of lessons/units
 * available for the chosen sourceMode.
 */
export function listSelectableLessons(
  sourceMode: WorkMode,
  bookLessons: Record<string, BookLesson>,
  titles: Record<string, string>,
  units: UnitItem[],
  busuu?: BusuuData | null
): LessonChoice[] {
  if (sourceMode === 'platform') {
    return units.map((u) => ({
      id: u.id,
      label: `وحدة ${u.n} · ${u.title}`,
      n: u.n,
    }));
  }

  if (sourceMode === 'busuu') {
    const out: LessonChoice[] = [];
    for (const ch of busuu?.chapters || []) {
      for (const l of ch.lessons) {
        out.push({ id: l.id, label: `فصل ${ch.n} · ${l.titleAr || l.titleEn}`, n: ch.n * 1000 + l.n });
      }
    }
    return out;
  }

  const courseRank: Record<string, number> = {
    zero: 0,
    reading: 1,
    grammar: 2,
    writing: 3,
    talk: 4,
    phonics: 5,
  };

  return Object.entries(bookLessons)
    .sort((a, b) => {
      const ra = courseRank[a[1].course_key] ?? 99;
      const rb = courseRank[b[1].course_key] ?? 99;
      if (ra !== rb) return ra - rb;
      return (a[1].n || 0) - (b[1].n || 0);
    })
    .map(([id, l]) => ({
      id,
      label: `${COURSE_LABELS_AR[l.course_key] || l.course} ${l.n}${titles[id] ? ` · ${titles[id]}` : ''}`,
      n: l.n || 0,
      courseKey: l.course_key,
    }));
}

function collectRawQuestionsBySkill(params: Omit<SessionBuildInput, 'selectedSkills' | 'count'>): Record<string, RoomQuizQuestion[]> {
  const { sourceMode, selectedLessonIds, bookLessons, readingQuestions, platformWords, units, unitContent, busuu } =
    params;
  const bySkill: Record<string, RoomQuizQuestion[]> = {};
  const seen = new Set<string>();

  const push = (skill: string, item: RoomQuizQuestion) => {
    // التنويع: نمنع تكرار نفس السؤال (نفس النص ونفس الإجابة) عبر كل المهارات، مش جوه المهارة بس
    const key = `${item.q.trim().toLowerCase().replace(/\s+/g, ' ')}|${item.answer.trim().toLowerCase()}`;
    if (!item.q || !item.answer || item.options.length < 2 || seen.has(key)) return;
    seen.add(key);
    if (!bySkill[skill]) bySkill[skill] = [];
    bySkill[skill].push({ ...item, skill });
  };

  const selectedSet = new Set(selectedLessonIds);

  if (sourceMode === 'platform') {
    const targetUnits = units.filter((u) => selectedSet.has(u.id));
    const wordById = new Map<number, WordItem>();
    for (const w of platformWords) wordById.set(w.id, w);

    // 1. Real MCQs per skill inside ucontent.json (grammar, listen, read, pron)
    //    NOTE: 'write' and 'speak' are open-ended prompts with no MCQ options in ucontent.json,
    //    so they are automatically excluded — zero fake options!
    for (const u of targetUnits) {
      const entry = unitContent[u.id] as UnitContentEntry | undefined;
      if (!entry) continue;

      for (const it of entry.grammar?.items || []) {
        const ans = it.opts?.[it.a];
        if (it.q && ans) {
          push('grammar', { q: it.q, options: shuffle(it.opts), answer: ans, explain: it.why || `وحدة ${u.n}` });
        }
      }
      for (const it of entry.listen?.items || []) {
        const ans = it.opts?.[it.a];
        if (it.q && ans) {
          push('listen', { q: it.q, say: it.say, options: shuffle(it.opts), answer: ans, explain: it.why || `استماع · وحدة ${u.n}` });
        }
      }
      for (const it of entry.read?.items || []) {
        const ans = it.opts?.[it.a];
        if (it.q && ans) {
          push('read', { q: it.q, options: shuffle(it.opts), answer: ans, explain: it.why || `قراءة · وحدة ${u.n}` });
        }
      }
      for (const it of entry.pron?.items || []) {
        const ans = it.opts?.[it.a];
        if (ans && it.opts?.length >= 2) {
          push('pron', {
            q: 'اسمع الكلمة واختر النطق الصحيح',
            say: it.say,
            options: shuffle(it.opts),
            answer: ans,
            explain: it.tip || `نطق · وحدة ${u.n}`,
          });
        }
      }
    }

    // 2. Platform vocab word questions from selected units
    const vocabPool: WordItem[] = [];
    for (const u of targetUnits) {
      for (const wid of u.words) {
        const w = wordById.get(wid);
        if (w) vocabPool.push(w);
      }
    }
    const distractorSource = vocabPool.length >= 4 ? vocabPool : platformWords;
    const allMeanings = Array.from(new Set(distractorSource.map((w) => w.ar)));
    if (allMeanings.length >= 4) {
      for (const w of shuffle(vocabPool)) {
        const distractors = shuffle(allMeanings.filter((m) => m !== w.ar)).slice(0, 3);
        push('vocab', {
          q: `ما معنى كلمة «${w.en}»؟`,
          en: w.en,
          say: w.en,
          options: shuffle([w.ar, ...distractors]),
          answer: w.ar,
          explain: w.ta,
        });
      }
    }
  } else if (sourceMode === 'busuu') {
    // BUSUU MODE: MCQ cards + vocab from selected lessons
    const selectedSet = new Set(selectedLessonIds);
    const targetLessons: BusuuData['chapters'][number]['lessons'] = [];
    const allWords: Array<{ en: string; ar: string }> = [];
    for (const ch of busuu?.chapters || []) {
      for (const l of ch.lessons) {
        const picked = selectedSet.size === 0 || selectedSet.has(l.id);
        for (const w of l.words) allWords.push({ en: w.en, ar: w.ar });
        if (picked) targetLessons.push(l);
      }
    }

    for (const l of targetLessons) {
      for (const c of l.cards) {
        if (c.t !== 'mcq') continue;
        const ans = c.answer;
        if (!c.q || !ans || c.options.length < 2) continue;
        push(c.say ? 'listen' : 'choice', {
          q: c.qAr || c.q,
          en: c.q,
          say: c.say,
          options: shuffle(c.options),
          answer: ans,
          explain: c.whyAr || c.why || l.titleAr,
        });
      }
    }

    const scopeWords = targetLessons.flatMap((l) => l.words);
    const pool = scopeWords.length >= 4 ? scopeWords : allWords;
    const meanings = Array.from(new Set(pool.map((w) => w.ar)));
    if (meanings.length >= 4) {
      for (const w of shuffle(pool)) {
        const distractors = shuffle(meanings.filter((m) => m !== w.ar)).slice(0, 3);
        push('vocab', {
          q: `ما معنى كلمة «${w.en}»؟`,
          en: w.en,
          say: w.en,
          options: shuffle([w.ar, ...distractors]),
          answer: w.ar,
          explain: 'كلمات بوسو',
        });
      }
    }
  } else {
    const targetEntries = Object.entries(bookLessons).filter(([id]) => selectedSet.has(id));
    const vocabItems: Array<{ en: string; ar: string; label: string }> = [];

    for (const [lessonId, raw] of targetEntries) {
      const l = raw as RawBookLesson;
      const ck = l.course_key || 'other';
      const label = `${COURSE_LABELS_AR[ck] || ck} · حلقة ${l.n}`;

      // Real book exercises with MCQ options & answers
      for (const ex of l.exercises || []) {
        for (const it of ex.items || []) {
          const q = String(it.q || '').trim();
          const opts = Array.isArray(it.options) ? it.options.map((o) => String(o).trim()).filter(Boolean) : [];
          if (!q || opts.length < 2 || it.answer == null) continue;
          const answer = typeof it.answer === 'number' ? opts[it.answer] || '' : String(it.answer).trim();
          if (!answer || !opts.includes(answer)) continue;
          push(ck, {
            q,
            options: shuffle(Array.from(new Set(opts))).slice(0, 4),
            answer,
            explain: it.why || label,
          });
        }
      }

      // Extra reading comprehension questions from readingq.json
      for (const rq of readingQuestions[lessonId] || []) {
        const ans = rq.options?.[rq.a];
        if (rq.q && ans) {
          push(ck, {
            q: rq.q,
            options: shuffle(rq.options),
            answer: ans,
            explain: `فهم · ${label}`,
          });
        }
      }

      // Words belonging to selected episodes
      for (const w of l.words || []) {
        const en = String(w.en || '').trim();
        const ar = String(w.ar || '').trim();
        if (en && ar && !/[\u0600-\u06FF]/.test(en)) {
          vocabItems.push({ en, ar, label });
        }
      }
    }

    // Build vocab MCQs only if we have enough words with meanings
    const allMeanings = Array.from(new Set(vocabItems.map((w) => w.ar)));
    if (allMeanings.length >= 4) {
      for (const w of shuffle(vocabItems)) {
        const distractors = shuffle(allMeanings.filter((m) => m !== w.ar)).slice(0, 3);
        push('vocab', {
          q: `ما معنى كلمة «${w.en}»؟`,
          en: w.en,
          say: w.en,
          options: shuffle([w.ar, ...distractors]),
          answer: w.ar,
          explain: w.label,
        });
      }
    }
  }

  return bySkill;
}

/**
 * Dynamically inspects ACTUAL quiz-capable skills for the currently selected lessons/units.
 * Only returns skills with count > 0 — NEVER shows fake or empty options!
 */
export function inspectAvailableSkills(params: Omit<SessionBuildInput, 'selectedSkills' | 'count'>): SkillOption[] {
  const bySkill = collectRawQuestionsBySkill(params);
  const labels =
    params.sourceMode === 'platform'
      ? PLATFORM_SKILL_LABELS
      : params.sourceMode === 'busuu'
        ? BUSUU_SKILL_LABELS
        : BOOK_SKILL_LABELS;
  return Object.entries(bySkill)
    .filter(([, arr]) => arr.length > 0)
    .map(([key, arr]) => ({
      key,
      label: labels[key] || key,
      count: arr.length,
    }));
}

/**
 * Builds the final balanced question set from ALL selected lessons/units AND ALL selected skills.
 */
export function buildMultiSkillSessionQuestions(params: SessionBuildInput): {
  questions: RoomQuizQuestion[];
  totalAvailable: number;
} {
  const bySkill = collectRawQuestionsBySkill(params);
  const chosen = params.selectedSkills.filter((sk) => (bySkill[sk]?.length || 0) > 0);
  const activeKeys = chosen.length > 0 ? chosen : Object.keys(bySkill);

  // تنويع: نخلط كل مهارة لوحدها وبعدين نتناوب بين المهارات (round-robin)
  // عشان الأسئلة المتتالية ما تبقاش من نفس النوع.
  const pools = activeKeys.map((k) => shuffle(bySkill[k] || []));
  let combined: RoomQuizQuestion[] = [];
  let more = true;
  while (more) {
    more = false;
    for (const p of pools) {
      const next = p.shift();
      if (next) {
        combined.push(next);
        more = true;
      }
    }
  }

  const normalized = combined.map((q) =>
    q.options.includes(q.answer) ? q : { ...q, options: shuffle([q.answer, ...q.options.slice(0, 3)]) }
  );

  return {
    totalAvailable: normalized.length,
    questions: normalized.slice(0, Math.max(1, params.count)),
  };
}
