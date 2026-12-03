'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Message, Member } from '@/types/api';
import type { TravelerProfile, JoinRequest, ChatMessage } from '@/types/social';
import { Avatar } from '../ui/avatar';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Send, MessageSquare, CornerDownLeft, Check, CheckCheck, Globe, Languages, ShieldCheck, Dot } from 'lucide-react';
import { GroupPolls } from '@/components/workspace/group-polls';
import { translateText } from '@/lib/services/translation-service';
import { useTripSocket } from '@/hooks/use-trip-socket';

const SUPPORTED_LANGUAGES = [
  { code: 'en', name: 'English', nativeName: 'English' },
  { code: 'hi', name: 'Hindi', nativeName: 'हिन्दी' },
  { code: 'es', name: 'Spanish', nativeName: 'Español' },
  { code: 'ja', name: 'Japanese', nativeName: '日本語' },
  { code: 'fr', name: 'French', nativeName: 'Français' },
  { code: 'de', name: 'German', nativeName: 'Deutsch' },
  { code: 'zh', name: 'Chinese', nativeName: '中文' },
  { code: 'pt', name: 'Portuguese', nativeName: 'Português' },
  { code: 'ar', name: 'Arabic', nativeName: 'العربية' },
  { code: 'ru', name: 'Russian', nativeName: 'Русский' },
];

const LANGUAGE_NAMES: Record<string, string> = Object.fromEntries(
  SUPPORTED_LANGUAGES.map(l => [l.code, l.nativeName])
);

interface GroupChatProps {
  tripId: string;
  messages: Message[];
  members: Member[];
  onSend: (body: string, parentId?: string | null) => Promise<Message | null>;
  currentUserId: string;
  pendingJoinRequests?: JoinRequest[];
  onAcceptJoinRequest?: (requestId: string) => Promise<void>;
  onDeclineJoinRequest?: (requestId: string) => Promise<void>;
  userRole?: string;
}

const MOCK_TRAVELER_PROFILES: Record<string, TravelerProfile> = {
  'u_ana': {
    id: 'u_ana',
    name: 'Ana',
    avatar: '',
    gender: 'female',
    age: 28,
    languages: ['en', 'hi', 'es'],
    bio: 'Foodie explorer from Mumbai',
    verification: 'verified_id',
    trustScore: 98,
    badges: ['Monsoon Nomad', 'Foodie Trailblazer'],
  },
  'u_ben': {
    id: 'u_ben',
    name: 'Ben',
    avatar: '',
    gender: 'male',
    age: 32,
    languages: ['en', 'de'],
    bio: 'Photographer & hiker',
    verification: 'verified_id',
    trustScore: 95,
    badges: ['High Altitude Trekker'],
  },
  'u_ria': {
    id: 'u_ria',
    name: 'Ria',
    avatar: '',
    gender: 'female',
    age: 25,
    languages: ['en', 'hi', 'ja'],
    bio: 'Solo traveler, culture enthusiast',
    verification: 'pending',
    trustScore: 87,
    badges: ['Solo Explorer'],
  },
};

