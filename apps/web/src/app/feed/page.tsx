import type { Metadata } from 'next';
import { FeedView } from '@/components/feed/feed-view';

export const metadata: Metadata = {
  title: 'Discover Talent | Talent Hunt',
  description:
    'Explore public creator posts and showcases across talent categories on Talent Hunt.',
};

export default function FeedPage() {
  return <FeedView />;
}
