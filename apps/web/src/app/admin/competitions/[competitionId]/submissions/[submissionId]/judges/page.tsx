import type { Metadata } from 'next';
import { AdminSubmissionJudgesManager } from '@/components/competitions/admin-submission-judges-manager';

export const metadata: Metadata = {
  title: 'Submission Judge Assignments | Talent Hunt',
  description: 'Assign, replace, and review judge assignments for a competition submission.',
};

interface AdminSubmissionJudgesPageProps {
  params: Promise<{ competitionId: string; submissionId: string }>;
}

export default async function AdminSubmissionJudgesPage({
  params,
}: AdminSubmissionJudgesPageProps) {
  const { competitionId, submissionId } = await params;
  return <AdminSubmissionJudgesManager competitionId={competitionId} submissionId={submissionId} />;
}
