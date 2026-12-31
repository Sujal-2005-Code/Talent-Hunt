import type { Metadata } from 'next';
import { PublicOpportunityDetailView } from '@/components/opportunities/public-opportunity-detail-view';

export const metadata: Metadata = {
  title: 'Opportunity Details | Talent Hunt',
  description: 'View opportunity requirements, compensation, and organization details.',
};

interface PublicOpportunityDetailPageProps {
  params: Promise<{ id: string }>;
}

export default async function PublicOpportunityDetailPage({
  params,
}: PublicOpportunityDetailPageProps) {
  const { id } = await params;
  return <PublicOpportunityDetailView opportunityId={id} />;
}
