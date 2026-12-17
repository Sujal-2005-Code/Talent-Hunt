import { z } from 'zod';

const optionalTrimmedString = z
  .string()
  .optional()
  .transform((value) => (value && value.trim().length > 0 ? value.trim() : undefined));

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().max(65535).default(4000),
    FRONTEND_ORIGIN: z.string().url().default('http://localhost:3000'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    COOKIE_NAME: z.string().min(1).default('th_session'),
    COOKIE_DOMAIN: optionalTrimmedString,
    COOKIE_SAMESITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    SESSION_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .max(60 * 60 * 24 * 30)
      .default(60 * 60 * 24 * 7),
    EMAIL_PROVIDER: z.enum(['disabled', 'brevo_smtp', 'smtp']).default('disabled'),
    EMAIL_FROM: z.string().trim().min(3).default('Talent Hunt <no-reply@talenthunt.local>'),
    SMTP_HOST: optionalTrimmedString,
    SMTP_PORT: z.coerce.number().int().positive().max(65535).default(587),
    SMTP_SECURE: z
      .enum(['true', 'false'])
      .default('false')
      .transform((value) => value === 'true'),
    SMTP_USER: optionalTrimmedString,
    SMTP_PASS: z
      .string()
      .optional()
      .transform((value) => (value && value.length > 0 ? value : undefined)),
    EMAIL_VERIFICATION_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .max(60 * 60 * 24 * 7)
      .default(60 * 60 * 24),
    PASSWORD_RESET_TTL_SECONDS: z.coerce
      .number()
      .int()
      .positive()
      .max(60 * 60 * 24)
      .default(60 * 30),
    AUTH_RATE_LIMIT_MAX_REQUESTS: z.coerce.number().int().positive().max(100).default(5),
    AUTH_RATE_LIMIT_WINDOW_SECONDS: z.coerce.number().int().positive().max(86400).default(900),
    MEDIA_STORAGE_PROVIDER: z.enum(['disabled', 'cloudinary']).default('disabled'),
    CLOUDINARY_CLOUD_NAME: optionalTrimmedString,
    CLOUDINARY_API_KEY: optionalTrimmedString,
    CLOUDINARY_API_SECRET: optionalTrimmedString,
    MAX_AVATAR_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .max(10 * 1024 * 1024)
      .default(2 * 1024 * 1024),
    MAX_COVER_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .max(20 * 1024 * 1024)
      .default(5 * 1024 * 1024),
    MAX_PORTFOLIO_IMAGE_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .max(25 * 1024 * 1024)
      .default(10 * 1024 * 1024),
    MAX_VIDEO_BYTES: z.coerce
      .number()
      .int()
      .positive()
      .max(100 * 1024 * 1024)
      .default(50 * 1024 * 1024),
    MAX_VIDEO_DURATION_SECONDS: z.coerce.number().int().positive().max(600).default(120),
  })
  .superRefine((data, ctx) => {
    if (data.EMAIL_PROVIDER === 'brevo_smtp') {
      if (!data.SMTP_HOST) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SMTP_HOST'],
          message: 'SMTP_HOST is required when EMAIL_PROVIDER=brevo_smtp',
        });
      }
      if (!data.SMTP_USER) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SMTP_USER'],
          message: 'SMTP_USER is required when EMAIL_PROVIDER=brevo_smtp',
        });
      }
      if (!data.SMTP_PASS) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['SMTP_PASS'],
          message: 'SMTP_PASS is required when EMAIL_PROVIDER=brevo_smtp',
        });
      }
    }
    if (data.EMAIL_PROVIDER === 'smtp' && !data.SMTP_HOST) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['SMTP_HOST'],
        message: 'SMTP_HOST is required when EMAIL_PROVIDER=smtp',
      });
    }
    if (
      data.EMAIL_PROVIDER !== 'disabled' &&
      !/^([^\s<>@"]+@[^\s<>@"]+\.[^\s<>@"]+|[^<>"]+<[^\s<>@"]+@[^\s<>@"]+\.[^\s<>@"]+>$)$/.test(
        data.EMAIL_FROM,
      )
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['EMAIL_FROM'],
        message:
          'EMAIL_FROM must match email@example.com or Name <email@example.com> without stray quotes',
      });
    }
    if (
      data.MEDIA_STORAGE_PROVIDER === 'cloudinary' &&
      (!data.CLOUDINARY_CLOUD_NAME || !data.CLOUDINARY_API_KEY || !data.CLOUDINARY_API_SECRET)
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['CLOUDINARY_CLOUD_NAME'],
        message:
          'CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET are required when MEDIA_STORAGE_PROVIDER=cloudinary',
      });
    }
  });

export type EnvConfig = z.infer<typeof envSchema>;

export function validateEnv(config: Record<string, unknown>): EnvConfig {
  const parsed = envSchema.safeParse(config);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid backend environment configuration: ${details}`);
  }
  return parsed.data;
}
