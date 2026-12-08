'use client';

import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Share2,
  X,
  Loader2,
  Copy,
  Check,
  RefreshCw,
  Instagram,
  MessageCircle,
  FileText,
  Wand2,
} from 'lucide-react';
import { api } from '@/lib/api-client';
import type {
  StoryFormat,
  StoryTone,
  StoryGenerateResponse,
} from '@/types/api';

interface TripStoryGeneratorProps {
  tripId: string;
  hasDriveLink?: boolean;
  open: boolean;
  onClose: () => void;
}

const FORMATS: { key: StoryFormat; label: string; Icon: React.ComponentType<{ size?: number }> }[] = [
  { key: 'instagram', label: 'Instagram Carousel', Icon: Instagram },
  { key: 'whatsapp', label: 'WhatsApp Group Recap', Icon: MessageCircle },
  { key: 'blog', label: 'Travel Blog Story', Icon: FileText },
];

const TONES: { key: StoryTone; label: string }[] = [
  { key: 'adventurous', label: 'Adventurous' },
  { key: 'aesthetic', label: 'Aesthetic' },
  { key: 'funny', label: 'Funny & Casual' },
  { key: 'heartfelt', label: 'Heartfelt' },
];

const IG_LIMIT = 2200;

/**
 * AI Trip Story & Social Caption Generator drawer.
 *
 * Turns the trip itinerary, co-travelers, notes, and shared Drive album into a
 * ready-to-copy recap (Instagram / WhatsApp / Blog) in a chosen tone. Output is
 * editable, copyable (with Instagram's 2,200-char indicator), and shareable to
 * WhatsApp via a deep link. Responsive to 375px with no horizontal overflow.
 */
export function TripStoryGenerator({
  tripId,
  hasDriveLink = false,
  open,
  onClose,
}: TripStoryGeneratorProps) {
  const [format, setFormat] = useState<StoryFormat>('instagram');
  const [tone, setTone] = useState<StoryTone>('adventurous');
  const [includeDrive, setIncludeDrive] = useState(hasDriveLink);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<StoryGenerateResponse | null>(null);
  const [content, setContent] = useState('');
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Default the drive toggle on when an album link exists.
  useEffect(() => {
    if (open) setIncludeDrive(hasDriveLink);
  }, [open, hasDriveLink]);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  if (!open) return null;

  const generate = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.generateTripStory(tripId, {
        format,
        tone,
        include_drive_link: includeDrive,
      });
      setResult(res);
      setContent(res.content);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate recap');
    } finally {
      setLoading(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
    } catch {
      /* clipboard may be blocked; ignore */
    }
  };

  const charCount = content.length;
  const wordCount = content.trim() ? content.trim().split(/\s+/).length : 0;
  const overLimit = format === 'instagram' && charCount > IG_LIMIT;
  const waShare = `https://wa.me/?text=${encodeURIComponent(content)}`;

  return (
    <div className="fixed inset-0 z-[65] bg-ink-900/60 backdrop-blur-sm flex items-stretch sm:items-center justify-center">
      <div className="bg-sand-50 w-full sm:max-w-lg h-full sm:h-auto sm:max-h-[92vh] sm:rounded-2xl overflow-y-auto shadow-2xl flex flex-col">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-4 py-3 bg-white border-b border-ink-100">
          <span className="inline-flex items-center gap-2 text-sm font-bold text-ink-900 min-w-0">
            <Sparkles size={16} className="text-terracotta-500 shrink-0" />
            <span className="truncate">Trip Story &amp; Captions</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close story generator"
            className="p-1.5 rounded-lg text-ink-400 hover:bg-sand-100 shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Format selector */}
          <div>
            <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5">Format</p>
            <div className="flex flex-col gap-1.5">
              {FORMATS.map(({ key, label, Icon }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setFormat(key)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl border text-[13px] font-semibold text-left transition-colors ${
                    format === key
                      ? 'bg-terracotta-600 text-white border-terracotta-600'
                      : 'bg-white text-ink-600 border-ink-200 hover:bg-sand-100'
                  }`}
                >
                  <Icon size={15} /> {label}
                </button>
              ))}
            </div>
          </div>

          {/* Tone selector */}
          <div>
            <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400 mb-1.5">Tone</p>
            <div className="flex flex-wrap gap-1.5">
              {TONES.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTone(key)}
                  className={`px-3 py-1.5 rounded-full border text-[12px] font-semibold transition-colors ${
                    tone === key
                      ? 'bg-ink-900 text-white border-ink-900'
                      : 'bg-white text-ink-600 border-ink-200 hover:bg-sand-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Drive toggle */}
          {hasDriveLink && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-ink-200 bg-white px-3 py-2.5">
              <span className="text-[12.5px] font-medium text-ink-700 min-w-0">
                Include Shared Google Drive Album Link
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={includeDrive}
                onClick={() => setIncludeDrive((v) => !v)}
                className={`shrink-0 relative w-11 h-6 rounded-full transition-colors ${includeDrive ? 'bg-emerald-500' : 'bg-ink-300'}`}
              >
                <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white transition-transform ${includeDrive ? 'translate-x-5' : ''}`} />
              </button>
            </div>
          )}

          {/* Generate / Regenerate */}
          <button
            type="button"
            onClick={generate}
            disabled={loading}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-terracotta-600 text-white text-sm font-bold hover:bg-terracotta-700 disabled:opacity-60"
          >
            {loading ? (
              <Loader2 size={16} className="animate-spin" />
            ) : result ? (
              <RefreshCw size={16} />
            ) : (
              <Wand2 size={16} />
            )}
            {loading ? 'Generating…' : result ? 'Regenerate' : 'Generate Recap'}
          </button>

          {error && (
            <p className="text-[12px] text-[#C25E12] break-words">{error}</p>
          )}

          {/* Output */}
          {result && !loading && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[11px] uppercase tracking-wider font-semibold text-ink-400">
                  Your {FORMATS.find((f) => f.key === result.format)?.label ?? 'Recap'}
                </p>
                <span className="text-[11px] text-ink-400 tabular-nums shrink-0">
                  {wordCount} words
                </span>
              </div>
              <textarea
                value={content}
                onChange={(e) => setContent(e.target.value)}
                rows={12}
                className="w-full px-3 py-2.5 text-[13px] leading-relaxed bg-white border border-ink-200 rounded-xl focus:ring-2 focus:ring-terracotta-500 outline-none resize-y break-words"
              />

              {/* Char / word counter */}
              <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
                <span className="text-ink-400">{wordCount} words</span>
                {format === 'instagram' ? (
                  <span className={overLimit ? 'text-[#C25E12] font-semibold' : 'text-ink-400'}>
                    {charCount.toLocaleString()} / {IG_LIMIT.toLocaleString()} chars
                    {overLimit ? ' — over limit' : ''}
                  </span>
                ) : (
                  <span className="text-ink-400">{charCount.toLocaleString()} chars</span>
                )}
              </div>

              {/* Actions */}
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  onClick={copy}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-ink-900 text-white text-sm font-semibold hover:bg-ink-800"
                >
                  {copied ? <Check size={15} className="text-emerald-400" /> : <Copy size={15} />}
                  {copied ? 'Copied!' : 'Copy to Clipboard'}
                </button>
                <a
                  href={waShare}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
                >
                  <Share2 size={15} /> Share on WhatsApp
                </a>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}