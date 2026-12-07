import React from 'react';

/**
 * SaaS-grade skeleton primitives.
 *
 * Default: `<Skeleton />` renders `animate-pulse bg-neutral-200/80 dark:bg-slate-800 rounded-xl`
 * so it blends into both the light canvas and the dark coastal canvas without a flash.
 * Use `variant="shimmer"` for a polished gradient sheen instead of the pulse.
 *
 * Layout blocks (`SkeletonAvatar`, `SkeletonLine`, `SkeletonImage`, `SkeletonCard`)
 * compose into full-page placeholder screens that match each route's real grid so
 * page transitions never collapse or show a blank screen.
 */

type SkeletonVariant = 'pulse' | 'shimmer';
type SkeletonRadius = 'none' | 'sm' | 'md' | 'lg' | 'xl' | '2xl' | 'full';

export interface SkeletonProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: SkeletonVariant;
  radius?: SkeletonRadius;
  width?: string | number;
  height?: string | number;
}

const RADIUS: Record<SkeletonRadius, string> = {
  none: 'rounded-none',
  sm: 'rounded-sm',
  md: 'rounded-md',
  lg: 'rounded-lg',
  xl: 'rounded-xl',
  '2xl': 'rounded-2xl',
  full: 'rounded-full',
};

const toCssValue = (v: string | number) =>
  typeof v === 'number' ? `${v}px` : v;

// Light: neutral-200 at 80% opacity. Dark: slate-800. Both read the same in
// forced-colors / reduced-motion contexts (pulse respects prefers-reduced-motion
// via globals.css, and shimmer can be opted out with variant="pulse").
const BASE = 'animate-pulse bg-neutral-200/80 dark:bg-slate-800';

export function Skeleton({
  className = '',
  variant = 'pulse',
  radius = 'xl',
  width,
  height,
  style,
  ...props
}: SkeletonProps) {
  const isShimmer = variant === 'shimmer';
  return (
    <div
      aria-hidden="true"
      className={`${BASE} ${RADIUS[radius]} ${isShimmer ? 'animate-shimmer relative overflow-hidden' : ''} ${className}`}
      style={{
        ...style,
        ...(width !== undefined ? { width: toCssValue(width) } : {}),
        ...(height !== undefined ? { height: toCssValue(height) } : {}),
      }}
      {...props}
    >
      {isShimmer && (
        <div className="absolute inset-0 h-full w-full bg-gradient-to-r from-transparent via-[#FF8832]/40 to-transparent animate-shimmer" />
      )}
    </div>
  );
}

Skeleton.displayName = 'Skeleton';

interface SkeletonBlockProps extends React.HTMLAttributes<HTMLDivElement> {
  className?: string;
}

export function SkeletonAvatar({ className = '', width = 40, height = 40, ...props }: SkeletonBlockProps & { width?: number; height?: number }) {
  return <Skeleton radius="full" width={width} height={height} className={className} {...props} />;
}

export function SkeletonLine({
  className = '',
  width = '50%',
  height = 4,
  ...props
}: SkeletonBlockProps & { width?: string | number; height?: string | number }) {
  return <Skeleton radius="full" width={width} height={height} className={className} {...props} />;
}

/* Curved image-header placeholder (e.g. trip cards, hero banners). */
export function SkeletonImage({ className = '', height = 48, ...props }: SkeletonBlockProps & { height?: string | number }) {
  return <Skeleton radius="xl" width="100%" height={height} className={className} {...props} />;
}

/* Card-shaped content block: border + raised surface so it never collapses. */
export function SkeletonCard({ className = '', children, ...props }: React.HTMLAttributes<HTMLDivElement> & { children?: React.ReactNode }) {
  return (
    <div
      className={`rounded-2xl border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0F314D] shadow-sm p-6 ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}
