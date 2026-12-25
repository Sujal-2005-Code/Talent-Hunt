import type { Metadata } from 'next';
import { AdminJudgePoolManager } from '@/components/competitions/admin-judge-pool-manager';

export const metadata: Metadata = {
  title: 'Admin Judge Pool | Talent Hunt',
  description: 'Search eligible judges and manage the competition judge pool.',
};

interface AdminCompetitionJudgesPageProps {
  params: Promise<{ competitionId: string }>;
}

export default async function AdminCompetitionJudgesPage({
  params,
}: AdminCompetitionJudgesPageProps) {
  const { competitionId } = await params;
  return <AdminJudgePoolManager competitionId={competitionId} />;
}
