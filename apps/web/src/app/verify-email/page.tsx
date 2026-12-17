import * as React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { VerifyEmailClient } from '@/components/auth/verify-email-client';
import { Card, CardContent } from '@/components/ui/card';
import { LoadingIndicator } from '@/components/ui/spinner';

export const metadata: Metadata = {
  title: 'Verify Email | Talent Hunt',
  description: 'Confirm your email address to activate your Talent Hunt account.',
};

export default function VerifyEmailPage() {
  return (
    <div className="th-container th-section">
      <div className="mx-auto max-w-md space-y-8">
        <div className="space-y-2 text-center">
          <p className="th-overline">Account verification</p>
          <h1 className="th-h2">Verify your email</h1>
          <p className="th-body-sm">
            Confirm email ownership before signing in to your Talent Hunt account.
          </p>
        </div>

        <React.Suspense
          fallback={
            <Card>
              <CardContent className="flex items-center justify-center py-12">
                <LoadingIndicator showLabel label="Loading verification..." />
              </CardContent>
            </Card>
          }
        >
          <VerifyEmailClient />
        </React.Suspense>

        <p className="th-caption text-center">
          Already verified?{' '}
          <Link href="/login" className="font-medium text-foreground underline underline-offset-4">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
