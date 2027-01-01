import { afterEach, describe, expect, it, vi } from 'vitest';
import { pickEnglishVoice } from './audio';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('اختيار صوت إنجليزي من أصوات المتصفح', () => {
  it('يفضّر الصوت الذكوري الإنجليزي الأمريكي لو موجود', () => {
    const voices = [
      { name: 'Google US English', lang: 'en-US' },
      { name: 'Microsoft David - English (United States)', lang: 'en-US' },
      { name: 'Microsoft Zira - English (United States)', lang: 'en-US' },
    ];
    expect(pickEnglishVoice(voices)?.name).toBe('Microsoft David - English (United States)');
  });

  it('يفضّل صوت الرجل على صوت المرأة حتى لو اختلفت اللهجة', () => {
    const voices = [
      { name: 'Daniel', lang: 'en-GB' },
      { name: 'Alice', lang: 'en-US' },
    ];
    expect(pickEnglishVoice(voices)?.name).toBe('Daniel');
  });

  it('يرجع أول صوت إنجليزي لو مفيش صوت ذكوري', () => {
    const voices = [
      { name: 'Zira', lang: 'en-US' },
      { name: 'Alice', lang: 'en-GB' },
    ];
    expect(pickEnglishVoice(voices)?.name).toBe('Zira');
  });

  it('يرجع undefined لو مفيش أصوات إنجليزية', () => {
    expect(pickEnglishVoice([{ name: 'Amelie', lang: 'fr-FR' }])).toBeUndefined();
  });

  it('يفضّل الأصوات العصبية الواقعية (Natural/Online) على الأصوات القديمة', () => {
    const voices = [
      { name: 'Microsoft David - English (United States)', lang: 'en-US' },
      { name: 'Microsoft Ryan Online (Natural) - English (United Kingdom)', lang: 'en-GB' },
    ];
    expect(pickEnglishVoice(voices)?.name).toBe('Microsoft Ryan Online (Natural) - English (United Kingdom)');
  });

  it('يفضّل الصوت العصبي الذكوري الأمريكي لو توفر أكثر من صوت عصبي', () => {
    const voices = [
      { name: 'Microsoft Aria Online (Natural) - English (United States)', lang: 'en-US' },
      { name: 'Microsoft Guy Online (Natural) - English (United States)', lang: 'en-US' },
    ];
    expect(pickEnglishVoice(voices)?.name).toBe('Microsoft Guy Online (Natural) - English (United States)');
  });
});
