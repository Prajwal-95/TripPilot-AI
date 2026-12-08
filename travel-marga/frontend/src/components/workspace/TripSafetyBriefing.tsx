'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldCheck,
  X,
  Loader2,
  RefreshCw,
  AlertTriangle,
  Sparkles,
  Bus,
  Wallet,
  Share2,
  Check,
  Info,
  ShieldAlert,
} from 'lucide-react';
import { api } from '@/lib/api-client';
import type {
  SafetyBriefingFocus,
  SafetyBriefingResponse,
  SafetyTip,
} from '@/types/api';

interface TripSafetyBriefingProps {
  tripId: string;
  open: boolean;
  onClose: () => void;
}

type FocusChoice = { key: 'auto' | SafetyBriefingFocus; label: string };

const FOCUS_OPTIONS: FocusChoice[] = [
  { key: 'auto', label: 'Auto (Trip Profile)' },
  { key: 'ladies_only', label: "Women's Safety" },
  { key: 'general', label: 'General & Scams' },
  { key: 'nightlife', label: 'Evening & Transit' },
];

function buildShareText(b: SafetyBriefingResponse): string {
  const lines: string[] = [
    `🛡️ Know Before You Go — ${b.destination}`,
    '',
  ];
  if (b.common_scams.length) {
    lines.push('⚠️ Common scams to avoid:');
    for (const s of b.common_scams.slice(0, 3)) {
      lines.push(`• ${s.title}${s.how_to_avoid ? ` — ${s.how_to_avoid}` : ''}`);
    }
    lines.push('');
  }
  if (b.cultural_etiquette.length) {
    lines.push('🙏 Cultural etiquette:');
    for (const t of b.cultural_etiquette.slice(0, 2)) {
      lines.push(`• ${t.title}${t.detail ? ` — ${t.detail}` : ''}`);
    }
    lines.push('');
  }
  if (b.transport_and_women_safety.length) {
    lines.push('🚌 Safe transit & personal security:');
    for (const t of b.transport_and_women_safety.slice(0, 2)) {
      lines.push(`• ${t.title}${t.detail ? ` — ${t.detail}` : ''}`);
    }
    lines.push('');
  }
  if (b.money_and_tipping.length) {
    lines.push('💳 Money & tipping:');
    for (const t of b.money_and_tipping.slice(0, 2)) {
      lines.push(`• ${t.title}${t.detail ? ` — ${t.detail}` : ''}`);
    }
  }
  return lines.join('\n').slice(0, 4500);
}

function TipCard({ tip, accent }: { tip: SafetyTip; accent: string }) {
  return (
    <div className={`rounded-xl border px-3 py-2.5 ${accent}`}>
      <p className="text-[13px] font-bold leading-snug break-words">{tip.title}</p>
      {tip.detail ? (
        <p className="mt-0.5 text-[12px] leading-relaxed opacity-90 break-words">{tip.detail}</p>
      ) : null}
    </div>
  );
}

/**
 * "Know Before You Go" — AI Local Scam, Etiquette & Safety Briefing drawer.
 *
 * Generates a tailored, destination-specific safety + cultural guide with four
 * scannable sections, a focus selector (auto / women's / general / evening),
 * a Refresh button, and a one-click "Share Summary to Group Chat" that posts the
 * key takeaways into the private trip chat. Responsive to 375px with no
 * horizontal overflow.
 */
