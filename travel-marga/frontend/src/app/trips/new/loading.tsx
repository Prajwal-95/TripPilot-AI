import { Skeleton, SkeletonCard, SkeletonImage, SkeletonLine } from '@/components/ui/skeleton';

/**
 * Create Trip loading screen.
 *
 * Mirrors the real `max-w-7xl` two-column layout: a wide form skeleton on the
 * left (accent bar, heading, input rows, style chips, CTA bar) and a sticky
 * `Live Trip Preview` card skeleton on the right — so opening /trips/new never
 * shows a blank page or a collapsing form.
 */
export default function NewTripLoading() {
  return (
    <div className="min-h-screen bg-white text-neutral-950 flex flex-col">
      {/* Editorial top banner skeleton (padded clear of the sticky navbar) */}
      <section className="relative w-full overflow-hidden">
        <SkeletonImage height={38} className="w-full" />
        <div className="mx-auto w-full max-w-7xl px-6 lg:px-10 pt-8 pb-10">
          <SkeletonLine width="1/4" height={6} className="mb-3" />
          <SkeletonLine width="1/3" height={7} className="mb-2" />
          <SkeletonLine width="2/5" height={4} className="mt-2" />
        </div>
      </section>

      <div className="mx-auto w-full max-w-7xl flex-1 px-6 lg:px-10 py-8">
        <SkeletonLine width="1/8" height={4} className="mb-6" />

        <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_400px] lg:items-start">
          {/* ==================== LEFT: MAIN FORM ==================== */}
          <div className="overflow-hidden rounded-2xl border border-neutral-300 bg-white shadow-sm">
            <Skeleton className="h-1.5 w-full bg-gradient-to-r from-[#FF8832] to-[#059669]" />
            <div className="p-6 sm:p-8 space-y-6">
              <SkeletonLine width="1/3" height={7} className="mb-2" />
              <SkeletonLine width="2/5" height={4} className="mb-6 mt-1" />

              {/* Row 1: Title + Destination */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div>
                  <SkeletonLine width="1/3" height={4} className="mb-2" />
                  <Skeleton className="h-12 w-full rounded-xl" />
                </div>
                <div>
                  <SkeletonLine width="1/3" height={4} className="mb-2" />
                  <Skeleton className="h-12 w-full rounded-xl" />
                </div>
              </div>

              {/* Row 2: Start + End dates */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div>
                  <SkeletonLine width="1/3" height={4} className="mb-2" />
                  <Skeleton className="h-12 w-full rounded-xl" />
                </div>
                <div>
                  <SkeletonLine width="1/3" height={4} className="mb-2" />
                  <Skeleton className="h-12 w-full rounded-xl" />
                </div>
              </div>

              {/* Row 3: Travelers + Budget */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div>
                  <SkeletonLine width="1/4" height={4} className="mb-2" />
                  <Skeleton className="h-12 w-full rounded-xl" />
                </div>
                <div>
                  <SkeletonLine width="1/4" height={4} className="mb-2" />
                  <Skeleton className="h-12 w-full rounded-xl" />
                </div>
              </div>

              {/* Row 4: Max Places + Group Preference */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 5, 6].map((i) => (
                    <Skeleton key={i} className="h-9 w-12 shrink-0 radius-full" />
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3].map((i) => (
                    <Skeleton key={i} className="h-9 w-24 shrink-0 radius-full" />
                  ))}
                </div>
              </div>

              {/* Row 5: Travel Styles + Must-Include Locations */}
              <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
                <div className="flex flex-wrap gap-2">
                  {[1, 2, 3, 4, 5].map((i) => (
                    <Skeleton key={i} className="h-9 w-28 shrink-0 radius-full" />
                  ))}
                </div>
                <div className="space-y-3">
                  <div className="flex gap-2">
                    <Skeleton className="h-12 flex-1 rounded-xl" />
                    <Skeleton className="h-12 w-20 shrink-0" />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {[1, 2, 3].map((i) => (
                      <Skeleton key={i} className="h-8 w-24 shrink-0 radius-full" />
                    ))}
                  </div>
                </div>
              </div>

              {/* Action footer bar */}
              <div className="border-t border-neutral-200 pt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Skeleton className="h-11 w-28 shrink-0 radius-full" />
                <Skeleton className="h-11 w-48 shrink-0 radius-full" />
              </div>
            </div>
          </div>

          {/* ==================== RIGHT: LIVE TRIP PREVIEW (sticky) ==================== */}
          <aside className="space-y-4 lg:sticky lg:top-24">
            <SkeletonCard className="overflow-hidden">
              <div className="relative">
                <SkeletonImage height={24} className="w-full" />
              </div>
              <div className="p-5 space-y-3">
                <SkeletonLine width="1/2" height={6} className="mb-1" />
                <SkeletonLine width="1/3" height={4} className="mt-2" />
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 py-2.5">
                  <SkeletonLine width="1/3" height={4} />
                  <SkeletonLine width="1/4" height={5} className="mt-0.5" />
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Skeleton className="h-8 w-24 shrink-0 radius-full" />
                  <Skeleton className="h-8 w-24 shrink-0 radius-full" />
                  <Skeleton className="h-8 w-32 shrink-0 radius-full" />
                </div>
              </div>
            </SkeletonCard>

            <SkeletonCard className="p-5">
              <SkeletonLine width="1/4" height={4} className="mb-3" />
              {[1, 2, 3].map((i) => (
                <div key={i} className="flex items-start gap-2 mb-2.5">
                  <Skeleton className="h-1.5 w-1.5 shrink-0 rounded-full mt-1" />
                  <div className="min-w-0">
                    <SkeletonLine width="3/4" height={4} className="mb-1" />
                    <SkeletonLine width="1/2" height={3} />
                  </div>
                </div>
              ))}
            </SkeletonCard>
          </aside>
        </div>
      </div>
    </div>
  );
}
