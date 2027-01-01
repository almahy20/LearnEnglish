import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Flame,
  Lock,
  MessageSquare,
  Play,
  Plus,
  Send,
  Swords,
  Timer,
  Trash2,
  Trophy,
  Users,
  Volume2,
  Zap,
} from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { useApp } from '@/context/AppContext';
import { PodiumCharacters } from '@/components/ui/PodiumCharacters';
import { PageHeader } from '@/components/ui/PageHeader';
import { loadBookLessons, loadBusuu, loadReadingQuestions, loadTitles, loadUnitContent } from '@/lib/dataLoader';
import {
  buildMultiSkillSessionQuestions,
  inspectAvailableSkills,
  listSelectableLessons,
} from '@/lib/cumulativeQuiz';
import { supabase } from '@/lib/supabase';
import { getCached, setCached } from '@/lib/storage';
import { playTone, speakOrPlay } from '@/lib/audio';
import { toArabicDigits } from '@/lib/srs';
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
import type { BookLesson, BusuuData, ReadingQuestion, Room, RoomMember, RoomMessage, RoomQuiz } from '@/types';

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

// كاش صلاحية إنشاء الغرف — يُقرأ متزامنًا من localStorage عشان الزر يظهر فورًا بدون انتظار
const CREATOR_CACHE_PREFIX = 'le.rooms.creator.v1:';

function readCachedCreator(userId?: string | null): boolean | null {
  if (!userId) return null;
  try {
    const raw = localStorage.getItem(CREATOR_CACHE_PREFIX + userId);
    return raw === null ? null : raw === '1';
  } catch {
    return null;
  }
}

function writeCachedCreator(userId: string, value: boolean): void {
  try {
    localStorage.setItem(CREATOR_CACHE_PREFIX + userId, value ? '1' : '0');
  } catch {
    // تجاهل أخطاء التخزين
  }
}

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

function motivationForRank(rank: number, total: number): { emoji: string; title: string; note: string } {
  if (total === 1) return { emoji: '⭐', title: 'جلسة فردية ناجحة!', note: 'أهم حاجة إنك دخّلت الميعاد وذاكرت — كمّل كده كل يوم!' };
  if (rank === 1) return { emoji: '🥇', title: 'بطل الجلسة!', note: 'مذاكرة مبدعة — استمر على نفس الروح يا وحش!' };
  if (rank === 2) return { emoji: '🥈', title: 'على بعد خطوة من القمة', note: 'أداء قوي جداً — كمان شوية تركيز وتطلع الأول!' };
  if (rank === total) return { emoji: '💪', title: 'الالتزام أهم من الترتيب', note: 'كل جلسة بتقرّبك — راجع الغلطات وهتفرق معاك!' };
  return { emoji: '🚀', title: 'شغل حلو!', note: 'ركّز على الأسئلة اللي غلطت فيها واطلع فوق المرة الجاية.' };
}

