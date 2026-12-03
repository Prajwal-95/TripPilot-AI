'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import type { ChatMessage } from '@/types/social';
import type { Message } from '@/types/api';
import { getTripSocket } from '@/lib/websocket-client';

export interface PresenceUser {
  id: string;
  name: string;
  avatar: string;
  color: string;
}

export interface UseTripSocketReturn {
  isConnected: boolean;
  activeUsers: PresenceUser[];
  liveMessages: ChatMessage[];
  typingUsers: string[];
  joinRequests: any[];
  sendChatMessage: (message: ChatMessage) => void;
  sendTypingStatus: (isTyping: boolean) => void;
  onJoinRequest: (callback: (data: any) => void) => () => void;
}

export function useTripSocket(
  tripId: string,
  currentUser?: { id: string; name: string; avatar?: string }
): UseTripSocketReturn {
  const [isConnected, setIsConnected] = useState(false);
  const [activeUsers, setActiveUsers] = useState<PresenceUser[]>([]);
  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([]);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const [joinRequests, setJoinRequests] = useState<any[]>([]);

  const socketRef = useRef<ReturnType<typeof getTripSocket> | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const joinRequestCallbackRef = useRef<((data: any) => void) | null>(null);

  useEffect(() => {
    if (!tripId || typeof window === 'undefined') return;

    const wsBaseUrl =
      process.env.NEXT_PUBLIC_WS_URL || 'ws://localhost:8000/api/v1/ws';
    const userId = currentUser?.id || `guest_${Math.random().toString(36).substring(7)}`;
    const userName = currentUser?.name || 'Fellow Traveler';
    const avatar = currentUser?.avatar || '';

    const url = `${wsBaseUrl}/trips/${tripId}?user_id=${encodeURIComponent(userId)}&user_name=${encodeURIComponent(userName)}&avatar=${encodeURIComponent(avatar)}`;

    const client = getTripSocket(url);
    socketRef.current = client;

    const unsubscribeConnect = client.on('connect', () => {
      setIsConnected(true);
    });

    const unsubscribeDisconnect = client.on('disconnect', () => {
      setIsConnected(false);
    });

    const unsubscribePresence = client.on('presence:update', (data) => {
      setActiveUsers((data.users || []).map((u: any) => ({
        id: u.id,
        name: u.name,
        avatar: u.avatar || '',
        color: u.color || '#3B82F6',
      })));
    });

    const unsubscribeChat = client.on('chat:message', (data: any) => {
      const msg: ChatMessage = {
        id: data.id || `ws_${Date.now()}`,
        tripId,
        sender: {
          id: data.senderId || data.userId || 'anon',
          name: data.senderName || data.userName || 'Traveler',
          avatar: data.avatar || '',
          gender: 'other',
          age: 0,
          languages: ['en'],
          bio: '',
          verification: 'unverified',
          trustScore: 0,
          badges: [],
        },
        originalText: data.body || data.text || '',
        originalLanguage: 'en',
        translations: {},
        timestamp: data.created_at || new Date().toISOString(),
        isSystemAlert: data.isSystemAlert,
      };
      messagesRef.current = [...messagesRef.current, msg];
      setLiveMessages([...messagesRef.current]);
    });

    const unsubscribeTyping = client.on('chat:typing', (data: any) => {
      if (data.isTyping) {
        setTypingUsers((prev) =>
          prev.includes(data.userName) ? prev : [...prev, data.userName]
        );
      } else {
        setTypingUsers((prev) => prev.filter((u) => u !== data.userName));
      }
    });

    const unsubscribeJoinRequest = client.on('trip:join_request', (data: any) => {
      setJoinRequests((prev) => [...prev, data]);
      joinRequestCallbackRef.current?.(data);
    });

    client.connect();

    return () => {
      unsubscribeConnect();
      unsubscribeDisconnect();
      unsubscribePresence();
      unsubscribeChat();
      unsubscribeTyping();
      unsubscribeJoinRequest();
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      // Keep the socket instance alive for potential reuse across route changes;
      // only destroy if no other trip is using it. We leave it connected.
    };
  }, [tripId, currentUser?.id, currentUser?.name, currentUser?.avatar]);

  const sendChatMessage = useCallback(
    (message: ChatMessage) => {
      // Optimistic local update
      messagesRef.current = [...messagesRef.current, message];
      setLiveMessages([...messagesRef.current]);

      if (socketRef.current?.isConnected()) {
        socketRef.current.send('chat:message', {
          id: message.id,
          tripId,
          senderId: currentUser?.id,
          senderName: currentUser?.name,
          avatar: currentUser?.avatar,
          body: message.originalText,
          created_at: message.timestamp,
        });
      }
    },
    [tripId, currentUser?.id, currentUser?.name, currentUser?.avatar]
  );

  const sendTypingStatus = useCallback(
    (isTyping: boolean) => {
      if (socketRef.current?.isConnected()) {
        socketRef.current.send('chat:typing', { isTyping });
      }
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
      if (isTyping) {
        typingTimeoutRef.current = setTimeout(() => {
          if (socketRef.current?.isConnected()) {
            socketRef.current.send('chat:typing', { isTyping: false });
          }
          typingTimeoutRef.current = null;
        }, 2000);
      }
    },
    []
  );

  const onJoinRequest = useCallback(
    (callback: (data: any) => void) => {
      joinRequestCallbackRef.current = callback;
      return () => {
        joinRequestCallbackRef.current = null;
      };
    },
    []
  );

  return {
    isConnected,
    activeUsers,
    liveMessages,
    typingUsers,
    joinRequests,
    sendChatMessage,
    sendTypingStatus,
    onJoinRequest,
  };
}
