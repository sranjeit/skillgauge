'use client';

import { useState, type FormEvent, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Award, BarChart3, CheckCircle2, ClipboardCheck, Shield } from 'lucide-react';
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
    } catch {
      setFormErr("Couldn't reach the sign-in service. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {formErr && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200"
        >
          {formErr}
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor="admin-email" className="block text-sm font-medium text-slate-700">
          Work email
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
          className={`h-12 w-full rounded-xl bg-slate-50/60 px-4 text-sm text-slate-900 placeholder:text-slate-400 transition-all duration-150 focus:bg-white focus:outline-none ${
            emailErr
              ? 'border border-red-500 focus:ring-4 focus:ring-red-100'
              : 'border border-slate-200 hover:border-slate-300 focus:border-navy focus:ring-4 focus:ring-navy/10'
          }`}
        />
        {emailErr && (
          <p id="admin-email-error" role="alert" className="text-xs text-red-700">
            {emailErr}
          </p>
        )}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label htmlFor="admin-password" className="block text-sm font-medium text-slate-700">
            Password
          </label>
          <button
            type="button"
            onClick={() => setShowForgotHelp((prev) => !prev)}
            className="rounded text-xs font-medium text-navy transition-colors hover:text-navy-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky"
          >
            Forgot password?
          </button>
        </div>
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
            className={`h-12 w-full rounded-xl bg-slate-50/60 pl-4 pr-16 text-sm text-slate-900 placeholder:text-slate-400 transition-all duration-150 focus:bg-white focus:outline-none ${
              passErr
                ? 'border border-red-500 focus:ring-4 focus:ring-red-100'
                : 'border border-slate-200 hover:border-slate-300 focus:border-navy focus:ring-4 focus:ring-navy/10'
            }`}
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-navy transition-colors hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky"
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>
        {passErr && (
          <p id="admin-password-error" role="alert" className="text-xs text-red-700">
            {passErr}
          </p>
        )}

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
        className="h-12 rounded-xl text-sm font-semibold shadow-sm"
      >
        {busy ? 'Signing in...' : 'Sign in to Admin Portal'}
      </Button>
    </form>
  );
}

export default function AdminLoginPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-gradient-to-br from-slate-100 via-slate-50 to-sky-50/70 p-4 sm:p-8">
      <div className="grid w-full max-w-[1000px] overflow-hidden rounded-3xl bg-white shadow-2xl shadow-slate-900/10 ring-1 ring-slate-200/80 md:min-h-[620px] md:grid-cols-12">
        {/* Left brand panel */}
        <section className="relative hidden flex-col justify-between overflow-hidden bg-gradient-to-br from-[#0c213f] via-navy to-[#1b4673] p-10 text-white md:col-span-6 md:flex lg:p-12">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-sky-400/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-24 h-80 w-80 rounded-full bg-indigo-400/15 blur-3xl"
          />

          {/* Brand Header */}
          <div className="relative flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white shadow-md">
              <GaugeIcon size={30} variant="navy" />
            </div>
            <div>
              <div className="text-xl font-bold tracking-tight leading-none">
                <span className="text-white">Skill</span>
                <span className="text-sky-300">Gauge</span>
              </div>
              <p className="mt-1 text-xs font-medium text-sky-200/90">
                Workforce Skill Assessment Platform
              </p>
            </div>
          </div>

          {/* Value Proposition */}
          <div className="relative my-auto space-y-6 py-8">
            <div className="space-y-3">
              <h1 className="text-3xl font-bold leading-[1.18] tracking-tight text-white lg:text-4xl">
                Measure skills with clarity and confidence.
              </h1>
              <p className="max-w-sm text-sm leading-relaxed text-sky-100/85">
                A structured competency assessment platform designed to evaluate technical readiness, track skill growth, and strengthen operational excellence.
              </p>
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex items-start gap-3 rounded-2xl bg-white/[0.07] px-4 py-3 ring-1 ring-white/10 backdrop-blur-sm">
                <ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                <div className="text-xs leading-relaxed text-sky-50">
                  <strong className="font-semibold text-white">Standardised Assessments</strong> — Role-relevant question banks tailored across plant departments.
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-2xl bg-white/[0.07] px-4 py-3 ring-1 ring-white/10 backdrop-blur-sm">
                <Award className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                <div className="text-xs leading-relaxed text-sky-50">
                  <strong className="font-semibold text-white">Controlled Live Evaluations</strong> — Verified participation with reliable, timed exam execution.
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-2xl bg-white/[0.07] px-4 py-3 ring-1 ring-white/10 backdrop-blur-sm">
                <BarChart3 className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" aria-hidden="true" />
                <div className="text-xs leading-relaxed text-sky-50">
                  <strong className="font-semibold text-white">Actionable Skill Insights</strong> — Transparent scoring, competency history, and exportable reports.
                </div>
              </div>
            </div>
          </div>

          {/* Left panel footer credit */}
          <div className="relative border-t border-white/15 pt-4">
            <p className="text-xs font-semibold tracking-wide text-sky-100">
              Designed &amp; Developed by Power Plant - C&amp;I Team
            </p>
          </div>
        </section>

        {/* Right sign-in panel */}
        <section className="flex flex-col justify-between bg-white p-7 sm:p-10 md:col-span-6 lg:p-12">
          {/* Mobile brand header */}
          <div className="mb-6 flex items-center gap-3 md:hidden">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-navy shadow-sm">
              <GaugeIcon size={26} variant="white" />
            </div>
            <div>
              <div className="text-lg font-bold leading-none text-navy">
                Skill<span className="text-sky-600">Gauge</span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">Workforce Skill Assessment Platform</p>
            </div>
          </div>

          <div className="my-auto w-full">
            <div className="mb-6 space-y-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-navy/8 px-3 py-1 text-xs font-semibold text-navy ring-1 ring-navy/15">
                <Shield className="h-3.5 w-3.5" aria-hidden="true" />
                Admin &amp; Coordinator Portal
              </span>
              <h2 className="text-2xl font-bold tracking-tight text-slate-900 sm:text-3xl">
                Welcome back
              </h2>
              <p className="text-sm text-slate-500">
                Sign in with your administrator credentials to continue.
              </p>
            </div>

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

            {/* Clear, prominent Employee Exam entry button */}
            <div className="mt-7 space-y-3 border-t border-slate-100 pt-6">
              <div className="flex items-center justify-center gap-2 text-xs font-medium text-slate-400">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
                <span>Employee Assessment Portal</span>
              </div>
              <Link href="/employee/login" className="block">
                <Button
                  type="button"
                  variant="secondary"
                  fullWidth
                  size="lg"
                  className="h-12 rounded-xl border-2 border-navy/20 bg-sky-50/60 text-sm font-semibold text-navy hover:border-navy/40 hover:bg-sky-50"
                >
                  <span>Taking an exam</span>
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Button>
              </Link>
            </div>
          </div>

          {/* Mobile footer credit */}
          <p className="mt-6 text-center text-xs font-medium text-slate-500 md:hidden">
            Designed &amp; Developed by Power Plant - C&amp;I Team
          </p>
        </section>
      </div>
    </main>
  );
}
