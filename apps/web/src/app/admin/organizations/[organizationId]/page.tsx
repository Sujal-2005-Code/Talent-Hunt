import type { Metadata } from 'next';
import { AdminOrganizationReviewDetailView } from '@/components/organizations/admin-organization-review-detail-view';

export const metadata: Metadata = {
  title: 'Review Organization Verification | Talent Hunt',
  description: 'Inspect organization verification evidence and approve or reject requests.',
};

interface AdminOrganizationDetailPageProps {
  params: Promise<{ organizationId: string }>;
}

export default async function AdminOrganizationDetailPage({
  params,
}: AdminOrganizationDetailPageProps) {
  const { organizationId } = await params;
  return <AdminOrganizationReviewDetailView organizationId={organizationId} />;
}
