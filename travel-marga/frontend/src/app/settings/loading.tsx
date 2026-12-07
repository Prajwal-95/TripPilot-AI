import { Skeleton, SkeletonAvatar, SkeletonCard, SkeletonLine } from '@/components/ui/skeleton';

/**
 * Settings loading screen.
 *
 * Mirrors the real settings layout: left avatar/account card skeleton plus a
 * right 2-column profile form card skeleton (appearance, display name, currency,
 * timezone). Never a blank screen or collapsing layout on /settings.
 */
export default function SettingsLoading() {
  return (
    <div className="min-h-screen bg-white text-ink-900 flex flex-col">
      {/* Compact editorial page header skeleton */}
      <section className="w-full border-b border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#0B253C]">
        <div className="mx-auto w-full max-w-2xl px-4 sm:px-6 lg:px-8 py-8 sm:py-10">
          <div className="flex items-center gap-3">
            <Skeleton className="h-11 w-11 rounded-xl" />
            <div className="min-w-0">
              <SkeletonLine width="1/3" height={7} className="mb-1" />
              <SkeletonLine width="1/2" height={3} className="mt-1" />
            </div>
          </div>
        </div>
      </section>

      <div className="max-w-2xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 flex-1">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left: avatar + account card skeleton */}
          <div className="space-y-6">
            <SkeletonCard>
              <div className="p-6 flex flex-col items-center text-center">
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

          {/* Right: 2-column profile form card skeleton */}
          <div className="space-y-6">
            <SkeletonCard>
              <div className="space-y-6">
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
              <Skeleton className="h-11 w-40 shrink-0 radius-full mt-4" />
            </SkeletonCard>
          </div>
        </div>
      </div>
    </div>
  );
}
