import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PublicLayout } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { ShareActions } from '../components/ShareActions';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type {
  EnrichedPromotionalPost,
  OfferItem,
  TrendingProduct,
} from '../types';
import { getOfferExpiryMeta } from '../utils/discovery';
import { buildOfferShareText, buildPromoShareText, buildShopShareUrl } from '../utils/share';

type FeedTab = 'all' | 'offers' | 'new-arrivals' | 'trending' | 'recent';

export const NearbyOffersPage: React.FC = () => {
  const {
    categories,
    locationOptions,
    userProfile,
    isOfferSaved,
    toggleFavoriteOffer,
    navigate,
  } = useApp();

  const [tab, setTab] = useState<FeedTab>('all');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('all');
  const [city, setCity] = useState(userProfile?.city || '');
  const [district, setDistrict] = useState(userProfile?.district || '');
  const [area, setArea] = useState(userProfile?.area || '');
  const [pinCode, setPinCode] = useState(userProfile?.pinCode || '');
  const [includeExpired, setIncludeExpired] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);

  const [promotions, setPromotions] = useState<EnrichedPromotionalPost[]>([]);
  const [offers, setOffers] = useState<OfferItem[]>([]);
  const [trendingProducts, setTrendingProducts] = useState<TrendingProduct[]>([]);
  const [facets, setFacets] = useState<{
    cities: string[];
    districts: string[];
    areas: string[];
    pinCodes: string[];
    categories: string[];
  }>({ cities: [], districts: [], areas: [], pinCodes: [], categories: [] });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const trackedViewsRef = useRef<Set<string>>(new Set());

  const loadFeed = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const postTypeParam =
        tab === 'new-arrivals' ? 'New Arrival' : undefined;
      const res = await api.getNearbyOffersFeed({
        q: query,
        category,
        city,
        district,
        area,
        pinCode,
        postType: postTypeParam,
        includeExpired,
        limit: 48,
      });
      setPromotions(res.promotions || []);
      setOffers(res.offers || []);
      setTrendingProducts(res.trendingProducts || []);
      if (res.facets) setFacets(res.facets);
    } catch (err: any) {
      setError(err?.message || 'Unable to load nearby offers feed');
    } finally {
      setLoading(false);
    }
  }, [tab, query, category, city, district, area, pinCode, includeExpired]);

  useEffect(() => {
    loadFeed();
  }, [loadFeed]);

  useEffect(() => {
    for (const promo of promotions) {
      if (!trackedViewsRef.current.has(`promo:${promo.id}`)) {
        trackedViewsRef.current.add(`promo:${promo.id}`);
        api.trackPromotionEvent(promo.id, 'view').catch(() => {});
      }
    }
  }, [promotions]);

  useEffect(() => {
    for (const offer of offers) {
      if (!trackedViewsRef.current.has(`offer:${offer.id}`)) {
        trackedViewsRef.current.add(`offer:${offer.id}`);
        api
          .recordUserEvent({
            eventType: 'offer_impression',
            shopId: offer.shopId,
            categoryName: offer.offerCategory || offer.shopCategoryName,
            city: offer.shopCity,
            area: offer.shopArea,
          })
          .catch(() => {});
      }
    }
  }, [offers]);

  const handleCopyCode = (code: string, promoId?: string, offer?: OfferItem) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    if (promoId) {
      api.trackPromotionEvent(promoId, 'click').catch(() => {});
    }
    if (offer) {
      api
        .recordUserEvent({
          eventType: 'offer_click',
          shopId: offer.shopId,
          categoryName: offer.offerCategory || offer.shopCategoryName,
          city: offer.shopCity,
          area: offer.shopArea,
        })
        .catch(() => {});
    }
    setTimeout(() => setCopiedCode(null), 1800);
  };

  const handleReset = () => {
    setQuery('');
    setCategory('all');
    setCity('');
    setDistrict('');
    setArea('');
    setPinCode('');
    setIncludeExpired(false);
    setSavedOnly(false);
    setTab('all');
  };

  const mergedCities = Array.from(new Set([...facets.cities, ...locationOptions.cities])).sort();
  const mergedDistricts = Array.from(
    new Set([...facets.districts, ...locationOptions.districts])
  ).sort();
  const mergedAreas = Array.from(new Set([...facets.areas, ...locationOptions.areas])).sort();
  const mergedPins = Array.from(new Set([...facets.pinCodes, ...locationOptions.pinCodes])).sort();
  const mergedCategories = Array.from(
    new Set([...facets.categories, ...categories.map((c) => c.name)])
  ).sort();

  const visiblePromotions = promotions.filter((p) => {
    if (tab === 'offers') {
      return p.postType === 'Offer' || p.postType === 'Discount Campaign';
    }
    if (tab === 'new-arrivals') {
      return p.postType === 'New Arrival';
    }
    return true;
  });

  const savedOffersCount = offers.filter((o) => isOfferSaved(o.id)).length;
  const visibleOffers = savedOnly ? offers.filter((o) => isOfferSaved(o.id)) : offers;
  const showOffersSection = tab === 'all' || tab === 'offers' || tab === 'recent' || savedOnly;
  const showTrendingSection = !savedOnly && (tab === 'all' || tab === 'trending');
  const showPromosSection = !savedOnly && tab !== 'trending';
  const videoPromoCount = promotions.filter((p) => p.mediaType === 'video').length;

  return (
    <PublicLayout activeNav="nearby-offers">
      <main className="flex-1 bg-light-surface-container-low">
        {/* Top Filter & Discovery Header */}
        <section className="bg-light-surface border-b border-light-outline-variant py-7">
          <div className="max-w-7xl mx-auto px-6 flex flex-col gap-5">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h1 className="font-headline text-headline-lg text-light-on-surface text-balance">
                  Nearby offers &amp; local promotions
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Discover approved promotions, new arrivals, coupon deals, and trending local
                  products near you.
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => navigate('shorts')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                    smart_display
                  </span>
                  <span>NearNest Shorts ({videoPromoCount})</span>
                </button>
              </div>
            </div>

            {/* Search & Location Filter Grid */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadFeed();
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3"
            >
              <label className="lg:col-span-3 relative flex items-center">
                <span
                  className="material-symbols-outlined text-title-md text-light-outline absolute left-3 pointer-events-none"
                  aria-hidden="true"
                >
                  search
                </span>
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Product, offer, or shop..."
                  className="w-full rounded border border-light-outline-variant bg-light-surface pl-10 pr-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
              </label>

              <select
                aria-label="Filter by category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="lg:col-span-2 rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
              >
                <option value="all">All categories</option>
                {mergedCategories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>

              <div className="lg:col-span-2">
                <input
                  type="text"
                  list="offers-city-list"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  placeholder="City"
                  className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
                <datalist id="offers-city-list">
                  {mergedCities.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>

              <div className="lg:col-span-2">
                <input
                  type="text"
                  list="offers-district-list"
                  value={district}
                  onChange={(e) => setDistrict(e.target.value)}
                  placeholder="District"
                  className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
                <datalist id="offers-district-list">
                  {mergedDistricts.map((d) => (
                    <option key={d} value={d} />
                  ))}
                </datalist>
              </div>

              <div className="lg:col-span-2">
                <input
                  type="text"
                  list="offers-area-list"
                  value={area}
                  onChange={(e) => setArea(e.target.value)}
                  placeholder="Locality / area"
                  className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                />
                <datalist id="offers-area-list">
                  {mergedAreas.map((a) => (
                    <option key={a} value={a} />
                  ))}
                </datalist>
              </div>

              <div className="lg:col-span-1">
                <input
                  type="text"
                  list="offers-pin-list"
                  value={pinCode}
                  onChange={(e) => setPinCode(e.target.value)}
                  placeholder="PIN"
                  className="w-full rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface tabular-nums focus:border-light-primary focus:outline-none"
                />
                <datalist id="offers-pin-list">
                  {mergedPins.map((p) => (
                    <option key={p} value={p} />
                  ))}
                </datalist>
              </div>
            </form>

            {/* Segmented Feed Tabs */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 rounded-md bg-light-surface-container-low border border-light-outline-variant">
                {(
                  [
                    ['all', 'All nearby'],
                    ['offers', 'Special offers'],
                    ['new-arrivals', 'New arrivals'],
                    ['trending', 'Trending local products'],
                    ['recent', 'Recently published'],
                  ] as [FeedTab, string][]
                ).map(([key, label]) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTab(key)}
                    className={`px-3 py-1.5 rounded font-label text-label-sm transition-colors cursor-pointer whitespace-nowrap ${
                      tab === key
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSavedOnly((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded border font-label text-label-sm cursor-pointer whitespace-nowrap ${
                    savedOnly
                      ? 'border-light-secondary bg-light-secondary-container/40 text-light-secondary'
                      : 'border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-primary'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-body-md ${
                      savedOnly ? 'material-symbols-filled' : ''
                    }`}
                    aria-hidden="true"
                  >
                    {savedOnly ? 'bookmark' : 'bookmark_border'}
                  </span>
                  <span>Saved offers ({savedOffersCount})</span>
                </button>

                <label className="inline-flex items-center gap-2 font-body text-body-sm text-light-on-surface cursor-pointer">
                  <input
                    type="checkbox"
                    checked={includeExpired}
                    onChange={(e) => setIncludeExpired(e.target.checked)}
                    className="rounded border-light-outline-variant text-light-primary"
                  />
                  <span>Show expired offers</span>
                </label>

                {(query || category !== 'all' || city || district || area || pinCode || includeExpired || savedOnly) && (
                  <button
                    type="button"
                    onClick={handleReset}
                    className="font-label text-label-sm text-light-primary hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Reset filters
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Feed Results */}
        <section className="max-w-7xl mx-auto px-6 py-8 flex flex-col gap-10">
          {error && (
            <div className="px-4 py-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {error}
            </div>
          )}

          {loading ? (
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-10 text-center font-body text-body-md text-light-on-surface-variant">
              Loading nearby promotions and offers...
            </div>
          ) : (
            <>
              {/* Promotional Campaigns & New Arrivals */}
              {showPromosSection && (
                <section className="flex flex-col gap-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <div>
                      <h2 className="font-headline text-headline-md text-light-on-surface">
                        {tab === 'new-arrivals'
                          ? 'New arrivals from local shops'
                          : tab === 'offers'
                          ? 'Discount campaigns & special promotions'
                          : tab === 'recent'
                          ? 'Recently published promotions'
                          : 'Nearby shop promotions'}
                      </h2>
                      <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                        {visiblePromotions.length} approved{' '}
                        {visiblePromotions.length === 1 ? 'promotion' : 'promotions'} matching
                        your filters
                      </p>
                    </div>
                  </div>

                  {visiblePromotions.length === 0 ? (
                    <div className="bg-light-surface border border-dashed border-light-outline-variant rounded-md p-8 text-center flex flex-col items-center gap-3">
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        No approved promotional posts match this area or category filter yet.
                      </p>
                      <button
                        type="button"
                        onClick={handleReset}
                        className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                      >
                        Show all locations
                      </button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
                      {visiblePromotions.map((promo) => (
                        <article
                          key={promo.id}
                          className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col h-full"
                        >
                          <div className="h-48 bg-light-surface-container-low border-b border-light-outline-variant overflow-hidden">
                            {promo.mediaType === 'video' ? (
                              <video
                                src={promo.mediaUrl}
                                controls
                                playsInline
                                preload="metadata"
                                onPlay={() =>
                                  api.trackPromotionEvent(promo.id, 'click').catch(() => {})
                                }
                                className="w-full h-full object-cover bg-black"
                              />
                            ) : (
                              <ResilientImage
                                src={promo.mediaUrl}
                                alt={promo.productName}
                                fallbackLabel={promo.productName}
                                className="w-full h-full object-cover"
                              />
                            )}
                          </div>

                          <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                            <div>
                              <p className="font-body text-body-sm text-light-on-surface-variant">
                                <span>{promo.postType}</span>
                                {promo.categoryName && (
                                  <>
                                    <span aria-hidden="true"> · </span>
                                    <span>{promo.categoryName}</span>
                                  </>
                                )}
                                {promo.expiresAt && (() => {
                                  const expMeta = getOfferExpiryMeta(promo.expiresAt);
                                  if (!expMeta) return null;
                                  return (
                                    <>
                                      <span aria-hidden="true"> · </span>
                                      <span
                                        className={`tabular-nums font-medium ${
                                          expMeta.urgent ? 'text-light-error' : 'text-light-on-surface-variant'
                                        }`}
                                      >
                                        {expMeta.label}
                                      </span>
                                    </>
                                  );
                                })()}
                              </p>

                              <h3 className="font-title text-title-lg text-light-on-surface mt-1">
                                {promo.productName}
                              </h3>

                              <p className="font-body text-body-sm text-light-primary mt-0.5">
                                {promo.shopName}
                                {promo.shopOwnershipStatus === 'Verified' && (
                                  <span className="text-light-secondary font-medium"> · Owner Verified</span>
                                )}
                                {(promo.shopArea || promo.shopCity || promo.businessLocation) &&
                                  ` · ${[promo.shopArea, promo.shopCity].filter(Boolean).join(', ') || promo.businessLocation}`}
                                {promo.shopPinCode ? ` (${promo.shopPinCode})` : ''}
                              </p>

                              <p className="font-body text-body-sm text-light-on-surface-variant mt-2 line-clamp-2">
                                {promo.description}
                              </p>

                              <div className="flex flex-wrap items-center gap-3 mt-3 font-body text-body-sm tabular-nums">
                                {promo.price && (
                                  <strong className="text-light-on-surface">{promo.price}</strong>
                                )}
                                {promo.discountText && (
                                  <span className="text-light-secondary font-medium">
                                    {promo.discountText}
                                  </span>
                                )}
                                {promo.promoCode && (
                                  <button
                                    type="button"
                                    onClick={() => handleCopyCode(promo.promoCode, promo.id)}
                                    className="font-mono text-light-primary hover:underline cursor-pointer"
                                  >
                                    {copiedCode === promo.promoCode
                                      ? 'Copied!'
                                      : `Code: ${promo.promoCode}`}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="pt-3 border-t border-light-outline-variant flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    api.trackPromotionEvent(promo.id, 'click').catch(() => {});
                                    navigate('business-details', { businessId: promo.shopId });
                                  }}
                                  className="font-label text-label-md text-light-primary hover:underline cursor-pointer whitespace-nowrap"
                                >
                                  View shop
                                </button>
                                <ShareActions
                                  compact
                                  title={promo.productName}
                                  text={buildPromoShareText(promo)}
                                  url={buildShopShareUrl(promo.shopId)}
                                  onShare={() => api.trackPromotionEvent(promo.id, 'share').catch(() => {})}
                                />
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  api.trackPromotionEvent(promo.id, 'click').catch(() => {});
                                  navigate('business-details', {
                                    businessId: promo.shopId,
                                    scrollToEnquiry: true,
                                    prefillTopic: promo.productName,
                                  });
                                }}
                                className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                              >
                                Enquire
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}

              {/* Active Storefront Coupon Offers */}
              {showOffersSection && (visibleOffers.length > 0 || savedOnly) && (
                <section className="flex flex-col gap-4">
                  <div>
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      {savedOnly ? 'Your bookmarked offers' : 'Special coupon offers'}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {savedOnly
                        ? 'Bookmarked deals with live expiry reminders'
                        : 'Active storefront codes ready to mention in-store or in an enquiry'}
                    </p>
                  </div>
                  {visibleOffers.length === 0 ? (
                    <div className="bg-light-surface border border-dashed border-light-outline-variant rounded-md p-8 text-center flex flex-col items-center gap-3">
                      <p className="font-body text-body-md text-light-on-surface-variant">
                        No bookmarked offers match these filters yet. Tap the bookmark icon on any deal to save it here.
                      </p>
                      <button
                        type="button"
                        onClick={() => setSavedOnly(false)}
                        className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                      >
                        Browse all offers
                      </button>
                    </div>
                  ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-5 items-stretch">
                    {visibleOffers.map((offer) => {
                      const savedOffer = isOfferSaved(offer.id);
                      const expiryMeta = getOfferExpiryMeta(offer.validUntilDate);
                      const isExpired = Boolean(offer.isExpired) || offer.status !== 'Active' || Boolean(expiryMeta?.expired);
                      const hasPrices =
                        typeof offer.originalPrice === 'number' &&
                        typeof offer.discountedPrice === 'number' &&
                        offer.originalPrice > offer.discountedPrice &&
                        offer.discountedPrice >= 0;
                      const discountPct = hasPrices
                        ? Math.round(
                            ((offer.originalPrice! - offer.discountedPrice!) / offer.originalPrice!) * 100
                          )
                        : null;
                      return (
                        <article
                          key={offer.id}
                          className={`bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col justify-between h-full ${
                            isExpired ? 'opacity-75' : ''
                          }`}
                        >
                          <div>
                            {offer.imageUrl && (
                              <div className="h-40 border-b border-light-outline-variant bg-light-surface-container-low overflow-hidden">
                                <ResilientImage
                                  src={offer.imageUrl}
                                  alt={offer.title}
                                  fallbackLabel={offer.title}
                                  className="w-full h-full object-cover"
                                />
                              </div>
                            )}
                            <div className="p-5 flex flex-col gap-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-body text-body-sm text-light-secondary">
                                  {offer.badgeText}
                                  {offer.offerCategory ? ` · ${offer.offerCategory}` : ''}
                                </p>
                                <button
                                  type="button"
                                  aria-label={savedOffer ? 'Remove saved offer' : 'Save offer'}
                                  onClick={() => toggleFavoriteOffer(offer.id)}
                                  className="text-light-primary hover:opacity-80 cursor-pointer shrink-0"
                                >
                                  <span
                                    className={`material-symbols-outlined text-title-md ${
                                      savedOffer ? 'material-symbols-filled text-light-secondary' : ''
                                    }`}
                                    aria-hidden="true"
                                  >
                                    {savedOffer ? 'bookmark' : 'bookmark_border'}
                                  </span>
                                </button>
                              </div>

                              <h3 className="font-title text-title-md text-light-on-surface">
                                {offer.title}
                              </h3>

                              <p className="font-body text-body-sm text-light-primary">
                                {offer.shopName || 'Local Shop'}
                                {offer.shopOwnershipStatus === 'Verified' && (
                                  <span className="text-light-secondary font-medium"> · Owner Verified</span>
                                )}
                                {(offer.shopArea || offer.shopCity) &&
                                  ` · ${[offer.shopArea, offer.shopCity].filter(Boolean).join(', ')}`}
                              </p>

                              {(offer.discountedPrice !== null && offer.discountedPrice !== undefined) ||
                              (offer.originalPrice !== null && offer.originalPrice !== undefined) ? (
                                <p className="font-body text-body-sm tabular-nums flex flex-wrap items-center gap-2 mt-1">
                                  {offer.discountedPrice !== null && offer.discountedPrice !== undefined && (
                                    <strong className="text-light-on-surface text-title-sm">
                                      ₹{offer.discountedPrice}
                                    </strong>
                                  )}
                                  {offer.originalPrice !== null && offer.originalPrice !== undefined && (
                                    <span className="line-through text-light-outline">
                                      ₹{offer.originalPrice}
                                    </span>
                                  )}
                                  {discountPct !== null && discountPct > 0 && (
                                    <span className="text-light-secondary font-medium">
                                      Save {discountPct}%
                                    </span>
                                  )}
                                </p>
                              ) : null}

                              <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                                {offer.description}
                              </p>

                              <p className="font-body text-body-sm tabular-nums mt-1 text-light-on-surface-variant flex flex-wrap items-center gap-2">
                                {isExpired ? (
                                  <span className="text-light-error font-medium">
                                    Expired (Ended {offer.validUntilDate})
                                  </span>
                                ) : (
                                  <>
                                    {expiryMeta && (
                                      <span
                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded font-label text-[11px] ${
                                          expiryMeta.urgent
                                            ? 'bg-light-error-container text-light-on-error-container'
                                            : 'bg-light-secondary-container/40 text-light-secondary'
                                        }`}
                                      >
                                        <span className="material-symbols-outlined text-[13px]" aria-hidden="true">
                                          schedule
                                        </span>
                                        <span>{expiryMeta.label}</span>
                                      </span>
                                    )}
                                    <span>
                                      {offer.startDate ? `From ${offer.startDate} · ` : ''}
                                      Valid until {offer.validUntilDate}
                                    </span>
                                  </>
                                )}
                              </p>
                            </div>
                          </div>

                          <div className="px-5 py-3 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2 bg-light-surface-container-low">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleCopyCode(offer.code, undefined, offer)}
                                className="font-mono text-label-sm text-light-primary hover:underline cursor-pointer"
                              >
                                {copiedCode === offer.code ? 'Copied!' : offer.code}
                              </button>
                              <ShareActions
                                compact
                                title={offer.title}
                                text={buildOfferShareText(offer)}
                                url={buildShopShareUrl(offer.shopId)}
                              />
                            </div>
                            <div className="flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => {
                                  api
                                    .recordUserEvent({
                                      eventType: 'offer_click',
                                      shopId: offer.shopId,
                                      categoryName: offer.offerCategory || offer.shopCategoryName,
                                      city: offer.shopCity,
                                      area: offer.shopArea,
                                    })
                                    .catch(() => {});
                                  navigate('business-details', { businessId: offer.shopId });
                                }}
                                className="font-label text-label-sm text-light-primary hover:underline cursor-pointer whitespace-nowrap"
                              >
                                Visit shop
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  api
                                    .recordUserEvent({
                                      eventType: 'offer_click',
                                      shopId: offer.shopId,
                                      categoryName: offer.offerCategory || offer.shopCategoryName,
                                      city: offer.shopCity,
                                      area: offer.shopArea,
                                    })
                                    .catch(() => {});
                                  navigate('business-details', {
                                    businessId: offer.shopId,
                                    scrollToEnquiry: true,
                                    prefillTopic: offer.title,
                                  });
                                }}
                                className="px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                              >
                                Contact vendor
                              </button>
                            </div>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                  )}
                </section>
              )}

              {/* Trending Local Products */}
              {showTrendingSection && (
                <section className="flex flex-col gap-4">
                  <div>
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      Trending local products
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Catalog items ranked by actual local shopper interest in matching areas
                    </p>
                  </div>

                  {trendingProducts.length === 0 ? (
                    <div className="bg-light-surface border border-dashed border-light-outline-variant rounded-md p-8 text-center font-body text-body-md text-light-on-surface-variant">
                      No local products match this location or search filter yet.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5 items-stretch">
                      {trendingProducts.map((prod) => (
                        <article
                          key={prod.id}
                          className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col justify-between h-full"
                        >
                          <div>
                            <div className="h-40 bg-light-surface-container-low border-b border-light-outline-variant overflow-hidden">
                              <ResilientImage
                                src={prod.imageUrl}
                                alt={prod.name}
                                fallbackLabel={prod.name}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="p-4">
                              <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                                {prod.category} · {prod.availability}
                              </p>
                              <h3 className="font-title text-title-md text-light-on-surface mt-0.5 truncate">
                                {prod.name}
                              </h3>
                              <p className="font-body text-body-sm text-light-primary truncate">
                                {prod.shopName}
                                {prod.shopCity ? ` · ${prod.shopCity}` : ''}
                              </p>
                              <div className="flex items-center justify-between gap-2 mt-2 font-body text-body-sm tabular-nums">
                                <strong className="text-light-on-surface">{prod.price}</strong>
                                <span className="text-light-on-surface-variant">
                                  {prod.views.toLocaleString()} views
                                </span>
                              </div>
                            </div>
                          </div>
                          <div className="px-4 py-3 border-t border-light-outline-variant flex items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                api.trackProductView(prod.id).catch(() => {});
                                navigate('business-details', { businessId: prod.shopId });
                              }}
                              className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                            >
                              View store
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                api.trackProductView(prod.id).catch(() => {});
                                navigate('business-details', {
                                  businessId: prod.shopId,
                                  scrollToEnquiry: true,
                                  prefillTopic: prod.name,
                                });
                              }}
                              className="px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                            >
                              Enquire
                            </button>
                          </div>
                        </article>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </section>
      </main>
    </PublicLayout>
  );
};
