import { z } from 'zod';

/**
 * Normalises an Indian mobile number:
 * - Strips all spaces, dashes, parentheses, dots
 * - Strips leading +91 or 91 (if length becomes 10)
 * - Strips leading 0 (if length becomes 10)
 * Returns a clean 10-digit string, or null if invalid format
 */
export function normaliseMobile(input: string | number | null | undefined): string | null {
  if (input === null || input === undefined) return null;
  let str = String(input).trim();
  // Remove spaces, hyphens, periods, parentheses, plus
  str = str.replace(/[\s\-\.\(\)]/g, '');

  if (str.startsWith('+91')) {
    str = str.substring(3);
  } else if (str.startsWith('91') && str.length === 12) {
    str = str.substring(2);
  } else if (str.startsWith('0') && str.length === 11) {
    str = str.substring(1);
  }

  // Must be 10 digits starting with 6-9
  if (/^[6-9][0-9]{9}$/.test(str)) {
    return str;
  }
  return null;
}

/**
 * Masks a 10-digit mobile number, showing only the last 4 digits (e.g. ******3210)
 */
export function maskMobile(mobile: string): string {
  if (!mobile || mobile.length < 4) return '******';
  return '******' + mobile.slice(-4);
}

/** Returns the record with mobile_number masked unless the role is super_admin. */
export function maskFor<T extends { mobile_number: string }>(role: string, e: T): T {
  return role === 'super_admin' ? e : { ...e, mobile_number: maskMobile(e.mobile_number) };
}

// Zod schemas for Phase 2 validation
export const DepartmentSchema = z.object({
  name: z.string().trim().min(1, 'Department name is required').max(120, 'Department name too long'),
  description: z.string().trim().max(500, 'Description too long').optional().nullable(),
  is_active: z.boolean().default(true),
});

export const DepartmentUpdateSchema = DepartmentSchema.partial().extend({
  id: z.string().uuid(),
});

export const EmployeeSchema = z.object({
  full_name: z.string().trim().min(1, 'Full name is required').max(120, 'Full name cannot exceed 120 characters'),
  mobile_number: z.string().refine((val) => normaliseMobile(val) !== null, {
    message: 'Mobile number must be a valid 10-digit number starting with 6-9',
  }).transform((val) => normaliseMobile(val)!),
  department_id: z.string().uuid('Please select a valid department'),
  is_active: z.boolean().default(true),
});

export const EmployeeUpdateSchema = EmployeeSchema.partial().extend({
  id: z.string().uuid(),
});

export type RowClassificationStatus = 'new' | 'update' | 'duplicate_in_file' | 'invalid';

export interface ParsedImportRow {
  rowNumber: number;
  fullName: string;
  rawMobile: string;
  normalisedMobile: string | null;
  departmentName: string;
  departmentId?: string;
  status: RowClassificationStatus;
  errors: string[];
}

export interface ClassifyRowsOptions {
  existingEmployees: { id: string; mobile_number: string; full_name: string; department_id: string }[];
  activeDepartments: { id: string; name: string }[];
}

/**
 * Classifies parsed Excel/CSV rows according to Phase 2 business logic.
 */
export function classifyImportRows(
  rows: { rowNumber: number; fullName: string; rawMobile: string; departmentName: string }[],
  options: ClassifyRowsOptions
): ParsedImportRow[] {
  const { existingEmployees, activeDepartments } = options;

  // Build department lookup map (case-insensitive)
  const deptMap = new Map<string, string>();
  for (const dept of activeDepartments) {
    deptMap.set(dept.name.toLowerCase().trim(), dept.id);
  }

  // Existing mobile lookup map
  const existingMobileMap = new Map<string, string>();
  for (const emp of existingEmployees) {
    existingMobileMap.set(emp.mobile_number, emp.id);
  }

  const seenMobilesInFile = new Set<string>();
  const duplicateMobilesInFile = new Set<string>();

  // First pass: identify duplicates inside file
  for (const r of rows) {
    const norm = normaliseMobile(r.rawMobile);
    if (norm) {
      if (seenMobilesInFile.has(norm)) {
        duplicateMobilesInFile.add(norm);
      } else {
        seenMobilesInFile.add(norm);
      }
    }
  }

  const result: ParsedImportRow[] = [];

  for (const r of rows) {
    const errors: string[] = [];
    const nameTrimmed = (r.fullName || '').trim();
    if (!nameTrimmed) {
      errors.push('Employee name is required');
    } else if (nameTrimmed.length > 120) {
      errors.push('Employee name must not exceed 120 characters');
    }

    const normMobile = normaliseMobile(r.rawMobile);
    if (!normMobile) {
      errors.push('Invalid mobile number: must be 10 digits starting with 6–9');
    }

    const deptTrimmed = (r.departmentName || '').trim().toLowerCase();
    const matchedDeptId = deptMap.get(deptTrimmed);
    if (!deptTrimmed) {
      errors.push('Department name is required');
    } else if (!matchedDeptId) {
      errors.push(`Department "${r.departmentName}" does not exist or is inactive`);
    }

    let status: RowClassificationStatus = 'new';

    if (errors.length > 0) {
      status = 'invalid';
    } else if (normMobile && duplicateMobilesInFile.has(normMobile)) {
      status = 'duplicate_in_file';
      errors.push('Duplicate mobile number within file');
    } else if (normMobile && existingMobileMap.has(normMobile)) {
      status = 'update';
    } else {
      status = 'new';
    }

    result.push({
      rowNumber: r.rowNumber,
      fullName: nameTrimmed,
      rawMobile: String(r.rawMobile || ''),
      normalisedMobile: normMobile,
      departmentName: (r.departmentName || '').trim(),
      departmentId: matchedDeptId,
      status,
      errors,
    });
  }

  return result;
}

