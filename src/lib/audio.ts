let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let audioEnabled = true;

/** صوت المتصفح المختار من الإعدادات (الاسم/الـURI)، أو null للاختيار التلقائي. */
let preferredVoice: string | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioCtx) audioCtx = new Ctor();
  return audioCtx;
}

/** سياق الصوت المشترك لكل وحدات الأصوات (المؤثرات + الموسيقى). */
export function getAudioContext(): AudioContext | null {
  return getCtx();
}

/** يستأنف السياق بعد أول تفاعل من المستخدم (سياسات المتصفح). */
export function resumeAudioContext(): void {
  const ctx = getCtx();
  if (ctx && ctx.state === 'suspended') void ctx.resume();
}

/** تفعيل/إيقاف كل الأصوات (يتزامن مع إعدادات المنصة). */
export function setAudioEnabled(value: boolean): void {
  audioEnabled = value;
  if (masterGain) masterGain.gain.value = value ? 1 : 0;
}

export function isAudioEnabled(): boolean {
  return audioEnabled;
}

/** عقدة الخروج الرئيسية — كل الأصوات تمرّ منها لضبطها من مكان واحد. */
export function getMasterGain(): GainNode | null {
  const ctx = getCtx();
  if (!ctx) return null;
  if (!masterGain) {
    masterGain = ctx.createGain();
    masterGain.gain.value = audioEnabled ? 1 : 0;
    masterGain.connect(ctx.destination);
  }
  return masterGain;
}

/* ── خفض موسيقى الخلفية تلقائياً أثناء النطق (Speech Ducking) ──────────────── */
type DuckListener = (active: boolean) => void;
const duckListeners = new Set<DuckListener>();
let duckTimer: number | null = null;

/** يسجّل مستمعاً لخفض الموسيقى وقت النطق (يستخدمه محرّك صوت الألعاب). */
export function onSpeechDuck(fn: DuckListener): void {
  duckListeners.add(fn);
}

function emitSpeechDuck(active: boolean): void {
  for (const fn of duckListeners) {
    try {
      fn(active);
    } catch {
      // تجاهل أخطاء المستمع
    }
  }
}

/** يبدأ خفض موسيقى الخلفية ويرجّع دالة تُعيدها بعد انتهاء الصوت. */
function startDuck(maxMs: number): () => void {
  if (duckTimer != null) window.clearTimeout(duckTimer);
  emitSpeechDuck(true);
  const unduck = () => {
    if (duckTimer != null) window.clearTimeout(duckTimer);
    duckTimer = null;
    emitSpeechDuck(false);
  };
  duckTimer = window.setTimeout(unduck, maxMs);
  return unduck;
}

/* ── اختيار صوت إنجليزي (يُفضّل صوت رجل) ─────────────────────────────────── */
const MALE_VOICE_HINTS = [
  'david',
  'mark',
  'guy',
  'george',
  'daniel',
  'james',
  'ryan',
  'arthur',
  'oliver',
  'thomas',
  'aaron',
  'fred',
  'male',
];

/** يختار أفضل صوت إنجليزي متاح، مع تفضيل الأصوات الذكورية ثم en-US. */
export function pickEnglishVoice<T extends { name: string; lang: string }>(voices: readonly T[]): T | undefined {
  const english = voices.filter((v) => v.lang.toLowerCase().startsWith('en'));
  if (english.length === 0) return undefined;
  const us = english.filter((v) => v.lang.toLowerCase().startsWith('en-us'));
  const pool = us.length ? us : english;
  const male = pool.find((v) => MALE_VOICE_HINTS.some((hint) => v.name.toLowerCase().includes(hint)));
  return male ?? pool[0];
}

/** يحدّد صوت المتصفح المفضّل (اسم/URI)، أو null للاختيار التلقائي. */
export function setPreferredVoice(nameOrUri: string | null): void {
  preferredVoice = nameOrUri ? nameOrUri : null;
}

/** أصوات المتصفح الإنجليزية المتاحة للمستخدم. */
export function listEnglishVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  return window.speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith('en'));
}

