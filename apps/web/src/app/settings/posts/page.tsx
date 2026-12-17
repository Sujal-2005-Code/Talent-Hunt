import { RoleGuard } from '@/components/auth/role-guard';
import { PostComposerManager } from '@/components/posts/post-composer-manager';

export default function PostSettingsPage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-12">
      <RoleGuard roles={['TALENT']} permissions={['content:publish_self']} requireOnboarding>
        <PostComposerManager />
      </RoleGuard>
    </main>
  );
}
