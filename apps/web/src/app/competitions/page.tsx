import type { Metadata } from 'next';
import { PublicCompetitionsView } from '@/components/competitions/public-competitions-view';

export const metadata: Metadata = {
  title: 'Talent Arena Competitions | Talent Hunt',
  description:
    'Browse published and completed Talent Hunt competitions and view official standings.',
};

export default function CompetitionsPage() {
  return <PublicCompetitionsView />;
}
