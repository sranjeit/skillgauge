import { describe, it, expect } from 'vitest';
import { maskFor } from '../lib/validation';

describe('maskFor', () => {
  const emp = { id: '1', mobile_number: '9876543210' };
  it('masks for coordinator', () => {
    expect(maskFor('coordinator', emp).mobile_number).toBe('******3210');
  });
  it('keeps full number for super_admin', () => {
    expect(maskFor('super_admin', emp).mobile_number).toBe('9876543210');
  });
  it('does not mutate input', () => {
    maskFor('coordinator', emp);
    expect(emp.mobile_number).toBe('9876543210');
  });
});
