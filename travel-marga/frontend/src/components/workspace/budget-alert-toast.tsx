export function BudgetAlertToast({ tripId }: { tripId?: string }) {
  return (
    <div className="fixed bottom-6 left-6 z-[60] bg-amber-900/90 text-white px-4 py-3 rounded-xl shadow-card max-w-sm hidden">
      <div className="flex items-center gap-2">
        <span className="text-amber-400">⚠</span>
        <span className="text-sm font-medium">Budget alert for trip {tripId || '—'}</span>
      </div>
      <p className="text-xs text-amber-200 mt-1">Spending is approaching the trip budget threshold.</p>
    </div>
  );
}




