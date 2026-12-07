import { Skeleton, SkeletonCard, SkeletonImage, SkeletonLine } from '@/components/ui/skeleton';

/**
 * About Us loading screen.
 *
 * Mirrors the real editorial layout: full-bleed hero banner skeleton plus a
 * 2-column story split skeleton (image placeholder + title/body lines) so the
 * page holds its shape while /about loads.
 */
export default function AboutLoading() {
  return (
    <div className="min-h-screen bg-white text-neutral-950 flex flex-col">
      {/* Full-bleed editorial hero banner skeleton */}
      <section className="relative isolate overflow-hidden">
        <SkeletonImage height={86} className="w-full" />
        <div className="relative mx-auto flex min-h-[22rem] w-full max-w-4xl flex-col items-center justify-center px-6 py-20 text-center lg:min-h-[26rem]">
          <Skeleton className="h-8 w-32 shrink-0 radius-full" />
          <SkeletonLine width="1/3" height={7} className="mt-5" />
          <SkeletonLine width="1/2" height={4} className="mx-auto mt-4 max-w-2xl" />
        </div>
      </section>

      {/* 2-column story split skeleton */}
      <section className="mx-auto grid max-w-7xl grid-cols-1 items-center gap-10 px-6 py-14 lg:grid-cols-2 lg:px-10">
        <div className="overflow-hidden rounded-2xl shadow-sm">
          <Skeleton height={340} width="100%" className="rounded-2xl" />
        </div>
        <div className="space-y-5">
          <SkeletonLine width="1/5" height={4} className="text-orange-600" />
          <SkeletonLine width="1/2" height={7} className="mt-3" />
          {[1, 2, 3].map((i) => (
            <SkeletonLine key={i} width="5/6" height={4} className="mt-5" />
          ))}
        </div>
      </section>
    </div>
  );
}