export function TripSafetyBriefing({ tripId, open, onClose }: TripSafetyBriefingProps) {
  const [focus, setFocus] = useState<'auto' | SafetyBriefingFocus>('auto');
  const [loading, setLoading] = useState(false);
  const [briefing, setBriefing] = useState<SafetyBriefingResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [shared, setShared] = useState(false);

  const generate = useCallback(
    async (choice: 'auto' | SafetyBriefingFocus) => {
      setLoading(true);
      setError(null);
      try {
        const res = await api.generateSafetyBriefing(
          tripId,
          choice === 'auto' ? null : choice
        );
        setBriefing({
          ...(res as SafetyBriefingResponse),
          common_scams: Array.isArray(res?.common_scams) ? res.common_scams : [],
          cultural_etiquette: Array.isArray(res?.cultural_etiquette) ? res.cultural_etiquette : [],
          transport_and_women_safety: Array.isArray(res?.transport_and_women_safety) ? res.transport_and_women_safety : [],
          money_and_tipping: Array.isArray(res?.money_and_tipping) ? res.money_and_tipping : [],
        });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to generate safety guide');
      } finally {
        setLoading(false);
      }
    },
    [tripId]
  );

  // Auto-generate on first open.
  useEffect(() => {
    if (open && !briefing && !loading) {
      generate(focus);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!shared) return;
    const t = setTimeout(() => setShared(false), 2500);
    return () => clearTimeout(t);
  }, [shared]);

  if (!open) return null;

  const share = async () => {
    if (!briefing) return;
    setSharing(true);
    setError(null);
    try {
      await api.postTripGroupChatMessage(tripId, buildShareText(briefing));
      setShared(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to share to group chat');
    } finally {
      setSharing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[66] bg-ink-900/60 backdrop-blur-sm flex items-stretch sm:items-center justify-center">
      <div className="bg-sand-50 w-full sm:max-w-lg h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 px-4 py-3 bg-white border-b border-ink-100">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-ink-900 min-w-0">
            <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
            <span className="truncate">Safety &amp; Scam Guide</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close safety guide"
            className="p-1.5 rounded-lg text-ink-400 hover:bg-sand-100 shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Focus selector */}
          <div>
            <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5">
              Focus
            </p>
            <div className="flex flex-wrap gap-1.5">
              {FOCUS_OPTIONS.map((opt) => {
                const active = focus === opt.key;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => {
                      setFocus(opt.key);
                      generate(opt.key);
                    }}
                    className={`px-3 py-1.5 rounded-full border text-[12px] font-semibold transition-colors ${
                      active
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-ink-600 border-ink-200 hover:bg-sand-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Refresh */}
          <button
            type="button"
            onClick={() => generate(focus)}
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <RefreshCw size={16} />
            )}
            {loading ? 'Building your guide…' : briefing ? 'Refresh Guide' : 'Generate Guide'}
          </button>

          {error && <p className="text-[12px] text-[#C25E12] break-words">{error}</p>}

          {/* Loading placeholder */}
          {loading && !briefing && (
            <div className="flex items-center justify-center gap-2 py-8 text-ink-400 text-[13px]">
              <Loader2 size={16} className="animate-spin" /> Assembling your safety briefing…
            </div>
          )}

          {/* Sections */}
          {briefing && !loading && (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-400 min-w-0">
                  <Info size={12} className="shrink-0" />
                  <span className="truncate">
                    {briefing.destination}
                    {briefing.source === 'fallback' ? ' · offline guide' : ''}
                  </span>
                </span>
                {briefing.ladies_only_tailored && (
                  <span className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#EAF6EE] text-[#0E5529] border border-[#9FD3AF] text-[10.5px] font-bold">
                    <ShieldAlert size={11} /> Ladies-Only Group Tailored
                  </span>
                )}
              </div>

              {/* Common scams */}
              {briefing.common_scams.length > 0 && (
                <section>
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-amber-700 mb-1.5">
                    <AlertTriangle size={14} className="shrink-0" /> Common Scams &amp; How to Avoid Them
                  </p>
                  <div className="space-y-2">
                    {briefing.common_scams.map((s, i) => (
                      <div
                        key={i}
                        className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5"
                      >
                        <p className="text-[13px] font-bold text-amber-900 leading-snug break-words">
                          {s.title}
                        </p>
                        {s.how_it_works && (
                          <p className="mt-1 text-[12px] leading-relaxed text-amber-800 break-words">
                            <span className="font-semibold">The trick:</span> {s.how_it_works}
                          </p>
                        )}
                        {s.how_to_avoid && (
                          <p className="mt-0.5 text-[12px] leading-relaxed text-emerald-800 break-words">
                            <span className="font-semibold">How to stay safe:</span> {s.how_to_avoid}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Cultural etiquette */}
              {briefing.cultural_etiquette.length > 0 && (
                <section>
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-[#C25E12] mb-1.5">
                    <Sparkles size={14} className="shrink-0" /> Cultural Etiquette &amp; Dress Code
                  </p>
                  <div className="space-y-2">
                    {briefing.cultural_etiquette.map((t, i) => (
                      <TipCard
                        key={i}
                        tip={t}
                        accent="border-[#FFC99A] bg-[#FFF4EA] text-[#C25E12]"
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Transit & personal safety */}
              {briefing.transport_and_women_safety.length > 0 && (
                <section>
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-emerald-700 mb-1.5">
                    <Bus size={14} className="shrink-0" /> Safe Transit &amp; Personal Security
                  </p>
                  <div className="space-y-2">
                    {briefing.transport_and_women_safety.map((t, i) => (
                      <TipCard
                        key={i}
                        tip={t}
                        accent="border-emerald-200 bg-emerald-50 text-emerald-900"
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Money & tipping */}
              {briefing.money_and_tipping.length > 0 && (
                <section>
                  <p className="flex items-center gap-1.5 text-[12px] font-bold text-[#C25E12] mb-1.5">
                    <Wallet size={14} className="shrink-0" /> Money, Cash &amp; Tipping
                  </p>
                  <div className="space-y-2">
                    {briefing.money_and_tipping.map((t, i) => (
                      <TipCard
                        key={i}
                        tip={t}
                        accent="border-[#FFC99A] bg-[#FFF4EA] text-[#C25E12]"
                      />
                    ))}
                  </div>
                </section>
              )}

              {/* Share to group chat */}
              <button
                type="button"
                onClick={share}
                disabled={sharing}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-ink-900 text-white text-sm font-bold hover:bg-ink-800 disabled:opacity-60"
              >
                {sharing ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : shared ? (
                  <Check size={16} className="text-emerald-400" />
                ) : (
                  <Share2 size={16} />
                )}
                {sharing ? 'Sharing…' : shared ? 'Shared to Group Chat!' : 'Share Summary to Group Chat'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}