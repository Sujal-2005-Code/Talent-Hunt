import * as React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface LoadingIndicatorProps extends React.HTMLAttributes<HTMLDivElement> {
  label?: string;
  showLabel?: boolean;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'h-4 w-4',
  md: 'h-5 w-5',
  lg: 'h-6 w-6',
} as const;

export function LoadingIndicator({
  label = 'Loading...',
  showLabel = false,
  size = 'md',
  className,
  ...props
}: LoadingIndicatorProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={cn('inline-flex items-center gap-2 text-muted-foreground', className)}
      {...props}
    >
      <Loader2
        className={cn('animate-spin text-foreground', SIZE_CLASSES[size])}
        aria-hidden="true"
      />
      <span className={showLabel ? 'th-body-sm' : 'sr-only'}>{label}</span>
    </div>
  );
}
