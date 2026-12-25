import type { Metadata } from 'next';
import { MyRegistrationsView } from '@/components/competitions/my-registrations-view';

export const metadata: Metadata = {
  title: 'My Registrations & Invitations | Talent Hunt',
  description:
    'Review your competition registrations, team memberships, and incoming team invitations.',
};

export default function MyRegistrationsPage() {
  return <MyRegistrationsView />;
}
