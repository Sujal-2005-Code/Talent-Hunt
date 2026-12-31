import type { Metadata } from 'next';
import { PublicOpportunitiesBrowseView } from '@/components/opportunities/public-opportunities-browse-view';

export const metadata: Metadata = {
  title: 'Opportunities | Talent Hunt',
  description:
    'Browse open jobs, internships, auditions, and freelance opportunities from verified organizations.',
};

export default function OpportunitiesPage() {
  return <PublicOpportunitiesBrowseView />;
}
