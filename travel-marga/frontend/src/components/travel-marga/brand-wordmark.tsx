type BrandWordmarkProps = {
  /** Show the small Kannada subtitle beneath the wordmark. */
  subtitle?: boolean;
  /** Smaller sizing for compact headers such as the navbar. */
  compact?: boolean;
  className?: string;
};

/**
 * Travel Marga wordmark.
 *
 * "Travel" is charcoal navy, "Marga" is emerald teal, and a small coral pin
 * closes the route at the end of the word. The layout is intentionally quiet:
 * no icon tile, no background, just type with open tracking.
 */
export function BrandWordmark({
  subtitle = true,
  compact = false,
  className = '',
}: BrandWordmarkProps) {
  return (
    <span className={`inline-flex flex-col ${className}`}>
      <span
        className={`flex items-baseline whitespace-nowrap font-sans font-bold leading-none tracking-wide ${
          compact ? 'text-lg sm:text-xl' : 'text-[22px] sm:text-[24px]'
        }`}
      >
        <span className="text-marga-navy dark:text-slate-100">Travel</span>
        <span className="ml-[0.28em] text-marga-teal">Marga</span>
        <svg
          aria-hidden="true"
          viewBox="0 0 12 16"
          className={`ml-[3px] shrink-0 translate-y-[1px] self-center ${
            compact ? 'h-[13px] w-[9px]' : 'h-[15px] w-[11px]'
          }`}
          fill="none"
        >
          <path
            d="M6 0C2.69 0 0 2.69 0 6c0 4.2 6 10 6 10s6-5.8 6-10C12 2.69 9.31 0 6 0Z"
            fill="#E85D44"
          />
          <circle cx="6" cy="6" r="1.7" fill="#FFFFFF" />
        </svg>
      </span>
      {subtitle ? (
        <span
          className={`font-medium leading-none tracking-[0.3em] text-marga-muted ${
            compact ? 'mt-1 text-[8px]' : 'mt-2 text-[10px]'
          }`}
        >
          ಟ್ರಾವೆಲ್ ಮಾರ್ಗ
        </span>
      ) : null}
    </span>
  );
}
