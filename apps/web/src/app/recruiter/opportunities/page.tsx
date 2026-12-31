import type { Metadata } from 'next';
import { RecruiterOpportunitiesManager } from '@/components/recruiter/recruiter-opportunities-manager';

export const metadata: Metadata = {
  title: 'Recruiter Opportunities | Talent Hunt',
  description:
    'Create, edit, publish, pause, and close talent opportunities for your organization.',
};

export default function RecruiterOpportunitiesPage() {
  return <RecruiterOpportunitiesManager />;
}
