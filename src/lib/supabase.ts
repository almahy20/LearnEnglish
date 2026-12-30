import { createClient } from '@supabase/supabase-js';

// Same Supabase project & publishable/anon key already used in cloud.js.
// No secret/service_role key anywhere in the browser.
export const SUPABASE_URL = 'https://lwidkpzpcfyncmhvwizr.supabase.co';
export const SUPABASE_ANON_KEY = 'sb_publishable_PKT0lj_seHaDgGBKO_r_Og_zoHsYx6W';

export const COACH_FN_URL = `${SUPABASE_URL}/functions/v1/coach`;
export const STT_FN_URL = `${SUPABASE_URL}/functions/v1/stt`;
export const PUSH_FN_URL = `${SUPABASE_URL}/functions/v1/push`;

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'le.supabase.auth',
  },
  realtime: {
    params: {
      eventsPerSecond: 10,
    },
  },
});
