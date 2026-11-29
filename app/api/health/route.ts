import { NextResponse } from 'next/server';

// Liveness check only. Returns no configuration or data.
export function GET() {
  return NextResponse.json({ status: 'ok' });
}
