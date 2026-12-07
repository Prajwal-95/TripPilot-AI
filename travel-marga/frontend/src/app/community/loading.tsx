import { Skeleton, SkeletonAvatar, SkeletonCard, SkeletonImage, SkeletonLine } from '@/components/ui/skeleton';

/**
 * World Chat loading screen.
 *
 * Mirrors the real community layout: editorial header banner skeleton, live
 * indicator + message header skeleton, then a stack of traveler message-bubble
 * skeletons (avatar + message bubble), finished with the composer bar skeleton
 * (textarea pill + post button).
 */
function MessageBubble() {
  return (
    <div className="flex gap-3 max-w-[75%]">
      <SkeletonAvatar width={10} height={10} className="shrink-0 mt-0.5" />
      <div className="min-w-0">
        <Skeleton className="h-10 w-full rounded-2xl" />
        <SkeletonLine width="3/5" height={3} className="mt-1" />
      </div>
    </div>
  );
}

export default function CommunityLoading() {
  return (
    <div className="min-h-screen bg-white text-ink-900 flex flex-col">
      {/* Editorial header banner skeleton */}
      <section className="relative w-full overflow-hidden">
        <SkeletonImage height={48} className="w-full" />
        <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <SkeletonLine width="1/2" height={7} className="mb-2" />
              <SkeletonLine width="1/3" height={4} className="mt-1" />
            </div>
            <Skeleton className="h-9 w-32 shrink-0 radius-full" />
          </div>
        </div>
      </section>

      <div className="max-w-3xl w-full mx-auto px-6 py-8 flex-1">
        {/* Live header skeleton */}
        <div className="mb-5 rounded-2xl border border-neutral-200 bg-neutral-50/50 px-5 py-4">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <SkeletonLine width="1/3" height={6} className="mb-1" />
              <SkeletonLine width="1/4" height={3} className="mt-1" />
            </div>
            <Skeleton className="h-8 w-20 shrink-0 radius-full" />
          </div>
        </div>

        {/* Live traveler message bubbles */}
        <div className="space-y-3 min-h-[70vh]">
          {[1, 2, 3, 4].map((i) => (
            <MessageBubble key={i} />
          ))}
        </div>

        {/* Composer bar skeleton */}
        <div className="mt-8 flex flex-col gap-3">
          <div className="flex items-end gap-2">
            <Skeleton className="h-14 flex-1 rounded-full border border-neutral-200 dark:border-neutral-700 bg-neutral-200/80 dark:bg-slate-800" />
            <Skeleton className="h-11 w-20 shrink-0 radius-full" />
          </div>
        </div>
      </div>
    </div>
  );
}
