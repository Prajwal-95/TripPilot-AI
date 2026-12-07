import { Skeleton, SkeletonAvatar, SkeletonCard, SkeletonLine } from '@/components/ui/skeleton';

/**
 * Profile loading screen.
 *
 * Mirrors the real profile layout: left avatar/account card skeleton plus a
 * right 2-column profile form card skeleton (display name, email, home city,
 * gender, travel styles, languages, emergency contact). Never a blank screen or
 * collapsing layout on /profile.
 */
export default function ProfileLoading() {
  return (
    <div className="min-h-screen bg-white text-ink-900 flex flex-col">
      {/* Compact editorial page header skeleton */}
      <section className="w-full border-b border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0B253C]">
        <div className="mx-auto w-full max-w-5xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="min-w-0">
              <SkeletonLine width="1/3" height={7} className="mb-2" />
              <SkeletonLine width="2/3" height={4} className="mt-1" />
            </div>
            <Skeleton className="h-10 w-40 shrink-0 radius-full" />
          </div>
        </div>
      </section>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 sm:px-6 lg:px-8 py-8">
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left column: avatar + account card skeleton */}
          <div className="lg:col-span-1 space-y-6">
            <SkeletonCard>
              <div className="px-6 py-6 flex flex-col items-center text-center">
                <SkeletonAvatar width={40} height={40} className="mb-3" />
                <SkeletonLine width="1/2" height={5} className="mx-auto mb-2" />
                <SkeletonLine width="2/3" height={4} className="mx-auto mb-4" />
                <div className="grid grid-cols-3 gap-2">
                  <Skeleton className="h-9 radius-full" />
                  <Skeleton className="h-9 radius-full" />
                  <Skeleton className="h-9 radius-full" />
                </div>
              </div>
            </SkeletonCard>
          </div>

          {/* Right columns: 2-column profile form card skeleton */}
          <div className="lg:col-span-2 space-y-6">
            <SkeletonCard>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="space-y-4">
                  <SkeletonLine width="1/2" height={4} className="mb-1" />
                  <Skeleton className="h-12 w-full rounded-xl" />
                  <SkeletonLine width="1/3" height={4} className="mb-1 mt-2" />
                  <Skeleton className="h-12 w-full rounded-xl" />
                </div>
                <div className="space-y-4">
                  <SkeletonLine width="1/2" height={4} className="mb-1" />
                  <Skeleton className="h-12 w-full rounded-xl" />
                  <SkeletonLine width="1/3" height={4} className="mb-1 mt-2" />
                  <Skeleton className="h-12 w-full rounded-xl" />
                </div>
              </div>
              <div className="mt-6 flex flex-wrap gap-2">
                {[1, 2, 3, 4, 5].map((i) => (
                  <Skeleton key={i} className="h-9 w-28 shrink-0 radius-full" />
                ))}
              </div>
              <Skeleton className="h-11 w-40 shrink-0 radius-full mt-4" />
            </SkeletonCard>
          </div>
        </div>
      </main>
    </div>
  );
}
