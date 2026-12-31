import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff } from 'lucide-react';

type SpeechRecogCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((e: { results?: Array<Array<{ transcript?: string }>> }) => void) | null;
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

export interface MicButtonProps {
  /** يُنادى بالنص اللي اتعرّف عليه من صوت المستخدم */
  onTranscript: (text: string) => void;
  lang?: string;
  className?: string;
  label?: string;
}

/**
 * زر مايك بيسجّل إجابة المستخدم صوتياً (Speech-to-Text) ويرجّع النص المكتوب.
 * لو المتصفح مش بيدعم التعرّف على الكلام، الزر يختفي تلقائياً.
 */
export function MicButton({ onTranscript, lang = 'en-US', className = '', label = 'اتكلم بالمايك' }: MicButtonProps) {
  const [listening, setListening] = useState(false);
  const [supported, setSupported] = useState(false);
  const recogRef = useRef<InstanceType<SpeechRecogCtor> | null>(null);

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

  const stop = useCallback(() => {
    try {
      recogRef.current?.stop();
    } catch {
      /* ignore */
    }
    setListening(false);
  }, []);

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
    recog.interimResults = false;
    recog.maxAlternatives = 1;
    recog.continuous = false;
    recog.onresult = (e) => {
      const spoken = e.results?.[0]?.[0]?.transcript || '';
      if (spoken.trim()) onTranscript(spoken.trim());
    };
    recog.onerror = () => setListening(false);
    recog.onend = () => setListening(false);
    recogRef.current = recog;
    setListening(true);
    try {
      recog.start();
    } catch {
      setListening(false);
    }
  }, [listening, lang, onTranscript, stop]);

  if (!supported) return null;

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
