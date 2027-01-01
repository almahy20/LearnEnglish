import { useEffect, useRef, useState } from 'react';
import { Bot, ChevronRight, Mic, MicOff, Send, Sparkles, Volume2 } from 'lucide-react';
import { useApp } from '@/context/AppContext';
import { askCoach, type CoachMsg } from '@/lib/coach';
import { speakEnglish } from '@/lib/audio';
import { getMasteredCount } from '@/lib/srs';

const STARTER_TOPICS = [
  'Let’s introduce ourselves!',
  'I want to order food at a café',
  'Tell me about daily routines',
  'Practice talking about travel',
  'Describe my weekend',
  'Talk about my job',
];

const OPENING: CoachMsg = {
  role: 'assistant',
  content:
    'Hi! I am your English coach. Tell me about your day, or pick a topic below to start practicing!',
};

/* ردود سريعة بتظهر بعد ما المحادثة تبدأ — بتخلي الجلسة تفاعلية ومكمّلة من غير كتابة */
const QUICK_REPLIES = [
  'Give me an example',
  'Correct my last sentence, please',
  'How do I say this in English?',
  'Make it harder',
  'Let’s talk about something else',
];

/* بنكشف الحروف العربية في إدخال المستخدم عشان ننبّهه بلطف إنه يجرّب بالإنجليزي */
const ARABIC_RE = /[\u0600-\u06FF]/;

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

/* رسالة المدرّب ممكن تحتوي سطر تصحيح بيبدأ بـ "Tip:" — بنعرضه في صندوق مميّز */
function MessageBody({ content }: { content: string }) {
  const lines = content.split('\n');
  return (
    <div className="whitespace-pre-wrap">
      {lines.map((line, i) => {
        const tip = /^\s*tip\s*:/i.test(line);
        if (!tip) return <span key={i}>{line}{i < lines.length - 1 ? '\n' : ''}</span>;
        return (
          <span
            key={i}
            className="mt-2 flex items-start gap-1.5 rounded-xl bg-[var(--amber-soft)] px-2.5 py-1.5 text-[12px] font-bold text-[var(--amber)]"
          >
            <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{line.replace(/^\s*tip\s*:/i, '').trim()}</span>
          </span>
        );
      })}
    </div>
  );
}

export function CoachScreen() {
  const { state, navigate, setImmersive } = useApp();
  const [messages, setMessages] = useState<CoachMsg[]>([OPENING]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recogRef = useRef<InstanceType<SpeechRecogCtor> | null>(null);

  /* صفحة المدرّب فول سكرين: نخفي الهيدر وشريط التنقّل السفلي ونحجز الشاشة كلها للدردشة */
  useEffect(() => {
    setImmersive(true);
    return () => {
      setImmersive(false);
      // أوقف المايك عند مغادرة الشاشة عشان مايفضلش بيسجّل في الخلفية
      try {
        recogRef.current?.stop();
      } catch {
        /* ignore */
      }
    };
  }, [setImmersive]);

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

  const exchangeCount = messages.filter((m) => m.role === 'user').length;
  const hasArabicInput = ARABIC_RE.test(input);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* شريط علوي فول سكرين — زر رجوع + حالة المدرّب */}
      <header className="flex shrink-0 items-center gap-3 border-b border-[var(--border)] bg-[var(--glass-strong)] px-4 py-3 backdrop-blur-xl">
        <button
          type="button"
          onClick={() => {
            setImmersive(false);
            navigate('home');
          }}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] transition-transform active:scale-95"
          aria-label="رجوع"
        >
          <ChevronRight className="h-5 w-5" />
        </button>

        <div className="hero-gradient relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-white ring-2 ring-white/25">
          <Bot className="h-5 w-5" />
          <span className="absolute -bottom-0.5 -left-0.5 h-3 w-3 rounded-full border-2 border-[var(--surface)] bg-[var(--mint)]" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-extrabold text-[var(--text)]">المدرّب الذكي</div>
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[var(--mint)]">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--mint)] opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--mint)]" />
            </span>
            متصل الآن · رد فوري بالتصحيح
          </div>
        </div>

        {exchangeCount > 0 && (
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-[11px] font-extrabold text-[var(--brand)]">
            <Sparkles className="h-3.5 w-3.5" />
            {exchangeCount}
          </span>
        )}
      </header>

      {/* منطقة الرسائل — بتاخد باقي الشاشة وبتسكرول لوحدها */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-3">
          {messages.map((m, idx) => {
            const isUser = m.role === 'user';
            return (
              <div key={idx} className={`animate-pop-out flex items-end gap-2 ${isUser ? 'justify-end' : 'justify-start'}`}>
                {!isUser && (
                  <div className="hero-gradient mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white">
                    <Bot className="h-4 w-4" />
                  </div>
                )}
                <div
                  className={`max-w-[86%] rounded-2xl px-4 py-3 text-sm font-semibold leading-relaxed ${
                    isUser
                      ? 'rounded-br-sm bg-[var(--brand)] text-white'
                      : 'rounded-bl-sm border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]'
                  }`}
                  dir="ltr"
                >
                  {isUser ? <div className="whitespace-pre-wrap">{m.content}</div> : <MessageBody content={m.content} />}
                  {!isUser && (
                    <button
                      type="button"
                      onClick={() => speakEnglish(m.content)}
                      className="mt-2 inline-flex items-center gap-1 rounded-lg bg-[var(--brand-soft)] px-2 py-0.5 text-[11px] font-bold text-[var(--brand)]"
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
            <div className="animate-pop-out flex items-end gap-2 justify-start">
              <div className="hero-gradient mb-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-white">
                <Bot className="h-4 w-4" />
              </div>
              <div className="flex items-center gap-1.5 rounded-2xl rounded-bl-sm border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5">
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
      </div>

      {/* شريط سفلي ثابت: مواضيع سريعة + الكتابة/الصوت */}
      <div
        className="shrink-0 border-t border-[var(--border)] bg-[var(--glass-strong)] px-4 pt-3 backdrop-blur-xl"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom) + 0.75rem)' }}
      >
        <div className="mx-auto w-full max-w-2xl">
          {error && (
            <div className="mb-2.5 rounded-xl bg-[var(--rose-soft)] px-4 py-2.5 text-xs font-bold text-[var(--rose)]">
              {error}
            </div>
          )}

          {hasArabicInput && (
            <div className="mb-2.5 flex items-center gap-1.5 rounded-xl bg-[var(--amber-soft)] px-3 py-2 text-[11px] font-bold text-[var(--amber)]">
              <Sparkles className="h-3.5 w-3.5 shrink-0" />
              <span>كتبت بالعربي — جرّب تكتبها بالإنجليزي، والمدرّب هيساعدك.</span>
            </div>
          )}

          <div className="mb-2.5 flex gap-2 overflow-x-auto pb-1" dir="ltr">
            {(messages.length <= 1 ? STARTER_TOPICS : QUICK_REPLIES).map((topic) => (
              <button
                key={topic}
                type="button"
                onClick={() => void send(topic)}
                className="btn-shine shrink-0 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3.5 py-1.5 font-latin text-xs font-bold text-[var(--text-muted)] transition-colors hover:border-[var(--brand)] hover:text-[var(--brand)]"
              >
                {topic}
              </button>
            ))}
          </div>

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
      </div>
    </div>
  );
}
