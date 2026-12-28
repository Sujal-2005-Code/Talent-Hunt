import type { Metadata } from 'next';
import { MyCertificatesView } from '@/components/certificates/my-certificates-view';

export const metadata: Metadata = {
  title: 'My Certificates | Talent Hunt',
  description:
    'View your issued Talent Hunt competition certificates, download PDFs, and access public verification links.',
};

export default function MyCertificatesPage() {
  return <MyCertificatesView />;
}
