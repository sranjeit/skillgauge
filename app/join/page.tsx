'use client';

import { Suspense, useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { QrCode } from 'lucide-react';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { GaugeIcon } from '@/components/ui/Logo';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PasscodeInput } from '@/components/ui/PasscodeInput';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Skeleton } from '@/components/ui/States';
import { QrScanner, type QrScanResult } from '@/components/ui/QrScanner';

type Step = 'entry' | 'new' | 'set_passcode' | 'login' | 'waiting';

function JoinFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQrToken = searchParams.get('t') || '';

  const [step, setStep] = useState<Step>('entry');
  const [qrToken, setQrToken] = useState(initialQrToken);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [showCodeField, setShowCodeField] = useState(false);
  const [sessionCode, setSessionCode] = useState('');
  const [mobile, setMobile] = useState('');
  const [fullName, setFullName] = useState('');
  const [deptSearch, setDeptSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [departments, setDepartments] = useState<{ id: string; name: string }[]>([]);
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [newPasscode, setNewPasscode] = useState('');
  const [confirmNewPasscode, setConfirmNewPasscode] = useState('');
  const [mustChange, setMustChange] = useState(false);

  const [sessionInfo, setSessionInfo] = useState<{ id: string; name: string; examName: string } | null>(null);
  const [empInfo, setEmpInfo] = useState<{ fullName: string; departmentName: string } | null>(null);
  const [statusData, setStatusData] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);

  useEffect(() => {
    if (step !== 'waiting' || !sessionInfo?.id) return;
    const poll = async () => {
      const res = await fetch(`/api/join/status?sessionId=${sessionInfo.id}`);
      if (res.ok) {
        const d = await res.json();
        setStatusData(d);
        if (
          (d.sessionStatus === 'in_progress' || d.sessionStatus === 'completed') &&
          ['in_progress', 'completed', 'auto_submitted'].includes(d.participantStatus)
        ) {
          router.push(`/exam/${sessionInfo.id}`);
        }
      }
    };
    poll();
    const t = setInterval(poll, 3000);
    return () => clearInterval(t);
  }, [step, sessionInfo?.id, router]);

  async function handleLookup(e: FormEvent) {
    e.preventDefault();
    const cleanMobile = mobile.replace(/\D/g, '');
    if (!/^[6-9][0-9]{9}$/.test(cleanMobile)) {
      setError('Enter a valid 10-digit mobile number.');
      return;
    }
    if (!qrToken && sessionCode.trim().length < 6) {
      setError('Enter the 6-character session code shown on the screen.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/join/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qrToken, sessionCode: sessionCode.trim().toUpperCase(), mobile: cleanMobile }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429 && String(data.error).toLowerCase().includes('locked')) {
          setError('Too many wrong attempts. Try again in 15 minutes.');
        } else if (res.status === 429) {
          setError('Too many tries. Wait a moment and try again.');
        } else {
          setError(data.error || "Couldn't find that session. Check the code and try again.");
        }
        return;
      }
      setSessionInfo(data.session);
      if (data.mode === 'new') {
        setDepartments(data.departments || []);
        if (data.departments?.[0]) setDepartmentId(data.departments[0].id);
        setStep('new');
      } else if (data.mode === 'set_passcode') {
        setEmpInfo(data.employee);
        setStep('set_passcode');
      } else {
        setEmpInfo(data.employee);
        setMustChange(Boolean(data.mustChangePasscode));
        if (data.tempPasscodeExpired) setError('Your temporary code expired. Ask your admin for a new reset.');
        setStep('login');
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (step === 'new' && !fullName.trim()) {
      setError('Enter your full name.');
      return;
    }
    if ((step === 'new' || step === 'set_passcode') && passcode !== confirmPasscode) {
      setError("Passcodes don't match.");
      return;
    }
    if (passcode.length !== 4) {
      setError('Enter a 4-digit passcode.');
      return;
    }
    if (mustChange && (newPasscode.length !== 4 || newPasscode !== confirmNewPasscode)) {
      setError('Enter and confirm your new 4-digit passcode.');
      return;
    }

    setBusy(true);
    try {
      const res = await fetch('/api/join/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qrToken,
          sessionCode: sessionCode.trim().toUpperCase(),
          mobile,
          fullName,
          departmentId,
          passcode,
          confirmPasscode,
          ...(mustChange ? { newPasscode, confirmNewPasscode } : {}),
        }),
      });
      const data = await res.json();
      if (data.requiresPasscodeChange) {
        setMustChange(true);
        setError('Temporary code accepted. Set a new 4-digit passcode to continue.');
        return;
      }
      if (!res.ok) {
        if (res.status === 429 && String(data.error).toLowerCase().includes('locked')) {
          setError('Too many wrong attempts. Try again in 15 minutes.');
        } else if (res.status === 429) {
          setError('Too many tries. Wait a moment and try again.');
        } else {
          setError(data.error || "Couldn't join this session. Try again.");
        }
        return;
      }
      setStep('waiting');
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const filteredDepts = departments.filter((d) =>
    d.name.toLowerCase().includes(deptSearch.trim().toLowerCase()),
  );

  if (step === 'waiting') {
    const pStatus = statusData?.participantStatus || 'waiting';
    const sStatus = statusData?.sessionStatus || 'ready';

    if (pStatus === 'approved' && sStatus === 'ready') {
      return (
        <div className="my-auto space-y-5">
          <div className="text-center">
            <Pill status="approved" label="Approved" />
            <h1 className="mt-3 text-2xl font-semibold text-slate-900">Before you start</h1>
            <p className="mt-1 text-sm text-slate-500">Waiting for the admin to start.</p>
          </div>
          <Card className="p-6">
            <ol className="list-decimal space-y-2.5 pl-5 text-sm text-slate-700">
              <li>Keep your phone on silent.</li>
              <li>Take only urgent calls, outside the room.</li>
              <li>Don&apos;t talk to others during the exam.</li>
              <li>Don&apos;t look at other people&apos;s screens.</li>
              <li>Answer on your own.</li>
              <li>The timer starts when the admin begins the exam. Keep this page open.</li>
            </ol>
          </Card>
        </div>
      );
    }

    return (
      <div className="my-auto space-y-5">
        <Card className="space-y-4 p-6">
          <div className="flex items-center justify-between">
            <h1 className="text-xl font-semibold text-slate-900">
              {pStatus === 'rejected' ? 'Entry declined' : "You're registered"}
            </h1>
            <Pill
              status={pStatus === 'rejected' ? 'rejected' : 'waiting'}
              label={pStatus === 'rejected' ? 'Rejected' : 'Waiting for admin approval'}
            />
          </div>
          <div className="space-y-0.5 text-sm">
            <div className="font-semibold text-slate-900">
              {statusData?.employeeName || empInfo?.fullName || fullName}
            </div>
            <div className="text-slate-500">{statusData?.departmentName || empInfo?.departmentName}</div>
            <div className="pt-1 text-xs font-medium text-navy">
              {statusData?.examName || sessionInfo?.examName}
            </div>
          </div>

          {pStatus === 'rejected' ? (
            <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">
              You weren&apos;t approved for this session
              {statusData?.rejectionReason ? `: ${statusData.rejectionReason}` : '.'}
            </p>
          ) : (
            <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
              <span className="h-2 w-2 animate-pulse rounded-full bg-amber-600" aria-hidden="true" />
              <span>Keep this page open. It updates automatically when approved.</span>
            </div>
          )}
        </Card>
      </div>
    );
  }

  return (
    <div className="my-auto space-y-6">
      <div className="flex flex-col items-center text-center">
        <GaugeIcon size={48} variant="navy" />
        <h1 className="mt-3 text-2xl font-semibold text-slate-900">Join the exam</h1>
        <p className="mt-1 text-sm text-slate-500">
          {sessionInfo ? sessionInfo.examName : 'Enter your mobile number to continue.'}
        </p>
      </div>

      <Card className="p-6">
        {error && (
          <div role="alert" className="mb-4 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-800 ring-1 ring-red-200">
            {error}
          </div>
        )}

        {step === 'entry' && (
          scannerOpen ? (
            <QrScanner
              onClose={() => setScannerOpen(false)}
              onDetected={(res: QrScanResult) => {
                setScannerOpen(false);
                setError(null);
                if (res.qrToken) {
                  setQrToken(res.qrToken);
                  setShowCodeField(false);
                } else if (res.sessionCode) {
                  setSessionCode(res.sessionCode);
                  setShowCodeField(true);
                }
              }}
            />
          ) : (
            <form onSubmit={handleLookup} noValidate className="space-y-4">
              {qrToken ? (
                <div className="flex items-center justify-between rounded-xl bg-emerald-50 px-3.5 py-2.5 ring-1 ring-emerald-200">
                  <Pill status="approved" label="Session QR scanned" />
                  <button
                    type="button"
                    onClick={() => { setQrToken(''); setScannerOpen(true); }}
                    className="text-xs font-medium text-navy underline"
                  >
                    Rescan
                  </button>
                </div>
              ) : (
                <>
                  <Button
                    type="button"
                    fullWidth
                    size="lg"
                    onClick={() => { setError(null); setScannerOpen(true); }}
                  >
                    <QrCode className="h-5 w-5" aria-hidden="true" />
                    Scan session QR code
                  </Button>
                  <div className="relative py-1">
                    <div className="absolute inset-0 flex items-center" aria-hidden="true">
                      <div className="w-full border-t border-slate-200" />
                    </div>
                    <div className="relative flex justify-center text-xs">
                      <span className="bg-white px-2.5 text-slate-500">or enter session code</span>
                    </div>
                  </div>
                </>
              )}

              {(qrToken || showCodeField || sessionCode) ? (
                <>
                  <Input
                    id="join-mobile"
                    label="Mobile number"
                    inputMode="numeric"
                    autoComplete="tel-national"
                    maxLength={10}
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value)}
                    placeholder="10-digit mobile number"
                  />
                  {(!qrToken || showCodeField) && (
                    <Input
                      id="join-code"
                      label="Session code"
                      maxLength={6}
                      value={sessionCode}
                      onChange={(e) => setSessionCode(e.target.value.toUpperCase())}
                      placeholder="6-character code"
                      className="font-mono tracking-widest uppercase"
                    />
                  )}
                  <Button
                    type="submit"
                    variant={qrToken ? 'primary' : 'secondary'}
                    fullWidth
                    size="lg"
                    disabled={busy}
                  >
                    {busy ? 'Checking...' : 'Continue'}
                  </Button>
                </>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  fullWidth
                  onClick={() => setShowCodeField(true)}
                >
                  Enter 6-character session code
                </Button>
              )}

              {qrToken && !showCodeField && (
                <button
                  type="button"
                  onClick={() => setShowCodeField(true)}
                  className="w-full text-center text-xs font-medium text-navy underline"
                >
                  Can&apos;t scan? Enter session code.
                </button>
              )}
            </form>
          )
        )}

        {step === 'new' && (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <Input id="reg-name" label="Full name" value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" />
            <div className="space-y-1.5">
              <label htmlFor="reg-dept" className="block text-sm font-medium text-slate-800">Department</label>
              {departments.length > 6 && (
                <input
                  type="search"
                  aria-label="Filter departments"
                  value={deptSearch}
                  onChange={(e) => setDeptSearch(e.target.value)}
                  placeholder="Search department..."
                  className="mb-1.5 min-h-[40px] w-full rounded-lg bg-white px-3 py-1.5 text-sm ring-1 ring-slate-300"
                />
              )}
              <select
                id="reg-dept"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                className="min-h-[44px] w-full rounded-lg bg-white px-3 py-2 text-base ring-1 ring-slate-300 md:text-sm"
              >
                {filteredDepts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </div>
            <PasscodeInput id="reg-pin" label="Create passcode" value={passcode} onChange={setPasscode} />
            <PasscodeInput id="reg-pin-confirm" label="Confirm passcode" value={confirmPasscode} onChange={setConfirmPasscode} />
            <Button type="submit" fullWidth size="lg" disabled={busy}>
              {busy ? 'Creating account...' : 'Create account and join'}
            </Button>
          </form>
        )}

        {step === 'set_passcode' && empInfo && (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-3.5 text-sm">
              <div className="font-semibold text-slate-900">{empInfo.fullName}</div>
              <div className="text-xs text-slate-500">{empInfo.departmentName}</div>
            </div>
            <PasscodeInput id="set-pin" label="Set passcode" value={passcode} onChange={setPasscode} />
            <PasscodeInput id="set-pin-confirm" label="Confirm passcode" value={confirmPasscode} onChange={setConfirmPasscode} />
            <Button type="submit" fullWidth size="lg" disabled={busy}>
              {busy ? 'Saving...' : 'Set passcode and join'}
            </Button>
          </form>
        )}

        {step === 'login' && empInfo && (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-3.5 text-sm">
              <div className="font-semibold text-slate-900">{empInfo.fullName}</div>
              <div className="text-xs text-slate-500">{empInfo.departmentName}</div>
            </div>
            <PasscodeInput
              id="login-pin"
              label={mustChange ? 'Temporary code' : 'Passcode'}
              value={passcode}
              onChange={setPasscode}
            />
            {mustChange && (
              <>
                <PasscodeInput id="login-new-pin" label="New passcode" value={newPasscode} onChange={setNewPasscode} />
                <PasscodeInput id="login-new-pin-c" label="Confirm new passcode" value={confirmNewPasscode} onChange={setConfirmNewPasscode} />
              </>
            )}
            <Button type="submit" fullWidth size="lg" disabled={busy}>
              {busy ? 'Joining...' : 'Join session'}
            </Button>
          </form>
        )}
      </Card>

      <p className="text-center text-sm text-slate-600">
        Checking past results?{' '}
        <Link href="/employee/login" className="font-medium text-navy underline">Sign in</Link>
      </p>
    </div>
  );
}

export default function JoinPage() {
  return (
    <EmployeeShell>
      <Suspense fallback={<div className="space-y-4 py-12"><Skeleton className="h-12" /><Skeleton className="h-44" /></div>}>
        <JoinFlow />
      </Suspense>
    </EmployeeShell>
  );
}
