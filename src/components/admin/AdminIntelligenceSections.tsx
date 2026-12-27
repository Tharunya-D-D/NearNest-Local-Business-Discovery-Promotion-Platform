import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../../services/api';
import type {
  AdminAuditLog,
  AdminPlatformAnalyticsResult,
  DataQualityIssueType,
  DataQualitySummary,
  DataQualityTier,
  DuplicateCluster,
  DuplicateDetectionSummary,
  DuplicateKind,
  GeocodeCandidate,
  LocationVerificationFilter,
  LocationVerificationSummary,
  Shop,
  ShopCategory,
  UserProfile,
} from '../../types';
import { downloadCsvFile } from '../../utils/discovery';
import { buildGoogleMapsLink } from '../../utils/maps';

/* -------------------------------------------------------------------------- */
/* 1. Data Quality Center                                                     */
/* -------------------------------------------------------------------------- */

interface DataQualitySectionProps {
  refreshTrigger: number;
  categories: ShopCategory[];
  dataSources: string[];
  onViewShop: (shop: Shop) => void;
  onEditShop: (shop: Shop) => void;
  onJumpToLocationVerification: () => void;
  onJumpToDuplicates: () => void;
  onJumpToPendingApprovals: () => void;
  onSuccess: (msg: string) => void;
  onGlobalRefresh: () => Promise<void>;
}

const DATA_QUALITY_FILTER_OPTIONS: { id: DataQualityIssueType; label: string }[] = [
  { id: 'all', label: 'All Records' },
  { id: 'complete', label: 'Tier: Complete (100%)' },
  { id: 'incomplete', label: 'Tier: Incomplete' },
  { id: 'needs_investigation', label: 'Tier: Needs Investigation' },
  { id: 'ready_for_review', label: 'Ready for Review (Pending)' },
  { id: 'invalid_coordinates', label: 'Invalid Coordinates' },
  { id: 'invalid_names', label: 'Invalid / Generic Names' },
  { id: 'outdated_listings', label: 'Outdated Listings (90+ days)' },
  { id: 'incomplete_categories', label: 'Incomplete Categories' },
  { id: 'missing_address', label: 'Missing Address' },
  { id: 'missing_city', label: 'Missing City' },
  { id: 'missing_district', label: 'Missing District' },
  { id: 'missing_state', label: 'Missing State' },
  { id: 'missing_pincode', label: 'Missing PIN Code' },
  { id: 'missing_phone', label: 'Missing Phone' },
  { id: 'missing_website', label: 'Missing Website' },
  { id: 'missing_opening_hours', label: 'Missing Opening Hours' },
  { id: 'missing_coordinates', label: 'Missing Coordinates' },
  { id: 'missing_category', label: 'Uncategorized / Other Category' },
];

const getTierBadgeStyle = (tier?: DataQualityTier): string => {
  if (tier === 'Complete') return 'bg-success-container text-on-success-container';
  if (tier === 'Needs Investigation') return 'bg-light-error-container text-light-on-error-container';
  return 'bg-warning-container text-on-warning-container';
};

