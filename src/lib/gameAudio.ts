import { getAudioContext, getMasterGain, isAudioEnabled, onSpeechDuck, resumeAudioContext } from '@/lib/audio';

/* ───────────────────────── محرّك صوت الألعاب (Web Audio) ─────────────────────────
   طبقة صوتية احترافية مُولَّدة بالكود بالكامل (بدون ملفات صوت):
   • موسيقى خلفية إجرائية مختلفة لكل لعبة (آرپيجيو + باص + إيقاع + وسادة/درون).
   • مؤثرات صوتية غنية: إجابة صح/غلط، كومبو، ضرب الزعيم، خسارة قلب، فوز/خسارة،
     ضحكة الزعيم الساخرة، نَفَس، وشوشة، وميض سحري.
   كل الصوت يمر من عقدة الإخراج الرئيسية فيحترم إعداد «الأصوات» في المنصة.
*/

export type SfxKind =
  | 'correct'
  | 'wrong'
  | 'combo'
  | 'hit'
  | 'heavyHit'
  | 'heartLost'
  | 'win'
  | 'lose'
  | 'laugh'
  | 'breathe'
  | 'whoosh'
  | 'click'
  | 'magic'
  | 'levelUp';

export type TrackKey =
  | 'pairs'
  | 'rain'
  | 'boss'
  | 'match'
  | 'missing'
  | 'gq'
  | 'listen'
  | 'ord'
  | 'ss'
  | 'sg';

function midi(m: number): number {
  return 440 * Math.pow(2, (m - 69) / 12);
}

interface NoteOptions {
  freq: number;
  t: number;
  dur: number;
  type?: OscillatorType;
  gain?: number;
  attack?: number;
  release?: number;
  cutoff?: number;
  detune?: number;
  dest: AudioNode;
}

function playNote(ctx: AudioContext, o: NoteOptions): void {
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(o.freq, o.t);
  if (o.detune) osc.detune.setValueAtTime(o.detune, o.t);

  const g = ctx.createGain();
  const peak = o.gain ?? 0.2;
  const atk = o.attack ?? 0.006;
  const rel = o.release ?? 0.12;
  const hold = Math.max(atk + 0.01, o.dur);
  g.gain.setValueAtTime(0.0001, o.t);
  g.gain.exponentialRampToValueAtTime(peak, o.t + atk);
  g.gain.setValueAtTime(peak, o.t + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, o.t + hold + rel);

  let tail: AudioNode = g;
  if (o.cutoff) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.cutoff;
    g.connect(f);
    tail = f;
  }
  osc.connect(g);
  tail.connect(o.dest);
  osc.start(o.t);
  osc.stop(o.t + hold + rel + 0.05);
}

let noiseBuf: AudioBuffer | null = null;
function getNoise(ctx: AudioContext): AudioBuffer {
  if (noiseBuf) return noiseBuf;
  const len = Math.floor(ctx.sampleRate * 1.2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  noiseBuf = buf;
  return buf;
}

function noiseHit(
  ctx: AudioContext,
  dest: AudioNode,
  o: { t: number; dur: number; gain?: number; filter?: BiquadFilterType; freq: number; q?: number }
): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = o.filter ?? 'bandpass';
  f.frequency.value = o.freq;
  f.Q.value = o.q ?? 0.9;
  const g = ctx.createGain();
  const peak = o.gain ?? 0.2;
  g.gain.setValueAtTime(peak, o.t);
  g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
  src.connect(f);
  f.connect(g);
  g.connect(dest);
  src.start(o.t);
  src.stop(o.t + o.dur + 0.02);
}

function drumKick(ctx: AudioContext, dest: AudioNode, t: number, gain = 0.32): void {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(150, t);
  osc.frequency.exponentialRampToValueAtTime(46, t + 0.13);
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
  osc.connect(g);
  g.connect(dest);
  osc.start(t);
  osc.stop(t + 0.22);
}

function drumSnare(ctx: AudioContext, dest: AudioNode, t: number): void {
  noiseHit(ctx, dest, { t, dur: 0.12, gain: 0.13, filter: 'highpass', freq: 1600 });
  playNote(ctx, { freq: 190, t, dur: 0.08, type: 'triangle', gain: 0.09, dest });
}

