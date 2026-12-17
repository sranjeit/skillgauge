import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { classifyImportRows, type ParsedImportRow } from '@/lib/validation';
import { logAuditEvent } from '@/lib/audit';
import * as XLSX from 'xlsx';

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB
const MAX_ROWS = 5000;

// POST: Handles upload preview or save
export async function POST(request: NextRequest) {
  try {
    const admin = await requireAdminApi();
    const contentType = request.headers.get('content-type') || '';

    const supabase = createSupabaseServiceClient();

    // Fetch active departments & existing employees for classification
    const { data: activeDepartments } = await supabase
      .from('departments')
      .select('id, name')
      .eq('is_active', true);

    const { data: existingEmployees } = await supabase
      .from('employees')
      .select('id, mobile_number, full_name, department_id');

    // Case 1: Upload and Preview
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;

      if (!file) {
        return NextResponse.json({ error: 'No file provided' }, { status: 400 });
      }

      if (file.size > MAX_FILE_SIZE) {
        return NextResponse.json({ error: 'File exceeds 5 MB limit' }, { status: 400 });
      }

      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const firstSheetName = workbook.SheetNames[0];

      if (!firstSheetName) {
        return NextResponse.json({ error: 'Excel workbook contains no sheets' }, { status: 400 });
      }

      const sheet = workbook.Sheets[firstSheetName];
      const rawRows: any[] = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });

      if (rawRows.length < 2) {
        return NextResponse.json({ error: 'File is empty or contains only header row' }, { status: 400 });
      }

      // Check header row (row 0)
      const headers = rawRows[0].map((h: any) => String(h).trim().toLowerCase());
      const nameIdx = headers.findIndex((h: string) => h.includes('employee name') || h === 'name');
      const mobileIdx = headers.findIndex((h: string) => h.includes('mobile') || h.includes('phone'));
      const deptIdx = headers.findIndex((h: string) => h.includes('department') || h === 'dept');

      if (nameIdx === -1 || mobileIdx === -1 || deptIdx === -1) {
        return NextResponse.json({
          error: 'Missing required columns. Header must include: Employee Name | Mobile Number | Department',
        }, { status: 400 });
      }

      const rowsToProcess = rawRows.slice(1, MAX_ROWS + 1);
      if (rawRows.length - 1 > MAX_ROWS) {
        return NextResponse.json({ error: `File exceeds maximum allowed rows (${MAX_ROWS})` }, { status: 400 });
      }

      const parsedInputs = rowsToProcess.map((r, i) => ({
        rowNumber: i + 2, // 1-based, header is 1
        fullName: String(r[nameIdx] || '').trim(),
        rawMobile: String(r[mobileIdx] || '').trim(),
        departmentName: String(r[deptIdx] || '').trim(),
      })).filter((r) => r.fullName || r.rawMobile || r.departmentName); // ignore blank rows

      const classified = classifyImportRows(parsedInputs, {
        existingEmployees: existingEmployees || [],
        activeDepartments: activeDepartments || [],
      });

      const summary = {
        total: classified.length,
        new: classified.filter((r) => r.status === 'new').length,
        update: classified.filter((r) => r.status === 'update').length,
        duplicateInFile: classified.filter((r) => r.status === 'duplicate_in_file').length,
        invalid: classified.filter((r) => r.status === 'invalid').length,
      };

      return NextResponse.json({
        preview: classified,
        summary,
      });
    }

    // Case 2: Save Confirmed Import
    if (contentType.includes('application/json')) {
      const body = await request.json();
      const { rows, updateExisting } = body as {
        rows: ParsedImportRow[];
        updateExisting: boolean;
      };

      if (!rows || !Array.isArray(rows) || rows.length === 0) {
        return NextResponse.json({ error: 'No rows to import' }, { status: 400 });
      }

      // Re-classify on server before saving to guarantee integrity
      const reclassified = classifyImportRows(
        rows.map((r) => ({
          rowNumber: r.rowNumber,
          fullName: r.fullName,
          rawMobile: r.rawMobile,
          departmentName: r.departmentName,
        })),
        {
          existingEmployees: existingEmployees || [],
          activeDepartments: activeDepartments || [],
        }
      );

      let insertedCount = 0;
      let updatedCount = 0;
      let skippedCount = 0;
      let rejectedCount = 0;

      const toInsert: { full_name: string; mobile_number: string; department_id: string; is_active: boolean }[] = [];
      const toUpdate: { id: string; full_name: string; department_id: string }[] = [];

      const existingMap = new Map((existingEmployees || []).map((e) => [e.mobile_number, e.id]));

      for (const row of reclassified) {
        if (row.status === 'invalid' || row.status === 'duplicate_in_file') {
          rejectedCount++;
        } else if (row.status === 'new') {
          if (row.normalisedMobile && row.departmentId) {
            toInsert.push({
              full_name: row.fullName,
              mobile_number: row.normalisedMobile,
              department_id: row.departmentId,
              is_active: true,
            });
            insertedCount++;
          }
        } else if (row.status === 'update') {
          if (updateExisting) {
            const existingId = existingMap.get(row.normalisedMobile!);
            if (existingId && row.departmentId) {
              toUpdate.push({
                id: existingId,
                full_name: row.fullName,
                department_id: row.departmentId,
              });
              updatedCount++;
            }
          } else {
            skippedCount++;
          }
        }
      }

      // Perform batch inserts and initialize empty credentials rows
      if (toInsert.length > 0) {
        const { data: insertedEmps, error: insertErr } = await supabase
          .from('employees')
          .insert(toInsert)
          .select('id');
        if (insertErr) {
          return NextResponse.json({ error: `Insert error: ${insertErr.message}` }, { status: 500 });
        }
        if (insertedEmps && insertedEmps.length > 0) {
          await supabase
            .from('employee_credentials')
            .upsert(
              insertedEmps.map((e) => ({ employee_id: e.id })),
              { onConflict: 'employee_id', ignoreDuplicates: true },
            );
        }
      }

      // Perform updates
      for (const item of toUpdate) {
        await supabase
          .from('employees')
          .update({ full_name: item.full_name, department_id: item.department_id })
          .eq('id', item.id);
      }

      // Record batch in employee_import_batches
      const { data: batch, error: batchErr } = await supabase
        .from('employee_import_batches')
        .insert({
          imported_by: admin.id,
          total_rows: reclassified.length,
          inserted_rows: insertedCount,
          updated_rows: updatedCount,
          rejected_rows: rejectedCount + skippedCount,
        })
        .select()
        .single();

      // Write audit log
      await logAuditEvent({
        actorId: admin.id,
        action: 'employee.import',
        entityType: 'employee_import_batch',
        entityId: batch?.id || null,
        details: {
          total: reclassified.length,
          inserted: insertedCount,
          updated: updatedCount,
          skipped: skippedCount,
          rejected: rejectedCount,
          updateExisting,
        },
      });

      return NextResponse.json({
        summary: {
          total: reclassified.length,
          inserted: insertedCount,
          updated: updatedCount,
          skipped: skippedCount,
          rejected: rejectedCount,
        },
      });
    }

    return NextResponse.json({ error: 'Unsupported Content-Type' }, { status: 400 });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
