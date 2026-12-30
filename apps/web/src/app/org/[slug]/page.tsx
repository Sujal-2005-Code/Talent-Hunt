import type { Metadata } from 'next';
import { PublicOrganizationProfileView } from '@/components/organizations/public-organization-profile-view';

export const metadata: Metadata = {
  title: 'Organization Profile | Talent Hunt',
  description: 'View verified organization details and public profile on Talent Hunt.',
};

interface PublicOrganizationPageProps {
  params: Promise<{ slug: string }>;
}

export default async function PublicOrganizationPage({ params }: PublicOrganizationPageProps) {
  const { slug } = await params;
  return <PublicOrganizationProfileView slug={slug} />;
}
