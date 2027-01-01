import { afterEach, describe, expect, it, vi } from 'vitest';
import { listEnglishVoices, pickEnglishVoice, setPreferredVoice } from './audio';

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

  it('يفضّل en-US عن باقي اللهجات عند التساوي', () => {
    const voices = [
      { name: 'Daniel', lang: 'en-GB' },
      { name: 'Alice', lang: 'en-US' },
    ];
    expect(pickEnglishVoice(voices)?.name).toBe('Alice');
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
});

describe('أصوات المتصفح', () => {
  it('يرجّع قائمة فاضية لو المتصفح مابيدعمش النطق (بيئة الاختبار)', () => {
    expect(listEnglishVoices()).toEqual([]);
  });

  it('setPreferredVoice لا ينهار خارج المتصفح', () => {
    expect(() => setPreferredVoice('Microsoft David')).not.toThrow();
    expect(() => setPreferredVoice(null)).not.toThrow();
  });
});
