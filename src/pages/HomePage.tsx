import React, { useEffect, useState } from 'react';
import { PublicLayout } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { ShareActions } from '../components/ShareActions';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { NearbyProductResult, NearbySearchResponse } from '../types';
import {
  clearRecentlyViewedShops,
  formatCategoryLabel,
  getOfferExpiryMeta,
  getRecentlyViewedShops,
  type RecentlyViewedShop,
} from '../utils/discovery';
import { buildGoogleMapsLink, formatShopAddress } from '../utils/maps';
import { buildOfferShareText, buildShopShareUrl } from '../utils/share';

const ShopCardSkeleton: React.FC = () => (
  <div className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden animate-pulse">
    <div className="h-36 sm:h-40 bg-light-surface-container" />
    <div className="p-4 flex flex-col gap-2.5">
      <div className="h-4 bg-light-surface-container rounded w-3/4" />
      <div className="h-3 bg-light-surface-container rounded w-1/2" />
      <div className="h-3 bg-light-surface-container rounded w-full mt-1" />
    </div>
  </div>
);

export const HomePage: React.FC = () => {
  const {
    categories,
    shops,
    activeOffers,
    loadingPublic,
    customerLocation,
    setLocationModalOpen,
    addToCart,
    navigate,
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');
  const [nearbyHome, setNearbyHome] = useState<NearbySearchResponse | null>(null);
  const [loadingNearby, setLoadingNearby] = useState(true);
  const [recentShops, setRecentShops] = useState<RecentlyViewedShop[]>(() =>
    getRecentlyViewedShops()
  );
  const [homeCartNotice, setHomeCartNotice] = useState<{ msg: string; error?: boolean } | null>(
    null
  );

  useEffect(() => {
    const syncRecent = () => setRecentShops(getRecentlyViewedShops());
    window.addEventListener('nearnest:recent-shops-changed', syncRecent);
    window.addEventListener('storage', syncRecent);
    return () => {
      window.removeEventListener('nearnest:recent-shops-changed', syncRecent);
      window.removeEventListener('storage', syncRecent);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingNearby(true);
    api
      .searchNearby({
        city: customerLocation.city || undefined,
        area: customerLocation.area || undefined,
        pinCode: customerLocation.pinCode || undefined,
        lat: customerLocation.latitude,
        lng: customerLocation.longitude,
        saveHistory: false,
        limit: 8,
        sortBy: 'best_match',
      })
      .catch(() => null)
      .then((res) => {
        if (!active) return;
        setNearbyHome(res);
        setLoadingNearby(false);
      });
    return () => {
      active = false;
    };
  }, [
    customerLocation.city,
    customerLocation.area,
    customerLocation.pinCode,
    customerLocation.latitude,
    customerLocation.longitude,
  ]);

  const handleHeroSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate('explore', {
      filters: {
        query: searchQuery.trim(),
        categoryId: 'all',
        state: '',
        district: '',
        city: customerLocation.city,
        area: customerLocation.area,
        pinCode: customerLocation.pinCode,
      },
    });
  };

  const handleQuickAdd = async (item: NearbyProductResult) => {
    setHomeCartNotice(null);
    const p = item.product;
    const stock = typeof p.stockQty === 'number' ? p.stockQty : 0;
    const unitPrice =
      typeof p.priceAmount === 'number' && Number.isFinite(p.priceAmount)
        ? p.priceAmount
        : Number(String(p.price || '').replace(/[^0-9.]/g, '')) || 0;
    try {
      await addToCart(
        {
          productId: p.id,
          shopId: item.shopId,
          shopName: item.shopName,
          productName: p.name,
          brand: p.brand,
          unit: p.unit,
          imageUrl: p.imageUrl || item.shopImageUrl,
          unitPrice,
          priceDisplay: p.price || `₹${unitPrice}`,
          availableStock: stock,
          deliveryEnabled: item.deliveryEnabled,
          pickupEnabled: item.pickupEnabled,
          deliveryAvailable: item.deliveryAvailable,
          deliveryFee: item.deliveryFee,
          minOrderAmount: item.minOrderAmount,
          prepTimeMinutes: item.estimatedDeliveryMinutes ?? 30,
          deliveryRadiusKm: item.deliveryRadiusKm,
          shopCity: item.shopCity,
          shopArea: item.shopArea,
          shopPinCode: item.shopPinCode,
        },
        1
      );
      setHomeCartNotice({ msg: `Added "${p.name}" from ${item.shopName} to cart.` });
    } catch (err: any) {
      setHomeCartNotice({ msg: err?.message || 'Unable to add item to cart', error: true });
    }
  };

  const nearbyShopsList = nearbyHome?.shops || [];
  const featuredList = shops.filter((s) => s.featured);
  const popularShops =
    nearbyShopsList.length > 0
      ? nearbyShopsList.slice(0, 4).map((entry) => ({
          shop: entry.shop,
          distanceKm: entry.distanceKm,
          etaMins: entry.estimatedDeliveryMinutes,
          ratingAvg: entry.ratingAvg,
          ratingCount: entry.ratingCount,
        }))
      : (featuredList.length > 0 ? featuredList : shops).slice(0, 4).map((s) => ({
          shop: s,
          distanceKm: null as number | null,
          etaMins: s.deliverySettings?.prepTimeMinutes ?? null,
          ratingAvg: s.ratingAvg ?? 0,
          ratingCount: s.ratingCount ?? 0,
        }));

  const featuredProducts = (nearbyHome?.products || []).slice(0, 4);
  const spotlightShop = nearbyHome?.bestNearbyShop?.shop || featuredList[0] || shops[0] || null;
  const spotlightPrimaryImg =
    spotlightShop?.images.find((i) => i.isPrimary)?.imageUrl ||
    spotlightShop?.images[0]?.imageUrl ||
    '';

  const activeLocationLabel =
    customerLocation.label ||
    [customerLocation.area, customerLocation.city, customerLocation.pinCode]
      .filter(Boolean)
      .join(', ');

  const visibleOffers = activeOffers
    .filter((offer) => {
      const meta = getOfferExpiryMeta(offer.validUntilDate);
      return !meta?.expired;
    })
    .slice(0, 3);

  const visibleCategories = categories;

  return (
    <PublicLayout activeNav="home">
      <main className="flex-1">
        {/* Clean, Uncongested Hero */}
        <section className="bg-light-surface-container-low border-b border-light-outline-variant py-10 lg:py-14">
          <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-7 flex flex-col gap-5">
              <h1 className="font-headline text-display-lg-mobile md:text-display-lg text-light-on-surface text-balance">
                Discover fresh products &amp; trusted shops near you.
              </h1>

              <p className="font-body text-body-lg text-light-on-surface-variant max-w-xl text-pretty">
                Search local storefronts for home delivery, pickup, or live deals in your neighborhood.
              </p>

              {/* Single Streamlined Search Bar */}
              <form
                onSubmit={handleHeroSearch}
                className="bg-light-surface p-2 rounded-lg border border-light-outline-variant shadow-sm flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
              >
                <label className="flex-1 relative flex items-center min-w-0">
                  <span
                    className="material-symbols-outlined text-title-md text-light-outline absolute left-3 pointer-events-none"
                    aria-hidden="true"
                  >
                    search
                  </span>
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search groceries, bakery, pharmacy, or shop..."
                    className="w-full rounded bg-transparent pl-10 pr-3 py-2.5 font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:outline-none"
                  />
                </label>

                <button
                  type="button"
                  onClick={() => setLocationModalOpen(true)}
                  className="inline-flex items-center justify-center sm:justify-start gap-1.5 px-3 py-2.5 rounded border border-light-outline-variant/70 bg-light-surface-container-low hover:border-light-primary text-light-on-surface font-label text-label-md max-w-full sm:max-w-48 cursor-pointer shrink-0"
                  title="Choose GPS or manual location"
                >
                  <span
                    className="material-symbols-outlined text-title-sm text-light-secondary shrink-0"
                    aria-hidden="true"
                  >
                    location_on
                  </span>
                  <span className="truncate">{activeLocationLabel || 'Set location'}</span>
                </button>

                <button
                  type="submit"
                  className="inline-flex items-center justify-center px-6 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  Search
                </button>
              </form>

              {/* Quick Discovery Chips */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    navigate('explore', { filters: { openNowOnly: true, hasOfferOnly: false } })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-surface border border-light-outline-variant hover:border-light-primary font-label text-label-sm text-light-on-surface cursor-pointer"
                >
                  <span className="material-symbols-outlined text-body-md text-light-secondary" aria-hidden="true">
                    schedule
                  </span>
                  <span>Open now</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate('explore', { filters: { hasOfferOnly: true, openNowOnly: false } })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-surface border border-light-outline-variant hover:border-light-primary font-label text-label-sm text-light-on-surface cursor-pointer"
                >
                  <span className="material-symbols-outlined text-body-md text-light-primary" aria-hidden="true">
                    local_offer
                  </span>
                  <span>Has offers</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('nearby-offers')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-surface border border-light-outline-variant hover:border-light-primary font-label text-label-sm text-light-on-surface cursor-pointer"
                >
                  <span className="material-symbols-outlined text-body-md text-light-primary" aria-hidden="true">
                    campaign
                  </span>
                  <span>Nearby deals</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('shorts')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-light-surface border border-light-outline-variant hover:border-light-primary font-label text-label-sm text-light-on-surface cursor-pointer"
                >
                  <span className="material-symbols-outlined text-body-md text-light-secondary" aria-hidden="true">
                    smart_display
                  </span>
                  <span>Shorts</span>
                </button>
              </div>
            </div>

            {/* Right Spotlight Card */}
            <div className="lg:col-span-5">
              {loadingPublic && !spotlightShop ? (
                <div className="bg-light-surface rounded-lg border border-light-outline-variant overflow-hidden animate-pulse">
                  <div className="h-60 sm:h-64 bg-light-surface-container" />
                  <div className="p-5 flex items-center justify-between gap-4">
                    <div className="flex-1 flex flex-col gap-2">
                      <div className="h-3 bg-light-surface-container rounded w-1/3" />
                      <div className="h-5 bg-light-surface-container rounded w-2/3" />
                    </div>
                    <div className="h-9 w-24 bg-light-surface-container rounded" />
                  </div>
                </div>
              ) : spotlightShop ? (
                <article className="bg-light-surface rounded-lg border border-light-outline-variant overflow-hidden shadow-sm">
                  <ResilientImage
                    src={spotlightPrimaryImg}
                    alt={`${spotlightShop.name} storefront`}
                    fallbackLabel={spotlightShop.name}
                    className="w-full h-56 sm:h-64 object-cover"
                  />
                  <div className="p-5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="font-label text-label-sm text-light-secondary mb-1 truncate">
                        {nearbyHome?.bestNearbyShop
                          ? 'Top Pick Nearby'
                          : formatCategoryLabel(spotlightShop.categoryName, categories)}
                      </p>
                      <h2 className="font-title text-title-lg text-light-on-surface truncate">
                        {spotlightShop.name}
                      </h2>
                      <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                        {[spotlightShop.location?.area, spotlightShop.location?.city]
                          .filter(Boolean)
                          .join(', ') || spotlightShop.openingHours || 'Neighborhood storefront'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        navigate('business-details', { businessId: spotlightShop.id })
                      }
                      className="shrink-0 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Visit shop
                    </button>
                  </div>
                </article>
              ) : (
                <div className="bg-light-surface rounded-lg border border-light-outline-variant p-8 flex flex-col items-start gap-3">
                  <span className="w-11 h-11 rounded bg-light-surface-container text-light-primary flex items-center justify-center">
                    <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
                      storefront
                    </span>
                  </span>
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Ready for local listings
                  </h2>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    Register a neighborhood shop to appear here for local customers.
                  </p>
                  <button
                    type="button"
                    onClick={() => navigate('vendor-register')}
                    className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
                  >
                    List your business
                  </button>
                </div>
              )}
            </div>
          </div>
        </section>

        {homeCartNotice && (
          <div className="max-w-7xl mx-auto px-6 pt-5">
            <div
              className={`px-4 py-3 rounded flex flex-wrap items-center justify-between gap-3 ${
                homeCartNotice.error
                  ? 'bg-light-error-container text-light-on-error-container'
                  : 'bg-success-container text-on-success-container'
              }`}
            >
              <span className="font-label text-label-md">{homeCartNotice.msg}</span>
              {!homeCartNotice.error && (
                <button
                  type="button"
                  onClick={() => navigate('cart-checkout')}
                  className="font-label text-label-md underline cursor-pointer"
                >
                  View Cart →
                </button>
              )}
            </div>
          </div>
        )}

        {/* Categories (Compact & Scannable) */}
        <section className="py-10 max-w-7xl mx-auto px-6">
          <div className="flex items-end justify-between gap-4 mb-5">
            <h2 className="font-headline text-headline-md text-light-on-surface">
              Browse categories
            </h2>
            <button
              type="button"
              onClick={() => navigate('explore', { filters: { categoryId: 'all', query: '' } })}
              className="inline-flex items-center gap-1 font-label text-label-md text-light-primary hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>All shops</span>
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                arrow_forward
              </span>
            </button>
          </div>

          {loadingPublic && visibleCategories.length === 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              {Array.from({ length: 12 }).map((_, i) => (
                <div
                  key={i}
                  className="h-20 rounded-md border border-light-outline-variant bg-light-surface-container animate-pulse"
                />
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
              {visibleCategories.map((cat, idx) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() =>
                    navigate('explore', {
                      filters: { categoryId: cat.id, query: '' },
                    })
                  }
                  className="text-left bg-light-surface border border-light-outline-variant rounded-md px-3.5 py-3 hover:border-light-primary hover:bg-light-surface-container-low transition-colors flex items-center gap-3 cursor-pointer"
                >
                  <div
                    className={`w-10 h-10 rounded-md flex items-center justify-center shrink-0 ${
                      idx % 2 === 0
                        ? 'bg-light-surface-container text-light-primary'
                        : 'bg-light-secondary-container/60 text-light-secondary'
                    }`}
                  >
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      {cat.icon || 'storefront'}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <h3 className="font-title text-title-sm text-light-on-surface truncate">
                      {cat.name}
                    </h3>
                    <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {cat.shopCount ?? 0} shops
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Recently Viewed Shops (Real User History) */}
        {recentShops.length > 0 && (
          <section className="py-8 max-w-7xl mx-auto px-6 border-t border-light-outline-variant">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-title-md text-light-secondary" aria-hidden="true">
                  history
                </span>
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Recently viewed
                </h2>
              </div>
              <button
                type="button"
                onClick={() => clearRecentlyViewedShops()}
                className="font-label text-label-sm text-light-outline hover:text-light-primary cursor-pointer"
              >
                Clear
              </button>
            </div>
            <div className="flex gap-3 overflow-x-auto pb-2 -mx-1 px-1">
              {recentShops.slice(0, 6).map((rs) => (
                <button
                  key={rs.id}
                  type="button"
                  onClick={() => navigate('business-details', { businessId: rs.id })}
                  className="shrink-0 w-56 text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-md p-2.5 flex items-center gap-3 cursor-pointer transition-colors"
                >
                  <ResilientImage
                    src={rs.imageUrl}
                    alt={rs.name}
                    fallbackLabel={rs.name}
                    className="w-12 h-12 rounded object-cover border border-light-outline-variant shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-title text-title-sm text-light-on-surface truncate">
                      {rs.name}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                      {[rs.area, rs.city].filter(Boolean).join(', ') ||
                        formatCategoryLabel(rs.categoryName, categories)}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Popular Shops Nearby */}
        <section className="py-10 max-w-7xl mx-auto px-6 border-t border-light-outline-variant">
          <div className="flex items-end justify-between gap-4 mb-6">
            <div>
              <h2 className="font-headline text-headline-md text-light-on-surface">
                Popular shops nearby
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                {activeLocationLabel ? `Around ${activeLocationLabel}` : 'Verified local storefronts'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate('explore')}
              className="inline-flex items-center gap-1 font-label text-label-md text-light-primary hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>Browse all</span>
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                arrow_forward
              </span>
            </button>
          </div>

          {(loadingPublic || loadingNearby) && popularShops.length === 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
              {Array.from({ length: 4 }).map((_, i) => (
                <ShopCardSkeleton key={i} />
              ))}
            </div>
          ) : popularShops.length === 0 ? (
            <div className="bg-light-surface border border-dashed border-light-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
              <span className="material-symbols-outlined text-display-sm text-light-outline" aria-hidden="true">
                store_mall_directory
              </span>
              <h3 className="font-headline text-headline-sm text-light-on-surface">
                No shops found for this area
              </h3>
              <p className="font-body text-body-sm text-light-on-surface-variant max-w-md">
                Try changing your location or browsing all active local shops across the directory.
              </p>
              <div className="flex flex-wrap justify-center gap-3 mt-1">
                <button
                  type="button"
                  onClick={() => setLocationModalOpen(true)}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:border-light-primary cursor-pointer"
                >
                  Change location
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigate('explore', {
                      filters: { query: '', categoryId: 'all', city: '', area: '', pinCode: '' },
                    })
                  }
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
                >
                  Explore all shops
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
              {popularShops.map(({ shop, distanceKm, etaMins, ratingAvg, ratingCount }) => {
                const primaryImg =
                  shop.images.find((i) => i.isPrimary)?.imageUrl ||
                  shop.images[0]?.imageUrl ||
                  '';
                const mapsUrl = buildGoogleMapsLink(shop);
                return (
                  <article
                    key={shop.id}
                    className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden hover:border-light-primary hover:shadow-md transition-all flex flex-col h-full"
                  >
                    <div
                      onClick={() => navigate('business-details', { businessId: shop.id })}
                      className="relative h-36 sm:h-40 w-full overflow-hidden cursor-pointer bg-light-surface-container-low"
                    >
                      <ResilientImage
                        src={primaryImg}
                        alt={shop.name}
                        fallbackLabel={shop.name}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-light-surface/95 text-light-on-surface border border-light-outline-variant font-label text-label-sm">
                        {shop.isOpenNow ? 'Open' : 'Closed'}
                      </span>
                    </div>
                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <h3
                          onClick={() => navigate('business-details', { businessId: shop.id })}
                          className="font-title text-title-md text-light-on-surface hover:text-light-primary cursor-pointer line-clamp-1"
                        >
                          {shop.name}
                        </h3>
                        <p className="font-body text-body-sm text-light-on-surface-variant mt-1 tabular-nums line-clamp-1">
                          {[
                            formatCategoryLabel(shop.categoryName, categories),
                            distanceKm !== null ? `${distanceKm} km` : '',
                            ratingCount > 0 ? `★ ${ratingAvg.toFixed(1)}` : '',
                          ]
                            .filter(Boolean)
                            .join(' · ') || 'Local listing'}
                        </p>
                        <p className="font-body text-body-sm text-light-outline mt-1 truncate">
                          {etaMins !== null && shop.deliverySettings?.deliveryEnabled
                            ? `~${etaMins} mins delivery`
                            : formatShopAddress(shop)}
                        </p>
                      </div>
                      <div className="pt-2.5 border-t border-light-outline-variant flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => navigate('business-details', { businessId: shop.id })}
                          className="font-label text-label-md text-light-primary hover:underline cursor-pointer"
                        >
                          View shop
                        </button>
                        {mapsUrl && (
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-0.5 font-label text-label-sm text-light-secondary hover:underline"
                          >
                            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                              directions
                            </span>
                            <span>Map</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Featured In-Stock Products (Max 4 Clean Cards) */}
        {featuredProducts.length > 0 && (
          <section className="py-10 bg-light-surface-container-low border-y border-light-outline-variant">
            <div className="max-w-7xl mx-auto px-6">
              <div className="flex items-end justify-between gap-4 mb-6">
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  In stock nearby
                </h2>
                <button
                  type="button"
                  onClick={() => navigate('explore')}
                  className="font-label text-label-md text-light-primary hover:underline cursor-pointer whitespace-nowrap"
                >
                  All products →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
                {featuredProducts.map((item) => {
                  const p = item.product;
                  const stock = typeof p.stockQty === 'number' ? p.stockQty : 0;
                  return (
                    <article
                      key={p.id}
                      className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col justify-between h-full"
                    >
                      <div>
                        <div
                          onClick={() => navigate('business-details', { businessId: item.shopId })}
                          className="h-36 overflow-hidden bg-light-surface-container cursor-pointer"
                        >
                          <ResilientImage
                            src={p.imageUrl || item.shopImageUrl}
                            alt={p.name}
                            fallbackIcon="inventory_2"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div className="p-3.5 flex flex-col gap-1">
                          <h3
                            onClick={() =>
                              navigate('business-details', { businessId: item.shopId })
                            }
                            className="font-title text-title-sm text-light-on-surface hover:text-light-primary cursor-pointer line-clamp-1"
                          >
                            {p.name}
                          </h3>
                          <p className="font-body text-body-sm text-light-on-surface-variant truncate tabular-nums">
                            {item.shopName}
                            {item.distanceKm !== null ? ` · ${item.distanceKm} km` : ''}
                          </p>
                        </div>
                      </div>

                      <div className="px-3.5 py-2.5 border-t border-light-outline-variant flex items-center justify-between gap-2 bg-light-surface-container-low">
                        <span className="font-title text-title-sm text-light-on-surface tabular-nums">
                          {p.priceAmount !== null && p.priceAmount !== undefined
                            ? `₹${p.priceAmount}`
                            : p.price}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleQuickAdd(item)}
                          disabled={stock <= 0}
                          className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          + Add
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Active Local Offers with Live Expiry Timers */}
        {visibleOffers.length > 0 && (
          <section className="py-10 max-w-7xl mx-auto px-6">
            <div className="flex flex-wrap items-end justify-between gap-4 mb-6">
              <div>
                <h2 className="font-headline text-headline-md text-light-on-surface">
                  Local deals
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Claim directly in-store or message the shop
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('nearby-offers')}
                className="font-label text-label-md text-light-primary hover:underline cursor-pointer whitespace-nowrap"
              >
                See all offers →
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
              {visibleOffers.map((offer) => {
                const expiry = getOfferExpiryMeta(offer.validUntilDate);
                return (
                  <article
                    key={offer.id}
                    className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col justify-between gap-4 h-full"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3 mb-2">
                        <span className="font-label text-label-sm text-light-secondary">
                          {offer.badgeText}
                        </span>
                        {expiry && (
                          <span
                            className={`font-label text-label-sm tabular-nums ${
                              expiry.urgent ? 'text-light-error font-semibold' : 'text-light-outline'
                            }`}
                          >
                            {expiry.label}
                          </span>
                        )}
                      </div>
                      <h3 className="font-title text-title-md text-light-on-surface">
                        {offer.title}
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                        {offer.shopName || 'Local Shop'}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant mt-2 line-clamp-2">
                        {offer.description}
                      </p>
                    </div>
                    <footer className="pt-3 border-t border-light-outline-variant flex items-center justify-between gap-2">
                      <span className="font-mono text-mono-sm text-light-primary bg-light-surface-container-low px-2.5 py-1 rounded">
                        {offer.code}
                      </span>
                      <div className="flex items-center gap-2">
                        <ShareActions
                          compact
                          title={offer.title}
                          text={buildOfferShareText({
                            ...offer,
                            shopName: offer.shopName || 'Local Shop',
                          })}
                          url={buildShopShareUrl(offer.shopId)}
                        />
                        <button
                          type="button"
                          onClick={() => navigate('business-details', { businessId: offer.shopId })}
                          className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container transition-colors cursor-pointer whitespace-nowrap"
                        >
                          View shop
                        </button>
                      </div>
                    </footer>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {/* Focused 2-Action Shop Owner CTA */}
        <section className="py-10 max-w-7xl mx-auto px-6">
          <div className="bg-light-primary text-light-on-primary rounded-lg p-7 md:p-9 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
            <div className="max-w-xl">
              <h2 className="font-headline text-headline-md mb-1.5">
                Own a local shop?
              </h2>
              <p className="font-body text-body-md opacity-90">
                List your products, post offers, and reach nearby customers directly with zero commission.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={() => navigate('vendor-register')}
                className="px-5 py-2.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-lg hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap"
              >
                Register your shop
              </button>
              <button
                type="button"
                onClick={() => navigate('vendor-login')}
                className="px-5 py-2.5 rounded border border-light-on-primary/35 text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors cursor-pointer whitespace-nowrap"
              >
                Owner sign in
              </button>
            </div>
          </div>
        </section>
      </main>
    </PublicLayout>
  );
};
