import React, { useState } from 'react';
import { ResilientImage } from '../components/ResilientImage';
import { VendorOfferScheduleStrip } from '../components/VendorGrowthWidgets';
import { VendorSidebarLayout } from '../components/VendorSidebarLayout';
import { useApp } from '../context/AppContext';
import { useVendor } from '../context/VendorContext';
import { api } from '../services/api';
import type { OfferItem } from '../types';

export const VendorOffersPage: React.FC = () => {
  const { refreshPublicData, categories } = useApp();
  const { activeShop, canManageActiveShop, reloadVendorData } = useVendor();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingOfferId, setEditingOfferId] = useState<string | undefined>(undefined);
  const [title, setTitle] = useState('');
  const [code, setCode] = useState('');
  const [badgeText, setBadgeText] = useState('Special Offer');
  const [imageUrl, setImageUrl] = useState('');
  const [originalPrice, setOriginalPrice] = useState('');
  const [discountedPrice, setDiscountedPrice] = useState('');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [validUntilDate, setValidUntilDate] = useState('2026-12-31');
  const [offerCategory, setOfferCategory] = useState('');
  const [description, setDescription] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const shopOffers = activeShop?.offers || [];

  const openModal = (offer?: OfferItem) => {
    setError(null);
    if (offer) {
      setEditingOfferId(offer.id);
      setTitle(offer.title);
      setCode(offer.code);
      setBadgeText(offer.badgeText || 'Special Offer');
      setImageUrl(offer.imageUrl || '');
      setOriginalPrice(
        offer.originalPrice !== null && offer.originalPrice !== undefined
          ? String(offer.originalPrice)
          : ''
      );
      setDiscountedPrice(
        offer.discountedPrice !== null && offer.discountedPrice !== undefined
          ? String(offer.discountedPrice)
          : ''
      );
      setStartDate(offer.startDate || new Date().toISOString().slice(0, 10));
      setValidUntilDate(offer.validUntilDate || '2026-12-31');
      setOfferCategory(offer.offerCategory || activeShop?.categoryName || '');
      setDescription(offer.description);
    } else {
      setEditingOfferId(undefined);
      setTitle('');
      setCode('');
      setBadgeText('Special Offer');
      setImageUrl('');
      setOriginalPrice('');
      setDiscountedPrice('');
      setStartDate(new Date().toISOString().slice(0, 10));
      setValidUntilDate('2026-12-31');
      setOfferCategory(activeShop?.categoryName || '');
      setDescription('');
    }
    setModalOpen(true);
  };

  const openDuplicateModal = (offer: OfferItem) => {
    setError(null);
    setEditingOfferId(undefined);
    setTitle(`${offer.title} (Copy)`);
    setCode(`${offer.code.trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10)}2`);
    setBadgeText(offer.badgeText || 'Special Offer');
    setImageUrl(offer.imageUrl || '');
    setOriginalPrice(
      offer.originalPrice !== null && offer.originalPrice !== undefined
        ? String(offer.originalPrice)
        : ''
    );
    setDiscountedPrice(
      offer.discountedPrice !== null && offer.discountedPrice !== undefined
        ? String(offer.discountedPrice)
        : ''
    );
    setStartDate(new Date().toISOString().slice(0, 10));
    const nextMonth = new Date();
    nextMonth.setDate(nextMonth.getDate() + 30);
    setValidUntilDate(nextMonth.toISOString().slice(0, 10));
    setOfferCategory(offer.offerCategory || activeShop?.categoryName || '');
    setDescription(offer.description);
    setModalOpen(true);
  };

  const applyPromoTemplate = (tpl: {
    title: string;
    code: string;
    badgeText: string;
    daysValid: number;
    description: string;
  }) => {
    const start = new Date();
    const end = new Date();
    end.setDate(end.getDate() + tpl.daysValid);
    setTitle(tpl.title);
    setCode(tpl.code);
    setBadgeText(tpl.badgeText);
    setStartDate(start.toISOString().slice(0, 10));
    setValidUntilDate(end.toISOString().slice(0, 10));
    setDescription(tpl.description);
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setError(null);
    try {
      const res = await api.uploadImage(file);
      setImageUrl(res.imageUrl);
    } catch (err: any) {
      setError(err?.message || 'Offer image upload failed');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeShop) return;

    const origVal = originalPrice.trim() ? Number(originalPrice.trim()) : null;
    const discVal = discountedPrice.trim() ? Number(discountedPrice.trim()) : null;
    if (origVal !== null && (!Number.isFinite(origVal) || origVal < 0)) {
      setError('Original price must be a non-negative number.');
      return;
    }
    if (discVal !== null && (!Number.isFinite(discVal) || discVal < 0)) {
      setError('Discounted price must be a non-negative number.');
      return;
    }
    if (origVal !== null && discVal !== null && discVal > origVal) {
      setError('Discounted price cannot exceed original price.');
      return;
    }
    if (startDate && validUntilDate && validUntilDate < startDate) {
      setError('Valid until date cannot be earlier than start date.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await api.saveVendorOffer(activeShop.id, {
        id: editingOfferId,
        title: title.trim(),
        code: code.trim().toUpperCase(),
        badgeText: badgeText.trim() || 'Special Offer',
        imageUrl: imageUrl.trim(),
        originalPrice: origVal,
        discountedPrice: discVal,
        startDate: startDate || undefined,
        validUntilDate,
        offerCategory: offerCategory.trim(),
        description:
          description.trim() || 'Mention this code when visiting in-store or sending an enquiry.',
      });
      await Promise.all([reloadVendorData(), refreshPublicData()]);
      setModalOpen(false);
    } catch (err: any) {
      setError(err?.message || 'Failed to save offer');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (offerId: string) => {
    if (!activeShop) return;
    try {
      await api.toggleVendorOfferStatus(activeShop.id, offerId);
      await Promise.all([reloadVendorData(), refreshPublicData()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to update offer status');
    }
  };

  const handleDelete = async (offerId: string) => {
    if (!activeShop) return;
    try {
      await api.deleteVendorOffer(activeShop.id, offerId);
      await Promise.all([reloadVendorData(), refreshPublicData()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to delete offer');
    }
  };

  return (
    <VendorSidebarLayout
      activeSection="vendor-offers"
      headerTitle="Offers & promotions"
      headerRight={
        activeShop ? (
          <button
            type="button"
            disabled={!canManageActiveShop}
            onClick={() => openModal()}
            className="inline-flex items-center gap-2 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-lg hover:opacity-95 disabled:opacity-50 transition-colors duration-state-change cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              add
            </span>
            <span>Create offer</span>
          </button>
        ) : undefined
      }
    >
      {activeShop && (
        <main className="flex-1 p-6 max-w-6xl w-full mx-auto flex flex-col gap-6">
          {error && !modalOpen && (
            <div className="px-4 py-2.5 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {error}
            </div>
          )}

          <VendorOfferScheduleStrip shopId={activeShop.id} offers={shopOffers} />

          {shopOffers.length === 0 ? (
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-10 text-center">
              <p className="font-body text-body-md text-light-on-surface-variant mb-4">
                You haven&apos;t published any neighborhood offers for {activeShop.name} yet.
              </p>
              <button
                type="button"
                disabled={!canManageActiveShop}
                onClick={() => openModal()}
                className="px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
              >
                Create your first offer
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {shopOffers.map((offer) => {
                const isExpired = Boolean(offer.isExpired) || offer.status === 'Expired';
                const statusLabel = isExpired ? 'Expired' : offer.status;
                const statusTone = isExpired
                  ? 'text-light-error'
                  : offer.status === 'Paused'
                  ? 'text-light-primary'
                  : 'text-light-secondary';
                return (
                  <article
                    key={offer.id}
                    className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col justify-between"
                  >
                    <div>
                      {offer.imageUrl && (
                        <div className="h-36 border-b border-light-outline-variant bg-light-surface-container-low overflow-hidden">
                          <ResilientImage
                            src={offer.imageUrl}
                            alt={offer.title}
                            fallbackLabel={offer.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}
                      <div className="p-5 flex flex-col gap-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`font-label text-label-sm ${statusTone}`}>
                            {statusLabel}
                            {offer.offerCategory ? ` · ${offer.offerCategory}` : ''}
                          </span>
                          <span
                            className={`font-mono text-mono-sm ${
                              isExpired ? 'text-light-on-surface-variant' : 'text-light-primary'
                            }`}
                          >
                            {offer.code}
                          </span>
                        </div>
                        <h2 className="font-title text-title-lg text-light-on-surface">
                          {offer.title}
                        </h2>
                        {(offer.discountedPrice !== null && offer.discountedPrice !== undefined) ||
                        (offer.originalPrice !== null && offer.originalPrice !== undefined) ? (
                          <p className="font-body text-body-sm tabular-nums flex items-center gap-2">
                            {offer.discountedPrice !== null && offer.discountedPrice !== undefined && (
                              <strong className="text-light-on-surface">
                                ₹{offer.discountedPrice}
                              </strong>
                            )}
                            {offer.originalPrice !== null && offer.originalPrice !== undefined && (
                              <span className="line-through text-light-outline">
                                ₹{offer.originalPrice}
                              </span>
                            )}
                          </p>
                        ) : null}
                        <p className="font-body text-body-md text-light-on-surface-variant">
                          {offer.description}
                        </p>
                        <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          {offer.startDate ? `${offer.startDate} to ` : 'Valid until '}
                          {offer.validUntilDate}
                        </p>
                      </div>
                    </div>

                    <footer className="px-5 py-3 border-t border-light-outline-variant flex items-center justify-between gap-2 bg-light-surface-container-low">
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          disabled={!canManageActiveShop}
                          onClick={() => openModal(offer)}
                          className="font-label text-label-md text-light-primary hover:underline disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          disabled={!canManageActiveShop}
                          onClick={() => openDuplicateModal(offer)}
                          className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                        >
                          Duplicate
                        </button>
                      </div>
                      <div className="flex items-center gap-3">
                        {!isExpired && (
                          <button
                            type="button"
                            disabled={!canManageActiveShop}
                            onClick={() => handleToggleStatus(offer.id)}
                            className="font-label text-label-md text-light-on-surface-variant hover:text-light-primary disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                          >
                            {offer.status === 'Active' ? 'Pause' : 'Resume'}
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={!canManageActiveShop}
                          onClick={() => handleDelete(offer.id)}
                          className="font-label text-label-md text-light-error hover:underline disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
                        >
                          Delete
                        </button>
                      </div>
                    </footer>
                  </article>
                );
              })}
            </div>
          )}
        </main>
      )}

      {/* Create / Edit Offer Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="offer-modal-title"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-2xl bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2
                id="offer-modal-title"
                className="font-headline text-headline-sm text-light-on-surface"
              >
                {editingOfferId ? 'Update local offer' : 'Publish local offer'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {error && (
              <div className="mb-3 px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                {error}
              </div>
            )}

            <form onSubmit={handleSave} className="flex flex-col gap-4">
              {!editingOfferId && (
                <div className="rounded-md border border-light-outline-variant bg-light-surface-container-low p-3 flex flex-col gap-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Quick reusable promo templates
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {[
                      {
                        label: 'Weekend 15% Off',
                        title: 'Weekend Special — 15% Off',
                        code: 'WEEKEND15',
                        badgeText: '15% Off',
                        daysValid: 7,
                        description: 'Enjoy 15% off on eligible orders placed this weekend. Mention code at counter or in order note.',
                      },
                      {
                        label: 'First Order ₹100 Off',
                        title: 'First Local Order — ₹100 Off',
                        code: 'WELCOME100',
                        badgeText: 'Flat ₹100 Off',
                        daysValid: 30,
                        description: 'Valid for first-time customers ordering directly from our shop on minimum purchase of ₹500.',
                      },
                      {
                        label: 'Buy 2 Get 1',
                        title: 'Combo Deal — Buy 2 Get 1 Free',
                        code: 'COMBO21',
                        badgeText: 'Buy 2 Get 1',
                        daysValid: 14,
                        description: 'Pick any 3 eligible items and pay for 2 while stock lasts.',
                      },
                      {
                        label: 'Flash Sale (48h)',
                        title: '48-Hour Flash Clearance',
                        code: 'FLASH48',
                        badgeText: 'Flash Deal',
                        daysValid: 2,
                        description: 'Limited-time neighborhood clearance prices valid for the next 48 hours.',
                      },
                    ].map((tpl) => (
                      <button
                        key={tpl.code}
                        type="button"
                        onClick={() => applyPromoTemplate(tpl)}
                        className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface font-label text-[12px] text-light-primary hover:border-light-primary cursor-pointer"
                      >
                        {tpl.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Offer title *
                  </span>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. Weekend 15% Off"
                    className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Offer category
                  </span>
                  <input
                    type="text"
                    list="vendor-offer-cat-list"
                    value={offerCategory}
                    onChange={(e) => setOfferCategory(e.target.value)}
                    placeholder={activeShop?.categoryName || 'Category'}
                    className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md focus:border-light-primary focus:outline-none"
                  />
                  <datalist id="vendor-offer-cat-list">
                    {categories.map((c) => (
                      <option key={c.id} value={c.name} />
                    ))}
                  </datalist>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Promo code *
                  </span>
                  <input
                    type="text"
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="SAVE15"
                    className="rounded border border-light-outline-variant px-3.5 py-2 font-mono text-mono-sm focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Badge label
                  </span>
                  <input
                    type="text"
                    value={badgeText}
                    onChange={(e) => setBadgeText(e.target.value)}
                    placeholder="15% Off"
                    className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md focus:border-light-primary focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Original price (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={originalPrice}
                    onChange={(e) => setOriginalPrice(e.target.value)}
                    placeholder="e.g. 999"
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Offer price (₹)
                  </span>
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    value={discountedPrice}
                    onChange={(e) => setDiscountedPrice(e.target.value)}
                    placeholder="e.g. 799"
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm tabular-nums focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Start date
                  </span>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-md text-light-on-surface">
                    Valid until *
                  </span>
                  <input
                    type="date"
                    required
                    value={validUntilDate}
                    onChange={(e) => setValidUntilDate(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                  />
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  Offer banner image (optional)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-primary cursor-pointer">
                    <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                      upload
                    </span>
                    <span>{uploadingImage ? 'Uploading...' : 'Upload image'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      disabled={uploadingImage}
                      onChange={handleImageUpload}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="url"
                    value={imageUrl}
                    onChange={(e) => setImageUrl(e.target.value)}
                    placeholder="Or paste image URL (https://...)"
                    className="flex-1 min-w-[220px] rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                  />
                </div>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-label-md text-light-on-surface">
                  Terms &amp; redemption note
                </span>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Mention this code when visiting in-store or sending an enquiry..."
                  className="rounded border border-light-outline-variant px-3.5 py-2 font-body text-body-md focus:border-light-primary focus:outline-none"
                />
              </label>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving || uploadingImage}
                  className="px-5 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-lg disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Saving...' : 'Publish offer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </VendorSidebarLayout>
  );
};
