import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { CustomerEnquiry, EnrichedPromotionalPost, OrderRecord } from '../types';
import { sendBrowserNotification, useRealtimeEvents } from './useRealtimeEvents';

export type NotificationKind = 'order' | 'enquiry' | 'offer' | 'cart';

export interface InAppNotification {
  id: string;
  kind: NotificationKind;
  title: string;
  body: string;
  timestamp: string;
  read: boolean;
  actionLabel: string;
  target:
    | { type: 'customer-tab'; tab: 'orders' | 'enquiries' | 'favourites' }
    | { type: 'shop'; shopId: string }
    | { type: 'cart' }
    | { type: 'offers' };
}

const READ_IDS_KEY_PREFIX = 'nearnest_notif_read_';
const ALERT_MUTED_SHOPS_PREFIX = 'nearnest_alert_muted_shops_';
const CART_SAVED_AT_KEY = 'nearnest_cart_saved_at';
const POLL_INTERVAL_MS = 30_000;

function readJsonArray(key: string): string[] {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function writeJsonArray(key: string, values: string[]) {
  try {
    window.localStorage.setItem(key, JSON.stringify(values.slice(0, 300)));
  } catch {
    // ignore storage errors
  }
}

export function getShopAlertMutedIds(userId: string | undefined): string[] {
  if (typeof window === 'undefined' || !userId) return [];
  return readJsonArray(`${ALERT_MUTED_SHOPS_PREFIX}${userId}`);
}

export function toggleShopAlertMuted(userId: string, shopId: string): boolean {
  const key = `${ALERT_MUTED_SHOPS_PREFIX}${userId}`;
  const current = new Set(readJsonArray(key));
  let nowEnabled: boolean;
  if (current.has(shopId)) {
    current.delete(shopId);
    nowEnabled = true;
  } else {
    current.add(shopId);
    nowEnabled = false;
  }
  writeJsonArray(key, Array.from(current));
  window.dispatchEvent(new CustomEvent('nearnest:alert-prefs-changed'));
  return nowEnabled;
}

export function getCartSavedAt(): number | null {
  try {
    const raw = window.localStorage.getItem(CART_SAVED_AT_KEY);
    if (!raw) return null;
    const num = Number(raw);
    return Number.isFinite(num) ? num : null;
  } catch {
    return null;
  }
}

export function formatRelativeTime(isoOrMs: string | number): string {
  const ts = typeof isoOrMs === 'number' ? isoOrMs : new Date(isoOrMs).getTime();
  if (!Number.isFinite(ts)) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 30) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString();
}

