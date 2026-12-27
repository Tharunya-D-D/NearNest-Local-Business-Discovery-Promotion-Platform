import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PublicLayout } from '../components/PublicLayout';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type { EnrichedPromotionalPost } from '../types';
import { getSavedShortIds, toggleSavedShortId } from '../utils/discovery';
import { buildPromoShareText, buildShopShareUrl, buildWhatsAppShareUrl } from '../utils/share';

const LazyShortThumb: React.FC<{
  src: string;
}> = ({ src }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: '120px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={containerRef} className="w-full h-full bg-black flex items-center justify-center">
      {visible ? (
        <video
          src={src}
          muted
          playsInline
          preload="none"
          className="w-full h-full object-cover"
        />
      ) : (
        <span className="material-symbols-outlined text-title-md text-white/60" aria-hidden="true">
          play_circle
        </span>
      )}
    </div>
  );
};

export const ShortsPage: React.FC = () => {
  const {
    categories,
    locationOptions,
    userProfile,
    sessionUser,
    submitEnquiry,
    addToCart,
    navigate,
  } = useApp();

  const [query, setQuery] = useState('');
  const [city, setCity] = useState(userProfile?.city || '');
  const [area, setArea] = useState(userProfile?.area || '');
  const [category, setCategory] = useState('all');

  const [shorts, setShorts] = useState<EnrichedPromotionalPost[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [savedShortIds, setSavedShortIds] = useState<string[]>(() => getSavedShortIds());
  const [savedOnly, setSavedOnly] = useState(false);
  const [swipeHintVisible, setSwipeHintVisible] = useState(true);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [shareFeedbackId, setShareFeedbackId] = useState<string | null>(null);
  const [cartNotice, setCartNotice] = useState<{ msg: string; error?: boolean } | null>(null);
  const touchStartYRef = useRef<number | null>(null);

  // Quick Contact Vendor Modal
  const [enquiringShort, setEnquiringShort] = useState<EnrichedPromotionalPost | null>(null);
  const [customerName, setCustomerName] = useState(userProfile?.name || '');
  const [customerContact, setCustomerContact] = useState(userProfile?.email || '');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [enquirySuccess, setEnquirySuccess] = useState<string | null>(null);
  const [enquiryError, setEnquiryError] = useState<string | null>(null);

  // Report Video Modal
  const [reportingShort, setReportingShort] = useState<EnrichedPromotionalPost | null>(null);
  const [reportReason, setReportReason] = useState('Misleading product claim');
  const [reportDetails, setReportDetails] = useState('');
  const [reporterName, setReporterName] = useState(userProfile?.name || '');
  const [reporterEmail, setReporterEmail] = useState(userProfile?.email || '');
  const [sendingReport, setSendingReport] = useState(false);
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);

  const trackedViewsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (userProfile) {
      setCustomerName((prev) => prev || userProfile.name);
      setCustomerContact((prev) => prev || userProfile.email);
      setReporterName((prev) => prev || userProfile.name);
      setReporterEmail((prev) => prev || userProfile.email);
    }
  }, [userProfile]);

  const loadShorts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getNearbyOffersFeed({
        q: query,
        city,
        area,
        category,
        mediaType: 'video',
        limit: 40,
      });
      const list = res.promotions || [];
      setShorts(list);
      setSelectedId((prev) => (list.some((item) => item.id === prev) ? prev : list[0]?.id || ''));
    } catch (err: any) {
      setError(err?.message || 'Unable to load NearNest Shorts');
    } finally {
      setLoading(false);
    }
  }, [query, city, area, category]);

  useEffect(() => {
    loadShorts();
  }, [loadShorts]);

  const visibleShorts = savedOnly
    ? shorts.filter((s) => savedShortIds.includes(s.id))
    : shorts;

  const activeIndex = visibleShorts.findIndex((s) => s.id === selectedId);
  const activeShort = (activeIndex >= 0 ? visibleShorts[activeIndex] : visibleShorts[0]) || null;

  useEffect(() => {
    if (activeShort && !trackedViewsRef.current.has(activeShort.id)) {
      trackedViewsRef.current.add(activeShort.id);
      api.trackPromotionEvent(activeShort.id, 'view').catch(() => {});
    }
  }, [activeShort]);

  const handleToggleSave = (shortId: string) => {
    setSavedShortIds(toggleSavedShortId(shortId));
  };

  const handleStep = useCallback(
    (delta: number) => {
      if (visibleShorts.length <= 1) return;
      const base = activeIndex >= 0 ? activeIndex : 0;
      const nextIdx = (base + delta + visibleShorts.length) % visibleShorts.length;
      setSelectedId(visibleShorts[nextIdx].id);
      setCartNotice(null);
      setSwipeHintVisible(false);
    },
    [visibleShorts, activeIndex]
  );

  // Keyboard ArrowUp/ArrowDown navigation when not typing in inputs or modals
  useEffect(() => {
    if (enquiringShort || reportingShort) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault();
        handleStep(1);
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault();
        handleStep(-1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enquiringShort, reportingShort, handleStep]);

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    touchStartYRef.current = e.touches[0]?.clientY ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (touchStartYRef.current === null) return;
    const endY = e.changedTouches[0]?.clientY ?? touchStartYRef.current;
    const diffY = touchStartYRef.current - endY;
    touchStartYRef.current = null;
    if (Math.abs(diffY) >= 48) {
      handleStep(diffY > 0 ? 1 : -1);
    }
  };

  const handleShareShort = async (item: EnrichedPromotionalPost) => {
    const shareUrl = buildShopShareUrl(item.shopId);
    api.trackPromotionEvent(item.id, 'share').catch(() => {});
    try {
      if (navigator.share) {
        await navigator.share({
          title: `${item.productName} at ${item.shopName}`,
          text: item.description,
          url: shareUrl,
        });
      } else {
        await navigator.clipboard?.writeText(shareUrl);
      }
    } catch {
      await navigator.clipboard?.writeText(shareUrl).catch(() => {});
    }
    setShareFeedbackId(item.id);
    setTimeout(() => setShareFeedbackId(null), 2000);
  };

  const openContactVendor = (item: EnrichedPromotionalPost) => {
    setEnquiryError(null);
    setEnquirySuccess(null);
    setEnquiringShort(item);
    const subjectName = item.linkedProductName || item.productName;
    setMessage(
      `Hi ${item.shopName}, I watched your product video for "${subjectName}". Is this currently available?`
    );
  };

  const handleAddLinkedProductToCart = async (item: EnrichedPromotionalPost) => {
    setCartNotice(null);
    api.trackPromotionEvent(item.id, 'click').catch(() => {});
    if (!item.linkedProductId) {
      navigate('business-details', { businessId: item.shopId });
      return;
    }
    try {
      const res = await api.getShopById(item.shopId);
      const product = res.shop.products.find((p) => p.id === item.linkedProductId);
      if (!product) {
        navigate('business-details', { businessId: item.shopId });
        return;
      }
      const stock = typeof product.stockQty === 'number' ? product.stockQty : 0;
      const unitPrice =
        typeof product.priceAmount === 'number' && Number.isFinite(product.priceAmount)
          ? product.priceAmount
          : Number(String(product.price || '').replace(/[^0-9.]/g, '')) || 0;
      if (stock <= 0 || unitPrice <= 0) {
        navigate('business-details', { businessId: item.shopId });
        return;
      }
      const ds = res.shop.deliverySettings;
      await addToCart(
        {
          productId: product.id,
          shopId: res.shop.id,
          shopName: res.shop.name,
          productName: product.name,
          brand: product.brand,
          unit: product.unit,
          imageUrl: product.imageUrl,
          unitPrice,
          priceDisplay: product.price || `₹${unitPrice}`,
          availableStock: stock,
          deliveryEnabled: ds?.deliveryEnabled ?? true,
          pickupEnabled: ds?.pickupEnabled ?? true,
          deliveryAvailable: ds?.deliveryAvailable ?? true,
          deliveryFee: ds?.deliveryFee ?? 0,
          minOrderAmount: ds?.minOrderAmount ?? 0,
          prepTimeMinutes: ds?.prepTimeMinutes ?? 30,
          deliveryRadiusKm: ds?.deliveryRadiusKm ?? 5,
          shopCity: res.shop.location?.city,
          shopArea: res.shop.location?.area,
          shopPinCode: res.shop.location?.pinCode,
        },
        1
      );
      setCartNotice({ msg: `Added "${product.name}" to your cart.` });
    } catch (err: any) {
      setCartNotice({
        msg: err?.message || 'Could not add linked product to cart',
        error: true,
      });
    }
  };

  const handleSendQuickEnquiry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!enquiringShort) return;
    setSending(true);
    setEnquiryError(null);
    try {
      await submitEnquiry({
        shopId: enquiringShort.shopId,
        customerName: customerName.trim(),
        customerContact: customerContact.trim(),
        topic: `Product Video Enquiry: ${enquiringShort.linkedProductName || enquiringShort.productName}`,
        message: message.trim(),
        productId: enquiringShort.linkedProductId || null,
        productName: enquiringShort.linkedProductName || enquiringShort.productName,
      });
      api.trackPromotionEvent(enquiringShort.id, 'click').catch(() => {});
      setEnquirySuccess(`Enquiry sent to ${enquiringShort.shopName}.`);
      setEnquiringShort(null);
    } catch (err: any) {
      setEnquiryError(err?.message || 'Unable to send enquiry');
    } finally {
      setSending(false);
    }
  };

  const handleSubmitVideoReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reportingShort) return;
    setSendingReport(true);
    setReportFeedback(null);
    try {
      await api.submitReport({
        shopId: reportingShort.shopId,
        targetType: 'promotion',
        promotionId: reportingShort.id,
        reporterName: reporterName.trim() || sessionUser?.name || 'Community Visitor',
        reporterEmail: reporterEmail.trim() || sessionUser?.email || '',
        reason: reportReason,
        details: reportDetails.trim(),
      });
      setReportingShort(null);
      setReportDetails('');
      setReportFeedback('Video report sent to administrators for moderation review.');
    } catch (err: any) {
      setReportFeedback(err?.message || 'Unable to submit video report');
    } finally {
      setSendingReport(false);
    }
  };

  return (
    <PublicLayout activeNav="shorts">
      <main className="flex-1 bg-light-surface-container-low">
        {/* Local Discovery Header */}
        <section className="bg-light-surface border-b border-light-outline-variant py-6">
          <div className="max-w-7xl mx-auto px-6 flex flex-col gap-4">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <h1 className="font-headline text-headline-lg text-light-on-surface">
                  NearNest Shorts
                </h1>
                <p className="font-body text-body-md text-light-on-surface-variant">
                  Short product and service videos from verified neighborhood shops—ranked by
                  location relevance, never follower counts.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSavedOnly((v) => !v)}
                  aria-pressed={savedOnly}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded border font-label text-label-md cursor-pointer whitespace-nowrap transition-colors ${
                    savedOnly
                      ? 'bg-light-primary text-light-on-primary border-light-primary'
                      : 'border-light-outline-variant bg-light-surface text-light-on-surface hover:border-light-primary'
                  }`}
                >
                  <span
                    className={`material-symbols-outlined text-title-sm ${
                      savedOnly ? 'material-symbols-filled' : ''
                    }`}
                    aria-hidden="true"
                  >
                    bookmark
                  </span>
                  <span>Saved ({savedShortIds.length})</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('nearby-offers')}
                  className="px-4 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
                >
                  Browse all Nearby Offers
                </button>
                {sessionUser?.role === 'vendor' && (
                  <button
                    type="button"
                    onClick={() => navigate('vendor-promotions')}
                    className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                  >
                    Upload Product Video
                  </button>
                )}
              </div>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadShorts();
              }}
              className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3"
            >
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search product video or shop..."
                className="lg:col-span-4 rounded border border-light-outline-variant bg-light-surface px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
              />
              <select
                aria-label="Filter shorts by category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="lg:col-span-3 rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
              >
                <option value="all">All categories</option>
                {categories.map((cat) => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))}
              </select>
              <input
                type="text"
                list="shorts-cities"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City"
                className="lg:col-span-2 rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
              />
              <datalist id="shorts-cities">
                {locationOptions.cities.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
              <input
                type="text"
                list="shorts-areas"
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="Locality / area"
                className="lg:col-span-3 rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
              />
              <datalist id="shorts-areas">
                {locationOptions.areas.map((a) => (
                  <option key={a} value={a} />
                ))}
              </datalist>
            </form>
          </div>
        </section>

        <section className="max-w-7xl mx-auto px-6 py-8">
          {enquirySuccess && (
            <div className="mb-5 px-4 py-3 rounded bg-success-container text-on-success-container font-label text-label-md">
              {enquirySuccess}
            </div>
          )}

          {reportFeedback && (
            <div className="mb-5 px-4 py-3 rounded bg-light-surface border border-light-outline-variant font-label text-label-md text-light-on-surface">
              {reportFeedback}
            </div>
          )}

          {cartNotice && (
            <div
              className={`mb-5 px-4 py-3 rounded flex flex-wrap items-center justify-between gap-3 ${
                cartNotice.error
                  ? 'bg-light-error-container text-light-on-error-container'
                  : 'bg-success-container text-on-success-container'
              }`}
            >
              <span className="font-label text-label-md">{cartNotice.msg}</span>
              {!cartNotice.error && (
                <button
                  type="button"
                  onClick={() => navigate('cart-checkout')}
                  className="font-label text-label-md underline cursor-pointer"
                >
                  Open Cart &amp; Checkout →
                </button>
              )}
            </div>
          )}

          {error && (
            <div className="mb-5 px-4 py-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {error}
            </div>
          )}

          {loading ? (
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-10 text-center font-body text-body-md text-light-on-surface-variant">
              Loading short product videos...
            </div>
          ) : visibleShorts.length === 0 ? (
            <div className="bg-light-surface border border-dashed border-light-outline-variant rounded-md p-12 text-center flex flex-col items-center gap-3">
              <span
                className="material-symbols-outlined text-display-md text-light-outline"
                aria-hidden="true"
              >
                {savedOnly ? 'bookmark_border' : 'videocam'}
              </span>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {savedOnly
                  ? 'No saved shorts yet'
                  : 'No local product videos match your filter yet'}
              </h2>
              <p className="font-body text-body-md text-light-on-surface-variant max-w-lg">
                {savedOnly
                  ? 'Tap the bookmark icon on any product video to save it here for quick replay and shopping later.'
                  : 'Approved short product videos uploaded by verified neighborhood shops appear here for quick discovery.'}
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                {savedOnly ? (
                  <button
                    type="button"
                    onClick={() => setSavedOnly(false)}
                    className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
                  >
                    Browse all shorts
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery('');
                      setCity('');
                      setArea('');
                      setCategory('all');
                    }}
                    className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                  >
                    Clear location filters
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => navigate('nearby-offers')}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                >
                  Explore Nearby Offers
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Vertical 9:16 Spotlight Showcase with swipe & shop-now overlay */}
              {activeShort && (
                <div className="lg:col-span-7 bg-light-surface border border-light-outline-variant rounded-md p-5 sm:p-6 flex flex-col gap-5">
                  <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                    <div
                      onTouchStart={handleTouchStart}
                      onTouchEnd={handleTouchEnd}
                      className="relative w-full max-w-[360px] aspect-[9/16] bg-black rounded-md overflow-hidden border border-light-outline-variant shrink-0 select-none"
                    >
                      <video
                        key={activeShort.id}
                        src={activeShort.mediaUrl}
                        controls
                        playsInline
                        preload="metadata"
                        onPlay={() =>
                          api.trackPromotionEvent(activeShort.id, 'click').catch(() => {})
                        }
                        className="w-full h-full object-contain"
                      />

                      {/* Top Swipe / Position Pill */}
                      {visibleShorts.length > 1 && (
                        <div className="pointer-events-none absolute top-3 left-3 right-3 flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-sm text-white font-mono text-[11px] tabular-nums">
                            {activeIndex + 1} / {visibleShorts.length}
                          </span>
                          {swipeHintVisible && (
                            <span className="sm:hidden px-2 py-0.5 rounded-full bg-black/55 backdrop-blur-sm text-white/90 font-label text-[10px]">
                              Swipe up for next
                            </span>
                          )}
                        </div>
                      )}

                      {/* Floating Right Action Rail (Bookmark / Share / Enquire) */}
                      <div className="absolute right-2.5 bottom-28 flex flex-col items-center gap-2.5 z-10">
                        <button
                          type="button"
                          onClick={() => handleToggleSave(activeShort.id)}
                          aria-label={
                            savedShortIds.includes(activeShort.id) ? 'Remove bookmark' : 'Save short'
                          }
                          aria-pressed={savedShortIds.includes(activeShort.id)}
                          className={`w-10 h-10 rounded-full backdrop-blur-md flex items-center justify-center cursor-pointer transition-colors border ${
                            savedShortIds.includes(activeShort.id)
                              ? 'bg-amber-400 text-black border-amber-300'
                              : 'bg-black/55 text-white border-white/20 hover:bg-black/75'
                          }`}
                        >
                          <span
                            className={`material-symbols-outlined text-title-md ${
                              savedShortIds.includes(activeShort.id) ? 'material-symbols-filled' : ''
                            }`}
                            aria-hidden="true"
                          >
                            bookmark
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShareShort(activeShort)}
                          aria-label="Share short"
                          className="w-10 h-10 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md text-white border border-white/20 flex items-center justify-center cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            share
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openContactVendor(activeShort)}
                          aria-label="Enquire about this video"
                          className="w-10 h-10 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md text-white border border-white/20 flex items-center justify-center cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                            chat
                          </span>
                        </button>
                      </div>

                      {/* Shop-Now Floating Product Tag (positioned cleanly above native controls) */}
                      <div className="absolute left-2.5 right-14 bottom-16 z-10 rounded-md bg-black/70 backdrop-blur-md border border-white/15 px-3 py-2 flex items-center justify-between gap-2 text-white">
                        <div className="min-w-0">
                          <p className="font-label text-[10px] uppercase tracking-wide text-emerald-300 truncate">
                            {activeShort.shopName}
                          </p>
                          <p className="font-title text-body-sm text-white font-semibold truncate">
                            {activeShort.linkedProductName || activeShort.productName}
                          </p>
                          {(activeShort.price || activeShort.discountText) && (
                            <p className="font-body text-[11px] text-white/85 truncate tabular-nums">
                              {[activeShort.price, activeShort.discountText]
                                .filter(Boolean)
                                .join(' · ')}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddLinkedProductToCart(activeShort)}
                          className="shrink-0 px-2.5 py-1.5 rounded bg-emerald-400 text-black font-label text-[11px] hover:bg-emerald-300 cursor-pointer whitespace-nowrap"
                        >
                          {activeShort.linkedProductId ? 'Shop now' : 'View'}
                        </button>
                      </div>
                    </div>

                    {visibleShorts.length > 1 && (
                      <div className="flex sm:flex-col items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleStep(-1)}
                          aria-label="Previous video"
                          title="Previous video (Arrow Up)"
                          className="inline-flex items-center gap-1 px-3 py-2 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low font-label text-label-sm cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                            arrow_upward
                          </span>
                          <span>Prev</span>
                        </button>
                        <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                          {activeIndex + 1} / {visibleShorts.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleStep(1)}
                          aria-label="Next video"
                          title="Next video (Arrow Down)"
                          className="inline-flex items-center gap-1 px-3 py-2 rounded border border-light-outline-variant bg-light-surface hover:bg-light-surface-container-low font-label text-label-sm cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                            arrow_downward
                          </span>
                          <span>Next</span>
                        </button>
                        <span className="hidden sm:block text-[10px] text-light-outline mt-1">
                          ↑/↓ keys
                        </span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-col gap-4 border-t border-light-outline-variant pt-4">
                    <div>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        <span>{activeShort.categoryName || 'Local Showcase'}</span>
                        <span aria-hidden="true"> · </span>
                        <span>
                          {[activeShort.shopArea, activeShort.shopCity]
                            .filter(Boolean)
                            .join(', ') || activeShort.businessLocation}
                        </span>
                        {activeShort.shopOwnershipStatus === 'Verified' && (
                          <span className="text-light-secondary font-medium"> · Owner Verified</span>
                        )}
                        {activeShort.expiresAt && (
                          <>
                            <span aria-hidden="true"> · </span>
                            <span className="tabular-nums">Valid until {activeShort.expiresAt}</span>
                          </>
                        )}
                      </p>
                      <h2 className="font-headline text-headline-md text-light-on-surface mt-1">
                        {activeShort.productName}
                      </h2>
                      <p className="font-title text-title-sm text-light-primary mt-0.5">
                        {activeShort.shopName}
                      </p>
                      <p className="font-body text-body-md text-light-on-surface-variant mt-2">
                        {activeShort.description}
                      </p>

                      {(activeShort.price || activeShort.discountText || activeShort.promoCode) && (
                        <div className="flex flex-wrap items-center gap-4 mt-3 font-body text-body-md tabular-nums">
                          {activeShort.price && (
                            <strong className="text-light-on-surface">{activeShort.price}</strong>
                          )}
                          {activeShort.discountText && (
                            <span className="text-light-secondary font-medium">
                              {activeShort.discountText}
                            </span>
                          )}
                          {activeShort.promoCode && (
                            <span className="font-mono text-light-primary">
                              Code: {activeShort.promoCode}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {(activeShort.linkedProductId || activeShort.linkedProductName) && (
                      <div className="p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="font-label text-label-sm text-light-secondary">
                            Featured Storefront Product
                          </p>
                          <p className="font-title text-title-sm text-light-on-surface truncate">
                            {activeShort.linkedProductName || activeShort.productName}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => handleAddLinkedProductToCart(activeShort)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                          >
                            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                              add_shopping_cart
                            </span>
                            <span>
                              {activeShort.linkedProductId ? 'Add to Cart' : 'View product'}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => openContactVendor(activeShort)}
                            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface cursor-pointer whitespace-nowrap"
                          >
                            Enquire about product
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="pt-4 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2.5">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => openContactVendor(activeShort)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                        >
                          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                            chat
                          </span>
                          <span>Contact vendor</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            api.trackPromotionEvent(activeShort.id, 'click').catch(() => {});
                            navigate('business-details', { businessId: activeShort.shopId });
                          }}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
                        >
                          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                            storefront
                          </span>
                          <span>View business &amp; catalog</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleShareShort(activeShort)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
                        >
                          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                            share
                          </span>
                          <span>
                            {shareFeedbackId === activeShort.id ? 'Link copied!' : 'Share'}
                          </span>
                        </button>
                        <a
                          href={buildWhatsAppShareUrl(buildPromoShareText(activeShort))}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={() => api.trackPromotionEvent(activeShort.id, 'share').catch(() => {})}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-secondary hover:bg-light-secondary-container/40 whitespace-nowrap"
                        >
                          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                            chat
                          </span>
                          <span>WhatsApp</span>
                        </a>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setReportingShort(activeShort);
                          setReportFeedback(null);
                        }}
                        className="inline-flex items-center gap-1 font-label text-label-sm text-light-on-surface-variant hover:text-light-error cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                          flag
                        </span>
                        <span>Report video</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Shorts Queue List with IntersectionObserver lazy loading */}
              <div className="lg:col-span-5 flex flex-col gap-3">
                <h2 className="font-title text-title-lg text-light-on-surface tabular-nums">
                  {savedOnly ? 'Saved video queue' : 'Local video queue'} ({visibleShorts.length})
                </h2>
                <div className="bg-light-surface border border-light-outline-variant rounded-md divide-y divide-light-outline-variant">
                  {visibleShorts.map((item) => {
                    const isSelected = activeShort?.id === item.id;
                    const isSaved = savedShortIds.includes(item.id);
                    return (
                      <div
                        key={item.id}
                        className={`p-4 flex gap-3 items-start transition-colors ${
                          isSelected ? 'bg-light-surface-container-low' : 'hover:bg-light-surface-container-low/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedId(item.id);
                            setCartNotice(null);
                          }}
                          className="w-16 h-24 rounded bg-black overflow-hidden shrink-0 cursor-pointer border border-light-outline-variant"
                        >
                          <LazyShortThumb src={item.mediaUrl} />
                        </button>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedId(item.id);
                                setCartNotice(null);
                              }}
                              className="text-left font-title text-title-sm text-light-on-surface hover:text-light-primary truncate block flex-1 cursor-pointer"
                            >
                              {item.productName}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleSave(item.id)}
                              aria-label={isSaved ? 'Remove bookmark' : 'Save short'}
                              className={`shrink-0 cursor-pointer ${
                                isSaved ? 'text-warning' : 'text-light-outline hover:text-light-primary'
                              }`}
                            >
                              <span
                                className={`material-symbols-outlined text-title-sm ${
                                  isSaved ? 'material-symbols-filled' : ''
                                }`}
                                aria-hidden="true"
                              >
                                bookmark
                              </span>
                            </button>
                          </div>
                          <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                            {item.shopName}
                            {item.shopCity ? ` · ${item.shopCity}` : ''}
                          </p>
                          {item.linkedProductName && (
                            <p className="font-label text-label-sm text-light-secondary truncate mt-0.5">
                              Product: {item.linkedProductName}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-3 mt-1.5 font-label text-label-sm">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedId(item.id);
                                setCartNotice(null);
                              }}
                              className="text-light-primary hover:underline cursor-pointer"
                            >
                              {isSelected ? 'Playing now' : 'Watch video'}
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                navigate('business-details', { businessId: item.shopId })
                              }
                              className="text-light-on-surface-variant hover:text-light-primary cursor-pointer"
                            >
                              Shop profile
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Quick Contact Vendor Modal */}
        {enquiringShort && (
          <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
            <div className="bg-light-surface border border-light-outline-variant rounded-lg max-w-md w-full p-6 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Contact {enquiringShort.shopName}
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Regarding: {enquiringShort.linkedProductName || enquiringShort.productName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setEnquiringShort(null)}
                  className="text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              {enquiryError && (
                <p className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                  {enquiryError}
                </p>
              )}

              <form onSubmit={handleSendQuickEnquiry} className="flex flex-col gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">Your name</span>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Phone or email
                  </span>
                  <input
                    type="text"
                    required
                    value={customerContact}
                    onChange={(e) => setCustomerContact(e.target.value)}
                    placeholder="Phone or email for vendor reply"
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">Message</span>
                  <textarea
                    rows={3}
                    required
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>
                <div className="flex justify-end gap-2 pt-2 border-t border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => setEnquiringShort(null)}
                    className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sending}
                    className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
                  >
                    {sending ? 'Sending...' : 'Send enquiry'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* Report Video Modal */}
        {reportingShort && (
          <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
            <div className="bg-light-surface border border-light-outline-variant rounded-lg max-w-md w-full p-6 flex flex-col gap-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Report product video
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    {reportingShort.productName} · {reportingShort.shopName}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setReportingShort(null)}
                  className="text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              <form onSubmit={handleSubmitVideoReport} className="flex flex-col gap-3">
                {!sessionUser && (
                  <>
                    <input
                      type="text"
                      required
                      value={reporterName}
                      onChange={(e) => setReporterName(e.target.value)}
                      placeholder="Your name *"
                      className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                    />
                    <input
                      type="email"
                      value={reporterEmail}
                      onChange={(e) => setReporterEmail(e.target.value)}
                      placeholder="Your email (optional)"
                      className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                    />
                  </>
                )}
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">Reason</span>
                  <select
                    value={reportReason}
                    onChange={(e) => setReportReason(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  >
                    <option value="Misleading product claim">Misleading product claim</option>
                    <option value="Copyright or unauthorized clip">Copyright or unauthorized clip</option>
                    <option value="Inappropriate content">Inappropriate content</option>
                    <option value="Spam or unrelated business">Spam or unrelated business</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">Details *</span>
                  <textarea
                    rows={3}
                    required
                    minLength={5}
                    value={reportDetails}
                    onChange={(e) => setReportDetails(e.target.value)}
                    placeholder="Describe the issue for platform moderators..."
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>
                <div className="flex justify-end gap-2 pt-2 border-t border-light-outline-variant">
                  <button
                    type="button"
                    onClick={() => setReportingShort(null)}
                    className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={sendingReport}
                    className="px-4 py-2 rounded bg-light-error text-white font-label text-label-md disabled:opacity-60 cursor-pointer"
                  >
                    {sendingReport ? 'Submitting...' : 'Submit report'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>
    </PublicLayout>
  );
};
