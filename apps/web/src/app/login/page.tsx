import type { Metadata } from 'next';
import Link from 'next/link';
import { LoginForm } from '@/components/auth/login-form';

export const metadata: Metadata = {
  title: 'Sign In — Talent Hunt',
  description: 'Sign in to your Talent Hunt account.',
};

export default function LoginPage() {
  return (
    <main className="mx-auto flex max-w-6xl flex-col items-center px-4 py-12 sm:px-6 md:py-20">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2 text-center">
          <p className="th-overline">Talent Hunt · Sign In</p>
          <h1 className="th-h1">Welcome back</h1>
          <p className="th-body-sm">
            Discover. Showcase. Get Recognized. Sign in with your verified Talent Hunt credentials.
          </p>
        </div>

        <LoginForm />

        <p className="th-caption text-center">
          New to Talent Hunt?{' '}
          <Link href="/register" className="text-foreground underline underline-offset-4">
            Create an account
          </Link>
        </p>
      </div>
    </main>
  );
}
