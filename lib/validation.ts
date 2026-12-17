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
