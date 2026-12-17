import { NextResponse } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import * as XLSX from 'xlsx';

export async function GET() {
  try {
    await requireAdminApi();
    const sample = [
      ['Question', 'Option A', 'Option B', 'Option C', 'Option D', 'Correct Answer'],
      ['Which device protects a circuit against overcurrent?', 'Contactor', 'Circuit Breaker', 'Transformer', 'Isolator', 'B'],
      ['What is the standard PPE before working on live panels?', 'Cotton gloves', 'Insulated gloves & arc shield', 'Bare hands', 'Safety vest only', 'B'],
    ];
    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(sample);
    ws['!cols'] = [{ wch: 48 }, { wch: 22 }, { wch: 26 }, { wch: 22 }, { wch: 22 }, { wch: 16 }];
    XLSX.utils.book_append_sheet(wb, ws, 'Questions');
    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    return new Response(buffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="questions_template.xlsx"',
      },
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
