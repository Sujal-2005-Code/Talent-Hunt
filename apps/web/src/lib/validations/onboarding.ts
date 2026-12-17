import { z } from 'zod';

export const USERNAME_REGEX = /^[a-z0-9_]{3,30}$/;

export const EXPERIENCE_LEVELS = [
  { value: 'BEGINNER', label: 'Beginner', description: 'Exploring and building foundational work' },
  {
    value: 'INTERMEDIATE',
    label: 'Intermediate',
    description: 'Consistent practice with completed projects or performances',
  },
  {
    value: 'ADVANCED',
    label: 'Advanced',
    description: 'High proficiency, competition-ready, or client-experienced',
  },
  {
    value: 'PROFESSIONAL',
    label: 'Professional',
    description: 'Established practitioner, touring, or commercial experience',
  },
] as const;

export const ORGANIZATION_TYPES = [
  { value: 'STUDIO_OR_AGENCY', label: 'Studio or Talent Agency' },
  { value: 'BRAND_OR_COMPANY', label: 'Brand or Company' },
  { value: 'EDUCATIONAL_INSTITUTION', label: 'Educational Institution' },
  { value: 'EVENT_OR_COMPETITION_HOST', label: 'Event or Competition Host' },
  { value: 'INDEPENDENT_RECRUITER', label: 'Independent Recruiter' },
  { value: 'OTHER', label: 'Other Organization' },
] as const;

function optionalHttpUrlSchema(message: string) {
  return z
    .string()
    .trim()
    .refine(
      (value) => {
        if (!value) return true;
        try {
          const parsed = new URL(value);
          return parsed.protocol === 'http:' || parsed.protocol === 'https:';
        } catch {
          return false;
        }
      },
      { message },
    );
}

export const commonOnboardingSchema = z.object({
  displayName: z
    .string()
    .transform((val) => val.trim().replace(/\s+/g, ' '))
    .pipe(
      z
        .string()
        .min(2, 'Display name must be at least 2 characters.')
        .max(120, 'Display name must not exceed 120 characters.'),
    ),
  username: z
    .string()
    .trim()
    .toLowerCase()
    .min(3, 'Username must be at least 3 characters.')
    .max(30, 'Username must not exceed 30 characters.')
    .regex(
      USERNAME_REGEX,
      'Username may contain only lowercase letters, numbers, and underscores.',
    ),
  country: z
    .string()
    .transform((val) => val.trim().replace(/\s+/g, ' '))
    .pipe(
      z.string().min(2, 'Country is required.').max(80, 'Country must not exceed 80 characters.'),
    ),
  stateRegion: z.string().trim().max(80, 'State or region must not exceed 80 characters.'),
  city: z.string().trim().max(80, 'City must not exceed 80 characters.'),
  bio: z.string().trim().max(500, 'Biography must not exceed 500 characters.'),
  websiteUrl: optionalHttpUrlSchema('Website URL must begin with http:// or https://.'),
});

export const talentCategoriesSchema = z.object({
  primaryCategoryId: z.string().trim().min(1, 'Please choose a primary talent category.'),
  additionalCategoryIds: z
    .array(z.string())
    .max(10, 'You can choose up to 10 additional categories.'),
});

export const talentSkillsSchema = z.object({
  skillIds: z
    .array(z.string())
    .min(1, 'Please select at least one skill.')
    .max(30, 'Select up to 30 skills.'),
  experienceLevel: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'PROFESSIONAL'], {
    message: 'Please select your experience level.',
  }),
  yearsExperience: z
    .string()
    .trim()
    .refine(
      (value) => {
        if (!value) return true;
        const parsed = Number(value);
        return Number.isInteger(parsed) && parsed >= 0 && parsed <= 80;
      },
      { message: 'Years of experience must be a whole number between 0 and 80.' },
    ),
});

export const talentIntroSchema = z.object({
  introduction: z
    .string()
    .trim()
    .min(10, 'Introduction must be at least 10 characters.')
    .max(1000, 'Introduction must not exceed 1000 characters.'),
  showcaseInterests: z.array(z.string()).max(12, 'Select up to 12 interests.'),
});

export const recruiterOrgSchema = z.object({
  organizationName: z
    .string()
    .transform((val) => val.trim().replace(/\s+/g, ' '))
    .pipe(
      z
        .string()
        .min(2, 'Organization name must be at least 2 characters.')
        .max(120, 'Organization name must not exceed 120 characters.'),
    ),
  location: z
    .string()
    .transform((val) => val.trim().replace(/\s+/g, ' '))
    .pipe(
      z
        .string()
        .min(2, 'Location is required.')
        .max(140, 'Location must not exceed 140 characters.'),
    ),
  organizationWebsite: optionalHttpUrlSchema(
    'Organization website must begin with http:// or https://.',
  ),
  organizationDescription: z
    .string()
    .trim()
    .max(1000, 'Organization description must not exceed 1000 characters.'),
});

export const recruiterIndustrySchema = z.object({
  organizationType: z.enum(
    [
      'STUDIO_OR_AGENCY',
      'BRAND_OR_COMPANY',
      'EDUCATIONAL_INSTITUTION',
      'EVENT_OR_COMPETITION_HOST',
      'INDEPENDENT_RECRUITER',
      'OTHER',
    ],
    { message: 'Please select an organization type.' },
  ),
  industry: z
    .string()
    .transform((val) => val.trim().replace(/\s+/g, ' '))
    .pipe(
      z
        .string()
        .min(2, 'Industry is required.')
        .max(100, 'Industry must not exceed 100 characters.'),
    ),
});

export const recruiterPurposeSchema = z.object({
  recruitmentPurpose: z
    .string()
    .trim()
    .min(10, 'Recruitment purpose must be at least 10 characters.')
    .max(500, 'Recruitment purpose must not exceed 500 characters.'),
});