function drumHat(ctx: AudioContext, dest: AudioNode, t: number): void {
  noiseHit(ctx, dest, { t, dur: 0.04, gain: 0.05, filter: 'highpass', freq: 7600 });
}

/* ── طبقة الوسادة (Pad) الدرونية لنَفَس الزعيم ─────────────────────────────── */
function breathInto(ctx: AudioContext, dest: AudioNode, t: number, gain: number): void {
  const src = ctx.createBufferSource();
  src.buffer = getNoise(ctx);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(240, t);
  f.frequency.linearRampToValueAtTime(760, t + 0.6);
  f.frequency.linearRampToValueAtTime(220, t + 1.25);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.55);
  g.gain.linearRampToValueAtTime(0.0001, t + 1.3);
  src.connect(f);
  f.connect(g);
  g.connect(dest);
  src.start(t);
  src.stop(t + 1.35);
}

/* ── المؤثرات الصوتية ──────────────────────────────────────────────────────── */
export function sfx(kind: SfxKind): void {
  if (!isAudioEnabled()) return;
  const ctx = getAudioContext();
  const dest = getMasterGain();
  if (!ctx || !dest) return;
  if (ctx.state === 'suspended') void ctx.resume();
  const t = ctx.currentTime + 0.01;

  switch (kind) {
    case 'correct':
      playNote(ctx, { freq: midi(76), t, dur: 0.09, type: 'triangle', gain: 0.13, release: 0.1, dest });
      playNote(ctx, { freq: midi(81), t: t + 0.06, dur: 0.14, type: 'triangle', gain: 0.13, release: 0.13, dest });
      playNote(ctx, { freq: midi(88), t: t + 0.12, dur: 0.16, type: 'sine', gain: 0.07, release: 0.18, dest });
      break;
    case 'wrong':
      // نغمة هابطة ناعمة بدل النشاز الحاد — تنبيه واضح بدون إزعاج
      playNote(ctx, { freq: midi(57), t, dur: 0.12, type: 'triangle', gain: 0.1, cutoff: 1200, release: 0.09, dest });
      playNote(ctx, { freq: midi(53), t: t + 0.1, dur: 0.18, type: 'triangle', gain: 0.1, cutoff: 950, release: 0.13, dest });
      break;
    case 'combo': {
      const base = 76;
      [0, 4, 7, 12].forEach((s, i) =>
        playNote(ctx, { freq: midi(base + s), t: t + i * 0.05, dur: 0.09, type: 'triangle', gain: 0.08, cutoff: 3400, dest })
      );
      break;
    }
    case 'hit':
      noiseHit(ctx, dest, { t, dur: 0.14, gain: 0.26, filter: 'lowpass', freq: 1000, q: 0.7 });
      playNote(ctx, { freq: 120, t, dur: 0.12, type: 'sine', gain: 0.28, release: 0.1, dest });
      playNote(ctx, { freq: 62, t, dur: 0.18, type: 'sine', gain: 0.24, release: 0.14, dest });
      break;
    case 'heavyHit':
      noiseHit(ctx, dest, { t, dur: 0.28, gain: 0.34, filter: 'lowpass', freq: 700, q: 0.5 });
      playNote(ctx, { freq: 110, t, dur: 0.2, type: 'triangle', gain: 0.2, cutoff: 650, release: 0.2, dest });
      playNote(ctx, { freq: 50, t, dur: 0.5, type: 'sine', gain: 0.32, release: 0.4, dest });
      break;
    case 'heartLost':
      playNote(ctx, { freq: 200, t, dur: 0.18, type: 'sine', gain: 0.2, release: 0.16, dest });
      playNote(ctx, { freq: 132, t: t + 0.11, dur: 0.34, type: 'sine', gain: 0.22, release: 0.28, dest });
      break;
    case 'win': {
      const notes = [72, 76, 79, 84];
      notes.forEach((n, i) =>
        playNote(ctx, { freq: midi(n), t: t + i * 0.11, dur: i === notes.length - 1 ? 0.5 : 0.14, type: 'triangle', gain: 0.15, release: 0.3, dest })
      );
      [84, 88, 91].forEach((n, i) =>
        playNote(ctx, { freq: midi(n), t: t + 0.5 + i * 0.06, dur: 0.14, type: 'sine', gain: 0.09, release: 0.2, dest })
      );
      break;
    }
    case 'lose':
      [67, 63, 58].forEach((n, i) =>
        playNote(ctx, { freq: midi(n), t: t + i * 0.16, dur: 0.3, type: 'triangle', gain: 0.15, release: 0.3, dest })
      );
      playNote(ctx, { freq: midi(46), t: t + 0.5, dur: 0.7, type: 'sine', gain: 0.18, release: 0.5, dest });
      break;
    case 'laugh': {
      // ضحكة ساخرة أخفّ: سلسلة «ها» هابطة بنبرة أنعم وخاتمة قصيرة
      const base = [66, 62, 59, 55];
      base.forEach((n, i) => {
        const tt = t + i * 0.16;
        playNote(ctx, { freq: midi(n), t: tt, dur: 0.09, type: 'triangle', gain: 0.14, cutoff: 1500, release: 0.08, dest });
        playNote(ctx, { freq: midi(n - 12), t: tt, dur: 0.1, type: 'sine', gain: 0.08, cutoff: 700, release: 0.08, dest });
        noiseHit(ctx, dest, { t: tt, dur: 0.07, gain: 0.035, filter: 'bandpass', freq: 900, q: 2 });
      });
      playNote(ctx, { freq: midi(40), t: t + 0.78, dur: 0.4, type: 'triangle', gain: 0.16, cutoff: 500, release: 0.34, dest });
      break;
    }
    case 'breathe':
      breathInto(ctx, dest, t, 0.1);
      break;
    case 'whoosh':
      noiseHit(ctx, dest, { t, dur: 0.3, gain: 0.14, filter: 'bandpass', freq: 900, q: 0.8 });
      break;
    case 'click':
      playNote(ctx, { freq: 1400, t, dur: 0.03, type: 'sine', gain: 0.05, release: 0.03, dest });
      break;
    case 'magic':
      [84, 88, 91, 96].forEach((n, i) =>
        playNote(ctx, { freq: midi(n), t: t + i * 0.04, dur: 0.12, type: 'sine', gain: 0.07, release: 0.14, dest })
      );
      break;
    case 'levelUp':
      // ترقية المستوى: آرپيجيو صاعد لامع ومحفّز
      [72, 76, 79, 84, 88].forEach((n, i) =>
        playNote(ctx, { freq: midi(n), t: t + i * 0.07, dur: 0.16, type: 'triangle', gain: 0.14, release: 0.22, dest })
      );
      playNote(ctx, { freq: midi(91), t: t + 0.36, dur: 0.34, type: 'sine', gain: 0.11, release: 0.3, dest });
      break;
  }
}

