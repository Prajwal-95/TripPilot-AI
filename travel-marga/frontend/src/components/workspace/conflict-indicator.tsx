export function ConflictIndicator({
  conflict,
}: {
  conflict?: any | null;
}) {
  if (!conflict) return null;
  return (
    <span
      className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-amber-100 border border-amber-300 text-amber-700 text-[10px] font-bold"
      title={conflict.reason || 'Scheduling conflict'}
    >
      !
    </span>
  );
}

