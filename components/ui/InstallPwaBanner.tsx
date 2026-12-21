'use client';

import { useEffect, useState } from 'react';
import { ChevronRight, Download, PlusSquare, Share, Smartphone, X } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DISMISS_SESSION_KEY = 'sg_pwa_install_dismissed_session';
// Clear any legacy 7-day localStorage dismissal so users see the prompt again
const LEGACY_DISMISS_KEY = 'sg_pwa_install_dismissed_until';

function detectStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true
  );
}

function detectPlatform(): 'ios' | 'desktop_safari' | 'other' {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (isIOS) return 'ios';
  const isSafari = /^((?!chrome|android|crios|fxios|edg).)*safari/i.test(ua);
  if (isSafari) return 'desktop_safari';
  return 'other';
}

export function InstallPwaBanner({ variant = 'banner' }: { variant?: 'banner' | 'row' }) {
  const [installed, setInstalled] = useState(true);
  const [dismissed, setDismissed] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [platform, setPlatform] = useState<'ios' | 'desktop_safari' | 'other'>('other');
  const [guideOpen, setGuideOpen] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    }

    if (detectStandalone()) {
      setInstalled(true);
      return;
    }

    setInstalled(false);
    setPlatform(detectPlatform());

    try {
      localStorage.removeItem(LEGACY_DISMISS_KEY);
      if (variant === 'banner') {
        setDismissed(sessionStorage.getItem(DISMISS_SESSION_KEY) === '1');
      }
    } catch {
      setDismissed(false);
    }

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
      setInstalled(false);
    };

    const onAppInstalled = () => {
      setInstalled(true);
      setDeferredPrompt(null);
      setGuideOpen(false);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, [variant]);

  if (installed) return null;
  if (variant === 'banner' && dismissed) return null;

  function handleDismiss() {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_SESSION_KEY, '1');
    } catch {
      // Ignore storage errors
    }
  }

  async function handleInstallClick() {
    if (deferredPrompt) {
      setInstalling(true);
      try {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice.outcome === 'accepted') {
          setInstalled(true);
        }
        setDeferredPrompt(null);
      } finally {
        setInstalling(false);
      }
      return;
    }
    setGuideOpen(true);
  }

  const guideDialog = (
    <Dialog
      open={guideOpen}
      onClose={() => setGuideOpen(false)}
      title="Install SkillGauge App"
      footer={<Button onClick={() => setGuideOpen(false)}>Got it</Button>}
    >
      {platform === 'ios' ? (
        <div className="space-y-3 text-sm text-slate-700">
          <p className="text-xs text-slate-500">
            On iPhone and iPad, install SkillGauge directly from Safari:
          </p>
          <ol className="space-y-2.5">
            <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-bold text-white">1</span>
              <div className="text-xs leading-relaxed">
                Tap the <strong className="inline-flex items-center gap-0.5 text-slate-900">Share <Share className="inline h-3.5 w-3.5" /></strong> button at the bottom of Safari.
              </div>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-bold text-white">2</span>
              <div className="text-xs leading-relaxed">
                Scroll down and tap <strong className="inline-flex items-center gap-0.5 text-slate-900"><PlusSquare className="inline h-3.5 w-3.5" /> Add to Home Screen</strong>.
              </div>
            </li>
            <li className="flex items-start gap-2.5 rounded-xl bg-slate-50 p-3">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-navy text-xs font-bold text-white">3</span>
              <div className="text-xs leading-relaxed">
                Tap <strong className="text-slate-900">Add</strong> in the top-right corner.
              </div>
            </li>
          </ol>
        </div>
      ) : platform === 'desktop_safari' ? (
        <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
          <p>To install SkillGauge on Mac Safari:</p>
          <ol className="list-decimal space-y-2 pl-5">
            <li>Click <strong>File</strong> in the top menu bar (or the <strong>Share</strong> icon in the toolbar).</li>
            <li>Select <strong>Add to Dock</strong>.</li>
            <li>Click <strong>Add</strong> to launch SkillGauge like a native app.</li>
          </ol>
        </div>
      ) : (
        <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
          <p>To install SkillGauge on your device:</p>
          <ol className="list-decimal space-y-2 pl-5">
            <li><strong>Android (Chrome / Edge):</strong> Tap the <strong>⋮</strong> menu → <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
            <li><strong>Laptop / Desktop (Chrome / Edge):</strong> Click the <strong>Install</strong> icon on the right side of the address bar, or open menu → <strong>Save and share → Install SkillGauge</strong>.</li>
          </ol>
        </div>
      )}
    </Dialog>
  );

  if (variant === 'row') {
    return (
      <>
        <button
          type="button"
          onClick={handleInstallClick}
          disabled={installing}
          className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50 active:bg-slate-100 disabled:opacity-60"
        >
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-100 text-emerald-800">
              <Download className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <div className="text-sm font-semibold text-slate-900">Install SkillGauge App</div>
              <div className="text-xs text-slate-500">Add to home screen for faster access</div>
            </div>
          </div>
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
        </button>
        {guideDialog}
      </>
    );
  }

  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-2.5 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-200/90">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-navy/10 text-navy">
            <Smartphone className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="truncate text-xs font-semibold text-slate-900">Install SkillGauge App</div>
            <div className="truncate text-[11px] text-slate-500">
              {deferredPrompt
                ? 'Quick access from your home screen'
                : platform === 'ios'
                  ? 'Add to your iPhone / iPad home screen'
                  : 'Add to your device for faster access'}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Button size="sm" onClick={handleInstallClick} loading={installing}>
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Install
          </Button>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Dismiss install banner"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      {guideDialog}
    </>
  );
}
