import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

interface SpeechAlt {
  transcript?: string;
}

interface SpeechResultItem extends ArrayLike<SpeechAlt> {
  isFinal?: boolean;
}

interface SpeechResultEvent {
  results?: ArrayLike<SpeechResultItem>;
}

type SpeechRecogCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function getCtor(): SpeechRecogCtor | undefined {
  if (typeof window === 'undefined') return undefined;
  const w = window as unknown as { SpeechRecognition?: SpeechRecogCtor; webkitSpeechRecognition?: SpeechRecogCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition;
}

/**
 * هل المتصفّح بيدعم التعرّف على الكلام؟
 * تُستخدم لعرض بديل واضح للمستخدم بدل ما يختفي الزر من غير تفسير.
 */
export function isSpeechRecognizerSupported(): boolean {
  return Boolean(getCtor());
}

export interface MicButtonProps {
  /** يُنادى بالنص النهائي اللي اتعرّف عليه من صوت المستخدم */
  onTranscript?: (text: string) => void;
  /** يُنادى بالنص المباشر (نهائي + مؤقّت) أثناء الكلام — للتظليل الفوري */
  onPartial?: (text: string) => void;
  /** يُنادى لحظة بدء التسجيل (يُستخدم لحساب زمن المحاولة) */
  onStart?: () => void;
  /** يُنادى عند انتهاء التسجيل لأي سبب (نتيجة/خطأ/إيقاف) */
  onEnd?: () => void;
  lang?: string;
  /** تسجيل متواصل بدون توقّف تلقائي عند السكوت */
  continuous?: boolean;
  /** إرجاع النتائج المؤقتة أثناء الكلام لعرضها فوراً */
  interim?: boolean;
  className?: string;
  label?: string;
  /** شكل الزر: مربع صغير (الافتراضي) أو دائري كبير بارز لشاشات التدريب */
  variant?: 'chip' | 'hero';
}

/**
 * زر مايك بيسجّل إجابة المستخدم صوتياً (Speech-to-Text) ويرجّع النص المكتوب.
 * لو المتصفح مش بيدعم التعرّف على الكلام، الزر يختفي تلقائياً.
 */
export function MicButton({
  onTranscript,
  onPartial,
  onStart,
  onEnd,
  lang = 'en-US',
  continuous = false,
  interim = false,
  className = '',
  label = 'اتكلم بالمايك',
  variant = 'chip',
}: MicButtonProps) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(false);
  const recogRef = useRef<InstanceType<SpeechRecogCtor> | null>(null);
  const endedRef = useRef(true);

  useEffect(() => {
    setSupported(Boolean(getCtor()));
    return () => {
      try {
        recogRef.current?.stop();
      } catch {
        /* ignore */
      }
    };
  }, []);

  // نضمن نداء onEnd مرة واحدة بس لكل محاولة
  const finish = useCallback(() => {
    if (endedRef.current) return;
    endedRef.current = true;
    onEnd?.();
  }, [onEnd]);

  const stop = useCallback(() => {
    try {
      recogRef.current?.stop();
    } catch {
      /* ignore */
    }
    setListening(false);
    finish();
  }, [finish]);

  const toggle = useCallback(() => {
    if (listening) {
      stop();
      return;
    }
    const Ctor = getCtor();
    if (!Ctor) return;
    try {
      recogRef.current?.stop();
    } catch {
      /* ignore */
    }
    const recog = new Ctor();
    recog.lang = lang;
    recog.interimResults = interim;
    recog.maxAlternatives = 1;
    recog.continuous = continuous;
    recog.onresult = (e) => {
      const list = e.results;
      if (!list || !list.length) return;
      let finalText = '';
      let interimText = '';
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        const t = (item && item[0] && item[0].transcript) || '';
        if (!t) continue;
        if (item.isFinal) finalText += `${t} `;
        else interimText += `${t} `;
      }
      const combined = (finalText + interimText).trim();
      if (combined) onPartial?.(combined);
      const fin = finalText.trim();
      if (fin) onTranscript?.(fin);
    };
    recog.onerror = () => {
      setListening(false);
      finish();
    };
    recog.onend = () => {
      setListening(false);
      finish();
    };
    recogRef.current = recog;
    endedRef.current = false;
    setListening(true);
    onStart?.();
    try {
      recog.start();
    } catch {
      setListening(false);
      finish();
    }
  }, [listening, lang, continuous, interim, onTranscript, onPartial, onStart, stop, finish]);

  if (!supported) return null;

  if (variant === 'hero') {
    return (
      <button
        type="button"
        onClick={toggle}
        aria-label={label}
        title={listening ? 'بسمعك... اضغط للتوقف' : 'اضغط وابدأ التظليل'}
        className={`relative flex h-[78px] w-[78px] shrink-0 items-center justify-center rounded-full text-white shadow-[var(--shadow-glow)] transition-transform duration-200 active:scale-95 ${className}`}
      >
        {/* هالة نابضة أثناء التسجيل */}
        {listening && (
          <>
            <span className="absolute inset-0 animate-ping rounded-full bg-[var(--rose)]/35" />
            <span className="absolute -inset-2.5 rounded-full border-2 border-[var(--rose)]/25" />
          </>
        )}
        <span
          className={`absolute inset-0 rounded-full transition-colors ${
            listening ? 'bg-[var(--rose)]' : 'hero-gradient'
          }`}
        />
        <span className="absolute inset-[3px] rounded-full bg-white/10 ring-1 ring-inset ring-white/25" />
        {listening ? <MicOff className="relative h-7 w-7" /> : <Mic className="relative h-7 w-7" />}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={listening ? 'بسمعك... اضغط للتوقف' : 'اتكلم وإجابتك هتتكتب لوحدها'}
      className={`flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-xl border transition-all ${
        listening
          ? 'animate-pulse border-[var(--rose)] bg-[var(--rose-soft)] text-[var(--rose)]'
          : 'border-[var(--border)] bg-[var(--surface-soft)] text-[var(--brand)]'
      } ${className}`}
    >
      {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
    </button>
  );
}
