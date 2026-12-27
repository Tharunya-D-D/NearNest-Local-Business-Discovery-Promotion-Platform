import React, { useCallback, useEffect, useState } from 'react';
import defaultAvatarImg from '../assets/images/regenerated_image_1796282487940.jpg';
import {
  FollowedShopsFeedSection,
  LoyaltyStampCardsTab,
  ShoppingListsTab,
} from '../components/CustomerGrowthWidgets';
import { PublicLayout } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { SetPasswordCard } from '../components/SetPasswordCard';
import { useApp } from '../context/AppContext';
import {
  formatRelativeTime,
  getCartSavedAt,
  getShopAlertMutedIds,
  toggleShopAlertMuted,
} from '../hooks/useNotifications';
import { api } from '../services/api';
import type {
  CustomerAddress,
  CustomerEnquiry,
  OfferItem,
  OrderRecord,
  OrderStatus,
  ReviewItem,
  SearchHistoryRecord,
} from '../types';
import { printOrderSlip } from '../utils/discovery';
import { formatShopAddress } from '../utils/maps';

type CustomerDashboardTab =
  | 'orders'
  | 'lists'
  | 'loyalty'
  | 'following'
  | 'addresses'
  | 'history'
  | 'favourites'
  | 'enquiries';

const PRE_DISPATCH_STATUSES: OrderStatus[] = [
  'Pending',
  'Accepted',
  'Confirmed',
  'Preparing',
  'Ready',
];

const DELIVERY_STEPS: OrderStatus[] = ['Pending', 'Accepted', 'Preparing', 'Dispatched', 'Delivered'];
const PICKUP_STEPS: OrderStatus[] = ['Pending', 'Accepted', 'Preparing', 'Ready', 'Picked Up'];

