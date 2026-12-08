'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { X, User, UserPlus, Clock, UserX, ShieldCheck, Mail, MapPin } from 'lucide-react';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { api } from '@/lib/api-client';
import type { FollowCard, FollowMeResponse } from '@/types/api';

interface FollowersFollowingModalProps {
  open: boolean;
  onClose: () => void;
  initialData: FollowMeResponse;
  onRefresh: () => void;
}

const TAB_LABELS: { key: 'followers' | 'following' | 'pending'; label: string; count: (d: FollowMeResponse) => number }[] = [
  { key: 'followers', label: 'Followers', count: (d) => d.followers_count },
  { key: 'following', label: 'Following', count: (d) => d.following_count },
  { key: 'pending', label: 'Requests', count: (d) => d.pending_requests.length },
];

export function FollowersFollowingModal({
  open,
  onClose,
  initialData,
  onRefresh,
}: FollowersFollowingModalProps) {
  const [tab, setTab] = useState<'followers' | 'following' | 'pending'>('followers');
  const [data, setData] = useState<FollowMeResponse>(initialData);
  const [acting, setActing] = useState<string | null>(null); // follow_id in flight

  // Re-sync local data whenever the parent passes fresh follows (initial load,
  // post-refresh, post-accept/decline/unfollow). Keeps tab counts + lists current.
  useEffect(() => {
    setData(initialData);
  }, [initialData]);

  const items = (() => {
    switch (tab) {
      case 'followers':
        return data.followers;
      case 'following':
        return data.following;
      default:
        return data.pending_requests;
    }
  })();

  const handleAcceptDecline = useCallback(
    async (followId: string, status: 'accepted' | 'declined') => {
      setActing(followId);
      try {
        await api.respondToFollowRequest(followId, status);
        setData((prev) => {
          const next = { ...prev };
          next.pending_requests = prev.pending_requests.filter((r) => r.follow_id !== followId);
          if (status === 'accepted') {
            const removed = prev.pending_requests.find((r) => r.follow_id === followId);
            if (removed) {
              next.followers_count = Math.max(0, prev.followers_count + 1);
              next.followers = [...prev.followers, removed];
            }
          }
          return next;
        });
        onRefresh();
      } catch (err) {
        console.error('Follow respond failed:', err);
        alert(err instanceof Error ? err.message : 'Could not respond to request.');
      } finally {
        setActing(null);
      }
    },
    [onRefresh]
  );

  const handleUnfollow = useCallback(async (userId: string, followId: string | null) => {
    setActing(followId ?? userId);
    try {
      if (followId) {
        // Pending outgoing request: cancel it.
        await api.unfollowUser(userId);
      } else {
        // Accepted follow: unfollow.
        await api.unfollowUser(userId);
      }
      setData((prev) => {
        const next = { ...prev };
        next.following = prev.following.filter((r) => r.user_id !== userId);
        next.followers = prev.followers.filter((r) => r.user_id !== userId);
        if (tab === 'following') next.following_count = Math.max(0, prev.following_count - 1);
        if (tab === 'followers') next.followers_count = Math.max(0, prev.followers_count - 1);
        return next;
      });
      onRefresh();
    } catch (err) {
      console.error('Unfollow failed:', err);
      alert(err instanceof Error ? err.message : 'Could not unfollow.');
    } finally {
      setActing(null);
    }
  }, [tab, onRefresh]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[70] bg-ink-900/60 backdrop-blur-sm flex items-center justify-center">
      <div className="bg-sand-50 w-full sm:max-w-md sm:rounded-2xl overflow-hidden shadow-2xl flex flex-col max-h-[85vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 bg-white border-b border-ink-100 shrink-0">
          <span className="text-sm font-bold text-ink-900">Private Followers &amp; Following</span>
          <p className="text-[11px] text-ink-400 shrink-0">
            Private — only visible to you
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-lg text-ink-400 hover:bg-sand-100"
          >
            <X size={18} />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex border-b border-ink-100 bg-white shrink-0">
          {TAB_LABELS.map((t) => {
            const count = t.count(data);
            return (
              <button
                key={t.key}
                type="button"
                aria-label={`${t.label} ${count}`}
                onClick={() => setTab(t.key)}
                className={`flex-1 px-4 py-3 text-sm font-medium border-b-2 transition-colors ${
                  tab === t.key
                    ? 'border-terracotta-500 text-terracotta-700 bg-terracotta-50'
                    : 'border-transparent text-ink-500 hover:text-ink-800 hover:bg-sand-50'
                }`}
              >
                {t.label} <span className="ml-1 text-[11px] font-bold">{count}</span>
              </button>
            );
          })}
        </div>

        {/* List */}
        <div className="overflow-y-auto flex-1 p-3">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 text-ink-400 text-sm">
              {tab === 'pending' ? (
                <>
                  <Clock size={24} className="mb-2 opacity-50" />
                  <p>No pending follow requests.</p>
                </>
              ) : (
                <>
                  <User size={24} className="mb-2 opacity-50" />
                  <p>No {tab === 'followers' ? 'followers' : 'following'} yet.</p>
                </>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {items.map((item) => {
                const isPending = tab === 'pending';
                const isFollowing = tab === 'following';
                return (
                  <div
                    key={item.user_id}
                    className="flex items-center gap-3 p-2 rounded-xl border border-ink-100 bg-white hover:bg-sand-50 transition-colors"
                  >
                    <Avatar name={item.display_name} src={item.avatar_url || undefined} size="sm" />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-ink-900 truncate">
                        {item.display_name}
                      </p>
                      <p className="text-[11px] text-ink-500 truncate flex items-center gap-1">
                        {item.home_city && (
                          <>
                            <MapPin size={11} className="shrink-0 text-ink-400" />
                            {item.home_city}
                          </>
                        )}
                        <span className="text-[10px] text-ink-300 ml-1">• Private</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {isPending ? (
                        <>
                          <Button
                            size="sm"
                            onClick={() => handleAcceptDecline(item.follow_id!, 'accepted')}
                            disabled={acting === item.follow_id}
                            className="px-2.5 py-1.5 text-[11px] font-semibold bg-forest-600 text-white rounded-lg disabled:opacity-60"
                          >
                            {acting === item.follow_id ? <Clock size={12} className="mr-1 animate-spin" /> : <UserPlus size={12} className="mr-1" />}Accept
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleAcceptDecline(item.follow_id!, 'declined')}
                            disabled={acting === item.follow_id}
                            className="px-2.5 py-1.5 text-[11px] font-semibold text-ink-600 border-ink-200 rounded-lg disabled:opacity-60"
                          >
                            {acting === item.follow_id ? <Clock size={12} className="mr-1 animate-spin" /> : <UserX size={12} className="mr-1" />}Decline
                          </Button>
                        </>
                      ) : (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleUnfollow(item.user_id, item.follow_id)}
                          disabled={acting === item.follow_id || acting === item.user_id}
                          className="px-2.5 py-1.5 text-[11px] font-semibold text-ink-600 border-ink-200 rounded-lg disabled:opacity-60"
                        >
                          {acting === item.follow_id || acting === item.user_id ? (
                            <Clock size={12} className="mr-1 animate-spin" />
                          ) : (
                            <UserX size={12} className="mr-1" />
                          )}
                          {isFollowing ? 'Unfollow' : 'Remove'}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
