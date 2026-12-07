import { Skeleton, SkeletonAvatar, SkeletonCard, SkeletonImage, SkeletonLine } from '@/components/ui/skeleton';

/**
 * Home / Explore Trips loading screen.
 *
 * Mirrors the real dashboard grid exactly: full-bleed hero banner skeleton,
 * centered search-bar pill, then a 3-column trip-card grid
 * (`grid-cols-1 md:grid-cols-2 lg:grid-cols-3`) whose cards carry curved image
 * headers, title lines and a CTA button bar — so switching onto /dashboard never
 * collapses or shows a blank screen.
 */
export default function DashboardLoading() {
  return (
    <div className="min-h-screen bg-white flex flex-col">
      {/* Full-bleed editorial hero banner skeleton */}
      <section className="relative w-full overflow-hidden">
        <SkeletonImage height={72} className="w-full" />
        <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20 text-center">
          <Skeleton className="w-3/4 h-12 mx-auto mt-8 radius-full" />
          <SkeletonLine width="1/2" height={5} className="mx-auto mt-4" />

          {/* Centered search bar pill skeleton */}
          <div className="mx-auto mt-8 flex w-full max-w-2xl items-center gap-2 rounded-full border border-neutral-200 dark:border-neutral-700 bg-neutral-200/80 dark:bg-slate-800 p-1">
            <SkeletonAvatar width={10} height={10} className="shrink-0" />
            <SkeletonLine className="flex-1" />
            <Skeleton className="h-8 w-24 shrink-0 radius-full" />
          </div>

          {/* Quick category filter pills */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-9 w-24 shrink-0 radius-full" />
            ))}
          </div>

          {/* Hero action bar: Create Trip skeleton */}
          <div className="mt-8">
            <Skeleton className="h-12 w-48 shrink-0 radius-full" />
          </div>
        </div>
      </section>

      {/* Main content: 3-column trip card grid */}
      <main className="mx-auto w-full max-w-7xl grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 px-4 sm:px-6 lg:px-8 py-10">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <SkeletonCard key={i} className="overflow-hidden">
            {/* Curved image header placeholder */}
            <SkeletonImage height={40} className="w-full mb-4 rounded-t-xl" />
            <SkeletonLine width="3/4" height={5} className="mb-2" />
            <SkeletonLine width="1/2" height={4} className="mb-6 mt-1" />
            {/* CTA button bar */}
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-neutral-200/50 dark:border-neutral-700/50">
              <Skeleton className="h-9 w-1/3 shrink-0 radius-full" />
              <Skeleton className="h-9 w-1/3 shrink-0 radius-full" />
            </div>
          </SkeletonCard>
        ))}
      </main>
    </div>
  );
}
