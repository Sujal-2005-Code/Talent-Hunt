'use client';

import * as React from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { CheckCircle2, MailCheck, ShieldAlert } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { LoadingIndicator } from '@/components/ui/spinner';
import { apiFetch } from '@/lib/api-client';
import { getErrorMessage } from '@/lib/errors';
import { verifyEmailRequestSchema } from '@/lib/validations/auth';

interface ConfirmVerificationResponse {
  success: true;
  data: {
    verified: true;
    message: string;
  };
  timestamp: string;
}

interface RequestVerificationResponse {
  success: true;
  data: {
    sent: true;
    message: string;
  };
  timestamp: string;
}

const verificationConfirmCache = new Map<string, Promise<ConfirmVerificationResponse>>();

function confirmVerificationOnce(token: string): Promise<ConfirmVerificationResponse> {
  const existing = verificationConfirmCache.get(token);
  if (existing) {
    return existing;
  }

  const requestPromise = apiFetch<ConfirmVerificationResponse>('/api/auth/verify-email/confirm', {
    method: 'POST',
    body: { token },
  });
  verificationConfirmCache.set(token, requestPromise);
  return requestPromise;
}

export function clearVerificationConfirmCacheForTests(): void {
  verificationConfirmCache.clear();
}

export function VerifyEmailClient() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';
  const initialEmail = searchParams.get('email')?.trim() ?? '';

  const [confirmOutcome, setConfirmOutcome] = React.useState<{
    token: string;
    state: 'verified' | 'error';
    message: string;
  } | null>(null);

  const [email, setEmail] = React.useState(initialEmail);
  const [emailError, setEmailError] = React.useState<string | null>(null);
  const [requestStatus, setRequestStatus] = React.useState<string | null>(null);
  const [requestError, setRequestError] = React.useState<string | null>(null);
  const [isSending, setIsSending] = React.useState(false);

  React.useEffect(() => {
    if (!token) {
      return;
    }

    let active = true;

    void confirmVerificationOnce(token)
      .then((response) => {
        if (!active) {
          return;
        }
        setConfirmOutcome({
          token,
          state: 'verified',
          message: response.data.message,
        });
      })
      .catch((error: unknown) => {
        if (!active) {
          return;
        }
        setConfirmOutcome({
          token,
          state: 'error',
          message: getErrorMessage(error),
        });
      });

    return () => {
      active = false;
    };
  }, [token]);

  const confirmState: 'idle' | 'verifying' | 'verified' | 'error' = !token
    ? 'idle'
    : confirmOutcome?.token === token
      ? confirmOutcome.state
      : 'verifying';
  const confirmMessage = confirmOutcome?.token === token ? confirmOutcome.message : null;

  const handleRequestSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSending) {
      return;
    }

    setRequestStatus(null);
    setRequestError(null);

    const parsed = verifyEmailRequestSchema.safeParse({ email });
    if (!parsed.success) {
      setEmailError(parsed.error.issues[0]?.message ?? 'Please enter a valid email address.');
      return;
    }

    setEmailError(null);
    setIsSending(true);

    try {
      const response = await apiFetch<RequestVerificationResponse>(
        '/api/auth/verify-email/request',
        {
          method: 'POST',
          body: { email: parsed.data.email },
        },
      );
      setRequestStatus(response.data.message);
    } catch (error) {
      setRequestError(getErrorMessage(error));
    } finally {
      setIsSending(false);
    }
  };

  if (token && confirmState === 'verifying') {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-12">
          <LoadingIndicator showLabel label="Verifying your email address..." />
        </CardContent>
      </Card>
    );
  }

  if (token && confirmState === 'verified') {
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
              <CardTitle>Email verified</CardTitle>
              <CardDescription>Your Talent Hunt account is now active.</CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-5">
          <p role="status" className="text-sm text-foreground">
            {confirmMessage ?? 'Your email has been verified. You can now sign in.'}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/login">Sign In</Link>
            </Button>
            <Button variant="outline" asChild>
              <Link href="/">Return Home</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {token && confirmState === 'error' ? (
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
                <CardTitle>Verification failed</CardTitle>
                <CardDescription>
                  The verification link is invalid, expired, or has already been used.
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div
              role="alert"
              className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
            >
              {confirmMessage ?? 'Verification token is invalid or has expired.'}
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader className="space-y-2">
          <div className="flex items-center gap-2">
            <MailCheck className="h-4 w-4 text-foreground" aria-hidden="true" />
            <CardTitle>Request verification email</CardTitle>
          </div>
          <CardDescription>
            Enter the email address you registered with to receive a new verification link.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleRequestSubmit} noValidate className="space-y-5">
            {requestStatus ? (
              <div
                role="status"
                className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
              >
                {requestStatus}
              </div>
            ) : null}

            {requestError ? (
              <div
                role="alert"
                className="rounded-md border border-border bg-background px-4 py-3 text-sm text-foreground"
              >
                {requestError}
              </div>
            ) : null}

            <div className="space-y-1.5">
              <label htmlFor="verify-email-input" className="text-sm font-medium text-foreground">
                Email address
              </label>
              <Input
                id="verify-email-input"
                name="email"
                type="email"
                autoComplete="email"
                placeholder="aria@example.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={isSending}
                aria-invalid={Boolean(emailError)}
                aria-describedby={emailError ? 'verify-email-error' : undefined}
              />
              {emailError ? (
                <p id="verify-email-error" role="alert" className="th-caption text-foreground">
                  {emailError}
                </p>
              ) : null}
            </div>

            <Button type="submit" disabled={isSending} aria-busy={isSending} className="w-full">
              {isSending ? (
                <>
                  <LoadingIndicator size="sm" label="Sending verification email..." />
                  <span>Sending verification email...</span>
                </>
              ) : (
                'Send Verification Email'
              )}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
