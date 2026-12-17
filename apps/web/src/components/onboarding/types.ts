export type OnboardingProgressState = 'NOT_STARTED' | 'IN_PROGRESS' | 'COMPLETED';

export type ExperienceLevelValue = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED' | 'PROFESSIONAL';

export type OrganizationTypeValue =
  | 'STUDIO_OR_AGENCY'
  | 'BRAND_OR_COMPANY'
  | 'EDUCATIONAL_INSTITUTION'
  | 'EVENT_OR_COMPETITION_HOST'
  | 'INDEPENDENT_RECRUITER'
  | 'OTHER';

export interface CatalogCategory {
  id: string;
  slug: string;
  name: string;
  description: string | null;
  sortOrder: number;
}

export interface CatalogSkill {
  id: string;
  slug: string;
  name: string;
  categoryId: string | null;
}

export interface OnboardingCatalogData {
  categories: CatalogCategory[];
  skills: CatalogSkill[];
  showcaseInterests: string[];
  media: {
    enabled: boolean;
    provider: 'disabled' | 'cloudinary';
    maxBytes: number;
  };
}

export interface OnboardingStatusData {
  userId: string;
  roles: string[];
  applicableRoles: ('TALENT' | 'RECRUITER')[];
  commonStatus: OnboardingProgressState;
  talentStatus: OnboardingProgressState | null;
  recruiterStatus: OnboardingProgressState | null;
  isComplete: boolean;
  nextRecommendedStep: 'common' | 'talent' | 'recruiter' | 'complete';
}

export interface OnboardingProfileData {
  user: {
    id: string;
    fullName: string;
    email: string;
    roles: string[];
  };
  status: OnboardingStatusData;
  commonProfile: {
    displayName: string | null;
    username: string | null;
    avatarUrl: string | null;
    bio: string | null;
    country: string | null;
    stateRegion: string | null;
    city: string | null;
    websiteUrl: string | null;
    commonStatus: OnboardingProgressState;
  } | null;
  talentProfile: {
    primaryCategoryId: string | null;
    additionalCategoryIds: string[];
    skillIds: string[];
    experienceLevel: ExperienceLevelValue | null;
    yearsExperience: number | null;
    introduction: string | null;
    showcaseInterests: string[];
    onboardingStatus: OnboardingProgressState;
  } | null;
  recruiterProfile: {
    organizationName: string | null;
    organizationType: OrganizationTypeValue | null;
    industry: string | null;
    organizationWebsite: string | null;
    recruitmentPurpose: string | null;
    organizationDescription: string | null;
    location: string | null;
    onboardingStatus: OnboardingProgressState;
  } | null;
}

export type WizardStepId =
  | 'welcome'
  | 'common'
  | 'talent-categories'
  | 'talent-skills'
  | 'talent-intro'
  | 'recruiter-org'
  | 'recruiter-industry'
  | 'recruiter-purpose'
  | 'review';

export interface WizardStepMeta {
  id: WizardStepId;
  title: string;
  shortLabel: string;
}
