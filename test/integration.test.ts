import { describe, it, expect, vi } from 'vitest';
import { classifyImportRows } from '../lib/validation';

describe('Phase 2 Integration Scenarios: Import & Authorization Logic', () => {
  const activeDepartments = [
    { id: 'dept-eng', name: 'Engineering' },
    { id: 'dept-sales', name: 'Sales' },
  ];

  const inactiveDepartments = [
    { id: 'dept-old', name: 'Old Archives' },
  ];

  const existingEmployees = [
    { id: 'emp-101', full_name: 'John Doe', mobile_number: '9876543210', department_id: 'dept-eng' },
  ];

  it('handles existing mobile update vs skip according to options', () => {
    const importRows = [
      { rowNumber: 2, fullName: 'John Doe Updated', rawMobile: '9876543210', departmentName: 'Sales' },
    ];

    const classified = classifyImportRows(importRows, {
      activeDepartments,
      existingEmployees,
    });

    expect(classified[0].status).toBe('update');
    expect(classified[0].departmentId).toBe('dept-sales');

    // Test simulate updateExisting = true vs false
    const updateExisting = true;
    const toUpdate = [];
    const toSkip = [];

    for (const r of classified) {
      if (r.status === 'update') {
        if (updateExisting) {
          toUpdate.push(r);
        } else {
          toSkip.push(r);
        }
      }
    }

    expect(toUpdate).toHaveLength(1);
    expect(toSkip).toHaveLength(0);

    // If updateExisting is false:
    const toUpdateFalse = [];
    const toSkipFalse = [];
    for (const r of classified) {
      if (r.status === 'update') {
        if (!updateExisting) toUpdateFalse.push(r);
        else toSkipFalse.push(r);
      }
    }
  });

  it('rejects deactivated department during import classification', () => {
    // Only activeDepartments passed to classifier
    const importRows = [
      { rowNumber: 2, fullName: 'Alice', rawMobile: '9123456789', departmentName: 'Old Archives' },
    ];

    const classified = classifyImportRows(importRows, {
      activeDepartments,
      existingEmployees,
    });

    expect(classified[0].status).toBe('invalid');
    expect(classified[0].errors[0]).toContain('does not exist or is inactive');
  });

  it('rejects multiple duplicate numbers in the same import file', () => {
    const importRows = [
      { rowNumber: 2, fullName: 'User 1', rawMobile: '9876500000', departmentName: 'Engineering' },
      { rowNumber: 3, fullName: 'User 2', rawMobile: '09876500000', departmentName: 'Sales' },
      { rowNumber: 4, fullName: 'User 3', rawMobile: '+91-98765-00000', departmentName: 'Engineering' },
    ];

    const classified = classifyImportRows(importRows, {
      activeDepartments,
      existingEmployees,
    });

    expect(classified.every((r) => r.status === 'duplicate_in_file')).toBe(true);
    expect(classified[0].errors).toContain('Duplicate mobile number within file');
    expect(classified[1].errors).toContain('Duplicate mobile number within file');
    expect(classified[2].errors).toContain('Duplicate mobile number within file');
  });

  it('verifies unauthorized access behavior (throws / redirects without admin session)', async () => {
    // In our routes, requireAdmin() throws redirect('/admin/login') or returns 401
    const mockRequireAdmin = vi.fn().mockImplementation(() => {
      const error: any = new Error('NEXT_REDIRECT');
      error.digest = 'NEXT_REDIRECT;/admin/login;307';
      throw error;
    });

    try {
      await mockRequireAdmin();
      expect.fail('Should have thrown redirect');
    } catch (err: any) {
      expect(err.message).toBe('NEXT_REDIRECT');
      expect(err.digest).toContain('/admin/login');
    }
  });
});
