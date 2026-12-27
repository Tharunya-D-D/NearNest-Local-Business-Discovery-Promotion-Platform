import { useEffect, useRef, useState } from 'react';
import { getAuthToken, isCrossOriginApi, resolveApiUrl } from '../services/api';

export type RealtimeConnectionState = 'offline' | 'connecting' | 'live' | 'reconnecting';

export interface RealtimeOrderEvent {
  type: 'order:created' | 'order:updated';
  orderId: string;
  orderNumber: string;
  shopId: string;
  shopName: string;
  customerId: string;
  customerName: string;
  status: string;
  fulfillmentType: string;
  totalAmount: number;
  updatedAt: string;
}

const BROWSER_NOTIF_PREF_KEY = 'nearnest_browser_notif_enabled';

export function getBrowserNotificationsEnabled(): boolean {
  try {
    return window.localStorage.getItem(BROWSER_NOTIF_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function setBrowserNotificationsEnabled(enabled: boolean): void {
  try {
    window.localStorage.setItem(BROWSER_NOTIF_PREF_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export function sendBrowserNotification(title: string, body: string): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (!getBrowserNotificationsEnabled() || Notification.permission !== 'granted') return;
  try {
    const base = import.meta.env.BASE_URL || '/';
    const iconUrl = base.endsWith('/') ? `${base}icon.svg` : `${base}/icon.svg`;
    new Notification(title, {
      body,
      icon: iconUrl,
      badge: iconUrl,
    });
  } catch {
    // ignore environments where Notification constructor is restricted
  }
}

interface UseRealtimeEventsOptions {
  enabled: boolean;
  onOrderEvent?: (event: RealtimeOrderEvent) => void;
  onReconnect?: () => void;
}

/**
 * Connects to GET /api/events/stream using fetch + ReadableStream so the
 * in-memory bearer token stays strictly in the Authorization header (never in URLs).
 */
export function useRealtimeEvents({
  enabled,
  onOrderEvent,
  onReconnect,
}: UseRealtimeEventsOptions): RealtimeConnectionState {
  const [state, setState] = useState<RealtimeConnectionState>(enabled ? 'connecting' : 'offline');
  const onOrderRef = useRef(onOrderEvent);
  const onReconnectRef = useRef(onReconnect);

  onOrderRef.current = onOrderEvent;
  onReconnectRef.current = onReconnect;

  useEffect(() => {
    if (!enabled) {
      setState('offline');
      return;
    }

    let cancelled = false;
    let attempt = 0;
    let hadConnectedOnce = false;
    let abortCtrl: AbortController | null = null;
    let retryTimer: number | null = null;

    const connect = async () => {
      if (cancelled) return;
      setState(attempt === 0 ? 'connecting' : 'reconnecting');

      abortCtrl = new AbortController();
      const headers: Record<string, string> = {
        Accept: 'text/event-stream',
        'X-Requested-With': 'NearNest',
      };
      const token = getAuthToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }

      const isStaticGithubPagesWithoutApi =
        typeof window !== 'undefined' &&
        window.location.hostname.endsWith('.github.io') &&
        !isCrossOriginApi();
      if (isStaticGithubPagesWithoutApi) {
        setState('offline');
        return;
      }

      try {
        const res = await fetch(resolveApiUrl('/api/events/stream'), {
          method: 'GET',
          headers,
          credentials: isCrossOriginApi() ? 'include' : 'same-origin',
          cache: 'no-store',
          signal: abortCtrl.signal,
        });

        if (!res.ok || !res.body) {
          throw new Error(`Stream unavailable (${res.status})`);
        }

        attempt = 0;
        setState('live');
        if (hadConnectedOnce) {
          onReconnectRef.current?.();
        }
        hadConnectedOnce = true;

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let splitIdx = buffer.indexOf('\n\n');
          while (splitIdx !== -1) {
            const rawBlock = buffer.slice(0, splitIdx);
            buffer = buffer.slice(splitIdx + 2);
            splitIdx = buffer.indexOf('\n\n');

            if (!rawBlock.trim()) continue;
            let eventName = 'message';
            const dataLines: string[] = [];

            for (const line of rawBlock.split('\n')) {
              if (line.startsWith(':')) continue;
              if (line.startsWith('event:')) {
                eventName = line.slice(6).trim();
              } else if (line.startsWith('data:')) {
                dataLines.push(line.slice(5).trim());
              }
            }

            if (
              (eventName === 'order:created' || eventName === 'order:updated') &&
              dataLines.length > 0
            ) {
              try {
                const parsed = JSON.parse(dataLines.join('\n'));
                if (parsed && typeof parsed.orderId === 'string') {
                  onOrderRef.current?.({
                    type: eventName,
                    orderId: parsed.orderId,
                    orderNumber: String(parsed.orderNumber || ''),
                    shopId: String(parsed.shopId || ''),
                    shopName: String(parsed.shopName || ''),
                    customerId: String(parsed.customerId || ''),
                    customerName: String(parsed.customerName || ''),
                    status: String(parsed.status || ''),
                    fulfillmentType: String(parsed.fulfillmentType || 'delivery'),
                    totalAmount: Number(parsed.totalAmount) || 0,
                    updatedAt: String(parsed.updatedAt || new Date().toISOString()),
                  });
                }
              } catch {
                // ignore malformed frame
              }
            }
          }
        }
      } catch {
        // Reconnect handled below unless cancelled
      }

      if (cancelled) return;
      attempt += 1;
      setState('reconnecting');
      const delayMs = Math.min(30_000, 1500 * Math.pow(1.6, Math.min(attempt, 6)));
      retryTimer = window.setTimeout(connect, delayMs);
    };

    connect();

    return () => {
      cancelled = true;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      abortCtrl?.abort();
    };
  }, [enabled]);

  return state;
}
