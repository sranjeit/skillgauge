'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

export default function EmployeeLoginPage() {
  const router = useRouter();
  const [mobile, setMobile] = useState('');
  const [passcode, setPasscode] = useState('');
  const [requiresChange, setRequiresChange] = useState(false);
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmNewPasscode, setConfirmNewPasscode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/employee/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mobile,
          passcode,
          ...(requiresChange ? { newPasscode, confirmNewPasscode } : {}),
        }),
      });
      const data = await res.json();
      if (data.requiresPasscodeChange) {
        setRequiresChange(true);
        setError('Temporary code accepted. Set a new 4-digit passcode to continue.');
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Login failed');
      router.push('/employee/dashboard');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
      <h1 className="mb-1 text-center text-2xl font-bold text-navy">Employee Login</h1>
      <p className="mb-6 text-center text-sm text-slate-500">Sign in with your registered mobile number and 4-digit passcode.</p>
      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}
      <form onSubmit={handleSubmit} className="space-y-3">
        <input inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="10-digit mobile number" required className="w-full rounded-lg border px-4 py-3 text-base" />
        <input type="password" inputMode="numeric" maxLength={4} value={passcode} onChange={(e) => setPasscode(e.target.value)} placeholder="4-digit passcode" required className="w-full rounded-lg border px-4 py-3 text-base" />
        {requiresChange && (
          <>
            <input type="password" inputMode="numeric" maxLength={4} value={newPasscode} onChange={(e) => setNewPasscode(e.target.value)} placeholder="New 4-digit passcode" required className="w-full rounded-lg border px-4 py-3 text-base" />
            <input type="password" inputMode="numeric" maxLength={4} value={confirmNewPasscode} onChange={(e) => setConfirmNewPasscode(e.target.value)} placeholder="Confirm new 4-digit passcode" required className="w-full rounded-lg border px-4 py-3 text-base" />
          </>
        )}
        <button type="submit" disabled={busy} className="w-full rounded-lg bg-navy py-3.5 text-base font-semibold text-white disabled:opacity-50">
          {busy ? 'Signing in...' : requiresChange ? 'Update Passcode & Sign In' : 'Sign In'}
        </button>
      </form>
      <p className="mt-6 text-center text-xs text-slate-500">
        Joining a live room session? <Link href="/join" className="font-medium text-navy underline">Go to Join</Link>
      </p>
    </main>
  );
}
