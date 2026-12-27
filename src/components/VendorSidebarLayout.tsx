import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../context/AppContext';
import { useVendor } from '../context/VendorContext';
import type { OwnershipStatus, PageRoute, ShopStatus } from '../types';
import { useRealtimeEvents, sendBrowserNotification } from '../hooks/useRealtimeEvents';
import { ResilientImage } from './ResilientImage';
import { SetPasswordCard } from './SetPasswordCard';
import { ThemeToggle } from './ThemeToggle';

interface VendorSidebarLayoutProps {
  activeSection:
    | 'vendor-dashboard'
    | 'vendor-claim'
    | 'vendor-products'
    | 'vendor-delivery'
    | 'vendor-orders'
    | 'vendor-offers'
    | 'vendor-promotions'
    | 'vendor-enquiries'
    | 'vendor-analytics';
  headerTitle: string;
  headerRight?: React.ReactNode;
  children: React.ReactNode;
}

interface LiveVendorAlert {
  id: string;
  kind: 'order' | 'enquiry';
  title: string;
  body: string;
  route: PageRoute;
}

const CHECKLIST_DISMISS_PREFIX = 'nearnest_vendor_checklist_hidden_';
const SOUND_MUTE_KEY = 'nearnest_vendor_alert_muted';

function playSubtleChime(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.35);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.36);
  } catch {
    // Ignore autoplay restrictions
  }
}

function renderOwnershipLabel(ownership: OwnershipStatus) {
  const tone =
    ownership === 'Verified'
      ? 'text-light-secondary'
      : ownership === 'Verification Rejected'
      ? 'text-light-error'
      : ownership === 'Verification Pending'
      ? 'text-light-primary'
      : 'text-light-on-surface-variant';
  return <span className={`font-label text-label-sm ${tone}`}>Ownership: {ownership}</span>;
}

function renderStatusBadge(status: ShopStatus) {
  switch (status) {
    case 'active':
      return (
        <span className="inline-block px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
          Active listing
        </span>
      );
    case 'pending':
      return (
        <span className="inline-block px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
          Pending approval
        </span>
      );
    case 'inactive':
      return (
        <span className="inline-block px-2 py-0.5 rounded-full bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
          Inactive
        </span>
      );
    case 'suspended':
      return (
        <span className="inline-block px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm">
          Suspended
        </span>
      );
    case 'rejected':
      return (
        <span className="inline-block px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm">
          Rejected
        </span>
      );
  }
}

