import React, { useMemo, useState } from 'react';
import { ResilientImage } from '../components/ResilientImage';
import { VendorSidebarLayout } from '../components/VendorSidebarLayout';
import { useApp } from '../context/AppContext';
import { useVendor } from '../context/VendorContext';
import { api } from '../services/api';
import type {
  PromotionalMediaType,
  PromotionalPost,
  PromotionalPostStatus,
  PromotionalPostType,
} from '../types';
import { downloadCsvFile, getOfferExpiryMeta } from '../utils/discovery';
import { formatShopAddress } from '../utils/maps';

const POST_TYPES: PromotionalPostType[] = [
  'Offer',
  'Discount Campaign',
  'New Arrival',
  'Product Video',
];

const STATUS_TABS: ('all' | PromotionalPostStatus)[] = [
  'all',
  'Draft',
  'Pending Moderation',
  'Published',
  'Expired',
  'Rejected',
];

export const VendorPromotionsPage: React.FC = () => {
  const { categories, navigate, refreshPublicData } = useApp();
  const { activeShop, canManageActiveShop, vendorPromotions, reloadVendorData } = useVendor();

  const [statusFilter, setStatusFilter] = useState<'all' | PromotionalPostStatus>('all');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'image' | 'video'>('all');
  const [perfFilter, setPerfFilter] = useState<'all' | 'engaging' | 'needs-boost'>('all');
  const [sortBy, setSortBy] = useState<'newest' | 'views' | 'clicks' | 'ctr'>('newest');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | undefined>(undefined);

  const [postType, setPostType] = useState<PromotionalPostType>('Offer');
  const [mediaType, setMediaType] = useState<PromotionalMediaType>('image');
  const [mediaUrl, setMediaUrl] = useState('');
  const [productName, setProductName] = useState('');
  const [description, setDescription] = useState('');
  const [price, setPrice] = useState('');
  const [discountText, setDiscountText] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [expiresAt, setExpiresAt] = useState(() => {
    const d = new Date(Date.now() + 14 * 86400 * 1000);
    return d.toISOString().slice(0, 10);
  });
  const [categoryId, setCategoryId] = useState('');
  const [businessLocation, setBusinessLocation] = useState('');
  const [linkedProductId, setLinkedProductId] = useState('');
  const [linkedProductName, setLinkedProductName] = useState('');
  const [copyrightConfirmed, setCopyrightConfirmed] = useState(false);

  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const shopPromotions = useMemo(() => {
    if (!activeShop) return [];
    let scoped = vendorPromotions.filter((p) => p.shopId === activeShop.id);
    if (statusFilter !== 'all') scoped = scoped.filter((p) => p.status === statusFilter);
    if (mediaFilter !== 'all') scoped = scoped.filter((p) => p.mediaType === mediaFilter);
    if (perfFilter === 'engaging') scoped = scoped.filter((p) => (p.clicksCount || 0) > 0);
    if (perfFilter === 'needs-boost') scoped = scoped.filter((p) => (p.clicksCount || 0) === 0);
    const getCtr = (p: PromotionalPost) =>
      p.viewsCount > 0 ? (p.clicksCount || 0) / p.viewsCount : 0;
    return [...scoped].sort((a, b) => {
      if (sortBy === 'views') return (b.viewsCount || 0) - (a.viewsCount || 0);
      if (sortBy === 'clicks') return (b.clicksCount || 0) - (a.clicksCount || 0);
      if (sortBy === 'ctr') return getCtr(b) - getCtr(a);
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [activeShop, vendorPromotions, statusFilter, mediaFilter, perfFilter, sortBy]);

  const handleExportPromosCsv = () => {
    if (!activeShop || shopPromotions.length === 0) return;
    downloadCsvFile(`${activeShop.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-promotions.csv`, [
      ['Title', 'Type', 'Media', 'Status', 'Price', 'Discount', 'Promo Code', 'Expires', 'Views', 'Clicks', 'CTR %'],
      ...shopPromotions.map((p) => [
        p.productName,
        p.postType,
        p.mediaType,
        p.status,
        p.price,
        p.discountText,
        p.promoCode,
        p.expiresAt,
        p.viewsCount,
        p.clicksCount,
        p.viewsCount > 0 ? ((p.clicksCount / p.viewsCount) * 100).toFixed(1) : '0.0',
      ]),
    ]);
  };

  const openModal = (promo?: PromotionalPost) => {
    if (!activeShop) return;
    setError(null);
    if (promo) {
      setEditingId(promo.id);
      setPostType(promo.postType);
      setMediaType(promo.mediaType);
      setMediaUrl(promo.mediaUrl);
      setProductName(promo.productName);
      setDescription(promo.description);
      setPrice(promo.price);
      setDiscountText(promo.discountText);
      setPromoCode(promo.promoCode);
      setExpiresAt(promo.expiresAt || new Date(Date.now() + 14 * 86400 * 1000).toISOString().slice(0, 10));
      setCategoryId(promo.categoryId || activeShop.categoryId);
      setBusinessLocation(promo.businessLocation || formatShopAddress(activeShop));
      setLinkedProductId(promo.linkedProductId || '');
      setLinkedProductName(promo.linkedProductName || '');
      setCopyrightConfirmed(Boolean(promo.copyrightConfirmed));
    } else {
      setEditingId(undefined);
      setPostType('Offer');
      setMediaType('image');
      setMediaUrl('');
      setProductName('');
      setDescription('');
      setPrice('');
      setDiscountText('');
      setPromoCode('');
      setExpiresAt(new Date(Date.now() + 14 * 86400 * 1000).toISOString().slice(0, 10));
      setCategoryId(activeShop.categoryId);
      setBusinessLocation(formatShopAddress(activeShop));
      setLinkedProductId('');
      setLinkedProductName('');
      setCopyrightConfirmed(false);
    }
    setModalOpen(true);
  };

  const handleUploadMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingMedia(true);
    setError(null);
    try {
      const res = await api.uploadMedia(file);
      setMediaUrl(res.mediaUrl);
      setMediaType(res.mediaType);
      if (res.mediaType === 'video' && postType === 'Offer') {
        setPostType('Product Video');
      }
    } catch (err: any) {
      setError(err?.message || 'Media upload failed (images up to 5MB, videos MP4/WebM/MOV up to 25MB).');
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const handleSavePost = async (submitForModeration: boolean) => {
    if (!activeShop) return;
    if (!productName.trim() || !description.trim() || !mediaUrl.trim() || !expiresAt) {
      setError('Product name, description, uploaded image/video media, and expiry date are required.');
      return;
    }
    if (mediaType === 'video' && !copyrightConfirmed) {
      setError('Please confirm video originality and copyright authorization before saving or submitting.');
      return;
    }
    setSaving(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const selectedCat = categories.find((c) => c.id === categoryId);
      await api.saveVendorPromotion(activeShop.id, {
        id: editingId,
        postType,
        mediaType,
        mediaUrl: mediaUrl.trim(),
        productName: productName.trim(),
        description: description.trim(),
        price: price.trim(),
        discountText: discountText.trim(),
        promoCode: promoCode.trim().toUpperCase(),
        expiresAt,
        businessLocation: businessLocation.trim(),
        categoryId: categoryId || activeShop.categoryId,
        categoryName: selectedCat?.name || activeShop.categoryName,
        linkedProductId: linkedProductId || null,
        linkedProductName: linkedProductName.trim(),
        copyrightConfirmed: mediaType === 'video' ? copyrightConfirmed : true,
        submitForModeration,
      });
      setModalOpen(false);
      setSuccessMsg(
        submitForModeration
          ? `"${productName.trim()}" submitted for administrator moderation.`
          : `"${productName.trim()}" saved as draft.`
      );
      await Promise.all([reloadVendorData(), refreshPublicData()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to save promotional post');
    } finally {
      setSaving(false);
    }
  };

  const handleQuickTransition = async (
    promo: PromotionalPost,
    mode: 'submit' | 'draft'
  ) => {
    if (!activeShop) return;
    setError(null);
    setSuccessMsg(null);
    try {
      await api.saveVendorPromotion(activeShop.id, {
        id: promo.id,
        postType: promo.postType,
        mediaType: promo.mediaType,
        mediaUrl: promo.mediaUrl,
        productName: promo.productName,
        description: promo.description,
        price: promo.price,
        discountText: promo.discountText,
        promoCode: promo.promoCode,
        expiresAt: promo.expiresAt,
        businessLocation: promo.businessLocation,
        categoryId: promo.categoryId,
        categoryName: promo.categoryName,
        linkedProductId: promo.linkedProductId || null,
        linkedProductName: promo.linkedProductName || '',
        copyrightConfirmed: promo.copyrightConfirmed ?? true,
        submitForModeration: mode === 'submit',
        revertToDraft: mode === 'draft',
      });
      setSuccessMsg(
        mode === 'submit'
          ? `"${promo.productName}" submitted for moderation.`
          : `"${promo.productName}" moved back to Draft.`
      );
      await Promise.all([reloadVendorData(), refreshPublicData()]);
    } catch (err: any) {
      setError(err?.message || 'Could not update promotion status');
    }
  };

  const handleDelete = async (promoId: string) => {
    if (!activeShop) return;
    setError(null);
    try {
      await api.deleteVendorPromotion(activeShop.id, promoId);
      setSuccessMsg('Promotional post deleted.');
      await Promise.all([reloadVendorData(), refreshPublicData()]);
    } catch (err: any) {
      setError(err?.message || 'Could not delete promotion');
    }
  };

  return (
    <VendorSidebarLayout
      activeSection="vendor-promotions"
      headerTitle="Promotion Studio"
      headerRight={
        activeShop ? (
          <button
            type="button"
            disabled={!canManageActiveShop}
            onClick={() => openModal()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              campaign
            </span>
            <span>Create Promotional Post</span>
          </button>
        ) : undefined
      }
    >
      {activeShop && (
        <main className="flex-1 p-6 max-w-6xl w-full mx-auto flex flex-col gap-6">
          {!canManageActiveShop && (
            <div className="p-4 rounded-md border border-light-outline-variant bg-light-surface flex flex-wrap items-center justify-between gap-3">
              <p className="font-body text-body-sm text-light-on-surface">
                Publishing offers, new arrivals, discount campaigns, and product videos unlocks once
                this listing is <strong>Active</strong> and ownership is{' '}
                <strong>Verified</strong>.
              </p>
              {activeShop.ownershipStatus !== 'Verified' && (
                <button
                  type="button"
                  onClick={() => navigate('vendor-claim')}
                  className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                >
                  Complete Ownership Verification
                </button>
              )}
            </div>
          )}

          {error && !modalOpen && (
            <div className="px-4 py-2.5 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {error}
            </div>
          )}
          {successMsg && (
            <div className="px-4 py-2.5 rounded bg-success-container text-on-success-container font-label text-label-md">
              {successMsg}
            </div>
          )}

          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1 p-1 bg-light-surface border border-light-outline-variant rounded">
                {STATUS_TABS.map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setStatusFilter(tab)}
                    className={`px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap ${
                      statusFilter === tab
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {tab === 'all' ? 'All Posts' : tab}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  disabled={shopPromotions.length === 0}
                  onClick={handleExportPromosCsv}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:border-light-primary disabled:opacity-45 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    download
                  </span>
                  <span>Export CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('vendor-analytics')}
                  className="font-label text-label-md text-light-primary hover:underline cursor-pointer"
                >
                  View Promotion Analytics
                </button>
              </div>
            </div>

            {/* Performance & Media Filters */}
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                aria-label="Filter by media type"
                value={mediaFilter}
                onChange={(e) => setMediaFilter(e.target.value as 'all' | 'image' | 'video')}
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm"
              >
                <option value="all">All media</option>
                <option value="image">Photos only</option>
                <option value="video">Short videos only</option>
              </select>
              <select
                aria-label="Filter by performance"
                value={perfFilter}
                onChange={(e) =>
                  setPerfFilter(e.target.value as 'all' | 'engaging' | 'needs-boost')
                }
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm"
              >
                <option value="all">All performance</option>
                <option value="engaging">Getting clicks (&gt;0)</option>
                <option value="needs-boost">Needs boost (0 clicks)</option>
              </select>
              <select
                aria-label="Sort promotions"
                value={sortBy}
                onChange={(e) =>
                  setSortBy(e.target.value as 'newest' | 'views' | 'clicks' | 'ctr')
                }
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm"
              >
                <option value="newest">Sort: Newest</option>
                <option value="views">Sort: Most viewed</option>
                <option value="clicks">Sort: Most clicked</option>
                <option value="ctr">Sort: Highest CTR %</option>
              </select>
            </div>
          </div>

          {shopPromotions.length === 0 ? (
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-10 text-center flex flex-col items-center gap-3">
              <span className="material-symbols-outlined text-4xl text-light-outline" aria-hidden="true">
                movie_edit
              </span>
              <p className="font-body text-body-md text-light-on-surface-variant max-w-lg">
                Create promotional posts with product photos or short product videos, discount
                campaigns, new arrivals, and expiration dates. Approved posts appear live on your
                NearNest storefront.
              </p>
              <button
                type="button"
                disabled={!canManageActiveShop}
                onClick={() => openModal()}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                Create your first promotional post
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 items-stretch">
              {shopPromotions.map((promo) => {
                const statusColor =
                  promo.status === 'Published'
                    ? 'text-light-secondary'
                    : promo.status === 'Rejected' || promo.status === 'Expired'
                    ? 'text-light-error'
                    : 'text-light-primary';
                return (
                  <article
                    key={promo.id}
                    className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col h-full"
                  >
                    <div className="h-44 bg-light-surface-container-low border-b border-light-outline-variant overflow-hidden">
                      {promo.mediaType === 'video' ? (
                        <video
                          src={promo.mediaUrl}
                          controls
                          playsInline
                          preload="metadata"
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

                    <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                      <div className="flex flex-col gap-1.5">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-body text-body-sm text-light-on-surface-variant">
                            {promo.postType} · {promo.mediaType === 'video' ? 'Video' : 'Photo'}
                          </span>
                          <span className={`font-label text-label-sm ${statusColor}`}>
                            {promo.status}
                          </span>
                        </div>

                        <h2 className="font-title text-title-md text-light-on-surface">
                          {promo.productName}
                        </h2>
                        <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2">
                          {promo.description}
                        </p>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1 font-body text-body-sm text-light-on-surface tabular-nums">
                          {promo.price && <strong>{promo.price}</strong>}
                          {promo.discountText && (
                            <span className="text-light-secondary font-medium">
                              {promo.discountText}
                            </span>
                          )}
                          {promo.promoCode && (
                            <span className="font-mono text-light-primary">{promo.promoCode}</span>
                          )}
                        </div>

                        <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          Expires {promo.expiresAt} · {promo.viewsCount} views · {promo.clicksCount}{' '}
                          clicks ·{' '}
                          <span className="font-semibold text-light-primary">
                            {promo.viewsCount > 0
                              ? `${((promo.clicksCount / promo.viewsCount) * 100).toFixed(1)}% CTR`
                              : '0.0% CTR'}
                          </span>
                        </p>

                        {promo.linkedProductName && (
                          <p className="font-label text-label-sm text-light-primary">
                            Linked product: {promo.linkedProductName}
                          </p>
                        )}

                        {promo.moderationNote && (
                          <p className="font-body text-body-sm text-light-error mt-1">
                            Moderator note: {promo.moderationNote}
                          </p>
                        )}
                      </div>

                      <footer className="pt-3 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-3">
                          <button
                            type="button"
                            disabled={!canManageActiveShop}
                            onClick={() => openModal(promo)}
                            className="font-label text-label-sm text-light-primary hover:underline disabled:opacity-45 cursor-pointer"
                          >
                            Edit
                          </button>
                          {(promo.status === 'Draft' || promo.status === 'Rejected') && (
                            <button
                              type="button"
                              disabled={!canManageActiveShop}
                              onClick={() => handleQuickTransition(promo, 'submit')}
                              className="font-label text-label-sm text-light-secondary hover:underline disabled:opacity-45 cursor-pointer"
                            >
                              Submit for moderation
                            </button>
                          )}
                          {(promo.status === 'Pending Moderation' || promo.status === 'Published') && (
                            <button
                              type="button"
                              disabled={!canManageActiveShop}
                              onClick={() => handleQuickTransition(promo, 'draft')}
                              className="font-label text-label-sm text-light-on-surface-variant hover:underline disabled:opacity-45 cursor-pointer"
                            >
                              Revert to draft
                            </button>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={!canManageActiveShop}
                          onClick={() => handleDelete(promo.id)}
                          className="font-label text-label-sm text-light-error hover:underline disabled:opacity-45 cursor-pointer"
                        >
                          Delete
                        </button>
                      </footer>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      )}

      {/* Create / Edit Promotional Post Modal */}
      {modalOpen && activeShop && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-2xl bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-light-outline-variant mb-4">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {editingId ? 'Edit Promotional Post' : 'Create Promotional Post'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close promotion editor"
                className="p-1 text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <div className="flex flex-col gap-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Campaign / Post Type *
                  </span>
                  <select
                    value={postType}
                    onChange={(e) => setPostType(e.target.value as PromotionalPostType)}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  >
                    {POST_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Relevant Category *
                  </span>
                  <select
                    value={categoryId}
                    onChange={(e) => setCategoryId(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              {/* Product Image or Short Video Upload */}
              <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-md text-light-on-surface">
                    Product Image or Short Product Video *
                  </span>
                  <div className="flex items-center gap-2 font-label text-label-sm">
                    <button
                      type="button"
                      onClick={() => setMediaType('image')}
                      className={`px-2.5 py-1 rounded border cursor-pointer ${
                        mediaType === 'image'
                          ? 'bg-light-primary text-light-on-primary border-light-primary'
                          : 'bg-light-surface border-light-outline-variant'
                      }`}
                    >
                      Image
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediaType('video')}
                      className={`px-2.5 py-1 rounded border cursor-pointer ${
                        mediaType === 'video'
                          ? 'bg-light-primary text-light-on-primary border-light-primary'
                          : 'bg-light-surface border-light-outline-variant'
                      }`}
                    >
                      Short Video
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-primary cursor-pointer">
                    <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                      upload_file
                    </span>
                    <span>
                      {uploadingMedia ? 'Uploading media...' : 'Upload Image or MP4/WebM Video'}
                    </span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                      disabled={uploadingMedia}
                      onChange={handleUploadMedia}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="url"
                    value={mediaUrl}
                    onChange={(e) => setMediaUrl(e.target.value)}
                    placeholder="Or paste media URL (https://... or /uploads/...)"
                    className="flex-1 min-w-[220px] rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </div>

                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Images: JPG, PNG, WebP up to 5MB · Short Videos: MP4, WebM, MOV up to 25MB (9:16 vertical recommended)
                </p>

                {mediaUrl && (
                  <div className="h-44 rounded border border-light-outline-variant overflow-hidden bg-light-surface">
                    {mediaType === 'video' ? (
                      <video
                        src={mediaUrl}
                        controls
                        playsInline
                        preload="metadata"
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : (
                      <ResilientImage
                        src={mediaUrl}
                        alt={productName || 'Promotion preview'}
                        className="w-full h-full object-contain"
                      />
                    )}
                  </div>
                )}

                {mediaType === 'video' && (
                  <label className="flex items-start gap-2 pt-1 font-body text-body-sm text-light-on-surface cursor-pointer">
                    <input
                      type="checkbox"
                      checked={copyrightConfirmed}
                      onChange={(e) => setCopyrightConfirmed(e.target.checked)}
                      className="mt-1 cursor-pointer"
                    />
                    <span>
                      I confirm this video is original or authorized for commercial promotion and
                      complies with copyright &amp; NearNest guidelines.
                    </span>
                  </label>
                )}
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  Link Storefront Product (optional)
                </span>
                <select
                  value={linkedProductId}
                  onChange={(e) => {
                    const pid = e.target.value;
                    setLinkedProductId(pid);
                    const matched = activeShop.products.find((p) => p.id === pid);
                    setLinkedProductName(matched ? matched.name : '');
                    if (matched && !productName.trim()) {
                      setProductName(matched.name);
                    }
                    if (matched && !price.trim()) {
                      setPrice(matched.price);
                    }
                  }}
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                >
                  <option value="">No linked catalog product</option>
                  {activeShop.products.map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.name} ({prod.price})
                    </option>
                  ))}
                </select>
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  Product / Campaign Name *
                </span>
                <input
                  type="text"
                  required
                  value={productName}
                  onChange={(e) => setProductName(e.target.value)}
                  placeholder="e.g. Handwoven Silk Kurta Festive Drop"
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                />
              </label>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  Description *
                </span>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Highlight product features, offer terms, or in-store stock availability..."
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">Price</span>
                  <input
                    type="text"
                    value={price}
                    onChange={(e) => setPrice(e.target.value)}
                    placeholder="e.g. ₹1,299"
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Discount (optional)
                  </span>
                  <input
                    type="text"
                    value={discountText}
                    onChange={(e) => setDiscountText(e.target.value)}
                    placeholder="e.g. 20% OFF"
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Offer Expiry Date *
                  </span>
                  <input
                    type="date"
                    required
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Promo Code (optional)
                  </span>
                  <input
                    type="text"
                    value={promoCode}
                    onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
                    placeholder="e.g. LOCAL20"
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-mono text-body-sm uppercase"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Business Location
                  </span>
                  <input
                    type="text"
                    value={businessLocation}
                    onChange={(e) => setBusinessLocation(e.target.value)}
                    placeholder="Address, neighborhood, city"
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>
              </div>

              {/* Live Customer Feed Preview Card */}
              <div className="p-4 rounded-md border border-dashed border-light-primary/50 bg-light-surface-container-low flex flex-col gap-2.5">
                <p className="font-label text-label-sm text-light-primary flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    visibility
                  </span>
                  <span>Live customer feed preview</span>
                </p>
                <div className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden max-w-sm">
                  <div className="h-36 bg-light-surface-container overflow-hidden">
                    {mediaUrl ? (
                      mediaType === 'video' ? (
                        <video
                          src={mediaUrl}
                          muted
                          playsInline
                          className="w-full h-full object-cover bg-black"
                        />
                      ) : (
                        <ResilientImage
                          src={mediaUrl}
                          alt={productName || 'Preview'}
                          className="w-full h-full object-cover"
                        />
                      )
                    ) : (
                      <div className="w-full h-full flex items-center justify-center font-body text-body-sm text-light-outline">
                        Upload photo or video to preview
                      </div>
                    )}
                  </div>
                  <div className="p-3.5 flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 font-label text-[11px]">
                      <span className="text-light-secondary truncate">{activeShop.name}</span>
                      {expiresAt && (
                        <span className="text-warning tabular-nums shrink-0">
                          {getOfferExpiryMeta(expiresAt)?.label || `Valid until ${expiresAt}`}
                        </span>
                      )}
                    </div>
                    <p className="font-title text-title-sm text-light-on-surface truncate">
                      {productName.trim() || 'Your campaign title appears here'}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant line-clamp-2">
                      {description.trim() || 'Describe your offer or product highlight for local shoppers.'}
                    </p>
                    {(price || discountText || promoCode) && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 font-body text-body-sm tabular-nums">
                        {price && <strong className="text-light-on-surface">{price}</strong>}
                        {discountText && (
                          <span className="text-light-secondary font-medium">{discountText}</span>
                        )}
                        {promoCode && (
                          <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-light-surface-container text-light-primary">
                            {promoCode.toUpperCase()}
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {error && (
                <div className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-3 border-t border-light-outline-variant">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={saving || uploadingMedia}
                  onClick={() => handleSavePost(false)}
                  className="px-4 py-2 rounded border border-light-primary text-light-primary font-label text-label-md hover:bg-light-surface-container-low disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Save as Draft'}
                </button>
                <button
                  type="button"
                  disabled={saving || uploadingMedia}
                  onClick={() => handleSavePost(true)}
                  className="px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-50 cursor-pointer"
                >
                  {saving ? 'Submitting...' : 'Submit for Moderation'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </VendorSidebarLayout>
  );
};
