import { Skeleton, SkeletonAvatar, SkeletonCard, SkeletonImage, SkeletonLine } from '@/components/ui/skeleton';

/**
 * Trip Workspace loading screen.
 *
 * Mirrors the real trip detail grid:
 *  - Left: sticky `275px` 4-class accordion sidebar skeleton (back link +
 *    four accordion sections with nav rows).
 *  - Right: 2-column Hero & Pre-Trip Meetup card skeleton, then Day 1 / Day 2
 *    itinerary card skeletons with activity rows.
 *
 * Replaces the old plain spinner with full structural skeletons so the layout
 * never shifts when a trip workspace opens.
 */
function SidebarSection({ titleWidth = '3/4' }: { titleWidth?: string }) {
  return (
    <div className="overflow-hidden rounded-xl border border-neutral-200 bg-white shadow-sm">
      <Skeleton className="h-11 w-full" />
      <div className="space-y-2 px-1.5 pb-2.5">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-10 w-full radius-lg" />
        ))}
      </div>
    </div>
  );
}

function DaySection({ dayNumber }: { dayNumber: number }) {
  return (
    <SkeletonCard className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-neutral-200 bg-neutral-50/70 px-5 py-3">
        <Skeleton className="h-5 w-1/3 shrink-0" />
        <Skeleton className="h-4 w-1/4 shrink-0" />
        <Skeleton className="h-4 w-1/6 shrink-0" />
      </div>
      <div className="divide-y divide-neutral-200 min-h-[100px]">
        {[1, 2, 3].map((i) => (
          <div key={i} className="px-5 py-3">
            <div className="flex items-center gap-3">
              <SkeletonAvatar width={10} height={10} className="shrink-0" />
              <div className="min-w-0">
                <SkeletonLine width="1/2" height={4} className="mb-1" />
                <SkeletonLine width="1/4" height={3} />
              </div>
            </div>
          </div>
        ))}
      </div>
    </SkeletonCard>
  );
}

export default function TripDetailLoading() {
  return (
    <div className="min-h-screen bg-white">
      <div className="w-full px-6 py-6 lg:px-10">
        <div className="md:grid md:grid-cols-[275px_1fr] md:gap-6 md:items-start">
          {/* ===== Trip Workspace Sidebar (icon-free 4-class accordion) ===== */}
          <aside
            className="z-50 flex-col gap-3 rounded-2xl border border-neutral-200 bg-neutral-50 p-3 shadow-sm md:sticky md:top-16 md:h-[calc(100vh-4rem)] md:w-[275px]"
          >
            <Skeleton className="h-10 w-full rounded-lg mb-2" />
            {[1, 2, 3, 4].map((i) => (
              <SidebarSection key={i} titleWidth="3/4" />
            ))}
          </aside>

          {/* ===== Main content: hero + meetup + itinerary ===== */}
          <main className="mt-6 w-full min-w-0 px-6 py-6 md:mt-0 lg:px-10">
            <header className="mb-6">
              <div className="rounded-2xl border border-neutral-300 bg-white p-5 sm:p-6 shadow-sm">
                <div className="grid grid-cols-1 gap-6 xl:grid-cols-[1.2fr_1fr] xl:items-start">
                  {/* Left: trip details skeleton */}
                  <div className="min-w-0">
                    <SkeletonLine width="1/2" height={7} className="mb-3" />
                    <div className="flex flex-wrap items-center gap-2">
                      {[1, 2, 3, 4].map((i) => (
                        <Skeleton key={i} className="h-9 w-24 shrink-0" />
                      ))}
                    </div>
                  </div>
                  {/* Right: pre-trip meetup card skeleton */}
                  <div className="min-w-0">
                    <SkeletonCard className="p-4">
                      <SkeletonLine width="1/2" height={5} className="mb-3" />
                      <SkeletonLine width="3/4" height={4} className="mt-2" />
                      <SkeletonLine width="1/2" height={4} className="mt-2" />
                    </SkeletonCard>
                  </div>
                </div>
              </div>
            </header>

            {/*
              Day 1 / Day 2 itinerary card skeletons — structural replacement
              for the old plain "Loading trip…" spinner.
            */}
            <div className="space-y-8">
              <DaySection dayNumber={1} />
              <DaySection dayNumber={2} />
            </div>
          </main>
        </div>
      </div>
    </div>
  );
}
