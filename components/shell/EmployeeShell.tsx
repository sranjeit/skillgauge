'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Home, BookOpen, User } from 'lucide-react';
import { OfflineBanner } from '@/components/ui/States';
import { PwaSplash } from '@/components/ui/PwaSplash';
import { InstallPwaBanner } from '@/components/ui/InstallPwaBanner';
import { CompanyLogo } from '@/components/ui/Logo';

const EMP_NAV = [
  { href: '/employee/dashboard', label: 'Home', Icon: Home },
  { href: '/employee/exams', label: 'Exams', Icon: BookOpen },
  { href: '/employee/profile', label: 'Profile', Icon: User },
];

export function EmployeeShell({
  children,
  showBottomNav = false,
}: {
  children: ReactNode;
  showBottomNav?: boolean;
}) {
  const pathname = usePathname();

  return (
    <div className="flex min-h-screen flex-col bg-gradient-to-b from-slate-50 via-slate-50 to-slate-100/80 safe-pt">
      <PwaSplash />
      <OfflineBanner />
      <main
        className={`mx-auto flex w-full max-w-[440px] flex-1 flex-col px-4 py-5 ${
          showBottomNav ? 'pb-28' : ''
        }`}
      >
        <InstallPwaBanner />
        <div className="flex flex-1 flex-col">{children}</div>
        <footer className="mt-8 flex flex-col items-center gap-2 pt-4 text-center text-[11px] font-medium text-slate-400">
          <CompanyLogo size="sm" />
          <span>Designed &amp; Developed by Power Plant - C&amp;I Team</span>
        </footer>
      </main>

      {showBottomNav && (
        <nav
          aria-label="Employee navigation"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/80 bg-white/95 backdrop-blur-md shadow-[0_-4px_20px_rgba(15,23,42,0.06)] safe-pb"
        >
          <div className="mx-auto grid max-w-[440px] grid-cols-3 px-2 py-1.5">
            {EMP_NAV.map(({ href, label, Icon }) => {
              const active =
                pathname === href ||
                (href === '/employee/dashboard' && pathname.startsWith('/employee/result')) ||
                (href === '/employee/exams' && pathname.startsWith('/join'));
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-2xl px-2 py-1.5 text-[11px] font-semibold transition-all duration-150 ${
                    active
                      ? 'bg-navy/10 text-navy'
                      : 'text-slate-500 hover:bg-slate-100/70 hover:text-slate-800'
                  }`}
                >
                  <Icon className={`h-5 w-5 ${active ? 'stroke-[2.25]' : 'stroke-[1.8]'}`} aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      )}
    </div>
  );
}
