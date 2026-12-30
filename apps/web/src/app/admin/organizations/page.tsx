import type { Metadata } from 'next';
import { AdminOrganizationsListView } from '@/components/organizations/admin-organizations-list-view';

export const metadata: Metadata = {
  title: 'Admin Organization Verification | Talent Hunt',
  description: 'Review and verify organization verification requests.',
};

export default function AdminOrganizationsPage() {
  return <AdminOrganizationsListView />;
}
