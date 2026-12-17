import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { logAuditEvent } from '@/lib/audit';

export async function GET() {
  try {
    const admin = await requireAdminApi();
    if (admin.role !== 'super_admin') return NextResponse.json({ error: 'Forbidden: Super Admin only' }, { status: 403 });

    const supabase = createSupabaseServiceClient();
    const { data } = await supabase.from('app_settings').select('key, value').eq('key', 'default_cooldown_days').maybeSingle();
    return NextResponse.json({ defaultCooldownDays: Number(data?.value ?? 7) });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    if (admin.role !== 'super_admin') return NextResponse.json({ error: 'Forbidden: Super Admin only' }, { status: 403 });

    const { defaultCooldownDays } = await request.json();
    const days = Number(defaultCooldownDays);
    if (!Number.isInteger(days) || days < 0 || days > 365) {
      return NextResponse.json({ error: 'Cooldown days must be an integer between 0 and 365' }, { status: 400 });
    }

    const supabase = createSupabaseServiceClient();
    const { error } = await supabase
      .from('app_settings')
      .upsert({ key: 'default_cooldown_days', value: days, updated_by: admin.id }, { onConflict: 'key' });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAuditEvent({
      actorId: admin.id,
      action: 'settings.update',
      entityType: 'app_settings',
      entityId: 'default_cooldown_days',
      details: { default_cooldown_days: days },
    });

    return NextResponse.json({ defaultCooldownDays: days });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
