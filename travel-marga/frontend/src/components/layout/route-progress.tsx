'use client';

import { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';

/**
 * Top route-progress indicator.
 *
 * Paints a 3px `#FF8832` → `#059669` gradient bar pinned to the very top of the
 * viewport (`fixed top-0 left-0 right-0 h-[3px] z-50`) the instant an internal
 * navigation starts (`usePathname()` changes). It slides in to 90%, completes to
 * 100%, then slides back out — so clicking any Navbar link gives immediate
 * tactile feedback and the transition never feels like a blank jump.
 *
 * The bar is always in the DOM (it simply translates off-screen when idle) so it
 * never causes layout shift, and it honors `prefers-reduced-motion` via globals.css.
 */
export function RouteProgress() {
  const pathname = usePathname();
  const [width, setWidth] = useState(0);
  const rafRef = useRef<number | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    if (rafRef.current) cancelAnimationFrame(rafRef.current);

    // Navigation started: slide the bar in from the left edge.
    setWidth(0);

    const start = performance.now();
    const duration = 240;

    const step = (now: number) => {
      const p = Math.min((now - start) / duration, 1);
      const ease = 1 - Math.pow(1 - p, 3); // ease-out
      setWidth(Math.round(ease * 90));
      if (p < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        // Complete to 100%, hold a beat, then slide back out of view.
        timerRef.current = setTimeout(() => {
          setWidth(100);
          timerRef.current = setTimeout(() => setWidth(0), 300);
        }, 400);
      }
    };

    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [pathname]);

  // translateX(-100%) = fully hidden (idle); translateX(0%) = fully visible.
  return (
    <div
      className="fixed top-0 left-0 right-0 h-[3px] z-50 overflow-hidden route-progress"
      aria-label="Route transition progress"
    >
      <div
        className="route-progress-bar h-full w-full bg-gradient-to-r from-[#FF8832] via-[#FF8832] to-[#059669]"
        style={{ transform: `translateX(${width - 100}%)` }}
      />
    </div>
  );
}
