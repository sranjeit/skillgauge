import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';

const MOBILE_UA = /android|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile/i;

export default async function Home() {
  try {
    const supabase = createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    if (data.user) redirect('/admin');
  } catch {
    // Fall through to device-based redirect
  }

  const ua = headers().get('user-agent') || '';
  if (MOBILE_UA.test(ua)) {
    redirect('/join');
  }
  redirect('/admin/login');
}
