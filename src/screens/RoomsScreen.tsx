import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  ChevronLeft,
  Clock,
  Copy,
  Crown,
  DoorOpen,
  Flame,
  Lock,
  MessageSquare,
  Play,
  Plus,
  Search,
  Send,
  Swords,
  Timer,
  Trash2,
  Trophy,
  Users,
  Volume2,
  X,
  Zap,
} from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useApp } from '@/context/AppContext';
import { PodiumCharacters } from '@/components/ui/PodiumCharacters';
import { loadBookLessons, loadReadingQuestions, loadTitles, loadUnitContent } from '@/lib/dataLoader';
import {
  buildMultiSkillSessionQuestions,
  inspectAvailableSkills,
  listSelectableLessons,
} from '@/lib/cumulativeQuiz';
import { supabase } from '@/lib/supabase';
import { getCached, setCached } from '@/lib/storage';
import { playTone, speakEnglish } from '@/lib/audio';
import { toArabicDigits } from '@/lib/srs';
import { PageHeader, SectionTitle } from '@/components/ui/PageHeader';
import {
  beginRoomSession,
  checkCanCreateRoom,
  createRoom,
  deleteRoom,
  fetchMyRooms,
  fetchRoomSnapshot,
  joinRoomByCode,
  scheduleRoomSession,
  sendRoomMessage,
  submitMissedSessionCatchup,
  submitSessionAnswer,
  toggleSessionReady,
} from '@/lib/rooms';
import type { BookLesson, ReadingQuestion, Room, RoomMember, RoomMessage, RoomQuiz, WorkMode } from '@/types';

type RoomTab = 'chat' | 'quiz' | 'rank';

const BOOK_COURSE_FILTERS = [
  { key: 'all', label: 'الكل' },
  { key: 'zero', label: 'من الصفر' },
  { key: 'reading', label: 'القراءة' },
  { key: 'grammar', label: 'القواعد' },
  { key: 'writing', label: 'الكتابة' },
  { key: 'talk', label: 'المحادثة' },
  { key: 'phonics', label: 'الصوتيات' },
];

const TURN_SECONDS = 15;

type RoomSnapshot = Awaited<ReturnType<typeof fetchRoomSnapshot>>;

function RoomCardSkeleton() {
  return (
    <div className="card-le flex items-center justify-between gap-3 p-4">
      <div className="w-full space-y-2">
        <div className="h-4 w-1/2 animate-pulse rounded-md bg-[var(--surface-2)]" />
        <div className="h-3 w-3/4 animate-pulse rounded-md bg-[var(--surface-2)]" />
        <div className="h-5 w-20 animate-pulse rounded-md bg-[var(--surface-2)]" />
      </div>
      <div className="h-5 w-5 shrink-0 animate-pulse rounded bg-[var(--surface-2)]" />
    </div>
  );
}

function ChatSkeleton() {
  return (
    <div className="flex flex-col gap-2.5">
      {[0, 1, 2].map((i) => (
        <div key={i} className={`flex ${i % 2 === 0 ? 'justify-start' : 'justify-end'}`}>
          <div
            className="h-14 animate-pulse rounded-2xl bg-[var(--surface-2)]"
            style={{ width: i % 2 === 0 ? '62%' : '48%' }}
          />
        </div>
      ))}
    </div>
  );
}

function PodiumSkeleton() {
  return (
    <div className="card-le flex items-end justify-center gap-4 p-4">
      <div className="h-20 w-16 animate-pulse rounded-2xl bg-[var(--surface-2)]" />
      <div className="h-28 w-20 animate-pulse rounded-2xl bg-[var(--surface-2)]" />
      <div className="h-20 w-16 animate-pulse rounded-2xl bg-[var(--surface-2)]" />
    </div>
  );
}

/** عنوان خطوة مرقّم داخل منشئ الجلسة */
function StepHead({ n, title }: { n: number; title: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--brand)] text-[10px] font-extrabold text-white">
        {toArabicDigits(n)}
      </span>
      <span className="text-xs font-extrabold text-[var(--text)]">{title}</span>
    </div>
  );
}

