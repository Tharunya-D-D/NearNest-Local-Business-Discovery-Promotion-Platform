import React, { useEffect, useMemo, useState } from 'react';
import { VendorSidebarLayout } from '../components/VendorSidebarLayout';
import { useApp } from '../context/AppContext';
import { useVendor } from '../context/VendorContext';
import { api } from '../services/api';
import type { DeliveryMode } from '../types';
import { getVendorOrderControlPrefs, saveVendorOrderControlPrefs } from '../utils/discovery';

export const VendorDeliveryPage: React.FC = () => {
  const { refreshPublicData } = useApp();
  const { activeShop, canManageActiveShop, vendorOrders, reloadVendorData } = useVendor();

  const [deliveryEnabled, setDeliveryEnabled] = useState(true);
  const [pickupEnabled, setPickupEnabled] = useState(true);
  const [deliveryAvailable, setDeliveryAvailable] = useState(true);
  const [deliveryRadiusKm, setDeliveryRadiusKm] = useState('5');
  const [deliveryFee, setDeliveryFee] = useState('25');
  const [minOrderAmount, setMinOrderAmount] = useState('0');
  const [prepTimeMinutes, setPrepTimeMinutes] = useState('25');
  const [pickupInstructions, setPickupInstructions] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<DeliveryMode>('both');

  const [dailyCapEnabled, setDailyCapEnabled] = useState(false);
  const [dailyCapMax, setDailyCapMax] = useState('50');
  const [pauseReason, setPauseReason] = useState('');
  const [pauseUntilIso, setPauseUntilIso] = useState<string | null>(null);
  const [togglingPause, setTogglingPause] = useState(false);

  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeShop?.deliverySettings) return;
    const ds = activeShop.deliverySettings;
    setDeliveryEnabled(ds.deliveryEnabled);
    setPickupEnabled(ds.pickupEnabled);
    setDeliveryAvailable(ds.deliveryAvailable);
    setDeliveryRadiusKm(String(ds.deliveryRadiusKm));
    setDeliveryFee(String(ds.deliveryFee));
    setMinOrderAmount(String(ds.minOrderAmount));
    setPrepTimeMinutes(String(ds.prepTimeMinutes));
    setPickupInstructions(ds.pickupInstructions || '');
    setDeliveryMode(ds.deliveryMode);
    const prefs = getVendorOrderControlPrefs(activeShop.id);
    setDailyCapEnabled(prefs.dailyCapEnabled);
    setDailyCapMax(String(prefs.dailyCapMax));
    setPauseReason(prefs.pauseReason);
    setPauseUntilIso(prefs.pauseUntilIso);
  }, [activeShop]);

  const todayOrdersCount = useMemo(() => {
    const todayPrefix = new Date().toISOString().slice(0, 10);
    return vendorOrders.filter(
      (o) =>
        o.createdAt?.slice(0, 10) === todayPrefix &&
        o.status !== 'Cancelled' &&
        o.status !== 'Rejected'
    ).length;
  }, [vendorOrders]);

  const handleQuickPauseToggle = async (pause: boolean, minutes?: number) => {
    if (!activeShop || !canManageActiveShop) return;
    setTogglingPause(true);
    setError(null);
    const nextUntil = pause && minutes ? new Date(Date.now() + minutes * 60_000).toISOString() : null;
    try {
      await api.updateVendorDeliverySettings(activeShop.id, {
        deliveryEnabled,
        pickupEnabled,
        deliveryAvailable: pause ? false : true,
        deliveryRadiusKm: Number(deliveryRadiusKm) || 5,
        deliveryFee: Number(deliveryFee) || 0,
        minOrderAmount: Number(minOrderAmount) || 0,
        prepTimeMinutes: Math.round(Number(prepTimeMinutes) || 25),
        pickupInstructions: pickupInstructions.trim(),
        deliveryMode,
      });
      setDeliveryAvailable(!pause);
      setPauseUntilIso(nextUntil);
      saveVendorOrderControlPrefs(activeShop.id, {
        dailyCapEnabled,
        dailyCapMax: Math.max(1, Math.round(Number(dailyCapMax) || 50)),
        pauseReason: pause ? pauseReason.trim() : '',
        pauseUntilIso: nextUntil,
      });
      await Promise.all([reloadVendorData(), refreshPublicData()]);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3000);
    } catch (err: any) {
      setError(err?.message || 'Failed to update delivery availability');
    } finally {
      setTogglingPause(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;
    setError(null);
    setSavedBanner(false);

    const radius = Number(deliveryRadiusKm);
    const fee = Number(deliveryFee);
    const minOrd = Number(minOrderAmount);
    const prep = Number(prepTimeMinutes);

    if (Number.isNaN(radius) || radius < 0.5 || radius > 200) {
      setError('Delivery radius must be between 0.5 and 200 km.');
      return;
    }
    if (Number.isNaN(fee) || fee < 0) {
      setError('Delivery fee must be 0 or greater.');
      return;
    }
    if (Number.isNaN(minOrd) || minOrd < 0) {
      setError('Minimum order amount must be 0 or greater.');
      return;
    }
    if (Number.isNaN(prep) || prep < 5) {
      setError('Preparation time must be at least 5 minutes.');
      return;
    }

    const derivedMode: DeliveryMode =
      deliveryEnabled && pickupEnabled
        ? 'both'
        : deliveryEnabled
        ? 'vendor_delivery'
        : 'shop_pickup';

    setSaving(true);
    try {
      await api.updateVendorDeliverySettings(activeShop.id, {
        deliveryEnabled,
        pickupEnabled,
        deliveryAvailable: deliveryEnabled ? deliveryAvailable : false,
        deliveryRadiusKm: radius,
        deliveryFee: fee,
        minOrderAmount: minOrd,
        prepTimeMinutes: Math.round(prep),
        pickupInstructions: pickupInstructions.trim(),
        deliveryMode: deliveryMode || derivedMode,
      });
      saveVendorOrderControlPrefs(activeShop.id, {
        dailyCapEnabled,
        dailyCapMax: Math.max(1, Math.round(Number(dailyCapMax) || 50)),
        pauseReason: deliveryAvailable ? '' : pauseReason.trim(),
        pauseUntilIso: deliveryAvailable ? null : pauseUntilIso,
      });
      await Promise.all([reloadVendorData(), refreshPublicData()]);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 3500);
    } catch (err: any) {
      setError(err?.message || 'Failed to update delivery & pickup configuration');
    } finally {
      setSaving(false);
    }
  };

  return (
    <VendorSidebarLayout
      activeSection="vendor-delivery"
      headerTitle="Delivery, pickup & fulfillment settings"
    >
      {activeShop && (
        <main className="flex-1 p-6 max-w-4xl w-full mx-auto flex flex-col gap-6">
          {/* Quick Delivery Pause Banner & Daily Cap Controls */}
          <section
            className={`rounded-md border p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
              deliveryAvailable && deliveryEnabled
                ? 'bg-success-container/35 border-light-secondary/40'
                : 'bg-warning-container/60 border-warning/40'
            }`}
          >
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span
                  className={`material-symbols-outlined text-title-md ${
                    deliveryAvailable && deliveryEnabled ? 'text-light-secondary' : 'text-warning'
                  }`}
                  aria-hidden="true"
                >
                  {deliveryAvailable && deliveryEnabled ? 'local_shipping' : 'pause_circle'}
                </span>
                <h2 className="font-title text-title-md text-light-on-surface">
                  {deliveryAvailable && deliveryEnabled
                    ? 'Home delivery is live right now'
                    : 'Home delivery is paused'}
                </h2>
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                {deliveryAvailable && deliveryEnabled
                  ? 'Pause instantly during rush hours, heavy rain, or staff breaks—pickup remains unaffected.'
                  : pauseUntilIso
                  ? `Paused until roughly ${new Date(pauseUntilIso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}${pauseReason ? ` · ${pauseReason}` : ''}.`
                  : pauseReason || 'Customers currently see pickup only until you resume delivery.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {deliveryAvailable && deliveryEnabled ? (
                <>
                  <button
                    type="button"
                    disabled={togglingPause || !canManageActiveShop}
                    onClick={() => handleQuickPauseToggle(true, 30)}
                    className="px-3 py-1.5 rounded border border-warning/50 bg-light-surface font-label text-label-sm text-warning hover:bg-warning-container/40 cursor-pointer disabled:opacity-50"
                  >
                    Pause 30m
                  </button>
                  <button
                    type="button"
                    disabled={togglingPause || !canManageActiveShop}
                    onClick={() => handleQuickPauseToggle(true, 60)}
                    className="px-3 py-1.5 rounded border border-warning/50 bg-light-surface font-label text-label-sm text-warning hover:bg-warning-container/40 cursor-pointer disabled:opacity-50"
                  >
                    Pause 1h
                  </button>
                  <button
                    type="button"
                    disabled={togglingPause || !canManageActiveShop}
                    onClick={() => handleQuickPauseToggle(true)}
                    className="px-3.5 py-1.5 rounded bg-warning text-on-warning font-label text-label-sm cursor-pointer disabled:opacity-50"
                  >
                    Pause now
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  disabled={togglingPause || !canManageActiveShop || !deliveryEnabled}
                  onClick={() => handleQuickPauseToggle(false)}
                  className="px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md cursor-pointer disabled:opacity-50"
                >
                  Resume delivery
                </button>
              )}
            </div>
          </section>

          <form
            onSubmit={handleSave}
            className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-6"
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-light-outline-variant pb-4">
              <div>
                <h2 className="font-title text-title-lg text-light-on-surface">
                  Hyperlocal Delivery &amp; In-Shop Pickup Rules
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Configure how nearby customers can place orders with {activeShop.name}.
                </p>
              </div>
              <button
                type="submit"
                disabled={saving || !canManageActiveShop}
                className="px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                {saving ? 'Saving...' : 'Save delivery settings'}
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="px-4 py-2.5 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm"
              >
                {error}
              </div>
            )}

            {savedBanner && (
              <div className="px-4 py-2.5 rounded bg-success-container text-on-success-container font-label text-label-md">
                Delivery and pickup rules updated across NearNest search and checkout.
              </div>
            )}

            {/* Toggle Controls */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <label className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deliveryEnabled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setDeliveryEnabled(checked);
                    setDeliveryMode(
                      checked && pickupEnabled
                        ? 'both'
                        : checked
                        ? 'vendor_delivery'
                        : 'shop_pickup'
                    );
                  }}
                  className="mt-1 rounded border-light-outline-variant text-light-primary"
                />
                <div>
                  <p className="font-title text-title-sm text-light-on-surface">
                    Home Delivery Enabled
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Allow customers within your radius to order delivery.
                  </p>
                </div>
              </label>

              <label className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={deliveryAvailable}
                  disabled={!deliveryEnabled}
                  onChange={(e) => setDeliveryAvailable(e.target.checked)}
                  className="mt-1 rounded border-light-outline-variant text-light-primary disabled:opacity-40"
                />
                <div>
                  <p className="font-title text-title-sm text-light-on-surface">
                    Accepting Delivery Now
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Temporarily pause home delivery during rush hours without losing config.
                  </p>
                </div>
              </label>

              <label className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low flex items-start gap-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pickupEnabled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setPickupEnabled(checked);
                    setDeliveryMode(
                      deliveryEnabled && checked
                        ? 'both'
                        : deliveryEnabled
                        ? 'vendor_delivery'
                        : 'shop_pickup'
                    );
                  }}
                  className="mt-1 rounded border-light-outline-variant text-light-primary"
                />
                <div>
                  <p className="font-title text-title-sm text-light-on-surface">
                    Shop Pickup Enabled
                  </p>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Zero delivery fee when customers collect in-store.
                  </p>
                </div>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Delivery Radius (km)
                </span>
                <input
                  type="number"
                  min={0.5}
                  max={200}
                  step={0.5}
                  value={deliveryRadiusKm}
                  onChange={(e) => setDeliveryRadiusKm(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md tabular-nums focus:border-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Delivery Fee (₹)
                </span>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={deliveryFee}
                  onChange={(e) => setDeliveryFee(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md tabular-nums focus:border-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Minimum Order (₹)
                </span>
                <input
                  type="number"
                  min={0}
                  step={10}
                  value={minOrderAmount}
                  onChange={(e) => setMinOrderAmount(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md tabular-nums focus:border-light-primary focus:outline-none"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Prep Time (mins)
                </span>
                <input
                  type="number"
                  min={5}
                  step={5}
                  value={prepTimeMinutes}
                  onChange={(e) => setPrepTimeMinutes(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md tabular-nums focus:border-light-primary focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Fulfillment Mode
                </span>
                <select
                  value={deliveryMode}
                  onChange={(e) => setDeliveryMode(e.target.value as DeliveryMode)}
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md focus:border-light-primary focus:outline-none"
                >
                  <option value="both">Vendor Local Delivery &amp; Shop Pickup</option>
                  <option value="vendor_delivery">Vendor Local Delivery Only</option>
                  <option value="shop_pickup">Shop Pickup Only</option>
                </select>
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  In-Shop Pickup Instructions (optional)
                </span>
                <input
                  type="text"
                  value={pickupInstructions}
                  onChange={(e) => setPickupInstructions(e.target.value)}
                  placeholder="e.g. Collect at Express Pickup Counter with order number"
                  className="rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md focus:border-light-primary focus:outline-none"
                />
              </label>
            </div>

            {/* Daily Order Cap Controls */}
            <div className="border-t border-light-outline-variant pt-5 flex flex-col gap-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={dailyCapEnabled}
                    onChange={(e) => setDailyCapEnabled(e.target.checked)}
                    className="rounded border-light-outline-variant text-light-primary"
                  />
                  <span>
                    <strong className="font-title text-title-sm text-light-on-surface block">
                      Daily Order Cap Reminder
                    </strong>
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      Track daily order volume and show a warning on your Orders Queue when full (saved on this device).
                    </span>
                  </span>
                </label>
                {dailyCapEnabled && (
                  <label className="flex items-center gap-2">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Max / day
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={1000}
                      value={dailyCapMax}
                      onChange={(e) => setDailyCapMax(e.target.value)}
                      className="w-24 rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm tabular-nums"
                    />
                  </label>
                )}
              </div>

              {dailyCapEnabled && (
                <div className="p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2">
                  <div className="flex items-center justify-between font-label text-label-sm tabular-nums">
                    <span className="text-light-on-surface">
                      Today&apos;s orders: {todayOrdersCount} / {Math.max(1, Math.round(Number(dailyCapMax) || 50))}
                    </span>
                    <span
                      className={
                        todayOrdersCount >= Math.max(1, Math.round(Number(dailyCapMax) || 50))
                          ? 'text-light-error'
                          : 'text-light-secondary'
                      }
                    >
                      {Math.min(
                        100,
                        Math.round(
                          (todayOrdersCount / Math.max(1, Math.round(Number(dailyCapMax) || 50))) *
                            100
                        )
                      )}
                      %
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-light-surface-container overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        todayOrdersCount >= Math.max(1, Math.round(Number(dailyCapMax) || 50))
                          ? 'bg-light-error'
                          : 'bg-light-secondary'
                      }`}
                      style={{
                        width: `${Math.min(
                          100,
                          Math.round(
                            (todayOrdersCount /
                              Math.max(1, Math.round(Number(dailyCapMax) || 50))) *
                              100
                          )
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              <label className="flex flex-col gap-1.5 max-w-md">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Pause reason note (shown here when paused)
                </span>
                <input
                  type="text"
                  value={pauseReason}
                  onChange={(e) => setPauseReason(e.target.value)}
                  placeholder="e.g. Heavy rain or high walk-in rush"
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm"
                />
              </label>
            </div>
          </form>
        </main>
      )}
    </VendorSidebarLayout>
  );
};
