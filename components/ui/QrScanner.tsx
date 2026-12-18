'use client';

import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { X } from 'lucide-react';
import { Button } from './Button';

export interface QrScanResult {
  qrToken?: string;
  sessionCode?: string;
}

function parseScannedValue(raw: string): QrScanResult | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    const token = url.searchParams.get('t');
    if (token && token.length >= 16) return { qrToken: token };
  } catch {
    // Not a full URL — check if raw 6-char session code or token
  }
  const codeMatch = trimmed.toUpperCase().match(/^[A-Z2-9]{6}$/);
  if (codeMatch) return { sessionCode: codeMatch[0] };
  return null;
}

export function QrScanner({
  onDetected,
  onClose,
}: {
  onDetected: (result: QrScanResult) => void;
  onClose: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [camError, setCamError] = useState<string | null>(null);
  const [hint, setHint] = useState<string>('Point your camera at the QR code on the screen.');

  useEffect(() => {
    let active = true;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let lastTick = 0;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCamError('Camera scanning is not supported in this browser. Enter the 6-character session code instead.');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 720 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();

        const scan = (now: number) => {
          if (!active) return;
          if (now - lastTick >= 150 && video.readyState === video.HAVE_ENOUGH_DATA) {
            lastTick = now;
            const canvas = canvasRef.current;
            if (canvas) {
              const w = video.videoWidth;
              const h = video.videoHeight;
              if (w > 0 && h > 0) {
                canvas.width = w;
                canvas.height = h;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(video, 0, 0, w, h);
                  const img = ctx.getImageData(0, 0, w, h);
                  const code = jsQR(img.data, w, h, { inversionAttempts: 'dontInvert' });
                  if (code?.data) {
                    const parsed = parseScannedValue(code.data);
                    if (parsed) {
                      active = false;
                      stream?.getTracks().forEach((t) => t.stop());
                      onDetected(parsed);
                      return;
                    }
                    setHint("That QR code isn't a SkillGauge session. Scan the room QR.");
                  }
                }
              }
            }
          }
          rafId = requestAnimationFrame(scan);
        };
        rafId = requestAnimationFrame(scan);
      } catch {
        setCamError('Camera access was denied. Allow camera permission or enter the 6-character session code below.');
      }
    }

    start();

    return () => {
      active = false;
      cancelAnimationFrame(rafId);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onDetected]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-semibold text-slate-900">Scan session QR</span>
        <Button variant="ghost" size="sm" onClick={onClose} aria-label="Close scanner">
          <X className="h-4 w-4" /> Close
        </Button>
      </div>

      {camError ? (
        <div role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900 ring-1 ring-amber-200">
          {camError}
        </div>
      ) : (
        <div className="relative overflow-hidden rounded-2xl bg-slate-900 aspect-square">
          <video ref={videoRef} playsInline muted autoPlay className="h-full w-full object-cover" />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
          >
            <div className="h-52 w-52 rounded-2xl border-2 border-white/90 shadow-[0_0_0_9999px_rgba(15,37,64,0.45)]" />
          </div>
          <canvas ref={canvasRef} className="hidden" />
        </div>
      )}

      {!camError && <p className="text-center text-xs text-slate-500">{hint}</p>}
    </div>
  );
}
