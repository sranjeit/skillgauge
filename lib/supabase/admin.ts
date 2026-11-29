import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { publicEnv, serverEnv } from '@/lib/env';

// SERVICE ROLE client. Bypasses RLS. Use only in server route handlers
// after the caller's admin role has been verified. Never import in client code.
export function createSupabaseServiceClient() {
  return createClient(publicEnv.supabaseUrl(), serverEnv.serviceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
