import { describe, it, expect } from 'vitest';
import {
  normaliseQuestionDedupeKey,
  ExamSchema,
  QuestionSchema,
  classifyQuestionImportRows,
} from '../lib/validation';

describe('Phase 2 Exams & Question Bank validation', () => {
  it('normalises dedupe_key by trimming, lowercasing, and collapsing whitespace', () => {
    expect(normaliseQuestionDedupeKey('  What   is   OHM\'s\tLaw? \n')).toBe("what is ohm's law?");
  });

  it('validates ExamSchema defaults and constraints', () => {
    const ok = ExamSchema.parse({ name: 'Electrical Safety' });
    expect(ok.passing_percentage).toBe(80);
    expect(ok.questions_per_attempt).toBe(20);
    expect(ok.duration_minutes).toBe(20);
    expect(ok.allow_skip).toBe(false);
    expect(ok.all_departments).toBe(true);
    expect(ExamSchema.safeParse({ name: 'Bad', passing_percentage: 0 }).success).toBe(false);
  });

  it('validates QuestionSchema and normalises correct_option case', () => {
    const ok = QuestionSchema.parse({
      question_text: 'Q1?', option_a: '1', option_b: '2', option_c: '3', option_d: '4', correct_option: ' b ',
    });
    expect(ok.correct_option).toBe('B');
    expect(QuestionSchema.safeParse({
      question_text: 'Q1?', option_a: '1', option_b: '2', option_c: '3', option_d: '4', correct_option: 'E',
    }).success).toBe(false);
  });

  it('classifies question import rows into new, duplicate_in_bank, duplicate_in_file, and invalid', () => {
    const existing = new Set([normaliseQuestionDedupeKey('Existing Question?')]);
    const rows = [
      { rowNumber: 2, questionText: 'Brand New?', optionA: 'A', optionB: 'B', optionC: 'C', optionD: 'D', rawCorrectOption: 'a' },
      { rowNumber: 3, questionText: '  existing   question? ', optionA: 'A', optionB: 'B', optionC: 'C', optionD: 'D', rawCorrectOption: 'B' },
      { rowNumber: 4, questionText: 'Dup File?', optionA: 'A', optionB: 'B', optionC: 'C', optionD: 'D', rawCorrectOption: 'C' },
      { rowNumber: 5, questionText: '  dup   file? ', optionA: 'A', optionB: 'B', optionC: 'C', optionD: 'D', rawCorrectOption: 'D' },
      { rowNumber: 6, questionText: 'Bad Answer?', optionA: 'A', optionB: 'B', optionC: 'C', optionD: 'D', rawCorrectOption: 'Z' },
    ];
    const res = classifyQuestionImportRows(rows, existing);
    expect(res.map((r) => r.status)).toEqual(['new', 'duplicate_in_bank', 'duplicate_in_file', 'duplicate_in_file', 'invalid']);
  });
});
