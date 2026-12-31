import type { Metadata } from 'next';
import { MyApplicationsView } from '@/components/applications/my-applications-view';

export const metadata: Metadata = {
  title: 'My Applications | Talent Hunt',
  description: 'Track your submitted opportunity applications on Talent Hunt.',
};

export default function MyApplicationsPage() {
  return <MyApplicationsView />;
}
