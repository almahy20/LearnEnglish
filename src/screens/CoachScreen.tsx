import { useEffect, useRef, useState } from 'react';
import { Bot, Mic, MicOff, Send, Volume2 } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { askCoach, type CoachMsg } from '@/lib/coach';
import { speakEnglish } from '@/lib/audio';
import { getMasteredCount } from '@/lib/srs';
import { PageHeader } from '@/components/ui/PageHeader';

const STARTER_TOPICS = [
  'Let’s introduce ourselves!',
  'I want to order food at a café',
  'Tell me about daily routines',
  'Practice talking about travel',
];

type SpeechRecogCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
};

export function CoachScreen() {
  const { state } = useApp();
  const [messages, setMessages] = useState<CoachMsg[]>([
    {
      role: 'assistant',
      content: 'Hi! I am your English coach. Tell me about your day, or pick a topic below to start practicing!',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recogRef = useRef<InstanceType<SpeechRecogCtor> | null>(null);

  const hasSpeechRecog =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: SpeechRecogCtor; webkitSpeechRecognition?: SpeechRecogCtor })
        .SpeechRecognition ||
        (window as unknown as { SpeechRecognition?: SpeechRecogCtor; webkitSpeechRecognition?: SpeechRecogCtor })
          .webkitSpeechRecognition
    );

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  function toggleVoice() {
    if (listening) {
      recogRef.current?.stop();
      setListening(false);
      return;
    }
    const w = window as unknown as { SpeechRecognition?: SpeechRecogCtor; webkitSpeechRecognition?: SpeechRecogCtor };
    const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!Ctor) return;
    const recog = new Ctor();
    recog.lang = 'en-US';
    recog.interimResults = false;
    recog.maxAlternatives = 1;
    recog.onresult = (e) => {
      const spoken = e.results?.[0]?.[0]?.transcript || '';
      if (spoken) setInput((prev) => (prev ? `${prev} ${spoken}` : spoken));
    };
    recog.onerror = () => setListening(false);
    recog.onend = () => setListening(false);
    recogRef.current = recog;
    setListening(true);
    recog.start();
  }

  async function send(text: string) {
    const clean = text.trim();
    if (!clean || sending) return;
    setError('');
    setInput('');

    const next: CoachMsg[] = [...messages, { role: 'user', content: clean }];
    setMessages(next);
    setSending(true);

    const mastered = getMasteredCount(state);
    const context = `Mastered words: ${mastered}, Streak: ${state.streak} days.`;
    const res = await askCoach(next, context);
    setSending(false);

    if (res.ok && res.reply) {
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply! }]);
    } else {
      setError(res.error || 'تعذّر الوصول للمدرّب.');
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <PageHeader
        title="المدرّب الذكي"
        subtitle="محادثة إنجليزي طبيعية بالكتابة أو الصوت بتصحيح فوري زي مدرّس حقيقي"
        eyebrow="المحادثة الذكية"
        icon={Bot}
      />

      <div className="flex flex-wrap gap-2" dir="ltr">
        {STARTER_TOPICS.map((topic) => (
          <button
            key={topic}
            type="button"
            onClick={() => void send(topic)}
            className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-latin text-xs font-bold text-[var(--text-muted)] hover:border-[var(--brand)] hover:text-[var(--brand)]"
          >
            {topic}
          </button>
        ))}
      </div>

      {/* English-only chat — NO forced Arabic translation & NO "مش فاهم" button */}
      <div className="card-le flex max-h-[55vh] min-h-[340px] flex-col gap-3 overflow-y-auto p-4">
        {messages.map((m, idx) => {
          const isUser = m.role === 'user';
          return (
            <div key={idx} className={`animate-pop-out flex ${isUser ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm font-semibold leading-relaxed ${
                  isUser
                    ? 'rounded-br-sm bg-[var(--brand)] text-white'
                    : 'rounded-bl-sm bg-[var(--surface-2)] text-[var(--text)]'
                }`}
                dir="ltr"
              >
                <div className="whitespace-pre-wrap">{m.content}</div>
                {!isUser && (
                  <button
                    type="button"
                    onClick={() => speakEnglish(m.content)}
                    className="mt-2 inline-flex items-center gap-1 rounded-lg bg-[var(--surface)] px-2 py-0.5 text-[11px] font-bold text-[var(--brand)]"
                  >
                    <Volume2 className="h-3.5 w-3.5" />
                    <span>Listen</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}

        {sending && (
          <div className="animate-pop-out flex justify-start">
            <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-sm bg-[var(--surface-2)] px-4 py-3.5">
              <span className="typing-dot h-2 w-2 rounded-full bg-[var(--text-subtle)]" />
              <span
                className="typing-dot h-2 w-2 rounded-full bg-[var(--text-subtle)]"
                style={{ animationDelay: '0.15s' }}
              />
              <span
                className="typing-dot h-2 w-2 rounded-full bg-[var(--text-subtle)]"
                style={{ animationDelay: '0.3s' }}
              />
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {error && (
        <div className="rounded-xl bg-[var(--rose-soft)] px-4 py-2.5 text-xs font-bold text-[var(--rose)]">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
        className="flex items-center gap-2"
      >
        {hasSpeechRecog && (
          <button
            type="button"
            onClick={toggleVoice}
            className={`flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-2xl border transition-colors ${
              listening
                ? 'border-[var(--rose)] bg-[var(--rose)] text-white animate-pulse'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--brand)]'
            }`}
            aria-label={listening ? 'إيقاف التسجيل' : 'تحدث بالمايك'}
            title={listening ? 'إيقاف التسجيل' : 'تحدث بالإنجليزية'}
          >
            {listening ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
          </button>
        )}
        <input
          type="text"
          dir="ltr"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={listening ? 'Listening...' : 'Write or speak in English...'}
          className="flex-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 font-latin text-sm font-semibold text-[var(--text)] outline-none focus:border-[var(--brand)]"
        />
        <button
          type="submit"
          disabled={sending || !input.trim()}
          className="btn-brand btn-shine flex h-[50px] w-[50px] shrink-0 items-center justify-center rounded-2xl"
          aria-label="إرسال"
        >
          <Send className="h-5 w-5" />
        </button>
      </form>
    </div>
  );
}
