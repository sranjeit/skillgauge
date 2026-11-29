'use client';

// Phase 1 shell. Joining logic (QR token, session code, mobile validation)
// is implemented in Phase 4 through server route handlers.
import { useEffect, useState } from 'react';

export default function JoinPage() {
  const [registered, setRegistered] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }
  }, []);

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center p-6">
      <h1 className="mb-2 text-center text-2xl font-semibold text-navy">Welcome to SkillGauge</h1>
      <p className="mb-8 text-center text-sm text-slate-600">
        Enter your registered mobile number and the session code shown on the screen.
      </p>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setRegistered(false); }}>
        <input
          inputMode="numeric"
          autoComplete="tel-national"
          placeholder="Mobile number"
          className="w-full rounded-lg border border-slate-300 px-4 py-4 text-lg"
          disabled
        />
        <input
          inputMode="text"
          autoCapitalize="characters"
          placeholder="Session code"
          className="w-full rounded-lg border border-slate-300 px-4 py-4 text-lg"
          disabled
        />
        <button type="submit" disabled className="w-full rounded-lg bg-navy py-4 text-lg font-semibold text-white opacity-60">
          JOIN EXAMINATION
        </button>
      </form>
      {registered && <p>Registered</p>}
      <p className="mt-6 text-center text-xs text-slate-500">Joining becomes available in the next phase.</p>
    </main>
  );
}
