import React, { useEffect, useState } from 'react';
import { MiniCartDrawer } from './MiniCartDrawer';
import { NotificationCenter } from './NotificationCenter';
import { OfflineIndicator, PWAInstallButton } from './PWAWidgets';
import { ThemeToggle } from './ThemeToggle';
import { useApp } from '../context/AppContext';
import { useNotifications } from '../hooks/useNotifications';
import type { PageRoute } from '../types';

interface PublicLayoutProps {
  activeNav?: 'home' | 'explore' | 'nearby-offers' | 'shorts' | 'favourites';
  children: React.ReactNode;
}

export const PublicLayout: React.FC<PublicLayoutProps> = ({ activeNav, children }) => {
  const { navigate, route, sessionUser, shops, logout, customerLocation, setLocationModalOpen, cartItems, cartCount } =
    useApp();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [miniCartOpen, setMiniCartOpen] = useState(false);
  const [showBackToTop, setShowBackToTop] = useState(false);

  useEffect(() => {
    const onScroll = () => setShowBackToTop(window.scrollY > 480);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  const cartSubtotal = cartItems.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);
  const {
    notifications,
    unreadCount,
    refreshing,
    lastSyncedAt,
    liveToast,
    realtimeState,
    dismissToast,
    refresh,
    markRead,
    markAllRead,
  } = useNotifications();

  const handleNav = (next: PageRoute) => {
    setMobileMenuOpen(false);
    navigate(next);
  };

  const locationDisplay =
    customerLocation.label ||
    [customerLocation.area, customerLocation.city, customerLocation.pinCode].filter(Boolean).join(', ') ||
    'Set location';

  return (
    <div className={`min-h-screen flex flex-col bg-light-surface text-light-on-surface font-body ${cartCount > 0 && route !== 'cart-checkout' ? 'pb-32 lg:pb-0' : 'pb-16 lg:pb-0'}`}>
      {/* Shared Public Header */}
      <header className="sticky top-0 z-30 bg-light-surface border-b border-light-outline-variant">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-3">
          <div className="flex items-center gap-6 min-w-0">
            <button
              type="button"
              onClick={() => handleNav('home')}
              className="flex items-center gap-2.5 text-light-primary cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-light-primary rounded"
            >
              <span className="w-9 h-9 rounded bg-light-primary text-light-on-primary flex items-center justify-center shrink-0">
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  storefront
                </span>
              </span>
              <span className="font-headline text-headline-sm text-light-on-surface tracking-tight">
                NearNest
              </span>
            </button>

            <button
              type="button"
              onClick={() => setLocationModalOpen(true)}
              title="Set your delivery & discovery location"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary text-left max-w-44 cursor-pointer shrink-0"
            >
              <span className="material-symbols-outlined text-title-sm text-light-secondary shrink-0" aria-hidden="true">
                location_on
              </span>
              <span className="font-label text-label-sm text-light-on-surface truncate">
                {locationDisplay}
              </span>
              <span className="material-symbols-outlined text-body-md text-light-outline shrink-0" aria-hidden="true">
                expand_more
              </span>
            </button>

            <nav aria-label="Primary" className="hidden lg:flex items-center gap-5">
              <button
                type="button"
                onClick={() => handleNav('home')}
                className={`font-label text-label-lg py-5 transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                  activeNav === 'home'
                    ? 'text-light-primary border-b-2 border-light-primary'
                    : 'text-light-on-surface-variant hover:text-light-primary'
                }`}
              >
                Home
              </button>
              <button
                type="button"
                onClick={() => handleNav('explore')}
                className={`font-label text-label-lg py-5 transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                  activeNav === 'explore'
                    ? 'text-light-primary border-b-2 border-light-primary'
                    : 'text-light-on-surface-variant hover:text-light-primary'
                }`}
              >
                Explore
              </button>
              <button
                type="button"
                onClick={() => handleNav('nearby-offers')}
                className={`font-label text-label-lg py-5 transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                  activeNav === 'nearby-offers'
                    ? 'text-light-primary border-b-2 border-light-primary'
                    : 'text-light-on-surface-variant hover:text-light-primary'
                }`}
              >
                Offers
              </button>
              <button
                type="button"
                onClick={() => handleNav('shorts')}
                className={`font-label text-label-lg py-5 transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                  activeNav === 'shorts'
                    ? 'text-light-primary border-b-2 border-light-primary'
                    : 'text-light-on-surface-variant hover:text-light-primary'
                }`}
              >
                Shorts
              </button>
              <button
                type="button"
                onClick={() => handleNav('customer-profile')}
                className={`font-label text-label-lg py-5 transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer ${
                  activeNav === 'favourites'
                    ? 'text-light-primary border-b-2 border-light-primary'
                    : 'text-light-on-surface-variant hover:text-light-primary'
                }`}
              >
                My Account
              </button>
            </nav>
          </div>

          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <ThemeToggle variant="icon" />
            <NotificationCenter
              notifications={notifications}
              unreadCount={unreadCount}
              refreshing={refreshing}
              lastSyncedAt={lastSyncedAt}
              realtimeState={realtimeState}
              onRefresh={refresh}
              onMarkRead={markRead}
              onMarkAllRead={markAllRead}
            />

            <button
              type="button"
              onClick={() => (route === 'cart-checkout' ? handleNav('cart-checkout') : setMiniCartOpen(true))}
              aria-label={`Shopping cart (${cartCount} items)`}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 sm:py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-on-surface hover:border-light-primary hover:bg-light-surface-container-low transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
                shopping_cart
              </span>
              <span className="hidden sm:inline">Cart</span>
              {cartCount > 0 && (
                <span className="px-1.5 py-0.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm tabular-nums leading-none">
                  {cartCount}
                </span>
              )}
            </button>

            <PWAInstallButton variant="header" />

            <button
              type="button"
              onClick={() =>
                handleNav(
                  sessionUser?.role === 'vendor' ? 'vendor-dashboard' : 'vendor-login'
                )
              }
              className="hidden md:inline-flex items-center px-2.5 py-2 rounded font-label text-label-md text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer"
            >
              Vendor portal
            </button>

            {sessionUser ? (
              <button
                type="button"
                onClick={() => logout()}
                className="inline-flex items-center px-3 py-1.5 sm:py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-primary hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign out
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleNav('customer-login')}
                className="inline-flex items-center px-3 py-1.5 sm:py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-primary hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer"
              >
                Sign in
              </button>
            )}

            <button
              type="button"
              onClick={() => handleNav('vendor-register')}
              className="hidden sm:inline-flex items-center justify-center gap-2 px-3.5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors duration-state-change whitespace-nowrap shrink-0 cursor-pointer"
            >
              List your business
            </button>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden inline-flex items-center justify-center w-10 h-10 rounded border border-light-outline-variant text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                {mobileMenuOpen ? 'close' : 'menu'}
              </span>
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <nav
            aria-label="Mobile Navigation"
            className="lg:hidden border-t border-light-outline-variant bg-light-surface px-6 py-3 flex flex-col gap-1"
          >
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                setLocationModalOpen(true);
              }}
              className="text-left px-3 py-2.5 rounded font-label text-label-lg text-light-secondary hover:bg-light-surface-container-low flex items-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                location_on
              </span>
              <span>Location: {locationDisplay}</span>
            </button>
            <button
              type="button"
              onClick={() => handleNav('home')}
              className="text-left px-3 py-2.5 rounded font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              Home
            </button>
            <button
              type="button"
              onClick={() => handleNav('explore')}
              className="text-left px-3 py-2.5 rounded font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              Explore
            </button>
            <button
              type="button"
              onClick={() => handleNav('nearby-offers')}
              className="text-left px-3 py-2.5 rounded font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              Nearby offers
            </button>
            <button
              type="button"
              onClick={() => handleNav('shorts')}
              className="text-left px-3 py-2.5 rounded font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              NearNest Shorts
            </button>
            <button
              type="button"
              onClick={() => handleNav('cart-checkout')}
              className="text-left px-3 py-2.5 rounded font-label text-label-lg text-light-primary hover:bg-light-surface-container-low cursor-pointer"
            >
              Cart &amp; Checkout ({cartCount})
            </button>
            <button
              type="button"
              onClick={() => handleNav('customer-profile')}
              className="text-left px-3 py-2.5 rounded font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              Orders, Favourites &amp; Account
            </button>
            <button
              type="button"
              onClick={() =>
                handleNav(sessionUser?.role === 'vendor' ? 'vendor-dashboard' : 'vendor-login')
              }
              className="text-left px-3 py-2.5 rounded font-label text-label-lg text-light-primary hover:bg-light-surface-container-low cursor-pointer"
            >
              Vendor portal
            </button>
            <button
              type="button"
              onClick={() => handleNav('vendor-register')}
              className="text-left px-3 py-2.5 rounded font-label text-label-lg text-light-primary hover:bg-light-surface-container-low cursor-pointer"
            >
              List your business
            </button>
            <button
              type="button"
              onClick={() =>
                handleNav(sessionUser?.role === 'admin' ? 'admin-dashboard' : 'admin-login')
              }
              className="text-left px-3 py-2.5 rounded font-label text-label-lg text-light-secondary hover:bg-light-surface-container-low cursor-pointer"
            >
              {sessionUser?.role === 'admin' ? 'Admin console' : 'Admin login'}
            </button>
            <ThemeToggle variant="menu" />
            <PWAInstallButton variant="menu" />
          </nav>
        )}
      </header>

      {children}

      {/* Shared Public Footer */}
      <footer data-no-print="true" className="bg-light-surface-container-low border-t border-light-outline-variant py-10">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-4 gap-8">
          <div>
            <div className="flex items-center gap-2 mb-3">
              <span className="w-8 h-8 rounded bg-light-primary text-light-on-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  storefront
                </span>
              </span>
              <span className="font-headline text-title-lg text-light-on-surface">NearNest</span>
            </div>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Connecting neighbors with local shops and independent service providers. Direct
              discovery without middlemen.
            </p>
          </div>
          <div>
            <h3 className="font-label text-label-lg text-light-on-surface mb-3">Discover</h3>
            <ul className="flex flex-col gap-2 font-body text-body-sm text-light-on-surface-variant">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('explore')}
                  className="hover:text-light-primary cursor-pointer"
                >
                  Explore local businesses
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('nearby-offers')}
                  className="hover:text-light-primary cursor-pointer"
                >
                  Nearby offers feed
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('shorts')}
                  className="hover:text-light-primary cursor-pointer"
                >
                  NearNest Shorts
                </button>
              </li>
              {shops[0] && (
                <li>
                  <button
                    type="button"
                    onClick={() => navigate('business-details', { businessId: shops[0].id })}
                    className="hover:text-light-primary cursor-pointer"
                  >
                    Featured storefront
                  </button>
                </li>
              )}
              <li>
                <button
                  type="button"
                  onClick={() => navigate('customer-profile')}
                  className="hover:text-light-primary cursor-pointer"
                >
                  Saved favourites &amp; enquiries
                </button>
              </li>
            </ul>
          </div>
          <div>
            <h3 className="font-label text-label-lg text-light-on-surface mb-3">For Shop Owners</h3>
            <ul className="flex flex-col gap-2 font-body text-body-sm text-light-on-surface-variant">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('vendor-register')}
                  className="hover:text-light-primary cursor-pointer"
                >
                  Register your shop
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() => navigate('vendor-login')}
                  className="hover:text-light-primary cursor-pointer"
                >
                  Owner sign in
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() =>
                    navigate(sessionUser?.role === 'vendor' ? 'vendor-dashboard' : 'vendor-login')
                  }
                  className="hover:text-light-primary cursor-pointer"
                >
                  Shop dashboard
                </button>
              </li>
            </ul>
          </div>
          <div>
            <h3 className="font-label text-label-lg text-light-on-surface mb-3">Platform</h3>
            <ul className="flex flex-col gap-2 font-body text-body-sm text-light-on-surface-variant">
              <li>
                <button
                  type="button"
                  onClick={() => navigate('customer-login')}
                  className="hover:text-light-primary cursor-pointer"
                >
                  Customer sign in
                </button>
              </li>
              <li>
                <button
                  type="button"
                  onClick={() =>
                    navigate(sessionUser?.role === 'admin' ? 'admin-dashboard' : 'admin-login')
                  }
                  className="hover:text-light-primary cursor-pointer"
                >
                  Admin console
                </button>
              </li>
              <li className="pt-2">
                <PWAInstallButton variant="footer" />
              </li>
            </ul>
          </div>
        </div>
      </footer>

      {/* Live Notification Toast */}
      {liveToast && (
        <div
          role="status"
          className="fixed bottom-20 lg:bottom-5 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm bg-light-surface border border-light-primary/40 rounded-lg p-4 shadow-xl flex items-start gap-3"
        >
          <span className="w-9 h-9 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              {liveToast.kind === 'enquiry' ? 'mark_chat_read' : 'local_shipping'}
            </span>
          </span>
          <div className="min-w-0 flex-1">
            <p className="font-title text-title-sm text-light-on-surface">{liveToast.title}</p>
            <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2 mt-0.5">
              {liveToast.body}
            </p>
            <div className="mt-2 flex items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  markRead(liveToast.id);
                  dismissToast();
                  if (liveToast.target.type === 'customer-tab') {
                    navigate('customer-profile', { customerTab: liveToast.target.tab });
                  }
                }}
                className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
              >
                {liveToast.actionLabel}
              </button>
              <button
                type="button"
                onClick={dismissToast}
                className="font-label text-label-sm text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Floating Mobile Mini-Cart Bar */}
      {cartCount > 0 && route !== 'cart-checkout' && (
        <div data-no-print="true" className="lg:hidden fixed bottom-[4.5rem] inset-x-3 z-30">
          <button
            type="button"
            onClick={() => setMiniCartOpen(true)}
            className="w-full px-4 py-2.5 rounded-lg bg-light-primary text-light-on-primary shadow-lg flex items-center justify-between gap-3 cursor-pointer"
          >
            <span className="flex items-center gap-2 font-label text-label-md tabular-nums">
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                shopping_bag
              </span>
              <span>
                {cartCount} {cartCount === 1 ? 'item' : 'items'} · ₹{cartSubtotal.toFixed(0)}
              </span>
            </span>
            <span className="inline-flex items-center gap-1 font-label text-label-md">
              <span>View cart</span>
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                chevron_right
              </span>
            </span>
          </button>
        </div>
      )}

      {/* Mobile Bottom Navigation Bar */}
      <nav
        data-no-print="true"
        aria-label="Mobile Bottom Navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 min-h-16 pb-[env(safe-area-inset-bottom)] bg-light-surface/95 backdrop-blur border-t border-light-outline-variant grid grid-cols-5 items-center"
      >
        {(
          [
            { id: 'home', label: 'Home', icon: 'home', route: 'home' as PageRoute },
            { id: 'explore', label: 'Explore', icon: 'explore', route: 'explore' as PageRoute },
            { id: 'nearby-offers', label: 'Offers', icon: 'local_offer', route: 'nearby-offers' as PageRoute },
            { id: 'shorts', label: 'Shorts', icon: 'smart_display', route: 'shorts' as PageRoute },
            {
              id: 'favourites',
              label: 'Account',
              icon: 'person',
              route: 'customer-profile' as PageRoute,
              badge: unreadCount > 0,
            },
          ] as { id: string; label: string; icon: string; route: PageRoute; badge?: boolean }[]
        ).map((item) => {
          const isActive = activeNav === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNav(item.route)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative h-16 flex flex-col items-center justify-center gap-0.5 cursor-pointer transition-colors ${
                isActive ? 'text-light-primary' : 'text-light-on-surface-variant'
              }`}
            >
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute top-0 inset-x-4 h-0.5 rounded-b bg-light-primary"
                />
              )}
              <span
                className={`material-symbols-outlined text-title-lg ${
                  isActive ? 'material-symbols-filled' : ''
                }`}
                aria-hidden="true"
              >
                {item.icon}
              </span>
              <span className="font-label text-[10px] leading-none">{item.label}</span>
              {item.badge && (
                <span
                  aria-label="Unread notifications"
                  className="absolute top-2.5 right-[26%] w-2 h-2 rounded-full bg-light-error"
                />
              )}
            </button>
          );
        })}
      </nav>

      {showBackToTop && (
        <button
          data-no-print="true"
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          aria-label="Back to top"
          className={`fixed right-4 z-30 w-10 h-10 rounded-full bg-light-surface border border-light-outline-variant shadow-md text-light-on-surface hover:border-light-primary hover:text-light-primary flex items-center justify-center cursor-pointer transition-colors ${
            cartCount > 0 && route !== 'cart-checkout'
              ? 'bottom-[8.5rem] lg:bottom-6'
              : 'bottom-[5rem] lg:bottom-6'
          }`}
        >
          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
            arrow_upward
          </span>
        </button>
      )}

      <MiniCartDrawer open={miniCartOpen} onClose={() => setMiniCartOpen(false)} />
      <OfflineIndicator />
    </div>
  );
};
