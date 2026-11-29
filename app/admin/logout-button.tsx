'use client';

import { useRouter } from 'next/navigation';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';

export function LogoutButton() {
  const router = useRouter();
  async function logout() {
    await createSupabaseBrowserClient().auth.signOut();
    router.replace('/admin/login');
    router.refresh();
  }
  return (
    <button onClick={logout} className="rounded border px-3 py-1 text-sm hover:bg-slate-100">
      Sign out
    </button>
  );
}
