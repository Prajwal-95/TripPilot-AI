'use client';

import { MOCK_SAFETY_CONTACT } from '@/lib/mock-data';
import { MedicineFinder } from '@/components/workspace/medicine-finder';
import { JetlagPlanner } from '@/components/workspace/jetlag-planner';
import { useState } from 'react';
import {
  ShieldAlert,
  X,
  Phone,
  Ambulance,
  Building2,
  AlertCircle,
} from 'lucide-react';

interface SafetyDrawerProps {
  tripId: string;
  open: boolean;
  onClose: () => void;
}

type SafetyTab = 'sos' | 'medicine' | 'jetlag';

const TRANSLATIONS: { allergen: string; local: string; phrase: string }[] = [
  { allergen: 'Peanuts', local: 'मूँगफली', phrase: 'I am allergic to peanuts' },
  { allergen: 'Dairy', local: 'à¤áेयरी', phrase: 'I am allergic to dairy' },
  { allergen: 'Shellfish', local: 'शेलफिश', phrase: 'I am allergic to shellfish' },
];

export function SafetyDrawer({ tripId, open, onClose }: SafetyDrawerProps) {
  if (!open) return null;

  const dial = (number: string) => {
    if (typeof window !== 'undefined') {
      window.location.href = `tel:${number}`;
    }
  };

  const sosMessage = `🚨 EMERGENCY: I need help. My location: https://maps.google.com/?q=current+location. Please contact emergency services or my emergency contacts.`;

  const [tab, setTab] = useState<SafetyTab>('sos');

  return (
    <div
      className="fixed inset-0 z-50 flex"
      role="dialog"
      aria-modal="true"
      aria-label="Safety Shield"
      onClick={onClose}
    >
      <div className="fixed inset-0 bg-ink-900/40 backdrop-blur-sm" onClick={(e) => e.stopPropagation()} />
      <div className="absolute right-0 top-0 bottom-0 w-full max-w-md bg-white border-l border-ink-200 shadow-card transform translate-x-full transition-transform duration-300" style={{ transform: 'translateX(0)' }}>
        <div className="p-6 border-b border-ink-100 flex items-center justify-between">
          <div className="flex flex-col">
            <h2 className="text-lg font-bold text-ink-900 flex items-center gap-2">
              <ShieldAlert size={20} className="text-terracotta-500" /> Safety Shield
            </h2>
            <div className="flex gap-1 mt-1">
              <button
                onClick={() => setTab('sos')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  tab === 'sos' ? 'bg-terracotta-100 text-terracotta-800' : 'text-ink-500 hover:bg-sand-100'
                }`}
              >
                Emergency SOS
              </button>
              <button
                onClick={() => setTab('medicine')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  tab === 'medicine' ? 'bg-forest-50 text-forest-600' : 'text-ink-500 hover:bg-sand-100'
                }`}
              >
                Medicine Finder
              </button>
              <button
                onClick={() => setTab('jetlag')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors ${
                  tab === 'jetlag' ? 'bg-forest-50 text-forest-600' : 'text-ink-500 hover:bg-sand-100'
                }`}
              >
                JetLag Planner
              </button>
            </div>
          </div>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-700">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          {tab === 'sos' && (
            <>
              {/* Emergency Dialers */}
              <div className="space-y-3">
                <h3 className="text-xs uppercase tracking-wider text-ink-400 font-semibold">Emergency Dialers</h3>
                <div className="space-y-2">
                  <button
                    onClick={() => dial(MOCK_SAFETY_CONTACT.localPolicePhone)}
                    className="flex items-center justify-between p-3 rounded-xl border border-ink-200 bg-terracotta-50 hover:bg-terracotta-50 transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <Phone size={18} className="text-terracotta-600" />
                      <span className="text-sm font-medium text-ink-900">Tourist Police</span>
                    </div>
                    <span className="text-xs font-mono text-terracotta-600 font-bold">{MOCK_SAFETY_CONTACT.localPolicePhone}</span>
                  </button>
                  <button
                    onClick={() => dial(MOCK_SAFETY_CONTACT.hospitalPhone)}
                    className="flex items-center justify-between p-3 rounded-xl border border-ink-200 bg-terracotta-50 hover:bg-terracotta-100 transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <Ambulance size={18} className="text-terracotta-600" />
                      <span className="text-sm font-medium text-ink-900">{MOCK_SAFETY_CONTACT.nearestHospital}</span>
                    </div>
                    <span className="text-xs font-mono text-terracotta-600 font-bold">{MOCK_SAFETY_CONTACT.hospitalPhone}</span>
                  </button>
                  <button
                    onClick={() => dial(MOCK_SAFETY_CONTACT.embassyPhone)}
                    className="flex items-center justify-between p-3 rounded-xl border border-ink-200 bg-forest-50 hover:bg-forest-50 transition-colors group"
                  >
                    <div className="flex items-center gap-3">
                      <Building2 size={18} className="text-forest-600" />
                      <span className="text-sm font-medium text-ink-900">Embassy</span>
                    </div>
                    <span className="text-xs font-mono text-forest-600 font-bold">{MOCK_SAFETY_CONTACT.embassyPhone}</span>
                  </button>
                </div>
              </div>

              {/* SOS Broadcast */}
              <div className="border border-terracotta-200 rounded-xl p-4 bg-terracotta-50">
                <h3 className="text-xs font-bold text-terracotta-800 uppercase mb-3">I Need Help</h3>
                <p className="text-sm text-terracotta-700 mb-3">
                  Generates an SOS message with GPS coordinates ready to send to emergency contacts.
                </p>
                <button
                  className="w-full py-3 rounded-xl border border-terracotta-200 bg-terracotta-100 text-terracotta-800 font-bold hover:bg-terracotta-200 transition-colors flex items-center justify-center gap-2"
                  onClick={() => {
                    if (typeof navigator.clipboard !== 'undefined') {
                      navigator.clipboard.writeText(sosMessage);
                    }
                  }}
                >
                  <AlertCircle size={18} /> Copy SOS Message
                </button>
                <p className="text-[10px] text-terracotta-500 mt-2">
                  Message copied to clipboard: "{sosMessage}"
                </p>
              </div>

              {/* Medical Translation Cards */}
              <div className="space-y-3">
                <h3 className="text-xs uppercase tracking-wider text-ink-400 font-semibold">Allergy Translation Cards</h3>
                <div className="space-y-2">
                  {TRANSLATIONS.map((t) => (
                    <div key={t.allergen} className="flex items-center justify-between p-2 rounded border border-ink-100 bg-white text-sm">
                      <span className="text-ink-700">{t.allergen}</span>
                      <span className="text-terracotta-600 font-mono">{t.local}</span>
                      <span className="text-[10px] text-ink-400">{t.phrase}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {tab === 'medicine' && (
            <MedicineFinder onClose={onClose} />
          )}

          {tab === 'jetlag' && (
            <JetlagPlanner />
          )}
        </div>
      </div>
    </div>
  );
}



