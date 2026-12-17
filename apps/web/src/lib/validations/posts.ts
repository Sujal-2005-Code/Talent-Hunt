import { z } from 'zod';

export type PostVisibilityValue = 'PUBLIC' | 'PRIVATE';

export const postFormSchema = z.object({
  caption: z
    .string()
    .trim()
    .min(1, 'Caption is required.')
    .max(2000, 'Caption must not exceed 2000 characters.'),
  categoryId: z.string().trim().max(64).optional().or(z.literal('')),
  mediaAssetIds: z
    .array(z.string().trim().min(8, 'Invalid media asset identifier.'))
    .min(1, 'Attach at least one photo or video to publish a post.')
    .max(10, 'A post may include at most 10 media attachments.'),
  visibility: z.enum(['PUBLIC', 'PRIVATE']),
});

export type PostFormValues = z.infer<typeof postFormSchema>;

export function extractPostFieldErrors(error: z.ZodError): Record<string, string> {
  const result: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path[0];
    if (typeof key === 'string' && !result[key]) {
      result[key] = issue.message;
    }
  }
  return result;
}
