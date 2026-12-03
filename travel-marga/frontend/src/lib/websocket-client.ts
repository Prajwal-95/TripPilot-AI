'use client';

/**
 * Resilient WebSocket client for Travel Marga real-time features.
 *
 * Features:
 * - Singleton per (url) with automatic reconnection
 * - Exponential backoff: [1s, 2s, 5s, 10s] capped at 10s
 * - Send queue: outbound events are queued when disconnected and flushed on reconnect
 * - Ping/pong keep-alive every 20s
 * - Event subscription map: on(eventType, callback) / off(eventType, callback)
 * - Graceful offline mode: all public methods are no-ops when WebSocket is unavailable
 */

type EventCallback = (payload: any) => void;
type SendQueueItem = { type: string; data: any; resolve?: (v: any) => void; reject?: (e: any) => void };

const RECONNECT_INTERVALS = [1000, 2000, 5000, 10000];
const PING_INTERVAL_MS = 20000;
const MAX_QUEUE_SIZE = 100;

export class TripSocketClient {
  private url: string;
  private ws: WebSocket | null = null;
  private connected = false;
  private connecting = false;
  private reconnectAttempt = 0;
  private pingTimer: NodeJS.Timeout | null = null;
  private reconnectTimer: NodeJS.Timeout | null = null;
  private sendQueue: SendQueueItem[] = [];
  private listeners: Map<string, Set<EventCallback>> = new Map();

  private constructor(url: string) {
    this.url = url;
  }

  private static instances: Map<string, TripSocketClient> = new Map();

  static getInstance(url: string): TripSocketClient {
    let instance = TripSocketClient.instances.get(url);
    if (!instance) {
      instance = new TripSocketClient(url);
      TripSocketClient.instances.set(url, instance);
    }
    return instance;
  }

  static removeInstance(url: string): void {
    const instance = TripSocketClient.instances.get(url);
    if (instance) {
      instance.destroy();
      TripSocketClient.instances.delete(url);
    }
  }

  private get isBrowser(): boolean {
    return typeof window !== 'undefined' && typeof WebSocket !== 'undefined';
  }

  connect(): void {
    if (!this.isBrowser) return;
    if (this.connecting || this.connected) return;

    this.connecting = true;
    try {
      this.ws = new WebSocket(this.url);

      this.ws.onopen = () => {
        this.connecting = false;
        this.connected = true;
        this.reconnectAttempt = 0;
        this.startPingTimer();
        this.flushSendQueue();
        this.emit('connect', { connected: true });
      };

      this.ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data);
          this.emit(parsed.type, parsed.data);
          this.emit('*', parsed);
        } catch {
          // ignore malformed messages
        }
      };

      this.ws.onclose = () => {
        this.connecting = false;
        this.connected = false;
        this.stopPingTimer();
        this.ws = null;
        this.emit('disconnect', { connected: false });
        this.scheduleReconnect();
      };

      this.ws.onerror = () => {
        // onclose will handle cleanup; just close to trigger it
        this.ws?.close();
      };
    } catch {
      this.connecting = false;
      this.connected = false;
      this.scheduleReconnect();
    }
  }

  private scheduleReconnect(): void {
    if (!this.isBrowser) return;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    const delay = RECONNECT_INTERVALS[Math.min(this.reconnectAttempt, RECONNECT_INTERVALS.length - 1)];
    this.reconnectAttempt += 1;
    this.reconnectTimer = setTimeout(() => {
      this.connect();
    }, delay);
  }

  private startPingTimer(): void {
    this.stopPingTimer();
    this.pingTimer = setInterval(() => {
      if (this.ws && this.connected) {
        this.ws.send(JSON.stringify({ type: 'ping' }));
      }
    }, PING_INTERVAL_MS);
  }

  private stopPingTimer(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  private flushSendQueue(): void {
    while (this.sendQueue.length > 0 && this.ws && this.connected) {
      const item = this.sendQueue.shift();
      if (!item) break;
      try {
        this.ws.send(JSON.stringify({ type: item.type, data: item.data }));
        item.resolve?.(undefined);
      } catch (err) {
        item.reject?.(err);
        // put back at front and stop flushing
        this.sendQueue.unshift(item);
        break;
      }
    }
  }

  send(type: string, data: any): Promise<void> {
    if (!this.isBrowser) {
      return Promise.resolve();
    }
    const payload = JSON.stringify({ type, data });
    if (this.ws && this.connected) {
      try {
        this.ws.send(payload);
        return Promise.resolve();
      } catch {
        // fall through to queue
      }
    }
    // Queue for later delivery
    return new Promise((resolve, reject) => {
      if (this.sendQueue.length >= MAX_QUEUE_SIZE) {
        this.sendQueue.shift();
      }
      this.sendQueue.push({ type, data, resolve, reject });
    });
  }

  on(eventType: string, callback: EventCallback): () => void {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set());
    }
    this.listeners.get(eventType)!.add(callback);
    return () => this.off(eventType, callback);
  }

  off(eventType: string, callback: EventCallback): void {
    this.listeners.get(eventType)?.delete(callback);
  }

  private emit(eventType: string, data: any): void {
    this.listeners.get(eventType)?.forEach((cb) => {
      try {
        cb(data);
      } catch {
        // listener errors must not break the socket
      }
    });
    this.listeners.get('*')?.forEach((cb) => {
      try {
        cb({ type: eventType, data });
      } catch {
        // listener errors must not break the socket
      }
    });
  }

  isConnected(): boolean {
    return this.connected;
  }

  destroy(): void {
    this.stopPingTimer();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    this.listeners.clear();
    this.sendQueue = [];
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // ignore
      }
      this.ws = null;
    }
    this.connected = false;
    this.connecting = false;
  }
}

export function getTripSocket(url: string): TripSocketClient {
  return TripSocketClient.getInstance(url);
}
