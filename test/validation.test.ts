import { describe, it, expect } from 'vitest';
import { normaliseMobile, maskMobile, classifyImportRows } from '../lib/validation';

describe('Phase 2: Mobile Number Validation & Normalisation', () => {
  it('normalises standard 10-digit Indian numbers starting with 6, 7, 8, 9', () => {
    expect(normaliseMobile('9876543210')).toBe('9876543210');
    expect(normaliseMobile('8123456789')).toBe('8123456789');
    expect(normaliseMobile('7000000000')).toBe('7000000000');
    expect(normaliseMobile('6999999999')).toBe('6999999999');
  });

  it('strips spaces, dashes, periods, and parentheses', () => {
    expect(normaliseMobile('98765 43210')).toBe('9876543210');
    expect(normaliseMobile('9876-543-210')).toBe('9876543210');
    expect(normaliseMobile('(98765) 43210')).toBe('9876543210');
    expect(normaliseMobile('9876.543.210')).toBe('9876543210');
  });

  it('strips leading +91, 91 (12 digits), or 0 (11 digits)', () => {
    expect(normaliseMobile('+91 9876543210')).toBe('9876543210');
    expect(normaliseMobile('+91-9876543210')).toBe('9876543210');
    expect(normaliseMobile('919876543210')).toBe('9876543210');
    expect(normaliseMobile('09876543210')).toBe('9876543210');
  });

  it('rejects numbers not starting with 6-9, wrong length, or non-digits', () => {
    expect(normaliseMobile('5876543210')).toBeNull();
    expect(normaliseMobile('1234567890')).toBeNull();
    expect(normaliseMobile('987654321')).toBeNull(); // 9 digits
    expect(normaliseMobile('98765432101')).toBeNull(); // 11 digits
    expect(normaliseMobile('abcdefghij')).toBeNull();
    expect(normaliseMobile(null)).toBeNull();
    expect(normaliseMobile('')).toBeNull();
  });

  it('masks mobile number showing only last 4 digits', () => {
    expect(maskMobile('9876543210')).toBe('******3210');
    expect(maskMobile('9123456789')).toBe('******6789');
  });
});

describe('Phase 2: Import Row Classifier', () => {
  const activeDepartments = [
    { id: 'dept-1', name: 'Electrical' },
    { id: 'dept-2', name: 'Operations' },
  ];

  const existingEmployees = [
    { id: 'emp-1', mobile_number: '9876543210', full_name: 'Existing Ravi', department_id: 'dept-1' },
  ];

  it('classifies a valid non-existing employee as new', () => {
    const rows = [
      { rowNumber: 2, fullName: 'Aarav Mehta', rawMobile: '9123456780', departmentName: 'Electrical' },
    ];

    const result = classifyImportRows(rows, { activeDepartments, existingEmployees });
    expect(result).toHaveLength(1);
    expect(result[0].status).toBe('new');
    expect(result[0].departmentId).toBe('dept-1');
    expect(result[0].errors).toHaveLength(0);
  });

  it('classifies existing mobile number as update', () => {
    const rows = [
      { rowNumber: 2, fullName: 'Updated Ravi', rawMobile: '+91 9876543210', departmentName: 'Operations' },
    ];

    const result = classifyImportRows(rows, { activeDepartments, existingEmployees });
    expect(result[0].status).toBe('update');
    expect(result[0].departmentId).toBe('dept-2');
    expect(result[0].errors).toHaveLength(0);
  });

  it('marks duplicate mobile numbers within the file as duplicate_in_file', () => {
    const rows = [
      { rowNumber: 2, fullName: 'Person A', rawMobile: '9988776655', departmentName: 'Electrical' },
      { rowNumber: 3, fullName: 'Person B', rawMobile: '+91 9988776655', departmentName: 'Electrical' },
    ];

    const result = classifyImportRows(rows, { activeDepartments, existingEmployees });
    expect(result[0].status).toBe('duplicate_in_file');
    expect(result[1].status).toBe('duplicate_in_file');
    expect(result[0].errors[0]).toContain('Duplicate mobile number within file');
  });

  it('marks invalid department as invalid', () => {
    const rows = [
      { rowNumber: 2, fullName: 'Priya Sharma', rawMobile: '9123456780', departmentName: 'NonExistentDept' },
    ];

    const result = classifyImportRows(rows, { activeDepartments, existingEmployees });
    expect(result[0].status).toBe('invalid');
    expect(result[0].errors[0]).toContain('does not exist or is inactive');
  });

  it('marks missing name and bad mobile as invalid', () => {
    const rows = [
      { rowNumber: 2, fullName: '', rawMobile: '12345', departmentName: 'Electrical' },
    ];

    const result = classifyImportRows(rows, { activeDepartments, existingEmployees });
    expect(result[0].status).toBe('invalid');
    expect(result[0].errors).toContain('Employee name is required');
    expect(result[0].errors).toContain('Invalid mobile number: must be 10 digits starting with 6–9');
  });
});
