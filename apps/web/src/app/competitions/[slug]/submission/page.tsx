import type { Metadata } from 'next';
import { IndividualSubmissionManager } from '@/components/competitions/individual-submission-manager';

export const metadata: Metadata = {
  title: 'Manage Submission | Talent Hunt',
  description: 'Create, edit, and finalize your individual competition submission.',
};

interface IndividualSubmissionPageProps {
  params: Promise<{ slug: string }>;
}

export default async function IndividualSubmissionPage({ params }: IndividualSubmissionPageProps) {
  const { slug } = await params;
  return <IndividualSubmissionManager slug={slug} />;
}
