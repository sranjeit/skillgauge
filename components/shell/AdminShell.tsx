'use client';

import { useCallback, useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  LayoutDashboard,
  Users,
  Building2,
  BookOpen,
  ClipboardList,
  Radio,
  BarChart3,
  Settings,
  Menu,
  X,
  LogOut,
} from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';
import { CompanyLogo, Logo } from '@/components/ui/Logo';
import { Pill } from '@/components/ui/Pill';
import { Button } from '@/components/ui/Button';

const NAV = [
  { href: '/admin', label: 'Dashboard', Icon: LayoutDashboard, exact: true },
  { href: '/admin/employees', label: 'Employees', Icon: Users },
  { href: '/admin/departments', label: 'Departments', Icon: Building2 },
  { href: '/admin/exams', label: 'Question Bank', Icon: BookOpen },
  { href: '/admin/exam-setup', label: 'Examination Setup', Icon: ClipboardList },
  { href: '/admin/sessions', label: 'Live Examination', Icon: Radio },
  { href: '/admin/reports', label: 'Results and Reports', Icon: BarChart3 },
  { href: '/admin/settings', label: 'Admin Settings', Icon: Settings },
];

function getPageTitle(pathname: string): string {
  const match = NAV.find((n) => (n.exact ? pathname === n.href : pathname.startsWith(n.href)));
  return match ? match.label : 'Admin';
}

export function AdminShell({
  adminName,
  adminRole,
  children,
}: {
  adminName: string;
  adminRole: 'super_admin' | 'coordinator';
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [navCounts, setNavCounts] = useState<{ employeesPending: number; liveSessionsActive: number }>({
    employeesPending: 0,
    liveSessionsActive: 0,
  });

  const loadNavCounts = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/nav-counts');
      if (res.ok) {
        const json = await res.json();
        setNavCounts({
          employeesPending: Number(json.employeesPending || 0),
          liveSessionsActive: Number(json.liveSessionsActive || 0),
        });
      }
    } catch {
      // Ignore transient network errors
    }
  }, []);

  useEffect(() => {
    if (pathname.startsWith('/admin/live/')) return;
    loadNavCounts();
    const timer = setInterval(loadNavCounts, 15000);
    const onRefresh = () => loadNavCounts();
    window.addEventListener('sg-nav-counts-refresh', onRefresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener('sg-nav-counts-refresh', onRefresh);
    };
  }, [pathname, loadNavCounts]);

  // Full-screen projector routes render without sidebar or top bar
  if (pathname.startsWith('/admin/live/')) {
    return <>{children}</>;
  }

  async function signOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    router.replace('/admin/login');
    router.refresh();
  }

  const pageTitle = getPageTitle(pathname);

  const navList = (
    <nav aria-label="Admin navigation" className="space-y-1">
      {NAV.map(({ href, label, Icon, exact }) => {
        const active = exact ? pathname === href : pathname.startsWith(href);
        const badgeCount =
          href === '/admin/employees'
            ? navCounts.employeesPending
            : href === '/admin/sessions'
              ? navCounts.liveSessionsActive
              : 0;
        const badgeCls =
          href === '/admin/employees'
            ? 'bg-amber-400 text-slate-950'
            : 'bg-emerald-400 text-slate-950';
        return (
          <Link
            key={href}
            href={href}
            onClick={() => setDrawerOpen(false)}
            className={`flex min-h-[40px] items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors duration-150 ${
              active ? 'bg-navy-light text-white' : 'text-slate-200 hover:bg-navy-dark hover:text-white'
            }`}
          >
            <span className="flex items-center gap-3 min-w-0">
              <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span className="truncate">{label}</span>
            </span>
            {badgeCount > 0 && (
              <span
                className={`inline-flex min-w-[20px] shrink-0 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${badgeCls}`}
                aria-label={`${badgeCount} pending`}
              >
                {badgeCount}
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );

  return (
    <div className="flex min-h-screen bg-slate-50">
      {/* Desktop sidebar: 240px navy */}
      <aside className="hidden w-60 shrink-0 flex-col bg-navy p-4 text-white md:flex">
        <div className="mb-6 px-2 pt-1">
          <Logo variant="white" size={28} />
        </div>
        <div className="flex-1">{navList}</div>
        <div className="mt-6 border-t border-white/10 pt-4">
          <CompanyLogo size="sm" framed className="w-full" />
        </div>
      </aside>

      {/* Mobile drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden">
          <div className="fixed inset-0 bg-slate-900/50" onClick={() => setDrawerOpen(false)} />
          <aside className="relative z-10 flex w-60 flex-col bg-navy p-4 text-white shadow-xl">
            <div className="mb-6 flex items-center justify-between px-2">
              <Logo variant="white" size={26} />
              <button
                type="button"
                aria-label="Close navigation menu"
                onClick={() => setDrawerOpen(false)}
                className="rounded-lg p-1.5 text-slate-200 hover:bg-navy-dark"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>
            <div className="flex-1">{navList}</div>
            <div className="mt-6 border-t border-white/10 pt-4">
              <CompanyLogo size="sm" framed className="w-full" />
            </div>
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar: 64px */}
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-slate-200 bg-white px-4 md:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setDrawerOpen(true)}
              className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 md:hidden"
            >
              <Menu className="h-5 w-5" aria-hidden="true" />
            </button>
            <span className="text-base font-semibold text-slate-900">{pageTitle}</span>
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-sm font-medium text-slate-700 sm:inline">{adminName}</span>
            <Pill status={adminRole} />
            <Button variant="ghost" size="sm" onClick={signOut} aria-label="Sign out">
              <LogOut className="h-4 w-4" aria-hidden="true" />
              <span className="hidden sm:inline">Sign out</span>
            </Button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1360px] flex-1 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
