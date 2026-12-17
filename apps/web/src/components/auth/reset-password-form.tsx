'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, Eye, EyeOff, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { LoadingIndicator } from '@/components/ui/spinner';
import { apiFetch } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/errors';
import { resetPasswordSchema } from '@/lib/validations/auth';

interface ResetPasswordApiResponse {
  success: true;
  data: {
    reset: true;
    message: string;
  };
  timestamp: string;
}

type FieldErrors = Partial<Record<'newPassword' | 'confirmPassword', string>>;

export function ResetPasswordForm() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';

  const [newPassword, setNewPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');
  const [showNewPassword, setShowNewPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);

  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [resetMessage, setResetMessage] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  if (!token) {
    return (
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground"
            >
              <ShieldAlert className="h-5 w-5" />
            </span>
            <div>
              <CardTitle>Invalid reset link</CardTitle>
              <CardDescription>No password reset token was found in this URL.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div
            role="alert"
            className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
          >
            This password reset link is incomplete or invalid. Request a new password reset link to
            continue.
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/forgot-password">Request New Reset Link</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/login">Back to Sign In</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (resetMessage) {
    return (
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground"
            >
              <CheckCircle2 className="h-5 w-5" />
            </span>
            <div>
              <CardTitle>Password updated</CardTitle>
              <CardDescription>All existing sessions have been signed out.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div
            role="status"
            className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
          >
            {resetMessage}
          </div>
          <Button asChild className="w-full">
            <Link href="/login">Sign In with New Password</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setSubmitError(null);

    const parsed = resetPasswordSchema.safeParse({ newPassword, confirmPassword });
    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if ((key === 'newPassword' || key === 'confirmPassword') && !nextErrors[key]) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const response = await apiFetch<ResetPasswordApiResponse>(
        '/api/auth/password-reset/confirm',
        {
          method: 'POST',
          body: {
            token,
            newPassword: parsed.data.newPassword,
          },
        },
      );
      setNewPassword('');
      setConfirmPassword('');
      setResetMessage(response.data.message);
    } catch (error) {
      setSubmitError(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Choose a new password</CardTitle>
        <CardDescription>
          Enter a strong password below. Setting a new password ends all active sessions.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {submitError ? (
            <div
              role="alert"
              className="space-y-2 rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
            >
              <p>{submitError}</p>
              <p>
                <Link
                  href="/forgot-password"
                  className="font-medium underline underline-offset-4 hover:text-muted-foreground"
                >
                  Request a new reset link
                </Link>
              </p>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label htmlFor="reset-new-password" className="text-sm font-medium text-foreground">
              New password
            </label>
            <div className="relative">
              <Input
                id="reset-new-password"
                name="newPassword"
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                disabled={isSubmitting}
                className="pr-10"
                aria-invalid={Boolean(fieldErrors.newPassword)}
                aria-describedby={
                  fieldErrors.newPassword ? 'reset-new-password-error' : 'reset-new-password-hint'
                }
              />
              <button
                type="button"
                onClick={() => setShowNewPassword((prev) => !prev)}
                aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                aria-pressed={showNewPassword}
                disabled={isSubmitting}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showNewPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {fieldErrors.newPassword ? (
              <p id="reset-new-password-error" role="alert" className="th-caption text-foreground">
                {fieldErrors.newPassword}
              </p>
            ) : (
              <p id="reset-new-password-hint" className="th-caption">
                Use 8+ characters with uppercase, lowercase, a number, and a special character.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="reset-confirm-password" className="text-sm font-medium text-foreground">
              Confirm new password
            </label>
            <div className="relative">
              <Input
                id="reset-confirm-password"
                name="confirmPassword"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter your new password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                disabled={isSubmitting}
                className="pr-10"
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                aria-describedby={
                  fieldErrors.confirmPassword ? 'reset-confirm-password-error' : undefined
                }
              />
              <button
                type="button"
                onClick={() => setShowConfirmPassword((prev) => !prev)}
                aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                aria-pressed={showConfirmPassword}
                disabled={isSubmitting}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showConfirmPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {fieldErrors.confirmPassword ? (
              <p
                id="reset-confirm-password-error"
                role="alert"
                className="th-caption text-foreground"
              >
                {fieldErrors.confirmPassword}
              </p>
            ) : null}
          </div>

          <Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting} className="w-full">
            {isSubmitting ? (
              <>
                <LoadingIndicator size="sm" label="Updating password..." />
                <span>Updating password...</span>
              </>
            ) : (
              'Update Password'
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
