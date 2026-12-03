import { BrandWordmark } from './brand-wordmark';

/**
 * Minimal brand header: wordmark on the left, one primary action on the right.
 * Generous horizontal padding keeps the logo clear of the viewport edges.
 */
export function TopNavbar() {
  return (
    <header className="border-b border-marga-line bg-marga-canvas">
      <nav
        aria-label="Primary"
        className="mx-auto flex w-full max-w-6xl items-center justify-between gap-6 px-8 py-5"
      >
        <a href="/travel-marga" className="inline-flex rounded-xl px-2 py-2 focus-visible:outline-marga-teal">
          <BrandWordmark />
        </a>
        <button
          type="button"
          className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-marga-coral px-5 py-3 text-sm font-semibold text-white transition-colors duration-200 hover:bg-marga-coral-dark active:translate-y-px focus-visible:outline-marga-teal"
        >
          Plan New Route
        </button>
      </nav>
    </header>
  );
}
