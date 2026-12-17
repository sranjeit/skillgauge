import { NextResponse } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { generateTempPasscode, hashPasscode } from '@/lib/security';

export async function POST(_req: Request, { params }: { params: { id: string } }) {
  try {
    const admin = await requireAdminApi();
    const tempCode = generateTempPasscode();
    const tempHash = await hashPasscode(tempCode);
    const supabase = createSupabaseServiceClient();

    const { data, error } = await supabase.rpc('issue_temp_passcode', {
      p_employee_id: params.id,
      p_admin_id: admin.id,
      p_temp_passcode_hash: tempHash,
    });

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    // Shown once to the admin; never logged
    return NextResponse.json({
      tempPasscode: tempCode,
      expiresAt: (data as any)?.temp_passcode_expires_at,
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
