'use client';

interface OfflineGuideModalProps {
  tripId: string;
  open: boolean;
  onClose: () => void;
}

export function OfflineGuideModal({ tripId, open, onClose }: OfflineGuideModalProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Offline Pocket Guide"
      onClick={onClose}
    >
      <div className="fixed inset-0 bg-ink-900/60 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
      <div className="bg-white rounded-xl border border-ink-200 p-6 shadow-card w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-bold text-ink-900 flex items-center gap-2">
            <MapPin size={20} className="text-terracotta-500" /> Pocket Guide
          </h2>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-700">
            <X size={20} />
          </button>
        </div>

        <p className="text-sm text-ink-600 mb-6">
          Print-optimized cheat sheet for offline use. Shows hotel addresses in local script and emergency numbers.
        </p>

        <div className="bg-white rounded-xl p-5 border border-ink-100 mb-6 print-only-visible">
          <h3 className="text-sm font-bold text-ink-900 mb-2">Day 1 — Arrival &amp; Marina</h3>
          <div className="space-y-2 text-sm text-ink-700">
            <p><strong>Hotel:</strong> The Grand Residency, MG Road, Bandra West</p>
            <p><strong>Hotel (local script):</strong> द à¤—à¥à¤°à¥ˆà¤‚à¤á à¤°à¥‡à¤¸à¤¿à¤áेंसी, एमजी à¤°à¥‹à¤á, बांद्रा पश्चिम</p>
            <p><strong>Activity:</strong> Bandra-Worli Sea Link drive at dusk (17:30)</p>
            <p><strong>Dinner:</strong> Bombay Bar &amp; Kitchen, Juhu (20:00)</p>
          </div>
        </div>

        <div className="bg-white rounded-xl p-5 border border-ink-100 mb-6">
          <h3 className="text-sm font-bold text-ink-900 mb-2">Day 2 — Heritage &amp; Gateway</h3>
          <div className="space-y-2 text-sm text-ink-700">
            <p><strong>Activity:</strong> Gateway of India &amp; Colaba Causeway (09:00)</p>
            <p><strong>Activity:</strong> Elephanta Caves cruise (11:30)</p>
            <p><strong>Activity:</strong> Chhatrapati Shivaji Museum (16:00)</p>
          </div>
        </div>

        <div className="bg-terracotta-50 rounded-xl p-5 border border-terracotta-100 mb-6">
          <h3 className="text-sm font-bold text-terracotta-800 mb-2">Emergency Numbers</h3>
          <div className="space-y-2 text-sm text-terracotta-700">
            <p>🚨 General Emergency: <strong>112</strong></p>
            <p>👮 Police: <strong>100</strong></p>
            <p>🚑 Ambulance: <strong>108</strong></p>
            <p>🏥 Lilavati Hospital: <strong>+91-22-2666-1000</strong></p>
            <p>🏛️ Embassy: <strong>+91-11-3393-1000</strong></p>
          </div>
        </div>

        <div className="flex gap-3">
          <button
            onClick={() => window.print()}
            className="flex-1 py-3 rounded-xl font-bold bg-terracotta-500 text-white hover:bg-terracotta-600 transition-colors flex items-center justify-center gap-2"
          >
            <Printer size={18} /> Print Guide
          </button>
          <button onClick={onClose} className="flex-1 py-3 rounded-xl font-bold border border-ink-200 text-ink-700 hover:bg-sand-100 transition-colors">
            Close
          </button>
        </div>

        <style jsx>{`
          @media print {
            .print-only-visible { display: block !important; }
            header, nav, footer, button, .no-print { display: none !important; }
            body { background: white !important; }
          }
        `}</style>
      </div>
    </div>
  );
}

import { MapPin, X, Printer } from 'lucide-react';




