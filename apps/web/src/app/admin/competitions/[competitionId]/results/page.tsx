import type { Metadata } from 'next';
import { AdminResultsManager } from '@/components/competitions/admin-results-manager';

export const metadata: Metadata = {
  title: 'Admin Results & Publication | Talent Hunt',
  description:
    'Preview ranked competition standings, assign optional awards, and publish official competition results.',
};

interface AdminCompetitionResultsPageProps {
  params: Promise<{ competitionId: string }>;
}

export default async function AdminCompetitionResultsPage({
  params,
}: AdminCompetitionResultsPageProps) {
  const { competitionId } = await params;
  return <AdminResultsManager competitionId={competitionId} />;
}
