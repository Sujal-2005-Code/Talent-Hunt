import type { Metadata } from 'next';
import { PublicResultsView } from '@/components/competitions/public-results-view';

export const metadata: Metadata = {
  title: 'Official Competition Results | Talent Hunt',
  description:
    'View official published rankings, aggregate scores, and awards for completed Talent Hunt competitions.',
};

interface CompetitionResultsPageProps {
  params: Promise<{ slug: string }>;
}

export default async function CompetitionResultsPage({ params }: CompetitionResultsPageProps) {
  const { slug } = await params;
  return <PublicResultsView slug={slug} />;
}
