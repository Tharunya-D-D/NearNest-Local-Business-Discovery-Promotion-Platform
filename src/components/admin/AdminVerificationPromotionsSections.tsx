import React, { useCallback, useEffect, useState } from 'react';
import { api } from '../../services/api';
import type {
  OwnershipClaimItem,
  PromotionalPost,
  PromotionalPostType,
  VerificationHistoryEntry,
} from '../../types';
import { downloadCsvFile } from '../../utils/discovery';
import { ResilientImage } from '../ResilientImage';

/* -------------------------------------------------------------------------- */
/* 1. Ownership Claims & Verification Moderation                              */
/* -------------------------------------------------------------------------- */

interface OwnershipClaimsSectionProps {
  refreshTrigger: number;
  onViewShopById?: (shopId: string) => void;
  onSuccess: (msg: string) => void;
  onGlobalRefresh: () => Promise<void>;
}

const CLAIM_STATUS_FILTERS: {
  id: 'all' | 'Claim requested' | 'Verification Pending' | 'Verified' | 'Verification Rejected';
  label: string;
}[] = [
  { id: 'all', label: 'All Requests' },
  { id: 'Claim requested', label: 'Claim requested' },
  { id: 'Verification Pending', label: 'Verification Pending' },
  { id: 'Verified', label: 'Verified' },
  { id: 'Verification Rejected', label: 'Verification Rejected' },
];