export const VendorSidebarLayout: React.FC<VendorSidebarLayoutProps> = ({
  activeSection,
  headerTitle,
  headerRight,
  children,
}) => {
  const { sessionUser, authLoading, navigate, logout } = useApp();
  const {
    vendorShops,
    activeShop,
    canManageActiveShop,
    isPendingDetailsShop,
    selectedShopId,
    setSelectedShopId,
    vendorEnquiries,
    vendorClaims,
    vendorPromotions,
    vendorOrders,
    loadingVendor,
    vendorError,
    reloadVendorData,
  } = useVendor();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);
  const [liveAlert, setLiveAlert] = useState<LiveVendorAlert | null>(null);
  const [soundMuted, setSoundMuted] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(SOUND_MUTE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [checklistHidden, setChecklistHidden] = useState(false);

  const seenPendingOrderIdsRef = useRef<Set<string> | null>(null);
  const seenNewEnquiryIdsRef = useRef<Set<string> | null>(null);

  useEffect(() => {
    if (!activeShop?.id) return;
    try {
      setChecklistHidden(
        window.localStorage.getItem(`${CHECKLIST_DISMISS_PREFIX}${activeShop.id}`) === '1'
      );
    } catch {
      setChecklistHidden(false);
    }
  }, [activeShop?.id]);

  // Instant real-time SSE updates for vendor orders
  const realtimeState = useRealtimeEvents({
    enabled: Boolean(sessionUser && sessionUser.role === 'vendor'),
    onOrderEvent: (evt) => {
      if (evt.type === 'order:created') {
        const title = `New order ${evt.orderNumber}`;
        const body = `${evt.customerName} placed a ₹${evt.totalAmount.toFixed(0)} ${evt.fulfillmentType} order.`;
        setLiveAlert({
          id: `rt_order_${evt.orderId}`,
          kind: 'order',
          title,
          body,
          route: 'vendor-orders',
        });
        seenPendingOrderIdsRef.current?.add(evt.orderId);
        if (!soundMuted) playSubtleChime();
        sendBrowserNotification(title, body);
      } else if (evt.status === 'Cancelled') {
        const title = `Order cancelled: ${evt.orderNumber}`;
        const body = `${evt.customerName} cancelled their ₹${evt.totalAmount.toFixed(0)} order.`;
        setLiveAlert({
          id: `rt_order_cancel_${evt.orderId}`,
          kind: 'order',
          title,
          body,
          route: 'vendor-orders',
        });
        if (!soundMuted) playSubtleChime();
        sendBrowserNotification(title, body);
      }
      reloadVendorData(true);
    },
    onReconnect: () => {
      reloadVendorData(true);
    },
  });

  // Fallback silent background polling every 30s for enquiries & order safety net
  useEffect(() => {
    if (!sessionUser || sessionUser.role !== 'vendor') return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        reloadVendorData(true);
      }
    }, 30000);
    return () => window.clearInterval(interval);
  }, [sessionUser, reloadVendorData]);

  // Detect brand-new Pending orders or New enquiries after initial load
  useEffect(() => {
    if (loadingVendor || !activeShop) return;
    const pendingOrders = vendorOrders.filter(
      (o) => o.shopId === activeShop.id && o.status === 'Pending'
    );
    const newEnquiries = vendorEnquiries.filter(
      (e) => e.shopId === activeShop.id && e.status === 'New'
    );

    if (seenPendingOrderIdsRef.current === null) {
      seenPendingOrderIdsRef.current = new Set(pendingOrders.map((o) => o.id));
    } else {
      const freshOrder = pendingOrders.find((o) => !seenPendingOrderIdsRef.current!.has(o.id));
      if (freshOrder) {
        setLiveAlert({
          id: `order_${freshOrder.id}`,
          kind: 'order',
          title: `New order ${freshOrder.orderNumber}`,
          body: `${freshOrder.customerName} placed a ₹${freshOrder.totalAmount.toFixed(0)} ${freshOrder.fulfillmentType} order.`,
          route: 'vendor-orders',
        });
        if (!soundMuted) playSubtleChime();
      }
      pendingOrders.forEach((o) => seenPendingOrderIdsRef.current!.add(o.id));
    }

    if (seenNewEnquiryIdsRef.current === null) {
      seenNewEnquiryIdsRef.current = new Set(newEnquiries.map((e) => e.id));
    } else {
      const freshEnquiry = newEnquiries.find((e) => !seenNewEnquiryIdsRef.current!.has(e.id));
      if (freshEnquiry) {
        setLiveAlert({
          id: `enq_${freshEnquiry.id}`,
          kind: 'enquiry',
          title: 'New customer enquiry',
          body: `${freshEnquiry.customerName}: ${freshEnquiry.message.slice(0, 75)}`,
          route: 'vendor-enquiries',
        });
        if (!soundMuted) playSubtleChime();
      }
      newEnquiries.forEach((e) => seenNewEnquiryIdsRef.current!.add(e.id));
    }
  }, [loadingVendor, activeShop, vendorOrders, vendorEnquiries, soundMuted]);

  const unreadCount = activeShop
    ? vendorEnquiries.filter((e) => e.shopId === activeShop.id && e.status === 'New').length
    : 0;
  const pendingOrdersCount = activeShop
    ? vendorOrders.filter((o) => o.shopId === activeShop.id && o.status === 'Pending').length
    : 0;
  const pendingClaimsCount = vendorClaims.filter((c) => c.status === 'Verification Pending').length;
  const activeShopPromosCount = activeShop
    ? vendorPromotions.filter((p) => p.shopId === activeShop.id).length
    : 0;

  const setupChecklist = useMemo(() => {
    if (!activeShop) return [];
    const hasDetails = Boolean(
      activeShop.ownerName &&
        activeShop.mobileNumber &&
        activeShop.openingHours &&
        activeShop.location?.city
    );
    const hasPhotos = (activeShop.images || []).length > 0;
    const isVerified = activeShop.ownershipStatus === 'Verified';
    const hasStockedProduct = (activeShop.products || []).some(
      (p) => (p.stockQty ?? 0) > 0 && p.availability !== 'Out of stock'
    );
    const hasFulfillment = Boolean(
      activeShop.deliverySettings?.deliveryEnabled || activeShop.deliverySettings?.pickupEnabled
    );
    const hasDeal =
      (activeShop.offers || []).some((o) => o.status === 'Active') || activeShopPromosCount > 0;

    return [
      { label: 'Storefront details & hours', done: hasDetails, route: 'vendor-dashboard' as PageRoute },
      { label: 'Upload shop photo / logo', done: hasPhotos, route: 'vendor-dashboard' as PageRoute },
      { label: 'Verify shop ownership', done: isVerified, route: 'vendor-claim' as PageRoute },
      { label: 'Add at least 1 in-stock item', done: hasStockedProduct, route: 'vendor-products' as PageRoute },
      { label: 'Enable delivery or pickup', done: hasFulfillment, route: 'vendor-delivery' as PageRoute },
      { label: 'Publish an offer or deal', done: hasDeal, route: 'vendor-offers' as PageRoute },
    ];
  }, [activeShop, activeShopPromosCount]);

  const completedChecklistCount = setupChecklist.filter((c) => c.done).length;
  const showSetupChecklist =
    Boolean(activeShop) &&
    !checklistHidden &&
    completedChecklistCount < setupChecklist.length;

  const navItems: { route: PageRoute; icon: string; label: string; badge?: number }[] = [
    { route: 'vendor-dashboard', icon: 'store', label: 'Shop Profile' },
    { route: 'vendor-products', icon: 'inventory_2', label: 'Products & Stock' },
    { route: 'vendor-delivery', icon: 'local_shipping', label: 'Delivery & Pickup' },
    {
      route: 'vendor-orders',
      icon: 'receipt_long',
      label: 'Orders Queue',
      badge: pendingOrdersCount,
    },
    { route: 'vendor-offers', icon: 'local_offer', label: 'Offers & Coupons' },
    {
      route: 'vendor-promotions',
      icon: 'campaign',
      label: 'Promotion Studio',
      badge: activeShopPromosCount,
    },
    {
      route: 'vendor-enquiries',
      icon: 'mail',
      label: 'Customer Enquiries',
      badge: unreadCount,
    },
    {
      route: 'vendor-claim',
      icon: 'verified_user',
      label: 'Claim & Verification',
      badge: pendingClaimsCount,
    },
    { route: 'vendor-analytics', icon: 'bar_chart', label: 'Analytics' },
  ];

  const handleNavClick = (route: PageRoute) => {
    setDrawerOpen(false);
    navigate(route);
  };

  const toggleSound = () => {
    setSoundMuted((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SOUND_MUTE_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  const dismissChecklist = () => {
    if (!activeShop?.id) return;
    setChecklistHidden(true);
    try {
      window.localStorage.setItem(`${CHECKLIST_DISMISS_PREFIX}${activeShop.id}`, '1');
    } catch {
      // ignore
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-surface-container-low text-light-on-surface font-body">
        <p className="font-body text-body-md text-light-on-surface-variant">
          Checking shop owner session...
        </p>
      </div>
    );
  }

  if (!sessionUser || sessionUser.role !== 'vendor') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-surface-container-low p-6 text-light-on-surface font-body">
        <div className="max-w-md w-full bg-light-surface border border-light-outline-variant rounded-lg p-8 text-center shadow-sm">
          <span className="material-symbols-outlined text-4xl text-light-primary mb-2">
            storefront
          </span>
          <h1 className="font-headline text-headline-md text-light-on-surface mb-2">
            Vendor Sign In Required
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant mb-6">
            {sessionUser
              ? `You are currently signed in with a ${sessionUser.role} account. Sign in with a vendor account or register a shop to access the Vendor Portal.`
              : 'Sign in with your vendor account or register a new local shop to open the portal.'}
          </p>
          <div className="flex flex-col sm:flex-row gap-3 justify-center">
            <button
              type="button"
              onClick={() => navigate('vendor-login')}
              className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container cursor-pointer"
            >
              Sign in as vendor
            </button>
            <button
              type="button"
              onClick={() => navigate('vendor-register')}
              className="px-5 py-2.5 rounded border border-light-outline-variant font-label text-label-lg text-light-primary hover:bg-light-surface-container-low cursor-pointer"
            >
              Register a shop
            </button>
          </div>
        </div>
      </div>
    );
  }

  const sidebarContent = (
    <>
      <div>
        <div className="h-16 px-5 border-b border-light-outline-variant flex items-center justify-between">
          <button
            type="button"
            onClick={() => handleNavClick('home')}
            className="flex items-center gap-2.5 text-light-primary cursor-pointer"
          >
            <span className="w-8 h-8 rounded bg-light-primary text-light-on-primary flex items-center justify-center">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                storefront
              </span>
            </span>
            <span className="font-headline text-title-lg text-light-on-surface">NearNest</span>
          </button>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close vendor menu"
            className="lg:hidden p-1.5 rounded text-light-on-surface-variant hover:bg-light-surface-container-low cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              close
            </span>
          </button>
          <span className="hidden lg:inline-block px-2 py-0.5 rounded-full bg-light-surface-container text-light-primary font-label text-label-sm">
            Vendor
          </span>
        </div>

        <div className="p-4 border-b border-light-outline-variant flex flex-col gap-2">
          <p className="font-label text-label-sm text-light-outline uppercase tracking-wider">
            Active Shop
          </p>
          {vendorShops.length > 1 ? (
            <select
              aria-label="Select shop"
              value={selectedShopId}
              onChange={(e) => {
                seenPendingOrderIdsRef.current = null;
                seenNewEnquiryIdsRef.current = null;
                setSelectedShopId(e.target.value);
              }}
              className="w-full rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-title text-title-sm text-light-on-surface focus:border-light-primary focus:outline-none"
            >
              {vendorShops.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : (
            <p className="font-title text-title-sm text-light-on-surface truncate">
              {activeShop?.name || 'No shop registered'}
            </p>
          )}
          {activeShop && (
            <div className="flex flex-col gap-1">
              <div>{renderStatusBadge(activeShop.status)}</div>
              <div>{renderOwnershipLabel(activeShop.ownershipStatus || 'Unclaimed')}</div>
            </div>
          )}
        </div>

        <nav aria-label="Shop Owner Navigation" className="p-3 flex flex-col gap-1">
          {navItems.map((item) => {
            const isActive = activeSection === item.route;
            return (
              <button
                key={item.route}
                type="button"
                onClick={() => handleNavClick(item.route)}
                className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded font-label text-label-lg transition-colors duration-state-change cursor-pointer whitespace-nowrap ${
                  isActive
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:bg-light-surface-container-low hover:text-light-on-surface'
                }`}
              >
                <span className="flex items-center gap-3">
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </span>
                {typeof item.badge === 'number' && item.badge > 0 && (
                  <span className="inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-light-secondary text-light-on-secondary font-label text-label-sm tabular-nums">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="flex flex-col gap-1 p-3 border-t border-light-outline-variant">
        {activeShop && (
          <button
            type="button"
            onClick={() => {
              setDrawerOpen(false);
              navigate('business-details', { businessId: activeShop.id });
            }}
            className="flex items-center gap-3 px-3 py-2 rounded text-light-primary hover:bg-light-surface-container-low font-label text-label-md cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              open_in_new
            </span>
            <span>View shop page</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => handleNavClick('vendor-register')}
          className="flex items-center gap-3 px-3 py-2 rounded text-light-on-surface-variant hover:bg-light-surface-container-low font-label text-label-md cursor-pointer"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            add_business
          </span>
          <span>Register another shop</span>
        </button>
        <ThemeToggle variant="menu" />
        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false);
            setPasswordModalOpen(true);
          }}
          className="flex items-center gap-3 px-3 py-2 rounded text-light-on-surface-variant hover:bg-light-surface-container-low font-label text-label-md cursor-pointer"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            lock
          </span>
          <span>Account &amp; Password</span>
        </button>
        <button
          type="button"
          onClick={() => {
            setDrawerOpen(false);
            logout();
          }}
          className="flex items-center gap-3 px-3 py-2 rounded text-light-on-surface-variant hover:bg-light-surface-container-low font-label text-label-md cursor-pointer"
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            logout
          </span>
          <span>Sign out</span>
        </button>
      </div>
    </>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-light-surface-container-low text-light-on-surface font-body">
      {/* Desktop Persistent Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-light-surface border-r border-light-outline-variant min-h-screen flex-col justify-between">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-Over Menu Drawer */}
      {drawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            onClick={() => setDrawerOpen(false)}
            className="fixed inset-0 bg-light-on-surface/50"
            aria-hidden="true"
          />
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Vendor navigation menu"
            className="relative z-10 w-72 max-w-[85vw] bg-light-surface h-full flex flex-col justify-between overflow-y-auto shadow-xl"
          >
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-20 h-16 bg-light-surface border-b border-light-outline-variant px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open vendor menu"
              className="lg:hidden relative inline-flex items-center justify-center w-10 h-10 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                menu
              </span>
              {pendingOrdersCount + unreadCount > 0 && (
                <span className="absolute top-1.5 right-1.5 w-2.5 h-2.5 rounded-full bg-light-error" />
              )}
            </button>
            <h1 className="font-headline text-title-lg sm:text-headline-md text-light-on-surface truncate">
              {headerTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {realtimeState === 'live' && (
              <span
                title="Connected to real-time order updates"
                className="hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-success-container text-on-success-container font-label text-[11px]"
              >
                <span className="w-1.5 h-1.5 rounded-full bg-light-secondary animate-pulse" aria-hidden="true" />
                Live
              </span>
            )}
            <button
              type="button"
              onClick={toggleSound}
              title={soundMuted ? 'Unmute new order alert sound' : 'Mute new order alert sound'}
              aria-label={soundMuted ? 'Unmute alerts' : 'Mute alerts'}
              className="hidden sm:inline-flex items-center justify-center w-9 h-9 rounded border border-light-outline-variant text-light-on-surface-variant hover:text-light-primary hover:border-light-primary cursor-pointer"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                {soundMuted ? 'notifications_off' : 'notifications_active'}
              </span>
            </button>
            {headerRight}
            <ResilientImage
              src={activeShop?.images?.[0]?.imageUrl || ''}
              alt={activeShop?.ownerName || sessionUser.name}
              fallbackIcon="person"
              className="hidden sm:block w-9 h-9 rounded-full object-cover border border-light-outline-variant shrink-0"
            />
          </div>
        </header>

        {loadingVendor ? (
          <main className="flex-1 p-6 max-w-5xl w-full mx-auto">
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-8 text-center font-body text-body-md text-light-on-surface-variant">
              Loading your shop workspace from database...
            </div>
          </main>
        ) : vendorError ? (
          <main className="flex-1 p-6 max-w-5xl w-full mx-auto">
            <div className="bg-light-error-container/50 border border-light-outline-variant rounded-md p-6 flex items-center justify-between gap-4">
              <p className="font-body text-body-md text-light-on-error-container">{vendorError}</p>
              <button
                type="button"
                onClick={() => reloadVendorData()}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
              >
                Retry
              </button>
            </div>
          </main>
        ) : !activeShop && activeSection === 'vendor-claim' ? (
          children
        ) : !activeShop ? (
          <main className="flex-1 p-6 max-w-4xl w-full mx-auto">
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-10 text-center">
              <span className="material-symbols-outlined text-4xl text-light-outline mb-2">
                store_mall_directory
              </span>
              <h2 className="font-headline text-headline-sm text-light-on-surface mb-2">
                No verified business linked to your account yet
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant mb-6">
                Claim an existing listing in the NearNest directory and submit ownership proof, or
                register a new shop for administrator approval.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate('vendor-claim')}
                  className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container cursor-pointer"
                >
                  Claim Existing Business
                </button>
                <button
                  type="button"
                  onClick={() => navigate('vendor-register')}
                  className="px-5 py-2.5 rounded border border-light-outline-variant font-label text-label-lg text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                >
                  Register a New Shop
                </button>
              </div>
            </div>
          </main>
        ) : (
          <>
            {!canManageActiveShop && activeSection !== 'vendor-claim' && (
              <div className="mx-4 sm:mx-6 mt-5 px-4 py-3 rounded-md border border-light-outline-variant bg-warning-container/70 text-on-warning-container font-body text-body-sm flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-title-md shrink-0">
                    {isPendingDetailsShop ? 'edit_note' : 'verified_user'}
                  </span>
                  {isPendingDetailsShop ? (
                    <span>
                      <strong>Status: Pending Details</strong> · Complete mandatory storefront fields in Shop Profile to activate your listing.
                    </span>
                  ) : activeShop.approvalStatus === 'FLAGGED_REVIEW' ? (
                    <span>
                      <strong>Status: Flagged for Review</strong> ·{' '}
                      {activeShop.flagReason || 'Your registration was queued for manual administrator review.'}
                    </span>
                  ) : (
                    <span>
                      <strong className="capitalize">Listing: {activeShop.status}</strong>
                      {' · '}
                      <strong>Ownership: {activeShop.ownershipStatus || 'Unclaimed'}</strong>.
                      Managing catalog, orders, and promotions unlocks once active &amp; verified.
                    </span>
                  )}
                </div>
                {isPendingDetailsShop ? (
                  activeSection !== 'vendor-dashboard' && (
                    <button
                      type="button"
                      onClick={() => navigate('vendor-dashboard')}
                      className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                    >
                      Complete Profile
                    </button>
                  )
                ) : (
                  activeShop.ownershipStatus !== 'Verified' && (
                    <button
                      type="button"
                      onClick={() => navigate('vendor-claim')}
                      className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                    >
                      Manage Verification
                    </button>
                  )
                )}
              </div>
            )}

            {/* Quick Setup Checklist */}
            {showSetupChecklist && (
              <section className="mx-4 sm:mx-6 mt-4 bg-light-surface border border-light-outline-variant rounded-md p-4">
                <div className="flex items-center justify-between gap-3 mb-2.5">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="material-symbols-outlined text-title-md text-light-primary shrink-0" aria-hidden="true">
                      checklist
                    </span>
                    <h2 className="font-title text-title-sm text-light-on-surface truncate">
                      Shop setup checklist ({completedChecklistCount}/{setupChecklist.length} complete)
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={dismissChecklist}
                    className="font-label text-label-sm text-light-outline hover:text-light-on-surface cursor-pointer whitespace-nowrap"
                  >
                    Hide
                  </button>
                </div>
                <div className="w-full h-1.5 bg-light-surface-container rounded-full overflow-hidden mb-3">
                  <div
                    className="h-full bg-light-secondary transition-all"
                    style={{
                      width: `${Math.round((completedChecklistCount / setupChecklist.length) * 100)}%`,
                    }}
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {setupChecklist.map((step) => (
                    <button
                      key={step.label}
                      type="button"
                      onClick={() => navigate(step.route)}
                      disabled={step.done}
                      className={`flex items-center gap-2 text-left px-2.5 py-1.5 rounded border text-body-sm transition-colors ${
                        step.done
                          ? 'border-transparent bg-light-surface-container-low text-light-outline line-through cursor-default'
                          : 'border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-primary cursor-pointer'
                      }`}
                    >
                      <span
                        className={`material-symbols-outlined text-body-md shrink-0 ${
                          step.done ? 'text-light-secondary' : 'text-light-primary'
                        }`}
                        aria-hidden="true"
                      >
                        {step.done ? 'check_circle' : 'radio_button_unchecked'}
                      </span>
                      <span className="truncate">{step.label}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}

            {children}
          </>
        )}
      </div>

      {/* Live Vendor Order / Enquiry Alert Toast */}
      {liveAlert && (
        <div
          role="status"
          className="fixed bottom-4 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm bg-light-surface border-2 border-light-primary rounded-lg p-4 shadow-xl flex items-start gap-3"
        >
          <span className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              {liveAlert.kind === 'order' ? 'receipt_long' : 'mail'}
            </span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-title text-title-sm text-light-on-surface">{liveAlert.title}</p>
            <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2 mt-0.5">
              {liveAlert.body}
            </p>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  const target = liveAlert.route;
                  setLiveAlert(null);
                  navigate(target);
                }}
                className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
              >
                Open {liveAlert.kind === 'order' ? 'orders' : 'enquiries'}
              </button>
              <button
                type="button"
                onClick={() => setLiveAlert(null)}
                className="font-label text-label-sm text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {passwordModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Account password settings"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setPasswordModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-5 shadow-xl flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-headline text-headline-sm text-light-on-surface">
                Account &amp; Password
              </span>
              <button
                type="button"
                aria-label="Close password settings"
                onClick={() => setPasswordModalOpen(false)}
                className="p-1 rounded text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <SetPasswordCard compact />
          </div>
        </div>
      )}
    </div>
  );
};
