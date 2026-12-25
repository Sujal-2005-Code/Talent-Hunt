import type { Metadata } from 'next';
import { AdminRubricManager } from '@/components/competitions/admin-rubric-manager';

export const metadata: Metadata = {
  title: 'Admin Evaluation Rubric | Talent Hunt',
  description: 'Create, update, and deactivate competition evaluation criteria.',
};

interface AdminCompetitionCriteriaPageProps {
  params: Promise<{ competitionId: string }>;
}

export default async function AdminCompetitionCriteriaPage({
  params,
}: AdminCompetitionCriteriaPageProps) {
  const { competitionId } = await params;
  return <AdminRubricManager competitionId={competitionId} />;
}
