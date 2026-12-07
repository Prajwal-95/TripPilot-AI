import { Skeleton, SkeletonAvatar, SkeletonCard, SkeletonImage, SkeletonLine } from '@/components/ui/skeleton';

/**
 * Contact Us loading screen.
 *
 * Mirrors the real editorial layout: full-bleed hero banner skeleton plus a
 * 2-column contact split skeleton (contact detail cards + message form card)
 * so /contact holds its shape while loading.
 */
function ContactCard() {
  return (
    <SkeletonCard className="p-4 flex items-start gap-3">
      <SkeletonAvatar width={9} height={9} className="shrink-0" />
      <div className="min-w-0">
        <SkeletonLine width="1/2" height={4} className="mb-1" />
        <SkeletonLine width="3/4" height={4} />
      </div>
    </SkeletonCard>
  );
}

export default function ContactLoading() {
  return (
    <div className="min-h-screen bg-white text-neutral-950 flex flex-col">
      {/* Full-bleed editorial hero banner skeleton */}
      <section className="relative isolate overflow-hidden">
        <SkeletonImage height={86} className="w-full" />
        <div className="relative mx-auto flex min-h-[22rem] w-full max-w-4xl flex-col items-center justify-center px-6 py-20 text-center lg:min-h-[26rem]">
          <Skeleton className="h-8 w-40 shrink-0 radius-full" />
          <SkeletonLine width="1/3" height={7} className="mt-5" />
          <SkeletonLine width="1/2" height={4} className="mx-auto mt-4 max-w-2xl" />
        </div>
      </section>

      {/* 2-column contact info & form skeleton */}
      <section className="mx-auto grid max-w-7xl grid-cols-1 gap-10 px-6 py-14 lg:grid-cols-[1fr_1.4fr] lg:px-10">
        {/* Left column — contact details */}
        <div className="space-y-3">
          <SkeletonLine width="1/5" height={4} className="text-orange-600" />
          <SkeletonLine width="1/2" height={7} className="mt-3" />
          <SkeletonLine width="2/3" height={4} className="mt-3" />
          <div className="mt-6 space-y-3">
            {[1, 2, 3, 4].map((i) => (
              <ContactCard key={i} />
            ))}
          </div>
        </div>

        {/* Right column — form card */}
        <div className="rounded-2xl border border-neutral-200 bg-white shadow-sm p-6 sm:p-8">
          <SkeletonLine width="1/4" height={7} className="mb-2" />
          <SkeletonLine width="2/5" height={4} className="mt-1 mb-6" />
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-4">
              <SkeletonLine width="1/2" height={4} className="mb-1" />
              <Skeleton className="h-12 w-full rounded-xl" />
              <SkeletonLine width="1/2" height={4} className="mb-1 mt-2" />
              <Skeleton className="h-12 w-full rounded-xl" />
            </div>
            <div className="space-y-4">
              <SkeletonLine width="1/2" height={4} className="mb-1" />
              <Skeleton className="h-12 w-full rounded-xl" />
              <SkeletonLine width="1/2" height={4} className="mb-1 mt-2" />
              <Skeleton className="h-12 w-full rounded-xl" />
            </div>
          </div>
          <SkeletonLine width="1/2" height={4} className="mb-1 mt-6" />
          <Skeleton className="h-12 w-full rounded-xl" />
          <div className="mt-6 flex gap-3">
            <Skeleton className="h-11 w-48 shrink-0 radius-full" />
            <Skeleton className="h-11 w-48 shrink-0 radius-full" />
          </div>
        </div>
      </section>
    </div>
  );
}
