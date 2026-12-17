'use client';

import Link from 'next/link';
import { GaugeIcon } from '@/components/ui/Logo';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';

export default function GlobalErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <Card className="flex w-full max-w-md flex-col items-center p-10 text-center">
        <GaugeIcon size={56} variant="navy" />
        <h1 className="mt-4 text-2xl font-semibold text-slate-900">Something went wrong</h1>
        <p className="mt-2 text-sm text-slate-500">
          We couldn&apos;t finish that request. Try again, or go back to the dashboard.
        </p>
        <div className="mt-6 flex flex-col items-center gap-3">
          <Button onClick={reset}>Try again</Button>
          <Link href="/admin" className="text-xs font-medium text-navy underline">
            Back to dashboard
          </Link>
        </div>
      </Card>
    </main>
  );
}
