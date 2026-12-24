import type { Metadata } from 'next';
import { PublicCompetitionDetailView } from '@/components/competitions/public-competition-detail-view';

export const metadata: Metadata = {
  title: 'Competition Details | Talent Hunt',
  description:
    'Inspect competition rules, timelines, eligibility, and individual registration status.',
};

interface PublicCompetitionDetailPageProps {
  params: Promise<{ slug: string }>;
}

export default async function PublicCompetitionDetailPage({
  params,
}: PublicCompetitionDetailPageProps) {
  const { slug } = await params;
  return <PublicCompetitionDetailView slug={slug} />;
}
