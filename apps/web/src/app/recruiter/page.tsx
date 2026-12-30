import type { Metadata } from 'next';
import { RecruiterDashboardView } from '@/components/recruiter/recruiter-dashboard-view';

export const metadata: Metadata = {
  title: 'Recruiter Dashboard | Talent Hunt',
  description: 'Manage your organization profile, team membership, and verification status.',
};

export default function RecruiterDashboardPage() {
  return <RecruiterDashboardView />;
}
