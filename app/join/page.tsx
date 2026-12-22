'use client';

import { Suspense, useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { QrCode, RefreshCw } from 'lucide-react';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { GaugeIcon } from '@/components/ui/Logo';
import { Card } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { PasscodeInput } from '@/components/ui/PasscodeInput';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import { Skeleton } from '@/components/ui/States';
import { QrScanner, type QrScanResult } from '@/components/ui/QrScanner';

type Step =
  | 'entry'
  | 'authenticated'
  | 'new'
  | 'pending_approval'
  | 'rejected_account'
  | 'set_passcode'
  | 'set_pin_only'
  | 'login'
  | 'waiting';

interface EmpInfo {
  employeeCode?: string;
  fullName: string;
  departmentName?: string;
  accountStatus?: string;
  registeredAt?: string;
  rejectionReason?: string | null;
}

function JoinFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQrToken = searchParams.get('t') || '';
  const initialCode = (searchParams.get('code') || '').toUpperCase();

  const [step, setStep] = useState<Step>('entry');
  const [qrToken, setQrToken] = useState(initialQrToken);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [showCodeField, setShowCodeField] = useState(Boolean(initialCode));
  const [sessionCode, setSessionCode] = useState(initialCode);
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
  const [empInfo, setEmpInfo] = useState<EmpInfo | null>(null);
  const [statusData, setStatusData] = useState<any>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  }, []);

  // If user is already signed in and opens /join without a QR token or code, send them straight to Dashboard
  useEffect(() => {
    let active = true;
    fetch('/api/employee/profile')
      .then((res) => {
        if (!active) return;
        if (res.ok) {
          setIsSignedIn(true);
          if (!initialQrToken && initialCode.length < 6) {
            router.replace('/employee/dashboard');
          }
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [initialQrToken, initialCode, router]);

  // Auto-detect already-authenticated employee when QR token or session code is present
  const tryAuthenticatedLookup = useCallback(async (token: string, code: string) => {
    if (!token && code.length < 6) return;
    try {
      const res = await fetch('/api/join/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qrToken: token, sessionCode: code, useSession: true }),
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.mode === 'authenticated') {
        if (data.rejoin && data.session?.id) {
          router.replace(`/exam/${data.session.id}`);
          return;
        }
        setSessionInfo(data.session);
        setEmpInfo(data.employee);
        setStep('authenticated');
      }
    } catch {
      // Ignore silent check; user can still enter mobile number manually
    }
  }, [router]);

  useEffect(() => {
    if (initialQrToken || initialCode.length >= 6) {
      tryAuthenticatedLookup(initialQrToken, initialCode);
    }
  }, [initialQrToken, initialCode, tryAuthenticatedLookup]);

  useEffect(() => {
    if (step !== 'waiting' || !sessionInfo?.id) return;
    const poll = async () => {
      try {
        const res = await fetch(`/api/join/status?sessionId=${sessionInfo.id}`, { cache: 'no-store' });
        if (res.ok) {
          const d = await res.json();
          setStatusData(d);
          if (
            (d.sessionStatus === 'in_progress' || d.sessionStatus === 'completed') &&
            ['in_progress', 'completed', 'auto_submitted'].includes(d.participantStatus)
          ) {
            router.replace(`/exam/${sessionInfo.id}`);
          }
        }
      } catch {
        // Ignore transient network errors while polling
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible') poll();
    };
    poll();
    const t = setInterval(poll, 3000);
    window.addEventListener('online', poll);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(t);
      window.removeEventListener('online', poll);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [step, sessionInfo?.id, router]);

  // Auto-poll registration approval while employee waits on pending_approval screen
  useEffect(() => {
    if (step !== 'pending_approval' || !mobile) return;
    const pollApproval = async () => {
      try {
        const res = await fetch('/api/employee/set-pin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ mobile, action: 'status' }),
        });
        if (!res.ok) return;
        const data = await res.json();
        const emp = data.employee;
        if (!emp) return;
        if (emp.accountStatus === 'rejected') {
          setEmpInfo({
            employeeCode: emp.employeeCode,
            fullName: emp.fullName,
            departmentName: emp.departmentName,
            accountStatus: emp.accountStatus,
            registeredAt: emp.registeredAt,
            rejectionReason: emp.rejectionReason,
          });
          setStep('rejected_account');
        } else if (emp.accountStatus === 'active') {
          setEmpInfo({
            employeeCode: emp.employeeCode,
            fullName: emp.fullName,
            departmentName: emp.departmentName,
            accountStatus: emp.accountStatus,
            registeredAt: emp.registeredAt,
          });
          if (!emp.hasPasscode) {
            setPasscode('');
            setConfirmPasscode('');
            setStep(data.sessionOpen ? 'set_passcode' : 'set_pin_only');
          } else if (data.sessionOpen) {
            setStep('login');
          } else {
            router.push('/employee/login');
          }
        }
      } catch {
        // Ignore transient network errors while polling
      }
    };
    const t = setInterval(pollApproval, 3000);
    return () => clearInterval(t);
  }, [step, mobile, router]);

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
    setStatusNotice(null);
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
      if (data.mode === 'authenticated') {
        setEmpInfo(data.employee);
        setStep('authenticated');
      } else if (data.mode === 'new') {
        setDepartments(data.departments || []);
        if (data.departments?.[0]) setDepartmentId(data.departments[0].id);
        setStep('new');
      } else if (data.mode === 'pending_approval') {
        setEmpInfo(data.employee);
        setStep('pending_approval');
      } else if (data.mode === 'rejected_account') {
        setEmpInfo(data.employee);
        setStep('rejected_account');
      } else if (data.mode === 'set_passcode') {
        setEmpInfo(data.employee);
        setPasscode('');
        setConfirmPasscode('');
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

  async function handleAuthenticatedJoin() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/join/submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          qrToken,
          sessionCode: sessionCode.trim().toUpperCase(),
          useSession: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Couldn't join this session. Try again.");
        return;
      }
      if (data.sessionId) {
        router.replace(`/exam/${data.sessionId}`);
        return;
      }
      setStep('waiting');
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleNewRegistration(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!fullName.trim()) {
      setError('Enter your full name.');
      return;
    }
    if (!departmentId) {
      setError('Select your department.');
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
          fullName: fullName.trim(),
          departmentId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Couldn't submit your registration. Try again.");
        return;
      }
      if (data.mode === 'pending_approval') {
        const deptName = departments.find((d) => d.id === departmentId)?.name;
        setEmpInfo({
          employeeCode: data.employee?.employeeCode,
          fullName: data.employee?.fullName || fullName.trim(),
          departmentName: deptName,
          accountStatus: 'pending_approval',
          registeredAt: data.employee?.registeredAt,
        });
        setStep('pending_approval');
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckApprovalStatus() {
    setBusy(true);
    setError(null);
    setStatusNotice(null);
    try {
      const res = await fetch('/api/employee/set-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile, action: 'status' }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not check registration status.');
        return;
      }
      const emp = data.employee;
      setEmpInfo({
        employeeCode: emp.employeeCode,
        fullName: emp.fullName,
        departmentName: emp.departmentName,
        accountStatus: emp.accountStatus,
        registeredAt: emp.registeredAt,
        rejectionReason: emp.rejectionReason,
      });

      if (emp.accountStatus === 'pending_approval') {
        setStatusNotice('Still awaiting Coordinator verification. Please check again shortly.');
      } else if (emp.accountStatus === 'rejected') {
        setStep('rejected_account');
      } else if (emp.accountStatus === 'active') {
        if (!emp.hasPasscode) {
          setPasscode('');
          setConfirmPasscode('');
          setStep(data.sessionOpen ? 'set_passcode' : 'set_pin_only');
        } else if (data.sessionOpen) {
          setStep('login');
        } else {
          router.push('/employee/login');
        }
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSetPinOnly(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (passcode.length !== 4) {
      setError('Enter a 4-digit PIN.');
      return;
    }
    if (passcode !== confirmPasscode) {
      setError("PINs don't match.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/employee/set-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mobile, passcode, confirmPasscode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Could not save PIN.');
        return;
      }
      router.push('/employee/dashboard');
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (step === 'set_passcode' && passcode !== confirmPasscode) {
      setError("PINs don't match.");
      return;
    }
    if (passcode.length !== 4) {
      setError('Enter a 4-digit PIN.');
      return;
    }
    if (mustChange && (newPasscode.length !== 4 || newPasscode !== confirmNewPasscode)) {
      setError('Enter and confirm your new 4-digit PIN.');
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
          passcode,
          confirmPasscode,
          ...(mustChange ? { newPasscode, confirmNewPasscode } : {}),
        }),
      });
      const data = await res.json();
      if (data.requiresPasscodeChange) {
        setMustChange(true);
        setError('Temporary code accepted. Set a new 4-digit PIN to continue.');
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
      if (data.sessionId) {
        router.replace(`/exam/${data.sessionId}`);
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

  const signInHref = qrToken
    ? `/employee/login?next=${encodeURIComponent(`/join?t=${encodeURIComponent(qrToken)}`)}`
    : sessionCode
      ? `/employee/login?next=${encodeURIComponent(`/join?code=${encodeURIComponent(sessionCode.trim().toUpperCase())}`)}`
      : '/employee/login';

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
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-xl font-semibold text-slate-900">
              {pStatus === 'rejected' ? 'Entry declined' : 'Awaiting approval'}
            </h1>
            <Pill
              status={pStatus === 'rejected' ? 'rejected' : 'waiting'}
              label={pStatus === 'rejected' ? 'Rejected' : 'Waiting for approval'}
            />
          </div>
          <div className="space-y-0.5 text-sm">
            <div className="font-semibold text-slate-900">
              {statusData?.employeeName || empInfo?.fullName || fullName}
            </div>
            {empInfo?.employeeCode && (
              <div className="font-mono text-xs text-slate-500">{empInfo.employeeCode}</div>
            )}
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
              <span>Your examination participation is awaiting approval. Please wait.</span>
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
        <h1 className="mt-3 text-2xl font-semibold text-slate-900">
          {step === 'new'
            ? 'Employee registration'
            : step === 'pending_approval'
              ? 'Registration submitted'
              : step === 'rejected_account'
                ? 'Registration rejected'
                : 'Join the exam'}
        </h1>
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
                  tryAuthenticatedLookup(res.qrToken, '');
                } else if (res.sessionCode) {
                  setSessionCode(res.sessionCode);
                  setShowCodeField(true);
                  tryAuthenticatedLookup('', res.sessionCode);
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

        {step === 'authenticated' && empInfo && (
          <div className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-4 text-sm space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{empInfo.fullName}</span>
                {empInfo.employeeCode && (
                  <span className="rounded bg-white px-2 py-0.5 font-mono text-xs font-medium text-navy ring-1 ring-slate-200">
                    {empInfo.employeeCode}
                  </span>
                )}
              </div>
              <div className="text-xs text-slate-500">{empInfo.departmentName}</div>
            </div>
            <Button type="button" fullWidth size="lg" disabled={busy} onClick={handleAuthenticatedJoin}>
              {busy ? 'Joining...' : 'Join examination'}
            </Button>
            <button
              type="button"
              onClick={() => { setStep('entry'); setEmpInfo(null); }}
              className="w-full text-center text-xs font-medium text-slate-500 underline"
            >
              Not you? Use another mobile number
            </button>
          </div>
        )}

        {step === 'new' && (
          <form onSubmit={handleNewRegistration} noValidate className="space-y-4">
            <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm">
              <div className="text-xs text-slate-500">Mobile number</div>
              <div className="font-mono font-medium text-slate-900">{mobile}</div>
            </div>
            <Input
              id="reg-name"
              label="Full name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Your full name"
              required
            />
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
            <p className="text-xs text-slate-500">
              Your Employee ID will be generated automatically. You will create your 4-digit PIN after Coordinator verification.
            </p>
            <Button type="submit" fullWidth size="lg" disabled={busy}>
              {busy ? 'Submitting...' : 'Submit registration'}
            </Button>
          </form>
        )}

        {step === 'pending_approval' && empInfo && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-wide text-slate-500">Registration status</span>
              <Pill status="pending_approval" />
            </div>
            <p className="rounded-xl bg-amber-50 p-3.5 text-sm text-amber-950 ring-1 ring-amber-200">
              Your registration has been submitted. Please wait for Coordinator verification.
            </p>
            <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm">
              {empInfo.employeeCode && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Employee ID</span>
                  <span className="font-mono font-semibold text-navy">{empInfo.employeeCode}</span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Name</span>
                <span className="font-medium text-slate-900">{empInfo.fullName}</span>
              </div>
              {empInfo.departmentName && (
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Department</span>
                  <span className="text-slate-800">{empInfo.departmentName}</span>
                </div>
              )}
            </div>
            {statusNotice && (
              <p className="text-center text-xs text-slate-600">{statusNotice}</p>
            )}
            <Button type="button" fullWidth size="lg" variant="secondary" disabled={busy} onClick={handleCheckApprovalStatus}>
              <RefreshCw className={`h-4 w-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
              {busy ? 'Checking...' : 'Check approval status'}
            </Button>
          </div>
        )}

        {step === 'rejected_account' && empInfo && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium uppercase tracking-wide text-slate-500">Account status</span>
              <Pill status="rejected" />
            </div>
            <div className="rounded-xl bg-red-50 p-4 text-sm text-red-900 ring-1 ring-red-200 space-y-1">
              <p className="font-medium">Your employee registration was rejected.</p>
              {empInfo.rejectionReason && <p className="text-xs text-red-800">Reason: {empInfo.rejectionReason}</p>}
              <p className="text-xs text-red-800">Rejected accounts cannot join examinations. Please contact your Coordinator.</p>
            </div>
            {empInfo.employeeCode && (
              <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm">
                <span className="text-slate-500">Employee ID</span>
                <span className="font-mono font-medium text-slate-700">{empInfo.employeeCode}</span>
              </div>
            )}
          </div>
        )}

        {step === 'set_passcode' && empInfo && (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="rounded-xl bg-emerald-50 p-3.5 text-sm ring-1 ring-emerald-200">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{empInfo.fullName}</span>
                {empInfo.employeeCode && (
                  <span className="font-mono text-xs font-semibold text-navy">{empInfo.employeeCode}</span>
                )}
              </div>
              <div className="text-xs text-slate-600">{empInfo.departmentName}</div>
              <div className="mt-1 text-xs font-medium text-emerald-800">
                Account approved. Create your 4-digit PIN to join.
              </div>
            </div>
            <PasscodeInput id="set-pin" label="Create 4-digit PIN" value={passcode} onChange={setPasscode} />
            <PasscodeInput id="set-pin-confirm" label="Confirm 4-digit PIN" value={confirmPasscode} onChange={setConfirmPasscode} />
            <Button type="submit" fullWidth size="lg" disabled={busy}>
              {busy ? 'Saving...' : 'Save PIN and join'}
            </Button>
          </form>
        )}

        {step === 'set_pin_only' && empInfo && (
          <form onSubmit={handleSetPinOnly} noValidate className="space-y-4">
            <div className="rounded-xl bg-emerald-50 p-3.5 text-sm ring-1 ring-emerald-200 space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{empInfo.fullName}</span>
                {empInfo.employeeCode && (
                  <span className="font-mono text-xs font-semibold text-navy">{empInfo.employeeCode}</span>
                )}
              </div>
              <div className="text-xs text-emerald-800">
                Your account is now active. Registration for the earlier exam has closed, so create your 4-digit PIN to access your Employee Home.
              </div>
            </div>
            <PasscodeInput id="set-pin-only" label="Create 4-digit PIN" value={passcode} onChange={setPasscode} />
            <PasscodeInput id="set-pin-only-confirm" label="Confirm 4-digit PIN" value={confirmPasscode} onChange={setConfirmPasscode} />
            <Button type="submit" fullWidth size="lg" disabled={busy}>
              {busy ? 'Saving...' : 'Save PIN and continue'}
            </Button>
          </form>
        )}

        {step === 'login' && empInfo && (
          <form onSubmit={handleSubmit} noValidate className="space-y-4">
            <div className="rounded-xl bg-slate-50 p-3.5 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-900">{empInfo.fullName}</span>
                {empInfo.employeeCode && (
                  <span className="font-mono text-xs font-medium text-navy">{empInfo.employeeCode}</span>
                )}
              </div>
              <div className="text-xs text-slate-500">{empInfo.departmentName}</div>
            </div>
            <PasscodeInput
              id="login-pin"
              label={mustChange ? 'Temporary code' : '4-digit PIN'}
              value={passcode}
              onChange={setPasscode}
            />
            {mustChange && (
              <>
                <PasscodeInput id="login-new-pin" label="New 4-digit PIN" value={newPasscode} onChange={setNewPasscode} />
                <PasscodeInput id="login-new-pin-c" label="Confirm new PIN" value={confirmNewPasscode} onChange={setConfirmNewPasscode} />
              </>
            )}
            <Button type="submit" fullWidth size="lg" disabled={busy}>
              {busy ? 'Joining...' : 'Join session'}
            </Button>
          </form>
        )}
      </Card>

      {!isSignedIn && step !== 'authenticated' && (
        <p className="text-center text-sm text-slate-600">
          Already have an account?{' '}
          <Link
            href={signInHref}
            className="font-medium text-navy underline"
          >
            Sign in
          </Link>
        </p>
      )}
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
