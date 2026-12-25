import type { Metadata } from 'next';
import { TeamParticipationManager } from '@/components/competitions/team-participation-manager';

export const metadata: Metadata = {
  title: 'Team Workspace | Talent Hunt',
  description: 'Create a competition team and inspect accepted roster and pending invitations.',
};

interface CompetitionTeamPageProps {
  params: Promise<{ slug: string }>;
}

export default async function CompetitionTeamPage({ params }: CompetitionTeamPageProps) {
  const { slug } = await params;
  return <TeamParticipationManager slug={slug} />;
}
