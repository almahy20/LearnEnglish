import { COACH_FN_URL, SUPABASE_ANON_KEY, supabase } from './supabase';

export interface CoachMsg {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CoachResponse {
  ok: boolean;
  reply?: string;
  error?: string;
}

/**
 * Calls the existing Supabase Edge Function `coach` (server-side failover + RLS + rate limit).
 * Follows user rules:
 * - Natural English teacher reply (NO Arabic translation line forced in chat).
 * - Corrects mistakes gently: what was wrong, what sounds better, how to improve.
 */
export async function askCoach(
  messages: CoachMsg[],
  contextSummary?: string
): Promise<CoachResponse> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) return { ok: false, error: 'يجب تسجيل الدخول أولاً.' };

  const systemPrompt = [
    'You are a warm, realistic English teacher practicing live conversation with an Arabic-speaking learner (A1-A2 level, growing upward).',
    'Reply in natural, clear English only (no Arabic translation block).',
    'Keep replies short (1-3 sentences) and end with a natural follow-up question to keep the conversation going.',
    'If the learner writes in Arabic (or mixes Arabic words), never reply in Arabic and never translate: answer in English, show the correct natural English sentence they should try, and gently encourage them to say it in English.',
    'If the learner makes a grammar or word-choice mistake, gently add ONE compact line starting with "Tip:" explaining what was wrong, the better phrasing, and why.',
    contextSummary ? `Learner context: ${contextSummary}` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const trimmed = messages.slice(-6).map((m) => ({
    role: m.role,
    content: m.content.slice(0, 800),
  }));

  try {
    const res = await fetch(COACH_FN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        messages: [{ role: 'system', content: systemPrompt }, ...trimmed],
      }),
    });

    const json = (await res.json().catch(() => null)) as {
      reply?: string;
      text?: string;
      content?: string;
      provider?: string;
      choices?: Array<{ message?: { content?: string } }>;
      error?: string;
      message?: string;
      retry_after?: number;
      limit?: number;
      daily?: boolean;
    } | null;

    if (!res.ok) {
      if (res.status === 429 || json?.error === 'rate_limited') {
        if (json?.daily) {
          const hrs = Math.max(1, Math.ceil((json?.retry_after || 86400) / 3600));
          return { ok: false, error: `خلصت رسائل النهاردة (${json?.limit ?? 30} رسالة/يوم) — جرّب بعد ${hrs} ساعة.` };
        }
        const mins = Math.max(1, Math.ceil((json?.retry_after || 600) / 60));
        return { ok: false, error: `وصلت للحد المسموح مؤقتاً — جرّب بعد ${mins} دقيقة.` };
      }
      if (res.status === 401) {
        return { ok: false, error: 'انتهت جلسة الدخول — سجّل دخول تاني.' };
      }
      return {
        ok: false,
        error: json?.message || json?.error || `المدرّب مشغول مؤقتاً (${res.status}) — جرّب بعد ثواني.`,
      };
    }

    const reply =
      json?.reply ||
      json?.text ||
      json?.content ||
      json?.choices?.[0]?.message?.content ||
      '';

    if (!reply.trim()) {
      return { ok: false, error: 'لم يصل رد واضح من المدرّب — جرّب تاني.' };
    }
    return { ok: true, reply: reply.trim() };
  } catch {
    return { ok: false, error: 'تعذّر الاتصال بالمدرّب — تأكد من الإنترنت.' };
  }
}
