import type {
  BookLesson,
  BookVideo,
  BusuuData,
  ReadingQuestion,
  TalkLibTopic,
  UnitItem,
  UnitSentenceGroup,
  WordItem,
  ZeroImgData,
} from '@/types';

const cache = new Map<string, Promise<unknown>>();

async function loadJson<T>(file: string): Promise<T> {
  if (!cache.has(file)) {
    const promise = fetch(`./data/${file}`).then(async (res) => {
      if (!res.ok) throw new Error(`Failed to load ${file}: ${res.status}`);
      return (await res.json()) as T;
    });
    cache.set(file, promise);
  }
  return cache.get(file) as Promise<T>;
}

export const loadWords = () => loadJson<WordItem[]>('words.json');
export const loadUnits = () => loadJson<UnitItem[]>('units.json');
export const loadTitles = () => loadJson<Record<string, string>>('titles.json');
export const loadBookLessons = () => loadJson<Record<string, BookLesson>>('booklessons.json');
export const loadBookVideos = () => loadJson<Record<string, BookVideo>>('bookvideos.json');
export const loadUnitContent = () => loadJson<Record<string, Record<string, unknown>>>('ucontent.json');
export const loadUnitSentences = () =>
  loadJson<{ units: UnitSentenceGroup[] }>('unitsent.json').then((d) => d.units || []);
export const loadTalkLib = () => loadJson<TalkLibTopic[]>('talklib.json');
export const loadTalkConv = () =>
  loadJson<{ conversations: Array<{ id: string; unit: number; place: string; lines: Array<{ n: number; who: string; en: string; ar: string }> }> }>('talkconv.json')
    .then((d) => d.conversations || []);
export const loadTopicQuestions = () =>
  loadJson<Array<{ id: string; questions: Array<{ qEn: string; qAr: string; aEn: string; aAr: string }> }>>('topicq.json');
export const loadReadingQuestions = () => loadJson<Record<string, ReadingQuestion[]>>('readingq.json');
export const loadZeroImages = () => loadJson<ZeroImgData>('zeroimg.json');
export const loadRef = () =>
  loadJson<{ irregular: Array<{ b: string; p: string; pp: string; ar: string }>; preps: Array<Record<string, string>> }>('ref.json');
export const loadBusuu = () => loadJson<BusuuData>('busuu.json');

export function resolveImgPath(rel?: string): string | undefined {
  if (!rel) return undefined;
  const clean = rel.replace(/^\.?\//, '');
  return `./${clean}`;
}
