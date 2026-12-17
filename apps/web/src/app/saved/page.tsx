import type { Metadata } from 'next';
import { SavedPostsView } from '@/components/feed/saved-posts-view';

export const metadata: Metadata = {
  title: 'Saved Posts | Talent Hunt',
  description: 'Your private collection of bookmarked creator showcases on Talent Hunt.',
};

export default function SavedPostsPage() {
  return <SavedPostsView />;
}