/* ── الموسيقى الإجرائية لكل لعبة ───────────────────────────────────────────── */
interface TrackDef {
  bpm: number;
  chords: number[][];
  arpSteps: number[];
  arpWave: OscillatorType;
  bassWave: OscillatorType;
  kick: number[];
  snare: number[];
  hat: number[];
  padGain: number;
  drone?: number[];
  breath?: boolean;
}

const TRACKS: Record<TrackKey, TrackDef> = {
  pairs: {
    bpm: 112,
    chords: [
      [60, 64, 67],
      [65, 69, 72],
      [67, 71, 74],
      [69, 72, 76],
    ],
    arpSteps: [0, 1, 2, 1, 0, 2, 1, 2, 0, 1, 2, 1, 2, 1, 0, 1],
    arpWave: 'triangle',
    bassWave: 'sine',
    kick: [0, 8],
    snare: [4, 12],
    hat: [2, 6, 10, 14],
    padGain: 0.045,
  },
  rain: {
    bpm: 100,
    chords: [
      [57, 60, 64],
      [55, 59, 62],
      [53, 57, 60],
      [55, 59, 62],
    ],
    arpSteps: [2, 1, 0, 1, 2, 1, 0, 2, 2, 1, 0, 1, 1, 0, 1, 2],
    arpWave: 'sine',
    bassWave: 'sine',
    kick: [0],
    snare: [],
    hat: [2, 6, 10, 14],
    padGain: 0.07,
  },
  boss: {
    bpm: 96,
    chords: [
      [50, 53, 57],
      [48, 52, 55],
      [50, 53, 57],
      [46, 50, 53],
    ],
    arpSteps: [0, -1, 1, -1, 2, -1, 1, -1, 0, -1, 2, -1, 1, -1, 0, -1],
    arpWave: 'triangle',
    bassWave: 'triangle',
    kick: [0, 6, 8, 14],
    snare: [4, 12],
    hat: [2, 10],
    padGain: 0.04,
    drone: [38, 41],
    breath: true,
  },
  match: {
    bpm: 120,
    chords: [
      [60, 64, 67],
      [62, 65, 69],
      [64, 67, 71],
      [65, 69, 72],
    ],
    arpSteps: [0, 2, 1, 2, 0, 2, 1, 2, 0, 2, 1, 2, 1, 2, 0, 2],
    arpWave: 'triangle',
    bassWave: 'triangle',
    kick: [0, 4, 8, 12],
    snare: [4, 12],
    hat: [2, 6, 10, 14],
    padGain: 0.035,
  },
  missing: {
    bpm: 108,
    chords: [
      [53, 57, 60],
      [55, 58, 62],
      [57, 60, 64],
      [55, 58, 62],
    ],
    arpSteps: [0, 1, 2, 1, 0, 1, 2, 1, 2, 1, 0, 1, 0, 1, 2, 1],
    arpWave: 'square',
    bassWave: 'sine',
    kick: [0, 8],
    snare: [4, 12],
    hat: [2, 6, 10, 14],
    padGain: 0.035,
  },
  gq: {
    bpm: 84,
    chords: [
      [52, 55, 59],
      [53, 57, 60],
      [48, 52, 55],
      [50, 53, 57],
    ],
    arpSteps: [0, -1, -1, 1, -1, -1, 2, -1, 0, -1, 1, -1, 2, -1, -1, -1],
    arpWave: 'sine',
    bassWave: 'sine',
    kick: [0],
    snare: [],
    hat: [8],
    padGain: 0.08,
  },
  listen: {
    bpm: 92,
    chords: [
      [55, 59, 62],
      [57, 60, 64],
      [59, 62, 66],
      [57, 60, 64],
    ],
    arpSteps: [0, 1, 2, 1, 2, 1, 0, 1, 0, 1, 2, 1, 2, 1, 0, 2],
    arpWave: 'sine',
    bassWave: 'sine',
    kick: [0, 8],
    snare: [],
    hat: [2, 6, 10, 14],
    padGain: 0.08,
  },
  ord: {
    bpm: 104,
    chords: [
      [57, 60, 64],
      [59, 62, 66],
      [60, 64, 67],
      [59, 62, 66],
    ],
    arpSteps: [0, 1, 2, 3, 0, 1, 2, 3, 2, 1, 0, 1, 3, 2, 1, 0],
    arpWave: 'triangle',
    bassWave: 'triangle',
    kick: [0, 4, 8, 12],
    snare: [4, 12],
    hat: [2, 6, 10, 14],
    padGain: 0.03,
  },
  ss: {
    bpm: 98,
    chords: [
      [56, 60, 63],
      [58, 61, 65],
      [56, 60, 63],
      [54, 57, 61],
    ],
    arpSteps: [0, -1, 1, -1, 2, -1, 1, -1, 0, -1, 2, -1, 1, -1, 0, -1],
    arpWave: 'triangle',
    bassWave: 'sine',
    kick: [0, 8],
    snare: [12],
    hat: [4, 12],
    padGain: 0.06,
  },
  sg: {
    bpm: 100,
    chords: [
      [62, 65, 69],
      [60, 64, 67],
      [58, 62, 65],
      [60, 64, 67],
    ],
    arpSteps: [0, 1, 2, 1, 0, 1, 2, 1, 2, 1, 0, 1, 0, 1, 2, 1],
    arpWave: 'triangle',
    bassWave: 'sine',
    kick: [0, 8],
    snare: [4, 12],
    hat: [2, 6, 10, 14],
    padGain: 0.05,
  },
};

