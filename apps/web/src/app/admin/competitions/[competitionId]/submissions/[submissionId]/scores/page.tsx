import type { Metadata } from 'next';
import { AdminSubmissionScoresManager } from '@/components/competitions/admin-submission-scores-manager';

export const metadata: Metadata = {
  title: 'Admin Submission Scores | Talent Hunt',
  description: 'Review finalized submission scores and apply audited score corrections.',
};

interface AdminSubmissionScoresPageProps {
  params: Promise<{ competitionId: string; submissionId: string }>;
}

export default async function AdminSubmissionScoresPage({
  params,
}: AdminSubmissionScoresPageProps) {
  const { competitionId, submissionId } = await params;
  return <AdminSubmissionScoresManager competitionId={competitionId} submissionId={submissionId} />;
}