export function normaliseQuestionDedupeKey(text: string): string {
  return String(text || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export const AnswerOptionEnum = z.enum(['A', 'B', 'C', 'D']);

export const ExamSchema = z.object({
  name: z.string().trim().min(1, 'Exam name is required').max(160, 'Exam name too long'),
  description: z.string().trim().max(500).optional().nullable(),
  passing_percentage: z.coerce.number().min(1).max(100).default(80),
  cooldown_days: z.coerce.number().int().min(0).max(365).nullable().optional(),
  questions_per_attempt: z.coerce.number().int().min(1).max(500).default(20),
  duration_minutes: z.coerce.number().int().min(1).max(300).default(20),
  allow_skip: z.boolean().default(false),
  all_departments: z.boolean().default(true),
  department_ids: z.array(z.string().uuid()).optional().default([]),
  is_active: z.boolean().default(true),
});

export const ExamUpdateSchema = ExamSchema.partial().extend({
  id: z.string().uuid(),
});

export const QuestionSchema = z.object({
  question_text: z.string().trim().min(1, 'Question text is required').max(2000),
  option_a: z.string().trim().min(1, 'Option A is required').max(500),
  option_b: z.string().trim().min(1, 'Option B is required').max(500),
  option_c: z.string().trim().min(1, 'Option C is required').max(500),
  option_d: z.string().trim().min(1, 'Option D is required').max(500),
  correct_option: z.preprocess((v) => String(v ?? '').trim().toUpperCase(), AnswerOptionEnum),
  is_active: z.boolean().default(true),
});

export const QuestionUpdateSchema = QuestionSchema.partial().extend({
  id: z.string().uuid(),
});

export const PasscodeSchema = z.string().regex(/^[0-9]{4}$/, 'Passcode must be exactly 4 digits');

export const SessionCreateSchema = z.object({
  exam_id: z.string().uuid('Valid exam is required'),
  name: z.string().trim().min(1).max(160).optional(),
  duration_minutes: z.coerce.number().int().min(1).max(300).optional(),
  questions_per_attempt: z.coerce.number().int().min(1).max(500).optional(),
});

export type QuestionRowStatus = 'new' | 'duplicate_in_bank' | 'duplicate_in_file' | 'invalid';

export interface ParsedQuestionRow {
  rowNumber: number;
  questionText: string;
  optionA: string;
  optionB: string;
  optionC: string;
  optionD: string;
  correctOption: 'A' | 'B' | 'C' | 'D' | null;
  dedupeKey: string;
  status: QuestionRowStatus;
  errors: string[];
}

export function classifyQuestionImportRows(
  rows: {
    rowNumber: number;
    questionText: string;
    optionA: string;
    optionB: string;
    optionC: string;
    optionD: string;
    rawCorrectOption: string;
  }[],
  existingDedupeKeys: Set<string> | string[],
): ParsedQuestionRow[] {
  const bankSet = existingDedupeKeys instanceof Set ? existingDedupeKeys : new Set(existingDedupeKeys);
  const seen = new Set<string>();
  const dupInFile = new Set<string>();

  for (const r of rows) {
    const key = normaliseQuestionDedupeKey(r.questionText);
    if (key) {
      if (seen.has(key)) dupInFile.add(key);
      else seen.add(key);
    }
  }

  return rows.map((r) => {
    const errors: string[] = [];
    const q = (r.questionText || '').trim();
    const a = (r.optionA || '').trim();
    const b = (r.optionB || '').trim();
    const c = (r.optionC || '').trim();
    const d = (r.optionD || '').trim();
    const rawAns = String(r.rawCorrectOption || '').trim().toUpperCase();
    const correctOption = (['A', 'B', 'C', 'D'].includes(rawAns) ? rawAns : null) as 'A' | 'B' | 'C' | 'D' | null;

    if (!q) errors.push('Question text is required');
    if (!a) errors.push('Option A is required');
    if (!b) errors.push('Option B is required');
    if (!c) errors.push('Option C is required');
    if (!d) errors.push('Option D is required');
    if (!correctOption) errors.push('Correct Answer must be A, B, C, or D');

    const dedupeKey = normaliseQuestionDedupeKey(q);
    let status: QuestionRowStatus = 'new';
    if (errors.length > 0) {
      status = 'invalid';
    } else if (dupInFile.has(dedupeKey)) {
      status = 'duplicate_in_file';
      errors.push('Duplicate question within file');
    } else if (bankSet.has(dedupeKey)) {
      status = 'duplicate_in_bank';
      errors.push('Question already exists in this exam bank');
    }

    return {
      rowNumber: r.rowNumber,
      questionText: q,
      optionA: a,
      optionB: b,
      optionC: c,
      optionD: d,
      correctOption,
      dedupeKey,
      status,
      errors,
    };
  });
}