let musicGain: GainNode | null = null;
let musicTimer: number | null = null;
let currentTrack: TrackKey | null = null;
let stepIdx = 0;

// مستوى موسيقى الخلفية الثابت، ومستواه وقت النطق (خفض شبه كامل)
const MUSIC_VOLUME = 0.5;
const DUCK_VOLUME = 0.02;
let musicDucked = false;

function ensureMusicGain(ctx: AudioContext): GainNode | null {
  const out = getMasterGain();
  if (!out) return null;
  if (!musicGain) {
    musicGain = ctx.createGain();
    musicGain.gain.value = 0.0001;
    musicGain.connect(out);
  }
  return musicGain;
}

/** يخفض الموسيقى بالكامل وقت صوت السؤال، ويرجّعها لما الصوت ينتهي. */
export function duckMusic(active: boolean): void {
  musicDucked = active;
  const ctx = getAudioContext();
  if (!musicGain || !ctx) return;
  const target = active ? DUCK_VOLUME : MUSIC_VOLUME;
  const now = ctx.currentTime;
  musicGain.gain.cancelScheduledValues(now);
  musicGain.gain.setValueAtTime(Math.max(0.0001, musicGain.gain.value), now);
  musicGain.gain.exponentialRampToValueAtTime(target, now + (active ? 0.1 : 0.4));
}

