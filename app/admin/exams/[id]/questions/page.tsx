import { redirect } from 'next/navigation';

export default function ExamQuestionsRedirect({ params }: { params: { id: string } }) {
  redirect(`/admin/exams/${params.id}?tab=questions`);
}
