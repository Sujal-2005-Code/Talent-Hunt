import { OnboardingProgressState, UserRole } from '@prisma/client';
import type { PlatformRole } from '../rbac/rbac.catalog';

export const RESERVED_USERNAMES = new Set<string>([
  'admin',
  'administrator',
  'superadmin',
  'super_admin',
  'moderator',
  'judge',
  'recruiter',
  'talent',
  'talenthunt',
  'talent_hunt',
  'api',
  'auth',
  'login',
  'register',
  'onboarding',
  'verify_email',
  'forgot_password',
  'reset_password',
  'design_system',
  'health',
  'rbac',
  'support',
  'help',
  'system',
  'root',
  'null',
  'undefined',
]);

export function computeOnboardingCompletion(params: {
  roles: readonly PlatformRole[];
  commonStatus?: OnboardingProgressState | null;
  talentStatus?: OnboardingProgressState | null;
  recruiterStatus?: OnboardingProgressState | null;
}): {
  applicableRoles: ('TALENT' | 'RECRUITER')[];
  commonStatus: OnboardingProgressState;
  talentStatus: OnboardingProgressState | null;
  recruiterStatus: OnboardingProgressState | null;
  isComplete: boolean;
  nextRecommendedStep: 'common' | 'talent' | 'recruiter' | 'complete';
} {
  const hasTalent = params.roles.includes(UserRole.TALENT);
  const hasRecruiter = params.roles.includes(UserRole.RECRUITER);
  const applicableRoles: ('TALENT' | 'RECRUITER')[] = [];
  if (hasTalent) applicableRoles.push('TALENT');
  if (hasRecruiter) applicableRoles.push('RECRUITER');

  const commonStatus = params.commonStatus ?? OnboardingProgressState.NOT_STARTED;
  const talentStatus = hasTalent
    ? (params.talentStatus ?? OnboardingProgressState.NOT_STARTED)
    : null;
  const recruiterStatus = hasRecruiter
    ? (params.recruiterStatus ?? OnboardingProgressState.NOT_STARTED)
    : null;

  // Privileged-only roles without TALENT or RECRUITER do not go through public creator/recruiter onboarding.
  if (applicableRoles.length === 0) {
    return {
      applicableRoles,
      commonStatus,
      talentStatus: null,
      recruiterStatus: null,
      isComplete: true,
      nextRecommendedStep: 'complete',
    };
  }

  const commonDone = commonStatus === OnboardingProgressState.COMPLETED;
  const talentDone = !hasTalent || talentStatus === OnboardingProgressState.COMPLETED;
  const recruiterDone = !hasRecruiter || recruiterStatus === OnboardingProgressState.COMPLETED;
  const isComplete = commonDone && talentDone && recruiterDone;

  let nextRecommendedStep: 'common' | 'talent' | 'recruiter' | 'complete' = 'complete';
  if (!commonDone) {
    nextRecommendedStep = 'common';
  } else if (!talentDone) {
    nextRecommendedStep = 'talent';
  } else if (!recruiterDone) {
    nextRecommendedStep = 'recruiter';
  }

  return {
    applicableRoles,
    commonStatus,
    talentStatus,
    recruiterStatus,
    isComplete,
    nextRecommendedStep,
  };
}
