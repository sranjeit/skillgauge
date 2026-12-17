import { NextResponse, type NextRequest } from 'next/server';
import { requireAdminApi, UnauthorizedError } from '@/lib/auth/admin';
import { createSupabaseServiceClient } from '@/lib/supabase/admin';
import { classifyQuestionImportRows, type ParsedQuestionRow } from '@/lib/validation';
import { logAuditEvent } from '@/lib/audit';
import * as XLSX from 'xlsx';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const MAX_ROWS = 2000;

export async function POST(request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const admin = await requireAdminApi();
    const examId = params.id;
    const contentType = request.headers.get('content-type') || '';
    const supabase = createSupabaseServiceClient();

    const { data: existing } = await supabase.from('questions').select('dedupe_key').eq('exam_id', examId);
    const existingKeys = new Set((existing || []).map((q) => q.dedupe_key));

    // Step 1: Parse & Preview
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const file = formData.get('file') as File | null;
      if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 });
      if (file.size > MAX_FILE_SIZE) return NextResponse.json({ error: 'File exceeds 5 MB limit' }, { status: 400 });

      const wb = XLSX.read(await file.arrayBuffer(), { type: 'buffer' });
      const sheetName = wb.SheetNames[0];
      if (!sheetName) return NextResponse.json({ error: 'Workbook contains no sheets' }, { status: 400 });

      const rawRows: any[][] = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { header: 1, defval: '' });
      if (rawRows.length < 2) return NextResponse.json({ error: 'File is empty or contains only headers' }, { status: 400 });
      if (rawRows.length - 1 > MAX_ROWS) {
        return NextResponse.json({ error: `File exceeds maximum allowed rows (${MAX_ROWS})` }, { status: 400 });
      }

      const headers = rawRows[0].map((h: any) => String(h).trim().toLowerCase());
      const qIdx = headers.findIndex((h) => h === 'question' || h.includes('question'));
      const aIdx = headers.findIndex((h) => h === 'option a' || h === 'a');
      const bIdx = headers.findIndex((h) => h === 'option b' || h === 'b');
      const cIdx = headers.findIndex((h) => h === 'option c' || h === 'c');
      const dIdx = headers.findIndex((h) => h === 'option d' || h === 'd');
      const ansIdx = headers.findIndex((h) => h.includes('correct') || h === 'answer');

      if ([qIdx, aIdx, bIdx, cIdx, dIdx, ansIdx].some((i) => i === -1)) {
        return NextResponse.json(
          { error: 'Header must include: Question | Option A | Option B | Option C | Option D | Correct Answer' },
          { status: 400 },
        );
      }

      const inputs = rawRows
        .slice(1)
        .map((r, i) => ({
          rowNumber: i + 2,
          questionText: String(r[qIdx] ?? '').trim(),
          optionA: String(r[aIdx] ?? '').trim(),
          optionB: String(r[bIdx] ?? '').trim(),
          optionC: String(r[cIdx] ?? '').trim(),
          optionD: String(r[dIdx] ?? '').trim(),
          rawCorrectOption: String(r[ansIdx] ?? '').trim(),
        }))
        .filter((r) => r.questionText || r.optionA || r.optionB || r.optionC || r.optionD || r.rawCorrectOption);

      const preview = classifyQuestionImportRows(inputs, existingKeys);
      const summary = {
        total: preview.length,
        new: preview.filter((r) => r.status === 'new').length,
        duplicateInBank: preview.filter((r) => r.status === 'duplicate_in_bank').length,
        duplicateInFile: preview.filter((r) => r.status === 'duplicate_in_file').length,
        invalid: preview.filter((r) => r.status === 'invalid').length,
      };
      return NextResponse.json({ preview, summary });
    }

    // Step 2: Confirmed Save
    if (contentType.includes('application/json')) {
      const { rows } = (await request.json()) as { rows: ParsedQuestionRow[] };
      if (!Array.isArray(rows) || rows.length === 0) {
        return NextResponse.json({ error: 'No rows to import' }, { status: 400 });
      }
      if (rows.length > MAX_ROWS) {
        return NextResponse.json({ error: `Exceeds maximum allowed rows (${MAX_ROWS})` }, { status: 400 });
      }

      const reclassified = classifyQuestionImportRows(
        rows.map((r) => ({
          rowNumber: r.rowNumber,
          questionText: r.questionText,
          optionA: r.optionA,
          optionB: r.optionB,
          optionC: r.optionC,
          optionD: r.optionD,
          rawCorrectOption: r.correctOption || '',
        })),
        existingKeys,
      );

      const toInsert = reclassified
        .filter((r) => r.status === 'new' && r.correctOption)
        .map((r) => ({
          exam_id: examId,
          question_text: r.questionText,
          option_a: r.optionA,
          option_b: r.optionB,
          option_c: r.optionC,
          option_d: r.optionD,
          correct_option: r.correctOption!,
          dedupe_key: r.dedupeKey,
          is_active: true,
          created_by: admin.id,
        }));

      if (toInsert.length > 0) {
        const { error: insErr } = await supabase.from('questions').insert(toInsert);
        if (insErr) return NextResponse.json({ error: insErr.message }, { status: 500 });
      }

      const dupBank = reclassified.filter((r) => r.status === 'duplicate_in_bank').length;
      const dupFile = reclassified.filter((r) => r.status === 'duplicate_in_file').length;
      const invalid = reclassified.filter((r) => r.status === 'invalid').length;

      await supabase.from('question_import_batches').insert({
        exam_id: examId,
        imported_by: admin.id,
        total_rows: reclassified.length,
        inserted_rows: toInsert.length,
        duplicate_in_bank_rows: dupBank,
        duplicate_in_file_rows: dupFile,
        invalid_rows: invalid,
      });

      await logAuditEvent({
        actorId: admin.id,
        action: 'question.import',
        entityType: 'exam',
        entityId: examId,
        details: { total: reclassified.length, inserted: toInsert.length, duplicateInBank: dupBank, duplicateInFile: dupFile, invalid },
      });

      return NextResponse.json({
        summary: { total: reclassified.length, inserted: toInsert.length, duplicateInBank: dupBank, duplicateInFile: dupFile, invalid },
      });
    }

    return NextResponse.json({ error: 'Unsupported Content-Type' }, { status: 400 });
  } catch (err: any) {
    if (err instanceof UnauthorizedError) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 });
  }
}