export const DataQualitySection: React.FC<DataQualitySectionProps> = ({
  refreshTrigger,
  categories,
  dataSources,
  onViewShop,
  onEditShop,
  onJumpToLocationVerification,
  onJumpToDuplicates,
  onJumpToPendingApprovals,
  onSuccess,
  onGlobalRefresh,
}) => {
  const [issueType, setIssueType] = useState<DataQualityIssueType>('all');
  const [dataSourceFilter, setDataSourceFilter] = useState('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<DataQualitySummary | null>(null);
  const [rows, setRows] = useState<Shop[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Selection & Exporting
  const [selectedMap, setSelectedMap] = useState<Record<string, Shop>>({});
  const [exportingCsv, setExportingCsv] = useState(false);

  // Investigation Modal
  const [investigationTargetIds, setInvestigationTargetIds] = useState<string[] | null>(null);
  const [investigationMode, setInvestigationMode] = useState<'flag' | 'clear'>('flag');
  const [investigationNoteInput, setInvestigationNoteInput] = useState('');
  const [savingInvestigation, setSavingInvestigation] = useState(false);

  // Bulk Edit Modal
  const [bulkEditOpen, setBulkEditOpen] = useState(false);
  const [bulkApplyCategory, setBulkApplyCategory] = useState(false);
  const [bulkCategoryId, setBulkCategoryId] = useState('');
  const [bulkApplyArea, setBulkApplyArea] = useState(false);
  const [bulkArea, setBulkArea] = useState('');
  const [bulkApplyCity, setBulkApplyCity] = useState(false);
  const [bulkCity, setBulkCity] = useState('');
  const [bulkApplyDistrict, setBulkApplyDistrict] = useState(false);
  const [bulkDistrict, setBulkDistrict] = useState('');
  const [bulkApplyState, setBulkApplyState] = useState(false);
  const [bulkState, setBulkState] = useState('');
  const [bulkApplyPinCode, setBulkApplyPinCode] = useState(false);
  const [bulkPinCode, setBulkPinCode] = useState('');
  const [bulkApplyOpeningHours, setBulkApplyOpeningHours] = useState(false);
  const [bulkOpeningHours, setBulkOpeningHours] = useState('');
  const [bulkApplyWebsite, setBulkApplyWebsite] = useState(false);
  const [bulkWebsite, setBulkWebsite] = useState('');
  const [bulkApplyInvestigation, setBulkApplyInvestigation] = useState(false);
  const [bulkNeedsInvestigation, setBulkNeedsInvestigation] = useState(true);
  const [bulkInvestigationNote, setBulkInvestigationNote] = useState('');
  const [savingBulkEdit, setSavingBulkEdit] = useState(false);

  // Original vs Current Audit Comparison Modal
  const [comparingShop, setComparingShop] = useState<Shop | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearchQuery((prev) => {
        if (prev !== searchInput) setPage(1);
        return searchInput;
      });
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminGetDataQuality({
        issueType,
        dataSource: dataSourceFilter,
        q: searchQuery,
        page,
        pageSize,
      });
      setSummary(res.summary);
      setRows(res.businesses);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err: any) {
      setError(err?.message || 'Failed to load data quality report');
    } finally {
      setLoading(false);
    }
  }, [issueType, dataSourceFilter, searchQuery, page, pageSize]);

  useEffect(() => {
    load();
  }, [load, refreshTrigger]);

  const selectedList = useMemo(() => Object.values(selectedMap), [selectedMap]);
  const selectedIds = useMemo(() => selectedList.map((s) => s.id), [selectedList]);
  const allOnPageSelected = useMemo(
    () => rows.length > 0 && rows.every((row) => Boolean(selectedMap[row.id])),
    [rows, selectedMap]
  );

  const toggleSelectRow = (shop: Shop) => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (next[shop.id]) {
        delete next[shop.id];
      } else if (Object.keys(next).length < 200) {
        next[shop.id] = shop;
      }
      return next;
    });
  };

  const toggleSelectPage = () => {
    setSelectedMap((prev) => {
      const next = { ...prev };
      if (allOnPageSelected) {
        for (const r of rows) delete next[r.id];
      } else {
        for (const r of rows) {
          if (Object.keys(next).length >= 200) break;
          next[r.id] = r;
        }
      }
      return next;
    });
  };

  const handleExportCsv = async () => {
    setExportingCsv(true);
    setError(null);
    try {
      await api.adminDownloadDataQualityCsv({
        issueType,
        dataSource: dataSourceFilter,
        q: searchQuery,
      });
      onSuccess('Exported filtered Data Quality CSV (including original audit snapshots).');
    } catch (err: any) {
      setError(err?.message || 'Failed to export CSV');
    } finally {
      setExportingCsv(false);
    }
  };

  const openInvestigationModal = (ids: string[], mode: 'flag' | 'clear', existingNote = '') => {
    setInvestigationTargetIds(ids);
    setInvestigationMode(mode);
    setInvestigationNoteInput(existingNote);
  };

  const handleConfirmInvestigation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!investigationTargetIds || investigationTargetIds.length === 0) return;
    setSavingInvestigation(true);
    setError(null);
    try {
      const res = await api.adminSetInvestigationFlag({
        ids: investigationTargetIds,
        needsInvestigation: investigationMode === 'flag',
        note: investigationNoteInput.trim(),
      });
      setInvestigationTargetIds(null);
      setSelectedMap({});
      onSuccess(
        investigationMode === 'flag'
          ? `Marked ${res.updatedCount} record(s) as Needs Investigation (records preserved; status unchanged).`
          : `Cleared Needs Investigation flag on ${res.updatedCount} record(s).`
      );
      await Promise.all([load(), onGlobalRefresh()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to update investigation flag');
    } finally {
      setSavingInvestigation(false);
    }
  };

  const openBulkEditModal = () => {
    setBulkApplyCategory(false);
    setBulkCategoryId(categories[0]?.id || '');
    setBulkApplyArea(false);
    setBulkArea('');
    setBulkApplyCity(false);
    setBulkCity('');
    setBulkApplyDistrict(false);
    setBulkDistrict('');
    setBulkApplyState(false);
    setBulkState('');
    setBulkApplyPinCode(false);
    setBulkPinCode('');
    setBulkApplyOpeningHours(false);
    setBulkOpeningHours('');
    setBulkApplyWebsite(false);
    setBulkWebsite('');
    setBulkApplyInvestigation(false);
    setBulkNeedsInvestigation(true);
    setBulkInvestigationNote('');
    setBulkEditOpen(true);
  };

  const handleConfirmBulkEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedIds.length === 0) return;

    const payload: Parameters<typeof api.adminBulkEditBusinesses>[0] = {
      ids: selectedIds,
    };
    let fieldCount = 0;

    if (bulkApplyCategory && bulkCategoryId) {
      payload.categoryId = bulkCategoryId;
      fieldCount += 1;
    }
    if (bulkApplyArea) {
      payload.area = bulkArea.trim();
      fieldCount += 1;
    }
    if (bulkApplyCity) {
      payload.city = bulkCity.trim();
      fieldCount += 1;
    }
    if (bulkApplyDistrict) {
      payload.district = bulkDistrict.trim();
      fieldCount += 1;
    }
    if (bulkApplyState) {
      payload.state = bulkState.trim();
      fieldCount += 1;
    }
    if (bulkApplyPinCode) {
      payload.pinCode = bulkPinCode.trim();
      fieldCount += 1;
    }
    if (bulkApplyOpeningHours) {
      payload.openingHours = bulkOpeningHours.trim();
      fieldCount += 1;
    }
    if (bulkApplyWebsite) {
      payload.website = bulkWebsite.trim();
      fieldCount += 1;
    }
    if (bulkApplyInvestigation) {
      payload.needsInvestigation = bulkNeedsInvestigation;
      payload.investigationNote = bulkInvestigationNote.trim();
      fieldCount += 1;
    }

    if (fieldCount === 0) {
      setError('Select at least one field checkbox to update in bulk.');
      return;
    }

    setSavingBulkEdit(true);
    setError(null);
    try {
      const res = await api.adminBulkEditBusinesses(payload);
      setBulkEditOpen(false);
      setSelectedMap({});
      onSuccess(
        `Bulk updated ${res.updatedCount} record(s)${res.failedCount > 0 ? ` (${res.failedCount} failed)` : ''}. Original snapshots preserved for audit.`
      );
      await Promise.all([load(), onGlobalRefresh()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to apply bulk edit');
    } finally {
      setSavingBulkEdit(false);
    }
  };

  const kpiCards: {
    id: string;
    label: string;
    count: number;
    tone: string;
    filterIssue?: DataQualityIssueType;
    onClick?: () => void;
  }[] = [
    {
      id: 'all',
      label: 'Total Records',
      count: summary?.totalBusinesses ?? 0,
      tone: 'text-light-on-surface',
      filterIssue: 'all',
    },
    {
      id: 'complete',
      label: 'Complete Records',
      count: summary?.completeRecords ?? 0,
      tone: 'text-light-secondary',
      filterIssue: 'complete',
    },
    {
      id: 'incomplete',
      label: 'Incomplete Records',
      count: summary?.incompleteRecords ?? 0,
      tone: 'text-light-primary',
      filterIssue: 'incomplete',
    },
    {
      id: 'needs_investigation',
      label: 'Needs Investigation',
      count: summary?.needsInvestigationRecords ?? 0,
      tone: 'text-light-error',
      filterIssue: 'needs_investigation',
    },
    {
      id: 'missing_address',
      label: 'Missing Address',
      count: summary?.missingAddress ?? 0,
      tone: 'text-light-secondary',
      filterIssue: 'missing_address',
    },
    {
      id: 'missing_pincode',
      label: 'Missing PIN Code',
      count: summary?.missingPinCode ?? 0,
      tone: 'text-light-secondary',
      filterIssue: 'missing_pincode',
    },
    {
      id: 'missing_coordinates',
      label: 'Missing Location',
      count: summary?.missingLocationRecords ?? summary?.missingCoordinates ?? 0,
      tone: 'text-light-primary',
      filterIssue: 'missing_coordinates',
    },
    {
      id: 'invalid_coordinates',
      label: 'Invalid Coordinates',
      count: summary?.invalidCoordinates ?? 0,
      tone: 'text-light-error',
      filterIssue: 'invalid_coordinates',
    },
    {
      id: 'possible_duplicates',
      label: 'Possible Duplicates',
      count: summary?.possibleDuplicates ?? 0,
      tone: 'text-light-primary',
      onClick: onJumpToDuplicates,
    },
    {
      id: 'ready_for_review',
      label: 'Ready for Review',
      count: summary?.readyForReviewRecords ?? 0,
      tone: 'text-light-secondary',
      filterIssue: 'ready_for_review',
    },
    {
      id: 'invalid_names',
      label: 'Invalid Names',
      count: summary?.invalidNames ?? 0,
      tone: 'text-light-error',
      filterIssue: 'invalid_names',
    },
    {
      id: 'outdated_listings',
      label: 'Outdated Listings',
      count: summary?.outdatedListings ?? 0,
      tone: 'text-light-primary',
      filterIssue: 'outdated_listings',
    },
    {
      id: 'incomplete_categories',
      label: 'Incomplete Categories',
      count: summary?.incompleteCategories ?? 0,
      tone: 'text-light-primary',
      filterIssue: 'incomplete_categories',
    },
  ];

  const getDifferenceRows = (shop: Shop) => {
    const snap = shop.originalSnapshot;
    if (!snap) return [];
    const fields: { label: string; original: string; current: string }[] = [
      { label: 'Business Name', original: snap.name || '—', current: shop.name || '—' },
      { label: 'Category', original: snap.categoryName || '—', current: shop.categoryName || '—' },
      { label: 'Address', original: snap.addressLine || '—', current: shop.location?.addressLine || '—' },
      { label: 'Area / Locality', original: snap.area || '—', current: shop.location?.area || '—' },
      { label: 'City', original: snap.city || '—', current: shop.location?.city || '—' },
      { label: 'District', original: snap.district || '—', current: shop.location?.district || '—' },
      { label: 'State', original: snap.state || '—', current: shop.location?.state || '—' },
      { label: 'PIN Code', original: snap.pinCode || '—', current: shop.location?.pinCode || '—' },
      { label: 'Phone', original: snap.phone || '—', current: shop.mobileNumber || '—' },
      { label: 'Website', original: snap.website || '—', current: shop.website || '—' },
      { label: 'Opening Hours', original: snap.openingHours || '—', current: shop.openingHours || '—' },
      {
        label: 'Coordinates',
        original:
          snap.latitude !== null && snap.longitude !== null
            ? `${snap.latitude}, ${snap.longitude}`
            : '—',
        current:
          shop.location?.latitude !== null &&
          shop.location?.latitude !== undefined &&
          shop.location?.longitude !== null &&
          shop.location?.longitude !== undefined
            ? `${shop.location.latitude}, ${shop.location.longitude}`
            : '—',
      },
    ];
    return fields.map((f) => ({ ...f, changed: f.original !== f.current }));
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Summary KPI Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {kpiCards.map((card) => {
          const isActive = card.filterIssue && issueType === card.filterIssue;
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => {
                if (card.onClick) {
                  card.onClick();
                } else if (card.filterIssue) {
                  setIssueType((prev) =>
                    prev === card.filterIssue && card.filterIssue !== 'all' ? 'all' : card.filterIssue!
                  );
                  setPage(1);
                }
              }}
              className={`text-left rounded-md p-4 border transition-colors cursor-pointer ${
                isActive
                  ? 'bg-light-secondary-container/50 border-light-primary'
                  : 'bg-light-surface border-light-outline-variant hover:border-light-primary'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-body text-body-sm text-light-on-surface-variant">{card.label}</p>
                {card.id === 'possible_duplicates' && (
                  <span className="material-symbols-outlined text-title-sm text-light-primary" aria-hidden="true">
                    open_in_new
                  </span>
                )}
              </div>
              <p className={`font-headline text-headline-md tabular-nums mt-1 ${card.tone}`}>
                {loading && !summary ? '—' : card.count.toLocaleString()}
              </p>
            </button>
          );
        })}
      </div>

      {/* Missing Field Breakdown Pills */}
      {summary && (
        <div className="bg-light-surface border border-light-outline-variant rounded-md px-4 py-3 flex flex-wrap items-center gap-2">
          <span className="font-label text-label-sm text-light-on-surface-variant mr-1">
            Quick field filters:
          </span>
          {(
            [
              { id: 'missing_address', label: 'Address', count: summary.missingAddress },
              { id: 'missing_city', label: 'City', count: summary.missingCity },
              { id: 'missing_district', label: 'District', count: summary.missingDistrict },
              { id: 'missing_state', label: 'State', count: summary.missingState },
              { id: 'missing_pincode', label: 'PIN', count: summary.missingPinCode },
              { id: 'missing_phone', label: 'Phone', count: summary.missingPhone },
              { id: 'missing_website', label: 'Website', count: summary.missingWebsite },
              { id: 'missing_opening_hours', label: 'Hours', count: summary.missingOpeningHours },
              { id: 'missing_coordinates', label: 'Coordinates', count: summary.missingCoordinates },
              { id: 'missing_category', label: 'Category', count: summary.missingCategory },
              { id: 'invalid_names', label: 'Invalid Name', count: summary.invalidNames },
              { id: 'outdated_listings', label: 'Outdated', count: summary.outdatedListings },
              { id: 'incomplete_categories', label: 'Incomplete Cat.', count: summary.incompleteCategories },
            ] as { id: DataQualityIssueType; label: string; count: number }[]
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setIssueType((prev) => (prev === f.id ? 'all' : f.id));
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded font-label text-label-sm cursor-pointer transition-colors ${
                issueType === f.id
                  ? 'bg-light-primary text-light-on-primary'
                  : 'bg-light-surface-container-low border border-light-outline-variant text-light-on-surface-variant hover:border-light-primary'
              }`}
            >
              No {f.label} ({f.count.toLocaleString()})
            </button>
          ))}
        </div>
      )}

      <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col">
        <div className="p-5 border-b border-light-outline-variant flex flex-col gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Data Quality Center
              </h2>
              <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                Audit completeness across {(summary?.totalBusinesses ?? 0).toLocaleString()} listings.
                Missing optional fields are never auto-guessed or auto-rejected, and original imported values remain preserved for audit.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                disabled={exportingCsv || loading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low disabled:opacity-50 cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  download
                </span>
                <span>{exportingCsv ? 'Exporting CSV...' : 'Export Filtered CSV'}</span>
              </button>
              <button
                type="button"
                onClick={onJumpToLocationVerification}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  pin_drop
                </span>
                <span>Location Verification</span>
              </button>
              <button
                type="button"
                onClick={onJumpToPendingApprovals}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-secondary hover:bg-light-surface-container-low cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  fact_check
                </span>
                <span>Pending Approvals</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Quality Tier / Missing Field
              </span>
              <select
                value={issueType}
                onChange={(e) => {
                  setIssueType(e.target.value as DataQualityIssueType);
                  setPage(1);
                }}
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm focus:border-light-primary focus:outline-none"
              >
                {DATA_QUALITY_FILTER_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Original Data Source
              </span>
              <select
                value={dataSourceFilter}
                onChange={(e) => {
                  setDataSourceFilter(e.target.value);
                  setPage(1);
                }}
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm focus:border-light-primary focus:outline-none"
              >
                <option value="all">All Data Sources</option>
                {dataSources.map((ds) => (
                  <option key={ds} value={ds}>
                    {ds}
                  </option>
                ))}
              </select>
            </label>

            <label className="flex flex-col gap-1 lg:col-span-2">
              <span className="font-label text-label-sm text-light-on-surface-variant">
                Search Records
              </span>
              <input
                type="search"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search business name, address, city, PIN, or OSM ID..."
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm w-full focus:border-light-primary focus:outline-none"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              Showing {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(total, page * pageSize)} of{' '}
              <strong className="text-light-on-surface">{total.toLocaleString()}</strong> matching records
            </p>
            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 bg-light-secondary-container/40 border border-light-primary/30 rounded px-3 py-1.5">
                <span className="font-label text-label-sm text-light-on-surface tabular-nums">
                  {selectedIds.length} selected
                </span>
                <button
                  type="button"
                  onClick={openBulkEditModal}
                  className="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer"
                >
                  Bulk Edit Selected
                </button>
                <button
                  type="button"
                  onClick={() => openInvestigationModal(selectedIds, 'flag')}
                  className="px-2.5 py-1 rounded border border-light-error text-light-error font-label text-label-sm cursor-pointer"
                >
                  Flag Needs Investigation
                </button>
                <button
                  type="button"
                  onClick={() => openInvestigationModal(selectedIds, 'clear')}
                  className="px-2.5 py-1 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm cursor-pointer"
                >
                  Clear Flag
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedMap({})}
                  className="px-2 py-1 font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
                >
                  Clear Selection
                </button>
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="m-4 px-4 py-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="p-10 text-center font-body text-body-md text-light-on-surface-variant">
            Scanning business data quality metrics...
          </div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center font-body text-body-md text-light-on-surface-variant">
            No records match the selected data quality filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-3 py-3 w-10">
                    <input
                      type="checkbox"
                      aria-label="Select all records on this page"
                      checked={allOnPageSelected}
                      onChange={toggleSelectPage}
                      className="cursor-pointer"
                    />
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                    Business &amp; Source
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                    Completeness &amp; Tier
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                    Location &amp; Contact
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                    Missing Fields &amp; Notes
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {rows.map((shop) => {
                  const score = shop.completenessScore ?? 0;
                  const tier = shop.dataQualityStatus ?? 'Incomplete';
                  const missing = shop.missingFields ?? [];
                  const isSelected = Boolean(selectedMap[shop.id]);
                  const hasCoords =
                    shop.location?.latitude !== null &&
                    shop.location?.latitude !== undefined &&
                    shop.location?.longitude !== null &&
                    shop.location?.longitude !== undefined;

                  return (
                    <tr
                      key={shop.id}
                      className={`hover:bg-light-surface-container-low/50 ${
                        isSelected ? 'bg-light-secondary-container/20' : ''
                      }`}
                    >
                      <td className="px-3 py-3.5 align-top">
                        <input
                          type="checkbox"
                          aria-label={`Select ${shop.name}`}
                          checked={isSelected}
                          onChange={() => toggleSelectRow(shop)}
                          className="cursor-pointer mt-1"
                        />
                      </td>
                      <td className="px-4 py-3.5 align-top min-w-[200px]">
                        <button
                          type="button"
                          onClick={() => onViewShop(shop)}
                          className="text-left font-title text-title-sm text-light-on-surface hover:text-light-primary cursor-pointer"
                        >
                          {shop.name}
                        </button>
                        <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                          {shop.categoryName || 'Uncategorized'} ·{' '}
                          <span className="capitalize">{shop.status}</span>
                        </p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1">
                          <span className="px-1.5 py-0.5 rounded bg-light-surface-container text-light-on-surface-variant font-mono text-label-sm">
                            {shop.dataSource || 'Manual'}
                            {shop.osmId ? ` · ${shop.osmId}` : ''}
                          </span>
                          {shop.originalSnapshot && (
                            <button
                              type="button"
                              onClick={() => setComparingShop(shop)}
                              className="px-1.5 py-0.5 rounded border border-light-outline-variant text-light-primary font-label text-label-sm hover:bg-light-surface-container-low cursor-pointer"
                            >
                              Original vs Current
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3.5 align-top whitespace-nowrap min-w-[165px]">
                        <div className="flex items-center gap-2">
                          <div className="w-20 h-2 rounded-full bg-light-surface-container overflow-hidden">
                            <div
                              className={`h-full ${
                                score === 100
                                  ? 'bg-light-secondary'
                                  : score >= 60
                                  ? 'bg-light-primary'
                                  : 'bg-light-error'
                              }`}
                              style={{ width: `${score}%` }}
                            />
                          </div>
                          <span className="font-mono text-label-sm text-light-on-surface tabular-nums">
                            {score}%
                          </span>
                        </div>
                        <span
                          className={`inline-block mt-1.5 px-2 py-0.5 rounded-full font-label text-label-sm ${getTierBadgeStyle(
                            tier
                          )}`}
                        >
                          {tier}
                        </span>
                      </td>
                      <td className="px-4 py-3.5 align-top font-body text-body-sm text-light-on-surface-variant min-w-[200px]">
                        <p className="text-light-on-surface">
                          {[shop.location?.city, shop.location?.state].filter(Boolean).join(', ') || 'No city/state'}
                          {shop.location?.pinCode ? ` · PIN ${shop.location.pinCode}` : ''}
                        </p>
                        <p className="text-light-on-surface-variant truncate max-w-[230px]">
                          {shop.location?.addressLine || 'No street address'}
                        </p>
                        <p className="text-light-on-surface-variant mt-0.5">
                          Phone: {shop.mobileNumber || '—'}
                        </p>
                        {shop.hasInvalidCoordinates ? (
                          <p className="font-mono text-label-sm text-light-error mt-0.5">
                            Invalid coords: {shop.location?.latitude ?? 'null'},{' '}
                            {shop.location?.longitude ?? 'null'}
                          </p>
                        ) : hasCoords ? (
                          <p className="font-mono text-label-sm text-light-primary mt-0.5">
                            {Number(shop.location?.latitude).toFixed(4)},{' '}
                            {Number(shop.location?.longitude).toFixed(4)}
                          </p>
                        ) : null}
                      </td>
                      <td className="px-4 py-3.5 align-top max-w-xs">
                        {missing.length === 0 && !shop.hasInvalidCoordinates ? (
                          <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                            All 10 core fields present
                          </span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {shop.hasInvalidCoordinates && (
                              <span className="px-2 py-0.5 rounded bg-light-error-container text-light-on-error-container font-label text-label-sm">
                                Invalid Coordinates
                              </span>
                            )}
                            {missing.map((field) => (
                              <span
                                key={field}
                                className="px-2 py-0.5 rounded bg-warning-container text-on-warning-container font-label text-label-sm"
                              >
                                Missing {field}
                              </span>
                            ))}
                          </div>
                        )}
                        {shop.needsInvestigation && (
                          <p className="mt-1.5 font-body text-body-sm text-light-error">
                            Investigation: {shop.investigationNote || 'Flagged for manual review'}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top text-right whitespace-nowrap space-x-1">
                        <button
                          type="button"
                          onClick={() => onViewShop(shop)}
                          className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm cursor-pointer"
                        >
                          View
                        </button>
                        <button
                          type="button"
                          onClick={() => onEditShop(shop)}
                          className="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer"
                        >
                          Edit
                        </button>
                        {shop.needsInvestigation ? (
                          <button
                            type="button"
                            onClick={() => openInvestigationModal([shop.id], 'clear')}
                            className="px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-secondary cursor-pointer"
                          >
                            Clear Flag
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              openInvestigationModal(
                                [shop.id],
                                'flag',
                                shop.investigationNote || ''
                              )
                            }
                            className="px-2.5 py-1 rounded border border-light-error text-light-error font-label text-label-sm cursor-pointer"
                          >
                            Flag
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-5 py-4 border-t border-light-outline-variant flex items-center justify-between gap-3 bg-light-surface-container-low/50">
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              Page {page} of {totalPages.toLocaleString()}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Mark / Clear Needs Investigation Modal */}
      {investigationTargetIds && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg flex flex-col gap-4">
            <h3 className="font-headline text-headline-sm text-light-on-surface">
              {investigationMode === 'flag'
                ? `Flag ${investigationTargetIds.length} record(s) for investigation`
                : `Clear investigation flag on ${investigationTargetIds.length} record(s)`}
            </h3>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              {investigationMode === 'flag'
                ? 'Flagging marks records as Needs Investigation without rejecting or deleting them, and without modifying original imported values.'
                : 'Clearing the flag moves records back to Complete or Incomplete depending on their filled fields.'}
            </p>
            <form onSubmit={handleConfirmInvestigation} className="flex flex-col gap-3">
              {investigationMode === 'flag' && (
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Investigation note (optional)
                  </span>
                  <textarea
                    rows={3}
                    value={investigationNoteInput}
                    onChange={(e) => setInvestigationNoteInput(e.target.value)}
                    placeholder="e.g. Coordinates point outside district boundary, verify street address"
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                  />
                </label>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setInvestigationTargetIds(null)}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingInvestigation}
                  className={`px-4 py-2 rounded font-label text-label-sm disabled:opacity-50 cursor-pointer ${
                    investigationMode === 'flag'
                      ? 'bg-light-error text-light-on-error'
                      : 'bg-light-primary text-light-on-primary'
                  }`}
                >
                  {savingInvestigation
                    ? 'Saving...'
                    : investigationMode === 'flag'
                    ? 'Mark Needs Investigation'
                    : 'Clear Investigation Flag'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Edit Selected Records Modal */}
      {bulkEditOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-2xl bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg my-8 max-h-[90vh] overflow-y-auto flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-light-outline-variant">
              <div>
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  Bulk Edit {selectedIds.length} Selected Business Record(s)
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Check only the fields you want to update. Unchecked fields remain unchanged, and original imported values are snapshot-preserved before saving.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkEditOpen(false)}
                className="p-1 text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleConfirmBulkEdit} className="flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3 rounded border border-light-outline-variant flex flex-col gap-2">
                  <label className="flex items-center gap-2 font-label text-label-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkApplyCategory}
                      onChange={(e) => setBulkApplyCategory(e.target.checked)}
                    />
                    <span>Update Category</span>
                  </label>
                  <select
                    disabled={!bulkApplyCategory}
                    value={bulkCategoryId}
                    onChange={(e) => setBulkCategoryId(e.target.value)}
                    className="rounded border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm disabled:opacity-50"
                  >
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="p-3 rounded border border-light-outline-variant flex flex-col gap-2">
                  <label className="flex items-center gap-2 font-label text-label-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkApplyArea}
                      onChange={(e) => setBulkApplyArea(e.target.checked)}
                    />
                    <span>Update Area / Locality</span>
                  </label>
                  <input
                    type="text"
                    disabled={!bulkApplyArea}
                    value={bulkArea}
                    onChange={(e) => setBulkArea(e.target.value)}
                    placeholder="e.g. Indiranagar"
                    className="rounded border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm disabled:opacity-50"
                  />
                </div>

                <div className="p-3 rounded border border-light-outline-variant flex flex-col gap-2">
                  <label className="flex items-center gap-2 font-label text-label-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkApplyCity}
                      onChange={(e) => setBulkApplyCity(e.target.checked)}
                    />
                    <span>Update City</span>
                  </label>
                  <input
                    type="text"
                    disabled={!bulkApplyCity}
                    value={bulkCity}
                    onChange={(e) => setBulkCity(e.target.value)}
                    placeholder="e.g. Bengaluru"
                    className="rounded border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm disabled:opacity-50"
                  />
                </div>

                <div className="p-3 rounded border border-light-outline-variant flex flex-col gap-2">
                  <label className="flex items-center gap-2 font-label text-label-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkApplyDistrict}
                      onChange={(e) => setBulkApplyDistrict(e.target.checked)}
                    />
                    <span>Update District</span>
                  </label>
                  <input
                    type="text"
                    disabled={!bulkApplyDistrict}
                    value={bulkDistrict}
                    onChange={(e) => setBulkDistrict(e.target.value)}
                    placeholder="e.g. Bengaluru Urban"
                    className="rounded border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm disabled:opacity-50"
                  />
                </div>

                <div className="p-3 rounded border border-light-outline-variant flex flex-col gap-2">
                  <label className="flex items-center gap-2 font-label text-label-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkApplyState}
                      onChange={(e) => setBulkApplyState(e.target.checked)}
                    />
                    <span>Update State</span>
                  </label>
                  <input
                    type="text"
                    disabled={!bulkApplyState}
                    value={bulkState}
                    onChange={(e) => setBulkState(e.target.value)}
                    placeholder="e.g. Karnataka"
                    className="rounded border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm disabled:opacity-50"
                  />
                </div>

                <div className="p-3 rounded border border-light-outline-variant flex flex-col gap-2">
                  <label className="flex items-center gap-2 font-label text-label-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkApplyPinCode}
                      onChange={(e) => setBulkApplyPinCode(e.target.checked)}
                    />
                    <span>Update PIN Code</span>
                  </label>
                  <input
                    type="text"
                    disabled={!bulkApplyPinCode}
                    value={bulkPinCode}
                    onChange={(e) => setBulkPinCode(e.target.value)}
                    placeholder="e.g. 560038"
                    className="rounded border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm disabled:opacity-50"
                  />
                </div>

                <div className="p-3 rounded border border-light-outline-variant flex flex-col gap-2">
                  <label className="flex items-center gap-2 font-label text-label-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkApplyOpeningHours}
                      onChange={(e) => setBulkApplyOpeningHours(e.target.checked)}
                    />
                    <span>Update Opening Hours</span>
                  </label>
                  <input
                    type="text"
                    disabled={!bulkApplyOpeningHours}
                    value={bulkOpeningHours}
                    onChange={(e) => setBulkOpeningHours(e.target.value)}
                    placeholder="Mon-Sat: 9 AM - 9 PM"
                    className="rounded border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm disabled:opacity-50"
                  />
                </div>

                <div className="p-3 rounded border border-light-outline-variant flex flex-col gap-2">
                  <label className="flex items-center gap-2 font-label text-label-sm cursor-pointer">
                    <input
                      type="checkbox"
                      checked={bulkApplyWebsite}
                      onChange={(e) => setBulkApplyWebsite(e.target.checked)}
                    />
                    <span>Update Website URL</span>
                  </label>
                  <input
                    type="url"
                    disabled={!bulkApplyWebsite}
                    value={bulkWebsite}
                    onChange={(e) => setBulkWebsite(e.target.value)}
                    placeholder="https://example.com"
                    className="rounded border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="p-3 rounded border border-light-outline-variant flex flex-col gap-2">
                <label className="flex items-center gap-2 font-label text-label-sm cursor-pointer">
                  <input
                    type="checkbox"
                    checked={bulkApplyInvestigation}
                    onChange={(e) => setBulkApplyInvestigation(e.target.checked)}
                  />
                  <span>Update Needs Investigation Flag</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <select
                    disabled={!bulkApplyInvestigation}
                    value={bulkNeedsInvestigation ? 'true' : 'false'}
                    onChange={(e) => setBulkNeedsInvestigation(e.target.value === 'true')}
                    className="rounded border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm disabled:opacity-50"
                  >
                    <option value="true">Mark Needs Investigation</option>
                    <option value="false">Clear Investigation Flag</option>
                  </select>
                  <input
                    type="text"
                    disabled={!bulkApplyInvestigation || !bulkNeedsInvestigation}
                    value={bulkInvestigationNote}
                    onChange={(e) => setBulkInvestigationNote(e.target.value)}
                    placeholder="Optional investigation note"
                    className="sm:col-span-2 rounded border border-light-outline-variant px-2.5 py-1.5 font-body text-body-sm disabled:opacity-50"
                  />
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-light-outline-variant">
                <button
                  type="button"
                  onClick={() => setBulkEditOpen(false)}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-sm cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingBulkEdit}
                  className="px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-sm disabled:opacity-50 cursor-pointer"
                >
                  {savingBulkEdit ? 'Applying...' : `Apply Bulk Edit (${selectedIds.length})`}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Original vs Current Audit Comparison Modal */}
      {comparingShop && comparingShop.originalSnapshot && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-3xl bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg my-8 max-h-[90vh] overflow-y-auto flex flex-col gap-4">
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-light-outline-variant">
              <div>
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  Original vs Current Values · {comparingShop.name}
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                  Source: {comparingShop.originalSnapshot.dataSource || comparingShop.dataSource || 'Manual'}
                  {comparingShop.originalSnapshot.osmId ? ` · ${comparingShop.originalSnapshot.osmId}` : ''} ·
                  Snapshot captured {new Date(comparingShop.originalSnapshot.capturedAt).toLocaleString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setComparingShop(null)}
                className="p-1 text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="overflow-x-auto border border-light-outline-variant rounded">
              <table className="w-full text-left border-collapse font-body text-body-sm">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-3 py-2 font-label text-label-sm">Field</th>
                    <th className="px-3 py-2 font-label text-label-sm">Original Imported Value</th>
                    <th className="px-3 py-2 font-label text-label-sm">Current Corrected Value</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {getDifferenceRows(comparingShop).map((row) => (
                    <tr
                      key={row.label}
                      className={row.changed ? 'bg-light-secondary-container/25' : ''}
                    >
                      <td className="px-3 py-2 font-label text-label-sm text-light-on-surface">
                        {row.label}
                        {row.changed && (
                          <span className="ml-1.5 px-1.5 py-0.5 rounded bg-light-primary text-light-on-primary text-[10px]">
                            Modified
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-light-on-surface-variant break-words">
                        {row.original}
                      </td>
                      <td className="px-3 py-2 text-light-on-surface break-words">
                        {row.current}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setComparingShop(null)}
                className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 2. Location Verification                                                   */
/* -------------------------------------------------------------------------- */

interface LocationVerificationSectionProps {
  refreshTrigger: number;
  onSuccess: (msg: string) => void;
  onGlobalRefresh: () => Promise<void>;
}

export const LocationVerificationSection: React.FC<LocationVerificationSectionProps> = ({
  refreshTrigger,
  onSuccess,
  onGlobalRefresh,
}) => {
  const [filter, setFilter] = useState<LocationVerificationFilter>('missing_coordinates');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<LocationVerificationSummary | null>(null);
  const [rows, setRows] = useState<Shop[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Location editor modal state
  const [editingShop, setEditingShop] = useState<Shop | null>(null);
  const [locAddress, setLocAddress] = useState('');
  const [locArea, setLocArea] = useState('');
  const [locCity, setLocCity] = useState('');
  const [locDistrict, setLocDistrict] = useState('');
  const [locState, setLocState] = useState('');
  const [locPinCode, setLocPinCode] = useState('');
  const [locLat, setLocLat] = useState('');
  const [locLng, setLocLng] = useState('');
  const [locMapsUrl, setLocMapsUrl] = useState('');
  const [savingLoc, setSavingLoc] = useState(false);

  // Controlled geocoding candidates
  const [geocodeLoading, setGeocodeLoading] = useState(false);
  const [geocodeError, setGeocodeError] = useState<string | null>(null);
  const [geocodeCandidates, setGeocodeCandidates] = useState<GeocodeCandidate[]>([]);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearchQuery((prev) => {
        if (prev !== searchInput) setPage(1);
        return searchInput;
      });
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminGetLocationVerification({
        filter,
        q: searchQuery,
        page,
        pageSize,
      });
      setSummary(res.summary);
      setRows(res.businesses);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err: any) {
      setError(err?.message || 'Failed to load location verification queue');
    } finally {
      setLoading(false);
    }
  }, [filter, searchQuery, page, pageSize]);

  useEffect(() => {
    load();
  }, [load, refreshTrigger]);

  const openLocationEditor = (shop: Shop) => {
    setEditingShop(shop);
    setLocAddress(shop.location?.addressLine || '');
    setLocArea(shop.location?.area || '');
    setLocCity(shop.location?.city || '');
    setLocDistrict(shop.location?.district || '');
    setLocState(shop.location?.state || '');
    setLocPinCode(shop.location?.pinCode || '');
    setLocLat(
      shop.location?.latitude !== null && shop.location?.latitude !== undefined
        ? String(shop.location.latitude)
        : ''
    );
    setLocLng(
      shop.location?.longitude !== null && shop.location?.longitude !== undefined
        ? String(shop.location.longitude)
        : ''
    );
    setLocMapsUrl(shop.location?.googleMapsUrl || '');
    setGeocodeCandidates([]);
    setGeocodeError(null);
  };

  const handleSuggestCoordinates = async () => {
    if (!editingShop) return;
    setGeocodeLoading(true);
    setGeocodeError(null);
    setGeocodeCandidates([]);
    try {
      const res = await api.adminGeocodeBusiness(editingShop.id, {
        addressLine: locAddress.trim(),
        area: locArea.trim(),
        city: locCity.trim(),
        district: locDistrict.trim(),
        state: locState.trim(),
        pinCode: locPinCode.trim(),
      });
      setGeocodeCandidates(res.candidates);
      if (res.candidates.length === 0) {
        setGeocodeError(`No coordinate matches returned for "${res.query}".`);
      }
    } catch (err: any) {
      setGeocodeError(err?.message || 'Geocoding failed');
    } finally {
      setGeocodeLoading(false);
    }
  };

  const handleSaveLocation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingShop) return;
    setSavingLoc(true);
    setError(null);
    try {
      const parsedLat = locLat.trim() ? Number(locLat.trim()) : null;
      const parsedLng = locLng.trim() ? Number(locLng.trim()) : null;
      if ((locLat.trim() && Number.isNaN(parsedLat)) || (locLng.trim() && Number.isNaN(parsedLng))) {
        setError('Latitude and longitude must be valid decimal numbers.');
        setSavingLoc(false);
        return;
      }
      await api.adminVerifyBusinessLocation(editingShop.id, {
        addressLine: locAddress.trim(),
        area: locArea.trim(),
        city: locCity.trim(),
        district: locDistrict.trim(),
        state: locState.trim(),
        pinCode: locPinCode.trim(),
        latitude: parsedLat,
        longitude: parsedLng,
        googleMapsUrl: locMapsUrl.trim(),
      });
      const savedName = editingShop.name;
      setEditingShop(null);
      onSuccess(`Verified and saved location details for "${savedName}".`);
      await Promise.all([load(), onGlobalRefresh()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to save business location');
    } finally {
      setSavingLoc(false);
    }
  };

  const filterTabs: { id: LocationVerificationFilter; label: string; count: number }[] = [
    {
      id: 'missing_coordinates',
      label: 'Missing Coordinates',
      count: summary?.missingCoordinates ?? 0,
    },
    {
      id: 'missing_pincode',
      label: 'Missing PIN Code',
      count: summary?.missingPinCode ?? 0,
    },
    {
      id: 'missing_city_area',
      label: 'Missing City / Area',
      count: summary?.missingCityOrArea ?? 0,
    },
    {
      id: 'has_coordinates',
      label: 'Has Coordinates',
      count: summary?.withCoordinates ?? 0,
    },
    {
      id: 'all',
      label: 'All Businesses',
      count: summary?.totalBusinesses ?? 0,
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
          <p className="font-body text-body-sm text-light-on-surface-variant">With Coordinates</p>
          <p className="font-headline text-headline-md text-light-primary tabular-nums mt-1">
            {loading && !summary ? '—' : (summary?.withCoordinates ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
          <p className="font-body text-body-sm text-light-on-surface-variant">Missing Coordinates</p>
          <p className="font-headline text-headline-md text-light-error tabular-nums mt-1">
            {loading && !summary ? '—' : (summary?.missingCoordinates ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
          <p className="font-body text-body-sm text-light-on-surface-variant">Missing PIN Code</p>
          <p className="font-headline text-headline-md text-light-secondary tabular-nums mt-1">
            {loading && !summary ? '—' : (summary?.missingPinCode ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
          <p className="font-body text-body-sm text-light-on-surface-variant">Missing City / Area</p>
          <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-1">
            {loading && !summary ? '—' : (summary?.missingCityOrArea ?? 0).toLocaleString()}
          </p>
        </div>
      </div>

      <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col">
        <div className="p-5 border-b border-light-outline-variant flex flex-col gap-4">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Location Verification
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Validate geographic coordinates, PIN codes, city/area names, and Google Maps links directly on Supabase records.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {filterTabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setFilter(tab.id);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded font-label text-label-sm cursor-pointer ${
                    filter === tab.id
                      ? 'bg-light-primary text-light-on-primary'
                      : 'border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low'
                  }`}
                >
                  {tab.label} ({tab.count.toLocaleString()})
                </button>
              ))}
            </div>
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search business, area, city, PIN..."
              className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm w-full sm:w-64 focus:border-light-primary focus:outline-none"
            />
          </div>

          <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            Showing {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(total, page * pageSize)} of{' '}
            <strong className="text-light-on-surface">{total.toLocaleString()}</strong> records
          </p>
        </div>

        {error && (
          <div className="m-4 px-4 py-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="p-10 text-center font-body text-body-md text-light-on-surface-variant">
            Loading location verification queue...
          </div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center font-body text-body-md text-light-on-surface-variant">
            No businesses match this location verification filter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                <tr>
                  <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                    Business
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                    Address &amp; Locality
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                    City / PIN
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                    Coordinates
                  </th>
                  <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant text-right">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant">
                {rows.map((shop) => {
                  const mapsUrl = buildGoogleMapsLink(shop);
                  const hasCoords =
                    shop.location?.latitude !== null &&
                    shop.location?.latitude !== undefined &&
                    shop.location?.longitude !== null &&
                    shop.location?.longitude !== undefined;
                  return (
                    <tr key={shop.id} className="hover:bg-light-surface-container-low/50">
                      <td className="px-4 py-3.5 align-top min-w-[180px]">
                        <p className="font-title text-title-sm text-light-on-surface">{shop.name}</p>
                        <p className="font-label text-label-sm capitalize text-light-on-surface-variant mt-0.5">
                          {shop.status} · {shop.dataSource || 'Manual'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top font-body text-body-sm text-light-on-surface-variant max-w-xs">
                        <p>{shop.location?.addressLine || 'No street address'}</p>
                        <p className="text-light-outline">
                          {[shop.location?.area, shop.location?.district, shop.location?.state]
                            .filter(Boolean)
                            .join(', ') || 'No locality'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top font-body text-body-sm whitespace-nowrap">
                        <p className="text-light-on-surface">{shop.location?.city || 'Missing city'}</p>
                        <p className="font-mono text-label-sm text-light-outline">
                          {shop.location?.pinCode ? `PIN ${shop.location.pinCode}` : 'No PIN code'}
                        </p>
                      </td>
                      <td className="px-4 py-3.5 align-top whitespace-nowrap">
                        {shop.hasInvalidCoordinates ? (
                          <span className="px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm">
                            Invalid: {shop.location?.latitude ?? 'null'}, {shop.location?.longitude ?? 'null'}
                          </span>
                        ) : hasCoords ? (
                          <span className="font-mono text-label-sm text-light-primary">
                            {Number(shop.location?.latitude).toFixed(5)},{' '}
                            {Number(shop.location?.longitude).toFixed(5)}
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm">
                            Missing coordinates
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 align-top text-right whitespace-nowrap space-x-2">
                        {mapsUrl && (
                          <a
                            href={mapsUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-secondary hover:bg-light-surface-container-low"
                          >
                            Maps
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => openLocationEditor(shop)}
                          className="px-3 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer"
                        >
                          Edit &amp; Verify Location
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-5 py-4 border-t border-light-outline-variant flex items-center justify-between gap-3 bg-light-surface-container-low/50">
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              Page {page} of {totalPages.toLocaleString()}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {editingShop && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-2xl bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between pb-3 mb-4 border-b border-light-outline-variant">
              <div>
                <h3 className="font-headline text-headline-sm text-light-on-surface">
                  Verify Location · {editingShop.name}
                </h3>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Updates address, area, PIN code, and coordinates while preserving original imported values for audit.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingShop(null)}
                aria-label="Close location modal"
                className="p-1 text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {editingShop.originalSnapshot && (
              <div className="mb-4 p-3 rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-sm">
                <p className="font-label text-label-sm text-light-on-surface-variant">
                  Original Imported Reference ({editingShop.originalSnapshot.dataSource || editingShop.dataSource || 'Manual'})
                </p>
                <p className="text-light-on-surface mt-0.5">
                  {[
                    editingShop.originalSnapshot.addressLine,
                    editingShop.originalSnapshot.area,
                    editingShop.originalSnapshot.city,
                    editingShop.originalSnapshot.district,
                    editingShop.originalSnapshot.state,
                    editingShop.originalSnapshot.pinCode ? `PIN ${editingShop.originalSnapshot.pinCode}` : '',
                  ]
                    .filter(Boolean)
                    .join(', ') || 'No original location reference recorded'}
                </p>
                {editingShop.originalSnapshot.latitude !== null &&
                  editingShop.originalSnapshot.longitude !== null && (
                    <p className="font-mono text-label-sm text-light-outline mt-0.5">
                      Original coordinates: {editingShop.originalSnapshot.latitude},{' '}
                      {editingShop.originalSnapshot.longitude}
                    </p>
                  )}
              </div>
            )}

            <form onSubmit={handleSaveLocation} className="flex flex-col gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm text-light-on-surface">Street address</span>
                <input
                  type="text"
                  value={locAddress}
                  onChange={(e) => setLocAddress(e.target.value)}
                  className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                />
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">Area / Locality</span>
                  <input
                    type="text"
                    value={locArea}
                    onChange={(e) => setLocArea(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">City</span>
                  <input
                    type="text"
                    value={locCity}
                    onChange={(e) => setLocCity(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">District</span>
                  <input
                    type="text"
                    value={locDistrict}
                    onChange={(e) => setLocDistrict(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">State</span>
                  <input
                    type="text"
                    value={locState}
                    onChange={(e) => setLocState(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">PIN Code</span>
                  <input
                    type="text"
                    value={locPinCode}
                    onChange={(e) => setLocPinCode(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">Google Maps URL</span>
                  <input
                    type="url"
                    value={locMapsUrl}
                    onChange={(e) => setLocMapsUrl(e.target.value)}
                    placeholder="https://maps.google.com/..."
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">Latitude</span>
                  <input
                    type="number"
                    step="any"
                    value={locLat}
                    onChange={(e) => setLocLat(e.target.value)}
                    placeholder="12.9716"
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-sm text-light-on-surface">Longitude</span>
                  <input
                    type="number"
                    step="any"
                    value={locLng}
                    onChange={(e) => setLocLng(e.target.value)}
                    placeholder="77.5946"
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>
              </div>

              {/* Controlled Geocoding Lookup */}
              <div className="p-3 rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Controlled Geocoding (requires reliable street address + city/PIN, or 2+ location fields)
                  </span>
                  <button
                    type="button"
                    onClick={handleSuggestCoordinates}
                    disabled={geocodeLoading}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-primary text-light-primary font-label text-label-sm hover:bg-light-surface disabled:opacity-50 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                      travel_explore
                    </span>
                    <span>{geocodeLoading ? 'Looking up...' : 'Suggest Coordinates'}</span>
                  </button>
                </div>
                {geocodeError && (
                  <p className="font-body text-body-sm text-light-error">{geocodeError}</p>
                )}
                {geocodeCandidates.length > 0 && (
                  <div className="flex flex-col gap-2 mt-1">
                    {geocodeCandidates.map((cand, idx) => (
                      <div
                        key={`${cand.latitude}-${cand.longitude}-${idx}`}
                        className="flex flex-wrap items-center justify-between gap-2 p-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-light-on-surface truncate">{cand.displayName}</p>
                          <p className="font-mono text-label-sm text-light-primary">
                            {cand.latitude.toFixed(6)}, {cand.longitude.toFixed(6)}
                            {cand.pinCode ? ` · PIN ${cand.pinCode}` : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setLocLat(String(cand.latitude));
                            setLocLng(String(cand.longitude));
                          }}
                          className="px-2.5 py-1 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer"
                        >
                          Apply Coordinates
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-light-outline-variant">
                <button
                  type="button"
                  onClick={() => setEditingShop(null)}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingLoc}
                  className="px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md disabled:opacity-50 cursor-pointer"
                >
                  {savingLoc ? 'Saving...' : 'Save & Verify Location'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 3. Duplicate Detection                                                     */
/* -------------------------------------------------------------------------- */

interface DuplicateDetectionSectionProps {
  refreshTrigger: number;
  onViewShop: (shop: Shop) => void;
  onSuccess: (msg: string) => void;
  onGlobalRefresh: () => Promise<void>;
}

export const DuplicateDetectionSection: React.FC<DuplicateDetectionSectionProps> = ({
  refreshTrigger,
  onViewShop,
  onSuccess,
  onGlobalRefresh,
}) => {
  const [kind, setKind] = useState<DuplicateKind>('all');
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<DuplicateDetectionSummary | null>(null);
  const [clusters, setClusters] = useState<DuplicateCluster[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const [keepSelections, setKeepSelections] = useState<Record<string, string>>({});
  const [confirmCluster, setConfirmCluster] = useState<{
    cluster: DuplicateCluster;
    keepId: string;
    rejectIds: string[];
    action: 'rejected' | 'suspended';
  } | null>(null);
  const [resolving, setResolving] = useState(false);
  const [mergingKey, setMergingKey] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearchQuery((prev) => {
        if (prev !== searchInput) setPage(1);
        return searchInput;
      });
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminGetDuplicates({
        kind,
        q: searchQuery,
        page,
        pageSize,
      });
      setSummary(res.summary);
      setClusters(res.clusters);
      setTotal(res.total);
      setTotalPages(res.totalPages);
      setKeepSelections((prev) => {
        const next = { ...prev };
        for (const c of res.clusters) {
          if (!next[c.clusterKey] || !c.records.some((r) => r.id === next[c.clusterKey])) {
            const preferred = c.records.find((r) => r.status === 'active') || c.records[0];
            if (preferred) next[c.clusterKey] = preferred.id;
          }
        }
        return next;
      });
    } catch (err: any) {
      setError(err?.message || 'Failed to run duplicate scan');
    } finally {
      setLoading(false);
    }
  }, [kind, searchQuery, page, pageSize]);

  useEffect(() => {
    load();
  }, [load, refreshTrigger]);

  const handleConfirmResolve = async () => {
    if (!confirmCluster) return;
    setResolving(true);
    setError(null);
    try {
      const res = await api.adminResolveDuplicates({
        keepId: confirmCluster.keepId,
        rejectIds: confirmCluster.rejectIds,
        action: confirmCluster.action,
      });
      setConfirmCluster(null);
      onSuccess(
        `Resolved duplicate cluster "${confirmCluster.cluster.matchLabel}": marked ${res.updatedCount} duplicate record(s) as ${res.action} without deleting existing data.`
      );
      await Promise.all([load(), onGlobalRefresh()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to resolve duplicate cluster');
    } finally {
      setResolving(false);
    }
  };

  const handleMergeCluster = async (
    cluster: DuplicateCluster,
    keepId: string,
    duplicateIds: string[]
  ) => {
    if (!keepId || duplicateIds.length === 0) return;
    setMergingKey(cluster.clusterKey);
    setError(null);
    try {
      const res = await api.mergeAdminDuplicateCluster({
        primaryId: keepId,
        duplicateIds,
      });
      const filledNote =
        res.filledFields.length > 0
          ? ` Filled missing fields: ${res.filledFields.join(', ')}.`
          : '';
      onSuccess(
        `Merged ${res.mergedCount} duplicate(s) into "${res.primaryShop?.name || cluster.matchLabel}".${filledNote}`
      );
      await Promise.all([load(), onGlobalRefresh()]);
    } catch (err: any) {
      setError(err?.message || 'Failed to merge duplicate cluster');
    } finally {
      setMergingKey(null);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
          <p className="font-body text-body-sm text-light-on-surface-variant">Duplicate Clusters</p>
          <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-1">
            {loading && !summary ? '—' : (summary?.totalClusters ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
          <p className="font-body text-body-sm text-light-on-surface-variant">OSM ID Matches</p>
          <p className="font-headline text-headline-md text-light-primary tabular-nums mt-1">
            {loading && !summary ? '—' : (summary?.osmIdClusters ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
          <p className="font-body text-body-sm text-light-on-surface-variant">Name + Location Matches</p>
          <p className="font-headline text-headline-md text-light-secondary tabular-nums mt-1">
            {loading && !summary ? '—' : (summary?.nameLocationClusters ?? 0).toLocaleString()}
          </p>
        </div>
        <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
          <p className="font-body text-body-sm text-light-on-surface-variant">Total Records Involved</p>
          <p className="font-headline text-headline-md text-light-error tabular-nums mt-1">
            {loading && !summary ? '—' : (summary?.totalDuplicateRecords ?? 0).toLocaleString()}
          </p>
        </div>
      </div>

      <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col">
        <div className="p-5 border-b border-light-outline-variant flex flex-col gap-4">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Duplicate Detection
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Detect potential duplicate shops by OpenStreetMap element ID or normalized business name + city/PIN among active and pending listings. Choose one primary record to keep and mark extras as rejected or suspended.
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'all', label: `All Clusters (${summary?.totalClusters ?? 0})` },
                  { id: 'osm_id', label: `OSM ID Matches (${summary?.osmIdClusters ?? 0})` },
                  { id: 'name_location', label: `Name + Location (${summary?.nameLocationClusters ?? 0})` },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setKind(tab.id);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded font-label text-label-sm cursor-pointer ${
                    kind === tab.id
                      ? 'bg-light-primary text-light-on-primary'
                      : 'border border-light-outline-variant text-light-on-surface-variant'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search cluster name, OSM ID, city..."
              className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm w-full sm:w-64 focus:border-light-primary focus:outline-none"
            />
          </div>

          <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            Showing {total === 0 ? 0 : (page - 1) * pageSize + 1}–{Math.min(total, page * pageSize)} of{' '}
            <strong className="text-light-on-surface">{total.toLocaleString()}</strong> duplicate clusters
          </p>
        </div>

        {error && (
          <div className="m-4 px-4 py-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="p-10 text-center font-body text-body-md text-light-on-surface-variant">
            Scanning 24,000+ listings for duplicate OSM IDs and matching business names...
          </div>
        ) : clusters.length === 0 ? (
          <div className="p-10 text-center font-body text-body-md text-light-on-surface-variant">
            No active/pending duplicate clusters detected for this filter.
          </div>
        ) : (
          <div className="divide-y divide-light-outline-variant">
            {clusters.map((cluster) => {
              const keepId = keepSelections[cluster.clusterKey] || cluster.records[0]?.id || '';
              const duplicateIds = cluster.records.filter((r) => r.id !== keepId).map((r) => r.id);
              return (
                <div key={cluster.clusterKey} className="p-5 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`px-2.5 py-0.5 rounded-full font-label text-label-sm ${
                          cluster.matchType === 'osm_id'
                            ? 'bg-light-secondary-container text-light-on-secondary-container'
                            : 'bg-warning-container text-on-warning-container'
                        }`}
                      >
                        {cluster.matchType === 'osm_id' ? 'Duplicate OSM ID' : 'Name + Location Match'}
                      </span>
                      <h3 className="font-title text-title-md text-light-on-surface">
                        {cluster.matchLabel}
                      </h3>
                      <span className="font-body text-body-sm text-light-on-surface-variant">
                        ({cluster.count} records)
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={duplicateIds.length === 0 || mergingKey === cluster.clusterKey}
                        onClick={() => handleMergeCluster(cluster, keepId, duplicateIds)}
                        className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container cursor-pointer disabled:opacity-40"
                      >
                        {mergingKey === cluster.clusterKey
                          ? 'Merging...'
                          : 'Merge into Primary Record'}
                      </button>
                      <button
                        type="button"
                        disabled={duplicateIds.length === 0 || mergingKey === cluster.clusterKey}
                        onClick={() =>
                          setConfirmCluster({
                            cluster,
                            keepId,
                            rejectIds: duplicateIds,
                            action: 'rejected',
                          })
                        }
                        className="px-3 py-1.5 rounded border border-light-error text-light-error font-label text-label-sm hover:bg-light-error-container/30 cursor-pointer disabled:opacity-40"
                      >
                        Keep Selected &amp; Reject {duplicateIds.length} Duplicate
                        {duplicateIds.length === 1 ? '' : 's'}
                      </button>
                      <button
                        type="button"
                        disabled={duplicateIds.length === 0 || mergingKey === cluster.clusterKey}
                        onClick={() =>
                          setConfirmCluster({
                            cluster,
                            keepId,
                            rejectIds: duplicateIds,
                            action: 'suspended',
                          })
                        }
                        className="px-3 py-1.5 rounded border border-light-outline-variant text-light-on-surface font-label text-label-sm hover:bg-light-surface-container-low cursor-pointer disabled:opacity-40"
                      >
                        Suspend Extras
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {cluster.records.map((rec) => {
                      const isPrimary = rec.id === keepId;
                      return (
                        <label
                          key={rec.id}
                          className={`p-3.5 rounded border flex items-start gap-3 cursor-pointer ${
                            isPrimary
                              ? 'border-light-primary bg-light-surface-container-low'
                              : 'border-light-outline-variant bg-light-surface'
                          }`}
                        >
                          <input
                            type="radio"
                            name={`keep-${cluster.clusterKey}`}
                            checked={isPrimary}
                            onChange={() =>
                              setKeepSelections((prev) => ({
                                ...prev,
                                [cluster.clusterKey]: rec.id,
                              }))
                            }
                            className="mt-1 w-4 h-4 cursor-pointer"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-title text-title-sm text-light-on-surface truncate">
                                {rec.name}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full font-label text-label-sm capitalize ${
                                  rec.status === 'active'
                                    ? 'bg-success-container text-on-success-container'
                                    : 'bg-warning-container text-on-warning-container'
                                }`}
                              >
                                {isPrimary ? `Primary (${rec.status})` : rec.status}
                              </span>
                            </div>
                            <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                              {rec.categoryName || 'Uncategorized'} · {rec.location?.addressLine || 'No address'}
                            </p>
                            <p className="font-body text-body-sm text-light-outline">
                              {[rec.location?.area, rec.location?.city, rec.location?.pinCode]
                                .filter(Boolean)
                                .join(', ') || 'No city/PIN'}{' '}
                              {rec.mobileNumber ? `· ${rec.mobileNumber}` : ''}
                            </p>
                            <div className="flex items-center justify-between gap-2 mt-1.5">
                              <span className="font-mono text-label-sm text-light-outline truncate">
                                {rec.osmId || rec.dataSource || 'Manual'} · {rec.id.slice(0, 8)}
                              </span>
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.preventDefault();
                                  onViewShop(rec);
                                }}
                                className="font-label text-label-sm text-light-primary hover:underline cursor-pointer"
                              >
                                Inspect
                              </button>
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {totalPages > 1 && (
          <div className="px-5 py-4 border-t border-light-outline-variant flex items-center justify-between gap-3 bg-light-surface-container-low/50">
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              Page {page} of {totalPages.toLocaleString()}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages || loading}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </section>

      {confirmCluster && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg flex flex-col gap-4">
            <h3 className="font-headline text-headline-sm text-light-on-surface">
              Confirm Duplicate Resolution
            </h3>
            <p className="font-body text-body-md text-light-on-surface-variant">
              Keep primary record{' '}
              <strong>
                {confirmCluster.cluster.records.find((r) => r.id === confirmCluster.keepId)?.name}
              </strong>{' '}
              and set <strong>{confirmCluster.rejectIds.length}</strong> duplicate record(s) to{' '}
              <strong className="capitalize">{confirmCluster.action}</strong>? Records remain preserved in the database and the action is recorded in Audit Logs.
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmCluster(null)}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resolving}
                onClick={handleConfirmResolve}
                className={`px-4 py-2 rounded font-label text-label-md cursor-pointer ${
                  confirmCluster.action === 'rejected'
                    ? 'bg-light-error text-light-on-error'
                    : 'bg-light-primary text-light-on-primary'
                }`}
              >
                {resolving ? 'Resolving...' : 'Confirm Resolution'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/* 4. Vendor & Customer Accounts                                              */
/* -------------------------------------------------------------------------- */

interface AccountsSectionProps {
  role: 'vendor' | 'customer';
  accounts: UserProfile[];
  onToggleAccount: (userId: string) => void;
}

export const AccountsSection: React.FC<AccountsSectionProps> = ({
  role,
  accounts,
  onToggleAccount,
}) => {
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return accounts;
    return accounts.filter((u) => {
      const hay = `${u.name} ${u.email} ${u.phone} ${u.city} ${u.area} ${u.pinCode}`.toLowerCase();
      return hay.includes(q);
    });
  }, [accounts, search]);

  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden">
      <div className="p-5 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            {role === 'vendor' ? 'Vendor Accounts' : 'Customer Accounts'} ({accounts.length})
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            {role === 'vendor'
              ? 'Manage registered shop owner accounts and access status.'
              : 'Manage registered customer accounts and marketplace access.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={`Search ${role} name, email, city...`}
            className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm w-full sm:w-64 focus:border-light-primary focus:outline-none"
          />
          <button
            type="button"
            disabled={filtered.length === 0}
            onClick={() =>
              downloadCsvFile(`nearnest-${role}-accounts.csv`, [
                ['Name', 'Email', 'Phone', 'Area', 'City', 'State', 'PIN', 'Status'],
                ...filtered.map((u) => [
                  u.name,
                  u.email,
                  u.phone || '',
                  u.area || '',
                  u.city || '',
                  u.state || '',
                  u.pinCode || '',
                  u.status,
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
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="p-8 text-center font-body text-body-md text-light-on-surface-variant">
          No {role} accounts match your search.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                  Account
                </th>
                <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                  Phone
                </th>
                <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                  Location
                </th>
                <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {filtered.map((acct) => (
                <tr key={acct.id}>
                  <td className="px-5 py-4">
                    <p className="font-title text-title-sm text-light-on-surface">{acct.name}</p>
                    <p className="font-body text-body-sm text-light-on-surface-variant">{acct.email}</p>
                  </td>
                  <td className="px-5 py-4 font-body text-body-sm text-light-on-surface-variant">
                    {acct.phone || '—'}
                  </td>
                  <td className="px-5 py-4 font-body text-body-sm text-light-on-surface-variant">
                    {[acct.area, acct.city, acct.state, acct.pinCode].filter(Boolean).join(', ') ||
                      'Not specified'}
                  </td>
                  <td className="px-5 py-4">
                    <button
                      type="button"
                      onClick={() => onToggleAccount(acct.id)}
                      className={`px-2.5 py-0.5 rounded-full font-label text-label-sm cursor-pointer ${
                        acct.status === 'Active'
                          ? 'bg-success-container text-on-success-container'
                          : 'bg-light-error-container text-light-on-error-container'
                      }`}
                    >
                      {acct.status}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 5. Paginated Audit Logs                                                    */
/* -------------------------------------------------------------------------- */

interface AuditLogsSectionProps {
  refreshTrigger: number;
}

const AUDIT_ACTION_FILTERS = [
  'all',
  'APPROVE_BUSINESS',
  'REJECT_BUSINESS',
  'SUSPEND_BUSINESS',
  'BULK_MODERATE_BUSINESSES',
  'VERIFY_BUSINESS_LOCATION',
  'RESOLVE_DUPLICATE_BUSINESSES',
  'CREATE_SHOP',
  'UPDATE_SHOP',
  'DELETE_SHOP',
  'IMPORT_OSM_GEOJSON',
  'CREATE_CATEGORY',
  'UPDATE_CATEGORY',
  'DELETE_CATEGORY',
  'MODERATE_REVIEW',
  'UPDATE_REPORT',
  'TOGGLE_USER_STATUS',
  'BOOTSTRAP_ADMIN',
];

export const AuditLogsSection: React.FC<AuditLogsSectionProps> = ({ refreshTrigger }) => {
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logs, setLogs] = useState<AdminAuditLog[]>([]);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    const t = setTimeout(() => {
      setSearchQuery((prev) => {
        if (prev !== searchInput) setPage(1);
        return searchInput;
      });
    }, 280);
    return () => clearTimeout(t);
  }, [searchInput]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.adminGetAuditLogs({
        q: searchQuery,
        action: actionFilter,
        page,
        pageSize,
      });
      setLogs(res.logs);
      setTotal(res.total);
      setTotalPages(res.totalPages);
    } catch (err: any) {
      setError(err?.message || 'Failed to load administrative audit logs');
    } finally {
      setLoading(false);
    }
  }, [searchQuery, actionFilter, page, pageSize]);

  useEffect(() => {
    load();
  }, [load, refreshTrigger]);

  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col">
      <div className="p-5 border-b border-light-outline-variant flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Administrative Audit Logs ({total.toLocaleString()})
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
              Immutable trail of approvals, rejections, edits, location verifications, duplicate resolutions, imports, and moderation actions.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filter audit logs by action"
              value={actionFilter}
              onChange={(e) => {
                setActionFilter(e.target.value);
                setPage(1);
              }}
              className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm"
            >
              {AUDIT_ACTION_FILTERS.map((act) => (
                <option key={act} value={act}>
                  {act === 'all' ? 'All actions' : act}
                </option>
              ))}
            </select>
            <input
              type="search"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search admin, action, details..."
              className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm w-full sm:w-64 focus:border-light-primary focus:outline-none"
            />
            <button
              type="button"
              disabled={logs.length === 0}
              onClick={() =>
                downloadCsvFile('nearnest-audit-logs.csv', [
                  ['Timestamp', 'Admin', 'Action', 'Target Type', 'Target ID', 'Summary'],
                  ...logs.map((l) => [
                    new Date(l.createdAt).toISOString(),
                    l.adminEmail || l.adminId || 'Admin',
                    l.action,
                    l.targetType || '',
                    l.targetId || '',
                    l.summary || '',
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
          </div>
        </div>
      </div>

      {error && (
        <div className="m-4 px-4 py-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-8 text-center font-body text-body-md text-light-on-surface-variant">
          Loading audit logs...
        </div>
      ) : logs.length === 0 ? (
        <div className="p-8 text-center font-body text-body-md text-light-on-surface-variant">
          No audit records match this filter.
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
              <tr>
                <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                  Timestamp
                </th>
                <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                  Admin
                </th>
                <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                  Action
                </th>
                <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                  Details
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-light-outline-variant">
              {logs.map((log) => (
                <tr key={log.id}>
                  <td className="px-5 py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-5 py-3 font-body text-body-sm text-light-on-surface">
                    {log.adminEmail}
                  </td>
                  <td className="px-5 py-3 whitespace-nowrap">
                    <span className="px-2 py-0.5 rounded bg-light-surface-container text-light-primary font-label text-label-sm">
                      {log.action}
                    </span>
                  </td>
                  <td className="px-5 py-3 font-body text-body-sm text-light-on-surface">
                    {log.summary}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalPages > 1 && (
        <div className="px-5 py-4 border-t border-light-outline-variant flex items-center justify-between gap-3 bg-light-surface-container-low/50">
          <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
            Page {page} of {totalPages.toLocaleString()}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
            >
              Previous
            </button>
            <button
              type="button"
              disabled={page >= totalPages || loading}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </section>
  );
};

/* -------------------------------------------------------------------------- */
/* 6. Admin Platform Analytics                                                */
/* -------------------------------------------------------------------------- */

export const AdminPlatformAnalyticsSection: React.FC<{ refreshTrigger: number }> = ({
  refreshTrigger,
}) => {
  const [data, setData] = useState<AdminPlatformAnalyticsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getAdminPlatformAnalytics();
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Failed to load platform analytics');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics, refreshTrigger]);

  if (loading && !data) {
    return (
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-10 text-center font-body text-body-md text-light-on-surface-variant">
        Loading platform intelligence &amp; growth analytics...
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-light-error-container text-light-on-error-container rounded-md p-5 font-body text-body-md">
        {error}
      </div>
    );
  }

  if (!data) return null;

  const t = data.totals;
  const kpis: { label: string; value: number; tone?: string }[] = [
    { label: 'Total Businesses', value: t.totalBusinesses },
    { label: 'Active Listings', value: t.activeBusinesses, tone: 'text-light-secondary' },
    { label: 'Owner Verified', value: t.verifiedBusinesses, tone: 'text-light-primary' },
    { label: 'Registered Vendors', value: t.totalVendors },
    { label: 'Registered Customers', value: t.totalCustomers },
    { label: 'Products Cataloged', value: t.totalProducts },
    { label: 'Vendor Offers', value: t.totalOffers },
    { label: 'Customer Enquiries', value: t.totalEnquiries },
    { label: 'Customer Reviews', value: t.totalReviews },
    { label: 'Events (Last 30 Days)', value: t.totalEventsLast30Days, tone: 'text-light-primary' },
  ];

  const maxCategorySearches = Math.max(
    1,
    ...(data.mostSearchedCategories || []).map((c) => c.searchCount)
  );
  const maxLocalityEvents = Math.max(
    1,
    ...(data.popularLocalities || []).map((l) => l.eventsCount)
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            NearNest Platform Analytics
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            Live growth metrics, vendor adoption trends, search demand by category, and locality
            engagement derived from platform records.
          </p>
        </div>
        <button
          type="button"
          onClick={loadAnalytics}
          disabled={loading}
          className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer disabled:opacity-50"
        >
          {loading ? 'Refreshing...' : 'Refresh Analytics'}
        </button>
      </div>

      {/* Platform Totals */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
        {kpis.map((item) => (
          <div
            key={item.label}
            className="bg-light-surface border border-light-outline-variant rounded-md p-4"
          >
            <p className="font-body text-body-sm text-light-on-surface-variant">{item.label}</p>
            <p
              className={`font-headline text-headline-md tabular-nums mt-1 ${
                item.tone || 'text-light-on-surface'
              }`}
            >
              {item.value.toLocaleString()}
            </p>
          </div>
        ))}
      </div>

      {/* Trends Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden">
          <div className="p-4 border-b border-light-outline-variant">
            <h3 className="font-title text-title-md text-light-on-surface">
              Vendor Registrations &amp; New Businesses
            </h3>
          </div>
          {data.vendorRegistrationsTrend.length === 0 ? (
            <p className="p-6 font-body text-body-sm text-light-on-surface-variant">
              No vendor registration trend data recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      Period
                    </th>
                    <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      New Vendors
                    </th>
                    <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      New Businesses
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {data.vendorRegistrationsTrend.map((row) => (
                    <tr key={row.period}>
                      <td className="px-4 py-2.5 font-body text-body-sm text-light-on-surface">
                        {row.label}
                      </td>
                      <td className="px-4 py-2.5 font-body text-body-sm text-light-on-surface text-right tabular-nums">
                        {row.newVendors.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 font-body text-body-sm text-light-primary text-right tabular-nums">
                        {row.newBusinesses.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden">
          <div className="p-4 border-b border-light-outline-variant">
            <h3 className="font-title text-title-md text-light-on-surface">
              Business Growth &amp; Engagement Trend
            </h3>
          </div>
          {data.businessGrowthTrend.length === 0 ? (
            <p className="p-6 font-body text-body-sm text-light-on-surface-variant">
              No business growth activity recorded yet.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                  <tr>
                    <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                      Period
                    </th>
                    <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      Listings
                    </th>
                    <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      Views
                    </th>
                    <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                      Enquiries
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {data.businessGrowthTrend.map((row) => (
                    <tr key={row.period}>
                      <td className="px-4 py-2.5 font-body text-body-sm text-light-on-surface">
                        {row.label}
                      </td>
                      <td className="px-4 py-2.5 font-body text-body-sm text-light-on-surface text-right tabular-nums">
                        {row.newListings.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 font-body text-body-sm text-light-primary text-right tabular-nums">
                        {row.views.toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 font-body text-body-sm text-light-secondary text-right tabular-nums">
                        {row.enquiries.toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Categories, Localities, Engagement */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-3">
          <h3 className="font-title text-title-md text-light-on-surface">
            Most Searched Categories
          </h3>
          {data.mostSearchedCategories.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              No category search activity logged yet.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {data.mostSearchedCategories.map((cat) => (
                <div key={cat.categoryName} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2 font-body text-body-sm">
                    <span className="text-light-on-surface truncate">{cat.categoryName}</span>
                    <span className="text-light-on-surface-variant tabular-nums shrink-0">
                      {cat.searchCount.toLocaleString()} searches ·{' '}
                      {cat.listingCount.toLocaleString()} listings
                    </span>
                  </div>
                  <div className="h-1.5 rounded bg-light-surface-container overflow-hidden">
                    <div
                      className="h-full bg-light-primary"
                      style={{
                        width: `${Math.max(4, Math.round((cat.searchCount / maxCategorySearches) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-3">
          <h3 className="font-title text-title-md text-light-on-surface">Popular Localities</h3>
          {data.popularLocalities.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              No locality engagement recorded yet.
            </p>
          ) : (
            <div className="flex flex-col gap-3">
              {data.popularLocalities.map((loc) => (
                <div key={`${loc.locality}-${loc.city}`} className="flex flex-col gap-1">
                  <div className="flex items-center justify-between gap-2 font-body text-body-sm">
                    <span className="text-light-on-surface truncate">
                      {loc.locality || loc.city}
                      {loc.locality && loc.city ? `, ${loc.city}` : ''}
                    </span>
                    <span className="text-light-on-surface-variant tabular-nums shrink-0">
                      {loc.eventsCount.toLocaleString()} events ·{' '}
                      {loc.businessesCount.toLocaleString()} shops
                    </span>
                  </div>
                  <div className="h-1.5 rounded bg-light-surface-container overflow-hidden">
                    <div
                      className="h-full bg-light-secondary"
                      style={{
                        width: `${Math.max(4, Math.round((loc.eventsCount / maxLocalityEvents) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-3">
          <h3 className="font-title text-title-md text-light-on-surface">Engagement Breakdown</h3>
          {data.engagementBreakdown.length === 0 ? (
            <p className="font-body text-body-sm text-light-on-surface-variant">
              No engagement events recorded yet.
            </p>
          ) : (
            <div className="divide-y divide-light-outline-variant">
              {data.engagementBreakdown.map((ev) => (
                <div
                  key={ev.eventType}
                  className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 font-body text-body-sm"
                >
                  <span className="text-light-on-surface">{ev.label || ev.eventType}</span>
                  <span className="font-label text-label-md text-light-primary tabular-nums">
                    {ev.count.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
