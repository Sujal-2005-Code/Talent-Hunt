import Link from 'next/link';
import { UserX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';

export default function PublicProfileNotFound() {
  return (
    <main className="mx-auto flex min-h-[65vh] w-full max-w-2xl items-center justify-center px-4 py-16 sm:px-6">
      <EmptyState
        icon={<UserX className="h-6 w-6" aria-hidden="true" />}
        title="Creator profile not found"
        description="This profile does not exist, has not completed talent onboarding, or is currently set to private."
        action={
          <div className="flex flex-wrap items-center justify-center gap-3">
            <Button asChild variant="default">
              <Link href="/">Return Home</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/register">Create Account</Link>
            </Button>
          </div>
        }
      />
    </main>
  );
}
