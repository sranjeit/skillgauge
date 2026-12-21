import { NextResponse, type NextRequest } from 'next/server';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { normaliseMobile } from '@/lib/validation';
import { getClientIpHmac, hmacSha256 } from '@/lib/security';

const GENERIC_OK_MSG =
  'If an active account matches this number, your PIN reset request has been sent to your Coordinator for verification.';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const mobile = normaliseMobile(body.mobile);
    if (!mobile) {
      return NextResponse.json({ error: 'Enter a valid 10-digit mobile number' }, { status: 400 });
    }

    const mobileHmac = hmacSha256(mobile);
    const ipHmac = getClientIpHmac(request);
    const supabase = createSupabaseServiceClient();

    const { data: rl } = await supabase.rpc('record_join_attempt', {
      p_mobile_hmac: mobileHmac,
      p_ip_hmac: ipHmac,
    });
    if (rl && !(rl as any).allowed) {
      return NextResponse.json({ error: 'Too many requests. Please wait a few minutes.' }, { status: 429 });
    }

    const { data: emp } = await supabase
      .from('employees')
      .select('id, employee_code, is_active, account_status')
      .eq('mobile_number', mobile)
      .maybeSingle();

    if (emp && emp.is_active && emp.account_status === 'active') {
      const { data: existingPending } = await supabase
        .from('employee_account_requests')
        .select('id')
        .eq('employee_id', emp.id)
        .eq('request_type', 'pin_reset')
        .eq('status', 'pending')
        .maybeSingle();

      if (!existingPending) {
        const { data: created } = await supabase
          .from('employee_account_requests')
          .insert({
            employee_id: emp.id,
            request_type: 'pin_reset',
            note: 'Submitted via Forgot PIN screen',
          })
          .select('id')
          .single();

        if (created) {
          await supabase.from('audit_logs').insert({
            actor_type: 'employee',
            actor_employee_id: emp.id,
            actor_role: 'employee',
            ip_hmac: ipHmac,
            action: 'employee.request_pin_reset',
            entity_type: 'employee_account_request',
            entity_id: created.id,
            details: { employee_code: emp.employee_code },
          });
        }
      }
    }

    // Always return the same response so callers cannot enumerate registered numbers
    return NextResponse.json({ ok: true, message: GENERIC_OK_MSG });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
