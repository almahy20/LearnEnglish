import { describe, expect, it } from 'vitest';
import {
  computeWordCloudState,
  createInitialState,
  gradeWord,
  normalizeText,
  softMatchAnswer,
  toArabicDigits,
} from './srs';

describe('SRS & grading engine', () => {
  it('promotes box on correct answer and records mistake on wrong answer', () => {
    const s0 = createInitialState();
    const s1 = gradeWord(s0, '0', true, { kind: 'produce', right: 'hello' });
    expect(s1.words['0'].box).toBe(1);
    expect(s1.words['0'].produce).toBe(1);
    expect(Object.keys(s1.mistakes)).toHaveLength(0);

    const s2 = gradeWord(s1, '1', false, { kind: 'produce', question: 'شكراً', said: 'thnks', right: 'thanks' });
    expect(s2.words['1'].box).toBe(0);
    expect(s2.mistakes['1']).toBeDefined();
    expect(s2.mistakes['1'].count).toBe(1);
  });

  it('tolerates tiny typos via softMatchAnswer', () => {
    expect(softMatchAnswer('Hello!', 'hello')).toEqual({ match: true, close: false });
    expect(softMatchAnswer('beautful', 'beautiful')).toEqual({ match: true, close: true });
    expect(softMatchAnswer('completely wrong', 'hello')).toEqual({ match: false, close: false });
  });

  it('normalizes punctuation and case', () => {
    expect(normalizeText("  I’m   fine,  thank you! ")).toBe("i'm fine thank you");
  });

  it('maps mastery states for Supabase sync', () => {
    const s = gradeWord(createInitialState(), '5', true);
    expect(computeWordCloudState(s.words['5'])).toBe('review');
    expect(toArabicDigits(1234)).toBe('١٢٣٤');
  });
});
