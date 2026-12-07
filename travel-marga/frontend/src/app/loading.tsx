import { Skeleton, SkeletonCard, SkeletonImage, SkeletonLine } from '@/components/ui/skeleton';

/**
 * Global root loading fallback.
 *
 * Shown while any top-level segment without its own `loading.tsx` boots up.
 * Editorial hero skeleton (full-bleed image header + centered title lines)
 * followed by a 2-column content card skeleton, so the very first paint never
 * collapses or shows a blank screen — in light or dark mode.
 */
export default function RootLoading() {
  return (
    <div className="min-h-screen bg-white">
      {/* Editorial hero skeleton */}
      <section className="relative w-full overflow-hidden">
        <SkeletonImage height={64} className="w-full" />
        <div className="mx-auto w-full max-w-4xl px-4 sm:px-6 lg:px-8 py-20 text-center">
          <Skeleton className="w-3/4 h-11 mx-auto mt-8 radius-full" />
          <SkeletonLine width="1/2" height={5} className="mx-auto mt-4" />
          <Skeleton className="h-11 w-48 mx-auto mt-8 radius-full" />
        </div>
      </section>

      {/* 2-column content card skeleton */}
      <main className="mx-auto w-full max-w-7xl grid grid-cols-1 lg:grid-cols-2 gap-6 px-4 sm:px-6 lg:px-8 py-10">
        <SkeletonCard key="a">
          <SkeletonLine width="7/12" height={5} className="mb-3" />
          <SkeletonLine width="11/12" height={4} className="mt-2 mb-6" />
          <SkeletonLine width="3/4" height={4} />
          <SkeletonLine width="2/3" height={4} className="mt-2" />
          <SkeletonLine width="9/12" height={4} className="mt-2" />
        </SkeletonCard>
        <SkeletonCard key="b">
          <SkeletonLine width="7/12" height={5} className="mb-3" />
          <SkeletonLine width="11/12" height={4} className="mt-2 mb-6" />
          <SkeletonLine width="3/4" height={4} />
          <SkeletonLine width="2/3" height={4} className="mt-2" />
          <SkeletonLine width="9/12" height={4} className="mt-2" />
        </SkeletonCard>
      </main>
    </div>
  );
}
