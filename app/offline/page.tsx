import Link from 'next/link';
import { GaugeIcon } from '@/components/ui/Logo';
import { Card } from '@/components/ui/Card';

export default function OfflinePage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
      <Card className="flex w-full max-w-sm flex-col items-center p-8 text-center">
        <GaugeIcon size={56} variant="navy" />
        <h1 className="mt-4 text-2xl font-semibold text-slate-900">You&apos;re offline</h1>
        <p className="mt-2 text-sm text-slate-600">
          Reconnect to continue your exam. Your answers are saved on the server.
        </p>
        <Link
          href="/join"
          className="mt-6 inline-flex min-h-[44px] items-center justify-center rounded-lg bg-navy px-5 py-2.5 text-sm font-medium text-white transition-colors duration-150 hover:bg-navy-dark"
        >
          Try again
        </Link>
      </Card>
    </main>
  );
}
