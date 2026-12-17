'use client';

import { useState, type FormEvent, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { CheckCircle2, Smartphone } from 'lucide-react';
import { createSupabaseBrowserClient } from '@/lib/supabase/browser';
import { GaugeIcon } from '@/components/ui/Logo';
import { Button } from '@/components/ui/Button';
import { Skeleton } from '@/components/ui/States';

function AdminLoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotHelp, setShowForgotHelp] = useState(false);
  const [emailErr, setEmailErr] = useState<string | null>(null);
  const [passErr, setPassErr] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(
    params.get('error') === 'not_authorised'
      ? "This account doesn't have admin access. Ask a Super Admin to add you."
      : null,
  );
  const [busy, setBusy] = useState(false);

  function validateEmail(v: string) {
    if (!v.trim()) return 'Enter your work email.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())) return 'Enter a valid email address.';
    return null;
  }

  function validatePassword(v: string) {
    if (!v) return 'Enter your password.';
    return null;
  }

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const eErr = validateEmail(email);
    const pErr = validatePassword(password);
    setEmailErr(eErr);
    setPassErr(pErr);
    if (eErr || pErr) {
      setFormErr(eErr || pErr);
      return;
    }

    setBusy(true);
    setFormErr(null);
    try {
      const supabase = createSupabaseBrowserClient();
      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) {
        setFormErr("That email and password don't match.");
        return;
      }
      router.replace('/admin');
      router.refresh();
    } catch {
      setFormErr("Couldn't reach the sign-in service. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-5">
      {formErr && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200"
        >
          {formErr}
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="admin-email" className="block text-sm font-medium text-slate-800">
          Email
        </label>
        <input
          id="admin-email"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(e) => {
            setEmail(e.target.value);
            if (emailErr) setEmailErr(validateEmail(e.target.value));
          }}
          onBlur={() => setEmailErr(validateEmail(email))}
          placeholder="name@company.com"
          aria-invalid={Boolean(emailErr)}
          aria-describedby={emailErr ? 'admin-email-error' : undefined}
          className={`h-12 w-full rounded-xl bg-white px-4 text-sm text-slate-900 placeholder:text-slate-400 transition-all duration-150 focus:outline-none ${
            emailErr
              ? 'border border-red-500 focus:ring-4 focus:ring-red-100'
              : 'border border-slate-300 focus:border-sky focus:ring-4 focus:ring-sky/20'
          }`}
        />
        {emailErr && (
          <p id="admin-email-error" role="alert" className="text-xs text-red-700">
            {emailErr}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <label htmlFor="admin-password" className="block text-sm font-medium text-slate-800">
          Password
        </label>
        <div className="relative">
          <input
            id="admin-password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              if (passErr) setPassErr(validatePassword(e.target.value));
            }}
            onBlur={() => setPassErr(validatePassword(password))}
            placeholder="••••••••••••"
            aria-invalid={Boolean(passErr)}
            aria-describedby={passErr ? 'admin-password-error' : undefined}
            className={`h-12 w-full rounded-xl bg-white pl-4 pr-16 text-sm text-slate-900 placeholder:text-slate-400 transition-all duration-150 focus:outline-none ${
              passErr
                ? 'border border-red-500 focus:ring-4 focus:ring-red-100'
                : 'border border-slate-300 focus:border-sky focus:ring-4 focus:ring-sky/20'
            }`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2.5 py-1.5 text-sm font-medium text-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky"
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>
        {passErr && (
          <p id="admin-password-error" role="alert" className="text-xs text-red-700">
            {passErr}
          </p>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={() => setShowForgotHelp((prev) => !prev)}
            className="text-sm font-medium text-navy transition-colors hover:text-navy-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky rounded"
          >
            Forgot password?
          </button>
        </div>

        {showForgotHelp && (
          <div className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-xs text-slate-600 ring-1 ring-slate-200">
            Contact a Super Admin to reset your admin account password.
          </div>
        )}
      </div>

      <Button
        type="submit"
        fullWidth
        size="lg"
        disabled={busy}
        className="rounded-xl h-12 text-base font-semibold"
      >
        {busy ? 'Signing in...' : 'Sign in'}
      </Button>
    </form>
  );
}

export default function AdminLoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-100 p-4 sm:p-8">
      <div className="grid w-full max-w-[980px] overflow-hidden rounded-3xl bg-white shadow-xl ring-1 ring-slate-200/80 md:min-h-[600px] md:grid-cols-12">
        {/* Left brand panel */}
        <section className="relative hidden flex-col justify-between overflow-hidden bg-navy p-10 text-white md:col-span-6 md:flex lg:p-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-sky/15 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-24 h-72 w-72 rounded-full bg-navy-light/30 blur-3xl"
          />

          <div className="relative flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-sm">
              <GaugeIcon size={30} variant="navy" />
            </div>
            <div>
              <div className="text-xl font-semibold tracking-tight leading-none">
                <span className="text-white">Skill</span>
                <span className="text-sky-light">Gauge</span>
              </div>
              <p className="mt-1 text-xs font-medium text-sky-light/85">
                Skill assessment platform
              </p>
            </div>
          </div>

          <div className="relative my-auto space-y-6 py-10">
            <div className="space-y-3">
              <h1 className="text-4xl font-semibold leading-[1.15] tracking-tight text-white">
                Know where your team stands.
              </h1>
              <p className="max-w-sm text-base leading-relaxed text-slate-300">
                Sign in to manage exams and sessions.
              </p>
            </div>

            <ul className="space-y-2.5 pt-2 text-sm text-slate-300">
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-light" aria-hidden="true" />
                <span>Room QR join with live in-person approval</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-light" aria-hidden="true" />
                <span>Real-time projector standings with lower-score privacy</span>
              </li>
              <li className="flex items-center gap-2.5">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-sky-light" aria-hidden="true" />
                <span>Server-timed assessments and audited reports</span>
              </li>
            </ul>
          </div>

          <p className="relative text-sm font-medium text-sky-light/85">
            Admins and coordinators
          </p>
        </section>

        {/* Right sign-in panel */}
        <section className="flex flex-col justify-between bg-white p-8 sm:p-10 md:col-span-6 lg:p-12">
          <div className="mb-8 flex items-center gap-3 md:hidden">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-navy">
              <GaugeIcon size={24} variant="white" />
            </div>
            <div>
              <div className="text-lg font-semibold leading-none text-navy">
                Skill<span className="text-sky">Gauge</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">Admins and coordinators</p>
            </div>
          </div>

          <div className="my-auto w-full">
            <h2 className="text-3xl font-semibold tracking-tight text-slate-900">
              Welcome back
            </h2>
            <p className="mt-2 mb-8 text-sm leading-relaxed text-slate-500">
              Sign in with your admin email and password.
            </p>

            <Suspense
              fallback={
                <div className="space-y-4">
                  <Skeleton className="h-12" />
                  <Skeleton className="h-12" />
                  <Skeleton className="h-12" />
                </div>
              }
            >
              <AdminLoginForm />
            </Suspense>
          </div>

          <div className="mt-8 border-t border-slate-100 pt-5">
            <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5">
                <Smartphone className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
                Taking an exam on mobile?
              </span>
              <Link href="/join" className="font-medium text-navy hover:underline">
                Join a session
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