function tick(): void {
  const ctx = getAudioContext();
  if (!ctx || ctx.state === 'closed' || !currentTrack || !musicGain || !isAudioEnabled()) return;
  const track = TRACKS[currentTrack];
  const stepDur = 30 / track.bpm;
  const t = ctx.currentTime + 0.04;
  const step = stepIdx % 16;
  const chord = track.chords[Math.floor(step / 4) % track.chords.length];
  const dest = musicGain;

  // آرپيجيو
  const a = track.arpSteps[step];
  if (a >= 0) {
    playNote(ctx, { freq: midi(chord[a % chord.length] + 12), t, dur: stepDur * 1.4, type: track.arpWave, gain: 0.07, release: 0.14, cutoff: 2400, dest });
  }
  // باص
  if (step % 4 === 0) {
    playNote(ctx, { freq: midi(chord[0] - 24), t, dur: stepDur * 3.4, type: track.bassWave, gain: 0.13, release: 0.22, cutoff: 620, dest });
  }
  // وسادة
  if (step % 4 === 0 && track.padGain > 0) {
    for (const n of chord) {
      playNote(ctx, { freq: midi(n - 12), t, dur: stepDur * 4.2, type: 'sawtooth', gain: track.padGain, attack: 0.35, release: 0.6, cutoff: 1100, dest });
    }
  }
  // درون (الزعيم)
  if (track.drone && step === 0) {
    for (const n of track.drone) {
      playNote(ctx, { freq: midi(n), t, dur: stepDur * 17, type: 'triangle', gain: 0.035, attack: 0.9, release: 1.4, cutoff: 300, dest });
    }
  }
  // نَفَس الزعيم
  if (track.breath && step === 0) breathInto(ctx, dest, t, 0.035);

  // إيقاع
  if (track.kick.includes(step)) drumKick(ctx, dest, t);
  if (track.snare.includes(step)) drumSnare(ctx, dest, t);
  if (track.hat.includes(step)) drumHat(ctx, dest, t);

  stepIdx += 1;
}

/** يبدأ موسيقى لعبة معيّنة (يتجاهل الطلب لو نفس اللعبة شغّالة). */
export function startMusic(track: TrackKey): void {
  if (currentTrack === track && musicTimer != null) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  resumeAudioContext();
  stopMusic(true);
  const gain = ensureMusicGain(ctx);
  if (!gain) return;

  currentTrack = track;
  stepIdx = 0;
  const stepDur = 30 / TRACKS[track].bpm;
  gain.gain.cancelScheduledValues(ctx.currentTime);
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(musicDucked ? DUCK_VOLUME : MUSIC_VOLUME, ctx.currentTime + 0.6);

  tick();
  musicTimer = window.setInterval(tick, stepDur * 1000);
}

/** يوقف الموسيقى الحالية (مع تلاشٍ هادئ إلا لو فوري). */
export function stopMusic(immediate = false): void {
  if (musicTimer != null) {
    window.clearInterval(musicTimer);
    musicTimer = null;
  }
  currentTrack = null;
  const ctx = getAudioContext();
  if (musicGain && ctx) {
    const g = musicGain;
    g.gain.cancelScheduledValues(ctx.currentTime);
    if (immediate) {
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
    } else {
      g.gain.setValueAtTime(g.gain.value, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    }
  }
}

export function isMusicPlaying(): boolean {
  return musicTimer != null;
}

// اربط خفض الموسيقى تلقائياً مع نطق الأسئلة (speakEnglish) في كل المنصة
onSpeechDuck((active) => duckMusic(active));
