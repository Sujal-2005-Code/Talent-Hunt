import type { Metadata } from 'next';
import Link from 'next/link';
import { RegisterForm } from '@/components/auth/register-form';

export const metadata: Metadata = {
  title: 'Create Account — Talent Hunt',
  description: 'Register for a Talent Hunt account to showcase your talent and join Talent Arena.',
};

export default function RegisterPage() {
  return (
    <main className="mx-auto flex max-w-6xl flex-col items-center px-4 py-12 sm:px-6 md:py-20">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2 text-center">
          <p className="th-overline">Talent Hunt · Registration</p>
          <h1 className="th-h1">Join Talent Hunt</h1>
          <p className="th-body-sm">
            Discover. Showcase. Get Recognized. Built with a calm monochrome workspace for your
            creative craft.
          </p>
        </div>

        <RegisterForm />

        <p className="th-caption text-center">
          Looking for the public showcase first?{' '}
          <Link href="/" className="text-foreground underline underline-offset-4">
            Back to Talent Hunt
          </Link>
        </p>
      </div>
    </main>
  );
}