export function useNotifications() {
  const { sessionUser, favouriteShopIds, activeOffers, cartItems, cartCount } = useApp();
  const scopeKey = sessionUser ? `${sessionUser.role}_${sessionUser.id}` : 'guest';
  const readKey = `${READ_IDS_KEY_PREFIX}${scopeKey}`;

  const [readIds, setReadIds] = useState<Set<string>>(() => new Set(readJsonArray(readKey)));
  const [mutedShopIds, setMutedShopIds] = useState<Set<string>>(
    () => new Set(getShopAlertMutedIds(sessionUser?.id))
  );
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [enquiries, setEnquiries] = useState<CustomerEnquiry[]>([]);
  const [recentPromos, setRecentPromos] = useState<EnrichedPromotionalPost[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [liveToast, setLiveToast] = useState<InAppNotification | null>(null);
  const [cartSavedAt, setCartSavedAt] = useState<number | null>(() => getCartSavedAt());

  const prevSnapshotIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    setReadIds(new Set(readJsonArray(readKey)));
    setMutedShopIds(new Set(getShopAlertMutedIds(sessionUser?.id)));
    prevSnapshotIdsRef.current = null;
  }, [readKey, sessionUser?.id]);

  // Listen to per-shop alert toggles from BusinessDetails / CustomerProfile
  useEffect(() => {
    const onPrefsChanged = () => {
      setMutedShopIds(new Set(getShopAlertMutedIds(sessionUser?.id)));
    };
    window.addEventListener('nearnest:alert-prefs-changed', onPrefsChanged);
    return () => window.removeEventListener('nearnest:alert-prefs-changed', onPrefsChanged);
  }, [sessionUser?.id]);

  // Track when items sit in cart for saved-cart reminders
  useEffect(() => {
    if (cartCount > 0) {
      const existing = getCartSavedAt();
      if (!existing) {
        const now = Date.now();
        try {
          window.localStorage.setItem(CART_SAVED_AT_KEY, String(now));
        } catch {
          // ignore
        }
        setCartSavedAt(now);
      } else {
        setCartSavedAt(existing);
      }
    } else {
      try {
        window.localStorage.removeItem(CART_SAVED_AT_KEY);
      } catch {
        // ignore
      }
      setCartSavedAt(null);
    }
  }, [cartCount]);

  const fetchSignals = useCallback(async () => {
    if (!sessionUser || sessionUser.role !== 'customer') {
      setOrders([]);
      setEnquiries([]);
      setRecentPromos([]);
      setLastSyncedAt(Date.now());
      return;
    }
    setRefreshing(true);
    try {
      const [ordersRes, meRes, feedRes] = await Promise.all([
        api.getCustomerOrders().catch(() => ({ orders: [] as OrderRecord[] })),
        api
          .getCustomerData()
          .catch(() => ({ enquiries: [] as CustomerEnquiry[] })),
        favouriteShopIds.length > 0
          ? api.getNearbyOffersFeed({ limit: 40 }).catch(() => ({ promotions: [] as EnrichedPromotionalPost[] }))
          : Promise.resolve({ promotions: [] as EnrichedPromotionalPost[] }),
      ]);
      setOrders(ordersRes.orders || []);
      setEnquiries(meRes.enquiries || []);
      setRecentPromos(feedRes.promotions || []);
      setLastSyncedAt(Date.now());
    } finally {
      setRefreshing(false);
    }
  }, [sessionUser, favouriteShopIds.length]);

  // Real-time SSE subscription for instant order updates (idempotent refresh)
  const realtimeState = useRealtimeEvents({
    enabled: Boolean(sessionUser && sessionUser.role === 'customer'),
    onOrderEvent: (evt) => {
      // Optimistically update matching order status immediately, then reconcile with server
      setOrders((prev) =>
        prev.map((o) =>
          o.id === evt.orderId
            ? { ...o, status: evt.status as OrderRecord['status'], updatedAt: evt.updatedAt }
            : o
        )
      );
      const title =
        evt.type === 'order:created'
          ? `Order placed: ${evt.orderNumber}`
          : `Order ${evt.orderNumber}: ${evt.status}`;
      const body = `${evt.shopName} · ${
        evt.fulfillmentType === 'delivery' ? 'Home Delivery' : 'Shop Pickup'
      } · ₹${evt.totalAmount.toFixed(2)}`;
      setLiveToast({
        id: `rt-${evt.orderId}-${evt.status}-${evt.updatedAt}`,
        kind: 'order',
        title,
        body,
        timestamp: evt.updatedAt,
        read: false,
        actionLabel: 'Track order',
        target: { type: 'customer-tab', tab: 'orders' },
      });
      sendBrowserNotification(title, body);
      window.dispatchEvent(new CustomEvent('nearnest:order-updated', { detail: evt }));
      fetchSignals();
    },
    onReconnect: () => {
      fetchSignals();
    },
  });

  // Initial fetch + periodic fallback polling when tab is visible
  useEffect(() => {
    fetchSignals();
    if (!sessionUser || sessionUser.role !== 'customer') return;

    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        fetchSignals();
      }
    }, POLL_INTERVAL_MS);

    const onFocus = () => fetchSignals();
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  }, [fetchSignals, sessionUser]);

  const notifications = useMemo<InAppNotification[]>(() => {
    const list: InAppNotification[] = [];

    // 1. Saved cart reminder (works for both customers and guests)
    if (cartCount > 0) {
      const subtotal = cartItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
      const uniqueShops = new Set(cartItems.map((i) => i.shopId)).size;
      const savedTs = cartSavedAt ? new Date(cartSavedAt).toISOString() : new Date().toISOString();
      const id = `cart-${cartCount}-${Math.round(subtotal)}`;
      list.push({
        id,
        kind: 'cart',
        title: `${cartCount} ${cartCount === 1 ? 'item' : 'items'} waiting in your cart`,
        body: `₹${subtotal.toFixed(2)} across ${uniqueShops} local ${
          uniqueShops === 1 ? 'shop' : 'shops'
        }. Complete checkout before stock runs out.`,
        timestamp: savedTs,
        read: readIds.has(id),
        actionLabel: 'Checkout',
        target: { type: 'cart' },
      });
    }

    // 2. Order status updates
    for (const order of orders.slice(0, 15)) {
      const stamp = order.updatedAt || order.createdAt;
      const id = `order-${order.id}-${order.status}-${stamp.slice(0, 16)}`;
      list.push({
        id,
        kind: 'order',
        title: `Order ${order.orderNumber}: ${order.status}`,
        body: `${order.shopName} · ${
          order.fulfillmentType === 'delivery' ? 'Home Delivery' : 'Shop Pickup'
        } · ₹${order.totalAmount.toFixed(2)}`,
        timestamp: stamp,
        read: readIds.has(id),
        actionLabel: 'Track order',
        target: { type: 'customer-tab', tab: 'orders' },
      });
    }

    // 3. Enquiry replies & status changes
    for (const enq of enquiries.slice(0, 15)) {
      const statusNorm = (enq.status as string) === 'Replied' ? 'Responded' : enq.status;
      if (enq.replyMessage || statusNorm === 'Responded' || statusNorm === 'Closed') {
        const stamp = enq.repliedAt || enq.closedAt || enq.createdAt;
        const id = `enq-${enq.id}-${statusNorm}-${stamp.slice(0, 16)}`;
        list.push({
          id,
          kind: 'enquiry',
          title:
            enq.replyMessage && statusNorm !== 'Closed'
              ? `${enq.shopName} replied to your enquiry`
              : `Enquiry ${statusNorm.toLowerCase()}: ${enq.shopName}`,
          body: enq.replyMessage || enq.topic,
          timestamp: stamp,
          read: readIds.has(id),
          actionLabel: 'View reply',
          target: { type: 'customer-tab', tab: 'enquiries' },
        });
      }
    }

    // 4. Followed / favourite shops new offers & campaigns
    if (favouriteShopIds.length > 0) {
      const favSet = new Set(favouriteShopIds.filter((sid) => !mutedShopIds.has(sid)));
      for (const offer of activeOffers) {
        if (!favSet.has(offer.shopId) || offer.isExpired || offer.status !== 'Active') continue;
        const id = `fav-offer-${offer.id}`;
        list.push({
          id,
          kind: 'offer',
          title: `New offer from ${offer.shopName || 'a followed shop'}`,
          body: `${offer.title}${offer.code ? ` · Code: ${offer.code}` : ''}`,
          timestamp: offer.createdAt || new Date().toISOString(),
          read: readIds.has(id),
          actionLabel: 'View deal',
          target: { type: 'shop', shopId: offer.shopId },
        });
      }
      for (const promo of recentPromos) {
        if (!favSet.has(promo.shopId)) continue;
        const id = `fav-promo-${promo.id}`;
        list.push({
          id,
          kind: 'offer',
          title: `${promo.postType} from ${promo.shopName}`,
          body: `${promo.productName}${promo.discountText ? ` · ${promo.discountText}` : ''}`,
          timestamp: promo.createdAt || new Date().toISOString(),
          read: readIds.has(id),
          actionLabel: 'View shop',
          target: { type: 'shop', shopId: promo.shopId },
        });
      }
    }

    // Sort newest first, keeping cart reminder prominent when unread
    return list.sort((a, b) => {
      if (a.kind === 'cart' && !a.read && !(b.kind === 'cart' && !b.read)) return -1;
      if (b.kind === 'cart' && !b.read && !(a.kind === 'cart' && !a.read)) return 1;
      return new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime();
    });
  }, [activeOffers, cartCount, cartItems, cartSavedAt, enquiries, favouriteShopIds, mutedShopIds, orders, readIds, recentPromos]);

  // Surface a live toast ONLY when polling catches a brand-new order update or enquiry reply
  useEffect(() => {
    const currentOrderEnq = notifications.filter((n) => n.kind === 'order' || n.kind === 'enquiry');
    const currentIds = new Set(currentOrderEnq.map((n) => n.id));
    if (prevSnapshotIdsRef.current === null) {
      if (lastSyncedAt !== null) {
        prevSnapshotIdsRef.current = currentIds;
      }
      return;
    }
    const brandNew = currentOrderEnq.find((n) => !n.read && !prevSnapshotIdsRef.current!.has(n.id));
    prevSnapshotIdsRef.current = currentIds;
    if (brandNew) {
      setLiveToast(brandNew);
      const t = window.setTimeout(() => {
        setLiveToast((prev) => (prev?.id === brandNew.id ? null : prev));
      }, 6500);
      return () => window.clearTimeout(t);
    }
  }, [notifications, lastSyncedAt]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications]
  );

  const markRead = useCallback(
    (id: string) => {
      setReadIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        writeJsonArray(readKey, Array.from(next));
        return next;
      });
    },
    [readKey]
  );

  const markAllRead = useCallback(() => {
    const next = new Set(readIds);
    for (const n of notifications) next.add(n.id);
    setReadIds(next);
    writeJsonArray(readKey, Array.from(next));
  }, [notifications, readIds, readKey]);

  const dismissToast = useCallback(() => setLiveToast(null), []);

  return {
    notifications,
    unreadCount,
    refreshing,
    lastSyncedAt,
    cartSavedAt,
    liveToast,
    realtimeState,
    dismissToast,
    refresh: fetchSignals,
    markRead,
    markAllRead,
  };
}
