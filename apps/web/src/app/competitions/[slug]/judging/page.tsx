import type { Metadata } from 'next';
import { JudgeWorkspaceManager } from '@/components/competitions/judge-workspace-manager';

export const metadata: Metadata = {
  title: 'Judging Workspace | Talent Hunt',
  description: 'Review assigned locked submissions, save draft scores, and finalize evaluations.',
};

interface JudgeWorkspacePageProps {
  params: Promise<{ slug: string }>;
}

export default async function JudgeWorkspacePage({ params }: JudgeWorkspacePageProps) {
  const { slug } = await params;
  return <JudgeWorkspaceManager slug={slug} />;
}
