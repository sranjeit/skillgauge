import { NextResponse } from 'next/server';
import { revokeEmployeeSessionCookie } from '@/lib/security';

export async function POST() {
  await revokeEmployeeSessionCookie();
  return NextResponse.json({ ok: true });
}
