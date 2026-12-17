'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';

type Step = 'entry' | 'new' | 'set_passcode' | 'login' | 'waiting';

function JoinFlow() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const qrToken = searchParams.get('t') || '';

  const [step, setStep] = useState<Step>('entry');
  const [sessionCode, setSessionCode] = useState('');
  const [mobile, setMobile] = useState('');
  const [fullName, setFullName] = useState('');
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
  }, [step, sessionInfo?.id]);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const res = await fetch('/api/join/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qrToken, sessionCode: sessionCode.trim().toUpperCase(), mobile }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not verify session');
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
        if (data.tempPasscodeExpired) setError('Temporary passcode expired. Ask Admin for a new reset.');
        setStep('login');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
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
        setError(data.error || 'Set a new 4-digit passcode to continue.');
        return;
      }
      if (!res.ok) throw new Error(data.error || 'Could not join session');
      setStep('waiting');
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  if (step === 'waiting') {
    const pStatus = statusData?.participantStatus || 'waiting';
    const sStatus = statusData?.sessionStatus || 'ready';
    return (
      <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
        <div className="space-y-4 rounded-xl border bg-white p-6 shadow-sm">
          <div className="inline-block rounded-full bg-emerald-100 px-3 py-1 text-xs font-semibold text-emerald-800">
            {pStatus === 'rejected' ? 'Rejected' : pStatus === 'approved' ? 'Approved' : 'Registered'}
          </div>
          <h1 className="text-xl font-bold text-navy">{statusData?.examName || sessionInfo?.examName}</h1>
          <div className="text-sm text-slate-700">
            <div><strong>{statusData?.employeeName || empInfo?.fullName || fullName}</strong></div>
            <div className="text-slate-500">{statusData?.departmentName || empInfo?.departmentName}</div>
          </div>

          {pStatus === 'rejected' ? (
            <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              You were not approved for this session{statusData?.rejectionReason ? `: ${statusData.rejectionReason}` : '.'}
            </div>
          ) : pStatus === 'approved' && sStatus === 'ready' ? (
            <div className="space-y-2 rounded-lg bg-amber-50 p-4 text-sm text-slate-800">
              <div className="font-semibold text-navy">Exam Rules — Please Read</div>
              <ul className="list-disc space-y-1 pl-5 text-xs">
                <li>Keep your phone on silent.</li>
                <li>Take only urgent calls, and step outside to do so.</li>
                <li>Do not talk to others during the exam.</li>
                <li>Do not look at other people&apos;s screens.</li>
                <li>Answer on your own.</li>
                <li>The timer starts when the admin begins the exam. Keep this page open.</li>
              </ul>
            </div>
          ) : (
            <div className="rounded-lg bg-slate-50 p-4 text-sm text-slate-700">
              <div className="font-medium">Waiting for admin approval</div>
              <p className="mt-1 text-xs text-slate-500">Please wait. Do not close this page.</p>
            </div>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
      <h1 className="mb-1 text-center text-2xl font-bold text-navy">SkillGauge</h1>
      <p className="mb-6 text-center text-sm text-slate-500">
        {sessionInfo ? `${sessionInfo.examName}` : qrToken ? 'QR session detected. Enter your mobile number.' : 'Enter the session code and your mobile number.'}
      </p>

      {error && <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      {step === 'entry' && (
        <form onSubmit={handleLookup} className="space-y-4">
          {!qrToken && (
            <input
              value={sessionCode}
              onChange={(e) => setSessionCode(e.target.value.toUpperCase())}
              placeholder="6-character session code"
              maxLength={6}
              required
              className="w-full rounded-lg border px-4 py-3 text-center font-mono text-lg tracking-widest uppercase"
            />
          )}
          <input
            inputMode="numeric"
            value={mobile}
            onChange={(e) => setMobile(e.target.value)}
            placeholder="10-digit mobile number"
            required
            className="w-full rounded-lg border px-4 py-3 text-lg"
          />
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-navy py-3.5 text-base font-semibold text-white disabled:opacity-50">
            {busy ? 'Checking...' : 'Continue'}
          </button>
          <p className="text-center text-xs text-slate-500">
            Checking past results? <Link href="/employee/login" className="font-medium text-navy underline">Employee Login</Link>
          </p>
        </form>
      )}

      {step === 'new' && (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="text-xs font-medium text-slate-600">New Registration ({mobile})</div>
          <input value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Full Name" required className="w-full rounded-lg border px-4 py-3 text-base" />
          <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} required className="w-full rounded-lg border px-4 py-3 text-base">
            {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
          <input type="password" inputMode="numeric" maxLength={4} value={passcode} onChange={(e) => setPasscode(e.target.value)} placeholder="Create 4-digit passcode" required className="w-full rounded-lg border px-4 py-3 text-base" />
          <input type="password" inputMode="numeric" maxLength={4} value={confirmPasscode} onChange={(e) => setConfirmPasscode(e.target.value)} placeholder="Confirm 4-digit passcode" required className="w-full rounded-lg border px-4 py-3 text-base" />
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-navy py-3.5 text-base font-semibold text-white">{busy ? 'Registering...' : 'Register & Join'}</button>
        </form>
      )}

      {step === 'set_passcode' && empInfo && (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="rounded-lg bg-slate-50 p-3 text-sm">
            <div className="font-semibold text-navy">{empInfo.fullName}</div>
            <div className="text-xs text-slate-500">{empInfo.departmentName}</div>
          </div>
          <input type="password" inputMode="numeric" maxLength={4} value={passcode} onChange={(e) => setPasscode(e.target.value)} placeholder="Set 4-digit passcode" required className="w-full rounded-lg border px-4 py-3 text-base" />
          <input type="password" inputMode="numeric" maxLength={4} value={confirmPasscode} onChange={(e) => setConfirmPasscode(e.target.value)} placeholder="Confirm 4-digit passcode" required className="w-full rounded-lg border px-4 py-3 text-base" />
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-navy py-3.5 text-base font-semibold text-white">{busy ? 'Saving...' : 'Set Passcode & Join'}</button>
        </form>
      )}

      {step === 'login' && empInfo && (
        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="rounded-lg bg-slate-50 p-3 text-sm">
            <div className="font-semibold text-navy">{empInfo.fullName}</div>
            <div className="text-xs text-slate-500">{empInfo.departmentName}</div>
          </div>
          <input type="password" inputMode="numeric" maxLength={4} value={passcode} onChange={(e) => setPasscode(e.target.value)} placeholder={mustChange ? 'Enter 4-digit temporary code' : 'Enter 4-digit passcode'} required className="w-full rounded-lg border px-4 py-3 text-base" />
          {mustChange && (
            <>
              <input type="password" inputMode="numeric" maxLength={4} value={newPasscode} onChange={(e) => setNewPasscode(e.target.value)} placeholder="New 4-digit passcode" required className="w-full rounded-lg border px-4 py-3 text-base" />
              <input type="password" inputMode="numeric" maxLength={4} value={confirmNewPasscode} onChange={(e) => setConfirmNewPasscode(e.target.value)} placeholder="Confirm new 4-digit passcode" required className="w-full rounded-lg border px-4 py-3 text-base" />
            </>
          )}
          <button type="submit" disabled={busy} className="w-full rounded-lg bg-navy py-3.5 text-base font-semibold text-white">{busy ? 'Joining...' : 'Join Session'}</button>
        </form>
      )}
    </main>
  );
}

export default function JoinPage() {
  return (
    <Suspense fallback={<main className="p-6 text-center text-sm text-slate-500">Loading...</main>}>
      <JoinFlow />
    </Suspense>
  );
}
