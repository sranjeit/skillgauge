import Link from 'next/link';
import { cookies } from 'next/headers';
import { requireAdmin } from '@/lib/auth/admin';
import { LogoutButton } from './logout-button';

const NAV = [
  { href: '/admin', label: 'Dashboard' },
  { href: '/admin/employees', label: 'Employees' },
  { href: '/admin/departments', label: 'Departments' },
  { href: '/admin/question-bank', label: 'Question Bank' },
  { href: '/admin/exam-setup', label: 'Examination Setup' },
  { href: '/admin/live', label: 'Live Examination' },
  { href: '/admin/reports', label: 'Results & Reports' },
  { href: '/admin/settings', label: 'Admin Settings' },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // If the user is on /admin/login, do not enforce admin check or render admin chrome
  // Next.js layout wraps all sub-routes, so we check if there are auth cookies or render login directly
  const cookieStore = cookies();
  const hasAuthToken = cookieStore.getAll().some((c) => c.name.includes('-auth-token'));

  if (!hasAuthToken) {
    // If not authenticated, allow children (e.g. /admin/login) to render freely
    return <>{children}</>;
  }

  let admin;
  try {
    admin = await requireAdmin();
  } catch (err) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen">
      <aside className="w-60 shrink-0 bg-navy-dark p-4 text-slate-100">
        <div className="mb-6 text-lg font-semibold">SkillGauge</div>
        <nav className="space-y-1">
          {NAV.map((item) => (
            <Link key={item.href} href={item.href} className="block rounded px-3 py-2 text-sm hover:bg-navy">
              {item.label}
            </Link>
          ))}
        </nav>
      </aside>
      <div className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b bg-white px-6 py-3">
          <span className="text-sm text-slate-600">
            {admin.full_name} · {admin.role === 'super_admin' ? 'Super Admin' : 'Coordinator'}
          </span>
          <LogoutButton />
        </header>
        <main className="flex-1 p-6">{children}</main>
      </div>
    </div>
  );
}
