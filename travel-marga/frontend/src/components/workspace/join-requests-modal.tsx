'use client';

import React, { useState } from 'react';
import type { JoinRequest, TravelerProfile } from '@/types/social';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { ShieldCheck, Star, MessageSquare, X, Check, Loader2, UserCheck, UserX } from 'lucide-react';

const REJECTION_PRESETS = [
  'Thanks for your interest, but the group is full.',
  'We\'re looking for travelers with different dates.',
  'The trip requires verified travelers only at this time.',
  'Not a match for this trip\'s travel style.',
  'Custom reason...',
];

const LANGUAGE_NAMES: Record<string, string> = {
  en: 'English',
  hi: 'हिन्दी',
  es: 'Español',
  ja: '日本語',
  fr: 'Français',
  de: 'Deutsch',
  zh: '中文',
  pt: 'Português',
  ar: 'العربية',
  ru: 'Русский',
};

const VERIFICATION_BADGES: Record<string, { label: string; icon: React.ReactNode; color: 'neutral' | 'forest' | 'terracotta' }> = {
  unverified: { label: 'Unverified', icon: <span className="text-ink-400">✓</span>, color: 'neutral' },
  pending: { label: 'Verification Pending', icon: <span className="text-amber-500">⏳</span>, color: 'forest' },
  verified_id: { label: 'Verified ID', icon: <ShieldCheck size={11} className="text-terracotta-500" />, color: 'terracotta' },
  super_host: { label: 'Super Host', icon: <Star size={11} className="text-amber-500" />, color: 'forest' },
};

interface JoinRequestsModalProps {
  isOpen: boolean;
  onClose: () => void;
  requests: JoinRequest[];
  onAccept: (requestId: string) => Promise<void>;
  onDecline: (requestId: string, reason: string) => Promise<void>;
  userRole?: string;
}

