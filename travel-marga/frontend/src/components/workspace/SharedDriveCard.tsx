'use client';

import React, { useState } from 'react';
import { FolderOpen, Copy, Check, ExternalLink, Pencil, X, Loader2, Image as ImageIcon } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import type { Trip } from '@/types/api';

interface SharedDriveCardProps {
  trip: Trip;
  currentUserId?: string;
  canEdit: boolean;
  onUpdated?: (trip: Trip) => void;
}

/**
 * Shared Google Drive photo album card.
 *
 * When linked: title + "Open & Upload Photos in Google Drive" + Copy Link, with
 * Edit / Remove for editors+. When empty: an inline form for editors+, or a
 * friendly read-only prompt for regular members.
 */
export function SharedDriveCard({ trip, currentUserId, canEdit, onUpdated }: SharedDriveCardProps) {
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState(trip.shared_drive_url ?? '');
  const [label, setLabel] = useState(trip.shared_drive_label ?? '');
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const linked = Boolean(trip.shared_drive_url);

  const save = async (nextUrl: string, nextLabel: string) => {
    setSaving(true);
    setError(null);
    try {
      const updated = await api.updateDriveAlbum(trip.id, {
        shared_drive_url: nextUrl.trim() || null,
        shared_drive_label: nextLabel.trim() || null,
      });
      onUpdated?.(updated);
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save album link');
    } finally {
      setSaving(false);
    }
  };

  const copy = async () => {
    if (!trip.shared_drive_url) return;
    try {
      await navigator.clipboard.writeText(trip.shared_drive_url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="mb-6 rounded-2xl border border-ink-200 bg-white shadow-sm overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-ink-100">
        <span className="flex items-center gap-2 min-w-0">
          <span className="p-1.5 rounded-xl bg-emerald-50 text-emerald-600 shrink-0">
            <ImageIcon size={18} />
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-ink-900 truncate">
              {trip.shared_drive_label || 'Shared Photo Album'}
            </span>
            <span className="block text-[11px] text-ink-400 truncate">
              Full-resolution trip photos in one shared Google Drive folder
            </span>
          </span>
        </span>
        {linked && canEdit && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setUrl(trip.shared_drive_url ?? '');
                setLabel(trip.shared_drive_label ?? '');
                setEditing((v) => !v);
              }}
              className="p-1.5 rounded-lg text-ink-400 hover:bg-sand-100"
              aria-label="Edit album"
            >
              <Pencil size={15} />
            </button>
            <button
              type="button"
              onClick={() => save('', '')}
              disabled={saving}
              className="p-1.5 rounded-lg text-ink-400 hover:text-terracotta-600 hover:bg-terracotta-50"
              aria-label="Remove album"
            >
              <X size={15} />
            </button>
          </div>
        )}
      </div>

      <div className="px-4 py-3">
        {editing ? (
          <div className="space-y-2">
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Album title (e.g. Goa Trip 2026)"
              className="w-full px-3 py-2 text-[13px] bg-white border border-ink-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
            />
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
              className="w-full px-3 py-2 text-[13px] bg-white border border-ink-200 rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none"
            />
            <p className="text-[11px] text-ink-400 break-words">
              Tip: set Google Drive sharing to <span className="font-semibold">“Anyone with the link can Edit/Upload”</span> so co-travelers can add photos.
            </p>
            {error && <p className="text-[11px] text-terracotta-600 break-words">{error}</p>}
            <div className="flex justify-end gap-1.5">
              <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={saving}>
                Cancel
              </Button>
              <Button size="sm" variant="secondary" isLoading={saving} onClick={() => save(url, label)}>
                <Check size={14} /> Save
              </Button>
            </div>
          </div>
        ) : linked ? (
          <div className="flex flex-col sm:flex-row sm:items-center gap-2">
            <a
              href={trip.shared_drive_url ?? '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 transition-colors"
            >
              <FolderOpen size={16} /> Open &amp; Upload Photos in Google Drive
              <ExternalLink size={13} className="shrink-0" />
            </a>
            <Button variant="outline" size="sm" onClick={copy} className="shrink-0">
              {copied ? (
                <span className="inline-flex items-center gap-1 text-emerald-600">
                  <Check size={14} /> Copied!
                </span>
              ) : (
                <span className="inline-flex items-center gap-1">
                  <Copy size={14} /> Copy Link
                </span>
              )}
            </Button>
          </div>
        ) : canEdit ? (
          <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
            <Pencil size={14} /> Link a Google Drive Album
          </Button>
        ) : (
          <p className="text-[12.5px] text-ink-400">
            Your host hasn’t linked a shared photo album yet. Check back soon to upload and view full-resolution trip photos.
          </p>
        )}
      </div>
    </div>
  );
}