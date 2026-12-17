import { z } from 'zod';
import type { AchievementTypeValue } from '@/lib/public-profiles';

export const ACHIEVEMENT_TYPE_OPTIONS: Array<{
  value: AchievementTypeValue;
  label: string;
}> = [
  { value: 'COMPETITION_WINNER', label: 'Competition Winner' },
  { value: 'COMPETITION_PARTICIPATION', label: 'Competition Participation' },
  { value: 'HACKATHON', label: 'Hackathon' },
  { value: 'CERTIFICATE', label: 'Certificate' },
  { value: 'AWARD', label: 'Award' },
  { value: 'ACADEMIC_ACHIEVEMENT', label: 'Academic Achievement' },
  { value: 'PROFESSIONAL_MILESTONE', label: 'Professional Milestone' },
  { value: 'OTHER_RECOGNITION', label: 'Other Recognition' },
];

export const achievementFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(2, 'Achievement title must be at least 2 characters.')
    .max(140, 'Achievement title must not exceed 140 characters.'),
  description: z
    .string()
    .trim()
    .max(1200, 'Description must not exceed 1200 characters.')
    .optional()
    .or(z.literal('')),
  achievementType: z.enum([
    'COMPETITION_WINNER',
    'COMPETITION_PARTICIPATION',
    'HACKATHON',
    'CERTIFICATE',
    'AWARD',
    'ACADEMIC_ACHIEVEMENT',
    'PROFESSIONAL_MILESTONE',
    'OTHER_RECOGNITION',
  ]),
  issuingOrganization: z
    .string()
    .trim()
    .min(2, 'Issuing organization must be at least 2 characters.')
    .max(140, 'Issuing organization must not exceed 140 characters.'),
  issueDate: z
    .string()
    .trim()
    .min(1, 'Issue date is required.')
    .refine((val) => {
      const parsed = new Date(val);
      if (Number.isNaN(parsed.getTime())) return false;
      const minMs = Date.UTC(1950, 0, 1);
      const maxMs = Date.now() + 24 * 60 * 60 * 1000;
      return parsed.getTime() >= minMs && parsed.getTime() <= maxMs;
    }, 'Issue date must be a valid calendar date not in the future.'),
  achievementUrl: z
    .string()
    .trim()
    .max(500, 'Achievement URL must not exceed 500 characters.')
    .optional()
    .or(z.literal(''))
    .refine((val) => {
      if (!val) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === 'http:' || parsed.protocol === 'https:';
      } catch {
        return false;
      }
    }, 'Achievement URL must be a valid HTTP or HTTPS link.'),
  supportingMediaAssetId: z.string().trim().max(64).optional().or(z.literal('')),
  visibility: z.enum(['PRIVATE', 'PUBLIC']),
});

export type AchievementFormValues = z.infer<typeof achievementFormSchema>;

export function extractAchievementFieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && !result[key]) {
      result[key] = issue.message;
    }
  }
  return result;
}
