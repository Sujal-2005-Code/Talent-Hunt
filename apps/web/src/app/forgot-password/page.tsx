import type { Metadata } from 'next';
import Link from 'next/link';
import { ForgotPasswordForm } from '@/components/auth/forgot-password-form';

export const metadata: Metadata = {
  title: 'Forgot Password | Talent Hunt',
  description: 'Request a password reset link for your Talent Hunt account.',
};

export default function ForgotPasswordPage() {
  return (
    <div className="th-container th-section">
      <div className="mx-auto max-w-md space-y-8">
        <div className="space-y-2 text-center">
          <p className="th-overline">Account recovery</p>
          <h1 className="th-h2">Reset your password</h1>
          <p className="th-body-sm">
            Recover access to your verified Talent Hunt creator or recruiter account.
          </p>
        </div>

        <ForgotPasswordForm />

        <p className="th-caption text-center">
          Remembered your password?{' '}
          <Link href="/login" className="font-medium text-foreground underline underline-offset-4">
            Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
