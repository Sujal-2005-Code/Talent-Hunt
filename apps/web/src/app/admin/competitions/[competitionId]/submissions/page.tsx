import type { Metadata } from 'next';
import { AdminSubmissionsManager } from '@/components/competitions/admin-submissions-manager';

export const metadata: Metadata = {
  title: 'Admin Competition Submissions | Talent Hunt',
  description: 'Review competition submissions, participant status, and submission metadata.',
};

interface AdminCompetitionSubmissionsPageProps {
  params: Promise<{ competitionId: string }>;
}

export default async function AdminCompetitionSubmissionsPage({
  params,
}: AdminCompetitionSubmissionsPageProps) {
  const { competitionId } = await params;
  return <AdminSubmissionsManager competitionId={competitionId} />;
}
