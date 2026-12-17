import 'server-only';
import { redirect } from 'next/navigation';
import { createSupabaseServerClient } from '@/lib/supabase/server';

export type AdminProfile = {
  id: string;
  full_name: string;
  role: 'super_admin' | 'coordinator';
};

export class UnauthorizedError extends Error {
  constructor(message = 'Unauthorized') {
    super(message);
    this.name = 'UnauthorizedError';
  }
}

async function getActiveAdminProfile(): Promise<
  | { ok: true; profile: AdminProfile }
  | { ok: false; reason: 'unauthenticated' | 'not_authorised' }
> {
  const supabase = createSupabaseServerClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) return { ok: false, reason: 'unauthenticated' };

  const { data: profile } = await supabase
    .from('admin_profiles')
    .select('id, full_name, role, is_active')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (!profile || !profile.is_active) {
    await supabase.auth.signOut();
    return { ok: false, reason: 'not_authorised' };
  }
  return { ok: true, profile: { id: profile.id, full_name: profile.full_name, role: profile.role } };
}

// Returns the active admin profile or redirects to login.
// Every admin page must call this or an equivalent check.
export async function requireAdmin(): Promise<AdminProfile> {
  const result = await getActiveAdminProfile();
  if (!result.ok) {
    redirect(
      result.reason === 'not_authorised'
        ? '/admin/login?error=not_authorised'
        : '/admin/login',
    );
  }
  return result.profile;
}

// Returns the active admin profile or throws UnauthorizedError for API routes.
export async function requireAdminApi(): Promise<AdminProfile> {
  const result = await getActiveAdminProfile();
  if (!result.ok) {
    throw new UnauthorizedError();
  }
  return result.profile;
}