export const CustomerProfilePage: React.FC = () => {
  const {
    sessionUser,
    userProfile,
    authLoading,
    shops,
    favouriteShopIds,
    toggleFavourite,
    toggleFavoriteOffer,
    applyForVendorAccess,
    updateCustomerProfile,
    refreshPublicData,
    addToCart,
    cartCount,
    customerTabIntent,
    clearCustomerTabIntent,
    navigate,
  } = useApp();

  const [activeTab, setActiveTab] = useState<CustomerDashboardTab>('orders');

  const [name, setName] = useState(userProfile?.name || sessionUser?.name || '');
  const [phone, setPhone] = useState(userProfile?.phone || '');
  const [stateVal, setStateVal] = useState(userProfile?.state || '');
  const [district, setDistrict] = useState(userProfile?.district || '');
  const [city, setCity] = useState(userProfile?.city || '');
  const [area, setArea] = useState(userProfile?.area || '');
  const [pinCode, setPinCode] = useState(userProfile?.pinCode || '');

  const [enquiries, setEnquiries] = useState<CustomerEnquiry[]>([]);
  const [enquiryFilter, setEnquiryFilter] = useState<'all' | 'open' | 'responded' | 'closed'>('all');
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [savedOffers, setSavedOffers] = useState<OfferItem[]>([]);
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [searchHistory, setSearchHistory] = useState<SearchHistoryRecord[]>([]);
  const [upgradingVendor, setUpgradingVendor] = useState(false);

  const [loadingAccount, setLoadingAccount] = useState(false);
  const [liveSyncEnabled, setLiveSyncEnabled] = useState(true);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const [reorderingOrderId, setReorderingOrderId] = useState<string | null>(null);
  const [mutedAlertShops, setMutedAlertShops] = useState<string[]>(() =>
    getShopAlertMutedIds(sessionUser?.id)
  );
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  // Cancel order state
  const [cancelOrderId, setCancelOrderId] = useState<string | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancellingOrder, setCancellingOrder] = useState(false);

  // Address form state
  const [editingAddrId, setEditingAddrId] = useState<string | null>(null);
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrRecipient, setAddrRecipient] = useState('');
  const [addrPhone, setAddrPhone] = useState('');
  const [addrLine, setAddrLine] = useState('');
  const [addrArea, setAddrArea] = useState('');
  const [addrCity, setAddrCity] = useState('');
  const [addrDistrict, setAddrDistrict] = useState('');
  const [addrState, setAddrState] = useState('');
  const [addrPin, setAddrPin] = useState('');
  const [addrLandmark, setAddrLandmark] = useState('');
  const [addrDefault, setAddrDefault] = useState(false);
  const [savingAddr, setSavingAddr] = useState(false);

  useEffect(() => {
    if (userProfile) {
      setName(userProfile.name);
      setPhone(userProfile.phone || '');
      setStateVal(userProfile.state || '');
      setDistrict(userProfile.district || '');
      setCity(userProfile.city || '');
      setArea(userProfile.area || '');
      setPinCode(userProfile.pinCode || '');
      setAddrRecipient((prev) => prev || userProfile.name);
      setAddrPhone((prev) => prev || userProfile.phone || '');
    }
  }, [userProfile]);

  const loadCustomerDashboard = useCallback(async (silent = false) => {
    if (!sessionUser || sessionUser.role !== 'customer') return;
    if (!silent) setLoadingAccount(true);
    try {
      const [meRes, ordersRes, addrRes, histRes, favOffersRes] = await Promise.all([
        api.getCustomerData().catch(() => ({ profile: null, favorites: [], enquiries: [], reviews: [] })),
        api.getCustomerOrders().catch(() => ({ orders: [] })),
        api.getCustomerAddresses().catch(() => ({ addresses: [] })),
        api.getSearchHistory().catch(() => ({ history: [] })),
        api.listFavoriteOffers().catch(() => ({ offers: [], offerIds: [] })),
      ]);
      setEnquiries(meRes.enquiries || []);
      setReviews(meRes.reviews || []);
      setSavedOffers(favOffersRes.offers || []);
      setOrders(ordersRes.orders || []);
      setAddresses(addrRes.addresses || []);
      setSearchHistory(histRes.history || []);
      setLastUpdatedAt(Date.now());
    } finally {
      if (!silent) setLoadingAccount(false);
    }
  }, [sessionUser]);

  useEffect(() => {
    loadCustomerDashboard(false);
  }, [loadCustomerDashboard]);

  // Listen for instant real-time order updates pushed over SSE
  useEffect(() => {
    if (!sessionUser || sessionUser.role !== 'customer') return;
    const onOrderUpdate = () => {
      loadCustomerDashboard(true);
    };
    window.addEventListener('nearnest:order-updated', onOrderUpdate);
    return () => window.removeEventListener('nearnest:order-updated', onOrderUpdate);
  }, [sessionUser, loadCustomerDashboard]);

  // Honor deep-link tab selection from NotificationCenter
  useEffect(() => {
    if (customerTabIntent) {
      setActiveTab(customerTabIntent);
      clearCustomerTabIntent();
    }
  }, [customerTabIntent, clearCustomerTabIntent]);

  // Sync muted alert shop preferences
  useEffect(() => {
    setMutedAlertShops(getShopAlertMutedIds(sessionUser?.id));
    const syncPrefs = () => setMutedAlertShops(getShopAlertMutedIds(sessionUser?.id));
    window.addEventListener('nearnest:alert-prefs-changed', syncPrefs);
    return () => window.removeEventListener('nearnest:alert-prefs-changed', syncPrefs);
  }, [sessionUser?.id]);

  // Live polling for order status updates and enquiry replies
  useEffect(() => {
    if (!liveSyncEnabled || !sessionUser || sessionUser.role !== 'customer') return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadCustomerDashboard(true);
      }
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [liveSyncEnabled, loadCustomerDashboard, sessionUser]);

  const handleReorder = async (order: OrderRecord) => {
    setError(null);
    setActionBanner(null);
    setReorderingOrderId(order.id);
    try {
      const shopRes = await api.getShopById(order.shopId);
      const shopData = shopRes.shop;
      const ds = shopData.deliverySettings;
      let addedCount = 0;
      const skipped: string[] = [];

      for (const item of order.items) {
        const match =
          shopData.products.find((p) => p.id === item.productId) ||
          shopData.products.find(
            (p) => p.name.trim().toLowerCase() === item.productName.trim().toLowerCase()
          );
        const stock = match && typeof match.stockQty === 'number' ? match.stockQty : 0;
        const unitPrice = match
          ? typeof match.priceAmount === 'number' && Number.isFinite(match.priceAmount)
            ? match.priceAmount
            : Number(String(match.price || '').replace(/[^0-9.]/g, '')) || 0
          : 0;
        if (!match || stock <= 0 || unitPrice <= 0) {
          skipped.push(item.productName);
          continue;
        }
        const qty = Math.min(item.quantity, stock);
        await addToCart(
          {
            productId: match.id,
            shopId: shopData.id,
            shopName: shopData.name,
            productName: match.name,
            brand: match.brand,
            unit: match.unit,
            imageUrl: match.imageUrl,
            unitPrice,
            priceDisplay: match.price || `₹${unitPrice}`,
            availableStock: stock,
            deliveryEnabled: ds?.deliveryEnabled ?? true,
            pickupEnabled: ds?.pickupEnabled ?? true,
            deliveryAvailable: ds?.deliveryAvailable ?? true,
            deliveryFee: ds?.deliveryFee ?? 0,
            minOrderAmount: ds?.minOrderAmount ?? 0,
            prepTimeMinutes: ds?.prepTimeMinutes ?? 30,
            deliveryRadiusKm: ds?.deliveryRadiusKm ?? 5,
            shopCity: shopData.location?.city,
            shopArea: shopData.location?.area,
            shopPinCode: shopData.location?.pinCode,
            shopLatitude: shopData.location?.latitude ?? null,
            shopLongitude: shopData.location?.longitude ?? null,
            pickupInstructions: ds?.pickupInstructions || '',
          },
          qty
        );
        addedCount += qty;
      }

      if (addedCount > 0) {
        if (skipped.length > 0) {
          setActionBanner(
            `Added ${addedCount} item(s) to cart. Unavailable: ${skipped.join(', ')}.`
          );
        }
        navigate('cart-checkout');
      } else {
        setError('Items from this order are currently out of stock at this shop.');
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to reorder items right now.');
    } finally {
      setReorderingOrderId(null);
    }
  };

  const favouriteShops = shops.filter((s) => favouriteShopIds.includes(s.id));

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await updateCustomerProfile({
        name: name.trim(),
        phone: phone.trim(),
        state: stateVal.trim(),
        district: district.trim(),
        city: city.trim(),
        area: area.trim(),
        pinCode: pinCode.trim(),
      });
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3000);
    } catch (err: any) {
      setError(err?.message || 'Unable to save profile preferences');
    } finally {
      setSaving(false);
    }
  };

  const handleCancelOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelOrderId) return;
    setError(null);
    setCancellingOrder(true);
    try {
      const res = await api.cancelCustomerOrder(
        cancelOrderId,
        cancelReason.trim() || 'Cancelled by customer'
      );
      setOrders((prev) => prev.map((o) => (o.id === res.order.id ? res.order : o)));
      setCancelOrderId(null);
      setCancelReason('');
      setActionBanner(`Order ${res.order.orderNumber} cancelled and stock restored.`);
      await refreshPublicData();
    } catch (err: any) {
      setError(err?.message || 'Unable to cancel order');
    } finally {
      setCancellingOrder(false);
    }
  };

  const resetAddrForm = () => {
    setEditingAddrId(null);
    setAddrLabel('Home');
    setAddrRecipient(userProfile?.name || '');
    setAddrPhone(userProfile?.phone || '');
    setAddrLine('');
    setAddrArea('');
    setAddrCity('');
    setAddrDistrict('');
    setAddrState('');
    setAddrPin('');
    setAddrLandmark('');
    setAddrDefault(false);
  };

  const handleEditAddress = (addr: CustomerAddress) => {
    setEditingAddrId(addr.id);
    setAddrLabel(addr.label);
    setAddrRecipient(addr.recipientName);
    setAddrPhone(addr.phone);
    setAddrLine(addr.addressLine);
    setAddrArea(addr.area);
    setAddrCity(addr.city);
    setAddrDistrict(addr.district);
    setAddrState(addr.state);
    setAddrPin(addr.pinCode);
    setAddrLandmark(addr.landmark);
    setAddrDefault(addr.isDefault);
  };

  const handleSaveAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavingAddr(true);
    try {
      await api.saveCustomerAddress(
        {
          label: addrLabel.trim() || 'Home',
          recipientName: addrRecipient.trim(),
          phone: addrPhone.trim(),
          addressLine: addrLine.trim(),
          area: addrArea.trim(),
          city: addrCity.trim(),
          district: addrDistrict.trim(),
          state: addrState.trim(),
          pinCode: addrPin.trim(),
          landmark: addrLandmark.trim(),
          isDefault: addrDefault,
        },
        editingAddrId || undefined
      );
      resetAddrForm();
      const res = await api.getCustomerAddresses();
      setAddresses(res.addresses || []);
      setActionBanner(editingAddrId ? 'Address updated.' : 'Delivery address saved.');
    } catch (err: any) {
      setError(err?.message || 'Unable to save address');
    } finally {
      setSavingAddr(false);
    }
  };

  const handleSetDefaultAddress = async (addr: CustomerAddress) => {
    setError(null);
    try {
      await api.saveCustomerAddress(
        {
          label: addr.label,
          recipientName: addr.recipientName,
          phone: addr.phone,
          addressLine: addr.addressLine,
          area: addr.area,
          city: addr.city,
          district: addr.district,
          state: addr.state,
          pinCode: addr.pinCode,
          landmark: addr.landmark,
          latitude: addr.latitude,
          longitude: addr.longitude,
          isDefault: true,
        },
        addr.id
      );
      const res = await api.getCustomerAddresses();
      setAddresses(res.addresses || []);
      setActionBanner(`"${addr.label}" set as default delivery address.`);
    } catch (err: any) {
      setError(err?.message || 'Unable to set default address');
    }
  };

  const handleDeleteAddress = async (addressId: string) => {
    setError(null);
    try {
      await api.deleteCustomerAddress(addressId);
      setAddresses((prev) => prev.filter((a) => a.id !== addressId));
      if (editingAddrId === addressId) resetAddrForm();
      setActionBanner('Address deleted.');
    } catch (err: any) {
      setError(err?.message || 'Unable to delete address');
    }
  };

  if (authLoading) {
    return (
      <PublicLayout activeNav="favourites">
        <main className="flex-1 bg-light-surface-container-low py-16 px-6 flex items-center justify-center">
          <p className="font-body text-body-md text-light-on-surface-variant">
            Loading your account...
          </p>
        </main>
      </PublicLayout>
    );
  }

  if (!sessionUser || sessionUser.role !== 'customer') {
    return (
      <PublicLayout activeNav="favourites">
        <main className="flex-1 bg-light-surface-container-low py-16 px-6 flex items-center justify-center">
          <div className="max-w-md w-full bg-light-surface border border-light-outline-variant rounded-lg p-8 text-center">
            <span className="material-symbols-outlined text-4xl text-light-primary mb-2">
              account_circle
            </span>
            <h1 className="font-headline text-headline-md text-light-on-surface mb-2">
              {sessionUser
                ? 'Customer account required'
                : 'Sign in to view orders, addresses & saved shops'}
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant mb-6">
              {sessionUser
                ? `You are signed in with a ${sessionUser.role} account. Sign in as a customer to view orders, saved addresses, search history, and favourites.`
                : 'Track local delivery and pickup orders, manage saved delivery addresses, and revisit past searches.'}
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <button
                type="button"
                onClick={() => navigate('customer-login')}
                className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container cursor-pointer"
              >
                Customer sign in
              </button>
              <button
                type="button"
                onClick={() => navigate('customer-register')}
                className="px-5 py-2.5 rounded border border-light-outline-variant font-label text-label-lg text-light-primary hover:bg-light-surface-container-low cursor-pointer"
              >
                Create account
              </button>
            </div>
          </div>
        </main>
      </PublicLayout>
    );
  }

  const locationSummary =
    [area, city, pinCode].filter(Boolean).join(', ') || 'Set your local area below';

  return (
    <PublicLayout activeNav="favourites">
      <main className="flex-1 bg-light-surface-container-low py-10">
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Customer Profile Card */}
          <aside className="lg:col-span-4 bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-5">
            <div className="flex items-center gap-4">
              <ResilientImage
                src={defaultAvatarImg}
                alt={name || sessionUser.name}
                fallbackIcon="person"
                className="w-16 h-16 rounded-full object-cover border border-light-outline-variant shrink-0"
              />
              <div className="min-w-0">
                <h1 className="font-headline text-headline-sm text-light-on-surface truncate">
                  {name || sessionUser.name}
                </h1>
                <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                  {locationSummary}
                </p>
                <p className="font-body text-body-sm text-light-outline truncate">
                  {sessionUser.email}
                </p>
              </div>
            </div>

            {error && (
              <p className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                {error}
              </p>
            )}

            <form
              onSubmit={handleSaveProfile}
              className="flex flex-col gap-3.5 border-t border-light-outline-variant pt-4"
            >
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">Full name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">Phone</span>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98765 43210"
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">State</span>
                  <input
                    type="text"
                    value={stateVal}
                    onChange={(e) => setStateVal(e.target.value)}
                    placeholder="State"
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">District</span>
                  <input
                    type="text"
                    value={district}
                    onChange={(e) => setDistrict(e.target.value)}
                    placeholder="District"
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">City</span>
                  <input
                    type="text"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City"
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">PIN Code</span>
                  <input
                    type="text"
                    value={pinCode}
                    onChange={(e) => setPinCode(e.target.value)}
                    placeholder="PIN"
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm tabular-nums"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface">
                  Area / Locality
                </span>
                <input
                  type="text"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="Area or neighborhood"
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                />
              </label>

              <button
                type="submit"
                disabled={saving}
                className="mt-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
              >
                {saving ? 'Saving...' : 'Update profile'}
              </button>
              {(area || city || pinCode || stateVal || district) && (
                <button
                  type="button"
                  onClick={() =>
                    navigate('explore', {
                      filters: { state: stateVal, district, city, area, pinCode },
                    })
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded border border-light-outline-variant text-light-primary font-label text-label-md hover:bg-light-surface-container-low cursor-pointer"
                >
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    location_searching
                  </span>
                  <span>Find shops in my location</span>
                </button>
              )}
              {savedBanner && (
                <p className="px-3 py-2 rounded bg-success-container text-on-success-container font-label text-label-md">
                  Profile preferences saved.
                </p>
              )}
            </form>

            {/* Account Security & Dual Sign-In Password Setup */}
            <SetPasswordCard compact />

            {/* Upgrade to Vendor Access */}
            <div className="border-t border-light-outline-variant pt-4 flex flex-col gap-2.5">
              <p className="font-title text-title-sm text-light-on-surface">
                Own a local shop?
              </p>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Upgrade your existing NearNest account to vendor access—no duplicate registration needed.
              </p>
              <button
                type="button"
                disabled={upgradingVendor}
                onClick={async () => {
                  setError(null);
                  setUpgradingVendor(true);
                  try {
                    await applyForVendorAccess();
                    navigate('vendor-dashboard');
                  } catch (err: any) {
                    setError(err?.message || 'Unable to upgrade account for vendor access');
                  } finally {
                    setUpgradingVendor(false);
                  }
                }}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded border border-light-primary text-light-primary font-label text-label-md hover:bg-light-surface-container-low disabled:opacity-60 cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  storefront
                </span>
                <span>{upgradingVendor ? 'Upgrading account...' : 'Apply for Vendor Access'}</span>
              </button>
            </div>
          </aside>

          {/* Right Workspace: Tabbed Customer Dashboard */}
          <div className="lg:col-span-8 flex flex-col gap-6">
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-2 flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'orders', label: `Orders & Tracking (${orders.length})`, icon: 'local_shipping' },
                  { id: 'lists', label: 'Shopping Lists', icon: 'checklist' },
                  { id: 'loyalty', label: 'Loyalty Cards', icon: 'loyalty' },
                  { id: 'following', label: `Following (${favouriteShopIds.length})`, icon: 'rss_feed' },
                  { id: 'addresses', label: `Saved Addresses (${addresses.length})`, icon: 'home' },
                  { id: 'history', label: `Search History (${searchHistory.length})`, icon: 'history' },
                  {
                    id: 'favourites',
                    label: `Saved (${favouriteShops.length + savedOffers.length})`,
                    icon: 'favorite',
                  },
                  {
                    id: 'enquiries',
                    label: `Enquiries & Reviews (${enquiries.length + reviews.length})`,
                    icon: 'chat',
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2 rounded font-label text-label-md tabular-nums cursor-pointer transition-colors ${
                    activeTab === tab.id
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                  }`}
                >
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    {tab.icon}
                  </span>
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            {actionBanner && (
              <div className="px-4 py-3 rounded bg-success-container text-on-success-container font-label text-label-md flex items-center justify-between gap-3">
                <span>{actionBanner}</span>
                <button
                  type="button"
                  onClick={() => setActionBanner(null)}
                  className="underline text-label-sm cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            )}

            {/* Orders & Tracking Tab */}
            {activeTab === 'orders' && (
              <section className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      Orders &amp; live tracking
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {liveSyncEnabled ? 'Live auto-refresh every 30s' : 'Auto-refresh paused'}
                      {lastUpdatedAt ? ` · Updated ${formatRelativeTime(lastUpdatedAt)}` : ''}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setLiveSyncEnabled((v) => !v)}
                      className={`inline-flex items-center gap-1.5 px-3 py-2 rounded border font-label text-label-sm cursor-pointer ${
                        liveSyncEnabled
                          ? 'border-light-secondary/40 bg-light-secondary-container/30 text-light-secondary'
                          : 'border-light-outline-variant bg-light-surface text-light-on-surface-variant'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          liveSyncEnabled ? 'bg-light-secondary animate-pulse' : 'bg-light-outline'
                        }`}
                        aria-hidden="true"
                      />
                      <span>{liveSyncEnabled ? 'Live updates on' : 'Paused'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => loadCustomerDashboard(true)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                        refresh
                      </span>
                      <span>Refresh</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigate('cart-checkout')}
                      className="px-4 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                    >
                      Open Cart ({cartCount})
                    </button>
                  </div>
                </div>

                {cartCount > 0 && (
                  <div className="bg-light-surface border border-light-primary/30 rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="w-9 h-9 rounded bg-light-surface-container text-light-primary flex items-center justify-center shrink-0">
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                          shopping_cart_checkout
                        </span>
                      </span>
                      <div className="min-w-0">
                        <p className="font-title text-title-sm text-light-on-surface">
                          You have {cartCount} saved {cartCount === 1 ? 'item' : 'items'} in your cart
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          {getCartSavedAt()
                            ? `Saved ${formatRelativeTime(getCartSavedAt()!)} — finish checkout before local stock changes.`
                            : 'Complete checkout before local stock changes.'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('cart-checkout')}
                      className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                    >
                      Resume checkout
                    </button>
                  </div>
                )}

                {loadingAccount ? (
                  <div className="bg-light-surface border border-light-outline-variant rounded-md p-8 text-center">
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Loading your orders...
                    </p>
                  </div>
                ) : orders.length === 0 ? (
                  <div className="bg-light-surface border border-dashed border-light-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      You haven&apos;t placed any local store orders yet.
                    </p>
                    <button
                      type="button"
                      onClick={() => navigate('explore')}
                      className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
                    >
                      Explore nearby products
                    </button>
                  </div>
                ) : (
                  orders.map((order) => {
                    const steps =
                      order.fulfillmentType === 'delivery' ? DELIVERY_STEPS : PICKUP_STEPS;
                    const canCancel = PRE_DISPATCH_STATUSES.includes(order.status);
                    const isTerminalNegative =
                      order.status === 'Cancelled' || order.status === 'Rejected';
                    const activeIdx = steps.indexOf(order.status);

                    return (
                      <article
                        key={order.id}
                        className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-4"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-light-outline-variant pb-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-2 font-label text-label-sm">
                              <span className="font-mono text-light-primary">
                                {order.orderNumber}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="text-light-on-surface-variant">
                                {order.fulfillmentType === 'delivery'
                                  ? 'Home Delivery'
                                  : 'Shop Pickup'}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  isTerminalNegative
                                    ? 'text-light-error font-semibold'
                                    : 'text-light-secondary font-semibold'
                                }
                              >
                                {order.status}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                navigate('business-details', { businessId: order.shopId })
                              }
                              className="font-headline text-headline-sm text-light-on-surface hover:text-light-primary cursor-pointer text-left mt-0.5"
                            >
                              {order.shopName}
                            </button>
                            <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                              Placed {new Date(order.createdAt).toLocaleString()} · ETA ~
                              {order.estimatedMinutes} mins
                            </p>
                          </div>
                          <div className="text-right tabular-nums">
                            <p className="font-title text-title-lg text-light-on-surface">
                              ₹{order.totalAmount.toFixed(2)}
                            </p>
                            <p className="font-body text-body-sm text-light-outline">
                              {order.paymentMethod.toUpperCase()}
                            </p>
                          </div>
                        </div>

                        {/* Progression Steps with ETA Progress */}
                        {!isTerminalNegative && (
                          <div className="rounded-md bg-light-surface-container-low border border-light-outline-variant p-3.5 flex flex-col gap-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-body-sm">
                              <span className="font-label text-label-sm text-light-on-surface inline-flex items-center gap-1.5">
                                <span
                                  className={`w-2 h-2 rounded-full bg-light-secondary ${
                                    order.status === 'Delivered' || order.status === 'Picked Up'
                                      ? ''
                                      : 'animate-pulse'
                                  }`}
                                  aria-hidden="true"
                                />
                                <span>
                                  {order.status === 'Delivered' || order.status === 'Picked Up'
                                    ? 'Order completed'
                                    : `Estimated ${
                                        order.fulfillmentType === 'delivery' ? 'delivery' : 'pickup'
                                      } ~${order.estimatedMinutes} mins`}
                                </span>
                              </span>
                              {order.history && order.history.length > 0 && (
                                <span className="font-body text-[11px] text-light-outline tabular-nums">
                                  Updated {new Date(order.history[order.history.length - 1].createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-5 gap-1">
                              {steps.map((step, idx) => {
                                const effectiveIdx =
                                  activeIdx >= 0
                                    ? activeIdx
                                    : order.status === 'Confirmed'
                                    ? 1
                                    : order.status === 'Out for Delivery'
                                    ? 3
                                    : 0;
                                const completed =
                                  idx < effectiveIdx ||
                                  (idx === effectiveIdx &&
                                    (order.status === 'Delivered' || order.status === 'Picked Up'));
                                const isCurrent = idx === effectiveIdx && !completed;
                                return (
                                  <div key={step} className="flex flex-col items-center gap-1.5 text-center">
                                    <div className="w-full flex items-center">
                                      <div
                                        className={`h-0.5 flex-1 ${
                                          idx === 0
                                            ? 'bg-transparent'
                                            : idx <= effectiveIdx
                                            ? 'bg-light-secondary'
                                            : 'bg-light-outline-variant'
                                        }`}
                                      />
                                      <span
                                        className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 text-[12px] font-bold transition-colors ${
                                          completed
                                            ? 'bg-light-secondary text-light-on-secondary'
                                            : isCurrent
                                            ? 'bg-light-primary text-light-on-primary ring-4 ring-light-primary/20'
                                            : 'bg-light-surface border border-light-outline-variant text-light-outline'
                                        }`}
                                      >
                                        {completed ? (
                                          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                            check
                                          </span>
                                        ) : (
                                          idx + 1
                                        )}
                                      </span>
                                      <div
                                        className={`h-0.5 flex-1 ${
                                          idx === steps.length - 1
                                            ? 'bg-transparent'
                                            : idx < effectiveIdx
                                            ? 'bg-light-secondary'
                                            : 'bg-light-outline-variant'
                                        }`}
                                      />
                                    </div>
                                    <span
                                      className={`font-label text-[11px] leading-tight truncate max-w-full ${
                                        completed
                                          ? 'text-light-secondary font-medium'
                                          : isCurrent
                                          ? 'text-light-primary font-semibold'
                                          : 'text-light-outline'
                                      }`}
                                    >
                                      {step}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {order.rejectionReason && (
                          <p className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                            <strong>Shop rejection reason:</strong> {order.rejectionReason}
                          </p>
                        )}
                        {order.cancellationReason && (
                          <p className="px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface-variant">
                            <strong>Cancellation reason:</strong> {order.cancellationReason}
                          </p>
                        )}

                        {/* Items */}
                        <div className="divide-y divide-light-outline-variant border-y border-light-outline-variant">
                          {order.items.map((item) => (
                            <div
                              key={item.id}
                              className="py-2 flex items-center justify-between gap-2 font-body text-body-sm tabular-nums"
                            >
                              <span className="text-light-on-surface">
                                {item.quantity} × {item.productName}
                                {item.unit ? ` (${item.unit})` : ''}
                              </span>
                              <span className="text-light-on-surface-variant">
                                ₹{item.lineTotal.toFixed(2)}
                              </span>
                            </div>
                          ))}
                        </div>

                        {/* Address or Pickup Info */}
                        <div className="font-body text-body-sm text-light-on-surface-variant">
                          {order.fulfillmentType === 'delivery' && order.deliveryAddressSnapshot ? (
                            <p>
                              <strong>Delivering to:</strong>{' '}
                              {[
                                order.deliveryAddressSnapshot.addressLine,
                                order.deliveryAddressSnapshot.area,
                                order.deliveryAddressSnapshot.city,
                                order.deliveryAddressSnapshot.pinCode,
                              ]
                                .filter(Boolean)
                                .join(', ')}
                            </p>
                          ) : (
                            <p>
                              <strong>Pickup from:</strong> {order.shopAddress || order.shopCity}
                              {order.pickupInstructions ? ` · ${order.pickupInstructions}` : ''}
                            </p>
                          )}
                        </div>

                        {/* Status Timeline */}
                        {order.history && order.history.length > 0 && (
                          <details className="text-body-sm">
                            <summary className="font-label text-label-sm text-light-primary cursor-pointer">
                              Status timeline ({order.history.length})
                            </summary>
                            <div className="mt-2 pl-3 border-l border-light-outline-variant flex flex-col gap-1.5">
                              {order.history.map((h) => (
                                <div key={h.id} className="font-body text-body-sm">
                                  <span className="font-medium text-light-on-surface">
                                    {h.status}
                                  </span>{' '}
                                  <span className="text-light-outline tabular-nums">
                                    · {new Date(h.createdAt).toLocaleString()}
                                  </span>
                                  {h.note && (
                                    <p className="text-light-on-surface-variant">{h.note}</p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </details>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              disabled={reorderingOrderId === order.id}
                              onClick={() => handleReorder(order)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                                replay
                              </span>
                              <span>
                                {reorderingOrderId === order.id ? 'Adding items...' : 'Reorder items'}
                              </span>
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                printOrderSlip(
                                  order,
                                  order.shopName,
                                  order.shopAddress,
                                  'Customer Invoice / Receipt'
                                )
                              }
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:border-light-primary hover:text-light-primary cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                                receipt_long
                              </span>
                              <span>Invoice / Print</span>
                            </button>

                            {(order.status === 'Delivered' ||
                              order.status === 'Picked Up' ||
                              (order.status as string) === 'Completed') && (
                              <button
                                type="button"
                                onClick={() =>
                                  navigate('business-details', { businessId: order.shopId })
                                }
                                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded bg-light-secondary-container/70 font-label text-label-sm text-light-on-surface hover:border-light-primary border border-transparent cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-title-sm text-light-secondary" aria-hidden="true">
                                  rate_review
                                </span>
                                <span>Rate &amp; review</span>
                              </button>
                            )}
                          </div>

                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancelOrderId(order.id);
                                setCancelReason('');
                              }}
                              className="px-3.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-error hover:bg-light-error-container/30 cursor-pointer"
                            >
                              Cancel Order
                            </button>
                          )}
                        </div>
                      </article>
                    );
                  })
                )}
              </section>
            )}

            {/* Saved Addresses Tab */}
            {activeTab === 'addresses' && (
              <section className="flex flex-col gap-6">
                <div className="bg-light-surface border border-light-outline-variant rounded-md p-6">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      {editingAddrId ? 'Edit delivery address' : 'Add delivery address'}
                    </h2>
                    {editingAddrId && (
                      <button
                        type="button"
                        onClick={resetAddrForm}
                        className="font-label text-label-md text-light-primary hover:underline cursor-pointer"
                      >
                        Cancel edit
                      </button>
                    )}
                  </div>
                  <form onSubmit={handleSaveAddress} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      value={addrLabel}
                      onChange={(e) => setAddrLabel(e.target.value)}
                      placeholder="Label (Home, Office)"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                    />
                    <input
                      type="text"
                      value={addrRecipient}
                      onChange={(e) => setAddrRecipient(e.target.value)}
                      placeholder="Recipient name"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                    />
                    <input
                      type="tel"
                      value={addrPhone}
                      onChange={(e) => setAddrPhone(e.target.value)}
                      placeholder="Contact phone"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                    />
                    <input
                      type="text"
                      required
                      value={addrLine}
                      onChange={(e) => setAddrLine(e.target.value)}
                      placeholder="House / Street address *"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                    />
                    <input
                      type="text"
                      value={addrArea}
                      onChange={(e) => setAddrArea(e.target.value)}
                      placeholder="Area / Locality"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                    />
                    <input
                      type="text"
                      required
                      value={addrCity}
                      onChange={(e) => setAddrCity(e.target.value)}
                      placeholder="City *"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                    />
                    <input
                      type="text"
                      value={addrState}
                      onChange={(e) => setAddrState(e.target.value)}
                      placeholder="State"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                    />
                    <input
                      type="text"
                      required
                      value={addrPin}
                      onChange={(e) => setAddrPin(e.target.value)}
                      placeholder="PIN Code *"
                      className="rounded border border-light-outline-variant px-3 py-2 font-mono text-mono-sm tabular-nums"
                    />
                    <input
                      type="text"
                      value={addrLandmark}
                      onChange={(e) => setAddrLandmark(e.target.value)}
                      placeholder="Landmark (optional)"
                      className="sm:col-span-2 rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                    />
                    <label className="sm:col-span-2 flex items-center gap-2 font-body text-body-sm cursor-pointer">
                      <input
                        type="checkbox"
                        checked={addrDefault}
                        onChange={(e) => setAddrDefault(e.target.checked)}
                      />
                      <span>Set as default delivery address</span>
                    </label>
                    <div className="sm:col-span-2 flex justify-end">
                      <button
                        type="submit"
                        disabled={savingAddr}
                        className="px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
                      >
                        {savingAddr
                          ? 'Saving...'
                          : editingAddrId
                          ? 'Update address'
                          : 'Save delivery address'}
                      </button>
                    </div>
                  </form>
                </div>

                <div className="bg-light-surface border border-light-outline-variant rounded-md p-6">
                  <h3 className="font-headline text-headline-sm text-light-on-surface mb-4">
                    Your saved addresses ({addresses.length})
                  </h3>
                  {addresses.length === 0 ? (
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      No saved addresses yet. Add one above for faster checkout.
                    </p>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {addresses.map((addr) => (
                        <div
                          key={addr.id}
                          className="border border-light-outline-variant rounded-md p-4 flex flex-col justify-between gap-3"
                        >
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-title text-title-sm text-light-on-surface">
                                {addr.label}
                              </span>
                              {addr.isDefault && (
                                <span className="font-label text-label-sm text-light-secondary">
                                  Default
                                </span>
                              )}
                            </div>
                            <p className="font-body text-body-sm text-light-on-surface">
                              {addr.recipientName}
                            </p>
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              {[addr.addressLine, addr.area, addr.city, addr.state, addr.pinCode]
                                .filter(Boolean)
                                .join(', ')}
                            </p>
                            {addr.phone && (
                              <p className="font-body text-body-sm text-light-outline tabular-nums mt-1">
                                {addr.phone}
                              </p>
                            )}
                          </div>
                          <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-light-outline-variant font-label text-label-sm">
                            <button
                              type="button"
                              onClick={() => handleEditAddress(addr)}
                              className="text-light-primary hover:underline cursor-pointer"
                            >
                              Edit
                            </button>
                            {!addr.isDefault && (
                              <button
                                type="button"
                                onClick={() => handleSetDefaultAddress(addr)}
                                className="text-light-secondary hover:underline cursor-pointer"
                              >
                                Make default
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => handleDeleteAddress(addr.id)}
                              className="text-light-error hover:underline cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Search History Tab */}
            {activeTab === 'history' && (
              <section className="bg-light-surface border border-light-outline-variant rounded-md p-6">
                <div className="flex items-center justify-between gap-4 mb-4">
                  <div>
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      Recent search history
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Click any past search to run it again on Explore
                    </p>
                  </div>
                  {searchHistory.length > 0 && (
                    <button
                      type="button"
                      onClick={async () => {
                        await api.clearSearchHistory();
                        setSearchHistory([]);
                        setActionBanner('Search history cleared.');
                      }}
                      className="font-label text-label-md text-light-error hover:underline cursor-pointer"
                    >
                      Clear history
                    </button>
                  )}
                </div>

                {searchHistory.length === 0 ? (
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    Your product and neighborhood shop searches will appear here.
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline-variant">
                    {searchHistory.map((item) => (
                      <div
                        key={item.id}
                        className="py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <p className="font-title text-title-sm text-light-on-surface">
                            {item.queryText || 'All nearby items'}
                          </p>
                          <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                            {[
                              item.categoryName,
                              [item.area, item.city, item.pinCode].filter(Boolean).join(', '),
                              `${item.resultsCount} results`,
                              new Date(item.createdAt).toLocaleDateString(),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            navigate('explore', {
                              filters: {
                                query: item.queryText,
                                city: item.city,
                                area: item.area,
                                pinCode: item.pinCode,
                              },
                            })
                          }
                          className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                        >
                          Search again
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {/* Favourites & Saved Offers Tab */}
            {activeTab === 'favourites' && (
              <div className="flex flex-col gap-6">
                <section className="bg-light-surface border border-light-outline-variant rounded-md p-6">
                  <div className="flex items-center justify-between gap-4 mb-5">
                    <div>
                      <h2 className="font-headline text-headline-md text-light-on-surface">
                        Favourite local shops
                      </h2>
                      <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {favouriteShops.length} saved neighborhood{' '}
                        {favouriteShops.length === 1 ? 'shop' : 'shops'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('explore')}
                      className="font-label text-label-md text-light-primary hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Discover more
                    </button>
                  </div>

                  {favouriteShops.length === 0 ? (
                    <div className="border border-dashed border-light-outline-variant rounded-md p-8 text-center">
                      <p className="font-body text-body-md text-light-on-surface-variant mb-3">
                        You have not saved any local shops yet.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigate('explore')}
                        className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
                      >
                        Browse neighborhood shops
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {favouriteShops.map((shop) => {
                        const activeOffer = shop.offers.find((o) => o.status === 'Active');
                        const heroImage =
                          shop.images.find((i) => i.isPrimary)?.imageUrl ||
                          shop.images[0]?.imageUrl ||
                          '';
                        return (
                          <div
                            key={shop.id}
                            className="border border-light-outline-variant rounded-md p-4 flex gap-4 items-center justify-between"
                          >
                            <div className="flex items-center gap-3.5 min-w-0">
                              <ResilientImage
                                src={heroImage}
                                alt={shop.name}
                                fallbackLabel={shop.categoryName}
                                className="w-16 h-16 rounded object-cover shrink-0"
                              />
                              <div className="min-w-0">
                                <h3 className="font-title text-title-md text-light-on-surface truncate">
                                  {shop.name}
                                </h3>
                                <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                                  {shop.categoryName}
                                  {shop.location?.area ? ` · ${shop.location.area}` : ''}
                                  {activeOffer
                                    ? ` · ${activeOffer.badgeText}`
                                    : shop.isOpenNow
                                    ? ' · Open'
                                    : ''}
                                </p>
                                <p className="font-body text-body-sm text-light-outline truncate">
                                  {formatShopAddress(shop)}
                                </p>
                                <div className="mt-1.5 flex flex-wrap items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate('business-details', { businessId: shop.id })
                                    }
                                    className="font-label text-label-md text-light-primary hover:underline cursor-pointer"
                                  >
                                    Open listing
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!sessionUser) return;
                                      const enabled = toggleShopAlertMuted(sessionUser.id, shop.id);
                                      setActionBanner(
                                        enabled
                                          ? `Offer alerts enabled for ${shop.name}.`
                                          : `Offer alerts muted for ${shop.name}.`
                                      );
                                    }}
                                    className={`inline-flex items-center gap-1 font-label text-label-sm cursor-pointer ${
                                      mutedAlertShops.includes(shop.id)
                                        ? 'text-light-outline hover:text-light-on-surface'
                                        : 'text-light-secondary hover:underline'
                                    }`}
                                  >
                                    <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                                      {mutedAlertShops.includes(shop.id)
                                        ? 'notifications_off'
                                        : 'notifications_active'}
                                    </span>
                                    <span>
                                      {mutedAlertShops.includes(shop.id)
                                        ? 'Alerts muted'
                                        : 'Offer alerts on'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => toggleFavourite(shop.id)}
                              aria-label={`Remove ${shop.name} from favourites`}
                              className="p-2 rounded text-light-secondary hover:bg-light-surface-container-low cursor-pointer shrink-0"
                            >
                              <span
                                className="material-symbols-outlined material-symbols-filled text-title-lg"
                                aria-hidden="true"
                              >
                                favorite
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                <section className="bg-light-surface border border-light-outline-variant rounded-md p-6">
                  <div className="flex items-center justify-between gap-4 mb-5">
                    <div>
                      <h2 className="font-headline text-headline-md text-light-on-surface">
                        Saved local offers
                      </h2>
                      <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {savedOffers.length} saved offer{savedOffers.length === 1 ? '' : 's'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigate('nearby-offers')}
                      className="font-label text-label-md text-light-primary hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Browse Nearby Offers
                    </button>
                  </div>

                  {savedOffers.length === 0 ? (
                    <div className="border border-dashed border-light-outline-variant rounded-md p-8 text-center">
                      <p className="font-body text-body-md text-light-on-surface-variant mb-3">
                        No saved offers yet. Bookmark deals from Nearby Offers to keep track of expiry dates.
                      </p>
                      <button
                        type="button"
                        onClick={() => navigate('nearby-offers')}
                        className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
                      >
                        Discover Nearby Offers
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {savedOffers.map((offer) => {
                        const isUnavailable = Boolean(offer.isExpired || offer.status !== 'Active');
                        return (
                          <div
                            key={offer.id}
                            className="border border-light-outline-variant rounded-md p-4 flex items-start justify-between gap-3"
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex flex-wrap items-center gap-2 font-label text-label-sm mb-1">
                                <span className="font-mono text-light-primary">{offer.code}</span>
                                <span aria-hidden="true">·</span>
                                <span
                                  className={
                                    isUnavailable ? 'text-light-error font-semibold' : 'text-light-secondary'
                                  }
                                >
                                  {isUnavailable
                                    ? 'Expired / Unavailable'
                                    : `Valid until ${offer.validUntilDate}`}
                                </span>
                              </div>
                              <h3 className="font-title text-title-md text-light-on-surface truncate">
                                {offer.title}
                              </h3>
                              {offer.shopName && (
                                <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                                  {offer.shopName}
                                  {offer.shopCity ? ` · ${offer.shopCity}` : ''}
                                </p>
                              )}
                              {offer.discountedPrice !== undefined && offer.discountedPrice !== null && (
                                <p className="font-title text-title-sm text-light-primary tabular-nums mt-1">
                                  ₹{offer.discountedPrice}
                                  {offer.originalPrice !== undefined &&
                                    offer.originalPrice !== null &&
                                    offer.originalPrice > offer.discountedPrice && (
                                      <span className="ml-2 font-body text-body-sm text-light-outline line-through">
                                        ₹{offer.originalPrice}
                                      </span>
                                    )}
                                </p>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  navigate('business-details', { businessId: offer.shopId })
                                }
                                className="mt-2 font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                              >
                                Visit store
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                await toggleFavoriteOffer(offer.id);
                                setSavedOffers((prev) => prev.filter((o) => o.id !== offer.id));
                              }}
                              aria-label={`Remove saved offer ${offer.title}`}
                              className="p-2 rounded text-light-secondary hover:bg-light-surface-container-low cursor-pointer shrink-0"
                            >
                              <span
                                className="material-symbols-outlined material-symbols-filled text-title-lg"
                                aria-hidden="true"
                              >
                                bookmark_remove
                              </span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>
            )}

            {/* Enquiries & Reviews Tab */}
            {activeTab === 'enquiries' && (
              <div className="flex flex-col gap-6">
                <section className="bg-light-surface border border-light-outline-variant rounded-md p-6">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                    <div>
                      <h2 className="font-headline text-headline-md text-light-on-surface">
                        Your sent enquiries
                      </h2>
                      <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {enquiries.filter((e) => e.status === 'New' || e.status === 'Pending').length} open ·{' '}
                        {enquiries.filter((e) => e.status === 'Responded' || (e.status as string) === 'Replied').length} responded ·{' '}
                        {enquiries.filter((e) => e.status === 'Closed').length} closed
                      </p>
                    </div>
                    {enquiries.length > 0 && (
                      <div className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-low p-0.5">
                        {(
                          [
                            { id: 'all', label: `All (${enquiries.length})` },
                            {
                              id: 'open',
                              label: `Open (${enquiries.filter((e) => e.status === 'New' || e.status === 'Pending').length})`,
                            },
                            {
                              id: 'responded',
                              label: `Responded (${enquiries.filter((e) => e.status === 'Responded' || (e.status as string) === 'Replied').length})`,
                            },
                            {
                              id: 'closed',
                              label: `Closed (${enquiries.filter((e) => e.status === 'Closed').length})`,
                            },
                          ] as const
                        ).map((tab) => (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setEnquiryFilter(tab.id)}
                            className={`px-3 py-1 rounded font-label text-label-sm tabular-nums cursor-pointer ${
                              enquiryFilter === tab.id
                                ? 'bg-light-primary text-light-on-primary'
                                : 'text-light-on-surface-variant'
                            }`}
                          >
                            {tab.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  {enquiries.length === 0 ? (
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Enquiries you send from any shop page will appear here.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                          <tr>
                            <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">
                              Shop
                            </th>
                            <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">
                              Topic &amp; Message
                            </th>
                            <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">
                              Date
                            </th>
                            <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">
                              Status
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-light-outline-variant">
                          {enquiries
                            .filter((e) => {
                              if (enquiryFilter === 'all') return true;
                              if (enquiryFilter === 'open') return e.status === 'New' || e.status === 'Pending';
                              if (enquiryFilter === 'responded')
                                return e.status === 'Responded' || (e.status as string) === 'Replied';
                              return e.status === 'Closed';
                            })
                            .map((enq) => {
                              const statusDisplay =
                                (enq.status as string) === 'Replied' ? 'Responded' : enq.status;
                              return (
                                <tr key={enq.id}>
                                  <td className="px-4 py-3 font-body text-body-md text-light-on-surface">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        navigate('business-details', { businessId: enq.shopId })
                                      }
                                      className="hover:text-light-primary hover:underline text-left cursor-pointer"
                                    >
                                      {enq.shopName}
                                    </button>
                                  </td>
                                  <td className="px-4 py-3 font-body text-body-md text-light-on-surface-variant">
                                    <div className="text-light-on-surface font-title text-title-sm">
                                      {enq.topic}
                                      {enq.productName && (
                                        <span className="ml-2 font-label text-label-sm text-light-primary">
                                          · {enq.productName}
                                        </span>
                                      )}
                                    </div>
                                    <p className="font-body text-body-sm">{enq.message}</p>
                                    {enq.replyMessage && (
                                      <div className="mt-1.5 flex flex-col gap-1">
                                        <p className="font-body text-body-sm text-light-secondary">
                                          Owner reply: {enq.replyMessage}
                                        </p>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            navigate('business-details', {
                                              businessId: enq.shopId,
                                              scrollToEnquiry: true,
                                              prefillTopic: `Follow-up: ${enq.topic}`,
                                            })
                                          }
                                          className="self-start font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                                        >
                                          Ask follow-up →
                                        </button>
                                      </div>
                                    )}
                                  </td>
                                  <td className="px-4 py-3 font-body text-body-sm tabular-nums whitespace-nowrap">
                                    {new Date(enq.createdAt).toLocaleDateString()}
                                  </td>
                                  <td className="px-4 py-3 whitespace-nowrap font-label text-label-sm">
                                    <span
                                      className={
                                        statusDisplay === 'Responded'
                                          ? 'text-light-secondary font-medium'
                                          : statusDisplay === 'Closed'
                                          ? 'text-light-outline'
                                          : 'text-light-primary font-medium'
                                      }
                                    >
                                      {statusDisplay}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>

                <section className="bg-light-surface border border-light-outline-variant rounded-md p-6">
                  <h2 className="font-headline text-headline-md text-light-on-surface mb-4">
                    Your shop reviews
                  </h2>
                  {reviews.length === 0 ? (
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      Reviews you write on local shop pages will appear here.
                    </p>
                  ) : (
                    <div className="divide-y divide-light-outline-variant">
                      {reviews.map((rev) => (
                        <div
                          key={rev.id}
                          className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <button
                                type="button"
                                onClick={() =>
                                  navigate('business-details', { businessId: rev.shopId })
                                }
                                className="font-title text-title-sm text-light-primary hover:underline cursor-pointer"
                              >
                                {rev.shopName}
                              </button>
                              <span className="font-label text-label-sm text-light-secondary">
                                {'★'.repeat(rev.rating)}
                                {'☆'.repeat(5 - rev.rating)}
                              </span>
                              <span className="font-label text-label-sm text-light-on-surface-variant">
                                {rev.status}
                              </span>
                              {rev.verifiedPurchase && (
                                <span className="font-label text-label-sm text-light-secondary font-medium">
                                  · Verified Transaction
                                </span>
                              )}
                            </div>
                            {rev.title && (
                              <p className="font-title text-title-sm text-light-on-surface mt-0.5">
                                {rev.title}
                              </p>
                            )}
                            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                              {rev.comment}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={async () => {
                              await api.deleteReview(rev.id);
                              setReviews((prev) => prev.filter((r) => r.id !== rev.id));
                            }}
                            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-error hover:bg-light-error-container/40 cursor-pointer shrink-0"
                          >
                            Delete
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            )}

            {activeTab === 'lists' && (
              <ShoppingListsTab userId={sessionUser?.id} shops={shops} />
            )}

            {activeTab === 'loyalty' && (
              <LoyaltyStampCardsTab userId={sessionUser?.id} shops={shops} />
            )}

            {activeTab === 'following' && (
              <FollowedShopsFeedSection
                favouriteShopIds={favouriteShopIds}
                onExploreAll={() => navigate('explore')}
              />
            )}
          </div>
        </div>
      </main>

      {/* Cancel Order Modal */}
      {cancelOrderId && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleCancelOrder}
            className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg flex flex-col gap-4"
          >
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Cancel order before dispatch
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Reserved stock will be returned to the store immediately.
            </p>
            <textarea
              rows={3}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Optional reason for cancelling..."
              className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCancelOrderId(null)}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md cursor-pointer"
              >
                Keep order
              </button>
              <button
                type="submit"
                disabled={cancellingOrder}
                className="px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-md cursor-pointer"
              >
                {cancellingOrder ? 'Cancelling...' : 'Confirm cancel'}
              </button>
            </div>
          </form>
        </div>
      )}
    </PublicLayout>
  );
};
