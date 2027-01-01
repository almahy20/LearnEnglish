import type {
  Room,
  RoomMember,
  RoomMessage,
  RoomQuiz,
  RoomQuizQuestion,
  WorkMode,
} from '@/types';
import { supabase } from './supabase';

export async function checkCanCreateRoom(): Promise<boolean | null> {
  const { data, error } = await supabase.rpc('is_room_creator');
  // null = تعذّر الفحص (شبكة/خطأ) — لا نعتبرها "غير مصرّح" عشان ما نخبّيش الزر
  if (error) return null;
  return Boolean(data);
}

export async function fetchMyRooms(userId: string): Promise<{ rooms: Room[]; migrationMissing?: boolean }> {
  const { data: memberships, error } = await supabase
    .from('room_members')
    .select('room_id')
    .eq('user_id', userId);

  if (error) {
    const missing =
      error.code === '42P01' ||
      error.message.includes('room_members') ||
      error.message.includes('does not exist');
    return { rooms: [], migrationMissing: missing };
  }

  const ids = (memberships || []).map((m) => m.room_id as string);
  if (ids.length === 0) return { rooms: [] };

  const { data: rooms } = await supabase
    .from('rooms')
    .select('*')
    .in('id', ids)
    .order('created_at', { ascending: false });

  return { rooms: (rooms || []) as Room[] };
}

export async function createRoom(name: string, description: string, dailyTarget = 20): Promise<{ room?: Room; error?: string }> {
  const { data, error } = await supabase.rpc('create_room', {
    p_name: name,
    p_description: description,
    p_daily_target: dailyTarget,
  });
  if (error) {
    if (error.message.includes('not_authorized_to_create_room')) {
      return { error: 'إنشاء الغرف مفعّل فقط للحسابات المصرّح لها من إدارة المنصة.' };
    }
    return { error: error.message };
  }
  return { room: data as Room };
}

export async function deleteRoom(roomId: string): Promise<{ ok: boolean; error?: string }> {
  const { error } = await supabase.rpc('delete_room', { p_room_id: roomId });
  if (error) {
    if (error.message.includes('only_room_owner_can_delete')) {
      return { ok: false, error: 'صاحب الغرفة فقط هو اللي يقدر يحذفها.' };
    }
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

export async function joinRoomByCode(code: string): Promise<{ room?: Room; error?: string }> {
  const { data, error } = await supabase.rpc('join_room_by_code', { p_code: code });
  if (error) {
    if (error.message.includes('room_not_found')) {
      return { error: 'مفيش غرفة بالكود ده — تأكد من الحروف وجرّب تاني.' };
    }
    return { error: error.message };
  }
  return { room: data as Room };
}

export async function fetchRoomSnapshot(roomId: string): Promise<{
  members: RoomMember[];
  messages: RoomMessage[];
  activeQuiz: RoomQuiz | null;
  finishedQuizzes: RoomQuiz[];
}> {
  const [membersRes, messagesRes, activeRes, finishedRes] = await Promise.all([
    supabase
      .from('room_members')
      .select('*')
      .eq('room_id', roomId)
      .order('competition_points', { ascending: false }),
    supabase
      .from('room_messages')
      .select('*')
      .eq('room_id', roomId)
      .order('created_at', { ascending: true })
      .limit(120),
    supabase
      .from('room_quizzes')
      .select('*')
      .eq('room_id', roomId)
      .in('status', ['active', 'lobby'])
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('room_quizzes')
      .select('*')
      .eq('room_id', roomId)
      .eq('status', 'finished')
      .order('ended_at', { ascending: false })
      .limit(10),
  ]);

  return {
    members: (membersRes.data || []) as RoomMember[],
    messages: (messagesRes.data || []) as RoomMessage[],
    activeQuiz: (activeRes.data as RoomQuiz | null) || null,
    finishedQuizzes: (finishedRes.data || []) as RoomQuiz[],
  };
}

export async function sendRoomMessage(
  roomId: string,
  userId: string,
  senderName: string,
  body: string
): Promise<{ message?: RoomMessage; error?: string }> {
  const { data, error } = await supabase
    .from('room_messages')
    .insert({
      room_id: roomId,
      user_id: userId,
      sender_name: senderName,
      body: body.trim(),
      kind: 'text',
    })
    .select()
    .single();
  if (error) return { error: error.message };
  return { message: data as RoomMessage };
}

export async function scheduleRoomSession(params: {
  roomId: string;
  title: string;
  sourceMode: WorkMode;
  courseKey: string | null;
  checkpointNum: number;
  selectedSkills: string[];
  selectedLessons: string[];
  questions: RoomQuizQuestion[];
  scheduledAtIso: string;
}): Promise<{ quiz?: RoomQuiz; error?: string; migrationMissing?: boolean }> {
  const { data, error } = await supabase.rpc('schedule_room_session', {
    p_room_id: params.roomId,
    p_title: params.title,
    p_source_mode: params.sourceMode,
    p_course_key: params.sourceMode === 'book' ? params.courseKey : null,
    p_checkpoint_num: params.checkpointNum,
    p_questions: params.questions,
    p_scheduled_at: params.scheduledAtIso,
    p_selected_skills: params.selectedSkills,
    p_selected_lessons: params.selectedLessons,
  });
  if (error) {
    const missing = error.message.includes('schedule_room_session') || error.code === '42883';
    return {
      error: missing
        ? 'شغّل ملف التحديث supabase/migrations/20261230000200_room_sessions_cumulative.sql في Supabase SQL Editor.'
        : error.message.includes('only_room_owner_can_schedule')
          ? 'صاحب الغرفة فقط هو اللي يقدر ينشئ جلسة يومية.'
          : error.message,
      migrationMissing: missing,
    };
  }
  return { quiz: data as RoomQuiz };
}

export async function toggleSessionReady(quizId: string, ready: boolean): Promise<{ quiz?: RoomQuiz; error?: string }> {
  const { data, error } = await supabase.rpc('toggle_session_ready', {
    p_quiz_id: quizId,
    p_ready: ready,
  });
  if (error) return { error: error.message };
  return { quiz: data as RoomQuiz };
}

export async function beginRoomSession(quizId: string): Promise<{ quiz?: RoomQuiz; error?: string }> {
  const { data, error } = await supabase.rpc('begin_room_session', { p_quiz_id: quizId });
  if (error) {
    if (error.message.includes('no_ready_players') || error.message.includes('need_at_least_two_players')) {
      return { error: 'محتاج عضو واحد على الأقل يضغط «أنا جاهز» الأول عشان الجلسة تبدأ!' };
    }
    return { error: error.message };
  }
  return { quiz: data as RoomQuiz };
}

export async function submitSessionAnswer(
  quizId: string,
  questionIndex: number,
  answerText: string,
  isCorrect: boolean,
  isTimeout = false
): Promise<{ quiz?: RoomQuiz; error?: string }> {
  const { data, error } = await supabase.rpc('submit_session_answer', {
    p_quiz_id: quizId,
    p_question_index: questionIndex,
    p_answer_text: answerText,
    p_is_correct: isCorrect,
    p_is_timeout: isTimeout,
  });
  if (error) return { error: error.message };
  return { quiz: data as RoomQuiz };
}

export async function submitMissedSessionCatchup(
  quizId: string,
  correctCount: number
): Promise<{ quiz?: RoomQuiz; error?: string }> {
  const { data, error } = await supabase.rpc('submit_missed_session_catchup', {
    p_quiz_id: quizId,
    p_correct_count: correctCount,
  });
  if (error) return { error: error.message };
  return { quiz: data as RoomQuiz };
}
