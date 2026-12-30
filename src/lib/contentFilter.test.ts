import { describe, expect, it } from 'vitest';
import {
  extractAllBookWords,
  extractBookQuizItems,
  extractBookSentenceGroups,
  groupPlatformWordsByUnit,
} from './contentFilter';
import type { BookLesson, UnitItem, WordItem } from '@/types';

const mockBookLessons: Record<string, BookLesson> = {
  'zero-1': {
    course: 'التعلم من الصفر',
    course_key: 'zero',
    n: 1,
    words: [{ en: 'Angry', ar: 'غضبان' }],
    sentences: [{ en: 'The small girl is angry.', ar: 'البنت الصغيرة غاضبة.' }],
    exercises: [
      {
        items: [{ kind: 'mcq', q: 'Angry', options: ['غضبان', 'سعيد'], answer: 'غضبان' }],
      },
    ],
  } as unknown as BookLesson,
  'grammar-1': {
    course: 'القواعد',
    course_key: 'grammar',
    n: 1,
    words: [
      { en: 'apple', ar: 'تفاحة' },
      { en: 'angry', ar: 'غضبان' }, // duplicate across episodes should dedupe
    ],
    sentences: [{ en: 'I eat an apple.', ar: 'أنا آكل تفاحة.' }],
    exercises: [
      {
        items: [
          { q: "I'm ___ girl.", options: ['a', 'an', 'the'], answer: 'a' },
          { q: 'Open ended', options: [], answer: null },
        ],
      },
    ],
  } as unknown as BookLesson,
};

describe('legacy-faithful contentFilter (book = all 6 courses vs platform = 45 units)', () => {
  it('extracts all 6 book courses words with inline images and deduplicates', () => {
    const res = extractAllBookWords(mockBookLessons, { 'zero-1': 'الصفات' }, {
      map: { 'zero-1|Angry': 'img/zero-e01-p001-angry.webp' },
      cover: {},
    });
    expect(res.flat).toHaveLength(2);
    expect(res.flat[0].en).toBe('Angry');
    expect(res.flat[0].img).toBe('./img/zero-e01-p001-angry.webp');
    expect(res.groups).toHaveLength(2);
    expect(res.groups[0].title).toContain('الصفات');
  });

  it('extracts book sentences grouped across all 6 courses', () => {
    const groups = extractBookSentenceGroups(mockBookLessons, {});
    expect(groups).toHaveLength(2);
    expect(groups[0].key).toBe('zero');
    expect(groups[1].key).toBe('grammar');
  });

  it('extracts valid book MCQ quiz items per course or across all courses', () => {
    expect(extractBookQuizItems(mockBookLessons)).toHaveLength(2);
    const grammarOnly = extractBookQuizItems(mockBookLessons, 'grammar');
    expect(grammarOnly).toHaveLength(1);
    expect(grammarOnly[0].opts[grammarOnly[0].a]).toBe('a');
  });

  it('groups platform words by unit accurately', () => {
    const words: WordItem[] = [
      { id: 0, t: 'Greetings', ta: 'التحيات', en: 'hello', ar: 'أهلاً' },
      { id: 1, t: 'Greetings', ta: 'التحيات', en: 'bye', ar: 'مع السلامة' },
    ];
    const units: UnitItem[] = [
      { n: 1, id: 'u1', title: 'التحيات', words: [0, 1], topics: ['Greetings'], size: 2 },
    ];
    const groups = groupPlatformWordsByUnit(words, units);
    expect(groups).toHaveLength(1);
    expect(groups[0].items).toHaveLength(2);
  });
});
