import { z } from 'zod';

export const PASSWORD_COMPLEXITY_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/;

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .transform((val) => val.trim().replace(/\s+/g, ' '))
      .pipe(
        z
          .string()
          .min(2, 'Full name must be at least 2 characters.')
          .max(120, 'Full name must not exceed 120 characters.'),
      ),
    email: z
      .string()
      .trim()
      .toLowerCase()
      .min(1, 'Email address is required.')
      .email('Please enter a valid email address.')
      .max(255, 'Email address must not exceed 255 characters.'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters.')
      .max(128, 'Password must not exceed 128 characters.')
      .regex(
        PASSWORD_COMPLEXITY_REGEX,
        'Password must include uppercase, lowercase, a number, and a special character.',
      ),
    confirmPassword: z.string().min(1, 'Please confirm your password.'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export type RegisterFormValues = z.infer<typeof registerSchema>;

export const loginSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Email address is required.')
    .email('Please enter a valid email address.')
    .max(255, 'Email address must not exceed 255 characters.'),
  password: z
    .string()
    .min(1, 'Password is required.')
    .max(128, 'Password must not exceed 128 characters.'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;

export const verifyEmailRequestSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Email address is required.')
    .email('Please enter a valid email address.')
    .max(255, 'Email address must not exceed 255 characters.'),
});

export type VerifyEmailRequestValues = z.infer<typeof verifyEmailRequestSchema>;

export const forgotPasswordSchema = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, 'Email address is required.')
    .email('Please enter a valid email address.')
    .max(255, 'Email address must not exceed 255 characters.'),
});

export type ForgotPasswordValues = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z
  .object({
    newPassword: z
      .string()
      .min(8, 'Password must be at least 8 characters.')
      .max(128, 'Password must not exceed 128 characters.')
      .regex(
        PASSWORD_COMPLEXITY_REGEX,
        'Password must include uppercase, lowercase, a number, and a special character.',
      ),
    confirmPassword: z.string().min(1, 'Please confirm your password.'),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export type ResetPasswordValues = z.infer<typeof resetPasswordSchema>;
