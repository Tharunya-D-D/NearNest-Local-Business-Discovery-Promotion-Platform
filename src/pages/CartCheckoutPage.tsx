import React, { useEffect, useMemo, useState } from 'react';
import { PublicLayout } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { useApp } from '../context/AppContext';
import { formatRelativeTime, getCartSavedAt } from '../hooks/useNotifications';
import { api } from '../services/api';
import type {
  CartItem,
  CustomerAddress,
  FulfillmentType,
  OfferItem,
  OrderPaymentMethod,
  OrderRecord,
} from '../types';
import { getOfferExpiryMeta, printOrderSlip } from '../utils/discovery';
import { addLoyaltyStamp } from '../utils/growthFeatures';

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function makeIdempotencyKey(shopId: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
  return `nn-${shopId.slice(0, 8)}-${rand}`;
}

export const CartCheckoutPage: React.FC = () => {
  const {
    sessionUser,
    userProfile,
    cartItems,
    cartLoading,
    activeOffers,
    updateCartQty,
    removeFromCart,
    reloadCart,
    refreshPublicData,
    customerLocation,
    navigate,
  } = useApp();

  const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
  const [loadingAddresses, setLoadingAddresses] = useState(false);
  const [selectedAddressId, setSelectedAddressId] = useState<string>('');
  const [showNewAddressForm, setShowNewAddressForm] = useState(false);

  // New address draft
  const [addrLabel, setAddrLabel] = useState('Home');
  const [addrRecipient, setAddrRecipient] = useState(userProfile?.name || '');
  const [addrPhone, setAddrPhone] = useState(userProfile?.phone || '');
  const [addrLine, setAddrLine] = useState('');
  const [addrArea, setAddrArea] = useState(customerLocation.area || '');
  const [addrCity, setAddrCity] = useState(customerLocation.city || '');
  const [addrState, setAddrState] = useState(customerLocation.state || '');
  const [addrPin, setAddrPin] = useState(customerLocation.pinCode || '');
  const [addrLandmark, setAddrLandmark] = useState('');
  const [addrUseGps, setAddrUseGps] = useState(
    customerLocation.latitude !== null && customerLocation.longitude !== null
  );
  const [savingAddress, setSavingAddress] = useState(false);

  // Per-shop checkout config
  const [fulfillmentByShop, setFulfillmentByShop] = useState<Record<string, FulfillmentType>>({});
  const [paymentByShop, setPaymentByShop] = useState<Record<string, OrderPaymentMethod>>({});
  const [upiRefByShop, setUpiRefByShop] = useState<Record<string, string>>({});
  const [slotByShop, setSlotByShop] = useState<Record<string, string>>({});
  const [notesByShop, setNotesByShop] = useState<Record<string, string>>({});
  const [promoInputByShop, setPromoInputByShop] = useState<Record<string, string>>({});
  const [appliedPromoByShop, setAppliedPromoByShop] = useState<
    Record<string, { code: string; offer?: OfferItem; note: string }>
  >({});
  const [promoFeedbackByShop, setPromoFeedbackByShop] = useState<Record<string, string>>({});
  const [phoneInput, setPhoneInput] = useState(userProfile?.phone || '');
  const [idempotencyByShop, setIdempotencyByShop] = useState<Record<string, string>>({});

  const [placingShopId, setPlacingShopId] = useState<string | null>(null);
  const [cartError, setCartError] = useState<string | null>(null);
  const [placedOrder, setPlacedOrder] = useState<OrderRecord | null>(null);

  useEffect(() => {
    if (userProfile) {
      setAddrRecipient((prev) => prev || userProfile.name);
      setAddrPhone((prev) => prev || userProfile.phone || '');
      setPhoneInput((prev) => prev || userProfile.phone || '');
    }
  }, [userProfile]);

  useEffect(() => {
    if (sessionUser?.role !== 'customer') {
      setAddresses([]);
      return;
    }
    let active = true;
    setLoadingAddresses(true);
    api
      .getCustomerAddresses()
      .then((res) => {
        if (!active) return;
        const list = res.addresses || [];
        setAddresses(list);
        const def = list.find((a) => a.isDefault) || list[0];
        if (def) setSelectedAddressId((prev) => prev || def.id);
        if (list.length === 0) setShowNewAddressForm(true);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingAddresses(false);
      });
    return () => {
      active = false;
    };
  }, [sessionUser]);

  const shopGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        shopId: string;
        shopName: string;
        shopCity: string;
        shopArea: string;
        shopPinCode: string;
        shopLatitude: number | null;
        shopLongitude: number | null;
        deliveryEnabled: boolean;
        pickupEnabled: boolean;
        deliveryAvailable: boolean;
        deliveryFee: number;
        minOrderAmount: number;
        prepTimeMinutes: number;
        deliveryRadiusKm: number;
        pickupInstructions: string;
        items: CartItem[];
        subtotal: number;
      }
    >();

    for (const item of cartItems) {
      let grp = map.get(item.shopId);
      if (!grp) {
        grp = {
          shopId: item.shopId,
          shopName: item.shopName,
          shopCity: item.shopCity,
          shopArea: item.shopArea,
          shopPinCode: item.shopPinCode,
          shopLatitude: item.shopLatitude ?? null,
          shopLongitude: item.shopLongitude ?? null,
          deliveryEnabled: item.deliveryEnabled,
          pickupEnabled: item.pickupEnabled,
          deliveryAvailable: item.deliveryAvailable,
          deliveryFee: Number(item.deliveryFee || 0),
          minOrderAmount: Number(item.minOrderAmount || 0),
          prepTimeMinutes: Number(item.prepTimeMinutes || 30),
          deliveryRadiusKm: Number(item.deliveryRadiusKm || 5),
          pickupInstructions: item.pickupInstructions || '',
          items: [],
          subtotal: 0,
        };
        map.set(item.shopId, grp);
      }
      grp.items.push(item);
      grp.subtotal += Number((item.unitPrice * item.quantity).toFixed(2));
    }
    return Array.from(map.values());
  }, [cartItems]);

  const selectedAddress = useMemo(
    () => addresses.find((a) => a.id === selectedAddressId) || null,
    [addresses, selectedAddressId]
  );

  const handleSaveNewAddress = async (e: React.FormEvent) => {
    e.preventDefault();
    setCartError(null);
    if (!addrLine.trim() || !addrCity.trim() || !addrPin.trim()) {
      setCartError('Address line, city, and PIN code are required.');
      return;
    }
    setSavingAddress(true);
    try {
      const res = await api.saveCustomerAddress({
        label: addrLabel.trim() || 'Home',
        recipientName: addrRecipient.trim() || sessionUser?.name || '',
        phone: addrPhone.trim() || phoneInput.trim(),
        addressLine: addrLine.trim(),
        area: addrArea.trim(),
        city: addrCity.trim(),
        state: addrState.trim(),
        pinCode: addrPin.trim(),
        landmark: addrLandmark.trim(),
        latitude: addrUseGps ? customerLocation.latitude : null,
        longitude: addrUseGps ? customerLocation.longitude : null,
        isDefault: addresses.length === 0,
      });
      setAddresses((prev) => [res.address, ...prev]);
      setSelectedAddressId(res.address.id);
      setShowNewAddressForm(false);
      setAddrLine('');
      setAddrLandmark('');
    } catch (err: any) {
      setCartError(err?.message || 'Unable to save delivery address');
    } finally {
      setSavingAddress(false);
    }
  };

  const handlePlaceOrderForShop = async (group: (typeof shopGroups)[number]) => {
    setCartError(null);
    if (!sessionUser || sessionUser.role !== 'customer') {
      navigate('customer-login');
      return;
    }

    const canDeliver = group.deliveryEnabled && group.deliveryAvailable;
    const defaultFulfillment: FulfillmentType = canDeliver ? 'delivery' : 'pickup';
    const fulfillment = fulfillmentByShop[group.shopId] || defaultFulfillment;
    const paymentMethod: OrderPaymentMethod =
      paymentByShop[group.shopId] || (fulfillment === 'pickup' ? 'pay_at_pickup' : 'cod');
    const slot = slotByShop[group.shopId] || 'ASAP';
    const upiRef = (upiRefByShop[group.shopId] || '').trim();

    if (fulfillment === 'delivery' && !selectedAddressId) {
      setCartError('Please select or add a delivery address before placing a delivery order.');
      return;
    }

    if (fulfillment === 'delivery' && group.minOrderAmount > 0 && group.subtotal < group.minOrderAmount) {
      setCartError(
        `Minimum order for delivery from ${group.shopName} is ₹${group.minOrderAmount.toFixed(0)}.`
      );
      return;
    }

    const idempotencyKey =
      idempotencyByShop[group.shopId] || makeIdempotencyKey(group.shopId);
    if (!idempotencyByShop[group.shopId]) {
      setIdempotencyByShop((prev) => ({ ...prev, [group.shopId]: idempotencyKey }));
    }

    setPlacingShopId(group.shopId);
    try {
      const appliedPromo = appliedPromoByShop[group.shopId];
      const baseNote = (notesByShop[group.shopId] || '').trim();
      const finalNotes = appliedPromo?.code
        ? baseNote.includes(`[Promo Code: ${appliedPromo.code}]`)
          ? baseNote
          : [baseNote, `[Promo Code: ${appliedPromo.code}]`].filter(Boolean).join(' ')
        : baseNote;

      const res = await api.placeOrder({
        shopId: group.shopId,
        fulfillmentType: fulfillment,
        paymentMethod,
        paymentReference: paymentMethod === 'upi_reference' ? upiRef : '',
        deliverySlot: slot,
        deliveryAddressId: fulfillment === 'delivery' ? selectedAddressId : null,
        customerPhone: (phoneInput || selectedAddress?.phone || '').trim(),
        notes: finalNotes,
        idempotencyKey,
        items: group.items.map((i) => ({ productId: i.productId, quantity: i.quantity })),
      });
      setPlacedOrder(res.order);
      addLoyaltyStamp({ id: group.shopId, name: group.shopName }, sessionUser?.id);
      setAppliedPromoByShop((prev) => {
        const next = { ...prev };
        delete next[group.shopId];
        return next;
      });
      setPromoInputByShop((prev) => {
        const next = { ...prev };
        delete next[group.shopId];
        return next;
      });
      setIdempotencyByShop((prev) => {
        const next = { ...prev };
        delete next[group.shopId];
        return next;
      });
      await Promise.all([reloadCart(), refreshPublicData()]);
    } catch (err: any) {
      setCartError(err?.message || 'Unable to place order');
    } finally {
      setPlacingShopId(null);
    }
  };

  return (
    <PublicLayout>
      <main className="flex-1 bg-light-surface-container-low py-8">
        <div className="max-w-6xl mx-auto px-6 flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-headline text-headline-lg text-light-on-surface">
                Cart &amp; local checkout
              </h1>
              <p className="font-body text-body-md text-light-on-surface-variant">
                Review products, choose Home Delivery or Shop Pickup, and place orders directly with local stores.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('explore')}
              className="px-4 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer"
            >
              Continue shopping
            </button>
          </div>

          {cartItems.length > 0 && !placedOrder && (
            <div className="px-4 py-3 rounded-md border border-light-outline-variant bg-light-surface flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 font-body text-body-sm text-light-on-surface-variant">
                <span className="material-symbols-outlined text-title-sm text-light-primary" aria-hidden="true">
                  schedule
                </span>
                <span>
                  {getCartSavedAt()
                    ? `Cart saved ${formatRelativeTime(getCartSavedAt()!)} — stock and pricing are re-checked when you place each order.`
                    : 'Stock and pricing are re-checked when you place each order.'}
                </span>
              </div>
              {sessionUser?.role === 'customer' && (
                <button
                  type="button"
                  onClick={() => navigate('customer-profile', { customerTab: 'orders' })}
                  className="font-label text-label-sm text-light-primary hover:underline cursor-pointer whitespace-nowrap"
                >
                  View past orders &amp; reorder →
                </button>
              )}
            </div>
          )}

          {cartError && (
            <div
              role="alert"
              className="px-4 py-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-md"
            >
              {cartError}
            </div>
          )}

          {placedOrder && (
            <section className="bg-light-surface border-2 border-light-secondary rounded-lg p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="w-11 h-11 rounded bg-success-container text-on-success-container flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                      check_circle
                    </span>
                  </span>
                  <div>
                    <p className="font-label text-label-sm text-light-secondary uppercase tracking-wider">
                      Order confirmed · {placedOrder.orderNumber}
                    </p>
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      Sent to {placedOrder.shopName}
                    </h2>
                  </div>
                </div>
                <span className="font-mono text-mono-md font-bold text-light-on-surface tabular-nums">
                  ₹{placedOrder.totalAmount.toFixed(2)}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm">
                <div>
                  <span className="text-light-on-surface-variant">Fulfillment: </span>
                  <strong className="text-light-on-surface">
                    {placedOrder.fulfillmentType === 'delivery' ? 'Home Delivery' : 'Shop Pickup'}
                  </strong>
                </div>
                <div className="tabular-nums">
                  <span className="text-light-on-surface-variant">Estimated time: </span>
                  <strong className="text-light-on-surface">{placedOrder.estimatedMinutes} mins</strong>
                </div>
                <div>
                  <span className="text-light-on-surface-variant">Status: </span>
                  <strong className="text-light-secondary">{placedOrder.status}</strong>
                </div>
              </div>

              {placedOrder.fulfillmentType === 'pickup' && placedOrder.pickupInstructions && (
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  <strong>Pickup instructions:</strong> {placedOrder.pickupInstructions}
                </p>
              )}

              <p className="inline-flex items-center gap-1.5 font-label text-label-sm text-light-secondary">
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  loyalty
                </span>
                <span>+1 loyalty stamp earned at {placedOrder.shopName}! View your stamp card in My Account.</span>
              </p>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => navigate('customer-profile')}
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
                >
                  Track order in My Account
                </button>
                <button
                  type="button"
                  onClick={() =>
                    printOrderSlip(
                      placedOrder,
                      placedOrder.shopName,
                      placedOrder.shopAddress,
                      'Customer Invoice / Receipt'
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                >
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    print
                  </span>
                  <span>Print receipt</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPlacedOrder(null)}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </section>
          )}

          {cartLoading ? (
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-10 text-center">
              <p className="font-body text-body-md text-light-on-surface-variant">Loading cart...</p>
            </div>
          ) : cartItems.length === 0 ? (
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
              <span className="material-symbols-outlined text-4xl text-light-outline" aria-hidden="true">
                shopping_cart
              </span>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Your local cart is empty
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
                Search nearby shops or products to add in-stock neighborhood goods for delivery or pickup.
              </p>
              <button
                type="button"
                onClick={() => navigate('explore')}
                className="mt-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container cursor-pointer"
              >
                Explore nearby products
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Customer Delivery Address & Contact */}
              <div className="lg:col-span-5 flex flex-col gap-5">
                {!sessionUser || sessionUser.role !== 'customer' ? (
                  <section className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-3">
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      Sign in to place your order
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Your cart items are saved locally and will merge automatically when you sign in with a customer account.
                    </p>
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        onClick={() => navigate('customer-login')}
                        className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
                      >
                        Customer sign in
                      </button>
                      <button
                        type="button"
                        onClick={() => navigate('customer-register')}
                        className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                      >
                        Create customer account
                      </button>
                    </div>
                  </section>
                ) : (
                  <section className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-headline text-headline-sm text-light-on-surface">
                        Delivery address &amp; contact
                      </h2>
                      <button
                        type="button"
                        onClick={() => setShowNewAddressForm((v) => !v)}
                        className="font-label text-label-md text-light-primary hover:underline cursor-pointer"
                      >
                        {showNewAddressForm ? 'Hide form' : '+ Add address'}
                      </button>
                    </div>

                    <label className="flex flex-col gap-1">
                      <span className="font-label text-label-sm text-light-on-surface">
                        Contact phone for order updates
                      </span>
                      <input
                        type="tel"
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                      />
                    </label>

                    {loadingAddresses ? (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Loading saved addresses...
                      </p>
                    ) : addresses.length > 0 ? (
                      <div className="flex flex-col gap-2.5">
                        {addresses.map((addr) => {
                          const selected = addr.id === selectedAddressId;
                          return (
                            <label
                              key={addr.id}
                              className={`p-3.5 rounded-md border cursor-pointer flex items-start gap-3 transition-colors ${
                                selected
                                  ? 'border-light-primary bg-light-surface-container-low ring-1 ring-light-primary/25'
                                  : 'border-light-outline-variant bg-light-surface hover:border-light-outline'
                              }`}
                            >
                              <input
                                type="radio"
                                name="selected-address"
                                checked={selected}
                                onChange={() => setSelectedAddressId(addr.id)}
                                className="mt-1 text-light-primary"
                              />
                              <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-title text-title-sm text-light-on-surface inline-flex items-center gap-1.5">
                                    <span className="material-symbols-outlined text-body-md text-light-primary" aria-hidden="true">
                                      {addr.label.toLowerCase().includes('work') ? 'work' : 'home'}
                                    </span>
                                    <span>
                                      {addr.label}
                                      {addr.recipientName ? ` · ${addr.recipientName}` : ''}
                                    </span>
                                  </span>
                                  <div className="flex items-center gap-2">
                                    {addr.isDefault && (
                                      <span className="font-label text-label-sm px-1.5 py-0.5 rounded bg-light-secondary-container/40 text-light-secondary">
                                        Default
                                      </span>
                                    )}
                                    {selected && (
                                      <span className="font-label text-label-sm text-light-primary font-semibold">
                                        Selected
                                      </span>
                                    )}
                                  </div>
                                </div>
                                <p className="font-body text-body-sm text-light-on-surface-variant">
                                  {[addr.addressLine, addr.area, addr.city, addr.state, addr.pinCode]
                                    .filter(Boolean)
                                    .join(', ')}
                                </p>
                                {addr.landmark && (
                                  <p className="font-body text-body-sm text-light-outline">
                                    Landmark: {addr.landmark}
                                  </p>
                                )}
                                {addr.phone && (
                                  <p className="font-body text-body-sm text-light-outline tabular-nums">
                                    Phone: {addr.phone}
                                  </p>
                                )}
                              </div>
                            </label>
                          );
                        })}
                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            onClick={() => navigate('customer-profile')}
                            className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                          >
                            Edit or manage saved addresses →
                          </button>
                        </div>
                      </div>
                    ) : (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        No saved delivery addresses yet. Add one below for Home Delivery orders.
                      </p>
                    )}

                    {showNewAddressForm && (
                      <form
                        onSubmit={handleSaveNewAddress}
                        className="border-t border-light-outline-variant pt-4 flex flex-col gap-3"
                      >
                        <h3 className="font-title text-title-sm text-light-on-surface">
                          New delivery address
                        </h3>
                        <div className="grid grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            value={addrLabel}
                            onChange={(e) => setAddrLabel(e.target.value)}
                            placeholder="Label (Home, Work)"
                            className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                          />
                          <input
                            type="text"
                            value={addrRecipient}
                            onChange={(e) => setAddrRecipient(e.target.value)}
                            placeholder="Recipient name"
                            className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                          />
                        </div>
                        <input
                          type="tel"
                          value={addrPhone}
                          onChange={(e) => setAddrPhone(e.target.value)}
                          placeholder="Delivery phone"
                          className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                        />
                        <input
                          type="text"
                          required
                          value={addrLine}
                          onChange={(e) => setAddrLine(e.target.value)}
                          placeholder="House / Flat / Street address *"
                          className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                        />
                        <div className="grid grid-cols-2 gap-2.5">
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
                            placeholder="PIN code *"
                            className="rounded border border-light-outline-variant px-3 py-2 font-mono text-mono-sm tabular-nums"
                          />
                        </div>
                        <input
                          type="text"
                          value={addrLandmark}
                          onChange={(e) => setAddrLandmark(e.target.value)}
                          placeholder="Landmark (optional)"
                          className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                        />
                        {customerLocation.latitude !== null && customerLocation.longitude !== null && (
                          <label className="flex items-center gap-2 font-body text-body-sm text-light-on-surface cursor-pointer">
                            <input
                              type="checkbox"
                              checked={addrUseGps}
                              onChange={(e) => setAddrUseGps(e.target.checked)}
                            />
                            <span className="tabular-nums">
                              Attach active GPS ({customerLocation.latitude.toFixed(4)},{' '}
                              {customerLocation.longitude.toFixed(4)}) for delivery radius check
                            </span>
                          </label>
                        )}
                        <button
                          type="submit"
                          disabled={savingAddress}
                          className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
                        >
                          {savingAddress ? 'Saving address...' : 'Save address'}
                        </button>
                      </form>
                    )}
                  </section>
                )}
              </div>

              {/* Right Column: Per-Shop Cart & Checkout Cards */}
              <div className="lg:col-span-7 flex flex-col gap-6">
                {shopGroups.map((group) => {
                  const canDeliver = group.deliveryEnabled && group.deliveryAvailable;
                  const canPickup = group.pickupEnabled;
                  const fulfillment: FulfillmentType =
                    fulfillmentByShop[group.shopId] || (canDeliver ? 'delivery' : 'pickup');
                  const paymentMethod: OrderPaymentMethod =
                    paymentByShop[group.shopId] ||
                    (fulfillment === 'pickup' ? 'pay_at_pickup' : 'cod');
                  const deliveryFee = fulfillment === 'delivery' ? group.deliveryFee : 0;
                  const total = Number((group.subtotal + deliveryFee).toFixed(2));
                  const belowMinOrder =
                    fulfillment === 'delivery' &&
                    group.minOrderAmount > 0 &&
                    group.subtotal < group.minOrderAmount;

                  let distanceKm: number | null = null;
                  const refLat = selectedAddress?.latitude ?? customerLocation.latitude;
                  const refLng = selectedAddress?.longitude ?? customerLocation.longitude;
                  if (
                    refLat !== null &&
                    refLng !== null &&
                    group.shopLatitude !== null &&
                    group.shopLongitude !== null
                  ) {
                    distanceKm = Number(
                      haversineKm(refLat, refLng, group.shopLatitude, group.shopLongitude).toFixed(2)
                    );
                  }
                  const outsideRadius =
                    fulfillment === 'delivery' &&
                    distanceKm !== null &&
                    distanceKm > group.deliveryRadiusKm;

                  return (
                    <section
                      key={group.shopId}
                      className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden"
                    >
                      <div className="p-5 border-b border-light-outline-variant bg-light-surface-container-low flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <button
                            type="button"
                            onClick={() =>
                              navigate('business-details', { businessId: group.shopId })
                            }
                            className="font-headline text-headline-sm text-light-primary hover:underline cursor-pointer text-left"
                          >
                            {group.shopName}
                          </button>
                          <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                            {[group.shopArea, group.shopCity, group.shopPinCode]
                              .filter(Boolean)
                              .join(', ')}
                            {distanceKm !== null ? ` · ${distanceKm} km away` : ''}
                            {` · Prep ~${group.prepTimeMinutes} mins`}
                          </p>
                        </div>
                      </div>

                      {/* Items */}
                      <div className="divide-y divide-light-outline-variant px-5">
                        {group.items.map((item) => (
                          <div
                            key={item.productId}
                            className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <ResilientImage
                                src={item.imageUrl}
                                alt={item.productName}
                                fallbackIcon="inventory_2"
                                className="w-14 h-14 rounded object-cover border border-light-outline-variant shrink-0"
                              />
                              <div className="min-w-0">
                                <p className="font-title text-title-sm text-light-on-surface truncate">
                                  {item.productName}
                                </p>
                                <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                                  {[item.brand, item.unit, `₹${item.unitPrice.toFixed(2)}`]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                                <p className="font-body text-body-sm text-light-outline tabular-nums">
                                  {item.availableStock} in stock
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <div className="inline-flex items-center border border-light-outline-variant rounded">
                                <button
                                  type="button"
                                  aria-label={`Decrease ${item.productName}`}
                                  onClick={() =>
                                    updateCartQty(item.productId, item.quantity - 1).catch((e) =>
                                      setCartError(e?.message || 'Unable to update cart')
                                    )
                                  }
                                  className="px-2.5 py-1 hover:bg-light-surface-container-low font-label text-label-md cursor-pointer"
                                >
                                  −
                                </button>
                                <span className="px-3 py-1 font-mono text-mono-sm tabular-nums">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  disabled={item.quantity >= item.availableStock}
                                  aria-label={`Increase ${item.productName}`}
                                  onClick={() =>
                                    updateCartQty(item.productId, item.quantity + 1).catch((e) =>
                                      setCartError(e?.message || 'Unable to update cart')
                                    )
                                  }
                                  className="px-2.5 py-1 hover:bg-light-surface-container-low disabled:opacity-40 font-label text-label-md cursor-pointer"
                                >
                                  +
                                </button>
                              </div>

                              <span className="w-20 text-right font-title text-title-sm text-light-on-surface tabular-nums">
                                ₹{(item.unitPrice * item.quantity).toFixed(2)}
                              </span>

                              <button
                                type="button"
                                aria-label={`Remove ${item.productName}`}
                                onClick={() => removeFromCart(item.productId)}
                                className="p-1.5 rounded text-light-error hover:bg-light-error-container/30 cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                  delete
                                </span>
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Fulfillment, Slot & Payment Controls */}
                      <div className="p-5 border-t border-light-outline-variant bg-light-surface-container-low flex flex-col gap-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label
                            className={`p-3 rounded border flex items-start gap-2.5 ${
                              !canDeliver
                                ? 'opacity-50 cursor-not-allowed bg-light-surface border-light-outline-variant'
                                : fulfillment === 'delivery'
                                ? 'border-light-primary bg-light-surface cursor-pointer'
                                : 'border-light-outline-variant bg-light-surface cursor-pointer'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`fulfillment-${group.shopId}`}
                              disabled={!canDeliver}
                              checked={fulfillment === 'delivery'}
                              onChange={() => {
                                setFulfillmentByShop((prev) => ({
                                  ...prev,
                                  [group.shopId]: 'delivery',
                                }));
                                if (paymentMethod === 'pay_at_pickup') {
                                  setPaymentByShop((prev) => ({ ...prev, [group.shopId]: 'cod' }));
                                }
                              }}
                              className="mt-1"
                            />
                            <div>
                              <span className="font-title text-title-sm text-light-on-surface block">
                                Home Delivery
                              </span>
                              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                                {canDeliver
                                  ? `Fee ₹${group.deliveryFee.toFixed(0)} · Within ${group.deliveryRadiusKm} km`
                                  : 'Currently unavailable from this shop'}
                              </span>
                            </div>
                          </label>

                          <label
                            className={`p-3 rounded border flex items-start gap-2.5 ${
                              !canPickup
                                ? 'opacity-50 cursor-not-allowed bg-light-surface border-light-outline-variant'
                                : fulfillment === 'pickup'
                                ? 'border-light-primary bg-light-surface cursor-pointer'
                                : 'border-light-outline-variant bg-light-surface cursor-pointer'
                            }`}
                          >
                            <input
                              type="radio"
                              name={`fulfillment-${group.shopId}`}
                              disabled={!canPickup}
                              checked={fulfillment === 'pickup'}
                              onChange={() => {
                                setFulfillmentByShop((prev) => ({
                                  ...prev,
                                  [group.shopId]: 'pickup',
                                }));
                                if (paymentMethod === 'cod') {
                                  setPaymentByShop((prev) => ({
                                    ...prev,
                                    [group.shopId]: 'pay_at_pickup',
                                  }));
                                }
                              }}
                              className="mt-1"
                            />
                            <div>
                              <span className="font-title text-title-sm text-light-on-surface block">
                                Shop Pickup
                              </span>
                              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                                {canPickup ? '₹0 fee · Collect at counter' : 'Pickup not enabled'}
                              </span>
                            </div>
                          </label>
                        </div>

                        {fulfillment === 'pickup' && group.pickupInstructions && (
                          <p className="px-3 py-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm text-light-on-surface-variant">
                            <strong>Pickup note:</strong> {group.pickupInstructions}
                          </p>
                        )}

                        {belowMinOrder && (
                          <p className="px-3 py-2 rounded bg-warning-container text-on-warning-container font-body text-body-sm tabular-nums">
                            Add ₹{(group.minOrderAmount - group.subtotal).toFixed(2)} more to meet the ₹
                            {group.minOrderAmount.toFixed(0)} minimum delivery order, or switch to Shop Pickup.
                          </p>
                        )}

                        {outsideRadius && (
                          <p className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm tabular-nums">
                            Selected location is {distanceKm} km away, outside this shop&apos;s {group.deliveryRadiusKm} km delivery radius. Choose Shop Pickup or change address.
                          </p>
                        )}

                        <div className="flex flex-col gap-3">
                          <div className="flex flex-col gap-1.5">
                            <span className="font-label text-label-sm text-light-on-surface">
                              Preferred {fulfillment === 'delivery' ? 'delivery' : 'pickup'} slot
                            </span>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                              {[
                                { value: 'ASAP', label: `ASAP`, sub: `~${group.prepTimeMinutes}m prep` },
                                { value: 'Today Morning (9 AM - 12 PM)', label: 'Today AM', sub: '9 AM – 12 PM' },
                                { value: 'Today Afternoon (12 PM - 4 PM)', label: 'Today PM', sub: '12 – 4 PM' },
                                { value: 'Today Evening (4 PM - 8 PM)', label: 'Today Eve', sub: '4 – 8 PM' },
                                { value: 'Tomorrow Morning (9 AM - 12 PM)', label: 'Tomorrow AM', sub: '9 AM – 12 PM' },
                                { value: 'Tomorrow Evening (4 PM - 8 PM)', label: 'Tomorrow Eve', sub: '4 – 8 PM' },
                              ].map((slotOpt) => {
                                const activeSlot = (slotByShop[group.shopId] || 'ASAP') === slotOpt.value;
                                return (
                                  <button
                                    key={slotOpt.value}
                                    type="button"
                                    onClick={() =>
                                      setSlotByShop((prev) => ({
                                        ...prev,
                                        [group.shopId]: slotOpt.value,
                                      }))
                                    }
                                    className={`px-2.5 py-2 rounded border text-left transition-colors cursor-pointer ${
                                      activeSlot
                                        ? 'border-light-primary bg-light-primary/10 text-light-primary'
                                        : 'border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-outline'
                                    }`}
                                  >
                                    <span className="block font-label text-label-sm leading-tight">
                                      {slotOpt.label}
                                    </span>
                                    <span className="block font-body text-[11px] text-light-on-surface-variant tabular-nums">
                                      {slotOpt.sub}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>

                          <label className="flex flex-col gap-1">
                            <span className="font-label text-label-sm text-light-on-surface">
                              Payment method
                            </span>
                            <select
                              value={paymentMethod}
                              onChange={(e) =>
                                setPaymentByShop((prev) => ({
                                  ...prev,
                                  [group.shopId]: e.target.value as OrderPaymentMethod,
                                }))
                              }
                              className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                            >
                              {fulfillment === 'delivery' ? (
                                <option value="cod">Cash on Delivery (COD)</option>
                              ) : (
                                <option value="pay_at_pickup">Pay at Shop Pickup</option>
                              )}
                              <option value="upi_reference">UPI Reference / Direct Transfer</option>
                            </select>
                          </label>
                        </div>

                        {paymentMethod === 'upi_reference' && (
                          <input
                            type="text"
                            value={upiRefByShop[group.shopId] || ''}
                            onChange={(e) =>
                              setUpiRefByShop((prev) => ({
                                ...prev,
                                [group.shopId]: e.target.value,
                              }))
                            }
                            placeholder="Optional UPI transaction reference ID"
                            className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-mono text-mono-sm"
                          />
                        )}

                        {/* Promo Code Section */}
                        {(() => {
                          const shopActiveOffers = activeOffers.filter((o) => {
                            if (o.shopId !== group.shopId || o.status !== 'Active') return false;
                            const exp = getOfferExpiryMeta(o.validUntilDate);
                            return !exp?.expired;
                          });
                          const appliedPromo = appliedPromoByShop[group.shopId];
                          const rawInput = promoInputByShop[group.shopId] || '';
                          const applyCode = (codeRaw: string) => {
                            const normalized = codeRaw.trim().toUpperCase();
                            if (!normalized) {
                              setPromoFeedbackByShop((prev) => ({
                                ...prev,
                                [group.shopId]: 'Enter a promo code to apply.',
                              }));
                              return;
                            }
                            const match = shopActiveOffers.find(
                              (o) => o.code.trim().toUpperCase() === normalized
                            );
                            if (match) {
                              const hasSavings =
                                typeof match.originalPrice === 'number' &&
                                typeof match.discountedPrice === 'number' &&
                                match.originalPrice > match.discountedPrice;
                              const note = hasSavings
                                ? `${match.badgeText || match.title} (est. ₹${(
                                    match.originalPrice! - match.discountedPrice!
                                  ).toFixed(0)} off item offer)`
                                : `${match.badgeText || match.title}`;
                              setAppliedPromoByShop((prev) => ({
                                ...prev,
                                [group.shopId]: { code: normalized, offer: match, note },
                              }));
                              setPromoInputByShop((prev) => ({ ...prev, [group.shopId]: normalized }));
                              setPromoFeedbackByShop((prev) => ({ ...prev, [group.shopId]: '' }));
                            } else {
                              setAppliedPromoByShop((prev) => ({
                                ...prev,
                                [group.shopId]: {
                                  code: normalized,
                                  note: 'Code will be shared with the shop in your order note for verification.',
                                },
                              }));
                              setPromoFeedbackByShop((prev) => ({
                                ...prev,
                                [group.shopId]:
                                  'No matching active storefront code found — sent to vendor to verify.',
                              }));
                            }
                          };

                          return (
                            <div className="rounded-md border border-dashed border-light-outline-variant bg-light-surface p-3 flex flex-col gap-2">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-label text-label-sm text-light-on-surface inline-flex items-center gap-1.5">
                                  <span className="material-symbols-outlined text-body-md text-light-secondary" aria-hidden="true">
                                    local_offer
                                  </span>
                                  <span>Promo code</span>
                                </span>
                                {appliedPromo && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setAppliedPromoByShop((prev) => {
                                        const next = { ...prev };
                                        delete next[group.shopId];
                                        return next;
                                      });
                                      setPromoFeedbackByShop((prev) => ({
                                        ...prev,
                                        [group.shopId]: '',
                                      }));
                                    }}
                                    className="font-label text-label-sm text-light-error hover:underline cursor-pointer"
                                  >
                                    Remove
                                  </button>
                                )}
                              </div>
                              <div className="flex items-center gap-2">
                                <input
                                  type="text"
                                  value={rawInput}
                                  onChange={(e) =>
                                    setPromoInputByShop((prev) => ({
                                      ...prev,
                                      [group.shopId]: e.target.value.toUpperCase(),
                                    }))
                                  }
                                  placeholder="Enter code (e.g. SAVE15)"
                                  className="flex-1 min-w-0 rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-mono text-mono-sm uppercase"
                                />
                                <button
                                  type="button"
                                  onClick={() => applyCode(rawInput)}
                                  className="px-3 py-1.5 rounded border border-light-primary text-light-primary font-label text-label-sm hover:bg-light-primary/5 cursor-pointer whitespace-nowrap"
                                >
                                  Apply
                                </button>
                              </div>
                              {shopActiveOffers.length > 0 && !appliedPromo && (
                                <div className="flex flex-wrap items-center gap-1.5">
                                  <span className="font-body text-[11px] text-light-on-surface-variant">
                                    Available:
                                  </span>
                                  {shopActiveOffers.slice(0, 3).map((offer) => (
                                    <button
                                      key={offer.id}
                                      type="button"
                                      onClick={() => applyCode(offer.code)}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-light-secondary/40 bg-light-secondary-container/25 text-light-secondary font-mono text-[11px] hover:bg-light-secondary-container/45 cursor-pointer"
                                    >
                                      <span>{offer.code}</span>
                                      {offer.badgeText && (
                                        <span className="font-body">· {offer.badgeText}</span>
                                      )}
                                    </button>
                                  ))}
                                </div>
                              )}
                              {appliedPromo && (
                                <p className="font-body text-body-sm text-light-secondary">
                                  <strong>{appliedPromo.code} attached:</strong> {appliedPromo.note}{' '}
                                  <span className="text-light-on-surface-variant">
                                    (Discount verified by shop on confirmation.)
                                  </span>
                                </p>
                              )}
                              {!appliedPromo && promoFeedbackByShop[group.shopId] && (
                                <p className="font-body text-body-sm text-light-on-surface-variant">
                                  {promoFeedbackByShop[group.shopId]}
                                </p>
                              )}
                            </div>
                          );
                        })()}

                        <input
                          type="text"
                          value={notesByShop[group.shopId] || ''}
                          onChange={(e) =>
                            setNotesByShop((prev) => ({ ...prev, [group.shopId]: e.target.value }))
                          }
                          placeholder="Order notes for the shop (e.g. call on arrival)"
                          className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                        />

                        <div className="border-t border-light-outline-variant pt-3 flex flex-col gap-1.5 font-body text-body-sm tabular-nums">
                          <div className="flex justify-between">
                            <span className="text-light-on-surface-variant">Items subtotal</span>
                            <span className="text-light-on-surface">₹{group.subtotal.toFixed(2)}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-light-on-surface-variant">
                              {fulfillment === 'delivery' ? 'Delivery fee' : 'Pickup fee'}
                            </span>
                            <span className="text-light-on-surface">₹{deliveryFee.toFixed(2)}</span>
                          </div>
                          {appliedPromoByShop[group.shopId] && (
                            <div className="flex justify-between text-light-secondary">
                              <span>Promo code</span>
                              <span className="font-mono text-label-sm">
                                {appliedPromoByShop[group.shopId].code} (shop verifies)
                              </span>
                            </div>
                          )}
                          <div className="flex justify-between font-title text-title-md pt-1">
                            <span className="text-light-on-surface">Total payable</span>
                            <span className="text-light-primary">₹{total.toFixed(2)}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={
                            placingShopId === group.shopId ||
                            belowMinOrder ||
                            outsideRadius ||
                            (!canDeliver && !canPickup)
                          }
                          onClick={() => handlePlaceOrderForShop(group)}
                          className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            shopping_bag
                          </span>
                          <span>
                            {placingShopId === group.shopId
                              ? 'Placing order...'
                              : sessionUser?.role === 'customer'
                              ? `Place ${fulfillment === 'delivery' ? 'Delivery' : 'Pickup'} Order · ₹${total.toFixed(2)}`
                              : 'Sign in as customer to place order'}
                          </span>
                        </button>
                      </div>
                    </section>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </main>
    </PublicLayout>
  );
};
