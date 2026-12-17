import { BadgeCategory } from '@prisma/client';

export interface PlatformBadgeSeedDefinition {
  slug: string;
  name: string;
  description: string;
  iconKey: string;
  category: BadgeCategory;
  criteriaKey: string;
  criteriaSummary: string;
  allowMultiple: boolean;
  sortOrder: number;
}

export const PLATFORM_BADGE_DEFINITIONS: readonly PlatformBadgeSeedDefinition[] = [
  {
    slug: 'first-portfolio-published',
    name: 'First Portfolio Published',
    description: 'Published an eligible creator profile with at least one public portfolio piece.',
    iconKey: 'folder-check',
    category: BadgeCategory.PORTFOLIO,
    criteriaKey: 'PORTFOLIO_FIRST_PUBLIC_ITEM',
    criteriaSummary: 'Have a verified active creator profile and at least 1 public portfolio item.',
    allowMultiple: false,
    sortOrder: 1,
  },
  {
    slug: 'first-competition-participation',
    name: 'First Competition Participation',
    description: 'Submitted an eligible entry to an official Talent Arena competition.',
    iconKey: 'trophy',
    category: BadgeCategory.COMPETITION,
    criteriaKey: 'COMPETITION_FIRST_PARTICIPATION',
    criteriaSummary: 'Complete at least 1 official Talent Arena competition submission.',
    allowMultiple: false,
    sortOrder: 2,
  },
  {
    slug: 'competition-winner',
    name: 'Competition Winner',
    description: 'Achieved a winning placement in a judged Talent Arena competition.',
    iconKey: 'award',
    category: BadgeCategory.COMPETITION,
    criteriaKey: 'COMPETITION_OFFICIAL_WIN',
    criteriaSummary: 'Earn an official winning placement in published Talent Arena results.',
    allowMultiple: false,
    sortOrder: 3,
  },
  {
    slug: 'verified-achievement',
    name: 'Verified Achievement',
    description: 'Had a creator achievement independently verified by a Talent Hunt reviewer.',
    iconKey: 'shield-check',
    category: BadgeCategory.VERIFICATION,
    criteriaKey: 'ACHIEVEMENT_REVIEW_VERIFIED',
    criteriaSummary: 'Receive an official VERIFIED decision on a submitted achievement.',
    allowMultiple: false,
    sortOrder: 4,
  },
  {
    slug: 'multiple-skills-showcased',
    name: 'Multiple Skills Showcased',
    description: 'Demonstrated breadth across multiple active talent skills and public works.',
    iconKey: 'layers',
    category: BadgeCategory.SKILL_MASTERY,
    criteriaKey: 'PROFILE_MULTIPLE_SKILLS_WITH_PORTFOLIO',
    criteriaSummary: 'List 3 or more active skills and publish 2 or more portfolio pieces.',
    allowMultiple: false,
    sortOrder: 5,
  },
  {
    slug: 'consistent-platform-participation',
    name: 'Consistent Platform Participation',
    description: 'Maintained sustained verified creative activity across Talent Hunt milestones.',
    iconKey: 'sparkles',
    category: BadgeCategory.PARTICIPATION,
    criteriaKey: 'PLATFORM_SUSTAINED_PARTICIPATION',
    criteriaSummary: 'Awarded for consistent verified contributions and community participation.',
    allowMultiple: false,
    sortOrder: 6,
  },
] as const;
