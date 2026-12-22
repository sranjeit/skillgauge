'use client';

import { Suspense, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, QrCode, UserPlus } from 'lucide-react';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { GaugeIcon } from '@/components/ui/Logo';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PasscodeInput } from '@/components/ui/PasscodeInput';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';

function safeNextPath(raw: string | null): string {
  if (!raw) return '/employee/dashboard';
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    // Only return to /join if an actual QR token (?t=) or session code (?code=) was carried over
    if (raw.startsWith('/join?') && (raw.includes('t=') || raw.includes('code='))) {
      return raw;
    }
    if (raw.startsWith('/exam/') || raw.startsWith('/employee/dashboard') || raw.startsWith('/employee/exams') || raw.startsWith('/employee/profile')) {
      return raw;
    }
  }
  return '/employee/dashboard';
}

function EmployeeLoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get('next'));
  const toast = useToast();

  const [mobile, setMobile] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [initialPinMode, setInitialPinMode] = useState(false);
  const [mobileErr, setMobileErr] = useState<string | null>(null);
  const [pinErr, setPinErr] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgotOpen, setForgotOpen] = useState(false);
  const [forgotMobile, setForgotMobile] = useState('');
  const [forgotMsg, setForgotMsg] = useState<string | null>(null);
  const [forgotBusy, setForgotBusy] = useState(false);

  async function onForgotSubmit(e: FormEvent) {
    e.preventDefault();
    const mErr = validateMobile(forgotMobile);
    if (mErr) {
      setForgotMsg(mErr);
      return;
    }
    setForgotBusy(true);
    setForgotMsg(null);
    try {
      const res = await fetch('/api/employee/forgot-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile: forgotMobile }),
      });
      const data = await res.json();
      setForgotMsg(data.message || data.error || 'Request submitted.');
    } catch {
      setForgotMsg('Connection issue. Please try again.');
    } finally {
      setForgotBusy(false);
    }
  }

  function validateMobile(v: string) {
    const clean = v.replace(/\D/g, '');
    if (!clean) return 'Enter your 10-digit mobile number.';
    if (!/^[6-9][0-9]{9}$/.test(clean)) return 'Enter a valid 10-digit mobile number.';
    return null;
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    const mErr = validateMobile(mobile);
    const pErr = passcode.length !== 4 ? 'Enter your 4-digit PIN.' : null;
    setMobileErr(mErr);
    setPinErr(pErr);
    if (mErr || pErr) {
      setFormErr(mErr || pErr);
      return;
    }

    if (initialPinMode) {
      if (passcode !== confirmPin) {
        setFormErr("PINs don't match.");
        return;
      }
      setBusy(true);
      setFormErr(null);
      try {
        const res = await fetch('/api/employee/set-pin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mobile, passcode, confirmPasscode: confirmPin }),
        });
        const data = await res.json();
        if (!res.ok) {
          setFormErr(data.error || 'Could not set PIN.');
          return;
        }
        toast.push('success', 'PIN created and signed in');
        router.push(nextPath);
      } catch {
        setFormErr("Couldn't reach the server. Check your connection and try again.");
      } finally {
        setBusy(false);
      }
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
      if (data.requiresInitialPin) {
        setInitialPinMode(true);
        setPasscode('');
        setConfirmPin('');
        setFormErr(null);
        return;
      }
      if (!res.ok) {
        const msg = String(data.error || '');
        if (msg.toLowerCase().includes('locked')) setFormErr('Too many wrong attempts. Try again in 15 minutes.');
        else if (res.status === 429) setFormErr('Too many tries. Wait a moment and try again.');
        else setFormErr(msg || 'Invalid mobile number or passcode.');
        return;
      }
      toast.push('success', 'Signed in');
      if (nextPath === '/employee/dashboard' && data.activeSessionId) {
        router.replace(`/exam/${data.activeSessionId}`);
      } else {
        router.replace(nextPath);
      }
    } catch {
      setFormErr("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="my-auto space-y-6">
      <div className="flex flex-col items-center text-center">
        <GaugeIcon size={48} variant="navy" />
        <h1 className="mt-3 text-2xl font-semibold text-slate-900">
          {initialPinMode ? 'Create your 4-digit PIN' : 'Sign in'}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {initialPinMode
            ? 'Your account is approved. Set a 4-digit PIN to continue.'
            : 'Check your exams and results.'}
        </p>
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
            disabled={initialPinMode}
            onChange={(e) => { setMobile(e.target.value); if (mobileErr) setMobileErr(validateMobile(e.target.value)); }}
            onBlur={() => setMobileErr(validateMobile(mobile))}
            error={mobileErr}
            placeholder="10-digit mobile number"
          />
          <PasscodeInput
            id="emp-passcode"
            label={initialPinMode ? 'Create 4-digit PIN' : '4-digit PIN'}
            value={passcode}
            onChange={(v) => { setPasscode(v); if (pinErr && v.length === 4) setPinErr(null); }}
            error={pinErr}
          />
          {initialPinMode && (
            <PasscodeInput
              id="emp-passcode-confirm"
              label="Confirm 4-digit PIN"
              value={confirmPin}
              onChange={setConfirmPin}
            />
          )}
          <Button type="submit" fullWidth size="lg" disabled={busy}>
            {busy ? (initialPinMode ? 'Saving PIN...' : 'Signing in...') : (initialPinMode ? 'Save PIN and sign in' : 'Sign in')}
          </Button>
        </form>

        <p className="mt-5 text-center text-xs text-slate-500">
          <button
            type="button"
            onClick={() => { setForgotMobile(mobile); setForgotMsg(null); setForgotOpen(true); }}
            className="font-medium text-navy underline"
          >
            Forgot PIN? Request a reset
          </button>
        </p>
      </Card>

      <Dialog
        open={forgotOpen}
        onClose={() => setForgotOpen(false)}
        title="Forgot PIN"
        footer={
          <>
            <Button variant="secondary" onClick={() => setForgotOpen(false)} disabled={forgotBusy}>
              Close
            </Button>
            <Button onClick={onForgotSubmit} loading={forgotBusy}>
              Submit request
            </Button>
          </>
        }
      >
        <form onSubmit={onForgotSubmit} className="space-y-3">
          <p className="text-xs text-slate-600">
            Enter your registered mobile number. Your Coordinator will verify your identity and issue a one-time recovery code.
          </p>
          <Input
            label="Registered mobile number"
            inputMode="numeric"
            maxLength={10}
            value={forgotMobile}
            onChange={(e) => setForgotMobile(e.target.value.replace(/\D/g, '').slice(0, 10))}
            placeholder="10-digit mobile number"
          />
          {forgotMsg && (
            <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-700 ring-1 ring-slate-200">
              {forgotMsg}
            </div>
          )}
        </form>
      </Dialog>

      {/* Clear First-Time User / New Registration guidance card */}
      <Card className="space-y-3 rounded-2xl border-sky-200/80 bg-sky-50/50 p-5">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-navy/10 text-navy">
            <UserPlus className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-slate-900">First time here? New user</h2>
            <p className="text-xs leading-relaxed text-slate-600">
              Don&apos;t have a 4-digit PIN yet? Scan the live Exam QR code (or enter the 6-character session code) shown by your Coordinator to register.
            </p>
          </div>
        </div>
        <Link href="/join" className="block">
          <Button
            type="button"
            variant="secondary"
            fullWidth
            size="lg"
            className="border border-navy/20 bg-white text-navy hover:bg-slate-50"
          >
            <QrCode className="h-4 w-4" aria-hidden="true" />
            <span>Register / Join with QR or Code</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Button>
        </Link>
      </Card>
    </div>
  );
}

export default function EmployeeLoginPage() {
  return (
    <EmployeeShell>
      <Suspense fallback={<div className="space-y-4 py-12"><Skeleton className="h-12" /><Skeleton className="h-44" /></div>}>
        <EmployeeLoginForm />
      </Suspense>
    </EmployeeShell>
  );
}
