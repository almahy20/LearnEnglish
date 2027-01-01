import type { AppProgressState, MistakeEntry, WordProgress } from '@/types';
import { computeWordCloudState } from './srs';
import { supabase } from './supabase';

export async function pullProgressFromCloud(
  userId: string,
  local: AppProgressState
): Promise<{ state: AppProgressState; applied: number }> {
  let applied = 0;
  const words: Record<string, WordProgress> = { ...local.words };
  const lessons = { ...local.lessons };
  const mistakes = { ...local.mistakes };
  let streak = local.streak;
  let lastDay = local.lastDay;
  let days = { ...local.days };

  const [wordsRes, lessonsRes, bookRes, statsRes] = await Promise.all([
    supabase
      .from('user_word_progress')
      .select('word_id,mastery_state,attempts,correct,rev,last_reviewed_at,box,recall,produce,seen,bad,lapses,due_on')
      .eq('user_id', userId),
    supabase.from('lesson_progress').select('lesson_id,status,score,completed_at').eq('user_id', userId),
    supabase.from('user_book').select('item_id,wrong,mistake_count,rule,last_seen').eq('user_id', userId),
    supabase.from('user_stats').select('streak,last_day,days').eq('user_id', userId).maybeSingle(),
  ]);

  if (wordsRes.data) {
    for (const row of wordsRes.data) {
      const id = String(row.word_id);
      const cur = words[id];
      if (cur?.dirty) continue;
      const remoteRev = Number(row.rev || 0);
      if (!cur || remoteRev > cur.rev) {
        words[id] = {
          box: Number(row.box ?? -1),
          recall: Number(row.recall || 0),
          produce: Number(row.produce || 0),
          seen: Number(row.seen || 0),
          bad: Number(row.bad || 0),
          lapses: Number(row.lapses || 0),
          reps: Number(row.attempts || 0),
          ok: Number(row.correct || 0),
          due: row.due_on || null,
          last: row.last_reviewed_at ? String(row.last_reviewed_at).slice(0, 10) : null,
          rev: remoteRev,
          dirty: false,
        };
        applied++;
      }
    }
  }

  if (lessonsRes.data) {
    for (const row of lessonsRes.data) {
      const id = String(row.lesson_id);
      const at = row.completed_at ? Date.parse(row.completed_at) : Date.now();
      if (row.status === 'completed' && (!lessons[id] || at > lessons[id].at)) {
        lessons[id] = {
          done: true,
          score: row.score != null ? Number(row.score) : undefined,
          at,
        };
        applied++;
      }
    }
  }

  if (bookRes.data) {
    for (const row of bookRes.data) {
      const id = String(row.item_id);
      const rule = String(row.rule || '');
      const t = row.last_seen ? Date.parse(row.last_seen) : Date.now();
      if (rule === '__deleted__') {
        if (!mistakes[id] || mistakes[id].t <= t) delete mistakes[id];
        continue;
      }
      let unpacked: { q?: string; a?: string; e?: string; r?: string; k?: string } | null = null;
      if (rule.startsWith('{')) {
        try {
          unpacked = JSON.parse(rule);
        } catch {
          unpacked = null;
        }
      }
      const cur = mistakes[id];
      const remoteCount = Math.max(0, Number(row.mistake_count || 0));
      if (!cur || remoteCount > cur.count) {
        const said = unpacked?.a || String(row.wrong || '');
        const right = unpacked?.e || '';
        if (said || right) {
          mistakes[id] = {
            id,
            q: unpacked?.q || said || id,
            said,
            right,
            reason: unpacked?.r || '',
            kind: unpacked?.k || 'recall',
            count: Math.max(cur?.count || 0, remoteCount),
            t: Math.max(cur?.t || 0, t),
          };
          applied++;
        }
      }
    }
  }

  if (statsRes.data) {
    const remoteDays = (statsRes.data.days || {}) as Record<string, number>;
    const mergedDays: Record<string, number> = { ...days };
    for (const [k, v] of Object.entries(remoteDays)) {
      mergedDays[k] = Math.max(mergedDays[k] || 0, Number(v || 0));
    }
    days = mergedDays;
    streak = Math.max(streak, Number(statsRes.data.streak || 0));
    if (statsRes.data.last_day && (!lastDay || statsRes.data.last_day > lastDay)) {
      lastDay = statsRes.data.last_day;
    }
  }

  return {
    state: {
      ...local,
      words,
      lessons,
      mistakes,
      days,
      streak,
      lastDay,
      lastSyncAt: Date.now(),
    },
    applied,
  };
}

