import { NextResponse } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import * as XLSX from 'xlsx';

export async function GET() {
  try {
    await requireAdminApi();

    const sampleData = [
      ['Employee Name', 'Mobile Number', 'Department'],
      ['Ravi Kumar', '9876543210', 'Electrical'],
      ['Priya Sharma', '9123456780', 'Operations'],
      ['Amit Verma', '8765432109', 'Mechanical'],
    ];

    const wb = XLSX.utils.book_new();
    const ws = XLSX.utils.aoa_to_sheet(sampleData);

    // Set column widths
    ws['!cols'] = [{ wch: 25 }, { wch: 18 }, { wch: 20 }];

    XLSX.utils.book_append_sheet(wb, ws, 'Employees');

    const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });

    return new Response(buffer, {
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="employees_template.xlsx"',
      },
    });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