export const OwnershipClaimsSection: React.FC<OwnershipClaimsSectionProps> = ({
  refreshTrigger,
  onViewShopById,
  onSuccess,
  onGlobalRefresh,
}) => {
  const [statusFilter, setStatusFilter] = useState<
    'all' | 'Claim requested' | 'Verification Pending' | 'Verified' | 'Verification Rejected'
  >('Verification Pending');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [claims, setClaims] = useState<OwnershipClaimItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [activateOnApprove, setActivateOnApprove] = useState<Record<string, boolean>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [expandedHistoryShopId, setExpandedHistoryShopId] = useState<string | null>(null);
  const [loadedHistories, setLoadedHistories] = useState<Record<string, VerificationHistoryEntry[]>>({});
  const [loadingHistoryId, setLoadingHistoryId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setSearchQuery(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadClaims = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminGetOwnershipClaims({
        status: statusFilter,
        q: searchQuery,
      });
      setClaims(res.claims || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load ownership verification claims');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery]);

  useEffect(() => {
    loadClaims();
  }, [loadClaims, refreshTrigger]);

  const handleReview = async (
    claim: OwnershipClaimItem,
    decision: 'Verified' | 'Verification Rejected' | 'Verification Pending'
  ) => {
    setProcessingId(claim.id);
    setError(null);
    try {
      const adminNote = (draftNotes[claim.id] ?? claim.adminNote ?? '').trim();
      const alsoActivateListing =
        decision === 'Verified' ? Boolean(activateOnApprove[claim.id]) : false;
      await api.adminReviewOwnershipClaim(claim.id, {
        decision,
        adminNote,
        alsoActivateListing,
      });
      onSuccess(
        decision === 'Verified'
          ? `Ownership verified for "${claim.shopName}" (${claim.vendorEmail}).`
          : decision === 'Verification Pending'
          ? `Requested additional verification details for "${claim.shopName}".`
          : `Ownership claim rejected for "${claim.shopName}".`
      );
      await Promise.all([loadClaims(), onGlobalRefresh()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to submit verification decision');
    } finally {
      setProcessingId(null);
    }
  };

  const toggleTimeline = async (claim: OwnershipClaimItem) => {
    if (expandedHistoryShopId === claim.shopId) {
      setExpandedHistoryShopId(null);
      return;
    }
    setExpandedHistoryShopId(claim.shopId);
    if (claim.history && claim.history.length > 0) {
      setLoadedHistories((prev) => ({ ...prev, [claim.shopId]: claim.history! }));
      return;
    }
    setLoadingHistoryId(claim.shopId);
    try {
      const res = await api.getAdminVerificationHistory(claim.shopId);
      setLoadedHistories((prev) => ({ ...prev, [claim.shopId]: res.history || [] }));
    } catch {
      setLoadedHistories((prev) => ({ ...prev, [claim.shopId]: [] }));
    } finally {
      setLoadingHistoryId(null);
    }
  };

  const isImageProof = (url: string) =>
    /\.(png|jpe?g|webp|gif)(\?.*)?$/i.test(url) || url.startsWith('/uploads/');

  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col">
      <div className="p-5 border-b border-light-outline-variant flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Business Ownership Claims &amp; Verification
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Review proof of ownership submitted by vendors before linking their account and
              unlocking vendor management tools.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={claims.length === 0}
              onClick={() =>
                downloadCsvFile('nearnest-ownership-claims.csv', [
                  ['Shop', 'Vendor Email', 'Status', 'Submitted', 'Admin Note'],
                  ...claims.map((c) => [
                    c.shopName,
                    c.vendorEmail,
                    c.status,
                    c.createdAt ? new Date(c.createdAt).toISOString() : '',
                    c.adminNote || '',
                  ]),
                ])
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:border-light-primary disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                download
              </span>
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => loadClaims()}
              className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
            >
              Refresh queue
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-light-surface-container-low rounded border border-light-outline-variant">
            {CLAIM_STATUS_FILTERS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-80">
            <span
              className="material-symbols-outlined text-title-md text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            >
              search
            </span>
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search business, vendor email, reg ID..."
              className="w-full rounded border border-light-outline-variant bg-light-surface pl-9 pr-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="mx-5 mt-4 px-4 py-2.5 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center font-body text-body-md text-light-on-surface-variant">
          Loading ownership verification queue...
        </div>
      ) : claims.length === 0 ? (
        <div className="p-10 text-center flex flex-col items-center gap-2">
          <span className="material-symbols-outlined text-4xl text-light-outline" aria-hidden="true">
            verified_user
          </span>
          <p className="font-body text-body-md text-light-on-surface-variant">
            No ownership verification requests match the current filter.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-light-outline-variant">
          {claims.map((claim) => {
            const isBusy = processingId === claim.id;
            const statusTextColor =
              claim.status === 'Verified'
                ? 'text-light-secondary'
                : claim.status === 'Verification Rejected'
                ? 'text-light-error'
                : 'text-light-primary';

            return (
              <div
                key={claim.id}
                className="p-5 flex flex-col lg:flex-row lg:items-start justify-between gap-5"
              >
                <div className="flex-1 min-w-0 flex flex-col gap-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-title text-title-md text-light-on-surface">
                        {claim.shopName}
                      </h3>
                      {onViewShopById && (
                        <button
                          type="button"
                          onClick={() => onViewShopById(claim.shopId)}
                          className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                        >
                          Inspect listing
                        </button>
                      )}
                    </div>
                    <span className={`font-label text-label-md ${statusTextColor}`}>
                      {claim.status}
                    </span>
                  </div>

                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    <span>{claim.shopCity || 'City not listed'}</span>
                    <span aria-hidden="true"> · </span>
                    <span>Source: {claim.shopDataSource || 'Manual'}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="capitalize">Listing: {claim.listingStatus}</span>
                    <span aria-hidden="true"> · </span>
                    <span className="tabular-nums">
                      Submitted {new Date(claim.createdAt).toLocaleDateString()}
                    </span>
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 font-body text-body-sm">
                    <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant">
                      <p className="font-label text-label-sm text-light-on-surface-variant">
                        Claimant Account
                      </p>
                      <p className="font-medium text-light-on-surface mt-0.5">
                        {claim.vendorName || 'Vendor'} ({claim.vendorEmail})
                      </p>
                      <p className="text-light-on-surface-variant tabular-nums">
                        Phone: {claim.contactPhone || '—'} · Role: {claim.claimantRole || 'Owner'}
                      </p>
                    </div>

                    <div className="p-3 rounded bg-light-surface-container-low border border-light-outline-variant">
                      <p className="font-label text-label-sm text-light-on-surface-variant">
                        Verification Evidence
                      </p>
                      <p className="font-medium text-light-on-surface mt-0.5">
                        {claim.verificationMethod}
                      </p>
                      <p className="text-light-on-surface-variant font-mono text-label-sm">
                        Reg / ID: {claim.registrationNumber || 'Not provided'}
                      </p>
                    </div>
                  </div>

                  {claim.proofNotes && (
                    <p className="font-body text-body-sm text-light-on-surface">
                      <span className="text-light-on-surface-variant">Claimant notes: </span>
                      {claim.proofNotes}
                    </p>
                  )}

                  {claim.proofDocumentUrl && (
                    <div className="flex flex-wrap items-center gap-3 pt-1">
                      {isImageProof(claim.proofDocumentUrl) && (
                        <a
                          href={claim.proofDocumentUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block w-24 h-16 rounded border border-light-outline-variant overflow-hidden shrink-0"
                        >
                          <ResilientImage
                            src={claim.proofDocumentUrl}
                            alt={`Proof document for ${claim.shopName}`}
                            className="w-full h-full object-cover"
                          />
                        </a>
                      )}
                      <a
                        href={claim.proofDocumentUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low"
                      >
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                          description
                        </span>
                        <span>Open submitted proof document</span>
                      </a>
                    </div>
                  )}

                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => toggleTimeline(claim)}
                      className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                    >
                      {expandedHistoryShopId === claim.shopId
                        ? 'Hide verification history'
                        : 'View verification history'}
                    </button>
                    {expandedHistoryShopId === claim.shopId && (
                      <div className="mt-2 p-3 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1.5">
                        {loadingHistoryId === claim.shopId ? (
                          <p className="font-body text-body-sm text-light-on-surface-variant">
                            Loading verification timeline...
                          </p>
                        ) : (loadedHistories[claim.shopId] || claim.history || []).length === 0 ? (
                          <p className="font-body text-body-sm text-light-on-surface-variant">
                            Initial request logged on{' '}
                            {new Date(claim.createdAt).toLocaleString()}.
                          </p>
                        ) : (
                          (loadedHistories[claim.shopId] || claim.history || []).map((entry) => (
                            <div
                              key={entry.id}
                              className="py-1.5 border-b last:border-b-0 border-light-outline-variant font-body text-body-sm"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-label text-label-sm text-light-on-surface">
                                  {entry.previousStatus || 'Unclaimed'} → {entry.newStatus}
                                </span>
                                <span className="text-light-on-surface-variant tabular-nums">
                                  {new Date(entry.createdAt).toLocaleString()}
                                </span>
                              </div>
                              <p className="text-light-on-surface-variant">
                                {entry.actorEmail} ({entry.actorRole})
                                {entry.note ? ` — ${entry.note}` : ''}
                              </p>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Review Action Panel */}
                <div className="w-full lg:w-80 shrink-0 flex flex-col gap-2.5 p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Reviewer Note
                    </span>
                    <textarea
                      rows={2}
                      value={draftNotes[claim.id] ?? claim.adminNote ?? ''}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [claim.id]: e.target.value }))
                      }
                      placeholder="Document verification decision, missing proof request, or rejection reason..."
                      className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-body text-body-sm"
                    />
                  </label>

                  {claim.listingStatus !== 'active' && claim.status !== 'Verified' && (
                    <label className="flex items-start gap-2 font-body text-body-sm text-light-on-surface cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(activateOnApprove[claim.id])}
                        onChange={(e) =>
                          setActivateOnApprove((prev) => ({
                            ...prev,
                            [claim.id]: e.target.checked,
                          }))
                        }
                        className="mt-1 cursor-pointer"
                      />
                      <span>Also activate listing (set status = active) upon verification</span>
                    </label>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={isBusy || claim.status === 'Verified'}
                      onClick={() => handleReview(claim, 'Verified')}
                      className="flex-1 px-3 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      {isBusy ? 'Saving...' : 'Approve & Verify'}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || claim.status === 'Verification Rejected'}
                      onClick={() => handleReview(claim, 'Verification Rejected')}
                      className="flex-1 px-3 py-2 rounded border border-light-error text-light-error bg-light-surface font-label text-label-sm disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      Reject Claim
                    </button>
                  </div>
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => handleReview(claim, 'Verification Pending')}
                    className="w-full px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-primary hover:border-light-primary disabled:opacity-45 cursor-pointer whitespace-nowrap"
                  >
                    Request More Info
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Promotional Posts Moderation                                            */
/* -------------------------------------------------------------------------- */

interface PromotionsModerationSectionProps {
  refreshTrigger: number;
  onSuccess: (msg: string) => void;
  onGlobalRefresh: () => Promise<void>;
}

const PROMO_STATUS_FILTERS: { id: string; label: string }[] = [
  { id: 'all', label: 'All Posts' },
  { id: 'Pending Moderation', label: 'Pending Moderation' },
  { id: 'Published', label: 'Published' },
  { id: 'Draft', label: 'Draft' },
  { id: 'Expired', label: 'Expired' },
  { id: 'Rejected', label: 'Rejected' },
];

const PROMO_TYPE_FILTERS: { id: 'all' | PromotionalPostType; label: string }[] = [
  { id: 'all', label: 'All types' },
  { id: 'Offer', label: 'Offer' },
  { id: 'Discount Campaign', label: 'Discount Campaign' },
  { id: 'New Arrival', label: 'New Arrival' },
  { id: 'Product Video', label: 'Product Video' },
];

export const PromotionsModerationSection: React.FC<PromotionsModerationSectionProps> = ({
  refreshTrigger,
  onSuccess,
  onGlobalRefresh,
}) => {
  const [statusFilter, setStatusFilter] = useState<string>('Pending Moderation');
  const [typeFilter, setTypeFilter] = useState<'all' | PromotionalPostType>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [promotions, setPromotions] = useState<PromotionalPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [draftNotes, setDraftNotes] = useState<Record<string, string>>({});
  const [processingId, setProcessingId] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setSearchQuery(searchInput), 250);
    return () => clearTimeout(t);
  }, [searchInput]);

  const loadPromotions = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminGetPromotions({
        status: statusFilter,
        postType: typeFilter,
        q: searchQuery,
      });
      setPromotions(res.promotions || []);
    } catch (err: any) {
      setError(err?.message || 'Failed to load promotional posts');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, typeFilter, searchQuery]);

  useEffect(() => {
    loadPromotions();
  }, [loadPromotions, refreshTrigger]);

  const handleModerate = async (
    promo: PromotionalPost,
    status: 'Published' | 'Rejected' | 'Expired'
  ) => {
    setProcessingId(promo.id);
    setError(null);
    try {
      const moderationNote = (draftNotes[promo.id] ?? promo.moderationNote ?? '').trim();
      await api.adminModeratePromotion(promo.id, { status, moderationNote });
      onSuccess(`Promotion "${promo.productName}" updated to ${status}.`);
      await Promise.all([loadPromotions(), onGlobalRefresh()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to moderate promotion');
    } finally {
      setProcessingId(null);
    }
  };

  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col">
      <div className="p-5 border-b border-light-outline-variant flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Vendor Promotions &amp; Product Video Moderation
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Approve, reject, or expire promotional offers, discount campaigns, new arrivals, and
              short product videos submitted from the Vendor Promotion Studio.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={promotions.length === 0}
              onClick={() =>
                downloadCsvFile('nearnest-promotions-moderation.csv', [
                  ['Product', 'Shop', 'Type', 'Media', 'Status', 'Expires', 'Views', 'Clicks'],
                  ...promotions.map((p) => [
                    p.productName,
                    p.shopName || '',
                    p.postType,
                    p.mediaType,
                    p.status,
                    p.expiresAt,
                    p.viewsCount,
                    p.clicksCount,
                  ]),
                ])
              }
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:border-light-primary disabled:opacity-45 cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                download
              </span>
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={() => loadPromotions()}
              className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
            >
              Refresh promotions
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-light-surface-container-low rounded border border-light-outline-variant">
            {PROMO_STATUS_FILTERS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 rounded font-label text-label-sm cursor-pointer whitespace-nowrap transition-colors ${
                  statusFilter === tab.id
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <select
              aria-label="Filter by promotion type"
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value as 'all' | PromotionalPostType)}
              className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
            >
              {PROMO_TYPE_FILTERS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>

            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search product, shop, code..."
              className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm w-full sm:w-64 focus:border-light-primary focus:outline-none"
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="mx-5 mt-4 px-4 py-2.5 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center font-body text-body-md text-light-on-surface-variant">
          Loading promotional posts...
        </div>
      ) : promotions.length === 0 ? (
        <div className="p-10 text-center flex flex-col items-center gap-2">
          <span className="material-symbols-outlined text-4xl text-light-outline" aria-hidden="true">
            campaign
          </span>
          <p className="font-body text-body-md text-light-on-surface-variant">
            No promotional posts match the selected status or filter.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-light-outline-variant">
          {promotions.map((promo) => {
            const isBusy = processingId === promo.id;
            const statusTone =
              promo.status === 'Published'
                ? 'text-light-secondary'
                : promo.status === 'Rejected'
                ? 'text-light-error'
                : 'text-light-primary';

            return (
              <div
                key={promo.id}
                className="p-5 flex flex-col lg:flex-row lg:items-start gap-5"
              >
                {/* Media Preview */}
                <div className="w-full lg:w-56 shrink-0">
                  {promo.mediaType === 'video' ? (
                    <video
                      src={promo.mediaUrl}
                      controls
                      playsInline
                      preload="metadata"
                      className="w-full h-36 object-cover rounded border border-light-outline-variant bg-black"
                    />
                  ) : (
                    <ResilientImage
                      src={promo.mediaUrl}
                      alt={promo.productName}
                      fallbackLabel={promo.productName}
                      className="w-full h-36 object-cover rounded border border-light-outline-variant"
                    />
                  )}
                  <p className="font-body text-body-sm text-light-on-surface-variant mt-1.5 tabular-nums">
                    {promo.viewsCount.toLocaleString()} views · {promo.clicksCount.toLocaleString()} clicks
                  </p>
                </div>

                {/* Details */}
                <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      <span>{promo.postType}</span>
                      {promo.categoryName && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{promo.categoryName}</span>
                        </>
                      )}
                      {promo.businessLocation && (
                        <>
                          <span aria-hidden="true"> · </span>
                          <span>{promo.businessLocation}</span>
                        </>
                      )}
                    </p>
                    <span className={`font-label text-label-md ${statusTone}`}>
                      {promo.status}
                    </span>
                  </div>

                  <h3 className="font-title text-title-md text-light-on-surface">
                    {promo.productName}
                  </h3>
                  <p className="font-body text-body-sm text-light-primary">
                    Shop: {promo.shopName}
                  </p>
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    {promo.description}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 font-body text-body-sm text-light-on-surface tabular-nums">
                    {promo.price && <span>Price: {promo.price}</span>}
                    {promo.discountText && <span>Discount: {promo.discountText}</span>}
                    {promo.promoCode && (
                      <span className="font-mono text-light-primary">Code: {promo.promoCode}</span>
                    )}
                    {promo.expiresAt && <span>Expires: {promo.expiresAt}</span>}
                  </div>
                </div>

                {/* Moderation Controls */}
                <div className="w-full lg:w-72 shrink-0 flex flex-col gap-2.5 p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-sm text-light-on-surface-variant">
                      Moderation Note
                    </span>
                    <textarea
                      rows={2}
                      value={draftNotes[promo.id] ?? promo.moderationNote ?? ''}
                      onChange={(e) =>
                        setDraftNotes((prev) => ({ ...prev, [promo.id]: e.target.value }))
                      }
                      placeholder="Optional note for vendor..."
                      className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-body text-body-sm"
                    />
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy || promo.status === 'Published'}
                      onClick={() => handleModerate(promo, 'Published')}
                      className="flex-1 px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      Publish
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || promo.status === 'Rejected'}
                      onClick={() => handleModerate(promo, 'Rejected')}
                      className="flex-1 px-3 py-1.5 rounded border border-light-error text-light-error bg-light-surface font-label text-label-sm disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || promo.status === 'Expired'}
                      onClick={() => handleModerate(promo, 'Expired')}
                      className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface-variant disabled:opacity-45 cursor-pointer whitespace-nowrap"
                    >
                      Expire
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
