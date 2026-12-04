'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Avatar } from '@/components/ui/avatar';
import { api } from '@/lib/api-client';
import type { TripApplication } from '@/types/api';
import { useAuth } from '@/context/auth-context';
import { Clock, CheckCircle2, X, Loader2, Mail } from 'lucide-react';

interface HostReviewPanelProps {
  tripId: string;
  onApplicationChange?: () => void;
}

export function HostReviewPanel({ tripId, onApplicationChange }: HostReviewPanelProps) {
  const { user } = useAuth();
  const [applications, setApplications] = useState<TripApplication[]>([]);
  const [loading, setLoading] = useState(false);
  const [actingOn, setActingOn] = useState<string | null>(null); // application id being acted on

  const loadApplications = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      const apps = await api.getTripApplications(tripId);
      setApplications(apps);
    } catch (err) {
      console.error('Failed to load applications', err);
      alert('Failed to load applications.');
    } finally {
      setLoading(false);
    }
  }, [tripId, user]);

  useEffect(() => {
    loadApplications();
  }, [loadApplications]);

  const handleAct = useCallback(
    async (application: TripApplication, status: 'accepted' | 'declined') => {
      setActingOn(application.id);
      try {
        const updated = await api.actOnTripApplication(tripId, application.id, status);
        setApplications((prev) =>
          prev.map((a) => (a.id === application.id ? { ...a, status: updated.status } : a))
        );
        onApplicationChange?.();
        if (status === 'accepted') {
          alert(`${updated.applicant_name} has been accepted to the trip!`);
        } else {
          alert(`${updated.applicant_name} has been declined.`);
        }
      } catch (err) {
        alert(err instanceof Error ? err.message : 'Failed to update application.');
      } finally {
        setActingOn(null);
      }
    },
    [tripId, onApplicationChange]
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-4">
        <Loader2 className="w-5 h-5 animate-spin text-terracotta-500" />
      </div>
    );
  }

  const pending = applications.filter((a) => a.status === 'pending');
  const decided = applications.filter((a) => a.status !== 'pending');

  return (
    <div className="glass-card border border-ink-200 rounded-xl p-5">
      <div className="flex items-center justify-between mb-4">
        <div>
          <h3 className="font-semibold text-ink-900 text-lg flex items-center gap-2">
            <Mail size={16} className="text-terracotta-600" /> Trip Applications
          </h3>
          <p className="text-sm text-ink-500">
            {pending.length} pending {pending.length === 1 ? 'application' : 'applications'}
          </p>
        </div>
        {pending.length > 0 && (
          <Badge variant="terracotta" size="sm">
            {pending.length} pending
          </Badge>
        )}
      </div>

      {applications.length === 0 ? (
        <div className="text-center py-6 text-ink-500">
          No applications yet. When travelers apply to your trip, they'll appear here.
        </div>
      ) : (
        <div className="space-y-3">
          {pending.map((app) => (
            <div
              key={app.id}
              className="flex items-center gap-3 p-3 rounded-lg border border-ink-100 bg-ink-50"
            >
              <Avatar name={app.applicant_name} size="sm" className="shrink-0" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-sm font-semibold text-ink-900">{app.applicant_name}</span>
                  <Badge variant="amber" size="sm">
                    <Clock size={12} className="shrink-0" /> Pending
                  </Badge>
                </div>
                {app.intro_message && (
                  <p className="text-sm text-ink-600 line-clamp-2">{app.intro_message}</p>
                )}
                <p className="text-[11px] text-ink-400">
                  {app.applicant_email} • {new Date(app.created_at).toLocaleDateString()}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleAct(app, 'accepted')}
                  disabled={actingOn === app.id}
                  className="flex-shrink-0"
                >
                  {actingOn === app.id ? (
                    <span className="flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" /> Accept
                    </span>
                  ) : (
                    <span className="flex items-center gap-1">
                      <CheckCircle2 size={14} className="shrink-0" /> Accept
                    </span>
                  )}
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleAct(app, 'declined')}
                  disabled={actingOn === app.id}
                  className="flex-shrink-0 text-terracotta-600 hover:bg-terracotta-50"
                >
                  {actingOn === app.id ? (
                    <span className="flex items-center gap-1">
                      <Loader2 className="w-3 h-3 animate-spin" />
                    </span>
                  ) : (
                    <span className="flex items-center gap-1">
                      <X size={14} className="shrink-0" /> Decline
                    </span>
                  )}
                </Button>
              </div>
            </div>
          ))}
          {decided.map((app) => (
            <div
              key={app.id}
              className="flex items-center justify-between p-3 rounded-lg border border-ink-100 bg-white/50 text-sm"
            >
              <div className="flex items-center gap-3">
                <Avatar name={app.applicant_name} size="sm" className="shrink-0" />
                <span className="font-medium text-ink-900">{app.applicant_name}</span>
              </div>
              <Badge
                variant={app.status === 'accepted' ? 'forest' : 'neutral'}
                size="sm"
              >
                {app.status === 'accepted' ? (
                  <span className="flex items-center gap-1">
                    <CheckCircle2 size={12} className="shrink-0" /> Accepted
                  </span>
                ) : (
                  <span className="flex items-center gap-1">
                    <X size={12} className="shrink-0" /> Declined
                  </span>
                )}
              </Badge>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
