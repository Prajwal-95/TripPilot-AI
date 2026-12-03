'use client';

export function JournalTimeline({
  tripId,
  entries = [],
}: {
  tripId?: string;
  entries?: any[];
}) {
  const demo = (entries ?? []).length
    ? entries
    : [
        { id: '1', title: 'Day 1 Adventure', content_md: 'Started our journey...', day_number: 1 },
        { id: '2', title: 'Local Market Visit', content_md: 'Explored the night market and tried street food.', day_number: 2 },
      ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold text-ink-900">Trip Journal</h3>
        {tripId && <span className="text-xs text-ink-400">Trip {tripId}</span>}
      </div>
      {demo.map((e) => (
        <div key={e.id} className="border rounded-xl p-4 bg-white">
          <div className="flex items-center justify-between mb-1">
            <h4 className="font-medium text-ink-900">{e.title}</h4>
            {e.day_number && (
              <span className="text-xs text-ink-400">Day {e.day_number}</span>
            )}
          </div>
          <p className="text-sm text-ink-600 mt-1 line-clamp-2">{e.content_md}</p>
        </div>
      ))}
    </div>
  );
}



