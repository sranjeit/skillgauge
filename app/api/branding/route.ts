import { NextResponse } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import {
  BRANDING_SETTING_KEYS,
  DEFAULT_INITIATIVE_SUBTITLE,
  DEFAULT_INITIATIVE_TITLE,
} from '@/lib/branding';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const supabase = createSupabaseServiceClient();
    const { data: rows } = await supabase
      .from('app_settings')
      .select('key, value')
      .in('key', [BRANDING_SETTING_KEYS.initiativeTitle, BRANDING_SETTING_KEYS.initiativeSubtitle]);

    const map = new Map((rows || []).map((r) => [r.key, r.value]));
    const rawTitle = map.get(BRANDING_SETTING_KEYS.initiativeTitle);
    const rawSubtitle = map.get(BRANDING_SETTING_KEYS.initiativeSubtitle);

    const initiativeTitle =
      typeof rawTitle === 'string' ? rawTitle : DEFAULT_INITIATIVE_TITLE;
    const initiativeSubtitle =
      typeof rawSubtitle === 'string' ? rawSubtitle : DEFAULT_INITIATIVE_SUBTITLE;

    return NextResponse.json(
      { initiativeTitle, initiativeSubtitle },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } },
    );
  } catch {
    return NextResponse.json(
      {
        initiativeTitle: DEFAULT_INITIATIVE_TITLE,
        initiativeSubtitle: DEFAULT_INITIATIVE_SUBTITLE,
      },
      { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate' } },
    );
  }
}
