'use client';

import * as React from 'react';
import Link from 'next/link';
import { CheckCircle2, Eye, EyeOff } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { LoadingIndicator } from '@/components/ui/spinner';
import { apiFetch } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/errors';
import { registerSchema } from '@/lib/validations/auth';

interface RegisterApiResponse {
  success: true;
  data: {
    fullName: string;
    email: string;
    status: string;
    pendingVerification: true;
    expiresAt: string;
    message: string;
  };
  timestamp: string;
}

type FieldErrors = Partial<Record<'fullName' | 'email' | 'password' | 'confirmPassword', string>>;

export function RegisterForm() {
  const [fullName, setFullName] = React.useState('');
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');
  const [confirmPassword, setConfirmPassword] = React.useState('');

  const [showPassword, setShowPassword] = React.useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = React.useState(false);

  const [fieldErrors, setFieldErrors] = React.useState<FieldErrors>({});
  const [submitError, setSubmitError] = React.useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = React.useState(false);
  const [registeredUser, setRegisteredUser] = React.useState<RegisterApiResponse['data'] | null>(
    null,
  );
  const [isResending, setIsResending] = React.useState(false);
  const [resendMessage, setResendMessage] = React.useState<string | null>(null);
  const [resendError, setResendError] = React.useState<string | null>(null);

  const handleResendVerification = async () => {
    if (!registeredUser || isResending) {
      return;
    }

    setIsResending(true);
    setResendMessage(null);
    setResendError(null);

    try {
      const response = await apiFetch<{ success: true; data: { sent: true; message: string } }>(
        '/api/auth/verify-email/request',
        {
          method: 'POST',
          body: { email: registeredUser.email },
        },
      );
      setResendMessage(response.data.message);
    } catch (error) {
      setResendError(getErrorMessage(error));
    } finally {
      setIsResending(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSubmitting) {
      return;
    }

    setSubmitError(null);

    const validation = registerSchema.safeParse({
      fullName,
      email,
      password,
      confirmPassword,
    });

    if (!validation.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of validation.error.issues) {
        const key = issue.path[0];
        if (
          (key === 'fullName' ||
            key === 'email' ||
            key === 'password' ||
            key === 'confirmPassword') &&
          !nextErrors[key]
        ) {
          nextErrors[key] = issue.message;
        }
      }
      setFieldErrors(nextErrors);
      return;
    }

    setFieldErrors({});
    setIsSubmitting(true);

    try {
      const response = await apiFetch<RegisterApiResponse>('/api/auth/register', {
        method: 'POST',
        body: {
          fullName: validation.data.fullName,
          email: validation.data.email,
          password: validation.data.password,
        },
      });

      setRegisteredUser(response.data);
      setPassword('');
      setConfirmPassword('');
    } catch (error) {
      setSubmitError(getErrorMessage(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  if (registeredUser) {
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
              <CardTitle>Verify your email</CardTitle>
              <CardDescription>
                Check your inbox to complete your Talent Hunt registration. Your account will be
                created once verified.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <div
            role="status"
            className="space-y-3 rounded-md border border-border bg-background p-4 text-sm"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Full name</span>
              <span className="font-medium text-foreground">{registeredUser.fullName}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Email</span>
              <span className="font-medium text-foreground">{registeredUser.email}</span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">Status</span>
              <Badge variant="secondary">{registeredUser.status}</Badge>
            </div>
          </div>

          <div className="space-y-2 rounded-md border border-border bg-muted px-4 py-3 text-sm">
            <p className="font-medium text-foreground">Email verification required</p>
            <p className="th-caption">
              You must verify your email address before signing in to Talent Hunt. Check your inbox
              for a verification link, or request a new link below.
            </p>
          </div>

          {resendMessage ? (
            <div
              role="status"
              className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
            >
              {resendMessage}
            </div>
          ) : null}

          {resendError ? (
            <div
              role="alert"
              className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
            >
              {resendError}
            </div>
          ) : null}

          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              disabled={isResending}
              aria-busy={isResending}
              onClick={() => void handleResendVerification()}
            >
              {isResending ? (
                <>
                  <LoadingIndicator size="sm" label="Sending verification email..." />
                  <span>Sending...</span>
                </>
              ) : (
                'Resend Verification Email'
              )}
            </Button>
            <Button variant="outline" asChild>
              <Link href="/login">Sign In</Link>
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setRegisteredUser(null);
                setFullName('');
                setEmail('');
                setFieldErrors({});
                setSubmitError(null);
                setResendMessage(null);
                setResendError(null);
              }}
            >
              Register Another Account
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Create your account</CardTitle>
        <CardDescription>
          Enter your details to join Talent Hunt and prepare your creator identity.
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
            <label htmlFor="register-full-name" className="text-sm font-medium text-foreground">
              Full name
            </label>
            <Input
              id="register-full-name"
              name="fullName"
              type="text"
              autoComplete="name"
              placeholder="Aria Kapoor"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.fullName)}
              aria-describedby={fieldErrors.fullName ? 'register-full-name-error' : undefined}
            />
            {fieldErrors.fullName ? (
              <p id="register-full-name-error" role="alert" className="th-caption text-foreground">
                {fieldErrors.fullName}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="register-email" className="text-sm font-medium text-foreground">
              Email address
            </label>
            <Input
              id="register-email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="aria@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.email)}
              aria-describedby={fieldErrors.email ? 'register-email-error' : undefined}
            />
            {fieldErrors.email ? (
              <p id="register-email-error" role="alert" className="th-caption text-foreground">
                {fieldErrors.email}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <label htmlFor="register-password" className="text-sm font-medium text-foreground">
              Password
            </label>
            <div className="relative">
              <Input
                id="register-password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Minimum 8 characters"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={isSubmitting}
                className="pr-10"
                aria-invalid={Boolean(fieldErrors.password)}
                aria-describedby={
                  fieldErrors.password ? 'register-password-error' : 'register-password-hint'
                }
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
                disabled={isSubmitting}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-sm p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Eye className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>
            {fieldErrors.password ? (
              <p id="register-password-error" role="alert" className="th-caption text-foreground">
                {fieldErrors.password}
              </p>
            ) : (
              <p id="register-password-hint" className="th-caption">
                Use 8+ characters with uppercase, lowercase, a number, and a special character.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="register-confirm-password"
              className="text-sm font-medium text-foreground"
            >
              Confirm password
            </label>
            <div className="relative">
              <Input
                id="register-confirm-password"
                name="confirmPassword"
                type={showConfirmPassword ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                disabled={isSubmitting}
                className="pr-10"
                aria-invalid={Boolean(fieldErrors.confirmPassword)}
                aria-describedby={
                  fieldErrors.confirmPassword ? 'register-confirm-password-error' : undefined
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
                id="register-confirm-password-error"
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
                <LoadingIndicator size="sm" label="Creating account..." />
                <span>Creating account...</span>
              </>
            ) : (
              'Create Account'
            )}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
