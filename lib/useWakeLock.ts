'use client';

import { useEffect, useRef, useState } from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: 'release', listener: () => void) => void;
  removeEventListener?: (type: 'release', listener: () => void) => void;
}

/**
 * Keeps the device / projector screen awake using the Screen Wake Lock API
 * while `enabled` is true. Automatically re-acquires the lock when returning
 * to the tab and releases it cleanly when disabled or unmounted.
 */
export function useScreenWakeLock(enabled: boolean): { supported: boolean; active: boolean } {
  const [supported, setSupported] = useState(false);
  const [active, setActive] = useState(false);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);

  useEffect(() => {
    const hasApi =
      typeof navigator !== 'undefined' &&
      'wakeLock' in navigator &&
      typeof (navigator as any).wakeLock?.request === 'function';
    setSupported(hasApi);

    if (!hasApi || !enabled) {
      if (sentinelRef.current && !sentinelRef.current.released) {
        sentinelRef.current.release().catch(() => undefined);
      }
      sentinelRef.current = null;
      setActive(false);
      return;
    }

    let cancelled = false;

    const releaseCurrent = async () => {
      const s = sentinelRef.current;
      sentinelRef.current = null;
      setActive(false);
      if (s && !s.released) {
        try {
          await s.release();
        } catch {
          // Ignore release errors
        }
      }
    };

    const requestLock = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (sentinelRef.current && !sentinelRef.current.released) return;
      try {
        const sentinel: WakeLockSentinelLike = await (navigator as any).wakeLock.request('screen');
        if (cancelled) {
          sentinel.release().catch(() => undefined);
          return;
        }
        sentinelRef.current = sentinel;
        setActive(true);
        sentinel.addEventListener?.('release', () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
            setActive(false);
          }
        });
      } catch {
        // Browser may reject if battery saver is on or document not focused; retry on next interaction/visibility
        setActive(false);
      }
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        requestLock();
      }
    };

    const onUserInteraction = () => {
      if (!sentinelRef.current || sentinelRef.current.released) {
        requestLock();
      }
    };

    requestLock();
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);
    window.addEventListener('pointerdown', onUserInteraction, { passive: true });
    window.addEventListener('keydown', onUserInteraction, { passive: true });

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
      window.removeEventListener('pointerdown', onUserInteraction);
      window.removeEventListener('keydown', onUserInteraction);
      releaseCurrent();
    };
  }, [enabled]);

  return { supported, active };
}
