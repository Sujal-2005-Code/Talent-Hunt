import type { Metadata } from 'next';
import { AdminCompetitionsView } from '@/components/competitions/admin-competitions-view';

export const metadata: Metadata = {
  title: 'Admin Competitions | Talent Hunt',
  description: 'Manage competitions and open official results preview and publication workflows.',
};

export default function AdminCompetitionsPage() {
  return <AdminCompetitionsView />;
}