export const JoinRequestsModal: React.FC<JoinRequestsModalProps> = ({
  isOpen,
  onClose,
  requests,
  onAccept,
  onDecline,
  userRole = 'owner',
}) => {
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState('');
  const [showCustomReason, setShowCustomReason] = useState(false);
  const [selectedRequest, setSelectedRequest] = useState<JoinRequest | null>(null);

  if (!isOpen) return null;

  const handleAccept = async (requestId: string) => {
    setPendingAction(requestId);
    try {
      await onAccept(requestId);
    } finally {
      setPendingAction(null);
    }
  };

  const handleDeclineOpen = (request: JoinRequest) => {
    setSelectedRequest(request);
    setDeclineReason(REJECTION_PRESETS[0]);
    setShowCustomReason(false);
  };

  const handleDeclineConfirm = async () => {
    if (!selectedRequest) return;
    setPendingAction(selectedRequest.id);
    try {
      await onDecline(selectedRequest.id, declineReason);
      setSelectedRequest(null);
    } finally {
      setPendingAction(null);
    }
  };

  const isActionPending = (requestId: string) => pendingAction === requestId;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/30 backdrop-blur-sm p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-6 py-4 border-b border-ink-200">
          <div className="flex items-center gap-3">
            <MessageSquare size={20} className="text-terracotta-500" />
            <div>
              <h2 className="font-editorial text-lg font-bold text-ink-900">Join Requests</h2>
              <p className="text-sm text-ink-500">{(requests ?? []).length} pending application{(requests ?? []).length !== 1 ? 's' : ''}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-ink-400 hover:text-ink-700 p-1">
            <X size={20} />
          </button>
        </div>

        {(requests ?? []).length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center px-6 py-12 text-center">
            <MessageSquare size={48} className="text-ink-300 mb-4" />
            <h3 className="font-editorial text-lg font-semibold text-ink-900 mb-1">No pending requests</h3>
            <p className="text-ink-500">All caught up! New applications will appear here.</p>
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {requests.map((req) => (
              <div key={req.id} className="bg-white border border-ink-200 rounded-xl p-4 shadow-sm">
                <div className="flex gap-4">
                  <Avatar name={req.applicant.name} src={req.applicant.avatar} size="lg" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h3 className="font-semibold text-ink-900">{req.applicant.name}</h3>
                        <Badge variant={VERIFICATION_BADGES[req.applicant.verification].color} size="sm" className="flex items-center gap-1">
                          {VERIFICATION_BADGES[req.applicant.verification].icon}
                          {VERIFICATION_BADGES[req.applicant.verification].label}
                        </Badge>
                        <Badge variant="neutral" size="sm">
                          {req.applicant.age}{req.applicant.gender === 'female' ? 'F' : req.applicant.gender === 'male' ? 'M' : 'X'}
                        </Badge>
                      </div>
                      <span className="text-[11px] text-ink-400 whitespace-nowrap">
                        {new Date(req.requestedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-ink-600">
                      <span className="inline-flex items-center gap-1">
                        <span className="text-ink-400">Languages:</span>
                        {req.applicant.languages.map(l => (
                          <Badge key={l} variant="forest" size="sm">
                            {LANGUAGE_NAMES[l] || l}
                          </Badge>
                        ))}
                      </span>
                    </div>

                    <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm">
                      <div className="bg-white rounded-xl p-3">
                        <p className="text-[10px] text-ink-400 uppercase tracking-wider">Trust Score</p>
                        <p className="font-bold text-lg text-ink-900">{req.applicant.trustScore}%</p>
                      </div>
                      <div className="bg-white rounded-xl p-3">
                        <p className="text-[10px] text-ink-400 uppercase tracking-wider">Badges</p>
                        <p className="font-medium text-ink-700">{(req.applicant.badges ?? []).length}</p>
                      </div>
                      <div className="bg-white rounded-xl p-3">
                        <p className="text-[10px] text-ink-400 uppercase tracking-wider">Countries</p>
                        <p className="font-medium text-ink-700">{(req.applicant.badges ?? []).filter(b => b.includes('Nomad') || b.includes('Explorer') || b.includes('Trekker')).length || '—'}</p>
                      </div>
                      <div className="bg-white rounded-xl p-3">
                        <p className="text-[10px] text-ink-400 uppercase tracking-wider">Trip Role</p>
                        <p className="font-medium text-ink-700 capitalize">{req.applicant.gender}</p>
                      </div>
                    </div>

                    {req.applicant.bio && (
                      <p className="mt-3 text-sm text-ink-700 italic border-t border-ink-100 pt-3">
                        "{req.applicant.bio}"
                      </p>
                    )}

                    <p className="mt-3 text-sm text-ink-600 bg-white p-3 rounded-xl">
                      <span className="font-medium">Intro note:</span> {req.message}
                    </p>

                    {userRole === 'owner' && (
                      <div className="mt-4 flex items-center gap-2">
                        <Button
                          size="sm"
                          variant="secondary"
                          onClick={() => handleAccept(req.id)}
                          disabled={isActionPending(req.id)}
                          className="flex-1"
                        >
                          {isActionPending(req.id) ? (
                            <>
                              <Loader2 size={14} className="animate-spin mr-2" /> Accepting…
                            </>
                          ) : (
                            <>
                              <UserCheck size={14} className="mr-2" /> Approve & Add to Trip
                            </>
                          )}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleDeclineOpen(req)}
                          disabled={isActionPending(req.id)}
                          className="text-terracotta-600 border-terracotta-200 hover:bg-terracotta-50"
                        >
                          <UserX size={14} className="mr-1" /> Decline
                        </Button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="px-6 py-4 border-t border-ink-200 bg-white">
          <Button variant="outline" onClick={onClose} className="w-full">
            Close
          </Button>
        </div>
      </div>

      {selectedRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink-900/30 backdrop-blur-sm p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md p-6">
            <h3 className="font-editorial text-lg font-bold text-ink-900 mb-1">Decline Request</h3>
            <p className="text-sm text-ink-500 mb-4">Send a polite response to {selectedRequest.applicant.name}</p>

            <div className="space-y-2 mb-4">
              {REJECTION_PRESETS.map((preset, i) => (
                <label key={i} className="flex items-center gap-3 cursor-pointer p-3 border rounded-xl hover:bg-sand-100 transition-colors">
                  <input
                    type="radio"
                    name="decline-reason"
                    checked={declineReason === preset && !showCustomReason}
                    onChange={() => {
                      setDeclineReason(preset);
                      setShowCustomReason(preset === 'Custom reason...');
                    }}
                    className="text-terracotta-500 focus:ring-forest-500"
                  />
                  <span className="text-sm text-ink-700">{preset}</span>
                </label>
              ))}

              {showCustomReason && (
                <textarea
                  value={declineReason}
                  onChange={(e) => setDeclineReason(e.target.value)}
                  placeholder="Write a custom reason…"
                  rows={3}
                  className="w-full px-3 py-2 border border-ink-200 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-forest-500"
                />
              )}
            </div>

            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setSelectedRequest(null)} className="flex-1">
                Cancel
              </Button>
              <Button
                variant="terracotta"
                onClick={handleDeclineConfirm}
                disabled={isActionPending(selectedRequest.id) || !declineReason.trim()}
                className="flex-1"
              >
                {isActionPending(selectedRequest.id) ? (
                  <>
                    <Loader2 size={14} className="animate-spin mr-2" /> Declining…
                  </>
                ) : (
                  'Send Decline'
                )}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};