/** يحلّ الصوت المستخدم: المفضّل إن وُجد، وإلا أفضل صوت إنجليزي تلقائي. */
function resolveVoice(voices: readonly SpeechSynthesisVoice[]): SpeechSynthesisVoice | undefined {
  if (preferredVoice) {
    const chosen = voices.find((v) => v.name === preferredVoice || v.voiceURI === preferredVoice);
    if (chosen) return chosen;
  }
  return pickEnglishVoice(voices);
}

/** النطق بمحرّك المتصفح (speechSynthesis) — سريع وبلا أي حمل. */
export function speakEnglish(text: string, rate = 0.92, onEnd?: () => void): void {
  const v = (text || '').trim();
  if (!v) {
    onEnd?.();
    return;
  }
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(v);
    utter.lang = 'en-US';
    utter.rate = rate;
    const voice = resolveVoice(window.speechSynthesis.getVoices());
    if (voice) utter.voice = voice;

    // اخفض موسيقى الخلفية بالكامل أثناء النطق، وارجعها بعد انتهاء الصوت
    const unduck = startDuck(Math.min(8000, Math.max(700, v.length * 78 + 350)));
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      unduck();
      onEnd?.();
    };
    utter.onend = finish;
    utter.onerror = finish;

    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech errors on unsupported browsers
    onEnd?.();
  }
}

/** يوقف أي نطق أو صوت جاهز شغّال حالياً (يُستخدم في أزرار التشغيل/الإيقاف). */
export function stopSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // تجاهل
    }
  }
  stopAudioPlayback();
}

let activeAudio: HTMLAudioElement | null = null;

/** يوقف أي مقطع صوتي جاهز شغّال حالياً (مثل أصوات busuu). */
function stopAudioPlayback(): void {
  if (!activeAudio) return;
  try {
    activeAudio.pause();
    activeAudio.currentTime = 0;
  } catch {
    // تجاهل
  }
  activeAudio = null;
}

function playAudioUrl(url: string): void {
  try {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    stopAudioPlayback();
    const unduck = startDuck(15000);
    const audio = new Audio(url);
    activeAudio = audio;
    audio.onended = unduck;
    audio.onerror = unduck;
    void audio.play().catch(unduck);
  } catch {
    // تجاهل أخطاء تشغيل الصوت
  }
}

/**
 * ينطق القيمة بالـTTS، أو يشغّل مقطعاً صوتياً جاهزاً لو كانت رابطاً (مثل أصول busuu).
 * يمنع تمرير الروابط إلى TTS الذي كان يقرأ الرابط حرفياً بأصوات وأرقام غريبة.
 */
export function speakOrPlay(value: string, rate = 0.92): void {
  const v = (value || '').trim();
  if (!v) return;
  if (/^https?:\/\//i.test(v)) playAudioUrl(v);
  else speakEnglish(v, rate);
}

function beep(freq: number, duration: number, type: OscillatorType = 'sine', gainVal = 0.08, delay = 0): void {
  const ctx = getCtx();
  if (!ctx) return;
  const out = getMasterGain();
  if (!out) return;
  try {
    if (ctx.state === 'suspended') void ctx.resume();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime + delay);
    gain.gain.setValueAtTime(gainVal, ctx.currentTime + delay);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + delay + duration);
    osc.connect(gain);
    gain.connect(out);
    osc.start(ctx.currentTime + delay);
    osc.stop(ctx.currentTime + delay + duration);
  } catch {
    // Ignore audio errors
  }
}

export function playTone(kind: 'ok' | 'bad' | 'win' | 'click' | 'msg', enabled = true): void {
  if (!enabled) return;
  if (kind === 'ok') {
    beep(523.25, 0.12, 'triangle', 0.09, 0);
    beep(659.25, 0.18, 'triangle', 0.09, 0.09);
  } else if (kind === 'bad') {
    beep(240, 0.16, 'sawtooth', 0.05, 0);
    beep(190, 0.22, 'sawtooth', 0.05, 0.12);
  } else if (kind === 'win') {
    beep(523.25, 0.12, 'triangle', 0.09, 0);
    beep(659.25, 0.12, 'triangle', 0.09, 0.1);
    beep(783.99, 0.14, 'triangle', 0.09, 0.2);
    beep(1046.5, 0.28, 'triangle', 0.1, 0.32);
  } else if (kind === 'msg') {
    beep(660, 0.08, 'sine', 0.05, 0);
  } else {
    beep(440, 0.04, 'sine', 0.03, 0);
  }
}
