import React, { useCallback, useEffect, useRef, useState } from 'react';
import { resolveCoreCategoryName } from '../../shared/categoryAliases';
import { FollowedShopsFeedSection } from '../components/CustomerGrowthWidgets';
import { ExploreMapView } from '../components/ExploreMapView';
import { PublicLayout } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { SaveToListButton } from '../components/StorefrontExtras';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { NearbyProductResult, NearbySearchResponse, SearchSuggestionItem } from '../types';
import {
  formatCategoryLabel,
  getOfferExpiryMeta,
  getSavedSearchShortcuts,
  removeSearchShortcut,
  saveSearchShortcut,
  type SavedSearchShortcut,
} from '../utils/discovery';
import { buildGoogleMapsLink } from '../utils/maps';

type NearbySortBy =
  | 'best_match'
  | 'nearest'
  | 'lowest_price'
  | 'fastest_delivery'
  | 'highest_rated';

export const ExplorePage: React.FC = () => {
  const {
    categories,
    locationOptions,
    shops,
    filters,
    setFilters,
    resetFilters,
    explorePagination,
    setExplorePage,
    loadingPublic,
    publicError,
    refreshPublicData,
    customerLocation,
    setLocationModalOpen,
    addToCart,
    favouriteShopIds,
    sessionUser,
    navigate,
  } = useApp();

  const [nearbySort, setNearbySort] = useState<NearbySortBy>('best_match');
  const [radiusKm, setRadiusKm] = useState<number | undefined>(undefined);
  const [deliveryOnly, setDeliveryOnly] = useState(false);
  const [pickupOnly, setPickupOnly] = useState(false);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [maxDeliveryFee, setMaxDeliveryFee] = useState<'any' | 'free' | '30' | '50'>('any');
  const [minRating, setMinRating] = useState(0);
  const [showFollowingFeed, setShowFollowingFeed] = useState(false);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
  const [viewTab, setViewTab] = useState<'both' | 'products' | 'shops'>('both');
  const [displayMode, setDisplayMode] = useState<'list' | 'map'>('list');

  const [suggestions, setSuggestions] = useState<SearchSuggestionItem[]>([]);
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  const [nearbyData, setNearbyData] = useState<NearbySearchResponse | null>(null);
  const [loadingNearby, setLoadingNearby] = useState(false);
  const [cartFeedback, setCartFeedback] = useState<{ productId: string; msg: string; error?: boolean } | null>(null);
  const [savedShortcuts, setSavedShortcuts] = useState<SavedSearchShortcut[]>(() =>
    getSavedSearchShortcuts()
  );
  const [shortcutToast, setShortcutToast] = useState<string | null>(null);
  const [compareItems, setCompareItems] = useState<NearbyProductResult[]>([]);
  const [compareOpen, setCompareOpen] = useState(false);

  const toggleCompareItem = (item: NearbyProductResult) => {
    setCompareItems((prev) => {
      const exists = prev.some((c) => c.product.id === item.product.id);
      if (exists) {
        return prev.filter((c) => c.product.id !== item.product.id);
      }
      if (prev.length >= 4) {
        setShortcutToast('You can compare up to 4 products at a time.');
        window.setTimeout(() => setShortcutToast(null), 2400);
        return prev;
      }
      return [...prev, item];
    });
  };

  const selectedCatObj = categories.find((c) => c.id === filters.categoryId);

  const fetchNearby = useCallback(
    async (saveHistory = false) => {
      setLoadingNearby(true);
      try {
        const res = await api.searchNearby({
          q: filters.query,
          categoryId: filters.categoryId,
          category: selectedCatObj?.name,
          city: filters.city || customerLocation.city,
          area: filters.area || customerLocation.area,
          pinCode: filters.pinCode || customerLocation.pinCode,
          lat: customerLocation.latitude,
          lng: customerLocation.longitude,
          radiusKm,
          sortBy: nearbySort,
          deliveryOnly,
          pickupOnly,
          openNow: filters.openNowOnly,
          limit: 36,
          saveHistory,
        });
        setNearbyData(res);
      } catch {
        setNearbyData(null);
      } finally {
        setLoadingNearby(false);
      }
    },
    [
      filters.query,
      filters.categoryId,
      filters.city,
      filters.area,
      filters.pinCode,
      filters.openNowOnly,
      selectedCatObj?.name,
      customerLocation.city,
      customerLocation.area,
      customerLocation.pinCode,
      customerLocation.latitude,
      customerLocation.longitude,
      radiusKm,
      nearbySort,
      deliveryOnly,
      pickupOnly,
    ]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchNearby(false);
    }, 220);
    return () => window.clearTimeout(timer);
  }, [fetchNearby]);

  useEffect(() => {
    const q = filters.query.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await api.getSearchSuggestions(q, filters.city || customerLocation.city, 8);
        setSuggestions(res.suggestions || []);
      } catch {
        setSuggestions([]);
      }
    }, 180);
    return () => window.clearTimeout(timer);
  }, [filters.query, filters.city, customerLocation.city]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSuggestionsOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleSelectSuggestion = (item: SearchSuggestionItem) => {
    setSuggestionsOpen(false);
    if (item.type === 'shop' && item.shopId) {
      navigate('business-details', { businessId: item.shopId });
      return;
    }
    if (item.type === 'category') {
      const cat = categories.find(
        (c) => c.name.toLowerCase() === (item.categoryName || item.label).toLowerCase()
      );
      if (cat) {
        setFilters((prev) => ({ ...prev, categoryId: cat.id, query: '' }));
        return;
      }
    }
    if (item.type === 'locality') {
      setFilters((prev) => ({
        ...prev,
        area: item.area || prev.area,
        city: item.city || prev.city,
        query: '',
      }));
      return;
    }
    setFilters((prev) => ({ ...prev, query: item.label }));
  };

  const handlePageChange = (nextPage: number) => {
    setExplorePage(nextPage);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleAddProductToCart = async (item: NearbyProductResult) => {
    setCartFeedback(null);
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
      setCartFeedback({ productId: p.id, msg: `Added "${p.name}" to cart` });
    } catch (err: any) {
      setCartFeedback({
        productId: p.id,
        msg: err?.message || 'Could not add product to cart',
        error: true,
      });
    }
  };

  const activeLocationSummary =
    customerLocation.label ||
    [filters.area || customerLocation.area, filters.city || customerLocation.city, filters.pinCode || customerLocation.pinCode]
      .filter(Boolean)
      .join(', ');

  const minP = minPrice.trim() ? Number(minPrice) : null;
  const maxP = maxPrice.trim() ? Number(maxPrice) : null;
  const feeCap =
    maxDeliveryFee === 'free'
      ? 0
      : maxDeliveryFee === '30'
      ? 30
      : maxDeliveryFee === '50'
      ? 50
      : null;

  const matchedProducts = (nearbyData?.products || []).filter((item) => {
    const p = item.product;
    const priceNum =
      typeof p.priceAmount === 'number' && Number.isFinite(p.priceAmount)
        ? p.priceAmount
        : Number(String(p.price || '').replace(/[^0-9.]/g, '')) || 0;
    if (minP !== null && Number.isFinite(minP) && priceNum < minP) return false;
    if (maxP !== null && Number.isFinite(maxP) && priceNum > maxP) return false;
    if (feeCap !== null && item.deliveryFee > feeCap) return false;
    return true;
  });
  const matchedNearbyShops = (nearbyData?.shops || []).filter((entry) => {
    const fee = entry.shop.deliverySettings?.deliveryFee ?? 0;
    if (feeCap !== null && fee > feeCap) return false;
    if (minRating > 0 && (entry.ratingAvg || 0) < minRating) return false;
    return true;
  });
  const bestNearbyShop = nearbyData?.bestNearbyShop || null;

  const startIdx =
    explorePagination.total === 0
      ? 0
      : (explorePagination.page - 1) * explorePagination.pageSize + 1;
  const endIdx = Math.min(
    explorePagination.total,
    (explorePagination.page - 1) * explorePagination.pageSize + shops.length
  );

  return (
    <PublicLayout activeNav="explore">
      <main className="flex-1 bg-light-surface-container-low">
        {/* Top Search & Summary Strip */}
        <section className="bg-light-surface border-b border-light-outline-variant py-6">
          <div className="max-w-7xl mx-auto px-6 flex flex-col gap-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <span className="font-label text-label-sm text-light-secondary">
                    Hyperlocal Product &amp; Shop Discovery
                  </span>
                  <span aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={() => setLocationModalOpen(true)}
                    className="inline-flex items-center gap-1 font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                      location_on
                    </span>
                    <span>
                      {activeLocationSummary ? `Location: ${activeLocationSummary}` : 'Set your location'}
                    </span>
                  </button>
                </div>
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  Explore nearby products &amp; shops
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant tabular-nums">
                  {loadingNearby
                    ? 'Ranking nearby inventory & stores...'
                    : `${matchedProducts.length} matching in-stock product${
                        matchedProducts.length === 1 ? '' : 's'
                      } · ${matchedNearbyShops.length} nearby store${
                        matchedNearbyShops.length === 1 ? '' : 's'
                      } · ${explorePagination.total.toLocaleString()} directory listings`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <div className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-low p-0.5">
                  {(
                    [
                      { id: 'both', label: 'All results' },
                      { id: 'products', label: `Products (${matchedProducts.length})` },
                      { id: 'shops', label: `Shops (${matchedNearbyShops.length})` },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setViewTab(tab.id)}
                      className={`px-3 py-1.5 rounded font-label text-label-sm tabular-nums cursor-pointer ${
                        viewTab === tab.id
                          ? 'bg-light-primary text-light-on-primary'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <label className="flex items-center gap-2">
                  <span className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                    Radius
                  </span>
                  <select
                    aria-label="Filter by distance radius"
                    value={radiusKm ?? ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setRadiusKm(val ? Number(val) : undefined);
                    }}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
                  >
                    <option value="">Any distance</option>
                    <option value="2">Within 2 km</option>
                    <option value="5">Within 5 km</option>
                    <option value="10">Within 10 km</option>
                    <option value="25">Within 25 km</option>
                    <option value="50">Within 50 km</option>
                  </select>
                </label>

                <label className="flex items-center gap-2">
                  <span className="font-label text-label-md text-light-on-surface-variant whitespace-nowrap">
                    Rank by
                  </span>
                  <select
                    value={nearbySort}
                    onChange={(e) => setNearbySort(e.target.value as NearbySortBy)}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                  >
                    <option value="best_match">Best nearby match</option>
                    <option value="nearest">Nearest distance</option>
                    <option value="lowest_price">Lowest price</option>
                    <option value="fastest_delivery">Fastest delivery / prep</option>
                    <option value="highest_rated">Highest rated</option>
                  </select>
                </label>
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setExplorePage(1);
                refreshPublicData(filters, 1);
                fetchNearby(true);
              }}
              className="grid grid-cols-1 md:grid-cols-12 gap-3"
            >
              <div ref={searchBoxRef} className="md:col-span-3 relative">
                <span
                  className="material-symbols-outlined text-title-md text-light-outline absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  type="search"
                  aria-label="Search products, categories, or shops"
                  value={filters.query}
                  onFocus={() => setSuggestionsOpen(true)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setSuggestionsOpen(false);
                  }}
                  onChange={(e) => {
                    setFilters((prev) => ({ ...prev, query: e.target.value }));
                    setSuggestionsOpen(true);
                  }}
                  placeholder="Product, brand, category, or shop..."
                  className="w-full rounded border border-light-outline-variant bg-light-surface pl-10 pr-3.5 py-2.5 font-body text-body-md text-light-on-surface placeholder:text-light-outline focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
                {suggestionsOpen && suggestions.length > 0 && (
                  <div
                    role="listbox"
                    className="absolute left-0 right-0 top-full mt-1 z-30 bg-light-surface border border-light-outline-variant rounded-md shadow-lg max-h-72 overflow-y-auto divide-y divide-light-outline-variant"
                  >
                    {suggestions.map((s, idx) => (
                      <button
                        key={`${s.type}-${s.label}-${idx}`}
                        type="button"
                        onClick={() => handleSelectSuggestion(s)}
                        className="w-full text-left px-3.5 py-2.5 hover:bg-light-surface-container-low flex items-center justify-between gap-2 cursor-pointer"
                      >
                        <div className="min-w-0">
                          <p className="font-label text-label-md text-light-on-surface truncate">
                            {s.label}
                          </p>
                          <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                            {s.sublabel}
                          </p>
                        </div>
                        <span className="font-label text-label-sm text-light-primary shrink-0 capitalize">
                          {s.type}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <label className="md:col-span-2 relative flex items-center">
                <select
                  aria-label="Filter by category"
                  value={filters.categoryId}
                  onChange={(e) => setFilters((prev) => ({ ...prev, categoryId: e.target.value }))}
                  className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                >
                  <option value="all">All categories</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="md:col-span-2 relative flex items-center">
                <input
                  type="text"
                  list="explore-city-options"
                  value={filters.city}
                  onChange={(e) => setFilters((prev) => ({ ...prev, city: e.target.value }))}
                  placeholder={customerLocation.city || 'City'}
                  className="w-full rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
              </label>
              <label className="md:col-span-2 relative flex items-center">
                <span
                  className="material-symbols-outlined text-title-md text-light-secondary absolute left-3 pointer-events-none"
                  aria-hidden="true"
                >
                  location_on
                </span>
                <input
                  type="text"
                  list="explore-area-options"
                  value={filters.area}
                  onChange={(e) => setFilters((prev) => ({ ...prev, area: e.target.value }))}
                  placeholder={customerLocation.area || 'Locality / area'}
                  className="w-full rounded border border-light-outline-variant bg-light-surface pl-9 pr-3 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
                <datalist id="explore-area-options">
                  {locationOptions.areas.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
              </label>
              <label className="md:col-span-2 relative flex items-center">
                <input
                  type="text"
                  list="explore-pin-options"
                  value={filters.pinCode}
                  onChange={(e) => setFilters((prev) => ({ ...prev, pinCode: e.target.value }))}
                  placeholder={customerLocation.pinCode || 'PIN code'}
                  className="w-full rounded border border-light-outline-variant bg-light-surface px-3.5 py-2.5 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                />
                <datalist id="explore-pin-options">
                  {locationOptions.pinCodes.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </label>
              <button
                type="submit"
                className="md:col-span-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change cursor-pointer whitespace-nowrap"
              >
                Search
              </button>
            </form>

            {/* Quick Filter Chips & Saved Search Shortcuts */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, openNowOnly: !prev.openNowOnly }))}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full border font-label text-label-sm cursor-pointer transition-colors ${
                  filters.openNowOnly
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:border-light-primary'
                }`}
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  schedule
                </span>
                <span>Open now</span>
              </button>
              <button
                type="button"
                onClick={() => setFilters((prev) => ({ ...prev, hasOfferOnly: !prev.hasOfferOnly }))}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full border font-label text-label-sm cursor-pointer transition-colors ${
                  filters.hasOfferOnly
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:border-light-primary'
                }`}
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  local_offer
                </span>
                <span>Has offers</span>
              </button>
              <button
                type="button"
                onClick={() => setDeliveryOnly((v) => !v)}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full border font-label text-label-sm cursor-pointer transition-colors ${
                  deliveryOnly
                    ? 'bg-light-secondary text-light-on-secondary border-light-secondary'
                    : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:border-light-secondary'
                }`}
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  local_shipping
                </span>
                <span>Delivery</span>
              </button>
              <button
                type="button"
                onClick={() => setPickupOnly((v) => !v)}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full border font-label text-label-sm cursor-pointer transition-colors ${
                  pickupOnly
                    ? 'bg-light-secondary text-light-on-secondary border-light-secondary'
                    : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:border-light-secondary'
                }`}
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  storefront
                </span>
                <span>Pickup</span>
              </button>
              <button
                type="button"
                onClick={() => setShowFollowingFeed((v) => !v)}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full border font-label text-label-sm cursor-pointer transition-colors ${
                  showFollowingFeed
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:border-light-primary'
                }`}
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  favorite
                </span>
                <span>Following feed ({favouriteShopIds.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setRadiusKm((r) => (r === 5 ? undefined : 5))}
                className={`inline-flex items-center gap-1 px-3 py-1 rounded-full border font-label text-label-sm cursor-pointer transition-colors ${
                  radiusKm === 5
                    ? 'bg-light-primary text-light-on-primary border-light-primary'
                    : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:border-light-primary'
                }`}
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  near_me
                </span>
                <span>Within 5 km</span>
              </button>

              <span className="h-4 w-px bg-light-outline-variant mx-1 hidden sm:inline-block" aria-hidden="true" />

              <button
                type="button"
                onClick={() => {
                  const parts = [
                    filters.query.trim(),
                    selectedCatObj?.name,
                    filters.area.trim() || filters.city.trim() || customerLocation.city,
                    filters.openNowOnly ? 'Open now' : '',
                    filters.hasOfferOnly ? 'Offers' : '',
                    deliveryOnly ? 'Delivery' : '',
                    pickupOnly ? 'Pickup' : '',
                    radiusKm ? `${radiusKm}km` : '',
                  ].filter(Boolean);
                  const label = parts.length > 0 ? parts.slice(0, 3).join(' · ') : 'Nearby shops';
                  const updated = saveSearchShortcut({
                    label,
                    query: filters.query,
                    categoryId: filters.categoryId,
                    city: filters.city,
                    area: filters.area,
                    pinCode: filters.pinCode,
                    openNowOnly: filters.openNowOnly,
                    hasOfferOnly: filters.hasOfferOnly,
                    deliveryOnly,
                    pickupOnly,
                    radiusKm,
                  });
                  setSavedShortcuts(updated);
                  setShortcutToast(`Saved shortcut "${label}"`);
                  window.setTimeout(() => setShortcutToast(null), 2200);
                }}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-full border border-dashed border-light-primary/60 text-light-primary hover:bg-light-surface-container-low font-label text-label-sm cursor-pointer"
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  bookmark_add
                </span>
                <span>Save search</span>
              </button>
              {shortcutToast && (
                <span className="font-label text-label-sm text-light-secondary">{shortcutToast}</span>
              )}
            </div>

            {savedShortcuts.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-label text-label-sm text-light-outline">Saved:</span>
                {savedShortcuts.map((sc) => (
                  <span
                    key={sc.id}
                    className="inline-flex items-center gap-1 pl-2.5 pr-1 py-0.5 rounded-full bg-light-surface-container border border-light-outline-variant text-light-on-surface"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setFilters((prev) => ({
                          ...prev,
                          query: sc.query,
                          categoryId: sc.categoryId || 'all',
                          city: sc.city,
                          area: sc.area,
                          pinCode: sc.pinCode,
                          openNowOnly: sc.openNowOnly,
                          hasOfferOnly: sc.hasOfferOnly,
                        }));
                        setDeliveryOnly(sc.deliveryOnly);
                        setPickupOnly(sc.pickupOnly);
                        setRadiusKm(sc.radiusKm);
                      }}
                      className="font-label text-label-sm hover:text-light-primary cursor-pointer"
                    >
                      {sc.label}
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove saved search ${sc.label}`}
                      onClick={() => setSavedShortcuts(removeSearchShortcut(sc.id))}
                      className="w-4 h-4 rounded-full inline-flex items-center justify-center text-light-outline hover:text-light-error cursor-pointer"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Filters Sidebar + Results */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Mobile Collapsible Filter Toggle */}
          <div data-no-print="true" className="lg:hidden flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setMobileFiltersOpen((v) => !v)}
              aria-expanded={mobileFiltersOpen}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-md border border-light-outline-variant bg-light-surface font-label text-label-md text-light-on-surface cursor-pointer"
            >
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                tune
              </span>
              <span>
                {mobileFiltersOpen ? 'Hide filters' : 'Filters'}
                {(() => {
                  const activeCount = [
                    filters.categoryId !== 'all',
                    deliveryOnly,
                    pickupOnly,
                    filters.openNowOnly,
                    filters.hasOfferOnly,
                    radiusKm !== undefined,
                    Boolean(minPrice.trim()),
                    Boolean(maxPrice.trim()),
                    maxDeliveryFee !== 'any',
                    minRating > 0,
                  ].filter(Boolean).length;
                  return activeCount > 0 ? ` (${activeCount})` : '';
                })()}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                resetFilters();
                setDeliveryOnly(false);
                setPickupOnly(false);
                setRadiusKm(undefined);
                setMinPrice('');
                setMaxPrice('');
                setMaxDeliveryFee('any');
                setMinRating(0);
                setNearbySort('best_match');
              }}
              className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
            >
              Reset all
            </button>
          </div>

          <aside
            className={`${
              mobileFiltersOpen ? 'flex' : 'hidden lg:flex'
            } lg:col-span-3 bg-light-surface border border-light-outline-variant rounded-md p-5 flex-col gap-6`}
          >
            <div className="flex items-center justify-between">
              <h2 className="font-title text-title-md text-light-on-surface">Filters</h2>
              <button
                type="button"
                onClick={() => {
                  resetFilters();
                  setDeliveryOnly(false);
                  setPickupOnly(false);
                  setRadiusKm(undefined);
                  setMinPrice('');
                  setMaxPrice('');
                  setMaxDeliveryFee('any');
                  setMinRating(0);
                  setNearbySort('best_match');
                }}
                className="font-label text-label-md text-light-primary hover:underline cursor-pointer"
              >
                Reset all
              </button>
            </div>

            {/* Fulfillment & Availability */}
            <div className="flex flex-col gap-2.5">
              <h3 className="font-label text-label-lg text-light-on-surface">
                Fulfillment &amp; hours
              </h3>
              <label className="flex items-center gap-2.5 font-body text-body-md text-light-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={deliveryOnly}
                  onChange={(e) => setDeliveryOnly(e.target.checked)}
                  className="rounded border-light-outline-variant text-light-primary"
                />
                <span>Home delivery available</span>
              </label>
              <label className="flex items-center gap-2.5 font-body text-body-md text-light-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={pickupOnly}
                  onChange={(e) => setPickupOnly(e.target.checked)}
                  className="rounded border-light-outline-variant text-light-primary"
                />
                <span>Shop pickup enabled</span>
              </label>
              <label className="flex items-center gap-2.5 font-body text-body-md text-light-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={filters.openNowOnly}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, openNowOnly: e.target.checked }))
                  }
                  className="rounded border-light-outline-variant text-light-primary"
                />
                <span>Open now</span>
              </label>
              <label className="flex items-center gap-2.5 font-body text-body-md text-light-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={filters.hasOfferOnly}
                  onChange={(e) =>
                    setFilters((prev) => ({ ...prev, hasOfferOnly: e.target.checked }))
                  }
                  className="rounded border-light-outline-variant text-light-primary"
                />
                <span>Has active offer</span>
              </label>
            </div>

            {/* Price, Delivery Fee & Rating Filters */}
            <div className="border-t border-light-outline-variant pt-5 flex flex-col gap-3">
              <h3 className="font-label text-label-lg text-light-on-surface">
                Price, fee &amp; rating
              </h3>
              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Min ₹</span>
                  <input
                    type="number"
                    min={0}
                    value={minPrice}
                    onChange={(e) => setMinPrice(e.target.value)}
                    placeholder="0"
                    className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-body text-body-sm text-light-on-surface"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface-variant">Max ₹</span>
                  <input
                    type="number"
                    min={0}
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    placeholder="Any"
                    className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-body text-body-sm text-light-on-surface"
                  />
                </label>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Delivery fee</span>
                <select
                  value={maxDeliveryFee}
                  onChange={(e) =>
                    setMaxDeliveryFee(e.target.value as 'any' | 'free' | '30' | '50')
                  }
                  className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-body text-body-sm text-light-on-surface"
                >
                  <option value="any">Any fee</option>
                  <option value="free">Free delivery only (₹0)</option>
                  <option value="30">Up to ₹30</option>
                  <option value="50">Up to ₹50</option>
                </select>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Minimum rating</span>
                <select
                  value={minRating}
                  onChange={(e) => setMinRating(Number(e.target.value) || 0)}
                  className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-body text-body-sm text-light-on-surface"
                >
                  <option value={0}>Any rating</option>
                  <option value={3.5}>3.5★ and up</option>
                  <option value={4}>4.0★ and up</option>
                  <option value={4.5}>4.5★ and up</option>
                </select>
              </label>
            </div>

            {/* Manual Location Selection */}
            <div className="border-t border-light-outline-variant pt-5 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <h3 className="font-label text-label-lg text-light-on-surface">Location</h3>
                <button
                  type="button"
                  onClick={() => setLocationModalOpen(true)}
                  className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                >
                  GPS / Picker
                </button>
              </div>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">State</span>
                <input
                  type="text"
                  list="explore-state-options"
                  value={filters.state}
                  onChange={(e) => setFilters((prev) => ({ ...prev, state: e.target.value }))}
                  placeholder="Any state"
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                />
                <datalist id="explore-state-options">
                  {locationOptions.states.map((s) => (
                    <option key={s} value={s} />
                  ))}
                </datalist>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">City</span>
                <input
                  type="text"
                  list="explore-city-options"
                  value={filters.city}
                  onChange={(e) => setFilters((prev) => ({ ...prev, city: e.target.value }))}
                  placeholder={customerLocation.city || 'Any city'}
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                />
                <datalist id="explore-city-options">
                  {locationOptions.cities.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">Area</span>
                <input
                  type="text"
                  list="explore-area-options"
                  value={filters.area}
                  onChange={(e) => setFilters((prev) => ({ ...prev, area: e.target.value }))}
                  placeholder={customerLocation.area || 'Any area'}
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  PIN code
                </span>
                <input
                  type="text"
                  list="explore-pin-options"
                  value={filters.pinCode}
                  onChange={(e) => setFilters((prev) => ({ ...prev, pinCode: e.target.value }))}
                  placeholder={customerLocation.pinCode || 'e.g. 560001'}
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm tabular-nums"
                />
              </label>
            </div>

            {/* Categories (from DB) */}
            <div className="border-t border-light-outline-variant pt-5 flex flex-col gap-2.5">
              <h3 className="font-label text-label-lg text-light-on-surface">Category</h3>
              <label className="flex items-center gap-2.5 font-body text-body-md text-light-on-surface cursor-pointer">
                <input
                  type="radio"
                  name="cat"
                  value="all"
                  checked={filters.categoryId === 'all'}
                  onChange={() => setFilters((prev) => ({ ...prev, categoryId: 'all' }))}
                  className="text-light-primary"
                />
                <span>All categories</span>
              </label>
              {categories.map((cat) => (
                <label
                  key={cat.id}
                  className="flex items-center justify-between gap-2 font-body text-body-md text-light-on-surface cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <input
                      type="radio"
                      name="cat"
                      value={cat.id}
                      checked={filters.categoryId === cat.id}
                      onChange={() => setFilters((prev) => ({ ...prev, categoryId: cat.id }))}
                      className="text-light-primary"
                    />
                    <span>{cat.name}</span>
                  </span>
                  <span className="font-label text-label-sm text-light-outline tabular-nums">
                    {cat.shopCount ?? 0}
                  </span>
                </label>
              ))}
            </div>
          </aside>

          <div className="lg:col-span-9 flex flex-col gap-6">
            {publicError && (
              <div className="bg-light-error-container text-light-on-error-container rounded-md p-4 font-body text-body-md">
                {publicError}
              </div>
            )}

            {cartFeedback && (
              <div
                className={`px-4 py-3 rounded flex flex-wrap items-center justify-between gap-3 ${
                  cartFeedback.error
                    ? 'bg-light-error-container text-light-on-error-container'
                    : 'bg-success-container text-on-success-container'
                }`}
              >
                <span className="font-label text-label-md">{cartFeedback.msg}</span>
                {!cartFeedback.error && (
                  <button
                    type="button"
                    onClick={() => navigate('cart-checkout')}
                    className="font-label text-label-md underline cursor-pointer"
                  >
                    View Cart &amp; Checkout →
                  </button>
                )}
              </div>
            )}

            {showFollowingFeed && (
              <FollowedShopsFeedSection
                favouriteShopIds={favouriteShopIds}
                onExploreAll={() => setShowFollowingFeed(false)}
              />
            )}

            {/* Best Nearby Shop Highlight */}
            {!showFollowingFeed && bestNearbyShop && (
              <div className="bg-light-surface border border-light-secondary/40 rounded-md p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-start gap-3.5 min-w-0">
                  <ResilientImage
                    src={
                      bestNearbyShop.shop.images.find((i) => i.isPrimary)?.imageUrl ||
                      bestNearbyShop.shop.images[0]?.imageUrl ||
                      ''
                    }
                    alt={bestNearbyShop.shop.name}
                    fallbackLabel={bestNearbyShop.shop.name}
                    className="w-16 h-16 rounded object-cover border border-light-outline-variant shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="font-label text-label-sm text-light-secondary">
                      Best Nearby Match
                      {bestNearbyShop.distanceKm !== null
                        ? ` · ${bestNearbyShop.distanceKm} km away`
                        : ''}
                      {bestNearbyShop.estimatedDeliveryMinutes !== null
                        ? ` · ~${bestNearbyShop.estimatedDeliveryMinutes} mins`
                        : ''}
                    </p>
                    <h2 className="font-headline text-headline-sm text-light-on-surface truncate">
                      {bestNearbyShop.shop.name}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {[
                        formatCategoryLabel(bestNearbyShop.shop.categoryName, categories),
                        [bestNearbyShop.shop.location?.area, bestNearbyShop.shop.location?.city]
                          .filter(Boolean)
                          .join(', '),
                        `${bestNearbyShop.availableProductsCount} in-stock product${
                          bestNearbyShop.availableProductsCount === 1 ? '' : 's'
                        }`,
                        bestNearbyShop.ratingCount > 0
                          ? `★ ${bestNearbyShop.ratingAvg.toFixed(1)} (${bestNearbyShop.ratingCount})`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    navigate('business-details', { businessId: bestNearbyShop.shop.id })
                  }
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer whitespace-nowrap shrink-0"
                >
                  Open storefront
                </button>
              </div>
            )}

            {/* Category Alias Hint & Quick-Filter Pills */}
            <div className="flex flex-col gap-2.5">
              {(() => {
                const aliasTarget = filters.query.trim()
                  ? resolveCoreCategoryName(filters.query.trim(), categories)
                  : null;
                const matchedCat = aliasTarget
                  ? categories.find((c) => c.name === aliasTarget)
                  : null;
                if (!matchedCat || filters.categoryId === matchedCat.id) return null;
                return (
                  <div className="px-3.5 py-2 rounded-md border border-light-primary/30 bg-light-surface flex flex-wrap items-center justify-between gap-2">
                    <span className="font-body text-body-sm text-light-on-surface">
                      Showing results matching <strong>{filters.query.trim()}</strong> — did you mean the{' '}
                      <strong className="text-light-primary">{matchedCat.name}</strong> category?
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setFilters((prev) => ({
                          ...prev,
                          categoryId: matchedCat.id,
                          query: '',
                        }))
                      }
                      className="px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer"
                    >
                      Browse {matchedCat.name} ({matchedCat.shopCount ?? 0})
                    </button>
                  </div>
                );
              })()}

              {categories.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
                  <button
                    type="button"
                    onClick={() => setFilters((prev) => ({ ...prev, categoryId: 'all' }))}
                    className={`shrink-0 px-3 py-1.5 rounded-full border font-label text-label-sm cursor-pointer transition-colors ${
                      filters.categoryId === 'all'
                        ? 'bg-light-primary text-light-on-primary border-light-primary'
                        : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:border-light-primary'
                    }`}
                  >
                    All categories
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() =>
                        setFilters((prev) => ({
                          ...prev,
                          categoryId: prev.categoryId === cat.id ? 'all' : cat.id,
                        }))
                      }
                      className={`shrink-0 px-3 py-1.5 rounded-full border font-label text-label-sm cursor-pointer transition-colors tabular-nums ${
                        filters.categoryId === cat.id
                          ? 'bg-light-primary text-light-on-primary border-light-primary'
                          : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:border-light-primary'
                      }`}
                    >
                      {cat.name} ({cat.shopCount ?? 0})
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Matched In-Stock Products */}
            {viewTab !== 'shops' && matchedProducts.length > 0 && (
              <section className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    In-stock products nearby ({matchedProducts.length})
                  </h2>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 items-stretch">
                  {matchedProducts.map((item) => {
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
                            className="h-40 overflow-hidden bg-light-surface-container-low cursor-pointer"
                          >
                            <ResilientImage
                              src={p.imageUrl || item.shopImageUrl}
                              alt={p.name}
                              fallbackIcon="inventory_2"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="p-4 flex flex-col gap-1.5">
                            <p className="font-label text-label-sm text-light-on-surface-variant truncate tabular-nums">
                              {[p.brand, p.unit, item.shopCategoryName].filter(Boolean).join(' · ') ||
                                'Local Product'}
                            </p>
                            <h3
                              onClick={() => navigate('business-details', { businessId: item.shopId })}
                              className="font-title text-title-md text-light-on-surface hover:text-light-primary cursor-pointer"
                            >
                              {p.name}
                            </h3>
                            <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                              {item.shopName}
                              {item.shopArea || item.shopCity
                                ? ` · ${[item.shopArea, item.shopCity].filter(Boolean).join(', ')}`
                                : ''}
                            </p>
                            <p className="font-body text-body-sm text-light-secondary tabular-nums">
                              {[
                                item.distanceKm !== null ? `${item.distanceKm} km` : '',
                                item.estimatedDeliveryMinutes !== null
                                  ? `~${item.estimatedDeliveryMinutes} mins`
                                  : '',
                                item.deliveryEnabled && item.deliveryAvailable
                                  ? item.deliveryFee > 0
                                    ? `Delivery ₹${item.deliveryFee}`
                                    : 'Free delivery'
                                  : item.pickupEnabled
                                  ? 'Shop pickup'
                                  : '',
                                item.ratingCount > 0 ? `★ ${item.ratingAvg.toFixed(1)}` : '',
                              ]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          </div>
                        </div>

                        <div className="px-4 py-3 border-t border-light-outline-variant flex items-center justify-between gap-2 bg-light-surface-container-low">
                          <div>
                            <p className="font-title text-title-md text-light-on-surface tabular-nums">
                              {p.priceAmount !== null && p.priceAmount !== undefined
                                ? `₹${p.priceAmount}`
                                : p.price}
                            </p>
                            <p className="font-body text-body-sm text-light-outline tabular-nums">
                              {stock} left
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {(() => {
                              const compared = compareItems.some((c) => c.product.id === p.id);
                              return (
                                <button
                                  type="button"
                                  onClick={() => toggleCompareItem(item)}
                                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded border font-label text-label-sm cursor-pointer whitespace-nowrap ${
                                    compared
                                      ? 'border-light-secondary bg-light-secondary-container/40 text-light-secondary'
                                      : 'border-light-outline-variant bg-light-surface text-light-on-surface-variant hover:border-light-primary hover:text-light-primary'
                                  }`}
                                  title={compared ? 'Remove from comparison' : 'Compare price across shops'}
                                >
                                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                                    {compared ? 'check' : 'compare_arrows'}
                                  </span>
                                  <span>{compared ? 'Added' : 'Compare'}</span>
                                </button>
                              );
                            })()}
                            <SaveToListButton
                              compact
                              userId={sessionUser?.id}
                              shopId={item.shopId}
                              shopName={item.shopName}
                              productId={p.id}
                              productName={p.name}
                              unitPrice={
                                typeof p.priceAmount === 'number' && Number.isFinite(p.priceAmount)
                                  ? p.priceAmount
                                  : Number(String(p.price || '').replace(/[^0-9.]/g, '')) || 0
                              }
                              imageUrl={p.imageUrl || item.shopImageUrl}
                            />
                            <button
                              type="button"
                              onClick={() => handleAddProductToCart(item)}
                              disabled={stock <= 0}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 cursor-pointer whitespace-nowrap"
                            >
                              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                                add_shopping_cart
                              </span>
                              <span>Add</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </section>
            )}

            {/* Matched Nearby Shops + Directory */}
            {viewTab !== 'products' && (
              <section className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      {matchedNearbyShops.length > 0
                        ? `Ranked nearby shops (${matchedNearbyShops.length})`
                        : 'Active local shops'}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {explorePagination.total > 0
                        ? `Directory ${startIdx}–${endIdx} of ${explorePagination.total.toLocaleString()}`
                        : ''}
                    </p>
                  </div>
                  <div className="inline-flex rounded border border-light-outline-variant bg-light-surface p-0.5">
                    <button
                      type="button"
                      onClick={() => setDisplayMode('list')}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded font-label text-label-sm cursor-pointer ${
                        displayMode === 'list'
                          ? 'bg-light-primary text-light-on-primary'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                        view_agenda
                      </span>
                      <span>List</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDisplayMode('map')}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded font-label text-label-sm cursor-pointer ${
                        displayMode === 'map'
                          ? 'bg-light-primary text-light-on-primary'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                        map
                      </span>
                      <span>Map</span>
                    </button>
                  </div>
                </div>

                {(loadingPublic || loadingNearby) &&
                matchedNearbyShops.length === 0 &&
                shops.length === 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                    {Array.from({ length: 6 }).map((_, idx) => (
                      <div
                        key={idx}
                        className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden animate-pulse"
                      >
                        <div className="h-36 sm:h-44 bg-light-surface-container" />
                        <div className="p-4 flex flex-col gap-2.5">
                          <div className="h-4 bg-light-surface-container rounded w-3/4" />
                          <div className="h-3 bg-light-surface-container rounded w-1/2" />
                          <div className="h-3 bg-light-surface-container rounded w-full mt-1" />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (matchedNearbyShops.length === 0 ? shops : []).length === 0 &&
                  matchedNearbyShops.length === 0 ? (
                  <div className="bg-light-surface border border-light-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-4">
                    <span
                      className="material-symbols-outlined text-display-md text-light-outline"
                      aria-hidden="true"
                    >
                      store_mall_directory
                    </span>
                    <div>
                      <h3 className="font-headline text-headline-sm text-light-on-surface">
                        No shops available for this search
                      </h3>
                      <p className="font-body text-body-md text-light-on-surface-variant max-w-md mt-1">
                        Clear filters, widen your distance radius, or try a popular category or city below.
                      </p>
                    </div>
                    {(categories.length > 0 || locationOptions.cities.length > 0) && (
                      <div className="flex flex-col gap-2 items-center max-w-xl">
                        {categories.length > 0 && (
                          <div className="flex flex-wrap justify-center gap-2">
                            {categories.slice(0, 5).map((cat) => (
                              <button
                                key={cat.id}
                                type="button"
                                onClick={() =>
                                  setFilters((prev) => ({
                                    ...prev,
                                    query: '',
                                    categoryId: cat.id,
                                  }))
                                }
                                className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-primary hover:border-light-primary cursor-pointer"
                              >
                                {cat.name}
                              </button>
                            ))}
                          </div>
                        )}
                        {locationOptions.cities.length > 0 && (
                          <div className="flex flex-wrap justify-center gap-2">
                            {locationOptions.cities.slice(0, 5).map((cityOption) => (
                              <button
                                key={cityOption}
                                type="button"
                                onClick={() =>
                                  setFilters((prev) => ({
                                    ...prev,
                                    query: '',
                                    area: '',
                                    pinCode: '',
                                    city: cityOption,
                                  }))
                                }
                                className="px-3 py-1 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-secondary hover:border-light-secondary cursor-pointer"
                              >
                                Shops in {cityOption}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                    <div className="flex flex-wrap justify-center gap-2.5">
                      {radiusKm !== undefined && (
                        <button
                          type="button"
                          onClick={() => setRadiusKm(undefined)}
                          className="px-4 py-2 rounded border border-light-primary text-light-primary font-label text-label-md hover:bg-light-surface-container-low cursor-pointer"
                        >
                          Remove distance limit
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          resetFilters();
                          setDeliveryOnly(false);
                          setPickupOnly(false);
                          setRadiusKm(undefined);
                          setMinPrice('');
                          setMaxPrice('');
                          setMaxDeliveryFee('any');
                          setMinRating(0);
                        }}
                        className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg cursor-pointer"
                      >
                        Reset all filters
                      </button>
                    </div>
                  </div>
                ) : displayMode === 'map' ? (
                  <ExploreMapView
                    shops={
                      matchedNearbyShops.length > 0
                        ? matchedNearbyShops.map((entry) => entry.shop)
                        : shops
                    }
                    onSelectShop={(shopId) => navigate('business-details', { businessId: shopId })}
                    centerLat={customerLocation.latitude}
                    centerLng={customerLocation.longitude}
                  />
                ) : (
                  <>
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6 items-stretch">
                      {(matchedNearbyShops.length > 0
                        ? matchedNearbyShops.map((entry) => ({
                            shop: entry.shop,
                            distanceKm: entry.distanceKm,
                            etaMins: entry.estimatedDeliveryMinutes,
                            ratingAvg: entry.ratingAvg,
                            ratingCount: entry.ratingCount,
                            availableProductsCount: entry.availableProductsCount,
                          }))
                        : shops
                            .filter((s) => {
                              const fee = s.deliverySettings?.deliveryFee ?? 0;
                              if (feeCap !== null && fee > feeCap) return false;
                              if (minRating > 0 && (s.ratingAvg ?? 0) < minRating) return false;
                              return true;
                            })
                            .map((s) => ({
                            shop: s,
                            distanceKm: null as number | null,
                            etaMins: s.deliverySettings?.prepTimeMinutes ?? null,
                            ratingAvg: s.ratingAvg ?? 0,
                            ratingCount: s.ratingCount ?? 0,
                            availableProductsCount: s.products.filter(
                              (p) => p.availability === 'In stock' && (p.stockQty ?? 0) > 0
                            ).length,
                          }))
                      ).map(({ shop, distanceKm, etaMins, ratingAvg, ratingCount, availableProductsCount }) => {
                        const primaryImg =
                          shop.images.find((i) => i.isPrimary)?.imageUrl ||
                          shop.images[0]?.imageUrl ||
                          '';
                        const activeOffer = shop.offers.find((o) => o.status === 'Active');
                        const offerExpiry = activeOffer
                          ? getOfferExpiryMeta(activeOffer.validUntilDate)
                          : null;
                        const mapsUrl = buildGoogleMapsLink(shop);
                        const ds = shop.deliverySettings;
                        return (
                          <article
                            key={shop.id}
                            className="bg-light-surface-container-lowest border border-light-outline-variant rounded-md overflow-hidden hover:border-light-primary hover:shadow-md transition-colors duration-state-change flex flex-col h-full"
                          >
                            <div
                              onClick={() => navigate('business-details', { businessId: shop.id })}
                              className="relative h-36 sm:h-44 overflow-hidden cursor-pointer bg-light-surface-container-low"
                            >
                              <ResilientImage
                                src={primaryImg}
                                alt={shop.name}
                                fallbackLabel={shop.name}
                                className="w-full h-full object-cover"
                              />
                              <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-light-surface/95 text-light-on-surface border border-light-outline-variant font-label text-label-sm">
                                {activeOffer
                                  ? activeOffer.badgeText
                                  : shop.isOpenNow
                                  ? 'Open now'
                                  : 'Closed'}
                              </span>
                              {offerExpiry && !offerExpiry.expired && (
                                <span
                                  className={`absolute bottom-2.5 right-2.5 px-2 py-0.5 rounded bg-light-surface/95 border border-light-outline-variant font-label text-label-sm tabular-nums ${
                                    offerExpiry.urgent ? 'text-light-error font-semibold' : 'text-light-on-surface-variant'
                                  }`}
                                >
                                  {offerExpiry.label}
                                </span>
                              )}
                            </div>

                            <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                              <div>
                                <h3
                                  onClick={() =>
                                    navigate('business-details', { businessId: shop.id })
                                  }
                                  className="font-title text-title-md text-light-on-surface hover:text-light-primary cursor-pointer mb-1"
                                >
                                  {shop.name}
                                </h3>
                                <p className="font-body text-body-sm text-light-on-surface-variant mb-1.5 tabular-nums">
                                  {[
                                    formatCategoryLabel(shop.categoryName, categories),
                                    [shop.location?.area, shop.location?.city]
                                      .filter(Boolean)
                                      .join(', '),
                                    distanceKm !== null ? `${distanceKm} km` : '',
                                    ratingCount > 0 ? `★ ${ratingAvg.toFixed(1)}` : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                                <p className="font-body text-body-sm text-light-secondary mb-2 tabular-nums">
                                  {[
                                    ds?.deliveryEnabled && ds?.deliveryAvailable
                                      ? `Delivery ₹${ds.deliveryFee}${etaMins ? ` · ~${etaMins}m` : ''}`
                                      : ds?.pickupEnabled
                                      ? 'Pickup available'
                                      : 'Directory listing',
                                    availableProductsCount > 0
                                      ? `${availableProductsCount} in stock`
                                      : '',
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>
                                <p className="font-body text-body-md text-light-on-surface-variant line-clamp-2">
                                  {shop.shortDescription ||
                                    shop.description ||
                                    'Local business directory listing'}
                                </p>
                                <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                  {shop.ownershipStatus === 'Verified' && (
                                    <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-light-secondary-container/60 text-light-on-surface font-label text-label-sm">
                                      <span className="material-symbols-outlined text-body-md text-light-secondary" aria-hidden="true">
                                        verified
                                      </span>
                                      Verified
                                    </span>
                                  )}
                                  {etaMins !== null && etaMins > 0 && ds?.deliveryEnabled && (
                                    <span className="px-2 py-0.5 rounded bg-light-surface-container text-light-on-surface-variant font-label text-label-sm tabular-nums">
                                      ~{etaMins}m prep
                                    </span>
                                  )}
                                </div>
                              </div>

                              <div className="pt-3 border-t border-light-outline-variant flex items-center justify-between gap-2">
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      navigate('business-details', { businessId: shop.id })
                                    }
                                    className="inline-flex items-center gap-1 font-label text-label-md text-light-primary hover:underline cursor-pointer whitespace-nowrap"
                                  >
                                    View storefront
                                  </button>
                                  {mapsUrl && (
                                    <a
                                      href={mapsUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-0.5 font-label text-label-sm text-light-secondary hover:underline whitespace-nowrap"
                                    >
                                      Maps
                                    </a>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  onClick={() =>
                                    navigate('business-details', {
                                      businessId: shop.id,
                                      scrollToEnquiry: true,
                                    })
                                  }
                                  className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container transition-colors duration-state-change cursor-pointer whitespace-nowrap"
                                >
                                  Enquire
                                </button>
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>

                    {explorePagination.totalPages > 1 && matchedNearbyShops.length === 0 && (
                      <nav
                        aria-label="Explore pagination"
                        className="mt-4 bg-light-surface border border-light-outline-variant rounded-md px-4 py-3 flex flex-wrap items-center justify-between gap-3"
                      >
                        <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          Page {explorePagination.page} of {explorePagination.totalPages} (
                          {explorePagination.total.toLocaleString()} total active shops)
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={explorePagination.page <= 1}
                            onClick={() => handlePageChange(explorePagination.page - 1)}
                            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md disabled:opacity-40 cursor-pointer"
                          >
                            Previous
                          </button>
                          <button
                            type="button"
                            disabled={explorePagination.page >= explorePagination.totalPages}
                            onClick={() => handlePageChange(explorePagination.page + 1)}
                            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md disabled:opacity-40 cursor-pointer"
                          >
                            Next
                          </button>
                        </div>
                      </nav>
                    )}
                  </>
                )}
              </section>
            )}
          </div>
        </section>
      </main>

      {/* Floating Price Comparison Bar */}
      {compareItems.length > 0 && (
        <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-2rem)] max-w-2xl bg-light-on-surface text-white rounded-lg shadow-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="material-symbols-outlined text-title-md text-light-secondary-container" aria-hidden="true">
              compare_arrows
            </span>
            <span className="font-label text-label-md truncate">
              {compareItems.length} {compareItems.length === 1 ? 'item' : 'items'} selected to compare
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCompareItems([]);
                setCompareOpen(false);
              }}
              className="px-3 py-1.5 rounded border border-white/30 font-label text-label-sm hover:bg-white/10 cursor-pointer"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => setCompareOpen(true)}
              className="px-4 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm hover:opacity-95 cursor-pointer"
            >
              Compare prices ({compareItems.length})
            </button>
          </div>
        </div>
      )}

      {/* Side-by-Side Price Comparison Modal */}
      {compareOpen && compareItems.length > 0 && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Compare product prices across nearby shops"
          className="fixed inset-0 z-50 bg-light-on-surface/55 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setCompareOpen(false)}
        >
          <div
            className="w-full max-w-5xl bg-light-surface border border-light-outline-variant rounded-lg shadow-xl overflow-hidden my-6 max-h-[88vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-light-outline-variant flex items-center justify-between gap-3">
              <div>
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Compare nearby shop prices
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Compare live stock, delivery fees, ETA, and price side by side
                </p>
              </div>
              <button
                type="button"
                aria-label="Close comparison"
                onClick={() => setCompareOpen(false)}
                className="p-1.5 rounded text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <div className="p-5 overflow-auto">
              {(() => {
                const numericPrices = compareItems
                  .map((i) =>
                    typeof i.product.priceAmount === 'number' ? i.product.priceAmount : Number.POSITIVE_INFINITY
                  )
                  .filter((n) => Number.isFinite(n));
                const minPrice = numericPrices.length > 0 ? Math.min(...numericPrices) : null;

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    {compareItems.map((item) => {
                      const p = item.product;
                      const stock = typeof p.stockQty === 'number' ? p.stockQty : 0;
                      const isLowest =
                        minPrice !== null &&
                        typeof p.priceAmount === 'number' &&
                        p.priceAmount === minPrice &&
                        numericPrices.length > 1;
                      return (
                        <article
                          key={p.id}
                          className={`rounded-md border overflow-hidden flex flex-col justify-between ${
                            isLowest
                              ? 'border-light-secondary ring-1 ring-light-secondary/30 bg-light-surface'
                              : 'border-light-outline-variant bg-light-surface'
                          }`}
                        >
                          <div>
                            <div className="h-32 bg-light-surface-container-low relative overflow-hidden">
                              <ResilientImage
                                src={p.imageUrl || item.shopImageUrl}
                                alt={p.name}
                                fallbackIcon="inventory_2"
                                className="w-full h-full object-cover"
                              />
                              <button
                                type="button"
                                aria-label={`Remove ${p.name} from compare`}
                                onClick={() => toggleCompareItem(item)}
                                className="absolute top-2 right-2 w-6 h-6 rounded-full bg-light-on-surface/75 text-white flex items-center justify-center cursor-pointer"
                              >
                                <span className="material-symbols-outlined text-[14px]" aria-hidden="true">
                                  close
                                </span>
                              </button>
                              {isLowest && (
                                <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-light-secondary text-light-on-secondary font-label text-[11px]">
                                  Lowest price
                                </span>
                              )}
                            </div>
                            <div className="p-3.5 flex flex-col gap-2 text-body-sm">
                              <div>
                                <h3 className="font-title text-title-sm text-light-on-surface line-clamp-2">
                                  {p.name}
                                </h3>
                                <p className="font-body text-[12px] text-light-primary truncate">
                                  {item.shopName}
                                </p>
                              </div>
                              <p className="font-headline text-headline-sm text-light-on-surface tabular-nums">
                                {p.priceAmount !== null && p.priceAmount !== undefined
                                  ? `₹${p.priceAmount}`
                                  : p.price}
                              </p>
                              <dl className="divide-y divide-light-outline-variant/60 text-[12px] tabular-nums">
                                <div className="py-1 flex justify-between gap-2">
                                  <dt className="text-light-on-surface-variant">Distance</dt>
                                  <dd className="text-light-on-surface">
                                    {item.distanceKm !== null ? `${item.distanceKm} km` : '—'}
                                  </dd>
                                </div>
                                <div className="py-1 flex justify-between gap-2">
                                  <dt className="text-light-on-surface-variant">Est. ETA</dt>
                                  <dd className="text-light-on-surface">
                                    {item.estimatedDeliveryMinutes !== null
                                      ? `~${item.estimatedDeliveryMinutes} mins`
                                      : '—'}
                                  </dd>
                                </div>
                                <div className="py-1 flex justify-between gap-2">
                                  <dt className="text-light-on-surface-variant">Delivery fee</dt>
                                  <dd className="text-light-on-surface">
                                    {item.deliveryEnabled && item.deliveryAvailable
                                      ? item.deliveryFee > 0
                                        ? `₹${item.deliveryFee}`
                                        : 'Free'
                                      : item.pickupEnabled
                                      ? 'Pickup only'
                                      : '—'}
                                  </dd>
                                </div>
                                <div className="py-1 flex justify-between gap-2">
                                  <dt className="text-light-on-surface-variant">In stock</dt>
                                  <dd className={stock > 0 ? 'text-light-secondary font-medium' : 'text-light-error'}>
                                    {stock > 0 ? `${stock} left` : 'Out'}
                                  </dd>
                                </div>
                                <div className="py-1 flex justify-between gap-2">
                                  <dt className="text-light-on-surface-variant">Shop rating</dt>
                                  <dd className="text-light-on-surface">
                                    {item.ratingCount > 0 ? `★ ${item.ratingAvg.toFixed(1)}` : 'New'}
                                  </dd>
                                </div>
                              </dl>
                            </div>
                          </div>
                          <div className="p-3 border-t border-light-outline-variant bg-light-surface-container-low flex flex-col gap-1.5">
                            <button
                              type="button"
                              disabled={stock <= 0}
                              onClick={() => handleAddProductToCart(item)}
                              className="w-full py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
                            >
                              Add to Cart
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCompareOpen(false);
                                navigate('business-details', { businessId: item.shopId });
                              }}
                              className="w-full py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                            >
                              Visit shop
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      )}
    </PublicLayout>
  );
};