export const GroupChat: React.FC<GroupChatProps> = ({
  tripId,
  messages = [],
  members = [],
  onSend,
  currentUserId,
  pendingJoinRequests = [],
  onAcceptJoinRequest,
  onDeclineJoinRequest,
  userRole = 'owner',
}) => {
  const [composer, setComposer] = useState('');
  const [sending, setSending] = useState(false);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [targetLanguage, setTargetLanguage] = useState('en');
  const [autoTranslate, setAutoTranslate] = useState(false);
  const [showLanguagePicker, setShowLanguagePicker] = useState(false);
  const [joinRequests, setJoinRequests] = useState<any[]>([]);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Real-time socket integration
  const socketUser = {
    id: currentUserId,
    name: members.find((m) => m.user_id === currentUserId)?.user?.display_name ?? 'Traveler',
    avatar: members.find((m) => m.user_id === currentUserId)?.user?.avatar_url ?? undefined,
  };
  const {
    isConnected: socketConnected,
    activeUsers: socketActiveUsers,
    liveMessages: socketMessages,
    typingUsers: socketTypingUsers,
    sendChatMessage: socketSendChatMessage,
    sendTypingStatus: socketSendTypingStatus,
    onJoinRequest: socketOnJoinRequest,
  } = useTripSocket(tripId, socketUser);

  // Merge API messages with real-time socket messages (dedupe by id)
  const socketMessageIdsRef = useRef<Set<string>>(new Set());
  const allMessages = useCallback((): Message[] => {
    const socketOnly = socketMessages.filter((m) => !socketMessageIdsRef.current.has(m.id));
    const normalized: Message[] = socketOnly.map((m) => ({
      id: m.id,
      trip_id: m.tripId,
      user_id: m.sender.id,
      parent_id: null,
      body: m.originalText,
      created_at: m.timestamp,
      updated_at: m.timestamp,
      user: {
        id: m.sender.id,
        email: '',
        display_name: m.sender.name,
        avatar_url: m.sender.avatar || undefined,
      },
      reply_count: 0,
    }));
    socketOnly.forEach((m) => socketMessageIdsRef.current.add(m.id));
    return [...messages, ...normalized];
  }, [messages, socketMessages]);

  // Track typing timeout for debounced typing indicator
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Translation cache keyed by `${messageId}::${targetLanguage}`
  const translationCache = useRef<Map<string, string>>(new Map());
  const [translatingIds, setTranslatingIds] = useState<Set<string>>(new Set());

  const nameOf = useCallback((userId: string) => {
    const member = members.find((m) => m.user_id === userId);
    if (member?.user?.display_name) return member.user.display_name;
    const profile = MOCK_TRAVELER_PROFILES[userId];
    return profile?.name ?? userId;
  }, [members]);

  const profileOf = useCallback((userId: string): TravelerProfile | undefined => {
    return MOCK_TRAVELER_PROFILES[userId];
  }, []);

  const groupedByUser = useCallback((msg: Message, index: number) => {
    const all = allMessages();
    const prev = all[index - 1];
    return !prev || prev.user_id !== msg.user_id;
  }, [messages, socketMessages]);

  const formatTime = (iso: string) =>
    new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });

  // Pre-fetch translations when language or messages change
  useEffect(() => {
    if (!autoTranslate) return;
    const controller = new AbortController();
    (async () => {
      for (const msg of messages) {
        if (msg.user_id === currentUserId) continue;
        const profile = profileOf(msg.user_id);
        if (!profile || profile.languages.includes(targetLanguage)) continue;
        const cacheKey = `${msg.id}::${targetLanguage}`;
        if (translationCache.current.has(cacheKey)) continue;
        setTranslatingIds((prev) => new Set([...prev, msg.id]));
        try {
          const translated = await translateText(msg.body, targetLanguage, 'auto');
          if (!controller.signal.aborted) {
            translationCache.current.set(cacheKey, translated);
            setTranslatingIds((prev) => {
              const next = new Set(prev);
              next.delete(msg.id);
              return next;
            });
          }
        } catch {
          // Translation service falls back internally; cache original so we stop retrying
          if (!controller.signal.aborted) {
            translationCache.current.set(cacheKey, msg.body);
            setTranslatingIds((prev) => {
              const next = new Set(prev);
              next.delete(msg.id);
              return next;
            });
          }
        }
      }
    })();
    return () => controller.abort();
  }, [messages, targetLanguage, autoTranslate, currentUserId, profileOf]);

  const getTranslation = useCallback((msg: Message, lang: string): string => {
    const profile = profileOf(msg.user_id);
    if (!profile) return msg.body;
    if (profile.languages.includes(lang)) return msg.body;
    const cacheKey = `${msg.id}::${lang}`;
    const cached = translationCache.current.get(cacheKey);
    if (cached !== undefined) return cached;
    return msg.body; // show original while translating
  }, [profileOf]);

  const handleSend = async () => {
    const text = composer.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await onSend(text, replyTo?.id ?? null);
      handleSendSocket(text);
      setComposer('');
      setReplyTo(null);
    } finally {
      setSending(false);
    }
  };

  // Send via WebSocket for instant delivery to other clients
  const handleSendSocket = useCallback(
    (text: string) => {
      if (!text.trim()) return;
      const msg: ChatMessage = {
        id: `opt_${Date.now()}`,
        tripId,
        sender: {
          id: currentUserId,
          name: socketUser.name,
          avatar: socketUser.avatar || '',
          gender: 'other',
          age: 0,
          languages: ['en'],
          bio: '',
          verification: 'unverified',
          trustScore: 0,
          badges: [],
        },
        originalText: text,
        originalLanguage: 'en',
        translations: {},
        timestamp: new Date().toISOString(),
      };
      socketSendChatMessage(msg);
    },
    [tripId, socketUser, socketSendChatMessage]
  );

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleAcceptJoin = async (requestId: string) => {
    if (onAcceptJoinRequest) {
      await onAcceptJoinRequest(requestId);
    }
  };

  const handleDeclineJoin = async (requestId: string) => {
    if (onDeclineJoinRequest) {
      await onDeclineJoinRequest(requestId);
    }
  };

  // Listen for real-time join requests via WebSocket
  useEffect(() => {
    return socketOnJoinRequest((data) => {
      setJoinRequests((prev) => {
        const alreadyExists = prev.some((r) => r.id === data.id);
        if (alreadyExists) return prev;
        return [...prev, data];
      });
    });
  }, [socketOnJoinRequest]);

  // Combine API join requests with real-time socket join requests
  const allJoinRequests = useMemo(() => {
    const apiIds = new Set(pendingJoinRequests.map((r) => r.id));
    const socketOnly = joinRequests.filter((r) => !apiIds.has(r.id));
    return [...pendingJoinRequests, ...socketOnly];
  }, [pendingJoinRequests, joinRequests]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [(allMessages() ?? []).length, (pendingJoinRequests ?? []).length]);

  return (
    <div className="flex flex-col h-full bg-white">
      <div className="px-4 py-3 border-b border-ink-200 bg-white flex items-center justify-between">
        <div className="inline-flex items-center gap-2">
          <MessageSquare size={16} className="text-ink-600" />
          <h2 className="font-editorial text-lg font-semibold text-ink-900">Group Chat</h2>
          <span className="text-[11px] font-medium text-ink-500 bg-sand-100 border border-sand-200 rounded-full px-2 py-0.5">
            {(messages ?? []).length} messages
          </span>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setShowLanguagePicker(!showLanguagePicker)}
              className="flex items-center gap-1.5"
            >
              <Globe size={13} />
              <span className="text-[12px]">{LANGUAGE_NAMES[targetLanguage] || targetLanguage.toUpperCase()}</span>
            </Button>
            {showLanguagePicker && (
              <div className="absolute right-0 top-full mt-1 z-20 bg-white border border-ink-200 rounded-md shadow-card py-1 min-w-[160px]">
                {SUPPORTED_LANGUAGES.map((lang) => (
                  <button
                    key={lang.code}
                    onClick={() => {
                      setTargetLanguage(lang.code);
                      setShowLanguagePicker(false);
                    }}
                    className={`w-full px-3 py-1.5 text-left text-sm transition-colors ${
                      targetLanguage === lang.code
                        ? 'bg-terracotta-50 text-terracotta-700'
                        : 'text-ink-700 hover:bg-sand-100'
                    }`}
                  >
                    <span className="font-medium">{lang.nativeName}</span>
                    <span className="text-[11px] text-ink-400 ml-2">({lang.name})</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <label className="inline-flex items-center gap-1.5 text-sm text-ink-600 cursor-pointer">
            <input
              type="checkbox"
              checked={autoTranslate}
              onChange={(e) => setAutoTranslate(e.target.checked)}
              className="w-4 h-4 rounded border-ink-300 text-terracotta-500 focus:ring-forest-500"
            />
            <span className="text-[12px]">Auto-translate</span>
          </label>
        </div>
      </div>

      <GroupPolls tripId={tripId} />

      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {allMessages().map((msg, index) => {
          const mine = msg.user_id === currentUserId;
          const showName = groupedByUser(msg, index);
          const profile = profileOf(msg.user_id);
          const displayText = autoTranslate && !mine ? getTranslation(msg, targetLanguage) : msg.body;
          const showTranslation = autoTranslate && !mine && msg.body !== displayText;
          const isTranslating = autoTranslate && !mine && translatingIds.has(msg.id);

          return (
            <div key={msg.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className="flex items-end gap-2 max-w-[80%]">
                {!mine && showName && (
                  <Avatar name={nameOf(msg.user_id)} src={msg.user?.avatar_url || undefined} size="sm" />
                )}
                <div className="min-w-0">
                  {!mine && showName && (
                    <div className="flex items-center gap-1.5 mb-0.5 ml-1">
                      <p className="text-[11px] font-medium text-ink-500">{nameOf(msg.user_id)}</p>
                      {profile?.verification === 'verified_id' && (
                        <span title="Verified Traveler" className="text-terracotta-500">
                          <ShieldCheck size={11} />
                        </span>
                      )}
                      {profile?.verification === 'super_host' && (
                        <span className="text-[9px] font-semibold text-amber-600 bg-amber-50 px-1.5 py-0.5 rounded">Super Host</span>
                      )}
                    </div>
                  )}
                  {msg.parent_id && (
                    <button
                      onClick={() => setReplyTo(messages.find((m) => m.id === msg.parent_id) || null)}
                      className="text-[11px] text-ink-500 hover:text-terracotta-600 mb-1 ml-1 inline-flex items-center gap-1"
                    >
                      <CornerDownLeft size={11} /> Reply
                    </button>
                  )}
                  <div
                    className={`rounded-xl px-3 py-2 text-sm leading-relaxed ${
                      mine
                        ? 'bg-terracotta-500 text-white rounded-br-md'
                        : 'bg-white border border-ink-200 text-ink-800 rounded-bl-md'
                    }`}
                  >
                    {isTranslating ? (
                      <span className="text-[11px] text-ink-400 italic">Translating…</span>
                    ) : (
                      displayText
                    )}
                    {showTranslation && !isTranslating && (
                      <details className="mt-1.5 group">
                        <summary className="text-[11px] text-terracotta-600 hover:text-terracotta-700 cursor-pointer flex items-center gap-1">
                          <Languages size={11} />
                          Show original ({msg.body.split(' ').length} words)
                        </summary>
                        <div className="mt-1 p-2 bg-white rounded text-[12px] text-ink-600 border border-sand-200">
                          {msg.body}
                        </div>
                      </details>
                    )}
                  </div>
                  <div
                    className={`mt-1 flex items-center gap-1 text-[10px] text-ink-400 ${
                      mine ? 'justify-end' : ''
                    }`}
                  >
                    <span>{formatTime(msg.created_at)}</span>
                    {mine && <CheckCheck size={12} />}
                  </div>
                </div>
              </div>
            </div>
          );
        })}

        {allJoinRequests.map((req) => (
          <div key={req.id} className="flex justify-center">
            <div className="flex items-center gap-3 max-w-[90%] bg-amber-50 border border-amber-200 rounded-xl p-3">
              <Avatar name={req.applicant.name} src={req.applicant.avatar} size="md" />
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-semibold text-ink-900">{req.applicant.name}</p>
                  {req.applicant.verification === 'verified_id' && (
                    <Badge variant="terracotta" size="sm">
                      <ShieldCheck size={10} className="mr-1" /> Verified ID
                    </Badge>
                  )}
                  <Badge variant="neutral" size="sm">
                    {req.applicant.age}{req.applicant.gender === 'female' ? 'F' : req.applicant.gender === 'male' ? 'M' : ''}
                  </Badge>
                  <Badge variant="forest" size="sm">
                    {req.applicant.languages.map((l: string) => LANGUAGE_NAMES[l] || l).join(', ')}
                  </Badge>
                </div>
                <p className="text-sm text-ink-600 mt-1">{req.message}</p>
                <div className="flex items-center gap-2 mt-2">
                  <Badge variant="forest" size="sm">Trust Score: {req.applicant.trustScore}%</Badge>
                  {userRole === 'owner' && (
                    <div className="flex gap-2 ml-auto">
                      <Button size="sm" variant="secondary" onClick={() => handleAcceptJoin(req.id)}>
                        Accept
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => handleDeclineJoin(req.id)}>
                        Decline
                      </Button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        ))}

        {(socketTypingUsers ?? []).length > 0 && (
          <div className="flex justify-start">
            <div className="flex items-center gap-2 max-w-[90%] bg-forest-50 border border-forest-100 rounded-xl p-2 text-[12px] text-forest-600">
              <Dot size={8} className="animate-pulse" />
              <span>{socketTypingUsers.join(', ')} is typing…</span>
            </div>
          </div>
        )}

        {(messages ?? []).length === 0 && (pendingJoinRequests ?? []).length === 0 && (
          <p className="text-sm text-ink-500 text-center py-8">No messages yet — start the conversation!</p>
        )}
      </div>

      {replyTo && (
        <div className="px-4 py-2 border-t border-ink-200 bg-white flex items-center justify-between">
          <p className="text-[12px] text-ink-600 truncate">
            Replying to <span className="font-semibold">{nameOf(replyTo.user_id)}</span>:{' '}
            <span className="truncate">{replyTo.body}</span>
          </p>
          <button
            onClick={() => setReplyTo(null)}
            className="text-ink-400 hover:text-ink-700 p-1"
          >
            ✓
          </button>
        </div>
      )}

      <div className="border-t border-ink-200 p-3 bg-white">
        <div className="flex items-end gap-2">
          <textarea
            value={composer}
            onChange={(e) => {
              setComposer(e.target.value);
              socketSendTypingStatus(!!e.target.value.trim());
            }}
            onKeyDown={handleKey}
            placeholder={replyTo ? 'Write a reply…' : 'Type a message…'}
            rows={2}
            className="flex-1 resize-none rounded-md border border-ink-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-forest-500"
          />
          <Button size="sm" variant="terracotta" onClick={handleSend} disabled={!composer.trim() || sending}>
            <Send size={14} />
            Send
          </Button>
        </div>
      </div>
    </div>
  );
};








