import { RoleGuard } from '@/components/auth/role-guard';
import { PortfolioManager } from '@/components/portfolio/portfolio-manager';

export default function PortfolioSettingsPage() {
  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-10 sm:px-6 sm:py-12">
      <RoleGuard roles={['TALENT']} permissions={['portfolio:manage_self']} requireOnboarding>
        <PortfolioManager />
      </RoleGuard>
    </main>
  );
}
