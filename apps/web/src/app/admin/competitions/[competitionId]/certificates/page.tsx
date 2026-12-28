import type { Metadata } from 'next';
import { AdminCertificatesManager } from '@/components/competitions/admin-certificates-manager';

export const metadata: Metadata = {
  title: 'Admin Competition Certificates | Talent Hunt',
  description:
    'Issue digital certificates from official competition results and manage revocations.',
};

interface AdminCompetitionCertificatesPageProps {
  params: Promise<{ competitionId: string }>;
}

export default async function AdminCompetitionCertificatesPage({
  params,
}: AdminCompetitionCertificatesPageProps) {
  const { competitionId } = await params;
  return <AdminCertificatesManager competitionId={competitionId} />;
}
