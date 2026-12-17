import type { Metadata } from 'next';
import { OnboardingWizard } from '@/components/onboarding/onboarding-wizard';

export const metadata: Metadata = {
  title: 'Onboarding | Talent Hunt',
  description: 'Set up your Talent Hunt creator or recruiter profile.',
};

export default function OnboardingPage() {
  return (
    <div className="th-container th-section">
      <div className="mx-auto max-w-2xl space-y-8">
        <div className="space-y-2 text-center">
          <p className="th-overline">Identity setup</p>
          <h1 className="th-h2">Complete your Talent Hunt onboarding</h1>
          <p className="th-body-sm">
            Configure your public identity and role-specific capabilities in a few quick steps.
          </p>
        </div>

        <OnboardingWizard />
      </div>
    </div>
  );
}
