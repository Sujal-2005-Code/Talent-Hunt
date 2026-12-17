'use client';

import * as React from 'react';
import Link from 'next/link';
import { Mail } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { LoadingIndicator } from '@/components/ui/spinner';
import { apiFetch } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/errors';
import { forgotPasswordSchema } from '@/lib/validations/auth';

interface PasswordResetRequestResponse {
  success: true;
  data: {
    sent: true;
    message: string;
  };
  timestamp: string;
}

export function ForgotPasswordForm() {
  const [email, setEmail] = React.useState('');
  const [emailError, setEmailError] = React.useState<string | null>(null);
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setSubmitError(null);

    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message ?? 'Please enter a valid email address.');
      return;
    }

    setEmailError(null);
    setIsSubmitting(true);

    try {
      const response = await apiFetch<PasswordResetRequestResponse>(
        '/api/auth/password-reset/request',
        {
          method: 'POST',
          body: { email: parsed.data.email },
        },
      );
      setConfirmationMessage(response.data.message);
    } catch (error) {
      setSubmitError(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (confirmationMessage) {
    return (
      <Card>
        <CardHeader className="space-y-3">
          <div className="flex items-center gap-2.5">
            <span
              aria-hidden="true"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-foreground"
            >
              <Mail className="h-5 w-5" />
            </span>
            <div>
              <CardTitle>Check your email</CardTitle>
              <CardDescription>Password reset instructions requested.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div
            role="status"
            className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
          >
            {confirmationMessage}
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/login">Back to Sign In</Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setConfirmationMessage(null);
                setSubmitError(null);
              }}
            >
              Send Another Request
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Forgot your password?</CardTitle>
        <CardDescription>
          Enter your account email address and we will send password reset instructions if your
          account is eligible.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} noValidate className="space-y-5">
          {submitError ? (
            <div
              role="alert"
              className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
            >
              {submitError}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <label htmlFor="forgot-email" className="text-sm font-medium text-foreground">
              Email address
            </label>
            <Input
              id="forgot-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="aria@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(emailError)}
              aria-describedby={emailError ? 'forgot-email-error' : undefined}
            />
            {emailError ? (
              <p id="forgot-email-error" role="alert" className="th-caption text-foreground">
                {emailError}
              </p>
            ) : null}
          </div>

          <Button type="submit" disabled={isSubmitting} aria-busy={isSubmitting} className="w-full">
            {isSubmitting ? (
              <>
                <LoadingIndicator size="sm" label="Sending reset link..." />
                <span>Sending reset link...</span>
              </>
            ) : (
              'Send Reset Link'
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
