import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { logAuditEvent } from '@/lib/audit';
import {
  BRANDING_SETTING_KEYS,
  DEFAULT_INITIATIVE_SUBTITLE,
  DEFAULT_INITIATIVE_TITLE,
} from '@/lib/branding';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const admin = await requireAdminApi();
    const isSuperAdmin = admin.role === 'super_admin';
    const supabase = createSupabaseServiceClient();

    const { data: settingsRows } = await supabase
      .from('app_settings')
      .select('key, value')
      .in('key', [
        'default_cooldown_days',
        'default_passing_percentage',
        'default_questions_per_attempt',
        BRANDING_SETTING_KEYS.initiativeTitle,
        BRANDING_SETTING_KEYS.initiativeSubtitle,
      ]);

    const map = new Map((settingsRows || []).map((r) => [r.key, r.value]));
    const rawTitle = map.get(BRANDING_SETTING_KEYS.initiativeTitle);
    const rawSubtitle = map.get(BRANDING_SETTING_KEYS.initiativeSubtitle);
    let admins: any[] = [];
    if (isSuperAdmin) {
      const [{ data: adminRows }, { data: authUsers }] = await Promise.all([
        supabase
          .from('admin_profiles')
          .select('id, full_name, role, is_active, created_at')
          .order('created_at', { ascending: true }),
        supabase.auth.admin.listUsers(),
      ]);
      const emailById = new Map((authUsers?.users || []).map((u) => [u.id, u.email || '']));
      admins = (adminRows || []).map((a) => ({ ...a, email: emailById.get(a.id) || '' }));
    }

    return NextResponse.json({
      isSuperAdmin,
      defaultCooldownDays: Number(map.get('default_cooldown_days') ?? 7),
      defaultPassingPercentage: Number(map.get('default_passing_percentage') ?? 80),
      defaultQuestionsPerAttempt: Number(map.get('default_questions_per_attempt') ?? 20),
      initiativeTitle: typeof rawTitle === 'string' ? rawTitle : DEFAULT_INITIATIVE_TITLE,
      initiativeSubtitle: typeof rawSubtitle === 'string' ? rawSubtitle : DEFAULT_INITIATIVE_SUBTITLE,
      admins,
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    if (admin.role !== 'super_admin') {
      return NextResponse.json({ error: 'Forbidden: Super Admin only' }, { status: 403 });
    }

    const body = await request.json();
    const supabase = createSupabaseServiceClient();

    // Branding text update
    if (body.section === 'branding') {
      const title = typeof body.initiativeTitle === 'string' ? body.initiativeTitle.trim() : '';
      const subtitle = typeof body.initiativeSubtitle === 'string' ? body.initiativeSubtitle.trim() : '';
      if (title.length > 160 || subtitle.length > 200) {
        return NextResponse.json({ error: 'Branding text is too long (max 160 / 200 characters).' }, { status: 400 });
      }
      const rows = [
        { key: BRANDING_SETTING_KEYS.initiativeTitle, value: title, updated_by: admin.id },
        { key: BRANDING_SETTING_KEYS.initiativeSubtitle, value: subtitle, updated_by: admin.id },
      ];
      const { error } = await supabase.from('app_settings').upsert(rows, { onConflict: 'key' });
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });

      await logAuditEvent({
        actorId: admin.id,
        action: 'settings.update_branding',
        entityType: 'app_settings',
        entityId: 'branding',
        details: { initiative_title: title, initiative_subtitle: subtitle },
      });

      return NextResponse.json({ initiativeTitle: title, initiativeSubtitle: subtitle });
    }

    const days = Number(body.defaultCooldownDays);
    const passing = Number(body.defaultPassingPercentage ?? 80);
    const qCount = Number(body.defaultQuestionsPerAttempt ?? 20);

    if (!Number.isInteger(days) || days < 1 || days > 365) {
      return NextResponse.json({ error: 'Cooldown days must be between 1 and 365' }, { status: 400 });
    }
    if (!Number.isInteger(passing) || passing < 1 || passing > 100) {
      return NextResponse.json({ error: 'Passing percentage must be between 1 and 100' }, { status: 400 });
    }
    if (!Number.isInteger(qCount) || qCount < 1 || qCount > 200) {
      return NextResponse.json({ error: 'Questions per attempt must be between 1 and 200' }, { status: 400 });
    }

    const rows = [
      { key: 'default_cooldown_days', value: days, updated_by: admin.id },
      { key: 'default_passing_percentage', value: passing, updated_by: admin.id },
      { key: 'default_questions_per_attempt', value: qCount, updated_by: admin.id },
    ];
    const { error } = await supabase.from('app_settings').upsert(rows, { onConflict: 'key' });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    await logAuditEvent({
      actorId: admin.id,
      action: 'settings.update',
      entityType: 'app_settings',
      entityId: 'global_defaults',
      details: { default_cooldown_days: days, default_passing_percentage: passing, default_questions_per_attempt: qCount },
    });

    return NextResponse.json({
      defaultCooldownDays: days,
      defaultPassingPercentage: passing,
      defaultQuestionsPerAttempt: qCount,
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    if (admin.role !== 'super_admin') {
      return NextResponse.json({ error: 'Forbidden: Super Admin only' }, { status: 403 });
    }

    const { email, fullName, role, password } = await request.json();
    if (!email || !fullName || !['super_admin', 'coordinator'].includes(role)) {
      return NextResponse.json({ error: 'Provide a valid email, full name, and role.' }, { status: 400 });
    }
    if (!password || String(password).length < 8) {
      return NextResponse.json({ error: 'Temporary password must be at least 8 characters.' }, { status: 400 });
    }

    const supabase = createSupabaseServiceClient();
    const { data: created, error: authErr } = await supabase.auth.admin.createUser({
      email: String(email).trim().toLowerCase(),
      password: String(password),
      email_confirm: true,
    });
    if (authErr || !created.user) {
      return NextResponse.json({ error: authErr?.message || 'Could not create auth account.' }, { status: 400 });
    }

    const { data: profile, error: profErr } = await supabase
      .from('admin_profiles')
      .insert({
        id: created.user.id,
        full_name: String(fullName).trim(),
        role,
        is_active: true,
      })
      .select()
      .single();

    if (profErr) return NextResponse.json({ error: profErr.message }, { status: 500 });

    await logAuditEvent({
      actorId: admin.id,
      action: 'admin.create',
      entityType: 'admin_profile',
      entityId: profile.id,
      details: { role },
    });

    return NextResponse.json({ admin: profile });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
