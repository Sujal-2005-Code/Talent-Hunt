import * as React from 'react';
import { Footer } from '@/components/layout/footer';
import { MobileNav } from '@/components/layout/mobile-nav';
import { Navbar } from '@/components/layout/navbar';

export interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-background pb-14 text-foreground md:pb-0">
      <Navbar />
      <div className="flex-1">{children}</div>
      <Footer />
      <MobileNav />
    </div>
  );
}
