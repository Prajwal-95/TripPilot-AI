export function SmartPackingModal({
  tripId,
  isOpen,
  onClose,
}: {
  tripId?: string;
  isOpen: boolean;
  onClose: () => void;
}) {
  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-ink-900/30"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Smart Packing Recommendations"
    >
      <div
        className="relative w-full max-w-md bg-white border border-borderSoft rounded-xl p-6 shadow-card m-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-ink-900">AI Packing Recommendations</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-ink-500 hover:text-terracotta-600 rounded-md hover:bg-sand-100"
            aria-label="Close packing modal"
          >
            ✓
          </button>
        </div>
        <p className="text-ink-600 text-sm mb-4">Trip ID: {tripId || '—'}</p>
        <ul className="space-y-2 text-sm text-ink-600">
          <li className="flex items-center gap-2">
            <span className="text-terracotta-500">✓</span> Comfortable walking shoes
          </li>
          <li className="flex items-center gap-2">
            <span className="text-terracotta-500">✓</span> Travel adapter &amp; power bank
          </li>
          <li className="flex items-center gap-2">
            <span className="text-terracotta-500">✓</span> Reusable water bottle
          </li>
          <li className="flex items-center gap-2">
            <span className="text-terracotta-500">✓</span> Daypack &amp; rain jacket
          </li>
        </ul>
        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="bg-terracotta-500 text-white px-4 py-2 rounded-xl font-medium hover:bg-terracotta-600"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}





