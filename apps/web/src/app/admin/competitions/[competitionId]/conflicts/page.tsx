import type { Metadata } from 'next';
import { AdminConflictsManager } from '@/components/competitions/admin-conflicts-manager';

export const metadata: Metadata = {
  title: 'Admin Judging Conflicts | Talent Hunt',
  description: 'Review and resolve judge conflict-of-interest declarations for a competition.',
};

interface AdminCompetitionConflictsPageProps {
  params: Promise<{ competitionId: string }>;
}

export default async function AdminCompetitionConflictsPage({
  params,
}: AdminCompetitionConflictsPageProps) {
  const { competitionId } = await params;
  return <AdminConflictsManager competitionId={competitionId} />;
}
