export function AuditFeedModal({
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
      className="fixed inset-0 z-[60] flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Activity Log"
    >
      <div
        className="fixed inset-0 bg-ink-900/40 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className="relative w-full max-w-2xl bg-white border border-borderSoft rounded-xl p-6 shadow-card m-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-bold text-ink-900">Activity Log</h3>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-ink-500 hover:text-terracotta-600 rounded-md hover:bg-sand-100"
            aria-label="Close activity log"
          >
            ✓
          </button>
        </div>
        <div className="text-ink-600 text-sm">
          <p className="mb-2">Trip ID: {tripId || '—'}</p>
          <div className="space-y-2 text-xs text-ink-500">
            <div className="flex justify-between border-b border-borderSoft pb-1">
              <span>Itinerary updated</span>
              <span>2h ago</span>
            </div>
            <div className="flex justify-between border-b border-borderSoft pb-1">
              <span>Member joined</span>
              <span>5h ago</span>
            </div>
            <div className="flex justify-between">
              <span>Budget exceeded</span>
              <span>1d ago</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}





