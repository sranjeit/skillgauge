'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { EmployeeShell } from '@/components/shell/EmployeeShell';
import { Card } from '@/components/ui/Card';
import { Pill } from '@/components/ui/Pill';
import { Skeleton, ErrorState } from '@/components/ui/States';
import { formatDateIST } from '@/lib/format';
import { getScoreRating } from '@/lib/exam';

export default function EmployeeResultPage() {
  const { attemptId } = useParams<{ attemptId: string }>();
  const router = useRouter();
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/employee/results/${attemptId}`)
      .then(async (res) => {
        if (res.status === 401) { router.replace('/employee/login'); return; }
        const json = await res.json();
        if (!res.ok) throw new Error(json.error || "Couldn't load result.");
        setData(json);
      })
      .catch((e) => setError(e.message));
  }, [attemptId, router]);

  return (
    <EmployeeShell showBottomNav>
      {error ? (
        <ErrorState title="Couldn't load result" description={error} onRetry={() => window.location.reload()} />
      ) : !data ? (
        <div className="space-y-4"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-64" /></div>
      ) : (
        <div className="space-y-5">
          <Card className="space-y-4 p-6 text-center">
            <div className="text-xs text-slate-500">{formatDateIST(data.submittedAt)}</div>
            <h1 className="text-xl font-semibold text-slate-900">{data.examName}</h1>
            <div className="flex justify-center gap-2">
              <Pill status={getScoreRating(data.scorePercentage).status} />
              {data.isCleared && <Pill status="cleared" />}
            </div>
            <div className="text-5xl font-bold tabular-nums text-navy">{data.scorePercentage}%</div>
            <p className="text-xs text-slate-500">Target score: {data.passingPercentage}%</p>

            <div className="grid grid-cols-3 gap-2 rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
              <div><div className="text-lg font-semibold tabular-nums text-emerald-700">{data.scoreCorrect}</div>Correct</div>
              <div><div className="text-lg font-semibold tabular-nums text-red-700">{data.scoreWrong}</div>Wrong</div>
              <div><div className="text-lg font-semibold tabular-nums text-slate-700">{data.scoreUnanswered}</div>Unanswered</div>
            </div>

            <p className="text-xs text-slate-600">
              Previous best: <strong className="tabular-nums">{data.previousBest !== null ? `${data.previousBest}%` : 'First attempt'}</strong>
            </p>

            {!data.isPassed && data.cooldownEndsAt && (
              <div className="flex justify-center">
                <Pill status="cooldown" label={`Retake on ${formatDateIST(data.cooldownEndsAt)}`} />
              </div>
            )}
          </Card>

          <Link
            href="/employee/dashboard"
            className="flex min-h-[44px] w-full items-center justify-center rounded-lg bg-navy text-sm font-medium text-white"
          >
            Back to dashboard
          </Link>
        </div>
      )}
    </EmployeeShell>
  );
}
