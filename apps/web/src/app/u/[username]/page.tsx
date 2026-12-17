import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { PublicCreatorProfileView } from '@/components/profiles/public-creator-profile-view';
import { buildPublicProfileMetadata, fetchPublicCreatorProfile } from '@/lib/public-profiles';

export const dynamic = 'force-dynamic';

interface PublicProfilePageProps {
  params: Promise<{ username: string }>;
}

export async function generateMetadata({ params }: PublicProfilePageProps): Promise<Metadata> {
  const { username } = await params;
  const profile = await fetchPublicCreatorProfile(username);
  return buildPublicProfileMetadata(profile);
}

export default async function PublicCreatorProfilePage({ params }: PublicProfilePageProps) {
  const { username } = await params;
  const profile = await fetchPublicCreatorProfile(username);

  if (!profile) {
    notFound();
  }

  return <PublicCreatorProfileView profile={profile} />;
}
