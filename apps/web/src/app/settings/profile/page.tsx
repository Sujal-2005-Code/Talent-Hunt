import { RoleGuard } from '@/components/auth/role-guard';
import { ProfileSettingsManager } from '@/components/profiles/profile-settings-manager';

export default function ProfileSettingsPage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-12">
      <RoleGuard roles={['TALENT']} permissions={['profile:manage_self']} requireOnboarding>
        <ProfileSettingsManager />
      </RoleGuard>
    </main>
  );
}
