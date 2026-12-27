import React, { useCallback, useEffect, useRef, useState } from 'react';
import { PublicLayout } from '../components/PublicLayout';
import { ResilientImage } from '../components/ResilientImage';
import { ShareActions } from '../components/ShareActions';
import {
  SaveToListButton,
  StorefrontBundlesStrip,
  StorefrontHoursCard,
} from '../components/StorefrontExtras';
import { useApp } from '../context/AppContext';
import { getShopAlertMutedIds, toggleShopAlertMuted } from '../hooks/useNotifications';
import { api } from '../services/api';
import type { ReviewItem, Shop } from '../types';
import { getProductVariantsMap } from '../utils/growthFeatures';
import {
  compressImageToDataUrl,
  formatCategoryLabel,
  getReviewHelpfulVotes,
  getReviewPhotos,
  recordRecentlyViewedShop,
  removeReviewPhotoLocal,
  saveReviewPhotoLocal,
  toggleReviewHelpfulVote,
} from '../utils/discovery';
import { buildGoogleMapsLink, formatShopAddress } from '../utils/maps';
import { buildOfferShareText, buildShopShareText, buildShopShareUrl } from '../utils/share';

export const BusinessDetailsPage: React.FC = () => {
  const {
    selectedBusinessId,
    scrollToEnquiry,
    prefillTopic,
    clearScrollIntent,
    sessionUser,
    userProfile,
    isFavourite,
    toggleFavourite,
    submitEnquiry,
    customerLocation,
    addToCart,
    categories,
    navigate,
  } = useApp();

  const [cartQuantities, setCartQuantities] = useState<Record<string, number>>({});
  const [cartNotice, setCartNotice] = useState<{ msg: string; error?: boolean } | null>(null);

  const [shop, setShop] = useState<Shop | null>(null);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [customerName, setCustomerName] = useState(userProfile?.name || '');
  const [customerContact, setCustomerContact] = useState(userProfile?.email || '');
  const [enquiryTopic, setEnquiryTopic] = useState(prefillTopic || '');
  const [enquiryProduct, setEnquiryProduct] = useState<{ id: string; name: string } | null>(null);
  const [enquiryMessage, setEnquiryMessage] = useState('');
  const [sendingEnquiry, setSendingEnquiry] = useState(false);
  const [enquiryError, setEnquiryError] = useState<string | null>(null);
  const [enquirySubmitted, setEnquirySubmitted] = useState(false);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [alertNotice, setAlertNotice] = useState<string | null>(null);
  const [mutedAlertShops, setMutedAlertShops] = useState<string[]>(() =>
    getShopAlertMutedIds(sessionUser?.id)
  );

  // Review report state
  const [reportingReviewId, setReportingReviewId] = useState<string | null>(null);
  const [reviewReportReason, setReviewReportReason] = useState('Spam or fake review');
  const [reviewReportDetails, setReviewReportDetails] = useState('');
  const [sendingReviewReport, setSendingReviewReport] = useState(false);
  const [reviewReportFeedback, setReviewReportFeedback] = useState<string | null>(null);

  // Customer review state
  const [revRating, setRevRating] = useState(5);
  const [revTitle, setRevTitle] = useState('');
  const [revComment, setRevComment] = useState('');
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [savingReview, setSavingReview] = useState(false);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [reviewSuccess, setReviewSuccess] = useState<string | null>(null);
  const [helpfulVotes, setHelpfulVotes] = useState<Record<string, boolean>>(() =>
    getReviewHelpfulVotes()
  );
  const [reviewPhotos, setReviewPhotos] = useState<Record<string, string>>(() =>
    getReviewPhotos()
  );
  const [draftReviewPhoto, setDraftReviewPhoto] = useState<string>('');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Report / Complaint state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Incorrect shop information');
  const [reportDetails, setReportDetails] = useState('');
  const [reporterName, setReporterName] = useState(userProfile?.name || '');
  const [reporterEmail, setReporterEmail] = useState(userProfile?.email || '');
  const [sendingReport, setSendingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSubmitted, setReportSubmitted] = useState(false);

  const enquiryCardRef = useRef<HTMLDivElement>(null);
  const msgTextareaRef = useRef<HTMLTextAreaElement>(null);
  const trackedPromoViewsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (userProfile) {
      setCustomerName((prev) => prev || userProfile.name);
      setCustomerContact((prev) => prev || userProfile.email);
      setReporterName((prev) => prev || userProfile.name);
      setReporterEmail((prev) => prev || userProfile.email);
    }
  }, [userProfile]);

  useEffect(() => {
    setMutedAlertShops(getShopAlertMutedIds(sessionUser?.id));
    const onPrefs = () => setMutedAlertShops(getShopAlertMutedIds(sessionUser?.id));
    window.addEventListener('nearnest:alert-prefs-changed', onPrefs);
    return () => window.removeEventListener('nearnest:alert-prefs-changed', onPrefs);
  }, [sessionUser?.id]);

  const loadReviews = useCallback(async (shopId: string) => {
    try {
      const res = await api.getShopReviews(shopId);
      setReviews(res.reviews || []);
    } catch {
      setReviews([]);
    }
  }, []);

  useEffect(() => {
    let active = true;
    trackedPromoViewsRef.current.clear();
    async function loadShop() {
      if (!selectedBusinessId) {
        setShop(null);
        setReviews([]);
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError(null);
      setEnquirySubmitted(false);
      setReportSubmitted(false);
      setReportOpen(false);
      try {
        const [shopRes, revRes] = await Promise.all([
          api.getShopById(selectedBusinessId),
          api.getShopReviews(selectedBusinessId).catch(() => ({ reviews: [] })),
        ]);
        if (active) {
          setShop(shopRes.shop);
          setReviews(revRes.reviews || []);
          recordRecentlyViewedShop(shopRes.shop);
        }
      } catch (err: any) {
        if (active) {
          setShop(null);
          setReviews([]);
          setLoadError(err?.message || 'Shop not found');
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadShop();
    return () => {
      active = false;
    };
  }, [selectedBusinessId]);

  useEffect(() => {
    const promos = (shop?.promotions || []).filter((p) => p.status === 'Published');
    for (const p of promos) {
      if (!trackedPromoViewsRef.current.has(p.id)) {
        trackedPromoViewsRef.current.add(p.id);
        api.trackPromotionEvent(p.id, 'view').catch(() => {});
      }
    }
  }, [shop]);

  useEffect(() => {
    if (scrollToEnquiry && shop) {
      setTimeout(() => {
        enquiryCardRef.current?.scrollIntoView({ behavior: 'smooth' });
        msgTextareaRef.current?.focus();
      }, 60);
      clearScrollIntent();
    }
  }, [scrollToEnquiry, shop, clearScrollIntent]);

  useEffect(() => {
    if (lightboxIndex === null || !shop) return;
    const total = Math.max(1, shop.images.length);
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setLightboxIndex(null);
      } else if (e.key === 'ArrowRight') {
        setLightboxIndex((prev) => (prev === null ? null : (prev + 1) % total));
      } else if (e.key === 'ArrowLeft') {
        setLightboxIndex((prev) => (prev === null ? null : (prev - 1 + total) % total));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [lightboxIndex, shop]);

  if (loading) {
    return (
      <PublicLayout activeNav="explore">
        <main className="flex-1 bg-light-surface-container-low py-16">
          <div className="max-w-3xl mx-auto px-6 bg-light-surface border border-light-outline-variant rounded-md p-10 text-center">
            <p className="font-body text-body-md text-light-on-surface-variant">
              Loading shop storefront...
            </p>
          </div>
        </main>
      </PublicLayout>
    );
  }

  if (!shop) {
    return (
      <PublicLayout activeNav="explore">
        <main className="flex-1 bg-light-surface-container-low py-16">
          <div className="max-w-3xl mx-auto px-6 bg-light-surface border border-light-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
            <span
              className="material-symbols-outlined text-display-md text-light-outline"
              aria-hidden="true"
            >
              store_mall_directory
            </span>
            <h1 className="font-headline text-headline-md text-light-on-surface">
              Shop listing unavailable
            </h1>
            <p className="font-body text-body-md text-light-on-surface-variant">
              {loadError || 'This shop could not be found or is no longer active.'}
            </p>
            <button
              type="button"
              onClick={() => navigate('explore')}
              className="mt-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg cursor-pointer"
            >
              Browse local shops
            </button>
          </div>
        </main>
      </PublicLayout>
    );
  }

  const saved = isFavourite(shop.id);
  const activeOffers = shop.offers.filter((o) => o.status === 'Active');
  const publishedPromotions = (shop.promotions || []).filter((p) => p.status === 'Published');
  const mapsUrl = buildGoogleMapsLink(shop);
  const primaryImg =
    shop.images.find((i) => i.isPrimary)?.imageUrl || shop.images[0]?.imageUrl || '';
  const gallerySecondary = shop.images.filter((i) => i.imageUrl !== primaryImg);
  const orderedGallery = primaryImg
    ? [
        { imageUrl: primaryImg, caption: shop.images.find((i) => i.imageUrl === primaryImg)?.caption || `${shop.name} storefront` },
        ...gallerySecondary.map((i, idx) => ({
          imageUrl: i.imageUrl,
          caption: i.caption || `${shop.name} photo ${idx + 2}`,
        })),
      ]
    : [];
  const whatsappDigits = (shop.mobileNumber || '').replace(/\D/g, '');
  const whatsappUrl =
    whatsappDigits.length >= 10
      ? `https://wa.me/${whatsappDigits.length === 10 ? `91${whatsappDigits}` : whatsappDigits}?text=${encodeURIComponent(
          `Hello ${shop.name}, I found your shop on NearNest and would like to enquire.`
        )}`
      : null;

  const publishedReviews = reviews.filter((r) => r.status === 'Published');
  const avgRating =
    publishedReviews.length > 0
      ? (
          publishedReviews.reduce((sum, r) => sum + r.rating, 0) / publishedReviews.length
        ).toFixed(1)
      : null;

  const existingOwnReview =
    sessionUser?.role === 'customer'
      ? reviews.find((r) => r.customerId === sessionUser.id) || null
      : null;

  const handlePrefillEnquiry = (itemName: string, productId?: string | null) => {
    setEnquiryTopic(itemName);
    setEnquiryProduct(productId ? { id: productId, name: itemName } : null);
    setEnquiryMessage(
      `Hi ${shop.name}, I would like to enquire about "${itemName}" and availability.`
    );
    setEnquirySubmitted(false);
    enquiryCardRef.current?.scrollIntoView({ behavior: 'smooth' });
    setTimeout(() => msgTextareaRef.current?.focus(), 200);
  };

  const handleEnquirySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEnquiryError(null);
    setSendingEnquiry(true);
    try {
      await submitEnquiry({
        shopId: shop.id,
        customerName: customerName.trim(),
        customerContact: customerContact.trim(),
        topic: enquiryTopic.trim() || `Direct enquiry to ${shop.name}`,
        message: enquiryMessage.trim(),
        productId: enquiryProduct?.id || null,
        productName: enquiryProduct?.name || '',
      });
      setEnquirySubmitted(true);
      setEnquiryMessage('');
    } catch (err: any) {
      setEnquiryError(err?.message || 'Unable to send enquiry');
    } finally {
      setSendingEnquiry(false);
    }
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReviewError(null);
    setReviewSuccess(null);
    setSavingReview(true);
    try {
      if (editingReviewId) {
        const res = await api.updateReview(editingReviewId, {
          rating: revRating,
          title: revTitle.trim(),
          comment: revComment.trim(),
        });
        const targetId = res?.review?.id || editingReviewId;
        if (draftReviewPhoto) {
          setReviewPhotos(saveReviewPhotoLocal(targetId, draftReviewPhoto));
        }
        setReviewSuccess('Your review has been updated.');
      } else {
        const res = await api.submitReview({
          shopId: shop.id,
          rating: revRating,
          title: revTitle.trim(),
          comment: revComment.trim(),
        });
        if (draftReviewPhoto && res?.review?.id) {
          setReviewPhotos(saveReviewPhotoLocal(res.review.id, draftReviewPhoto));
        }
        setReviewSuccess('Thank you! Your review has been published.');
      }
      setEditingReviewId(null);
      setRevRating(5);
      setRevTitle('');
      setRevComment('');
      setDraftReviewPhoto('');
      await loadReviews(shop.id);
    } catch (err: any) {
      setReviewError(err?.message || 'Unable to save review');
    } finally {
      setSavingReview(false);
    }
  };

  const handleReviewPhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setReviewError('Please choose a valid image file (JPG, PNG, or WebP).');
      return;
    }
    try {
      const dataUrl = await compressImageToDataUrl(file, 720, 0.72);
      setDraftReviewPhoto(dataUrl);
      setReviewError(null);
    } catch (err: any) {
      setReviewError(err?.message || 'Could not process image');
    } finally {
      e.target.value = '';
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    setReviewError(null);
    setReviewSuccess(null);
    try {
      await api.deleteReview(reviewId);
      setReviewPhotos(removeReviewPhotoLocal(reviewId));
      if (editingReviewId === reviewId) {
        setEditingReviewId(null);
        setRevTitle('');
        setRevComment('');
        setRevRating(5);
        setDraftReviewPhoto('');
      }
      setReviewSuccess('Review deleted.');
      await loadReviews(shop.id);
    } catch (err: any) {
      setReviewError(err?.message || 'Could not delete review');
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setReportError(null);
    setSendingReport(true);
    try {
      await api.submitReport({
        shopId: shop.id,
        reporterName: reporterName.trim() || sessionUser?.name || 'Community Visitor',
        reporterEmail: reporterEmail.trim() || sessionUser?.email || '',
        reason: reportReason,
        details: reportDetails.trim(),
      });
      setReportSubmitted(true);
      setReportDetails('');
    } catch (err: any) {
      setReportError(err?.message || 'Unable to submit report');
    } finally {
      setSendingReport(false);
    }
  };

  const handleReviewReportSubmit = async (e: React.FormEvent, reviewId: string) => {
    e.preventDefault();
    setSendingReviewReport(true);
    setReviewReportFeedback(null);
    try {
      await api.submitReport({
        shopId: shop.id,
        targetType: 'review',
        reviewId,
        reporterName: reporterName.trim() || sessionUser?.name || 'Community Visitor',
        reporterEmail: reporterEmail.trim() || sessionUser?.email || '',
        reason: reviewReportReason,
        details: reviewReportDetails.trim(),
      });
      setReportingReviewId(null);
      setReviewReportDetails('');
      setReviewReportFeedback('Review report submitted to moderators.');
    } catch (err: any) {
      setReviewReportFeedback(err?.message || 'Unable to submit review report');
    } finally {
      setSendingReviewReport(false);
    }
  };

  const handleCopyCode = (code: string) => {
    navigator.clipboard?.writeText(code).catch(() => {});
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 1800);
  };

  return (
    <PublicLayout activeNav="explore">
      <main className="flex-1 bg-light-surface-container-low py-8">
        <div className="max-w-7xl mx-auto px-6 flex flex-col gap-8">
          {/* Breadcrumb */}
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-2 font-body text-body-sm text-light-on-surface-variant"
          >
            <button
              type="button"
              onClick={() => navigate('home')}
              className="hover:text-light-primary cursor-pointer"
            >
              Home
            </button>
            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
              chevron_right
            </span>
            <button
              type="button"
              onClick={() => navigate('explore')}
              className="hover:text-light-primary cursor-pointer"
            >
              Explore
            </button>
            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
              chevron_right
            </span>
            <span className="text-light-on-surface font-medium">{shop.name}</span>
          </nav>

          {/* Photo Gallery & Shop Header */}
          <section className="bg-light-surface border border-light-outline-variant rounded-lg overflow-hidden">
            <div className="relative grid grid-cols-1 md:grid-cols-12 gap-2 p-2 bg-light-surface-container-low">
              <button
                type="button"
                onClick={() => orderedGallery.length > 0 && setLightboxIndex(0)}
                className={`${
                  gallerySecondary.length > 0 ? 'md:col-span-8' : 'md:col-span-12'
                } h-72 md:h-96 overflow-hidden rounded-md relative group cursor-pointer text-left`}
                aria-label="Open storefront photo in lightbox"
              >
                <ResilientImage
                  src={primaryImg}
                  alt={`${shop.name} storefront`}
                  fallbackLabel={shop.name}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                />
                {orderedGallery.length > 0 && (
                  <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-light-on-surface/75 text-white font-label text-label-sm">
                    <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                      photo_library
                    </span>
                    <span>
                      {orderedGallery.length === 1
                        ? 'View photo'
                        : `View all ${orderedGallery.length} photos`}
                    </span>
                  </span>
                )}
              </button>
              {gallerySecondary.length > 0 && (
                <div className="md:col-span-4 grid grid-cols-2 md:grid-cols-1 gap-2">
                  {gallerySecondary.slice(0, 2).map((img, idx) => (
                    <button
                      type="button"
                      key={img.id || idx}
                      onClick={() => setLightboxIndex(idx + 1)}
                      className="h-36 md:h-[188px] overflow-hidden rounded-md relative group cursor-pointer"
                      aria-label={`View photo ${idx + 2}`}
                    >
                      <ResilientImage
                        src={img.imageUrl}
                        alt={img.caption || `${shop.name} photo ${idx + 2}`}
                        fallbackLabel={formatCategoryLabel(shop.categoryName, categories) || shop.name}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                      {idx === 1 && orderedGallery.length > 3 && (
                        <span className="absolute inset-0 bg-light-on-surface/50 text-white font-title text-title-md flex items-center justify-center">
                          +{orderedGallery.length - 3} more
                        </span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="p-6 md:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2 font-label text-label-sm text-light-on-surface-variant">
                  <span
                    className={
                      shop.ownershipStatus === 'Verified'
                        ? 'text-light-secondary font-medium'
                        : shop.ownershipStatus === 'Suspended'
                        ? 'text-light-error font-medium'
                        : 'text-light-on-surface-variant'
                    }
                  >
                    {shop.ownershipStatus === 'Verified'
                      ? 'Owner Verified Business'
                      : shop.ownershipStatus === 'Claim requested'
                      ? 'Ownership Claim Requested'
                      : shop.ownershipStatus === 'Verification Pending'
                      ? 'Ownership Verification Pending'
                      : shop.ownershipStatus === 'Suspended'
                      ? 'Ownership Verification Suspended'
                      : 'Unclaimed Directory Listing'}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="text-light-primary">
                    {formatCategoryLabel(shop.categoryName, categories)}
                  </span>
                  {(shop.dataSource === 'osm' ||
                    (shop.dataSource || '').toLowerCase().includes('openstreetmap')) && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>OpenStreetMap POI</span>
                    </>
                  )}
                  {shop.location?.pinCode && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">PIN {shop.location.pinCode}</span>
                    </>
                  )}
                  {avgRating && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="text-light-on-surface tabular-nums">
                        ★ {avgRating} ({publishedReviews.length})
                      </span>
                    </>
                  )}
                </div>
                <h1 className="font-headline text-display-md-mobile md:text-display-md text-light-on-surface text-balance">
                  {shop.name}
                </h1>
                <p className="font-body text-body-lg text-light-on-surface-variant max-w-2xl">
                  {shop.description || 'Local neighborhood storefront directory profile.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-3 shrink-0">
                <button
                  type="button"
                  onClick={() => toggleFavourite(shop.id)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface text-light-on-surface font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change cursor-pointer whitespace-nowrap"
                >
                  <span
                    className={`material-symbols-outlined text-title-md ${
                      saved
                        ? 'material-symbols-filled text-light-secondary'
                        : 'text-light-primary'
                    }`}
                    aria-hidden="true"
                  >
                    {saved ? 'favorite' : 'favorite_border'}
                  </span>
                  <span>{saved ? 'Following' : 'Follow shop'}</span>
                </button>
                {saved && sessionUser?.role === 'customer' && (
                  <button
                    type="button"
                    onClick={() => {
                      const enabled = toggleShopAlertMuted(sessionUser.id, shop.id);
                      setAlertNotice(
                        enabled
                          ? 'New offer alerts turned on for this shop.'
                          : 'Offer alerts muted for this shop.'
                      );
                      window.setTimeout(() => setAlertNotice(null), 2600);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
                  >
                    <span
                      className={`material-symbols-outlined text-title-sm ${
                        mutedAlertShops.includes(shop.id) ? 'text-light-outline' : 'text-light-secondary'
                      }`}
                      aria-hidden="true"
                    >
                      {mutedAlertShops.includes(shop.id)
                        ? 'notifications_off'
                        : 'notifications_active'}
                    </span>
                    <span>{mutedAlertShops.includes(shop.id) ? 'Alerts muted' : 'Offer alerts'}</span>
                  </button>
                )}
                <ShareActions
                  title={shop.name}
                  text={buildShopShareText(shop)}
                  url={buildShopShareUrl(shop.id)}
                />
                {mapsUrl && (
                  <a
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded border border-light-outline-variant bg-light-surface text-light-secondary font-label text-label-lg hover:bg-light-surface-container-low transition-colors duration-state-change whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      map
                    </span>
                    <span>Open in Google Maps</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => {
                    enquiryCardRef.current?.scrollIntoView({ behavior: 'smooth' });
                    setTimeout(() => msgTextareaRef.current?.focus(), 200);
                  }}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container transition-colors duration-state-change cursor-pointer whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    chat
                  </span>
                  <span>Send enquiry</span>
                </button>
              </div>
            </div>
            {alertNotice && (
              <div className="px-6 md:px-8 pb-4">
                <p className="px-3 py-2 rounded bg-success-container text-on-success-container font-label text-label-sm">
                  {alertNotice}
                </p>
              </div>
            )}
          </section>

          {/* Main Content Split */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            <div className="lg:col-span-8 flex flex-col gap-8">
              <StorefrontHoursCard
                shopId={shop.id}
                fallbackHours={shop.openingHours}
                isOpenNow={shop.isOpenNow}
                ownershipStatus={shop.ownershipStatus}
                prepTimeMinutes={shop.deliverySettings?.prepTimeMinutes ?? null}
              />

              {/* Published Promotion Studio Campaigns & Product Videos */}
              {publishedPromotions.length > 0 && (
                <section className="bg-light-surface border border-light-outline-variant rounded-md p-6">
                  <div className="mb-4">
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      Featured campaigns &amp; product videos
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Verified storefront promotions, new arrivals, and product showcases
                    </p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-stretch">
                    {publishedPromotions.map((promo) => (
                      <article
                        key={promo.id}
                        className="border border-light-outline-variant rounded-md overflow-hidden bg-light-surface-container-low flex flex-col h-full"
                      >
                        <div className="h-44 border-b border-light-outline-variant bg-light-surface overflow-hidden">
                          {promo.mediaType === 'video' ? (
                            <video
                              src={promo.mediaUrl}
                              controls
                              playsInline
                              preload="metadata"
                              onPlay={() => api.trackPromotionEvent(promo.id, 'click').catch(() => {})}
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
                        <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                          <div>
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              {promo.postType}
                              {promo.categoryName ? ` · ${promo.categoryName}` : ''}
                              {promo.expiresAt ? ` · Valid through ${promo.expiresAt}` : ''}
                            </p>
                            <h3 className="font-title text-title-md text-light-on-surface mt-1">
                              {promo.productName}
                            </h3>
                            <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                              {promo.description}
                            </p>
                            <div className="flex flex-wrap items-center gap-3 mt-2 font-body text-body-sm tabular-nums">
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
                                  onClick={() => {
                                    handleCopyCode(promo.promoCode);
                                    api.trackPromotionEvent(promo.id, 'click').catch(() => {});
                                  }}
                                  className="font-mono text-light-primary hover:underline cursor-pointer"
                                >
                                  {copiedCode === promo.promoCode
                                    ? 'Copied!'
                                    : `Code: ${promo.promoCode}`}
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="pt-2 border-t border-light-outline-variant flex items-center justify-between gap-2">
                            <span className="font-body text-body-sm text-light-on-surface-variant truncate">
                              {promo.businessLocation || shop.location?.city || ''}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                api.trackPromotionEvent(promo.id, 'click').catch(() => {});
                                handlePrefillEnquiry(
                                  promo.linkedProductName || promo.productName,
                                  promo.linkedProductId || null
                                );
                              }}
                              className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                            >
                              Enquire
                            </button>
                          </div>
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              )}

              {/* Special Offers */}
              <section className="bg-light-surface border border-light-outline-variant rounded-md p-6">
                <h2 className="font-headline text-headline-md text-light-on-surface mb-4">
                  Active offers &amp; promotions
                </h2>
                {activeOffers.length === 0 ? (
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    No active coupon offers right now. Send a direct enquiry to ask about current
                    pricing or bundles.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {activeOffers.map((offer, index) => (
                      <div
                        key={offer.id}
                        className={`rounded-md p-4 flex flex-col justify-between gap-3 border ${
                          index === 0
                            ? 'border-light-secondary/30 bg-light-secondary-container/25'
                            : 'border-light-outline-variant bg-light-surface-container-low'
                        }`}
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="font-label text-label-sm text-light-secondary">
                              {offer.badgeText}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleCopyCode(offer.code)}
                              title="Click to copy promo code"
                              className="font-mono text-mono-sm text-light-primary hover:underline cursor-pointer"
                            >
                              {copiedCode === offer.code ? 'Copied!' : offer.code}
                            </button>
                          </div>
                          <h3 className="font-title text-title-md text-light-on-surface">
                            {offer.title}
                          </h3>
                          <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                            {offer.description}
                          </p>
                        </div>
                        <div className="pt-2 border-t border-light-outline-variant flex items-center justify-between gap-2">
                          <span className="font-body text-[11px] text-light-outline tabular-nums">
                            {offer.validUntilDate ? `Valid until ${offer.validUntilDate}` : 'Limited time offer'}
                          </span>
                          <ShareActions
                            compact
                            title={offer.title}
                            text={buildOfferShareText({ ...offer, shopName: shop.name, shopId: shop.id })}
                            url={buildShopShareUrl(shop.id)}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Products & Services Catalog */}
              <section className="bg-light-surface border border-light-outline-variant rounded-md p-6">
                <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
                  <div>
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      Products &amp; services
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Order in-stock items for Home Delivery or Shop Pickup, or send a direct enquiry
                    </p>
                  </div>
                  {cartNotice && (
                    <div
                      className={`px-3 py-2 rounded font-label text-label-sm flex items-center gap-3 ${
                        cartNotice.error
                          ? 'bg-light-error-container text-light-on-error-container'
                          : 'bg-success-container text-on-success-container'
                      }`}
                    >
                      <span>{cartNotice.msg}</span>
                      {!cartNotice.error && (
                        <button
                          type="button"
                          onClick={() => navigate('cart-checkout')}
                          className="underline cursor-pointer"
                        >
                          Open Cart →
                        </button>
                      )}
                    </div>
                  )}
                </div>

                <StorefrontBundlesStrip
                  shopId={shop.id}
                  onAddBundle={async (productIds, bundleName) => {
                    let added = 0;
                    for (const pid of productIds) {
                      const prod = shop.products.find((p) => p.id === pid);
                      if (!prod) continue;
                      const stockQty = typeof prod.stockQty === 'number' ? prod.stockQty : 0;
                      const unitPrice =
                        typeof prod.priceAmount === 'number' && Number.isFinite(prod.priceAmount)
                          ? prod.priceAmount
                          : Number(String(prod.price || '').replace(/[^0-9.]/g, '')) || 0;
                      if (stockQty <= 0 || unitPrice <= 0) continue;
                      try {
                        await addToCart(
                          {
                            productId: prod.id,
                            shopId: shop.id,
                            shopName: shop.name,
                            productName: prod.name,
                            brand: prod.brand,
                            unit: prod.unit,
                            imageUrl: prod.imageUrl,
                            unitPrice,
                            priceDisplay: prod.price || `₹${unitPrice}`,
                            availableStock: stockQty,
                            deliveryEnabled: shop.deliverySettings?.deliveryEnabled ?? true,
                            pickupEnabled: shop.deliverySettings?.pickupEnabled ?? true,
                            deliveryAvailable: shop.deliverySettings?.deliveryAvailable ?? true,
                            deliveryFee: shop.deliverySettings?.deliveryFee ?? 0,
                            minOrderAmount: shop.deliverySettings?.minOrderAmount ?? 0,
                            prepTimeMinutes: shop.deliverySettings?.prepTimeMinutes ?? 30,
                            deliveryRadiusKm: shop.deliverySettings?.deliveryRadiusKm ?? 5,
                          },
                          1
                        );
                        added++;
                      } catch {
                        // ignore items out of stock
                      }
                    }
                    setCartNotice({
                      msg:
                        added > 0
                          ? `Added ${added} item${added === 1 ? '' : 's'} from "${bundleName}" to cart.`
                          : `Items in "${bundleName}" are currently out of stock.`,
                      error: added === 0,
                    });
                  }}
                />

                {shop.products.length === 0 ? (
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    No catalog items listed yet. Use the enquiry form to ask about available
                    products or services.
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline-variant">
                    {shop.products.map((item) => {
                      const stockQty = typeof item.stockQty === 'number' ? item.stockQty : 0;
                      const isOut = stockQty <= 0 || item.availability === 'Out of stock';
                      const unitPrice =
                        typeof item.priceAmount === 'number' && Number.isFinite(item.priceAmount)
                          ? item.priceAmount
                          : Number(String(item.price || '').replace(/[^0-9.]/g, '')) || 0;
                      const qty = cartQuantities[item.id] || 1;
                      const ds = shop.deliverySettings;

                      const handleCartAction = async (goCheckout: boolean) => {
                        setCartNotice(null);
                        try {
                          await addToCart(
                            {
                              productId: item.id,
                              shopId: shop.id,
                              shopName: shop.name,
                              productName: item.name,
                              brand: item.brand,
                              unit: item.unit,
                              imageUrl: item.imageUrl,
                              unitPrice,
                              priceDisplay: item.price || `₹${unitPrice}`,
                              availableStock: stockQty,
                              deliveryEnabled: ds?.deliveryEnabled ?? true,
                              pickupEnabled: ds?.pickupEnabled ?? true,
                              deliveryAvailable: ds?.deliveryAvailable ?? true,
                              deliveryFee: ds?.deliveryFee ?? 0,
                              minOrderAmount: ds?.minOrderAmount ?? 0,
                              prepTimeMinutes: ds?.prepTimeMinutes ?? 30,
                              deliveryRadiusKm: ds?.deliveryRadiusKm ?? 5,
                              shopCity: shop.location?.city,
                              shopArea: shop.location?.area,
                              shopPinCode: shop.location?.pinCode,
                              shopLatitude: shop.location?.latitude ?? null,
                              shopLongitude: shop.location?.longitude ?? null,
                              pickupInstructions: ds?.pickupInstructions || '',
                            },
                            qty
                          );
                          if (goCheckout) {
                            navigate('cart-checkout');
                          } else {
                            setCartNotice({ msg: `Added ${qty} × "${item.name}" to cart.` });
                          }
                        } catch (err: any) {
                          setCartNotice({
                            msg: err?.message || 'Unable to add item to cart',
                            error: true,
                          });
                        }
                      };

                      return (
                        <div
                          key={item.id}
                          className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="flex items-center gap-3.5 min-w-0">
                            {item.imageUrl && (
                              <ResilientImage
                                src={item.imageUrl}
                                alt={item.name}
                                fallbackIcon="inventory_2"
                                className="w-16 h-16 rounded object-cover border border-light-outline-variant shrink-0"
                              />
                            )}
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="font-title text-title-md text-light-on-surface">
                                  {item.name}
                                </h3>
                                <span
                                  className={`font-label text-label-sm tabular-nums ${
                                    isOut ? 'text-light-error' : 'text-light-secondary'
                                  }`}
                                >
                                  {isOut
                                    ? 'Out of stock'
                                    : `${item.availability} · ${stockQty} available`}
                                </span>
                              </div>
                              {(item.brand || item.unit) && (
                                <p className="font-label text-label-sm text-light-on-surface-variant">
                                  {[item.brand, item.unit].filter(Boolean).join(' · ')}
                                </p>
                              )}
                              <p className="font-body text-body-md text-light-on-surface-variant">
                                {item.description}
                              </p>
                              {(() => {
                                const variants = getProductVariantsMap(shop.id)[item.id] || [];
                                if (variants.length === 0) return null;
                                return (
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                    {variants.map((v) => (
                                      <span
                                        key={v.id}
                                        className="px-2 py-0.5 rounded bg-light-surface-container border border-light-outline-variant font-label text-label-sm text-light-on-surface tabular-nums"
                                      >
                                        {v.label}: ₹{v.price}
                                      </span>
                                    ))}
                                  </div>
                                );
                              })()}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <span className="font-title text-title-md text-light-on-surface tabular-nums mr-1">
                              {unitPrice > 0 ? `₹${unitPrice}` : item.price}
                            </span>

                            {!isOut && unitPrice > 0 && (
                              <>
                                <div className="inline-flex items-center border border-light-outline-variant rounded">
                                  <button
                                    type="button"
                                    aria-label={`Decrease quantity for ${item.name}`}
                                    onClick={() =>
                                      setCartQuantities((prev) => ({
                                        ...prev,
                                        [item.id]: Math.max(1, (prev[item.id] || 1) - 1),
                                      }))
                                    }
                                    className="px-2 py-1 text-label-md cursor-pointer"
                                  >
                                    −
                                  </button>
                                  <span className="px-2.5 py-1 font-mono text-mono-sm tabular-nums">
                                    {qty}
                                  </span>
                                  <button
                                    type="button"
                                    aria-label={`Increase quantity for ${item.name}`}
                                    onClick={() =>
                                      setCartQuantities((prev) => ({
                                        ...prev,
                                        [item.id]: Math.min(stockQty, (prev[item.id] || 1) + 1),
                                      }))
                                    }
                                    className="px-2 py-1 text-label-md cursor-pointer"
                                  >
                                    +
                                  </button>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => handleCartAction(false)}
                                  className="px-3 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                                >
                                  Add to Cart
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleCartAction(true)}
                                  className="px-3 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm hover:opacity-95 cursor-pointer whitespace-nowrap"
                                >
                                  Buy Now
                                </button>
                              </>
                            )}

                            <SaveToListButton
                              userId={sessionUser?.id}
                              shopId={shop.id}
                              shopName={shop.name}
                              productId={item.id}
                              productName={item.name}
                              unitPrice={unitPrice}
                              imageUrl={item.imageUrl}
                            />

                            <button
                              type="button"
                              onClick={() => {
                                api.trackProductView(item.id).catch(() => {});
                                handlePrefillEnquiry(item.name, item.id);
                              }}
                              className="px-3 py-2 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low transition-colors duration-state-change cursor-pointer whitespace-nowrap"
                            >
                              Inquire
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </section>

              {/* Customer Reviews Section */}
              <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-headline-md text-light-on-surface">
                      Customer reviews
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {avgRating
                        ? `Average rating ${avgRating} out of 5 across ${publishedReviews.length} review${
                            publishedReviews.length === 1 ? '' : 's'
                          }`
                        : 'Share your local experience with neighbors'}
                    </p>
                  </div>
                </div>

                {sessionUser?.role === 'customer' ? (
                  existingOwnReview && !editingReviewId ? (
                    <div className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-title text-title-sm text-light-on-surface">
                          You have already reviewed {shop.name}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          Customers can publish one review per shop. You can update or delete your existing review below.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingReviewId(existingOwnReview.id);
                          setRevRating(existingOwnReview.rating);
                          setRevTitle(existingOwnReview.title);
                          setRevComment(existingOwnReview.comment);
                        }}
                        className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                      >
                        Edit your review
                      </button>
                    </div>
                  ) : (
                    <form
                      onSubmit={handleReviewSubmit}
                      className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low flex flex-col gap-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="font-title text-title-sm text-light-on-surface">
                          {editingReviewId ? 'Edit your review' : 'Write a customer review'}
                        </p>
                        <div className="flex items-center gap-1" role="group" aria-label="Star rating">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              onClick={() => setRevRating(star)}
                              aria-label={`${star} star${star === 1 ? '' : 's'}`}
                              className={`p-1 cursor-pointer ${
                                star <= revRating ? 'text-light-secondary' : 'text-light-outline'
                              }`}
                            >
                              <span
                                className={`material-symbols-outlined text-title-lg ${
                                  star <= revRating ? 'material-symbols-filled' : ''
                                }`}
                                aria-hidden="true"
                              >
                                star
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>

                      <input
                        type="text"
                        value={revTitle}
                        onChange={(e) => setRevTitle(e.target.value)}
                        placeholder="Review headline (optional)"
                        className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                      />
                      <textarea
                        rows={3}
                        required
                        minLength={5}
                        value={revComment}
                        onChange={(e) => setRevComment(e.target.value)}
                        placeholder={`Share what you liked about ${shop.name}...`}
                        className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none"
                      />

                      <div className="flex flex-wrap items-center gap-3">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer">
                          <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                            add_a_photo
                          </span>
                          <span>{draftReviewPhoto ? 'Change photo' : 'Add photo (optional)'}</span>
                          <input
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handleReviewPhotoSelect}
                            className="hidden"
                          />
                        </label>
                        {draftReviewPhoto ? (
                          <div className="inline-flex items-center gap-2">
                            <img
                              src={draftReviewPhoto}
                              alt="Review preview"
                              className="w-10 h-10 rounded object-cover border border-light-outline-variant"
                            />
                            <button
                              type="button"
                              onClick={() => setDraftReviewPhoto('')}
                              className="font-label text-label-sm text-light-error hover:underline cursor-pointer"
                            >
                              Remove
                            </button>
                          </div>
                        ) : (
                          <span className="font-body text-[11px] text-light-outline">
                            Saved locally on this device
                          </span>
                        )}
                      </div>

                      {reviewError && (
                        <p className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                          {reviewError}
                        </p>
                      )}
                      {reviewSuccess && (
                        <p className="px-3 py-2 rounded bg-success-container text-on-success-container font-label text-label-sm">
                          {reviewSuccess}
                        </p>
                      )}

                      <div className="flex items-center justify-end gap-2">
                        {editingReviewId && (
                          <button
                            type="button"
                            onClick={() => {
                              setEditingReviewId(null);
                              setRevRating(5);
                              setRevTitle('');
                              setRevComment('');
                              setDraftReviewPhoto('');
                            }}
                            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-md cursor-pointer"
                          >
                            Cancel edit
                          </button>
                        )}
                        <button
                          type="submit"
                          disabled={savingReview}
                          className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
                        >
                          {savingReview
                            ? 'Saving...'
                            : editingReviewId
                            ? 'Update review'
                            : 'Publish review'}
                        </button>
                      </div>
                    </form>
                  )
                ) : (
                  <div className="border border-dashed border-light-outline-variant rounded-md p-4 flex flex-wrap items-center justify-between gap-3">
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      {sessionUser
                        ? 'Reviews can be posted from customer accounts.'
                        : 'Sign in with a customer account to rate and review this shop.'}
                    </p>
                    {!sessionUser && (
                      <button
                        type="button"
                        onClick={() => navigate('customer-login')}
                        className="px-3.5 py-1.5 rounded border border-light-outline-variant font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                      >
                        Customer sign in
                      </button>
                    )}
                  </div>
                )}

                {reviewReportFeedback && (
                  <p className="px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface">
                    {reviewReportFeedback}
                  </p>
                )}

                {reviews.length === 0 ? (
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    No customer reviews yet for {shop.name}.
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline-variant">
                    {reviews.map((rev) => {
                      const isMine =
                        sessionUser?.role === 'customer' && rev.customerId === sessionUser.id;
                      const isReporting = reportingReviewId === rev.id;
                      return (
                        <article key={rev.id} className="py-4 flex flex-col gap-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-title text-title-sm text-light-on-surface">
                                {rev.customerName}
                              </span>
                              <span className="font-label text-label-sm text-light-secondary tabular-nums">
                                {'★'.repeat(rev.rating)}
                                {'☆'.repeat(5 - rev.rating)}
                              </span>
                              {rev.verifiedPurchase && (
                                <span className="inline-flex items-center gap-1 font-label text-label-sm text-light-secondary">
                                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                                    verified
                                  </span>
                                  <span>Verified Transaction</span>
                                </span>
                              )}
                              {rev.status !== 'Published' && (
                                <span className="font-label text-label-sm text-light-error">
                                  · {rev.status}
                                </span>
                              )}
                            </div>
                            <span className="font-body text-body-sm text-light-outline tabular-nums">
                              {new Date(rev.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          {rev.title && (
                            <h3 className="font-title text-title-sm text-light-on-surface">
                              {rev.title}
                            </h3>
                          )}
                          <p className="font-body text-body-md text-light-on-surface-variant">
                            {rev.comment}
                          </p>
                          {reviewPhotos[rev.id] && (
                            <div className="pt-1">
                              <img
                                src={reviewPhotos[rev.id]}
                                alt={`Customer photo for ${shop.name}`}
                                className="w-28 h-20 rounded-md object-cover border border-light-outline-variant"
                              />
                            </div>
                          )}
                          {rev.moderationNote && isMine && (
                            <p className="font-body text-body-sm text-light-error">
                              Moderator note: {rev.moderationNote}
                            </p>
                          )}
                          <div className="flex flex-wrap items-center gap-4 mt-1">
                            {rev.status === 'Published' && (
                              <button
                                type="button"
                                onClick={() => setHelpfulVotes(toggleReviewHelpfulVote(rev.id))}
                                className={`inline-flex items-center gap-1 font-label text-label-sm cursor-pointer ${
                                  helpfulVotes[rev.id]
                                    ? 'text-light-primary font-semibold'
                                    : 'text-light-on-surface-variant hover:text-light-primary'
                                }`}
                              >
                                <span
                                  className={`material-symbols-outlined text-body-md ${
                                    helpfulVotes[rev.id] ? 'material-symbols-filled' : ''
                                  }`}
                                  aria-hidden="true"
                                >
                                  thumb_up
                                </span>
                                <span>
                                  {helpfulVotes[rev.id] ? 'Helpful (1)' : 'Helpful'}
                                </span>
                              </button>
                            )}
                            {isMine && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingReviewId(rev.id);
                                    setRevRating(rev.rating);
                                    setRevTitle(rev.title);
                                    setRevComment(rev.comment);
                                    setDraftReviewPhoto(reviewPhotos[rev.id] || '');
                                  }}
                                  className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                                >
                                  Edit review
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteReview(rev.id)}
                                  className="font-label text-label-sm text-light-error hover:underline cursor-pointer"
                                >
                                  Delete
                                </button>
                              </>
                            )}
                            {!isMine && rev.status === 'Published' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setReportingReviewId(isReporting ? null : rev.id);
                                  setReviewReportFeedback(null);
                                }}
                                className="font-label text-label-sm text-light-on-surface-variant hover:text-light-error cursor-pointer"
                              >
                                {isReporting ? 'Cancel report' : 'Report review'}
                              </button>
                            )}
                          </div>

                          {isReporting && (
                            <form
                              onSubmit={(e) => handleReviewReportSubmit(e, rev.id)}
                              className="mt-2 p-3 rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-2.5"
                            >
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <select
                                  value={reviewReportReason}
                                  onChange={(e) => setReviewReportReason(e.target.value)}
                                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm"
                                >
                                  <option value="Spam or fake review">Spam or fake review</option>
                                  <option value="Abusive or inappropriate language">Abusive or inappropriate language</option>
                                  <option value="Irrelevant content">Irrelevant content</option>
                                </select>
                                {!sessionUser && (
                                  <input
                                    type="text"
                                    required
                                    value={reporterName}
                                    onChange={(e) => setReporterName(e.target.value)}
                                    placeholder="Your name *"
                                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm"
                                  />
                                )}
                              </div>
                              <textarea
                                rows={2}
                                required
                                minLength={5}
                                value={reviewReportDetails}
                                onChange={(e) => setReviewReportDetails(e.target.value)}
                                placeholder="Why should moderators review this rating?"
                                className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm"
                              />
                              <div className="flex justify-end gap-2">
                                <button
                                  type="submit"
                                  disabled={sendingReviewReport}
                                  className="px-3 py-1.5 rounded bg-light-error text-white font-label text-label-sm cursor-pointer disabled:opacity-60"
                                >
                                  {sendingReviewReport ? 'Sending...' : 'Submit report'}
                                </button>
                              </div>
                            </form>
                          )}
                        </article>
                      );
                    })}
                  </div>
                )}
              </section>
            </div>

            {/* Right Sidebar: Location, Contact, Enquiry & Report Form */}
            <aside className="lg:col-span-4 flex flex-col gap-6">
              <div className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-4">
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Location &amp; contact
                </h2>
                <div className="flex flex-col gap-3 font-body text-body-md text-light-on-surface">
                  <div className="flex items-start gap-3">
                    <span
                      className="material-symbols-outlined text-title-md text-light-primary mt-0.5"
                      aria-hidden="true"
                    >
                      location_on
                    </span>
                    <div className="flex flex-col gap-1">
                      <span>{formatShopAddress(shop) || 'Address details not listed'}</span>
                      {shop.location &&
                        [shop.location.area, shop.location.district, shop.location.state].some(
                          Boolean
                        ) && (
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            {[
                              shop.location.area ? `Locality: ${shop.location.area}` : '',
                              shop.location.district ? `District: ${shop.location.district}` : '',
                              shop.location.state ? `State: ${shop.location.state}` : '',
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        )}
                    </div>
                  </div>
                  {shop.mobileNumber && (
                    <div className="flex items-center gap-3">
                      <span
                        className="material-symbols-outlined text-title-md text-light-primary"
                        aria-hidden="true"
                      >
                        call
                      </span>
                      <a
                        href={`tel:${shop.mobileNumber}`}
                        className="tabular-nums text-light-primary hover:underline"
                      >
                        {shop.mobileNumber}
                      </a>
                    </div>
                  )}
                  {shop.email && (
                    <div className="flex items-center gap-3">
                      <span
                        className="material-symbols-outlined text-title-md text-light-primary"
                        aria-hidden="true"
                      >
                        mail
                      </span>
                      <span className="break-all">{shop.email}</span>
                    </div>
                  )}
                  {shop.website && /^https?:\/\//i.test(shop.website) && (
                    <div className="flex items-center gap-3">
                      <span
                        className="material-symbols-outlined text-title-md text-light-primary"
                        aria-hidden="true"
                      >
                        language
                      </span>
                      <a
                        href={shop.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-light-primary hover:underline break-all"
                      >
                        {shop.website}
                      </a>
                    </div>
                  )}
                  <div className="flex items-start gap-3">
                    <span
                      className="material-symbols-outlined text-title-md text-light-secondary mt-0.5"
                      aria-hidden="true"
                    >
                      schedule
                    </span>
                    <div>
                      <p className="font-medium text-light-secondary">
                        {shop.isOpenNow ? 'Open now' : 'Currently closed'}
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {shop.openingHours || 'Hours not listed'}
                      </p>
                    </div>
                  </div>
                  {mapsUrl && (
                    <a
                      href={mapsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-secondary hover:bg-light-surface-container-low"
                    >
                      <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                        directions
                      </span>
                      <span>Open in Google Maps</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Delivery & Pickup Options */}
              {shop.deliverySettings && (
                <div className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-3">
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Delivery &amp; pickup options
                  </h2>
                  <div className="flex flex-col gap-2 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    <p>
                      <strong className="text-light-on-surface">Home delivery:</strong>{' '}
                      {shop.deliverySettings.deliveryEnabled && shop.deliverySettings.deliveryAvailable
                        ? `Available within ${shop.deliverySettings.deliveryRadiusKm} km · Fee ₹${shop.deliverySettings.deliveryFee}`
                        : shop.deliverySettings.deliveryEnabled
                        ? 'Temporarily paused by store'
                        : 'Not offered'}
                    </p>
                    {shop.deliverySettings.minOrderAmount > 0 && (
                      <p>
                        <strong className="text-light-on-surface">Minimum delivery order:</strong> ₹
                        {shop.deliverySettings.minOrderAmount}
                      </p>
                    )}
                    <p>
                      <strong className="text-light-on-surface">Shop pickup:</strong>{' '}
                      {shop.deliverySettings.pickupEnabled ? 'Available at counter (₹0 fee)' : 'Unavailable'}
                    </p>
                    <p>
                      <strong className="text-light-on-surface">Estimated prep time:</strong>{' '}
                      {shop.deliverySettings.prepTimeMinutes} mins
                    </p>
                    {customerLocation.latitude !== null &&
                      customerLocation.longitude !== null &&
                      shop.location?.latitude !== null &&
                      shop.location?.latitude !== undefined &&
                      shop.location?.longitude !== null &&
                      shop.location?.longitude !== undefined && (
                        <p className="text-light-secondary font-medium">
                          Distance from your active GPS:{' '}
                          {(
                            6371 *
                            2 *
                            Math.atan2(
                              Math.sqrt(
                                Math.sin(
                                  ((shop.location.latitude - customerLocation.latitude) * Math.PI) /
                                    360
                                ) **
                                  2 +
                                  Math.cos((customerLocation.latitude * Math.PI) / 180) *
                                    Math.cos((shop.location.latitude * Math.PI) / 180) *
                                    Math.sin(
                                      ((shop.location.longitude - customerLocation.longitude) *
                                        Math.PI) /
                                        360
                                    ) **
                                      2
                              ),
                              Math.sqrt(
                                1 -
                                  (Math.sin(
                                    ((shop.location.latitude - customerLocation.latitude) *
                                      Math.PI) /
                                      360
                                  ) **
                                    2 +
                                    Math.cos((customerLocation.latitude * Math.PI) / 180) *
                                      Math.cos((shop.location.latitude * Math.PI) / 180) *
                                      Math.sin(
                                        ((shop.location.longitude - customerLocation.longitude) *
                                          Math.PI) /
                                          360
                                      ) **
                                        2)
                              )
                            )
                          ).toFixed(2)}{' '}
                          km
                        </p>
                      )}
                    {shop.deliverySettings.pickupInstructions && (
                      <p className="p-2.5 rounded bg-light-surface-container-low border border-light-outline-variant">
                        <strong>Pickup instructions:</strong>{' '}
                        {shop.deliverySettings.pickupInstructions}
                      </p>
                    )}
                  </div>
                </div>
              )}

              {/* Direct Enquiry Form */}
              <div
                id="enquiry"
                ref={enquiryCardRef}
                className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden"
              >
                <form onSubmit={handleEnquirySubmit} className="p-6 flex flex-col gap-4">
                  <div>
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      Message this shop
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Ask about product availability, prices, or request details—sent privately to
                      the shop owner&apos;s inbox.
                    </p>
                  </div>

                  {enquiryProduct && (
                    <div className="px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant flex items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-light-primary truncate">
                        Enquiring about: {enquiryProduct.name}
                      </span>
                      <button
                        type="button"
                        onClick={() => setEnquiryProduct(null)}
                        className="font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  )}

                  <div className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      Enquiry topic
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {[
                        'Product availability',
                        'Price quote',
                        'Additional product info',
                        'General storefront enquiry',
                      ].map((preset) => {
                        const active = enquiryTopic === preset;
                        return (
                          <button
                            key={preset}
                            type="button"
                            onClick={() => {
                              setEnquiryTopic(preset);
                              if (!enquiryMessage.trim()) {
                                setEnquiryMessage(
                                  `Hi ${shop.name}, I would like to ask about ${preset.toLowerCase()}.`
                                );
                              }
                            }}
                            className={`px-2.5 py-1 rounded border font-label text-label-sm transition-colors cursor-pointer ${
                              active
                                ? 'bg-light-primary text-light-on-primary border-light-primary'
                                : 'bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant hover:border-light-primary'
                            }`}
                          >
                            {preset}
                          </button>
                        );
                      })}
                    </div>
                    <input
                      type="text"
                      value={enquiryTopic}
                      onChange={(e) => setEnquiryTopic(e.target.value)}
                      placeholder={`Or enter product / service name`}
                      className="w-full rounded border border-light-outline-variant bg-light-surface px-3.5 py-2 font-body text-body-sm text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    />
                  </div>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      Your name
                    </span>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full rounded border border-light-outline-variant bg-light-surface px-3.5 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      Phone or email
                    </span>
                    <input
                      type="text"
                      required
                      value={customerContact}
                      onChange={(e) => setCustomerContact(e.target.value)}
                      placeholder="you@example.com or +91 ..."
                      className="w-full rounded border border-light-outline-variant bg-light-surface px-3.5 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    />
                  </label>

                  <label className="flex flex-col gap-1.5">
                    <span className="font-label text-label-md text-light-on-surface">
                      Enquiry details
                    </span>
                    <textarea
                      ref={msgTextareaRef}
                      rows={4}
                      required
                      value={enquiryMessage}
                      onChange={(e) => setEnquiryMessage(e.target.value)}
                      placeholder={`Hi ${shop.name}, I'd like to ask about...`}
                      className="w-full rounded border border-light-outline-variant bg-light-surface px-3.5 py-2 font-body text-body-md text-light-on-surface focus:border-light-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-light-primary"
                    />
                  </label>

                  <p className="font-body text-body-sm text-light-on-surface-variant flex items-start gap-1.5">
                    <span className="material-symbols-outlined text-title-sm text-light-secondary shrink-0 mt-0.5" aria-hidden="true">
                      lock
                    </span>
                    <span>
                      Your phone or email is protected and shared privately only with the verified
                      owner of {shop.name}.
                    </span>
                  </p>

                  {enquiryError && (
                    <p className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                      {enquiryError}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={sendingEnquiry}
                    className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 transition-colors duration-state-change cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      send
                    </span>
                    <span>{sendingEnquiry ? 'Sending...' : 'Send direct enquiry'}</span>
                  </button>

                  {enquirySubmitted && (
                    <div className="px-3 py-2.5 rounded bg-success-container text-on-success-container font-label text-label-md flex flex-col gap-1">
                      <span>Enquiry saved and sent to {shop.name}.</span>
                      {sessionUser?.role === 'customer' && (
                        <button
                          type="button"
                          onClick={() => navigate('customer-profile')}
                          className="text-left underline font-label text-label-sm cursor-pointer"
                        >
                          Track status &amp; vendor replies in your profile →
                        </button>
                      )}
                    </div>
                  )}
                </form>
              </div>

              {/* Report Listing / Complaint */}
              <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setReportOpen((v) => !v);
                    setReportSubmitted(false);
                    setReportError(null);
                  }}
                  className="flex items-center justify-between gap-2 text-left font-label text-label-md text-light-on-surface-variant hover:text-light-error cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      flag
                    </span>
                    <span>Report an issue or listing error</span>
                  </span>
                  <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                    {reportOpen ? 'expand_less' : 'expand_more'}
                  </span>
                </button>

                {reportOpen && (
                  <form onSubmit={handleReportSubmit} className="flex flex-col gap-3 pt-2 border-t border-light-outline-variant">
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
                    <select
                      value={reportReason}
                      onChange={(e) => setReportReason(e.target.value)}
                      className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                    >
                      <option value="Incorrect shop information">Incorrect shop information</option>
                      <option value="Closed permanently">Closed permanently</option>
                      <option value="Spam or misleading offer">Spam or misleading offer</option>
                      <option value="Customer complaint">Customer complaint</option>
                    </select>
                    <textarea
                      rows={3}
                      required
                      minLength={5}
                      value={reportDetails}
                      onChange={(e) => setReportDetails(e.target.value)}
                      placeholder="Describe the issue for the platform moderator..."
                      className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                    />
                    {reportError && (
                      <p className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                        {reportError}
                      </p>
                    )}
                    {reportSubmitted && (
                      <p className="px-3 py-2 rounded bg-success-container text-on-success-container font-label text-label-sm">
                        Report sent to administrators for review.
                      </p>
                    )}
                    <button
                      type="submit"
                      disabled={sendingReport}
                      className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-error hover:bg-light-error-container/40 cursor-pointer"
                    >
                      {sendingReport ? 'Submitting...' : 'Submit report'}
                    </button>
                  </form>
                )}
              </div>
            </aside>
          </div>
        </div>
      </main>

      {/* Sticky Quick Action Bar (Mobile & Tablet) */}
      <div className="sticky bottom-0 z-30 lg:hidden bg-light-surface border-t border-light-outline-variant px-3 py-2.5 shadow-md">
        <div className="max-w-7xl mx-auto flex items-center justify-around gap-2">
          {shop.mobileNumber && (
            <a
              href={`tel:${shop.mobileNumber}`}
              className="flex-1 inline-flex flex-col items-center justify-center gap-0.5 py-1 rounded text-light-primary hover:bg-light-surface-container-low font-label text-[11px]"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                call
              </span>
              <span>Call</span>
            </a>
          )}
          {whatsappUrl && (
            <a
              href={whatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex flex-col items-center justify-center gap-0.5 py-1 rounded text-light-secondary hover:bg-light-surface-container-low font-label text-[11px]"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                chat
              </span>
              <span>WhatsApp</span>
            </a>
          )}
          {mapsUrl && (
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 inline-flex flex-col items-center justify-center gap-0.5 py-1 rounded text-light-on-surface hover:bg-light-surface-container-low font-label text-[11px]"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                directions
              </span>
              <span>Directions</span>
            </a>
          )}
          <button
            type="button"
            onClick={() => {
              enquiryCardRef.current?.scrollIntoView({ behavior: 'smooth' });
              setTimeout(() => msgTextareaRef.current?.focus(), 200);
            }}
            className="flex-1 inline-flex flex-col items-center justify-center gap-0.5 py-1 rounded bg-light-primary text-light-on-primary font-label text-[11px] cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              send
            </span>
            <span>Enquire</span>
          </button>
        </div>
      </div>

      {/* Storefront Gallery Lightbox Modal */}
      {lightboxIndex !== null && orderedGallery[lightboxIndex] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Storefront photo lightbox"
          className="fixed inset-0 z-50 bg-black/90 flex flex-col items-center justify-center p-4"
          onClick={() => setLightboxIndex(null)}
        >
          <div
            className="w-full max-w-4xl flex flex-col items-center gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex items-center justify-between text-white">
              <span className="font-label text-label-md tabular-nums">
                {lightboxIndex + 1} / {orderedGallery.length} · {shop.name}
              </span>
              <button
                type="button"
                aria-label="Close gallery"
                onClick={() => setLightboxIndex(null)}
                className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <div className="relative w-full flex items-center justify-center">
              {orderedGallery.length > 1 && (
                <button
                  type="button"
                  aria-label="Previous photo"
                  onClick={() =>
                    setLightboxIndex((lightboxIndex - 1 + orderedGallery.length) % orderedGallery.length)
                  }
                  className="absolute left-2 z-10 p-2 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    chevron_left
                  </span>
                </button>
              )}
              <img
                src={orderedGallery[lightboxIndex].imageUrl}
                alt={orderedGallery[lightboxIndex].caption}
                className="max-h-[75vh] w-auto max-w-full rounded-md object-contain"
              />
              {orderedGallery.length > 1 && (
                <button
                  type="button"
                  aria-label="Next photo"
                  onClick={() => setLightboxIndex((lightboxIndex + 1) % orderedGallery.length)}
                  className="absolute right-2 z-10 p-2 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                >
                  <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
                    chevron_right
                  </span>
                </button>
              )}
            </div>
            <p className="font-body text-body-sm text-white/80 text-center">
              {orderedGallery[lightboxIndex].caption}
            </p>
          </div>
        </div>
      )}
    </PublicLayout>
  );
};
