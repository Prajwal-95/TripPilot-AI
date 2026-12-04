'use client';

import React, { useCallback, useState } from 'react';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import type { GroupPreference, TripApplication } from '@/types/api';
import { useAuth } from '@/context/auth-context';
import { GroupPreferenceBadge } from '@/components/community/TripInviteCard';
import { X, Mail, UserPlus } from 'lucide-react';

interface ApplyToJoinDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tripId: string;
  groupPreference?: GroupPreference;
  onSuccess?: (application: TripApplication) => void;
}

export function ApplyToJoinDialog({
  open,
  onOpenChange,
  tripId,
  groupPreference,
  onSuccess,
}: ApplyToJoinDialogProps) {
  const { user } = useAuth();
  const [introMessage, setIntroMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = useCallback(async () => {
    setSubmitting(true);
    try {
      const application = await api.applyToTrip(tripId, introMessage);
      setSubmitting(false);
      onOpenChange(false);
      setIntroMessage('');
      onSuccess?.(application);
    } catch (err) {
      setSubmitting(false);
      alert(err instanceof Error ? err.message : 'Could not submit your application. Please try again.');
    }
  }, [tripId, introMessage, onOpenChange, onSuccess]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/30 backdrop-blur-sm p-4">
      <div
        className="bg-white rounded-xl shadow-xl w-full max-w-md p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby="apply-dialog-title"
      >
        <div className="flex items-center justify-between mb-4">
          <h2 id="apply-dialog-title" className="font-semibold text-ink-900 text-lg">
            <UserPlus size={20} className="mr-2 text-terracotta-600" /> Apply to Join
          </h2>
          <button onClick={() => onOpenChange(false)} className="text-ink-400 hover:text-ink-700 p-1">
            <X size={20} />
          </button>
        </div>

        <p className="text-sm text-ink-600 mb-4">
          Tell the host a little about yourself and why you'd like to join this trip. Your name and intro message will be shared with the trip host.
        </p>

        {groupPreference && groupPreference !== 'both' && (
          <div className="flex items-center gap-2 mb-4 px-3 py-2 rounded-lg border border-ink-100 bg-ink-50">
            <span className="text-xs text-ink-600">This trip is restricted to:</span>
            <GroupPreferenceBadge preference={groupPreference} />
          </div>
        )}

        <div className="space-y-3">
          <div className="space-y-2">
            <label className="text-sm font-medium text-ink-800 block">Introduction (optional)</label>
            <textarea
              value={introMessage}
              onChange={(e) => setIntroMessage(e.target.value)}
              placeholder="e.g. I'm an experienced trekker, comfortable with high-altitude travel..."
              rows={4}
              className="w-full px-3 py-2 text-sm text-ink-900 bg-white border border-ink-200 rounded-lg focus:ring-2 focus:ring-terracotta-500 focus:border-transparent outline-none"
              maxLength={1000}
            />
            <p className="text-[11px] text-ink-400">{introMessage.length}/1000</p>
          </div>
          <div className="text-xs text-ink-500">
            <Mail size={12} className="mr-1" /> You'll be notified once the host accepts or declines your application.
          </div>
        </div>

        <div className="mt-6 flex items-center gap-2">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button type="button" onClick={handleSubmit} disabled={submitting} className="flex-1">
            {submitting ? (
              <span className="flex items-center gap-1.5">
                Sending…
              </span>
            ) : (
              <span className="flex items-center gap-1.5">
                <Mail size={14} className="shrink-0" /> Send Application
              </span>
            )}
          </Button>
        </div>
      </div>
    </div>
  );
}
