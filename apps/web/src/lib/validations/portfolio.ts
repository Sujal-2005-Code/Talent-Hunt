import { z } from 'zod';

export type PortfolioVisibilityValue = 'PRIVATE' | 'PUBLIC';

export const TAG_REGEX = /^[a-z0-9][a-z0-9 _-]*$/i;

export function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];

  for (const part of raw.split(',')) {
    const clean = part.trim().replace(/\s+/g, ' ').toLowerCase();
    if (!clean) {
      continue;
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      tags.push(clean);
    }
  }

  return tags;
}

export const portfolioItemFormSchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(2, 'Title must be at least 2 characters.')
      .max(120, 'Title must not exceed 120 characters.'),
    description: z
      .string()
      .trim()
      .max(1000, 'Description must not exceed 1000 characters.')
      .optional()
      .or(z.literal('')),
    mediaAssetId: z
      .string()
      .trim()
      .min(8, 'Select or upload a ready media asset for this portfolio item.')
      .max(64, 'Invalid media asset identifier.'),
    categoryId: z.string().trim().max(64).optional().or(z.literal('')),
    tagsInput: z.string().max(400, 'Tags input is too long.').optional().or(z.literal('')),
    visibility: z.enum(['PRIVATE', 'PUBLIC']),
  })
  .superRefine((values, ctx) => {
    const tags = parseTagsInput(values.tagsInput ?? '');
    if (tags.length > 10) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['tagsInput'],
        message: 'You can add up to 10 tags per portfolio item.',
      });
      return;
    }

    for (const tag of tags) {
      if (tag.length > 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['tagsInput'],
          message: 'Each tag must be 32 characters or fewer.',
        });
        break;
      }
      if (!TAG_REGEX.test(tag)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['tagsInput'],
          message: 'Tags may contain only letters, numbers, spaces, hyphens, and underscores.',
        });
        break;
      }
    }
  });

export type PortfolioItemFormValues = z.infer<typeof portfolioItemFormSchema>;

export function extractPortfolioFieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && !result[key]) {
      result[key] = issue.message;
    }
  }
  return result;
}
