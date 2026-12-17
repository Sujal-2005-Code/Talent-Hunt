import { z } from 'zod';
import { EXPERIENCE_LEVELS, USERNAME_REGEX } from './onboarding';

export { EXPERIENCE_LEVELS, USERNAME_REGEX };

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

export const profileBasicSettingsSchema = z.object({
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
    .transform((val) => val.trim().toLowerCase())
    .pipe(
      z
        .string()
        .min(3, 'Username must be at least 3 characters.')
        .max(30, 'Username must not exceed 30 characters.')
        .regex(
          USERNAME_REGEX,
          'Username may contain only lowercase letters, numbers, and underscores.',
        ),
    ),
  bio: z
    .string()
    .trim()
    .max(500, 'Biography must not exceed 500 characters.')
    .optional()
    .default(''),
  country: z
    .string()
    .transform((val) => val.trim().replace(/\s+/g, ' '))
    .pipe(
      z
        .string()
        .min(2, 'Country must be at least 2 characters.')
        .max(80, 'Country must not exceed 80 characters.'),
    ),
  stateRegion: z
    .string()
    .trim()
    .max(80, 'State or region must not exceed 80 characters.')
    .optional()
    .default(''),
  city: z.string().trim().max(80, 'City must not exceed 80 characters.').optional().default(''),
  websiteUrl: optionalHttpUrlSchema('Website URL must begin with http:// or https://.')
    .pipe(z.string().max(300, 'Website URL must not exceed 300 characters.'))
    .optional()
    .default(''),
});

export const profileTalentSettingsSchema = z.object({
  primaryCategoryId: z.string().trim().min(1, 'Please choose a primary talent category.'),
  additionalCategoryIds: z
    .array(z.string())
    .max(10, 'Select up to 10 additional talent categories.'),
  skillIds: z
    .array(z.string())
    .min(1, 'Select at least one skill.')
    .max(30, 'Select up to 30 skills.'),
  experienceLevel: z.enum(['BEGINNER', 'INTERMEDIATE', 'ADVANCED', 'PROFESSIONAL'], {
    message: 'Please choose your experience level.',
  }),
  yearsExperience: z
    .union([
      z.literal(''),
      z.coerce
        .number()
        .int('Years of experience must be a whole number.')
        .min(0, 'Years of experience cannot be negative.')
        .max(80, 'Years of experience must not exceed 80.'),
    ])
    .optional()
    .default(''),
  introduction: z
    .string()
    .trim()
    .min(10, 'Introduction must be at least 10 characters.')
    .max(1000, 'Introduction must not exceed 1000 characters.'),
  showcaseInterests: z.array(z.string()).max(12, 'Select up to 12 showcase interests.'),
});

export function extractZodFieldErrors(error: z.ZodError): Record<string, string> {
  const nextErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? 'form');
    if (!nextErrors[key]) {
      nextErrors[key] = issue.message;
    }
  }
  return nextErrors;
}
