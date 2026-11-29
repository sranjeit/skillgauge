import 'server-only';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type AdminProfile = {
  id: string;
  full_name: string;
  role: 'super_admin' | 'coordinator';
};

// Returns the active admin profile or redirects to login.
// Every admin page and admin API must call this or an equivalent check.
export async function requireAdmin(): Promise<AdminProfile> {
  const supabase = createSupabaseServerClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect('/admin/login');

  const { data: profile } = await supabase
    .from('admin_profiles')
    .select('id, full_name, role, is_active')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    redirect('/admin/login?error=not_authorised');
  }
  return { id: profile.id, full_name: profile.full_name, role: profile.role };
}
