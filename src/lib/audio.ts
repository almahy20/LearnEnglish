let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let audioEnabled = true;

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


export function speakEnglish(text: string, rate = 0.92): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'en-US';
    utter.rate = rate;
    const voices = window.speechSynthesis.getVoices();
    const enVoice =
      voices.find((v) => v.lang.startsWith('en-US')) ||
      voices.find((v) => v.lang.startsWith('en'));
    if (enVoice) utter.voice = enVoice;

    // اخفض موسيقى الخلفية بالكامل أثناء النطق، وارجعها بعد انتهاء الصوت
    if (duckTimer != null) window.clearTimeout(duckTimer);
    emitSpeechDuck(true);
    const unduck = () => {
      if (duckTimer != null) window.clearTimeout(duckTimer);
      duckTimer = null;
      emitSpeechDuck(false);
    };
    utter.onend = unduck;
    utter.onerror = unduck;
    // احتياط: لو المتصفح ما رجّعش حدث الانتهاء
    duckTimer = window.setTimeout(unduck, Math.min(8000, Math.max(700, text.length * 78 + 350)));

    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech errors on unsupported browsers
  }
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