export function RoomsScreen() {
  const { user, state, words: platformWords, units, showFeedback } = useApp();
  const canCreateCacheKey = user?.id ? `le.canCreate.v1:${user.id}` : '';
  const [rooms, setRooms] = useState<Room[]>([]);
  // نبدأ من القيمة المخزّنة محلياً لمنع وميض «مقفول/متاح» عند كل فتح للصفحة
  const [canCreate, setCanCreate] = useState<boolean>(() => {
    try {
      return canCreateCacheKey ? localStorage.getItem(canCreateCacheKey) === '1' : false;
    } catch {
      return false;
    }
  });
  const [creatorChecked, setCreatorChecked] = useState(false);
  const [migrationMissing, setMigrationMissing] = useState(false);
  const [loading, setLoading] = useState(true);

  const [joinCode, setJoinCode] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [activeRoom, setActiveRoom] = useState<Room | null>(null);
  const [roomTab, setRoomTab] = useState<RoomTab>('chat');
  const [members, setMembers] = useState<RoomMember[]>([]);
  const [messages, setMessages] = useState<RoomMessage[]>([]);
  const [roomReady, setRoomReady] = useState(false);
  const [activeQuiz, setActiveQuiz] = useState<RoomQuiz | null>(null);
  const [finishedQuizzes, setFinishedQuizzes] = useState<RoomQuiz[]>([]);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [msgInput, setMsgInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState(false);

  // Loaded real datasets for dynamic skill & lesson inspection
  const [bookLessons, setBookLessons] = useState<Record<string, BookLesson>>({});
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [readingQs, setReadingQs] = useState<Record<string, ReadingQuestion[]>>({});
  const [unitContent, setUnitContent] = useState<Record<string, Record<string, unknown>>>({});

  // Multi-Select Daily Session Builder (OWNER ONLY!)
  const [showScheduler, setShowScheduler] = useState(false);
  const [schedSource, setSchedSource] = useState<WorkMode>(state.workMode);
  const [lessonFilterCourse, setLessonFilterCourse] = useState<string>('all');
  const [selectedLessons, setSelectedLessons] = useState<string[]>([]);
  const [selectedSkills, setSelectedSkills] = useState<string[]>([]);
  const [schedCount, setSchedCount] = useState<number>(10);
  const [schedTime, setSchedTime] = useState<string>(() => {
    const d = new Date(Date.now() + 20 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [schedTitle, setSchedTitle] = useState('');
  const [lessonQuery, setLessonQuery] = useState('');

  // Live 15-second turn timer
  const [timeLeft, setTimeLeft] = useState(TURN_SECONDS);

  // Absentee Missed-Session Catch-Up (EXACT same questions, Option A: 7 pts/correct max)
  const [catchupSession, setCatchupSession] = useState<RoomQuiz | null>(null);
  const [catchupIdx, setCatchupIdx] = useState(0);
  const [catchupCorrect, setCatchupCorrect] = useState(0);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  const isRoomOwner = Boolean(activeRoom && user?.id && activeRoom.created_by === user.id);

  useEffect(() => {
    if (!user?.id) return;
    let mounted = true;
    const cacheKey = `le.rooms.v1:${user.id}`;
    // اعرض النسخة المحفوظة فوراً من غير انتظار السيرفر
    void getCached<Room[]>(cacheKey).then((cached) => {
      if (mounted && cached && cached.length > 0) {
        setRooms(cached);
        setLoading(false);
      }
    });
    Promise.all([fetchMyRooms(user.id), checkCanCreateRoom()])
      .then(([res, creator]) => {
        if (!mounted) return;
        setRooms(res.rooms);
        setMigrationMissing(Boolean(res.migrationMissing));
        setCanCreate(creator);
        setCreatorChecked(true);
        try {
          if (canCreateCacheKey) localStorage.setItem(canCreateCacheKey, creator ? '1' : '0');
        } catch {
          /* تجاهل */
        }
        if (!res.migrationMissing) void setCached(cacheKey, res.rooms);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [user?.id]);

  // Load real datasets when entering a room
  useEffect(() => {
    if (!activeRoom) return;
    void Promise.all([loadBookLessons(), loadTitles(), loadReadingQuestions(), loadUnitContent()]).then(
      ([bl, ti, rq, uc]) => {
        setBookLessons(bl);
        setTitles(ti);
        setReadingQs(rq);
        setUnitContent(uc);
      }
    );
  }, [activeRoom]);

  // Reset lesson/skill selections when source changes
  useEffect(() => {
    setSelectedLessons([]);
    setSelectedSkills([]);
    setLessonFilterCourse('all');
    setLessonQuery('');
  }, [schedSource]);

  // Scoped Realtime Subscription
  useEffect(() => {
    if (!activeRoom || !user?.id) return;
    let mounted = true;

    const snapKey = `le.room-snap.v1:${activeRoom.id}`;
    setRoomReady(false);
    const applySnap = (snap: RoomSnapshot) => {
      if (!mounted) return;
      setMembers(snap.members);
      setMessages(snap.messages);
      setActiveQuiz(snap.activeQuiz);
      setFinishedQuizzes(snap.finishedQuizzes);
      setRoomReady(true);
    };
    // اعرض اللقطة المحفوظة فوراً — الغرفة تفتح من غير انتظار
    void getCached<RoomSnapshot>(snapKey).then((cached) => {
      if (cached) applySnap(cached);
    });
    const hydrate = async () => {
      const snap = await fetchRoomSnapshot(activeRoom.id);
      applySnap(snap);
      void setCached(snapKey, snap);
    };
    void hydrate();

    const ch = supabase.channel(`room:${activeRoom.id}`, {
      config: { presence: { key: user.id } },
    });

    ch.on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'room_messages', filter: `room_id=eq.${activeRoom.id}` },
      (payload) => {
        const nextMsg = payload.new as RoomMessage;
        setMessages((prev) => (prev.some((m) => m.id === nextMsg.id) ? prev : [...prev, nextMsg]));
        if (nextMsg.user_id !== user.id) playTone('msg', state.soundEnabled);
      }
    )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_quizzes', filter: `room_id=eq.${activeRoom.id}` },
        () => {
          void hydrate();
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'room_members', filter: `room_id=eq.${activeRoom.id}` },
        () => {
          void fetchRoomSnapshot(activeRoom.id).then((s) => {
            if (mounted) setMembers(s.members);
          });
        }
      )
      .on('broadcast', { event: 'typing' }, ({ payload }) => {
        const data = payload as { userId?: string; name?: string };
        if (data?.userId && data.userId !== user.id) {
          setTypingUser(data.name || 'صديق');
          if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
          typingTimerRef.current = window.setTimeout(() => setTypingUser(null), 2200);
        }
      })
      .on('presence', { event: 'sync' }, () => {
        const st = ch.presenceState();
        setOnlineIds(new Set(Object.keys(st)));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await ch.track({ name: state.displayName, online_at: new Date().toISOString() });
          void hydrate();
        }
      });

    channelRef.current = ch;
    return () => {
      mounted = false;
      void supabase.removeChannel(ch);
      channelRef.current = null;
    };
  }, [activeRoom?.id, user?.id, state.displayName, state.soundEnabled]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, roomTab]);

  // 15-second live turn timer
  useEffect(() => {
    if (!activeQuiz || activeQuiz.status !== 'active') return;
    setTimeLeft(TURN_SECONDS);
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id);
          const isTurn = activeQuiz.current_turn_user_id === user?.id;
          const isHost = activeQuiz.host_user_id === user?.id;
          if (isTurn || isHost) {
            void submitSessionAnswer(activeQuiz.id, activeQuiz.current_index, '', false, true);
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [activeQuiz?.id, activeQuiz?.status, activeQuiz?.current_index, activeQuiz?.current_turn_user_id, activeQuiz?.host_user_id, user?.id]);

  // All selectable lessons/units for the chosen source
  const allLessons = useMemo(
    () => listSelectableLessons(schedSource, bookLessons, titles, units),
    [schedSource, bookLessons, titles, units]
  );

  const visibleLessons = useMemo(() => {
    const base =
      schedSource === 'platform' || lessonFilterCourse === 'all'
        ? allLessons
        : allLessons.filter((l) => l.courseKey === lessonFilterCourse);
    const q = lessonQuery.trim().toLowerCase();
    return q ? base.filter((l) => l.label.toLowerCase().includes(q)) : base;
  }, [allLessons, schedSource, lessonFilterCourse, lessonQuery]);

  // Dynamically inspect ACTUAL quiz-capable skills for the selected lessons!
  const availableSkills = useMemo(() => {
    if (selectedLessons.length === 0) return [];
    return inspectAvailableSkills({
      sourceMode: schedSource,
      selectedLessonIds: selectedLessons,
      bookLessons,
      readingQuestions: readingQs,
      platformWords,
      units,
      unitContent,
    });
  }, [schedSource, selectedLessons, bookLessons, readingQs, platformWords, units, unitContent]);

  // Keep selectedSkills valid when lessons change
  useEffect(() => {
    const valid = new Set(availableSkills.map((s) => s.key));
    setSelectedSkills((prev) => {
      const kept = prev.filter((k) => valid.has(k));
      if (kept.length > 0) return kept;
      return availableSkills.map((s) => s.key); // default check all real available skills
    });
  }, [availableSkills]);

  const totalPreviewQuestions = useMemo(() => {
    const chosen = new Set(selectedSkills);
    return availableSkills
      .filter((s) => (chosen.size > 0 ? chosen.has(s.key) : true))
      .reduce((sum, s) => sum + s.count, 0);
  }, [availableSkills, selectedSkills]);

  const sortedMembers = useMemo(
    () => [...members].sort((a, b) => b.competition_points - a.competition_points || b.streak_days - a.streak_days),
    [members]
  );

  // متصدّر الغرفة (المركز الأول بنقاط أكبر من صفر) — يُميّز في الدردشة لإثارة الحماس
  const champion = sortedMembers[0] && sortedMembers[0].competition_points > 0 ? sortedMembers[0] : null;
  const championId = champion?.user_id ?? null;

  const missedSessions = useMemo(() => {
    if (!user?.id) return [];
    return finishedQuizzes.filter((q) => {
      const attended = Array.isArray(q.attendees) && q.attendees.includes(user.id);
      const alreadyCaughtUp = q.catchup_by && Object.prototype.hasOwnProperty.call(q.catchup_by, user.id);
      return !attended && !alreadyCaughtUp && Array.isArray(q.questions) && q.questions.length > 0;
    });
  }, [finishedQuizzes, user?.id]);

  function toggleLesson(id: string) {
    setSelectedLessons((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  function selectCumulativeUpTo(targetId: string) {
    const idx = visibleLessons.findIndex((l) => l.id === targetId);
    if (idx < 0) return;
    const rangeIds = visibleLessons.slice(0, idx + 1).map((l) => l.id);
    setSelectedLessons((prev) => Array.from(new Set([...prev, ...rangeIds])));
  }

  function toggleSkill(key: string) {
    setSelectedSkills((prev) => (prev.includes(key) ? prev.filter((x) => x !== key) : [...prev, key]));
  }

  async function handleJoin() {
    if (!joinCode.trim()) return;
    setError('');
    setBusy(true);
    const res = await joinRoomByCode(joinCode);
    setBusy(false);
    if (res.error) setError(res.error);
    else if (res.room) {
      setJoinCode('');
      setRooms((prev) => (prev.some((r) => r.id === res.room!.id) ? prev : [res.room!, ...prev]));
      setActiveRoom(res.room);
    }
  }

  async function handleCreate() {
    if (!newName.trim()) return;
    setError('');
    setBusy(true);
    const res = await createRoom(newName, newDesc, 20);
    setBusy(false);
    if (res.error) setError(res.error);
    else if (res.room) {
      setShowCreateForm(false);
      setNewName('');
      setNewDesc('');
      setRooms((prev) => [res.room!, ...prev]);
      setActiveRoom(res.room);
    }
  }

  async function handleConfirmDeleteRoom() {
    if (!activeRoom) return;
    setBusy(true);
    const res = await deleteRoom(activeRoom.id);
    setBusy(false);
    setConfirmDeleteRoom(false);
    if (!res.ok) {
      showFeedback({ title: 'تعذّر حذف الغرفة', message: res.error || 'حاول تاني.', tone: 'error' });
      return;
    }
    const deletedId = activeRoom.id;
    setActiveRoom(null);
    setRooms((prev) => prev.filter((r) => r.id !== deletedId));
    showFeedback({ title: 'تم حذف الغرفة', message: 'اتمسحت الغرفة وكل رسائلها وجلساتها نهائياً.', tone: 'info' });
  }

  async function handleSendMsg() {
    if (!activeRoom || !user?.id || !msgInput.trim()) return;
    const text = msgInput.trim();
    setMsgInput('');
    // تحديث متفائل — الرسالة تظهر فوراً قبل رد السيرفر
    const tempId = `temp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimistic: RoomMessage = {
      id: tempId,
      room_id: activeRoom.id,
      user_id: user.id,
      sender_name: state.displayName,
      body: text,
      kind: 'text',
      reply_to_id: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    const res = await sendRoomMessage(activeRoom.id, user.id, state.displayName, text);
    if (res.error) {
      // فشل — شيل الرسالة المؤقتة و ارجّع النص
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setMsgInput(text);
      showFeedback({ title: 'لم تُرسل الرسالة', message: res.error, tone: 'error' });
    } else if (res.message) {
      // استبدل المؤقتة بالحقيقية من غير تكرار لو الـ Realtime سبقنا
      const real = res.message;
      setMessages((prev) => {
        const withoutTemp = prev.filter((m) => m.id !== tempId);
        if (withoutTemp.some((m) => m.id === real.id)) return withoutTemp;
        return [...withoutTemp, real];
      });
    }
  }

  function handleTyping() {
    if (!channelRef.current || !user?.id) return;
    void channelRef.current.send({
      type: 'broadcast',
      event: 'typing',
      payload: { userId: user.id, name: state.displayName },
    });
  }

  async function handleScheduleSession() {
    if (!activeRoom || !isRoomOwner) return;
    if (selectedLessons.length === 0) {
      showFeedback({ title: 'اختر الدروس أولاً', message: 'حدد درس أو وحدة واحدة على الأقل لمحتوى الجلسة.', tone: 'info' });
      return;
    }

    const generated = buildMultiSkillSessionQuestions({
      sourceMode: schedSource,
      selectedLessonIds: selectedLessons,
      selectedSkills,
      count: schedCount,
      bookLessons,
      readingQuestions: readingQs,
      platformWords,
      units,
      unitContent,
    });
    if (generated.questions.length === 0) {
      showFeedback({ title: 'مفيش أسئلة متاحة', message: 'اختر دروس أو مهارات تانية فيها أسئلة.', tone: 'error' });
      return;
    }

    const defaultTitle = `جلسة ${schedSource === 'book' ? 'الكتاب' : 'المنصة'} · ${toArabicDigits(selectedLessons.length)} دروس`;

    setBusy(true);
    const res = await scheduleRoomSession({
      roomId: activeRoom.id,
      title: schedTitle.trim() || defaultTitle,
      sourceMode: schedSource,
      courseKey: schedSource === 'book' ? (lessonFilterCourse === 'all' ? 'mixed' : lessonFilterCourse) : null,
      checkpointNum: Math.max(1, selectedLessons.length),
      selectedSkills,
      selectedLessons,
      questions: generated.questions,
      scheduledAtIso: new Date(schedTime).toISOString(),
    });
    setBusy(false);

    if (res.error) {
      showFeedback({ title: 'تنبيه جدولة الجلسة', message: res.error, tone: 'error' });
    } else if (res.quiz) {
      setActiveQuiz(res.quiz);
      setShowScheduler(false);
      setSchedTitle('');
      setRoomTab('quiz');
      showFeedback({
        title: 'تم إنشاء الجلسة ✓',
        message: 'اتجدول تذكير قبل الميعاد بـ ١٠ دقايق وعند البدء لكل أعضاء الغرفة!',
        tone: 'success',
      });
    }
  }

  async function handleToggleReady(quiz: RoomQuiz) {
    if (!user?.id) return;
    const wasReady = (quiz.ready_user_ids || []).includes(user.id);
    // تحديث متفائل — الزر يتغيّر فوراً
    setActiveQuiz((prev) =>
      prev && prev.id === quiz.id
        ? {
            ...prev,
            ready_user_ids: wasReady
              ? (prev.ready_user_ids || []).filter((id) => id !== user.id)
              : [...(prev.ready_user_ids || []), user.id],
          }
        : prev
    );
    const res = await toggleSessionReady(quiz.id, !wasReady);
    if (res.quiz) setActiveQuiz(res.quiz);
    else if (res.error) {
      // فشل — ارجع الحالة الأصلية
      setActiveQuiz((prev) => (prev && prev.id === quiz.id ? { ...prev, ready_user_ids: quiz.ready_user_ids } : prev));
      showFeedback({ title: 'خطأ', message: res.error, tone: 'error' });
    }
  }

  async function handleBeginSession(quiz: RoomQuiz) {
    setBusy(true);
    const res = await beginRoomSession(quiz.id);
    setBusy(false);
    if (res.error) showFeedback({ title: 'لسه مش جاهزين', message: res.error, tone: 'info' });
    else if (res.quiz) setActiveQuiz(res.quiz);
  }

  async function handleAnswerLive(opt: string) {
    if (!activeQuiz || activeQuiz.status !== 'active') return;
    const q = activeQuiz.questions[activeQuiz.current_index];
    if (!q) return;
    const ok = opt === q.answer;
    playTone(ok ? 'ok' : 'bad', state.soundEnabled);
    const res = await submitSessionAnswer(activeQuiz.id, activeQuiz.current_index, opt, ok, false);
    if (res.error) {
      showFeedback({
        title: 'استنى دورك',
        message: res.error === 'not_your_turn' ? 'صديقك بيجاوب دلوقتي — دورك جاي بعده!' : res.error,
        tone: 'info',
      });
    } else if (res.quiz) {
      setActiveQuiz(res.quiz);
    }
  }

  async function handleAnswerCatchup(opt: string) {
    if (!catchupSession) return;
    const q = catchupSession.questions[catchupIdx];
    const ok = opt === q.answer;
    playTone(ok ? 'ok' : 'bad', state.soundEnabled);
    const nextCorrect = catchupCorrect + (ok ? 1 : 0);
    setCatchupCorrect(nextCorrect);

    if (catchupIdx + 1 >= catchupSession.questions.length) {
      const res = await submitMissedSessionCatchup(catchupSession.id, nextCorrect);
      const pts = nextCorrect * 7;
      setCatchupSession(null);
      setCatchupIdx(0);
      setCatchupCorrect(0);
      if (res.error) {
        showFeedback({ title: 'تعذّر تسجيل التعويض', message: res.error, tone: 'error' });
      } else {
        if (activeRoom) {
          const snap = await fetchRoomSnapshot(activeRoom.id);
          setMembers(snap.members);
          setFinishedQuizzes(snap.finishedQuizzes);
        }
        showFeedback({
          title: 'عاش! عوّضت الجلسة الفائتة',
          message: `جاوبت ${toArabicDigits(nextCorrect)} صح وحصلت على ${toArabicDigits(pts)} نقطة (سقف ٧٠٪ بدون مكافأة حضور).`,
          tone: 'success',
        });
      }
    } else {
      setCatchupIdx((i) => i + 1);
    }
  }

  /* ── Inside Active Room View ─────────────────────────────────────────────── */
  if (activeRoom) {
    const readyList = activeQuiz?.ready_user_ids || [];
    const isMeReady = Boolean(user?.id && readyList.includes(user.id));
    const curQ = activeQuiz?.questions?.[activeQuiz.current_index];
    const isMyTurn = !activeQuiz?.current_turn_user_id || activeQuiz.current_turn_user_id === user?.id;
    const turnMember = members.find((m) => m.user_id === activeQuiz?.current_turn_user_id);

    return (
      <div className="flex flex-col gap-4">
        {/* Room Header */}
        <header className="flex items-center gap-2.5 rounded-3xl border border-[var(--border)] bg-[var(--surface)] p-3 shadow-[var(--shadow-md)]">
          <button
            type="button"
            onClick={() => {
              setActiveRoom(null);
              setConfirmDeleteRoom(false);
              setShowScheduler(false);
            }}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] text-[var(--text-muted)] transition-colors hover:text-[var(--brand)]"
            aria-label="رجوع للغرف"
          >
            <ArrowRight className="h-5 w-5" />
          </button>

          <div className="hero-gradient flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white">
            <Swords className="h-5 w-5" />
          </div>

          <div className="min-w-0 flex-1">
            <h1 className="truncate text-base font-extrabold text-[var(--text)]">{activeRoom.name}</h1>
            <div className="mt-0.5 flex items-center gap-2 text-[11px] font-bold">
              <span className="inline-flex items-center gap-1.5 text-[var(--mint)]">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--mint)] opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-[var(--mint)]" />
                </span>
                {toArabicDigits(onlineIds.size || 1)} متصل
              </span>
              <span className="text-[var(--text-subtle)]">·</span>
              <span className="text-[var(--text-muted)]">{toArabicDigits(members.length)} أعضاء</span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(activeRoom.code);
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1800);
              }}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2 font-latin text-xs font-extrabold text-[var(--brand)] transition-colors hover:border-[var(--brand)]"
              dir="ltr"
              title="انسخ كود الدعوة"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--mint)]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{activeRoom.code}</span>
            </button>

            {/* Owner-Only Delete Room Button */}
            {isRoomOwner && (
              <button
                type="button"
                onClick={() => setConfirmDeleteRoom(true)}
                className="flex h-9 w-9 items-center justify-center rounded-2xl border border-[var(--rose)]/30 bg-[var(--rose-soft)] text-[var(--rose)] transition-colors hover:bg-[var(--rose)]/15"
                aria-label="حذف الغرفة"
                title="حذف الغرفة"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
          </div>
        </header>

        {/* Delete Room Confirmation Card */}
        {confirmDeleteRoom && (
          <div className="rounded-2xl border border-[var(--rose)]/40 bg-[var(--rose-soft)] p-4">
            <p className="text-sm font-extrabold text-[var(--rose)]">متأكد إنك عايز تحذف غرفة «{activeRoom.name}»؟</p>
            <p className="mt-1 text-xs font-semibold text-[var(--text-muted)]">
              سيتم حذف الغرفة وكل الرسائل والجلسات والترتيب نهائياً ولا يمكن التراجع.
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmDeleteRoom()}
                className="flex-1 rounded-xl bg-[var(--rose)] py-2.5 text-xs font-extrabold text-white"
              >
                أيوه، احذف الغرفة
              </button>
              <button
                type="button"
                onClick={() => setConfirmDeleteRoom(false)}
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-xs font-extrabold"
              >
                إلغاء
              </button>
            </div>
          </div>
        )}

        {/* Missed Session Catch-Up Banner (Option A: exact same questions, 70% max) */}
        {missedSessions.length > 0 && !catchupSession && (
          <div className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--amber)]/35 bg-[var(--amber-soft)] px-4 py-3">
            <div className="flex items-center gap-2.5">
              <Zap className="h-5 w-5 shrink-0 text-[var(--amber)]" />
              <div className="text-xs font-bold text-[var(--text)]">
                فاتتك جلسة «{missedSessions[0].title}» — عوّض نفس الأسئلة بسقف ٧٠٪!
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setCatchupSession(missedSessions[0]);
                setCatchupIdx(0);
                setCatchupCorrect(0);
              }}
              className="shrink-0 rounded-xl bg-[var(--amber)] px-3.5 py-1.5 text-xs font-extrabold text-white"
            >
              عوّضها
            </button>
          </div>
        )}

        {/* Active Catch-Up Runner */}
        {catchupSession && catchupSession.questions[catchupIdx] && (
          <div className="card-le border-[var(--amber)]/45 p-5">
            <div className="mb-2 flex items-center justify-between text-xs font-extrabold text-[var(--amber)]">
              <span>تعويض «{catchupSession.title}» (٧ نقاط/صح)</span>
              <span>
                {toArabicDigits(catchupIdx + 1)} / {toArabicDigits(catchupSession.questions.length)}
              </span>
            </div>
            <h3 className="text-center text-base font-extrabold text-[var(--text)]">
              {catchupSession.questions[catchupIdx].q}
            </h3>
            {catchupSession.questions[catchupIdx].say && (
              <div className="mt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => speakEnglish(catchupSession.questions[catchupIdx].say!)}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-soft)] px-3 py-1 text-xs font-bold text-[var(--brand)]"
                >
                  <Volume2 className="h-4 w-4" />
                  <span>اسمع</span>
                </button>
              </div>
            )}
            <div className="stagger mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {catchupSession.questions[catchupIdx].options.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => void handleAnswerCatchup(opt)}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-sm font-bold text-[var(--text)] hover:border-[var(--brand)]"
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Room Tabs */}
        <div className="grid grid-cols-3 gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)] p-1">
          {[
            { key: 'chat' as RoomTab, label: 'الدردشة', icon: MessageSquare, badge: null as number | null },
            { key: 'quiz' as RoomTab, label: 'الجلسة', icon: Swords, badge: null },
            { key: 'rank' as RoomTab, label: 'الترتيب', icon: Trophy, badge: members.length || null },
          ].map((t) => {
            const Icon = t.icon;
            const active = roomTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => setRoomTab(t.key)}
                className={`relative flex items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-extrabold transition-all ${
                  active
                    ? 'bg-[var(--surface)] text-[var(--brand)] shadow-[var(--shadow-md)]'
                    : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{t.label}</span>
                {t.badge !== null && (
                  <span className="rounded-full bg-[var(--brand-soft)] px-1.5 text-[10px] font-extrabold text-[var(--brand)]">
                    {toArabicDigits(t.badge)}
                  </span>
                )}
                {t.key === 'quiz' && activeQuiz?.status === 'active' && (
                  <span className="absolute top-2 left-2 h-2 w-2 animate-pulse rounded-full bg-[var(--rose)]" />
                )}
              </button>
            );
          })}
        </div>

        {/* Tab 1: Realtime Chat */}
        {roomTab === 'chat' && (
          <div className="flex flex-col gap-3">
            {champion && (
              <div className="chat-champion-banner flex items-center gap-3 rounded-2xl border border-amber-400/60 bg-gradient-to-l from-amber-200/80 via-amber-100/70 to-amber-50/50 px-3.5 py-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-amber-300 to-amber-500 text-white shadow">
                  <Crown className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-extrabold text-amber-900">
                    {championId === user?.id ? 'أنت متصدّر الغرفة 👑' : `المتصدّر: ${champion.display_name} 👑`}
                  </div>
                  <div className="text-[11px] font-bold text-amber-800/80">
                    {toArabicDigits(champion.competition_points)} نقطة — شدّ حِزامك واتفوّق عليه!
                  </div>
                </div>
                <Trophy className="h-4 w-4 shrink-0 text-amber-600" />
              </div>
            )}
            <div className="card-le flex h-[calc(100dvh-395px)] min-h-[240px] flex-col gap-2.5 overflow-y-auto p-4 lg:h-[calc(100dvh-300px)] lg:max-h-[560px]">
              {!roomReady && <ChatSkeleton />}
              {roomReady && messages.length === 0 && (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center">
                  <MessageSquare className="h-8 w-8 text-[var(--text-subtle)]" />
                  <p className="text-xs font-bold text-[var(--text-muted)]">
                    ابدأ الدردشة — اتفقوا على دروس الجلسة وميعادها!
                  </p>
                </div>
              )}
              {roomReady && messages.map((m) => {
                if (m.kind !== 'text') {
                  return (
                    <div
                      key={m.id}
                      className="mx-auto my-1 max-w-[92%] rounded-full bg-[var(--brand-soft)] px-3.5 py-1 text-center text-[11px] font-bold text-[var(--brand)]"
                    >
                      {m.body}
                    </div>
                  );
                }
                const mine = m.user_id === user?.id;
                const isChamp = championId != null && m.user_id === championId;
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div
                      className={`relative max-w-[82%] overflow-hidden rounded-2xl px-3.5 py-2.5 text-sm shadow-xs ${
                        isChamp
                          ? `chat-champion ${mine ? 'rounded-bl-sm' : 'rounded-br-sm'}`
                          : mine
                            ? 'rounded-bl-sm bg-[var(--brand)] text-white'
                            : 'rounded-br-sm bg-[var(--surface-2)] text-[var(--text)]'
                      }`}
                    >
                      {isChamp && <span className="chat-champion-shine pointer-events-none absolute inset-0" />}
                      {!mine && (
                        <div
                          className={`relative mb-0.5 flex items-center gap-1 text-[10px] font-extrabold ${
                            isChamp ? 'text-amber-800' : 'text-[var(--brand)]'
                          }`}
                        >
                          {isChamp && <Crown className="h-3 w-3" />}
                          <span>{m.sender_name}</span>
                          {isChamp && (
                            <span className="rounded-full bg-amber-600/25 px-1.5 text-[9px] text-amber-900">المتصدّر</span>
                          )}
                        </div>
                      )}
                      {mine && isChamp && (
                        <div className="relative mb-0.5 text-right text-[10px] font-extrabold text-amber-800">
                          👑 أنت المتصدّر
                        </div>
                      )}
                      <div className="relative whitespace-pre-wrap font-semibold leading-relaxed">{m.body}</div>
                      <div
                        className={`relative mt-1 text-left text-[10px] font-semibold ${
                          isChamp ? 'text-amber-800/70' : mine ? 'text-white/75' : 'text-[var(--text-subtle)]'
                        }`}
                        dir="ltr"
                      >
                        {new Date(m.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                      </div>
                    </div>
                  </div>
                );
              })}
              {typingUser && <div className="text-[11px] font-bold text-[var(--brand)]">{typingUser} يكتب الآن...</div>}
              <div ref={chatBottomRef} />
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSendMsg();
              }}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={msgInput}
                onChange={(e) => {
                  setMsgInput(e.target.value);
                  handleTyping();
                }}
                placeholder="اتفق مع أصحابك على دروس الجلسة وميعادها..."
                className="flex-1 rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm font-semibold text-[var(--text)] outline-none focus:border-[var(--brand)]"
              />
              <button
                type="submit"
                disabled={!msgInput.trim()}
                className="btn-brand flex h-[48px] w-[48px] shrink-0 items-center justify-center rounded-2xl"
                aria-label="إرسال"
              >
                <Send className="h-5 w-5" />
              </button>
            </form>
          </div>
        )}

        {/* Tab 2: Daily Multi-Skill Session / Ready Lobby (NO delay button!) / Live Quiz */}
        {roomTab === 'quiz' && (
          <div className="flex flex-col gap-4">
            {/* A. Active Live Quiz */}
            {activeQuiz && activeQuiz.status === 'active' && curQ ? (
              <div className="card-le flex flex-col gap-4 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-xs font-extrabold text-[var(--brand)]">
                    سؤال {toArabicDigits(activeQuiz.current_index + 1)} / {toArabicDigits(activeQuiz.questions.length)}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold ${
                      timeLeft <= 5 ? 'bg-[var(--rose-soft)] text-[var(--rose)]' : 'bg-[var(--surface-2)] text-[var(--text)]'
                    }`}
                  >
                    <Timer className="h-3.5 w-3.5" />
                    {toArabicDigits(timeLeft)} ث
                  </span>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-extrabold ${
                      isMyTurn ? 'bg-[var(--mint-soft)] text-[var(--mint)]' : 'bg-[var(--amber-soft)] text-[var(--amber)]'
                    }`}
                  >
                    {isMyTurn ? 'دورك الآن!' : `دور: ${turnMember?.display_name || 'صديقك'}`}
                  </span>
                </div>

                <h3 className="text-center text-lg font-extrabold text-[var(--text)]">{curQ.q}</h3>
                {curQ.en && (
                  <div className="text-center font-latin text-2xl font-extrabold text-[var(--brand)]" dir="ltr">
                    {curQ.en}
                  </div>
                )}
                {curQ.say && (
                  <div className="flex justify-center">
                    <button
                      type="button"
                      onClick={() => speakEnglish(curQ.say!)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-soft)] px-4 py-1.5 text-xs font-extrabold text-[var(--brand)]"
                    >
                      <Volume2 className="h-4 w-4" />
                      <span>اسمع الصوت</span>
                    </button>
                  </div>
                )}

                <div className="stagger grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {curQ.options.map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={!isMyTurn}
                      onClick={() => void handleAnswerLive(opt)}
                      className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3.5 text-sm font-extrabold text-[var(--text)] transition-all hover:border-[var(--brand)] hover:bg-[var(--brand-soft)] disabled:opacity-50"
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            ) : activeQuiz && activeQuiz.status === 'lobby' ? (
              /* B. Ready Lobby (NO delay button! Min 2 players to start!) */
              <div className="card-le flex flex-col gap-4 p-5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="rounded-full bg-[var(--brand-soft)] px-2.5 py-0.5 text-[11px] font-extrabold text-[var(--brand)]">
                      {activeQuiz.source_mode === 'platform' ? 'محتوى المنصة' : 'كتاب إبراهيم عادل'} ·{' '}
                      {toArabicDigits(activeQuiz.questions?.length || 0)} سؤال
                    </span>
                    <h3 className="mt-2 text-lg font-extrabold text-[var(--text)]">{activeQuiz.title}</h3>
                    {activeQuiz.scheduled_at && (
                      <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-muted)]">
                        <CalendarClock className="h-3.5 w-3.5 text-[var(--brand)]" />
                        <span>
                          ميعاد التذكير:{' '}
                          {new Date(activeQuiz.scheduled_at).toLocaleString('ar-EG', {
                            weekday: 'short',
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Readiness progress */}
                <div className="flex items-center gap-2.5">
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--surface-2)]">
                    <div
                      className="h-full rounded-full bg-[var(--mint)] transition-all"
                      style={{
                        width: `${members.length ? Math.round((readyList.length / members.length) * 100) : 0}%`,
                      }}
                    />
                  </div>
                  <span className="shrink-0 text-[11px] font-extrabold text-[var(--mint)]">
                    {toArabicDigits(readyList.length)}/{toArabicDigits(members.length)} جاهز
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {members.map((m) => {
                    const ready = readyList.includes(m.user_id);
                    return (
                      <span
                        key={m.user_id}
                        className={`inline-flex items-center gap-2 rounded-full py-1 pr-1 pl-3 text-xs font-bold transition-colors ${
                          ready ? 'bg-[var(--mint-soft)] text-[var(--mint)]' : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
                        }`}
                      >
                        <span
                          className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-extrabold text-white ${
                            ready ? 'bg-[var(--mint)]' : 'bg-[var(--text-subtle)]'
                          }`}
                        >
                          {(m.display_name?.[0] || '?').toUpperCase()}
                        </span>
                        <span>{m.display_name}</span>
                        {ready ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                      </span>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => void handleToggleReady(activeQuiz)}
                  className={`w-full rounded-xl py-3 text-sm font-extrabold transition-all active:scale-[0.99] ${
                    isMeReady ? 'border border-[var(--mint)] bg-[var(--mint-soft)] text-[var(--mint)]' : 'btn-brand btn-shine'
                  }`}
                >
                  {isMeReady ? 'جاهز ✓ (اضغط للإلغاء)' : 'أنا جاهز ✅'}
                </button>

                <button
                  type="button"
                  disabled={busy || readyList.length < 2}
                  onClick={() => void handleBeginSession(activeQuiz)}
                  className="btn-brand btn-shine flex w-full items-center justify-center gap-2 py-3.5 text-sm active:scale-[0.99]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>
                    {readyList.length < 2
                      ? 'لازم ٢ جاهزين على الأقل للبدء...'
                      : 'ابدأ الجلسة الآن (+١٠ مكافأة حضور)'}
                  </span>
                </button>
              </div>
            ) : isRoomOwner && showScheduler ? (
              /* C. OWNER-ONLY Session Builder */
              <div className="card-le flex flex-col gap-4 p-5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="hero-gradient flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white">
                      <CalendarClock className="h-5 w-5" />
                    </div>
                    <div>
                      <h3 className="text-base font-extrabold text-[var(--text)]">إنشاء الجلسة اليومية</h3>
                      <p className="text-[11px] font-semibold text-[var(--text-muted)]">
                        اختار الدروس والمهارات وجدول إشعار لأصحابك
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowScheduler(false)}
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl border border-[var(--border)] text-[var(--text-muted)] transition-colors hover:text-[var(--text)]"
                    aria-label="إغلاق"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                {/* Step 1 — Source */}
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] p-3.5">
                  <StepHead n={1} title="مصدر المحتوى" />
                  <div className="mt-2.5 grid grid-cols-2 rounded-2xl bg-[var(--surface-2)] p-1">
                    <button
                      type="button"
                      onClick={() => setSchedSource('book')}
                      className={`rounded-xl py-2 text-xs font-extrabold transition-all ${
                        schedSource === 'book' ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      كتاب إبراهيم عادل
                    </button>
                    <button
                      type="button"
                      onClick={() => setSchedSource('platform')}
                      className={`rounded-xl py-2 text-xs font-extrabold transition-all ${
                        schedSource === 'platform' ? 'bg-[var(--surface)] text-[var(--brand)] shadow-sm' : 'text-[var(--text-muted)]'
                      }`}
                    >
                      محتوى المنصة
                    </button>
                  </div>
                  {schedSource === 'book' && (
                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {BOOK_COURSE_FILTERS.map((c) => (
                        <button
                          key={c.key}
                          type="button"
                          onClick={() => setLessonFilterCourse(c.key)}
                          className={`rounded-full px-3 py-1 text-[11px] font-extrabold transition-colors ${
                            lessonFilterCourse === c.key
                              ? 'bg-[var(--brand)] text-white'
                              : 'border border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)] hover:text-[var(--text)]'
                          }`}
                        >
                          {c.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Step 2 — Lessons */}
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <StepHead n={2} title={`اختر الدروس (${toArabicDigits(selectedLessons.length)} محدد)`} />
                    {selectedLessons.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedLessons([])}
                        className="text-[11px] font-bold text-[var(--rose)] hover:underline"
                      >
                        مسح
                      </button>
                    )}
                  </div>
                  <div className="relative mt-2.5">
                    <Search className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[var(--text-subtle)]" />
                    <input
                      type="text"
                      value={lessonQuery}
                      onChange={(e) => setLessonQuery(e.target.value)}
                      placeholder="ابحث عن درس أو وحدة..."
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] py-2.5 pr-9 pl-3 text-xs font-bold text-[var(--text)] outline-none transition-colors focus:border-[var(--brand)]"
                    />
                  </div>
                  <div className="mt-2 max-h-52 space-y-1.5 overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2">
                    {visibleLessons.length === 0 ? (
                      <p className="px-2 py-6 text-center text-xs font-semibold text-[var(--text-muted)]">
                        مفيش نتائج مطابقة للبحث.
                      </p>
                    ) : (
                      visibleLessons.map((l) => {
                        const checked = selectedLessons.includes(l.id);
                        return (
                          <div
                            key={l.id}
                            className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-bold transition-colors ${
                              checked ? 'bg-[var(--brand-soft)] text-[var(--brand)]' : 'bg-[var(--surface-soft)] text-[var(--text)]'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => toggleLesson(l.id)}
                              className="flex flex-1 items-center gap-2 text-right"
                            >
                              <span
                                className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border transition-colors ${
                                  checked ? 'border-[var(--brand)] bg-[var(--brand)] text-white' : 'border-[var(--border)]'
                                }`}
                              >
                                {checked && <Check className="h-3 w-3" />}
                              </span>
                              <span className="truncate">{l.label}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => selectCumulativeUpTo(l.id)}
                              className="shrink-0 rounded-lg bg-[var(--surface-2)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--text-muted)] hover:text-[var(--brand)]"
                              title="تحديد كل اللي قبل الدرس ده تراكمياً"
                            >
                              تراكمي
                            </button>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* Step 3 — Skills */}
                <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] p-3.5">
                  <StepHead n={3} title={`المهارات المتاحة (${toArabicDigits(totalPreviewQuestions)} سؤال)`} />
                  <div className="mt-2.5">
                    {selectedLessons.length === 0 ? (
                      <p className="rounded-xl bg-[var(--surface-2)] px-3 py-2.5 text-xs font-semibold text-[var(--text-muted)]">
                        اختر درس أو وحدة فوق الأول عشان النظام يفحص لك المهارات اللي فيها أسئلة فعلاً.
                      </p>
                    ) : availableSkills.length === 0 ? (
                      <p className="rounded-xl bg-[var(--amber-soft)] px-3 py-2.5 text-xs font-bold text-[var(--amber)]">
                        مفيش أسئلة اختبار في الدروس المحددة — جرّب تضيف دروس تانية.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {availableSkills.map((sk) => {
                          const on = selectedSkills.includes(sk.key);
                          return (
                            <button
                              key={sk.key}
                              type="button"
                              onClick={() => toggleSkill(sk.key)}
                              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-extrabold transition-all ${
                                on
                                  ? 'border-[var(--brand)] bg-[var(--brand)] text-white'
                                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-muted)]'
                              }`}
                            >
                              <span>{sk.label}</span>
                              <span className={`rounded-full px-1.5 text-[10px] ${on ? 'bg-white/25' : 'bg-[var(--surface-2)]'}`}>
                                {toArabicDigits(sk.count)}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">عدد الأسئلة</span>
                    <select
                      value={schedCount}
                      onChange={(e) => setSchedCount(Number(e.target.value))}
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2.5 text-sm font-bold"
                    >
                      <option value={8}>٨ أسئلة</option>
                      <option value={10}>١٠ أسئلة</option>
                      <option value={15}>١٥ سؤال</option>
                      <option value={20}>٢٠ سؤال</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">ميعاد التذكير</span>
                    <input
                      type="datetime-local"
                      value={schedTime}
                      onChange={(e) => setSchedTime(e.target.value)}
                      dir="ltr"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-3 py-2.5 text-xs font-bold"
                    />
                  </label>
                </div>

                <input
                  type="text"
                  value={schedTitle}
                  onChange={(e) => setSchedTitle(e.target.value)}
                  placeholder="اسم الجلسة اليومية (اختياري)"
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-2.5 text-sm font-semibold"
                />

                <div className="rounded-xl bg-[var(--brand-soft)] p-3 text-[11px] font-bold leading-relaxed text-[var(--brand)]">
                  الحاضر لايف: ١٠ نقاط/صح + ١٠ حضور (+١٠ بونص لو الكل حضر!). الغائب يعوّض نفس الأسئلة لاحقاً بسقف ٧ نقاط/صح بدون خصم من رصيده القديم.
                </div>

                <div className="sticky bottom-0 z-10 -mx-5 -mb-5 flex gap-2 border-t border-[var(--border)] bg-[var(--surface)]/95 px-5 py-3 backdrop-blur-sm">
                  <button
                    type="button"
                    disabled={busy || totalPreviewQuestions === 0 || selectedSkills.length === 0}
                    onClick={() => void handleScheduleSession()}
                    className="btn-brand btn-shine flex-1 py-3 text-sm"
                  >
                    {busy ? 'جاري الإنشاء...' : 'احجز الجلسة وجدول الإشعارات'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowScheduler(false)}
                    className="rounded-xl border border-[var(--border)] px-4 py-3 text-sm font-bold"
                  >
                    إلغاء
                  </button>
                </div>
              </div>
            ) : (
              /* D. Empty State — Owner creates session, members wait */
              <div className="card-le flex flex-col items-center px-6 py-10 text-center">
                <div className="hero-gradient flex h-16 w-16 items-center justify-center rounded-3xl text-white shadow-[var(--shadow-md)]">
                  <Swords className="h-8 w-8" />
                </div>
                <h3 className="mt-4 text-lg font-extrabold text-[var(--text)]">مفيش جلسة نشطة دلوقتي</h3>
                {isRoomOwner ? (
                  <>
                    <p className="mt-1.5 max-w-xs text-xs font-semibold leading-relaxed text-[var(--text-muted)]">
                      بصفتك صاحب الغرفة، اختار دروس ومهارات الجلسة اليومية وجدولها لأصحابك (أقل عدد ٢ مشاركين للبدء).
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowScheduler(true)}
                      className="btn-brand btn-shine mt-5 inline-flex items-center gap-2 px-6 py-3 text-sm"
                    >
                      <CalendarClock className="h-4 w-4" />
                      <span>إنشاء الجلسة اليومية</span>
                    </button>
                  </>
                ) : (
                  <p className="mt-1.5 max-w-xs text-xs font-semibold leading-relaxed text-[var(--text-muted)]">
                    بانتظار صاحب الغرفة ينشئ الجلسة اليومية ويختار دروسها ومهاراتها — هيوصلك إشعار قبلها بـ ١٠ دقايق!
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Leaderboard */}
        {roomTab === 'rank' && (
          <div className="flex flex-col gap-3">
            {roomReady ? (
              <PodiumCharacters members={members} currentUserId={user?.id} />
            ) : (
              <PodiumSkeleton />
            )}

            <div className="card-le divide-y divide-[var(--border)] overflow-hidden">
              {sortedMembers.map((m, idx) => (
                <div
                  key={m.user_id}
                  className={`flex items-center justify-between gap-3 px-4 py-3.5 ${
                    m.user_id === user?.id ? 'bg-[var(--brand-soft)]/40' : ''
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-2xl text-xs font-extrabold ${
                        idx === 0
                          ? 'bg-amber-400/25 text-amber-600'
                          : idx === 1
                            ? 'bg-slate-400/25 text-slate-500'
                            : idx === 2
                              ? 'bg-amber-600/20 text-amber-700'
                              : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
                      }`}
                    >
                      {toArabicDigits(idx + 1)}
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-sm font-extrabold text-[var(--text)]">
                        <span className="truncate">
                          {m.user_id === user?.id ? `${m.display_name} (أنت)` : m.display_name}
                        </span>
                        {onlineIds.has(m.user_id) && <span className="h-2 w-2 shrink-0 rounded-full bg-[var(--mint)]" />}
                        {m.role === 'owner' && <Crown className="h-3.5 w-3.5 shrink-0 text-amber-500" />}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] font-semibold text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-0.5 text-[var(--amber)]">
                          <Flame className="h-3 w-3" />
                          {toArabicDigits(m.streak_days)} يوم التزام
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="shrink-0 text-sm font-extrabold text-[var(--brand)]">
                    {toArabicDigits(m.competition_points)} ن
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  /* ── Rooms Lobby View ────────────────────────────────────────────────────── */
  return (
    <div className="flex flex-col gap-5">
      <PageHeader
        title="الغرف والمنافسة"
        eyebrow="المنافسة المجتمعية"
        icon={Users}
        subtitle="دردشة لحظية + جلسات يومية متعددة الدروس والمهارات + تعويض عادل بسقف ٧٠٪"
      />

      {migrationMissing && (
        <div className="rounded-2xl border border-[var(--amber)]/40 bg-[var(--amber-soft)] p-4 text-xs font-bold leading-relaxed text-[var(--text)]">
          جداول الغرف مش مفعّلة لسه — نفّذ ملفات <code className="font-latin" dir="ltr">supabase/migrations/</code> في SQL Editor.
        </div>
      )}

      {/* Join by invite code */}
      <section className="card-le overflow-hidden">
        <div className="hero-gradient flex items-center gap-3 px-5 py-4 text-white">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white/20">
            <DoorOpen className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-sm font-extrabold">انضم لغرفة بكود الدعوة</h2>
            <p className="text-[11px] font-semibold text-white/80">اطلب الكود من صاحبك وولّج على طول للمنافسة</p>
          </div>
        </div>
        <div className="p-4">
          <div className="flex gap-2">
            <input
              type="text"
              dir="ltr"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="LE-XXXXXX"
              className="flex-1 rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-center font-latin text-base font-extrabold tracking-[0.3em] text-[var(--text)] outline-none transition-colors focus:border-[var(--brand)]"
            />
            <button
              type="button"
              disabled={busy || !joinCode.trim()}
              onClick={() => void handleJoin()}
              className="btn-brand btn-shine shrink-0 px-5 py-3 text-sm"
            >
              انضم
            </button>
          </div>
          {error && <p className="mt-2.5 text-xs font-bold text-[var(--rose)]">{error}</p>}
        </div>
      </section>

      <section className="card-le p-4">
        {!creatorChecked && !canCreate ? (
          <div className="flex items-center gap-3">
            <div className="h-11 w-11 shrink-0 animate-pulse rounded-2xl bg-[var(--surface-2)]" />
            <div className="flex-1 space-y-2">
              <div className="h-3.5 w-1/2 animate-pulse rounded-md bg-[var(--surface-2)]" />
              <div className="h-3 w-2/3 animate-pulse rounded-md bg-[var(--surface-2)]" />
            </div>
          </div>
        ) : canCreate ? (
          showCreateForm ? (
            <div className="flex flex-col gap-3">
              <div className="flex items-center gap-2.5">
                <div className="hero-gradient flex h-9 w-9 items-center justify-center rounded-2xl text-white">
                  <Plus className="h-4 w-4" />
                </div>
                <h2 className="text-sm font-extrabold text-[var(--text)]">إنشاء غرفة منافسة جديدة</h2>
              </div>
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="اسم الغرفة (مثلاً: الأصدقاء)"
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-sm font-semibold outline-none transition-colors focus:border-[var(--brand)]"
              />
              <input
                type="text"
                value={newDesc}
                onChange={(e) => setNewDesc(e.target.value)}
                placeholder="وصف قصير (اختياري)"
                className="rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-sm font-semibold outline-none transition-colors focus:border-[var(--brand)]"
              />
              <div className="flex gap-2">
                <button type="button" disabled={busy} onClick={() => void handleCreate()} className="btn-brand btn-shine flex-1 py-3 text-sm">
                  إنشاء وتوليد الكود
                </button>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="rounded-2xl border border-[var(--border)] px-4 py-3 text-sm font-bold"
                >
                  إلغاء
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              className="group flex w-full items-center gap-3 rounded-2xl border-2 border-dashed border-[var(--border)] p-3.5 text-right transition-colors hover:border-[var(--brand)] hover:bg-[var(--brand-soft)]/50"
            >
              <div className="hero-gradient flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-white">
                <Plus className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-extrabold text-[var(--text)]">إنشاء غرفة جديدة</div>
                <div className="text-[11px] font-semibold text-[var(--text-muted)]">اعمل غرفة ودعوة أصحابك بالكود</div>
              </div>
              <ChevronLeft className="h-5 w-5 shrink-0 text-[var(--text-subtle)] transition-transform group-hover:-translate-x-0.5 group-hover:text-[var(--brand)]" />
            </button>
          )
        ) : (
          <div className="flex items-center gap-3 text-xs font-bold text-[var(--text-muted)]">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[var(--surface-2)]">
              <Lock className="h-4 w-4 text-[var(--text-subtle)]" />
            </div>
            <span>إنشاء الغرف متاح فقط للحسابات المصرّح لها. تقدر تنضم لأي غرفة عن طريق الكود فوق!</span>
          </div>
        )}
      </section>

      <section>
        <SectionTitle
          action={
            <span className="text-[11px] font-bold text-[var(--text-muted)]">
              {toArabicDigits(rooms.length)} غرفة
            </span>
          }
        >
          غرفي
        </SectionTitle>
        {loading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <RoomCardSkeleton />
            <RoomCardSkeleton />
          </div>
        ) : rooms.length === 0 ? (
          <div className="card-le p-8 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--brand-soft)]">
              <Users className="h-7 w-7 text-[var(--brand)]" />
            </div>
            <p className="mt-3 text-sm font-extrabold text-[var(--text)]">لسه مش منضم لأي غرفة</p>
            <p className="mt-1 text-xs font-semibold text-[var(--text-muted)]">
              اطلب الكود من صديقك وانضم فوق، أو اعمل غرفة جديدة وابعت الكود لأصحابك!
            </p>
          </div>
        ) : (
          <div className="stagger grid grid-cols-1 gap-3 sm:grid-cols-2">
            {rooms.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setActiveRoom(r);
                  setRoomTab('chat');
                }}
                className="card-le card-hover group flex items-center gap-3.5 p-4 text-right"
              >
                <div className="icon-nudge flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[var(--brand-soft)] text-[var(--brand)] transition-colors group-hover:bg-[var(--brand)] group-hover:text-white">
                  <Swords className="h-6 w-6" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-extrabold text-[var(--text)]">{r.name}</div>
                  {r.description && (
                    <div className="mt-0.5 truncate text-xs font-semibold text-[var(--text-muted)]">{r.description}</div>
                  )}
                  <span
                    className="mt-1.5 inline-block rounded-md bg-[var(--brand-soft)] px-2 py-0.5 font-latin text-[11px] font-extrabold text-[var(--brand)]"
                    dir="ltr"
                  >
                    {r.code}
                  </span>
                </div>
                <ChevronLeft className="h-5 w-5 shrink-0 text-[var(--text-subtle)] transition-transform group-hover:-translate-x-0.5 group-hover:text-[var(--brand)]" />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