export async function pushProgressToCloud(
  userId: string,
  state: AppProgressState
): Promise<{ ok: boolean; pushed: number; state: AppProgressState; error?: string }> {
  try {
    const dirtyWords = Object.entries(state.words).filter(([, w]) => w.dirty);
    if (dirtyWords.length > 0) {
      const payload = dirtyWords.map(([id, w]) => ({
        user_id: userId,
        word_id: id,
        mastery_state: computeWordCloudState(w),
        attempts: w.reps,
        correct: w.ok,
        rev: w.rev,
        last_reviewed_at: w.last ? new Date(`${w.last}T00:00:00Z`).toISOString() : null,
        box: w.box,
        recall: w.recall,
        produce: w.produce,
        seen: w.seen,
        bad: w.bad,
        lapses: w.lapses,
        due_on: w.due,
      }));
      const { error } = await supabase
        .from('user_word_progress')
        .upsert(payload, { onConflict: 'user_id,word_id' });
      if (error) return { ok: false, pushed: 0, state, error: error.message };
    }

    const doneLessons = Object.entries(state.lessons).filter(([, l]) => l.done);
    if (doneLessons.length > 0) {
      const payload = doneLessons.map(([id, l]) => ({
        user_id: userId,
        lesson_id: id.slice(0, 64),
        status: 'completed',
        score: l.score != null ? Math.max(0, Math.min(100, l.score)) : null,
        completed_at: new Date(l.at || Date.now()).toISOString(),
      }));
      const { error } = await supabase.from('lesson_progress').upsert(payload, { onConflict: 'user_id,lesson_id' });
      if (error) return { ok: false, pushed: 0, state, error: error.message };
    }

    // نرفع بس الأخطاء اللي اتغيّرت محلياً (dirty !== false) بدل ما نرفع الكل كل مرة.
    // (ملاحظة: القديمة بدون علم dirty تُرفع مرة واحدة ثم تُعلَّم نظيفة.)
    const mistakeRows = Object.values(state.mistakes)
      .filter((m) => m.dirty !== false)
      .map((m) => ({
        user_id: userId,
        item_id: m.id.slice(0, 120),
        wrong: m.said ? m.said.slice(0, 300) : null,
        mistake_count: Math.min(9999, Math.max(1, Math.floor(m.count || 1))),
        rule: JSON.stringify({
          q: (m.q || '').slice(0, 100),
          a: (m.said || '').slice(0, 100),
          e: (m.right || '').slice(0, 100),
          r: (m.reason || '').slice(0, 80),
          k: (m.kind || '').slice(0, 12),
        }),
        last_seen: new Date(m.t || Date.now()).toISOString(),
      }));
    if (mistakeRows.length > 0) {
      const { error } = await supabase.from('user_book').upsert(mistakeRows, { onConflict: 'user_id,item_id' });
      if (error) return { ok: false, pushed: 0, state, error: error.message };
    }

    // ارفع المحذوفات من دفتر الأخطاء عشان ما ترجعش تاني من السحابة.
    // بنمسح العلامة محلياً بس لو الرفع نجح فعلاً، وإلا بنسيبها تتحاول تاني في المزامنة الجاية.
    const deletedIds = Object.keys(state.bookDeleted || {});
    let deletionsPushed = true;
    if (deletedIds.length > 0) {
      const delRows = deletedIds.map((id) => ({
        user_id: userId,
        item_id: id.slice(0, 120),
        wrong: null,
        mistake_count: 0,
        rule: '__deleted__',
        last_seen: new Date(state.bookDeleted[id] || Date.now()).toISOString(),
      }));
      const { error } = await supabase.from('user_book').upsert(delRows, { onConflict: 'user_id,item_id' });
      if (error) deletionsPushed = false;
    }

    await supabase.from('user_stats').upsert(
      {
        user_id: userId,
        streak: state.streak,
        last_day: state.lastDay,
        days: state.days,
      },
      { onConflict: 'user_id' }
    );

    const cleanedWords: Record<string, WordProgress> = { ...state.words };
    for (const [id] of dirtyWords) {
      cleanedWords[id] = { ...cleanedWords[id], dirty: false };
    }

    const cleanedMistakes: Record<string, MistakeEntry> = { ...state.mistakes };
    for (const m of Object.values(cleanedMistakes)) {
      if (m.dirty !== false) cleanedMistakes[m.id] = { ...m, dirty: false };
    }

    return {
      ok: true,
      pushed: dirtyWords.length,
      state: {
        ...state,
        words: cleanedWords,
        mistakes: cleanedMistakes,
        bookDeleted: deletionsPushed ? {} : state.bookDeleted,
        lastSyncAt: Date.now(),
      },
    };
  } catch (e) {
    return {
      ok: false,
      pushed: 0,
      state,
      error: e instanceof Error ? e.message : 'sync_error',
    };
  }
}


