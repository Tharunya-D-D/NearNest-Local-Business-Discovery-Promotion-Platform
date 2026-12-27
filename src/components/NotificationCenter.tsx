import React, { useEffect, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import {
  formatRelativeTime,
  type InAppNotification,
  type NotificationKind,
} from '../hooks/useNotifications';

import {
  getBrowserNotificationsEnabled,
  setBrowserNotificationsEnabled,
  type RealtimeConnectionState,
} from '../hooks/useRealtimeEvents';

interface NotificationCenterProps {
  notifications: InAppNotification[];
  unreadCount: number;
  refreshing: boolean;
  lastSyncedAt: number | null;
  realtimeState?: RealtimeConnectionState;
  onRefresh: () => void;
  onMarkRead: (id: string) => void;
  onMarkAllRead: () => void;
}

const KIND_META: Record<NotificationKind, { icon: string; colorClass: string }> = {
  order: { icon: 'local_shipping', colorClass: 'text-light-primary bg-light-surface-container' },
  enquiry: { icon: 'mark_chat_read', colorClass: 'text-light-secondary bg-light-secondary-container/50' },
  offer: { icon: 'local_offer', colorClass: 'text-light-tertiary bg-light-tertiary-container/60' },
  cart: { icon: 'shopping_cart_checkout', colorClass: 'text-light-primary bg-light-surface-container' },
};

type FilterTab = 'all' | 'unread' | 'order' | 'offer' | 'cart';

export const NotificationCenter: React.FC<NotificationCenterProps> = ({
  notifications,
  unreadCount,
  refreshing,
  lastSyncedAt,
  realtimeState = 'offline',
  onRefresh,
  onMarkRead,
  onMarkAllRead,
}) => {
  const { navigate, sessionUser } = useApp();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<FilterTab>('all');
  const [browserAlertsOn, setBrowserAlertsOn] = useState<boolean>(() =>
    typeof window !== 'undefined' &&
    'Notification' in window &&
    Notification.permission === 'granted' &&
    getBrowserNotificationsEnabled()
  );
  const containerRef = useRef<HTMLDivElement>(null);

  const toggleBrowserAlerts = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (browserAlertsOn) {
      setBrowserNotificationsEnabled(false);
      setBrowserAlertsOn(false);
      return;
    }
    const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
    const ok = perm === 'granted';
    setBrowserNotificationsEnabled(ok);
    setBrowserAlertsOn(ok);
  };

  useEffect(() => {
    if (!open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const filtered = notifications.filter((n) => {
    if (tab === 'unread') return !n.read;
    if (tab === 'order') return n.kind === 'order' || n.kind === 'enquiry';
    if (tab === 'offer') return n.kind === 'offer';
    if (tab === 'cart') return n.kind === 'cart';
    return true;
  });

  const handleOpenItem = (item: InAppNotification) => {
    onMarkRead(item.id);
    setOpen(false);
    if (item.target.type === 'customer-tab') {
      navigate('customer-profile', { customerTab: item.target.tab });
    } else if (item.target.type === 'shop') {
      navigate('business-details', { businessId: item.target.shopId });
    } else if (item.target.type === 'cart') {
      navigate('cart-checkout');
    } else {
      navigate('nearby-offers');
    }
  };

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          if (!open) onRefresh();
        }}
        aria-label={`Notifications (${unreadCount} unread)`}
        aria-expanded={open}
        className="relative inline-flex items-center justify-center w-9 h-9 sm:w-10 sm:h-10 rounded border border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-primary hover:bg-light-surface-container-low transition-colors cursor-pointer"
      >
        <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
          {unreadCount > 0 ? 'notifications_active' : 'notifications'}
        </span>
        {unreadCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-light-error text-light-on-error font-label text-[10px] leading-[18px] text-center tabular-nums">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 mt-2 w-[calc(100vw-2rem)] sm:w-96 max-h-[75vh] flex flex-col bg-light-surface border border-light-outline-variant rounded-lg shadow-xl z-50 overflow-hidden"
        >
          <div className="px-4 py-3 border-b border-light-outline-variant flex items-center justify-between gap-2 bg-light-surface-container-low">
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-title text-title-sm text-light-on-surface">Notifications</h2>
                {realtimeState === 'live' && (
                  <span className="inline-flex items-center gap-1 font-label text-[10px] text-light-secondary">
                    <span className="w-1.5 h-1.5 rounded-full bg-light-secondary animate-pulse" aria-hidden="true" />
                    Live
                  </span>
                )}
              </div>
              <p className="font-body text-[11px] text-light-on-surface-variant tabular-nums">
                {lastSyncedAt ? `Updated ${formatRelativeTime(lastSyncedAt)}` : 'Live alerts'}
              </p>
            </div>
            <div className="flex items-center gap-1.5">
              {typeof window !== 'undefined' && 'Notification' in window && sessionUser && (
                <button
                  type="button"
                  onClick={toggleBrowserAlerts}
                  title={browserAlertsOn ? 'Disable desktop order alerts' : 'Enable desktop order alerts'}
                  aria-label={browserAlertsOn ? 'Disable desktop alerts' : 'Enable desktop alerts'}
                  className={`p-1.5 rounded hover:bg-light-surface-variant cursor-pointer ${
                    browserAlertsOn ? 'text-light-secondary' : 'text-light-outline'
                  }`}
                >
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    {browserAlertsOn ? 'notifications_active' : 'add_alert'}
                  </span>
                </button>
              )}
              <button
                type="button"
                onClick={onRefresh}
                disabled={refreshing}
                aria-label="Refresh notifications"
                className="p-1.5 rounded hover:bg-light-surface-variant text-light-primary cursor-pointer disabled:opacity-50"
              >
                <span
                  className={`material-symbols-outlined text-title-sm ${refreshing ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                >
                  refresh
                </span>
              </button>
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllRead}
                  className="font-label text-label-sm text-light-primary hover:underline cursor-pointer whitespace-nowrap"
                >
                  Mark all read
                </button>
              )}
            </div>
          </div>

          <div className="px-3 py-2 border-b border-light-outline-variant flex items-center gap-1 overflow-x-auto bg-light-surface">
            {(
              [
                ['all', 'All'],
                ['unread', `Unread (${unreadCount})`],
                ['order', 'Orders & Replies'],
                ['offer', 'Offers'],
                ['cart', 'Cart'],
              ] as [FilterTab, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setTab(key)}
                className={`px-2.5 py-1 rounded font-label text-label-sm whitespace-nowrap cursor-pointer transition-colors ${
                  tab === key
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-light-outline-variant">
            {filtered.length === 0 ? (
              <div className="p-6 text-center flex flex-col items-center gap-2">
                <span className="material-symbols-outlined text-headline-md text-light-outline" aria-hidden="true">
                  notifications_none
                </span>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  {sessionUser?.role === 'customer'
                    ? 'No alerts in this view yet. Save shops to receive offer updates and track orders here.'
                    : 'Sign in as a customer to receive order updates, enquiry replies, and followed-shop deals.'}
                </p>
                {!sessionUser && (
                  <button
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      navigate('customer-login');
                    }}
                    className="mt-1 px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer"
                  >
                    Customer sign in
                  </button>
                )}
              </div>
            ) : (
              filtered.map((item) => {
                const meta = KIND_META[item.kind];
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOpenItem(item)}
                    className={`w-full text-left px-4 py-3 flex items-start gap-3 hover:bg-light-surface-container-low transition-colors cursor-pointer ${
                      item.read ? 'opacity-80' : 'bg-light-surface-container-lowest'
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded shrink-0 flex items-center justify-center ${meta.colorClass}`}
                    >
                      <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                        {meta.icon}
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p
                          className={`font-title text-title-sm leading-snug ${
                            item.read ? 'text-light-on-surface-variant' : 'text-light-on-surface'
                          }`}
                        >
                          {item.title}
                        </p>
                        {!item.read && (
                          <span
                            className="w-2 h-2 rounded-full bg-light-error shrink-0 mt-1.5"
                            aria-label="Unread"
                          />
                        )}
                      </div>
                      <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2 mt-0.5">
                        {item.body}
                      </p>
                      <div className="mt-1.5 flex items-center justify-between gap-2 font-label text-[11px]">
                        <span className="text-light-outline tabular-nums">
                          {formatRelativeTime(item.timestamp)}
                        </span>
                        <span className="text-light-primary">{item.actionLabel} →</span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
};
