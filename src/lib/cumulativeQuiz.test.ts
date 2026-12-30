import { describe, expect, it } from 'vitest';
import { buildMultiSkillSessionQuestions, inspectAvailableSkills } from './cumulativeQuiz';
import type { BookLesson, UnitItem, WordItem } from '@/types';

const mockLessons: Record<string, BookLesson> = {
  'grammar-1': {
    course: 'القواعد',
    course_key: 'grammar',
    n: 1,
    words: [
      { en: 'boy', ar: 'ولد' },
      { en: 'girl', ar: 'بنت' },
      { en: 'man', ar: 'رجل' },
      { en: 'woman', ar: 'امرأة' },
    ],
    exercises: [{ items: [{ q: 'I am ___ boy.', options: ['a', 'an', 'the'], answer: 'a' }] }],
  } as unknown as BookLesson,
  'reading-1': {
    course: 'القراءة',
    course_key: 'reading',
    n: 1,
    words: [{ en: 'pan', ar: 'طاسة' }],
    exercises: [{ items: [{ q: 'What does he cook?', options: ['Omelet', 'Soup'], answer: 'Omelet' }] }],
  } as unknown as BookLesson,
};

const mockUnits: UnitItem[] = [
  { n: 1, id: 'u1', title: 'التحيات', words: [0, 1, 2, 3], topics: [], size: 4 },
  { n: 2, id: 'u2', title: 'الأرقام', words: [4], topics: [], size: 1 },
];

const mockWords: WordItem[] = [
  { id: 0, t: 't', ta: 'تحيات', en: 'hello', ar: 'أهلاً' },
  { id: 1, t: 't', ta: 'تحيات', en: 'bye', ar: 'وداعاً' },
  { id: 2, t: 't', ta: 'تحيات', en: 'morning', ar: 'صباح' },
  { id: 3, t: 't', ta: 'تحيات', en: 'night', ar: 'ليل' },
  { id: 4, t: 't', ta: 'أرقام', en: 'one', ar: 'واحد' },
];

describe('inspectAvailableSkills & buildMultiSkillSessionQuestions', () => {
  it('dynamically detects ONLY real MCQ-capable skills on platform mode (excludes write/speak)', () => {
    const skills = inspectAvailableSkills({
      sourceMode: 'platform',
      selectedLessonIds: ['u1'],
      bookLessons: mockLessons,
      readingQuestions: {},
      platformWords: mockWords,
      units: mockUnits,
      unitContent: {
        u1: {
          grammar: { items: [{ q: 'I ___ Omar.', opts: ['am', 'is', 'are'], a: 0 }] },
          listen: { items: [{ say: 'Hello', q: 'What did you hear?', opts: ['Hello', 'Bye'], a: 0 }] },
          write: { items: [{ kind: 'order', ar: 'اسمي عمر', a: 'My name is Omar' }] },
          speak: { items: [{ q: 'Introduce yourself', model: 'Hi' }] },
        },
      },
    });
    const keys = skills.map((s) => s.key);
    expect(keys).toContain('grammar');
    expect(keys).toContain('listen');
    expect(keys).toContain('vocab');
    expect(keys).not.toContain('write');
    expect(keys).not.toContain('speak');
    expect(keys).not.toContain('pron'); // not present in u1 mock
  });

  it('allows mixing multiple book courses AND words in a single session', () => {
    const res = buildMultiSkillSessionQuestions({
      sourceMode: 'book',
      selectedLessonIds: ['grammar-1', 'reading-1'],
      selectedSkills: ['grammar', 'reading', 'vocab'],
      count: 10,
      bookLessons: mockLessons,
      readingQuestions: {},
      platformWords: mockWords,
      units: mockUnits,
      unitContent: {},
    });
    expect(res.questions.some((q) => q.skill === 'grammar')).toBe(true);
    expect(res.questions.some((q) => q.skill === 'reading')).toBe(true);
    expect(res.questions.some((q) => q.skill === 'vocab')).toBe(true);
  });
});
