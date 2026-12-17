import * as React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ResetPasswordForm } from '@/components/auth/reset-password-form';
import { Card, CardContent } from '@/components/ui/card';
import { LoadingIndicator } from '@/components/ui/spinner';

export const metadata: Metadata = {
  title: 'Set New Password | Talent Hunt',
  description: 'Choose a new password for your Talent Hunt account.',
};

export default function ResetPasswordPage() {
  return (
    <div className="th-container th-section">
      <div className="mx-auto max-w-md space-y-8">
        <div className="space-y-2 text-center">
          <p className="th-overline">Account recovery</p>
          <h1 className="th-h2">Set a new password</h1>
          <p className="th-body-sm">
            Create a strong password and re-authenticate across your devices.
          </p>
        </div>

        <React.Suspense
          fallback={
            <Card>
              <CardContent className="flex items-center justify-center py-12">
                <LoadingIndicator showLabel label="Loading password reset..." />
              </CardContent>
            </Card>
          }
        >
          <ResetPasswordForm />
        </React.Suspense>

        <p className="th-caption text-center">
          <Link href="/login" className="font-medium text-foreground underline underline-offset-4">
            Back to Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
