import { NextResponse, type NextRequest } from 'next/server';
import { getEmployeeFromCookie } from '@/lib/security';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { maskMobile, normaliseMobile } from '@/lib/validation';

export async function GET() {
  try {
    const emp = await getEmployeeFromCookie();
    if (!emp) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const supabase = createSupabaseServiceClient();
    const { data, error } = await supabase
      .from('employee_account_requests')
      .select('id, request_type, requested_mobile_number, exam_id, status, review_note, created_at, reviewed_at, exams(name)')
      .eq('employee_id', emp.id)
      .order('created_at', { ascending: false })
      .limit(15);

    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const requests = (data || []).map((r: any) => ({
      id: r.id,
      request_type: r.request_type,
      requested_mobile_masked: r.requested_mobile_number ? maskMobile(r.requested_mobile_number) : null,
      exam_id: r.exam_id || null,
      exam_name: r.exams?.name || null,
      status: r.status,
      review_note: r.review_note,
      created_at: r.created_at,
      reviewed_at: r.reviewed_at,
    }));

    return NextResponse.json({ requests });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const emp = await getEmployeeFromCookie();
    if (!emp) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await request.json();
    const type = body.type;
    if (type !== 'mobile_change' && type !== 'pin_reset' && type !== 'cooldown_reset') {
      return NextResponse.json({ error: 'Invalid request type' }, { status: 400 });
    }

    const supabase = createSupabaseServiceClient();
    let newMobile: string | null = null;
    let examId: string | null = null;

    if (type === 'cooldown_reset') {
      examId = typeof body.examId === 'string' && body.examId.trim() ? body.examId.trim() : null;
      if (!examId) {
        return NextResponse.json({ error: 'Exam ID is required for cooldown reset request.' }, { status: 400 });
      }
      const { data: exam } = await supabase.from('exams').select('id').eq('id', examId).maybeSingle();
      if (!exam) {
        return NextResponse.json({ error: 'Selected exam does not exist.' }, { status: 404 });
      }
    }

    if (type === 'mobile_change') {
      newMobile = normaliseMobile(body.newMobile);
      if (!newMobile) {
        return NextResponse.json({ error: 'Enter a valid 10-digit mobile number' }, { status: 400 });
      }
      if (newMobile === emp.mobile_number) {
        return NextResponse.json({ error: 'New mobile number must be different from your current number' }, { status: 400 });
      }
      const { data: existing } = await supabase
        .from('employees')
        .select('id')
        .eq('mobile_number', newMobile)
        .maybeSingle();
      if (existing) {
        return NextResponse.json({ error: 'This mobile number is already registered to another account' }, { status: 400 });
      }
    }

    const { data: existingPending } = await supabase
      .from('employee_account_requests')
      .select('id')
      .eq('employee_id', emp.id)
      .eq('request_type', type)
      .eq('status', 'pending')
      .maybeSingle();

    if (existingPending) {
      return NextResponse.json(
        { error: 'You already have a pending request of this type awaiting Coordinator review.' },
        { status: 400 },
      );
    }

    const { data: created, error } = await supabase
      .from('employee_account_requests')
      .insert({
        employee_id: emp.id,
        request_type: type,
        requested_mobile_number: newMobile,
        exam_id: examId,
        note: typeof body.note === 'string' ? body.note.trim().slice(0, 300) || null : null,
      })
      .select('id, request_type, exam_id, status, created_at')
      .single();

    if (error) return NextResponse.json({ error: error.message }, { status: 400 });

    await supabase.from('audit_logs').insert({
      actor_type: 'employee',
      actor_employee_id: emp.id,
      actor_role: 'employee',
      action:
        type === 'mobile_change'
          ? 'employee.request_mobile_change'
          : type === 'cooldown_reset'
            ? 'employee.request_cooldown_reset'
            : 'employee.request_pin_reset',
      entity_type: 'employee_account_request',
      entity_id: created.id,
      details: {
        employee_code: emp.employee_code,
        request_type: type,
        exam_id: examId || undefined,
        new_mobile_last4: newMobile ? newMobile.slice(-4) : undefined,
      },
    });

    return NextResponse.json({ request: created });
  } catch (err: any) {
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
