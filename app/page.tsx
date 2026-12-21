import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { getEmployeeFromCookie } from '@/lib/security';

const MOBILE_UA = /android|iphone|ipad|ipod|blackberry|iemobile|opera mini|mobile/i;

export default async function Home() {
  try {
    const supabase = createSupabaseServerClient();
    const { data } = await supabase.auth.getUser();
    if (data.user) redirect('/admin');
  } catch {
    // Fall through
  }

  try {
    const emp = await getEmployeeFromCookie();
    if (emp) redirect('/employee/dashboard');
  } catch {
    // Fall through
  }

  const ua = headers().get('user-agent') || '';
  if (MOBILE_UA.test(ua)) {
    redirect('/employee/login');
  }
  redirect('/admin/login');
}
