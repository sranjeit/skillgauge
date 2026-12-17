'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { GaugeIcon } from '@/components/ui/Logo';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PasscodeInput } from '@/components/ui/PasscodeInput';
import { Button } from '@/components/ui/Button';
import { useToast } from '@/components/ui/Toast';

export default function EmployeeLoginPage() {
  const router = useRouter();
  const toast = useToast();
  const [mobile, setMobile] = useState('');
  const [passcode, setPasscode] = useState('');
  const [mobileErr, setMobileErr] = useState<string | null>(null);
  const [pinErr, setPinErr] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function validateMobile(v: string) {
    const clean = v.replace(/\D/g, '');
    if (!clean) return 'Enter your 10-digit mobile number.';
    if (!/^[6-9][0-9]{9}$/.test(clean)) return 'Enter a valid 10-digit mobile number.';
    return null;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const mErr = validateMobile(mobile);
    const pErr = passcode.length !== 4 ? 'Enter your 4-digit passcode.' : null;
    setMobileErr(mErr);
    setPinErr(pErr);
    if (mErr || pErr) {
      setFormErr(mErr || pErr);
      return;
    }

    setBusy(true);
    setFormErr(null);
    try {
      const res = await fetch('/api/employee/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile, passcode }),
      });
      const data = await res.json();
      if (data.requiresPasscodeChange) {
        router.push(`/employee/passcode/change?mobile=${encodeURIComponent(mobile)}`);
        return;
      }
      if (!res.ok) {
        const msg = String(data.error || '');
        if (res.status === 404) setFormErr("This number isn't registered. Contact your admin.");
        else if (msg.toLowerCase().includes('no passcode')) setFormErr('Set your passcode by scanning the exam QR code in the room.');
        else if (msg.toLowerCase().includes('locked')) setFormErr('Too many wrong attempts. Try again in 15 minutes.');
        else if (res.status === 429) setFormErr('Too many tries. Wait a moment and try again.');
        else setFormErr(msg || "That mobile number and passcode don't match.");
        return;
      }
      toast.push('success', 'Signed in');
      router.push('/employee/dashboard');
    } catch {
      setFormErr("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <EmployeeShell>
      <div className="my-auto space-y-6">
        <div className="flex flex-col items-center text-center">
          <GaugeIcon size={48} variant="navy" />
          <h1 className="mt-3 text-2xl font-semibold text-slate-900">Sign in</h1>
          <p className="mt-1 text-sm text-slate-500">Check your exams and results.</p>
        </div>

        <Card className="p-6">
          <form onSubmit={onSubmit} noValidate className="space-y-5">
            {formErr && (
              <div role="alert" className="rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-800 ring-1 ring-red-200">
                {formErr}
              </div>
            )}
            <Input
              id="emp-mobile"
              label="Mobile number"
              inputMode="numeric"
              autoComplete="tel-national"
              maxLength={10}
              value={mobile}
              onChange={(e) => { setMobile(e.target.value); if (mobileErr) setMobileErr(validateMobile(e.target.value)); }}
              onBlur={() => setMobileErr(validateMobile(mobile))}
              error={mobileErr}
              placeholder="10-digit mobile number"
            />
            <PasscodeInput
              id="emp-passcode"
              label="Passcode"
              value={passcode}
              onChange={(v) => { setPasscode(v); if (pinErr && v.length === 4) setPinErr(null); }}
              error={pinErr}
            />
            <Button type="submit" fullWidth size="lg" disabled={busy}>
              {busy ? 'Signing in...' : 'Sign in'}
            </Button>
          </form>

          <p className="mt-5 text-center text-xs text-slate-500">
            Forgot passcode? Ask your admin.
          </p>
        </Card>

        <p className="text-center text-sm text-slate-600">
          In a training room?{' '}
          <Link href="/join" className="font-medium text-navy underline">
            Join an exam
          </Link>
        </p>
      </div>
    </EmployeeShell>
  );
}
