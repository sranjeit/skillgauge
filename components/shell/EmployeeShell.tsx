'use client';

import type { ReactNode } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, BookOpen, User } from 'lucide-react';
import { OfflineBanner } from '@/components/ui/States';

const EMP_NAV = [
  { href: '/employee/dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { href: '/join', label: 'Exams', Icon: BookOpen },
  { href: '/employee/passcode/change', label: 'Profile', Icon: User },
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
    <div className="flex min-h-screen flex-col bg-slate-50 safe-pt">
      <OfflineBanner />
      <main
        className={`mx-auto flex w-full max-w-[420px] flex-1 flex-col px-4 py-6 ${
          showBottomNav ? 'pb-24' : ''
        }`}
      >
        {children}
      </main>

      {showBottomNav && (
        <nav
          aria-label="Employee navigation"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white safe-pb"
        >
          <div className="mx-auto grid max-w-[420px] grid-cols-3">
            {EMP_NAV.map(({ href, label, Icon }) => {
              const active = pathname === href || (href === '/employee/dashboard' && pathname.startsWith('/employee/result'));
              return (
                <Link
                  key={href}
                  href={href}
                  className={`relative flex min-h-[52px] flex-col items-center justify-center gap-1 pt-2 text-xs font-medium transition-colors duration-150 ${
                    active ? 'text-navy' : 'text-slate-500 hover:text-slate-800'
                  }`}
                >
                  {active && <span className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-navy" />}
                  <Icon className="h-5 w-5" aria-hidden="true" />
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
