export function ConflictBanner({
  conflicts = [],
  onAutoResolve,
}: {
  conflicts?: any[];
  onAutoResolve?: () => void;
}) {
  if ((conflicts ?? []).length === 0) return null;
  return (
    <div className="mb-4 p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-sm">
      <div className="flex items-center gap-2 mb-1">
        <span className="text-amber-500">⚠</span>
        <span className="font-medium">{(conflicts ?? []).length} scheduling conflict{s((conflicts ?? []).length)} detected</span>
      </div>
      {onAutoResolve && (
        <button
          onClick={onAutoResolve}
          className="mt-2 inline-flex items-center gap-1 text-xs underline underline-offset-4 hover:text-amber-700"
        >
          Auto-resolve conflicts
        </button>
      )}
    </div>
  );
}

function s(n: number) {
  return n === 1 ? '' : 's';
}


