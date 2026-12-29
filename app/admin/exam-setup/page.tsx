'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Input, Select } from '@/components/ui/Input';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { useToast } from '@/components/ui/Toast';

interface ExamOption {
  id: string;
  name: string;
  passing_percentage: number;
  questions_per_attempt: number;
  duration_minutes: number;
  active_question_count: number;
  is_active: boolean;
}

export default function ExamSetupPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();

  const [exams, setExams] = useState<ExamOption[]>([]);
  const [selectedId, setSelectedId] = useState(searchParams.get('examId') || '');
  const [duration, setDuration] = useState(20);
  const [questionsPerAttempt, setQuestionsPerAttempt] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/admin/exams');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load exams.');
      const active = (data.exams || []).filter((e: ExamOption) => e.is_active);
      setExams(active);
      const initial = active.find((e: ExamOption) => e.id === searchParams.get('examId')) || active[0];
      if (initial) {
        setSelectedId(initial.id);
        setDuration(initial.duration_minutes);
        setQuestionsPerAttempt(initial.questions_per_attempt);
      }
    } catch (e: any) {
      setError(e.message || 'Could not load exams.');
    } finally {
      setLoading(false);
    }
  }, [searchParams]);

  useEffect(() => {
    load();
  }, [load]);

  const selected = exams.find((e) => e.id === selectedId) || null;
  const requestedQuestions = Number(questionsPerAttempt) || 0;
  const shortfall = selected ? Math.max(0, requestedQuestions - selected.active_question_count) : 0;

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!selected || shortfall > 0 || requestedQuestions < 1) return;
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/sessions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          exam_id: selected.id,
          duration_minutes: Number(duration),
          questions_per_attempt: requestedQuestions,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create session.');
      toast('Session ready. Display the QR code in the room.', 'success');
      router.push(`/admin/sessions/${data.session.id}`);
    } catch (e: any) {
      toast(e.message || 'Could not create session.', 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-xl space-y-6">
      <div>
        <h1 className="text-page text-slate-900">Examination setup</h1>
        <p className="mt-1 text-body-desktop text-slate-500">
          Pick an active exam to generate a room QR code and session code.
        </p>
      </div>

      {loading ? (
        <Skeleton className="h-72 w-full" />
      ) : error ? (
        <ErrorState title="Could not load exams" description={error} onRetry={load} />
      ) : exams.length === 0 ? (
        <EmptyState
          title="No active exams"
          description="Create an exam and import its question bank before starting a session."
          action={
            <Link href="/admin/exams/new">
              <Button>Create exam</Button>
            </Link>
          }
        />
      ) : (
        <Card>
          <form onSubmit={handleCreate} className="space-y-5">
            <Select
              label="Choose exam"
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                const ex = exams.find((x) => x.id === e.target.value);
                if (ex) {
                  setDuration(ex.duration_minutes);
                  setQuestionsPerAttempt(ex.questions_per_attempt);
                }
              }}
            >
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.name} ({ex.active_question_count} active questions, {ex.passing_percentage}% target)
                </option>
              ))}
            </Select>

            {selected && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  label="Duration (minutes)"
                  type="number"
                  min={1}
                  max={180}
                  value={duration}
                  onChange={(e) => setDuration(Number(e.target.value))}
                />
                <Input
                  label="Questions per attempt"
                  type="number"
                  min={1}
                  max={Math.max(1, selected.active_question_count)}
                  value={questionsPerAttempt}
                  onChange={(e) => setQuestionsPerAttempt(Number(e.target.value))}
                  helper={`Active in bank: ${selected.active_question_count}`}
                />
              </div>
            )}

            {shortfall > 0 && selected && (
              <div role="alert" className="rounded-xl bg-red-50 px-4 py-3 text-body-desktop text-red-700 ring-1 ring-red-200">
                Requested {requestedQuestions} questions, but this exam only has{' '}
                {selected.active_question_count} active. Lower the count or add {shortfall} more{' '}
                {shortfall === 1 ? 'question' : 'questions'} in{' '}
                <Link href={`/admin/exams/${selected.id}?tab=questions`} className="font-semibold underline">
                  the question bank
                </Link>
                .
              </div>
            )}

            <p className="text-caption text-slate-500">
              Participants can join for 4 hours or until you start the exam.
            </p>

            <Button type="submit" fullWidth disabled={!selected || shortfall > 0 || requestedQuestions < 1} loading={submitting}>
              Create session
            </Button>
          </form>
        </Card>
      )}
    </div>
  );
}