export function RoomsScreen() {
  const { user, state, words: platformWords, units, showFeedback, setImmersive } = useApp();
  const [rooms, setRooms] = useState<Room[]>([]);
  const [canCreate, setCanCreate] = useState<boolean | null>(() => readCachedCreator(user?.id));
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
  const [activeQuiz, setActiveQuiz] = useState<RoomQuiz | null>(null);
  const [finishedQuizzes, setFinishedQuizzes] = useState<RoomQuiz[]>([]);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(new Set());
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const [msgInput, setMsgInput] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmDeleteRoom, setConfirmDeleteRoom] = useState(false);

  // شاشة نتائج الجلسة بعد ما تخلص (ترتيب + تحفيز لكل شخص حسب مركزه)
  const [resultsQuiz, setResultsQuiz] = useState<RoomQuiz | null>(null);

  // Loaded real datasets for dynamic skill & lesson inspection
  const [bookLessons, setBookLessons] = useState<Record<string, BookLesson>>({});
  const [titles, setTitles] = useState<Record<string, string>>({});
  const [readingQs, setReadingQs] = useState<Record<string, ReadingQuestion[]>>({});
  const [unitContent, setUnitContent] = useState<Record<string, Record<string, unknown>>>({});
  const [busuuData, setBusuuData] = useState<BusuuData | null>(null);

  // Multi-Select Daily Session Builder (OWNER ONLY!)
  // مصدر الأسئلة بيتحدد تلقائيًا من "مصدر المحتوى" المختار في الإعدادات (مفيش اختيار يدوي هنا).
  const [showScheduler, setShowScheduler] = useState(false);
  const schedSource = state.workMode;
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

  // Live 15-second turn timer
  const [timeLeft, setTimeLeft] = useState(TURN_SECONDS);

  // Absentee Missed-Session Catch-Up (EXACT same questions, Option A: 7 pts/correct max)
  const [catchupSession, setCatchupSession] = useState<RoomQuiz | null>(null);
  const [catchupIdx, setCatchupIdx] = useState(0);
  const [catchupCorrect, setCatchupCorrect] = useState(0);

  const channelRef = useRef<RealtimeChannel | null>(null);
  const typingTimerRef = useRef<number | null>(null);
  // اسكرول الدردشة + تتبّع وضع المستخدم (في آخر المحادثة ولا لأ)
  const chatScrollRef = useRef<HTMLDivElement | null>(null);
  const atBottomRef = useRef(true);
  const lastMsgIdRef = useRef<string | null>(null);
  const pinnedRoomRef = useRef<{ roomId: string; pinned: boolean }>({ roomId: '', pinned: false });
  const prevActiveQuizRef = useRef<RoomQuiz | null>(null);

  const isRoomOwner = Boolean(activeRoom && user?.id && activeRoom.created_by === user.id);

  // داخل غرفة نشطة أو صفحة إنشاء الجلسة: فعّل وضع ملء الشاشة (إخفاء الهيدر وشريط التنقل السفلي)
  useEffect(() => {
    setImmersive(Boolean(activeRoom));
    return () => setImmersive(false);
  }, [activeRoom, setImmersive]);

  useEffect(() => {
    if (!user?.id) return;
    let mounted = true;
    const cacheKey = `le.rooms.v1:${user.id}`;
    // صلاحية إنشاء الغرف: اعرضها فورًا من الكاش المحلي بدون انتظار الشبكة
    const cachedCreator = readCachedCreator(user.id);
    if (cachedCreator !== null) setCanCreate(cachedCreator);
    // اعرض النسخة المحفوظة فوراً (بدون رمشة)
    getCached<Room[]>(cacheKey).then((cached) => {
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
        // لا نحدّث الصلاحية إلا لو الفحص نجح فعلًا (null = فشل شبكة)
        if (creator !== null) {
          setCanCreate(creator);
          writeCachedCreator(user.id, creator);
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
    void Promise.all([loadBookLessons(), loadTitles(), loadReadingQuestions(), loadUnitContent(), loadBusuu()]).then(
      ([bl, ti, rq, uc, bu]) => {
        setBookLessons(bl);
        setTitles(ti);
        setReadingQs(rq);
        setUnitContent(uc);
        setBusuuData(bu);
      }
    );
  }, [activeRoom]);

  // Reset lesson/skill selections when source changes
  useEffect(() => {
    setSelectedLessons([]);
    setSelectedSkills([]);
    setLessonFilterCourse('all');
  }, [schedSource]);

  // Scoped Realtime Subscription
  useEffect(() => {
    if (!activeRoom || !user?.id) return;
    let mounted = true;

    const snapKey = `le.room-snap.v1:${activeRoom.id}`;
    const applySnap = (snap: RoomSnapshot) => {
      if (!mounted) return;
      // جلسة كانت شغالة (active) وخلصت دلوقتي → افتح شاشة النتائج أوتوماتيك
      const prev = prevActiveQuizRef.current;
      if (prev && prev.status === 'active' && (!snap.activeQuiz || snap.activeQuiz.id !== prev.id)) {
        const finished =
          snap.finishedQuizzes.find((q) => q.id === prev.id) || { ...prev, status: 'finished' as const };
        setResultsQuiz(finished);
      }
      prevActiveQuizRef.current = snap.activeQuiz;
      setMembers(snap.members);
      setMessages(snap.messages);
      setActiveQuiz(snap.activeQuiz);
      setFinishedQuizzes(snap.finishedQuizzes);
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
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      void supabase.removeChannel(ch);
      channelRef.current = null;
    };
  }, [activeRoom?.id, user?.id, state.displayName, state.soundEnabled]);

  // نثبّت الدردشة عند آخر رسالة (أسفل) بدون أي حركة
  const pinChatToBottom = (smooth = false) => {
    const el = chatScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
  };

  // الدردشة بتفتح دايمًا عند آخر رسالة:
  // • أول فتح للغرفة / الرجوع لتبويب الدردشة → تثبيت فوري عند الأسفل قبل الرسم (مفيش حركة اسكرول).
  // • رسالة جديدة فعلية فقط → نزول ناعم ولو المستخدم واقف في آخر المحادثة.
  useLayoutEffect(() => {
    if (!activeRoom) {
      pinnedRoomRef.current = { roomId: '', pinned: false };
      lastMsgIdRef.current = null;
      return;
    }
    if (roomTab !== 'chat') {
      // خارج الدردشة: خلي التثبيت يحصل تاني لما نرجعلها
      pinnedRoomRef.current.pinned = false;
      return;
    }
    if (messages.length === 0) return;

    const roomId = activeRoom.id;
    const last = messages[messages.length - 1];
    // الرسائل المعروضة لازم تكون لنفس الغرفة (تفادي بقايا غرفة سابقة)
    if (last.room_id !== roomId) return;

    const prevLastId = lastMsgIdRef.current;
    lastMsgIdRef.current = last.id;
    if (pinnedRoomRef.current.roomId !== roomId) {
      pinnedRoomRef.current = { roomId, pinned: false };
    }

    if (!pinnedRoomRef.current.pinned) {
      pinnedRoomRef.current.pinned = true;
      atBottomRef.current = true;
      pinChatToBottom();
      // نعيد التثبيت بعد إطار واحد عشان تغيّر ارتفاع المحتوى (خطوط/صور) ما يسيب الشات في النص
      requestAnimationFrame(() => {
        if (atBottomRef.current) pinChatToBottom();
      });
      return;
    }

    // نعتبره "رسالة جديدة" فقط لو اتضافت لآخر القائمة (مش استبدال كامل للّقطة)
    const isAppend =
      prevLastId !== null && messages.length > 1 && messages[messages.length - 2]?.id === prevLastId;
    if (isAppend && atBottomRef.current) {
      pinChatToBottom(true);
      atBottomRef.current = true;
    }
  }, [messages, roomTab, activeRoom]);

  const handleChatScroll = () => {
    const el = chatScrollRef.current;
    if (!el) return;
    atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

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
            void submitSessionAnswer(activeQuiz.id, activeQuiz.current_index, '', false, true).then((res) => {
              if (res.quiz?.status === 'finished') {
                setResultsQuiz(res.quiz);
                setActiveQuiz(null);
                prevActiveQuizRef.current = null;
              }
            });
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
    () => listSelectableLessons(schedSource, bookLessons, titles, units, busuuData),
    [schedSource, bookLessons, titles, units, busuuData]
  );

  const visibleLessons = useMemo(() => {
    if (schedSource === 'platform' || lessonFilterCourse === 'all') return allLessons;
    return allLessons.filter((l) => l.courseKey === lessonFilterCourse);
  }, [allLessons, schedSource, lessonFilterCourse]);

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
      busuu: busuuData,
    });
  }, [schedSource, selectedLessons, bookLessons, readingQs, platformWords, units, unitContent, busuuData]);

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
      // فشل — ارجع الرسالة المؤقتة و بلّغ المستخدم
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setMsgInput(text);
      showFeedback({ title: 'لم تُرسل الرسالة', message: res.error, tone: 'error' });
    } else if (res.message) {
      setMessages((prev) => prev.map((m) => (m.id === tempId ? res.message! : m)));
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
      busuu: busuuData,
    });
    if (generated.questions.length === 0) {
      showFeedback({ title: 'مفيش أسئلة متاحة', message: 'اختر دروس أو مهارات تانية فيها أسئلة.', tone: 'error' });
      return;
    }

    const defaultTitle = `جلسة ${schedSource === 'book' ? 'الكتاب' : schedSource === 'busuu' ? 'بوسو' : 'المنصة'} · ${toArabicDigits(selectedLessons.length)} دروس`;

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
      setActiveQuiz((prev) =>
        prev && prev.id === quiz.id ? { ...prev, ready_user_ids: quiz.ready_user_ids } : prev
      );
      showFeedback({ title: 'خطأ', message: res.error, tone: 'error' });
    }
  }

  async function handleBeginSession(quiz: RoomQuiz) {
    setBusy(true);
    const res = await beginRoomSession(quiz.id);
    setBusy(false);
    if (res.error) showFeedback({ title: 'لسه مش جاهزين', message: res.error, tone: 'info' });
    else if (res.quiz) {
      setResultsQuiz(null);
      setActiveQuiz(res.quiz);
    }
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
      if (res.quiz.status === 'finished') {
        setResultsQuiz(res.quiz);
        setActiveQuiz(null);
        prevActiveQuizRef.current = null;
      } else {
        setActiveQuiz(res.quiz);
      }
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

  /* ── صفحة إنشاء الجلسة اليومية — صفحة مستقلة بملء الشاشة (زي الغرفة) ─────── */
  if (activeRoom && showScheduler) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center gap-3 border-b border-[var(--border)] px-4 py-3">
          <button
            type="button"
            onClick={() => setShowScheduler(false)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)]"
            aria-label="رجوع للغرفة"
          >
            <ArrowRight className="h-5 w-5" />
          </button>
          <div className="min-w-0">
            <div className="text-[11px] font-extrabold tracking-wide text-[var(--brand)]">{activeRoom.name}</div>
            <h1 className="truncate text-lg font-extrabold text-[var(--text)]">إنشاء الجلسة اليومية</h1>
          </div>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4">
        <div className="card-le flex flex-col gap-5 p-5">
          {/* المصدر بيتحدد تلقائيًا من "مصدر المحتوى" المختار في الإعدادات */}
          <div className="rounded-xl bg-[var(--brand-soft)] px-3.5 py-2.5 text-xs font-bold leading-relaxed text-[var(--brand)]">
            مصدر الأسئلة من الإعدادات:{' '}
            <span className="font-extrabold">
              {schedSource === 'book' ? 'كتاب إبراهيم عادل' : schedSource === 'busuu' ? 'بوسو A1' : 'محتوى المنصة'}
            </span>
            {' — '}لتغييره روح للإعدادات وبدّل «مصدر المحتوى».
          </div>

          {/* Book course filter chip bar */}
          {schedSource === 'book' && (
            <div className="flex flex-wrap gap-1.5">
              {BOOK_COURSE_FILTERS.map((c) => (
                <button
                  key={c.key}
                  type="button"
                  onClick={() => setLessonFilterCourse(c.key)}
                  className={`rounded-full px-3 py-1 text-[11px] font-extrabold ${
                    lessonFilterCourse === c.key
                      ? 'bg-[var(--brand)] text-white'
                      : 'border border-[var(--border)] bg-[var(--surface-soft)] text-[var(--text-muted)]'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}

          {/* 1. Multi-select lessons / units */}
          <div>
            <div className="mb-1.5 flex items-center justify-between text-xs font-bold">
              <span className="text-[var(--text-muted)]">
                ١. اختر درس أو أكتر ({toArabicDigits(selectedLessons.length)} محدد)
              </span>
              {selectedLessons.length > 0 && (
                <button type="button" onClick={() => setSelectedLessons([])} className="text-[var(--rose)] hover:underline">
                  مسح الاختيار
                </button>
              )}
            </div>
            <div className="max-h-64 space-y-1.5 overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface-soft)] p-2">
              {visibleLessons.map((l) => {
                const checked = selectedLessons.includes(l.id);
                return (
                  <div
                    key={l.id}
                    className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-bold ${
                      checked ? 'bg-[var(--brand-soft)] text-[var(--brand)]' : 'bg-[var(--surface)] text-[var(--text)]'
                    }`}
                  >
                    <button type="button" onClick={() => toggleLesson(l.id)} className="flex flex-1 items-center gap-2 text-right">
                      <span
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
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
              })}
            </div>
          </div>

          {/* 3. Dynamically inspected REAL available skills (ZERO fake options!) */}
          <div>
            <span className="mb-1.5 block text-xs font-bold text-[var(--text-muted)]">
              ٢. المهارات المتاحة فعلياً في اختيارك ({toArabicDigits(totalPreviewQuestions)} سؤال متاح)
            </span>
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
                          : 'border-[var(--border)] bg-[var(--surface-soft)] text-[var(--text-muted)]'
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
        </div>
        </div>

        {/* شريط الإجراءات — ثابت في الأسفل زي الغرفة */}
        <div
          className="shrink-0 border-t border-[var(--border)] bg-[var(--glass-strong)] px-4 py-3 backdrop-blur-xl"
          style={{ paddingBottom: 'calc(0.75rem + env(safe-area-inset-bottom))' }}
        >
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || totalPreviewQuestions === 0 || selectedSkills.length === 0}
              onClick={() => void handleScheduleSession()}
              className="btn-brand flex-1 py-3 text-sm"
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
      </div>
    );
  }

  /* ── Inside Active Room View ─────────────────────────────────────────────── */
  if (activeRoom) {
    const readyList = activeQuiz?.ready_user_ids || [];
    const isMeReady = Boolean(user?.id && readyList.includes(user.id));
    const curQ = activeQuiz?.questions?.[activeQuiz.current_index];
    const isMyTurn = !activeQuiz?.current_turn_user_id || activeQuiz.current_turn_user_id === user?.id;
    const turnMember = members.find((m) => m.user_id === activeQuiz?.current_turn_user_id);

    // ترتيب الجلسة الأخيرة (من نتائج الجلسة المنتهية) + تحفيز كل واحد حسب مركزه
    const resultsScores = resultsQuiz?.scores || {};
    const resultsIds =
      resultsQuiz?.attendees && resultsQuiz.attendees.length ? resultsQuiz.attendees : Object.keys(resultsScores);
    const resultsRanking = resultsIds
      .map((uid) => {
        const m = members.find((x) => x.user_id === uid);
        return {
          uid,
          name: m?.display_name || 'عضو',
          points: resultsScores[uid] || 0,
          isMe: uid === user?.id,
        };
      })
      .sort((a, b) => b.points - a.points);

    const ROOM_TABS: Array<{ key: RoomTab; label: string; icon: typeof MessageSquare }> = [
      { key: 'chat', label: 'الدردشة', icon: MessageSquare },
      { key: 'quiz', label: 'الجلسة', icon: Swords },
      { key: 'rank', label: 'الترتيب', icon: Trophy },
    ];

    const missedBanner =
      missedSessions.length > 0 && !catchupSession ? (
        <div className="mt-3 flex items-center justify-between gap-3 rounded-2xl border border-[var(--amber)]/35 bg-[var(--amber-soft)] px-4 py-3">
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
      ) : null;

    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Room Header */}
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border)] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                setActiveRoom(null);
                setConfirmDeleteRoom(false);
                setShowScheduler(false);
              }}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)]"
              aria-label="رجوع للغرف"
            >
              <ArrowRight className="h-5 w-5" />
            </button>
            <div className="min-w-0">
              <h1 className="truncate text-lg font-extrabold text-[var(--text)]">{activeRoom.name}</h1>
              <div className="flex items-center gap-2 text-[11px] font-bold text-[var(--text-muted)]">
                <span className="inline-flex items-center gap-1 text-[var(--mint)]">
                  <span className="h-2 w-2 rounded-full bg-[var(--mint)]" />
                  {toArabicDigits(onlineIds.size || 1)} متصل
                </span>
                <span>·</span>
                <span>{toArabicDigits(members.length)} أعضاء</span>
              </div>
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
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 font-latin text-xs font-extrabold text-[var(--brand)]"
              dir="ltr"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-[var(--mint)]" /> : <Copy className="h-3.5 w-3.5" />}
              <span>{activeRoom.code}</span>
            </button>

            {/* Owner-Only Delete Room Button */}
            {isRoomOwner && (
              <button
                type="button"
                onClick={() => setConfirmDeleteRoom(true)}
                className="flex h-9 w-9 items-center justify-center rounded-xl border border-[var(--rose)]/30 bg-[var(--rose-soft)] text-[var(--rose)]"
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
          <div className="m-4 shrink-0 rounded-2xl border border-[var(--rose)]/40 bg-[var(--rose-soft)] p-4">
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

        {/* منطقة المحتوى — اسكرول داخلي مستقل (زي واتساب: الهيدر والتبويبات ثابتين، والمحتوى هو اللي بيتحرّك) */}
        <div ref={chatScrollRef} onScroll={handleChatScroll} className="min-h-0 flex-1 overflow-y-auto px-4 pb-3">
        {missedBanner}

        {/* Active Catch-Up Runner */}
        {catchupSession && catchupSession.questions[catchupIdx] && (
          <div className="card-le mt-3 border-[var(--amber)]/45 p-5">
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
                  onClick={() => speakOrPlay(catchupSession.questions[catchupIdx].say!)}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-soft)] px-3 py-1 text-xs font-bold text-[var(--brand)]"
                >
                  <Volume2 className="h-4 w-4" />
                  <span>اسمع</span>
                </button>
              </div>
            )}
            <div className="mt-4 grid grid-cols-1 gap-2 sm:grid-cols-2">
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

        {/* Tab 1: Realtime Chat */}
        {roomTab === 'chat' && (
          <div className="flex flex-col gap-3 pt-3">
            <div className="flex flex-col gap-2.5">
              {messages.map((m) => {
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
                // المتصدّر ياخد التوهّج الذهبي على حسابه هو كمان (مش على رسايل الآخرين بس)
                const isLeader = sortedMembers[0]?.user_id === m.user_id && sortedMembers[0]?.competition_points > 0;
                const corner = mine ? 'rounded-bl-sm' : 'rounded-br-sm';
                const tone = isLeader
                  ? `chat-champion chat-champion-banner ${corner}`
                  : mine
                    ? `bg-[var(--brand)] text-white ${corner}`
                    : `bg-[var(--surface-2)] text-[var(--text)] ${corner}`;
                return (
                  <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                    <div className={`relative overflow-hidden rounded-2xl px-3.5 py-2.5 text-sm shadow-xs ${tone}`}>
                      {isLeader && (
                        <span className="chat-champion-shine pointer-events-none absolute inset-0" aria-hidden="true" />
                      )}
                      <div className="relative">
                        {(isLeader || !mine) && (
                          <div className="mb-1 flex items-center gap-1 text-[10px] font-extrabold">
                            {isLeader && (
                              <>
                                <span>👑</span>
                                <span className="rounded-full bg-amber-900/20 px-1.5 py-px text-amber-900">المتصدّر</span>
                              </>
                            )}
                            <span className={isLeader ? 'text-amber-900' : 'text-[var(--brand)]'}>
                              {mine ? 'أنت' : m.sender_name}
                            </span>
                          </div>
                        )}
                        <div className="whitespace-pre-wrap font-semibold leading-relaxed">{m.body}</div>
                        <div
                          className={`mt-1 text-left text-[10px] font-semibold ${
                            isLeader ? 'text-amber-900/70' : mine ? 'text-white/75' : 'text-[var(--text-subtle)]'
                          }`}
                          dir="ltr"
                        >
                          {new Date(m.created_at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
              {typingUser && <div className="text-[11px] font-bold text-[var(--brand)]">{typingUser} يكتب الآن...</div>}
            </div>
          </div>
        )}

        {/* Tab 2: Daily Multi-Skill Session / Ready Lobby (NO delay button!) / Live Quiz */}
        {roomTab === 'quiz' && (
          <div className="flex flex-col gap-4 pt-3">
            {/* Results screen — بعد ما الجلسة تخلص */}
            {resultsQuiz && !activeQuiz ? (
              <div className="card-le flex flex-col gap-4 p-5">
                <div className="flex flex-col items-center gap-1 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[var(--amber-soft)] text-4xl">
                    🏆
                  </div>
                  <h3 className="mt-1 text-lg font-extrabold text-[var(--text)]">خلصت جلسة «{resultsQuiz.title}»!</h3>
                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    {toArabicDigits(resultsQuiz.questions?.length || 0)} سؤال ·{' '}
                    {toArabicDigits(resultsRanking.length)} مشارك
                  </p>
                </div>

                <div className="divide-y divide-[var(--border)] overflow-hidden rounded-2xl border border-[var(--border)]">
                  {resultsRanking.map((r, idx) => {
                    const mo = motivationForRank(idx + 1, resultsRanking.length);
                    const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : null;
                    return (
                      <div
                        key={r.uid}
                        className={`flex items-center justify-between gap-3 px-4 py-3 ${
                          r.isMe ? 'bg-[var(--brand-soft)]' : 'bg-[var(--surface-soft)]'
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-2)] text-sm font-extrabold text-[var(--text-muted)]">
                            {medal || toArabicDigits(idx + 1)}
                          </span>
                          <div className="min-w-0">
                            <div className="truncate text-sm font-extrabold text-[var(--text)]">
                              {r.name}
                              {r.isMe ? ' (أنت)' : ''}
                            </div>
                            <div className="mt-0.5 truncate text-[11px] font-semibold text-[var(--text-muted)]">
                              {mo.emoji} {mo.title} — {mo.note}
                            </div>
                          </div>
                        </div>
                        <span className="shrink-0 text-sm font-extrabold text-[var(--brand)]">
                          {toArabicDigits(r.points)} ن
                        </span>
                      </div>
                    );
                  })}
                </div>

                <button type="button" onClick={() => setResultsQuiz(null)} className="btn-brand w-full py-3 text-sm">
                  تمام، شكراً 🙌
                </button>
              </div>
            ) : /* A. Active Live Quiz */
            activeQuiz && activeQuiz.status === 'active' && curQ ? (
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
                      onClick={() => speakOrPlay(curQ.say!)}
                      className="inline-flex items-center gap-1.5 rounded-full bg-[var(--brand-soft)] px-4 py-1.5 text-xs font-extrabold text-[var(--brand)]"
                    >
                      <Volume2 className="h-4 w-4" />
                      <span>اسمع الصوت</span>
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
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
                      {activeQuiz.source_mode === 'busuu' ? 'بوسو A1' : activeQuiz.source_mode === 'platform' ? 'محتوى المنصة' : 'كتاب إبراهيم عادل'} ·{' '}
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
                  <span className="shrink-0 rounded-xl bg-[var(--mint-soft)] px-3 py-1 text-xs font-extrabold text-[var(--mint)]">
                    جاهز: {toArabicDigits(readyList.length)} / {toArabicDigits(members.length)}
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {members.map((m) => {
                    const ready = readyList.includes(m.user_id);
                    return (
                      <span
                        key={m.user_id}
                        className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${
                          ready ? 'bg-[var(--mint-soft)] text-[var(--mint)]' : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
                        }`}
                      >
                        {ready ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
                        <span>{m.display_name}</span>
                      </span>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={() => void handleToggleReady(activeQuiz)}
                  className={`w-full rounded-xl py-3 text-sm font-extrabold transition-all ${
                    isMeReady ? 'border border-[var(--mint)] bg-[var(--mint-soft)] text-[var(--mint)]' : 'btn-brand'
                  }`}
                >
                  {isMeReady ? 'جاهز ✓ (اضغط للإلغاء)' : 'أنا جاهز ✅'}
                </button>

                <button
                  type="button"
                  disabled={busy || readyList.length < 1}
                  onClick={() => void handleBeginSession(activeQuiz)}
                  className="btn-brand flex w-full items-center justify-center gap-2 py-3.5 text-sm disabled:opacity-60"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>
                    {readyList.length < 1
                      ? 'علّم «أنا جاهز» الأول عشان تبدأ...'
                      : readyList.length >= members.length || members.length <= 1
                        ? 'ابدأ الجلسة الآن (+١٠ مكافأة حضور)'
                        : `ابدأ دلوقتي (${toArabicDigits(readyList.length)} جاهز من ${toArabicDigits(members.length)})`}
                  </span>
                </button>
                {readyList.length >= 1 && readyList.length < members.length && members.length > 1 && (
                  <p className="text-center text-[11px] font-semibold text-[var(--text-muted)]">
                    تستنّى الباقي يدوس «أنا جاهز»؟ تقدر تبدأ فوراً، واللي يلحق يقدر يشارك.
                  </p>
                )}
              </div>
            ) : (
              /* D. Empty State — Owner creates session, members wait */
              <div className="card-le p-6 text-center">
                <Swords className="mx-auto h-12 w-12 text-[var(--brand)]" />
                <h3 className="mt-3 text-lg font-extrabold text-[var(--text)]">مفيش جلسة نشطة دلوقتي</h3>
                {isRoomOwner ? (
                  <>
                    <p className="mt-1 text-xs font-semibold leading-relaxed text-[var(--text-muted)]">
                      بصفتك صاحب الغرفة، اختار دروس ومهارات الجلسة اليومية وجدولها لأصحابك — أول ما تدوس «أنا جاهز» تقدر تبدأ فوراً (لوحدك أو مع أصحابك).
                    </p>
                    <button
                      type="button"
                      onClick={() => setShowScheduler(true)}
                      className="btn-brand mt-5 inline-flex items-center gap-2 px-6 py-3 text-sm"
                    >
                      <CalendarClock className="h-4 w-4" />
                      <span>إنشاء الجلسة اليومية</span>
                    </button>
                  </>
                ) : (
                  <p className="mt-1 text-xs font-semibold leading-relaxed text-[var(--text-muted)]">
                    بانتظار صاحب الغرفة ينشئ الجلسة اليومية ويختار دروسها ومهاراتها — هيوصلك إشعار قبلها بـ ١٠ دقايق!
                  </p>
                )}
                {finishedQuizzes.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setResultsQuiz(finishedQuizzes[0])}
                    className="mt-4 inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-5 py-2.5 text-xs font-extrabold text-[var(--brand)]"
                  >
                    <Trophy className="h-4 w-4" />
                    <span>شوف نتائج آخر جلسة «{finishedQuizzes[0].title}»</span>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Leaderboard */}
        {roomTab === 'rank' && (
          <div className="flex flex-col gap-3 pt-3">
            {members.length > 0 && <PodiumCharacters members={members} currentUserId={user?.id} />}
            <div className="card-le divide-y divide-[var(--border)] overflow-hidden">
              {sortedMembers.map((m, idx) => (
                <div key={m.user_id} className="flex items-center justify-between gap-3 px-4 py-3.5">
                  <div className="flex items-center gap-3">
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-xl text-xs font-extrabold ${
                        idx === 0 ? 'bg-amber-400/25 text-amber-600' : 'bg-[var(--surface-2)] text-[var(--text-muted)]'
                      }`}
                    >
                      {toArabicDigits(idx + 1)}
                    </span>
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-extrabold text-[var(--text)]">
                        <span>{m.user_id === user?.id ? `${m.display_name} (أنت)` : m.display_name}</span>
                        {onlineIds.has(m.user_id) && <span className="h-2 w-2 rounded-full bg-[var(--mint)]" />}
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-[11px] font-semibold text-[var(--text-muted)]">
                        <span className="inline-flex items-center gap-0.5 text-[var(--amber)]">
                          <Flame className="h-3 w-3" />
                          {toArabicDigits(m.streak_days)} يوم التزام
                        </span>
                      </div>
                    </div>
                  </div>
                  <span className="text-sm font-extrabold text-[var(--brand)]">
                    {toArabicDigits(m.competition_points)} ن
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
        </div>

        {/* شريط إرسال الرسالة — ثابت فوق التبويبات */}
        {roomTab === 'chat' && !catchupSession && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendMsg();
            }}
            className="shrink-0 border-t border-[var(--border)] bg-[var(--glass-strong)] px-4 py-2.5 backdrop-blur-xl"
            style={{ paddingBottom: 'calc(0.625rem + env(safe-area-inset-bottom))' }}
          >
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={msgInput}
                onChange={(e) => {
                  setMsgInput(e.target.value);
                  handleTyping();
                }}
                placeholder="اكتب رسالة..."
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
            </div>
          </form>
        )}

        {/* تبويبات الغرفة في الأسفل مكان شريط التنقل السفلي */}
        <nav
          className="shrink-0 border-t border-[var(--border)] bg-[var(--glass-strong)] backdrop-blur-xl"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
          aria-label="تبويبات الغرفة"
        >
          <div className="grid grid-cols-3 gap-1 px-3 py-1.5">
            {ROOM_TABS.map((t) => {
              const Icon = t.icon;
              const active = roomTab === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setRoomTab(t.key)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[11px] font-extrabold transition-all ${
                    active ? 'bg-[var(--brand-soft)] text-[var(--brand)]' : 'text-[var(--text-subtle)]'
                  }`}
                >
                  <Icon className="h-5 w-5" strokeWidth={active ? 2.5 : 2} />
                  <span>{t.label}</span>
                </button>
              );
            })}
          </div>
        </nav>
      </div>
    );
  }

  /* ── صفحة إنشاء غرفة مستقلة ─────────────────────────────────────────────── */
  if (showCreateForm) {
    return (
      <div className="flex flex-col gap-5">
        <PageHeader
          onBack={() => setShowCreateForm(false)}
          title="إنشاء غرفة جديدة"
          eyebrow="الغرف والمنافسة"
          icon={Plus}
          subtitle="سمّي الغرفة وهنولّد لك كود دعوة فوري تشاركه مع أصحابك"
        />

        <div className="card-le flex flex-col gap-3 p-5">
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">اسم الغرفة</span>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="مثلاً: الأصدقاء"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-sm font-semibold outline-none focus:border-[var(--brand)]"
            />
          </label>
          <label className="block">
            <span className="mb-1 block text-xs font-bold text-[var(--text-muted)]">وصف قصير (اختياري)</span>
            <input
              type="text"
              value={newDesc}
              onChange={(e) => setNewDesc(e.target.value)}
              placeholder="مثال: جلسات مراجعة يومية"
              className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-sm font-semibold outline-none focus:border-[var(--brand)]"
            />
          </label>
          {error && <p className="text-xs font-bold text-[var(--rose)]">{error}</p>}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy || !newName.trim()}
              onClick={() => void handleCreate()}
              className="btn-brand flex-1 py-3 text-sm"
            >
              {busy ? 'جاري الإنشاء...' : 'إنشاء وتوليد الكود'}
            </button>
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="rounded-xl border border-[var(--border)] px-4 py-3 text-sm font-bold"
            >
              إلغاء
            </button>
          </div>
        </div>
      </div>
    );
  }

  /* ── Rooms Lobby View ────────────────────────────────────────────────────── */
  return (
    <div className="flex flex-col gap-5">
      <header>
        <h1 className="text-2xl font-extrabold text-[var(--text)]">الغرف والمنافسة</h1>
        <p className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">
          دردشة لحظية + جلسات يومية متعددة الدروس والمهارات + تعويض عادل بسقف ٧٠٪
        </p>
      </header>

      {migrationMissing && (
        <div className="rounded-2xl border border-[var(--amber)]/40 bg-[var(--amber-soft)] p-4 text-xs font-bold leading-relaxed text-[var(--text)]">
          جداول الغرف مش مفعّلة لسه — نفّذ ملفات <code className="font-latin" dir="ltr">supabase/migrations/</code> في SQL Editor.
        </div>
      )}

      <section className="card-le p-5">
        <h2 className="text-sm font-extrabold text-[var(--text)]">انضم لغرفة بكود الدعوة</h2>
        <div className="mt-3 flex gap-2">
          <input
            type="text"
            dir="ltr"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
            placeholder="LE-XXXXXX"
            className="flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-soft)] px-4 py-3 text-center font-latin text-sm font-extrabold tracking-widest text-[var(--text)] outline-none focus:border-[var(--brand)]"
          />
          <button
            type="button"
            disabled={busy || !joinCode.trim()}
            onClick={() => void handleJoin()}
            className="btn-brand shrink-0 px-5 py-3 text-sm"
          >
            انضم
          </button>
        </div>
        {error && <p className="mt-2.5 text-xs font-bold text-[var(--rose)]">{error}</p>}
      </section>

      <section className="card-le p-5">
        {canCreate === null ? (
          <div className="h-12 w-full animate-pulse rounded-xl bg-[var(--surface-2)]" />
        ) : canCreate ? (
          <button
            type="button"
            onClick={() => setShowCreateForm(true)}
            className="btn-brand flex w-full items-center justify-center gap-2 py-3.5 text-sm"
          >
            <Plus className="h-4 w-4" />
            <span>إنشاء غرفة جديدة</span>
          </button>
        ) : (
          <div className="flex items-center gap-3 text-xs font-bold text-[var(--text-muted)]">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface-2)]">
              <Lock className="h-4 w-4 text-[var(--text-subtle)]" />
            </div>
            <span>إنشاء الغرف متاح فقط للحسابات المصرّح لها. تقدر تنضم لأي غرفة عن طريق الكود فوق!</span>
          </div>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-base font-extrabold text-[var(--text)]">غرفي</h2>
        {loading ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <RoomCardSkeleton />
            <RoomCardSkeleton />
          </div>
        ) : rooms.length === 0 ? (
          <div className="card-le p-8 text-center">
            <Users className="mx-auto h-10 w-10 text-[var(--text-subtle)]" />
            <p className="mt-3 text-sm font-bold text-[var(--text-muted)]">لسه مش منضم لأي غرفة — اطلب الكود من صديقك!</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {rooms.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setActiveRoom(r);
                  setRoomTab('chat');
                }}
                className="card-le flex items-center justify-between gap-3 p-4 text-right transition-all hover:border-[var(--brand)]/40"
              >
                <div>
                  <div className="text-sm font-extrabold text-[var(--text)]">{r.name}</div>
                  {r.description && <div className="mt-0.5 text-xs font-semibold text-[var(--text-muted)]">{r.description}</div>}
                  <div className="mt-1.5 inline-block rounded-md bg-[var(--brand-soft)] px-2 py-0.5 font-latin text-[11px] font-extrabold text-[var(--brand)]" dir="ltr">
                    {r.code}
                  </div>
                </div>
                <MessageSquare className="h-5 w-5 shrink-0 text-[var(--brand)]" />
              </button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
