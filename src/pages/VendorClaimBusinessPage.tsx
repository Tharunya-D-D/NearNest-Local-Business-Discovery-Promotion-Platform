import React, { useCallback, useEffect, useState } from 'react';
import { VendorSidebarLayout } from '../components/VendorSidebarLayout';
import { useApp } from '../context/AppContext';
import { useVendor } from '../context/VendorContext';
import { api } from '../services/api';
import type { OwnershipClaimItem, Shop, VerificationHistoryEntry } from '../types';

const VERIFICATION_METHODS = [
  'GSTIN Registration',
  'Shop & Establishment License',
  'Udyam MSME Certificate',
  'Utility Bill / Municipal Tax Receipt',
  'Other Official Business Proof',
];

export const VendorClaimBusinessPage: React.FC = () => {
  const { navigate, sessionUser } = useApp();
  const { vendorClaims, setSelectedShopId, reloadVendorData } = useVendor();

  const [queryInput, setQueryInput] = useState('');
  const [cityInput, setCityInput] = useState('');
  const [businesses, setBusinesses] = useState<Shop[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);

  // Claim modal state
  const [claimingShop, setClaimingShop] = useState<{
    id: string;
    name: string;
    city: string;
  } | null>(null);
  const [verificationMethod, setVerificationMethod] = useState(VERIFICATION_METHODS[0]);
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [documentUrl, setDocumentUrl] = useState('');
  const [proofNotes, setProofNotes] = useState('');
  const [uploadingProof, setUploadingProof] = useState(false);
  const [submittingClaim, setSubmittingClaim] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claimSuccess, setClaimSuccess] = useState<string | null>(null);
  const [expandedHistoryShopId, setExpandedHistoryShopId] = useState<string | null>(null);
  const [loadedHistories, setLoadedHistories] = useState<Record<string, VerificationHistoryEntry[]>>({});
  const [loadingHistoryId, setLoadingHistoryId] = useState<string | null>(null);

  const loadDirectory = useCallback(
    async (targetPage = page) => {
      setSearching(true);
      setSearchError(null);
      try {
        const res = await api.searchClaimableBusinesses({
          q: queryInput,
          city: cityInput,
          page: targetPage,
          pageSize: 12,
        });
        setBusinesses(res.businesses || []);
        setTotal(res.total || 0);
        setPage(res.page || targetPage);
        setTotalPages(res.totalPages || 1);
      } catch (err: any) {
        setSearchError(err?.message || 'Failed to search claimable directory listings');
      } finally {
        setSearching(false);
      }
    },
    [queryInput, cityInput, page]
  );

  useEffect(() => {
    if (sessionUser?.role === 'vendor') {
      loadDirectory(1);
    }
  }, [sessionUser?.id]);

  const openClaimForm = (target: { id: string; name: string; city: string }, existing?: OwnershipClaimItem) => {
    setClaimError(null);
    setClaimSuccess(null);
    setClaimingShop(target);
    setVerificationMethod(existing?.verificationMethod || VERIFICATION_METHODS[0]);
    setRegistrationNumber(existing?.registrationNumber || '');
    setContactPhone(existing?.contactPhone || '');
    setDocumentUrl(existing?.proofDocumentUrl || '');
    setProofNotes(existing?.proofNotes || '');
  };

  const handleUploadProof = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingProof(true);
    setClaimError(null);
    try {
      const res = await api.uploadImage(file);
      setDocumentUrl(res.imageUrl);
    } catch (err: any) {
      setClaimError(err?.message || 'Could not upload proof image (JPG, PNG, WebP supported).');
    } finally {
      setUploadingProof(false);
      e.target.value = '';
    }
  };

  const handleSubmitClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimingShop) return;
    setSubmittingClaim(true);
    setClaimError(null);
    try {
      await api.submitBusinessOwnershipClaim(claimingShop.id, {
        verificationMethod,
        registrationNumber: registrationNumber.trim(),
        contactPhone: contactPhone.trim(),
        documentUrl: documentUrl.trim(),
        notes: proofNotes.trim(),
      });
      setClaimSuccess(
        `Ownership verification request submitted for "${claimingShop.name}". An administrator will review your proof before unlocking vendor management.`
      );
      setClaimingShop(null);
      await Promise.all([reloadVendorData(), loadDirectory(page)]);
    } catch (err: any) {
      setClaimError(err?.message || 'Failed to submit ownership claim');
    } finally {
      setSubmittingClaim(false);
    }
  };

  const myPendingShopIds = new Set(
    vendorClaims
      .filter((c) => c.status === 'Verification Pending' || c.status === 'Claim requested')
      .map((c) => c.shopId)
  );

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
      const res = await api.getVendorVerificationHistory(claim.shopId);
      setLoadedHistories((prev) => ({ ...prev, [claim.shopId]: res.history || [] }));
    } catch {
      setLoadedHistories((prev) => ({ ...prev, [claim.shopId]: [] }));
    } finally {
      setLoadingHistoryId(null);
    }
  };

  return (
    <VendorSidebarLayout
      activeSection="vendor-claim"
      headerTitle="Claim business & ownership verification"
      headerRight={
        <button
          type="button"
          onClick={() => navigate('vendor-register')}
          className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
        >
          Register a new shop
        </button>
      }
    >
      <main className="flex-1 p-6 max-w-6xl w-full mx-auto flex flex-col gap-6">
        {claimSuccess && (
          <div className="px-4 py-3 rounded bg-success-container text-on-success-container font-label text-label-md">
            {claimSuccess}
          </div>
        )}

        {/* My Ownership & Verification Requests */}
        <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden">
          <div className="p-5 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                My Ownership &amp; Verification Requests
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Directory listings (including OpenStreetMap imports) require verified ownership
                approval before vendor editing and Promotion Studio tools are unlocked.
              </p>
            </div>
            <span className="font-label text-label-md text-light-on-surface-variant tabular-nums">
              {vendorClaims.length} request{vendorClaims.length === 1 ? '' : 's'}
            </span>
          </div>

          {vendorClaims.length === 0 ? (
            <div className="p-6 text-center font-body text-body-md text-light-on-surface-variant">
              You have not submitted any business ownership claims yet. Search the directory below
              to find and claim your shop.
            </div>
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {vendorClaims.map((claim) => {
                const statusTone =
                  claim.status === 'Verified'
                    ? 'text-light-secondary'
                    : claim.status === 'Verification Rejected'
                    ? 'text-light-error'
                    : 'text-light-primary';
                const timeline = loadedHistories[claim.shopId] || claim.history || [];
                const isHistoryOpen = expandedHistoryShopId === claim.shopId;
                return (
                  <div key={claim.id} className="p-5 flex flex-col gap-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                      <div className="flex flex-col gap-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-title text-title-md text-light-on-surface">
                            {claim.shopName}
                          </h3>
                          <span className={`font-label text-label-md ${statusTone}`}>
                            {claim.status}
                          </span>
                        </div>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          <span>{claim.shopCity || 'City not listed'}</span>
                          <span aria-hidden="true"> · </span>
                          <span>Method: {claim.verificationMethod}</span>
                          {claim.registrationNumber && (
                            <>
                              <span aria-hidden="true"> · </span>
                              <span className="font-mono">ID: {claim.registrationNumber}</span>
                            </>
                          )}
                          <span aria-hidden="true"> · </span>
                          <span className="capitalize">Listing: {claim.listingStatus}</span>
                        </p>
                        {claim.adminNote && (
                          <p className="font-body text-body-sm text-light-on-surface mt-0.5">
                            <span className="text-light-on-surface-variant">Reviewer note: </span>
                            {claim.adminNote}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => toggleTimeline(claim)}
                          className="px-3 py-2 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary cursor-pointer whitespace-nowrap"
                        >
                          {isHistoryOpen ? 'Hide timeline' : 'View timeline'}
                        </button>
                        {claim.status === 'Verified' && (
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedShopId(claim.shopId);
                              navigate('vendor-dashboard');
                            }}
                            className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                          >
                            Manage Shop
                          </button>
                        )}
                        {(claim.status === 'Verification Rejected' ||
                          claim.status === 'Verification Pending' ||
                          claim.status === 'Claim requested') && (
                          <button
                            type="button"
                            onClick={() =>
                              openClaimForm(
                                {
                                  id: claim.shopId,
                                  name: claim.shopName,
                                  city: claim.shopCity,
                                },
                                claim
                              )
                            }
                            className="px-3.5 py-2 rounded border border-light-primary text-light-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                          >
                            {claim.status === 'Verification Rejected'
                              ? 'Resubmit Verification'
                              : 'Update Proof'}
                          </button>
                        )}
                      </div>
                    </div>

                    {isHistoryOpen && (
                      <div className="p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2">
                        <p className="font-label text-label-sm text-light-on-surface">
                          Verification Timeline
                        </p>
                        {loadingHistoryId === claim.shopId ? (
                          <p className="font-body text-body-sm text-light-on-surface-variant">
                            Loading verification history...
                          </p>
                        ) : timeline.length === 0 ? (
                          <p className="font-body text-body-sm text-light-on-surface-variant">
                            Initial request logged on{' '}
                            {new Date(claim.createdAt).toLocaleString()}.
                          </p>
                        ) : (
                          <div className="divide-y divide-light-outline-variant">
                            {timeline.map((entry) => (
                              <div key={entry.id} className="py-2 first:pt-0 last:pb-0 font-body text-body-sm">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="font-label text-label-sm text-light-on-surface">
                                    {entry.previousStatus || 'Unclaimed'} → {entry.newStatus}
                                  </span>
                                  <span className="text-light-on-surface-variant tabular-nums">
                                    {new Date(entry.createdAt).toLocaleString()}
                                  </span>
                                </div>
                                <p className="text-light-on-surface-variant mt-0.5">
                                  {entry.actorEmail} ({entry.actorRole})
                                  {entry.note ? ` — ${entry.note}` : ''}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Search Claimable Directory Listings */}
        <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col">
          <div className="p-5 border-b border-light-outline-variant flex flex-col gap-4">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Search Unclaimed Directory Listings
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                Locate your existing shop in the NearNest directory and submit official business
                verification to gain management access.
              </p>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                loadDirectory(1);
              }}
              className="grid grid-cols-1 sm:grid-cols-12 gap-3"
            >
              <input
                type="search"
                value={queryInput}
                onChange={(e) => setQueryInput(e.target.value)}
                placeholder="Shop name, address, or phone..."
                className="sm:col-span-6 rounded border border-light-outline-variant bg-light-surface px-3.5 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
              />
              <input
                type="text"
                value={cityInput}
                onChange={(e) => setCityInput(e.target.value)}
                placeholder="City (optional)"
                className="sm:col-span-4 rounded border border-light-outline-variant bg-light-surface px-3.5 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
              />
              <button
                type="submit"
                disabled={searching}
                className="sm:col-span-2 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {searching ? 'Searching...' : 'Find Shop'}
              </button>
            </form>
          </div>

          {searchError && (
            <div className="m-5 px-4 py-2.5 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
              {searchError}
            </div>
          )}

          {searching ? (
            <div className="p-10 text-center font-body text-body-md text-light-on-surface-variant">
              Searching directory listings...
            </div>
          ) : businesses.length === 0 ? (
            <div className="p-10 text-center font-body text-body-md text-light-on-surface-variant">
              No unclaimed directory listings matched your search.
            </div>
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {businesses.map((shop) => {
                const alreadyClaimedByMe = myPendingShopIds.has(shop.id);
                const isVerified = shop.ownershipStatus === 'Verified';
                const locationText = [
                  shop.location?.addressLine,
                  shop.location?.area,
                  shop.location?.city,
                  shop.location?.pinCode ? `PIN ${shop.location.pinCode}` : '',
                ]
                  .filter(Boolean)
                  .join(', ');
                return (
                  <div
                    key={shop.id}
                    className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                  >
                    <div className="flex flex-col gap-1 min-w-0">
                      <h3 className="font-title text-title-md text-light-on-surface">{shop.name}</h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        <span>{shop.categoryName || 'Uncategorized'}</span>
                        <span aria-hidden="true"> · </span>
                        <span>{shop.dataSource || 'Directory'}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="capitalize">Listing: {shop.status}</span>
                        <span aria-hidden="true"> · </span>
                        <span className="text-light-on-surface font-medium">
                          Ownership: {shop.ownershipStatus || 'Unclaimed'}
                        </span>
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                        {locationText || 'Address details not listed'}
                      </p>
                    </div>

                    <div className="shrink-0">
                      <button
                        type="button"
                        disabled={alreadyClaimedByMe || isVerified}
                        onClick={() =>
                          openClaimForm({
                            id: shop.id,
                            name: shop.name,
                            city: shop.location?.city || '',
                          })
                        }
                        className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed whitespace-nowrap"
                      >
                        {isVerified
                          ? 'Already Verified'
                          : alreadyClaimedByMe
                          ? 'Claim Pending'
                          : 'Claim Ownership'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {totalPages > 1 && (
            <div className="px-5 py-3.5 border-t border-light-outline-variant flex items-center justify-between gap-3 bg-light-surface-container-low">
              <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                Page {page} of {totalPages} ({total.toLocaleString()} listings)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={page <= 1 || searching}
                  onClick={() => loadDirectory(page - 1)}
                  className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages || searching}
                  onClick={() => loadDirectory(page + 1)}
                  className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Ownership Verification Submission Modal */}
      {claimingShop && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-xl bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg my-8">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-light-outline-variant">
              <div>
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Submit Ownership Verification
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Claiming <strong>{claimingShop.name}</strong>
                  {claimingShop.city ? ` (${claimingShop.city})` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClaimingShop(null)}
                aria-label="Close claim dialog"
                className="p-1 text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            <form onSubmit={handleSubmitClaim} className="mt-4 flex flex-col gap-4">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  Verification Document Type *
                </span>
                <select
                  value={verificationMethod}
                  onChange={(e) => setVerificationMethod(e.target.value)}
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                >
                  {VERIFICATION_METHODS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    License / Registration ID
                  </span>
                  <input
                    type="text"
                    value={registrationNumber}
                    onChange={(e) => setRegistrationNumber(e.target.value)}
                    placeholder="e.g. 29ABCDE1234F1Z5"
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Owner Contact Phone *
                  </span>
                  <input
                    type="tel"
                    required
                    value={contactPhone}
                    onChange={(e) => setContactPhone(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </label>
              </div>

              <div className="flex flex-col gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  Proof Document (Image Upload or URL)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-sm text-light-primary cursor-pointer">
                    <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                      upload_file
                    </span>
                    <span>{uploadingProof ? 'Uploading...' : 'Upload document photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      disabled={uploadingProof}
                      onChange={handleUploadProof}
                      className="hidden"
                    />
                  </label>
                  <input
                    type="url"
                    value={documentUrl}
                    onChange={(e) => setDocumentUrl(e.target.value)}
                    placeholder="Or paste https:// proof URL"
                    className="flex-1 min-w-[200px] rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                  />
                </div>
                {documentUrl && (
                  <p className="font-mono text-label-sm text-light-secondary truncate">
                    Attached: {documentUrl}
                  </p>
                )}
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  Additional Ownership Notes
                </span>
                <textarea
                  rows={3}
                  value={proofNotes}
                  onChange={(e) => setProofNotes(e.target.value)}
                  placeholder="Provide signatory details or anything that helps verify ownership..."
                  className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm"
                />
              </label>

              {claimError && (
                <div className="px-3 py-2 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                  {claimError}
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-light-outline-variant">
                <button
                  type="button"
                  onClick={() => setClaimingShop(null)}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingClaim || uploadingProof}
                  className="px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
                >
                  {submittingClaim ? 'Submitting...' : 'Submit for Admin Verification'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </VendorSidebarLayout>
  );
};
