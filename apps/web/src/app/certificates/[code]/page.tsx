import type { Metadata } from 'next';
import { PublicCertificateVerificationView } from '@/components/certificates/public-certificate-verification-view';

export const metadata: Metadata = {
  title: 'Certificate Verification | Talent Hunt',
  description:
    'Verify the authenticity and issuance status of an official Talent Hunt competition certificate.',
};

interface CertificateVerificationPageProps {
  params: Promise<{ code: string }>;
}

export default async function CertificateVerificationPage({
  params,
}: CertificateVerificationPageProps) {
  const { code } = await params;
  return <PublicCertificateVerificationView code={code} />;
}
