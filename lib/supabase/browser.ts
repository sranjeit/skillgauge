import { createBrowserClient } from '@supabase/ssr';
import { publicEnv } from '@/lib/env';

// Uses only the public anon key. RLS limits what it can read.
export function createSupabaseBrowserClient() {
  return createBrowserClient(publicEnv.supabaseUrl(), publicEnv.supabaseAnonKey());
}
