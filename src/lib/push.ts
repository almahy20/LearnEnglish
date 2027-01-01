import { PUSH_FN_URL, SUPABASE_ANON_KEY, supabase } from './supabase';

/* توكن الجلسة الحالي — دالة push بقت تتحقق منه ومش بتثق في user_id الجاي من العميل */
async function authHeaders(): Promise<Record<string, string>> {
  try {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    return token ? { Authorization: `Bearer ${token}` } : {};
  } catch {
    return {};
  }
}

// VAPID public key — لازم يطابق VAPID_PUBLIC_KEY في أسرار دالة push.
export const VAPID_PUBLIC_KEY =
  'BAbfvPh1VNULvhP38Mo79EtqWPaVat1LehS6CijqUfWX4V5_T-FVZpdtflKhEKeYrs9xSFVHb2oIOL7XRTfFfT8';

export function pushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function getPushPermission(): NotificationPermission | 'unsupported' {
  if (!pushSupported()) return 'unsupported';
  try {
    return Notification.permission;
  } catch {
    return 'unsupported';
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const buf = new ArrayBuffer(raw.length);
  const output = new Uint8Array(buf);
  for (let i = 0; i < raw.length; i++) output[i] = raw.charCodeAt(i);
  return output;
}

export async function subscribeToPush(userId: string): Promise<{ ok: boolean; message: string }> {
  if (!pushSupported()) {
    return {
      ok: false,
      message: 'متصفحك الحالي مش بيدعم إشعارات الخلفية (على iPhone لازم تضيف المنصة للشاشة الرئيسية أولاً).',
    };
  }

  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      return { ok: false, message: 'الإشعارات مقفولة من إعدادات المتصفح.' };
    }

    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
      });
    }

    const res = await fetch(PUSH_FN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        ...(await authHeaders()),
      },
      body: JSON.stringify({
        action: 'subscribe',
        user_id: userId,
        tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo',
        subscription: sub.toJSON(),
      }),
    });

    if (!res.ok) {
      return { ok: false, message: 'تعذّر حفظ اشتراك الإشعارات على السيرفر — جرّب تاني.' };
    }

    return {
      ok: true,
      message: 'تم تفعيل الإشعارات! هتوصلك رسالة تذكير قبل الجلسة بـ ١٠ دقايق وعند بدئها.',
    };
  } catch (e) {
    return {
      ok: false,
      message: e instanceof Error ? e.message : 'تعذّر تفعيل الإشعارات حالياً.',
    };
  }
}

export async function unsubscribeFromPush(): Promise<{ ok: boolean }> {
  if (!pushSupported()) return { ok: false };
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return { ok: true };
    const endpoint = sub.endpoint;
    await sub.unsubscribe();
    await fetch(PUSH_FN_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: SUPABASE_ANON_KEY,
        ...(await authHeaders()),
      },
      body: JSON.stringify({ action: 'unsubscribe', endpoint }),
    });
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
