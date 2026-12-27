import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AdminBulkRecategorizePanel,
  AdminDirectoryInsightsCharts,
} from '../components/AdminDirectoryTools';
import { ResilientImage } from '../components/ResilientImage';
import { SetPasswordCard } from '../components/SetPasswordCard';
import { ThemeToggle } from '../components/ThemeToggle';
import {
  AccountsSection,
  AdminPlatformAnalyticsSection,
  AuditLogsSection,
  DataQualitySection,
  DuplicateDetectionSection,
  LocationVerificationSection,
} from '../components/admin/AdminIntelligenceSections';
import {
  OwnershipClaimsSection,
  PromotionsModerationSection,
} from '../components/admin/AdminVerificationPromotionsSections';
import { useApp } from '../context/AppContext';
import { api } from '../services/api';
import type {
  AdminAlertItem,
  AdminAuditLog,
  AdminDashboardStats,
  AdminFilterFacets,
  AdminSection,
  BusinessesSchemaInspection,
  CustomerEnquiry,
  GeocodeCandidate,
  OsmImportResponse,
  OsmPreviewResponse,
  OsmPreviewShop,
  OsmSelectableItemInput,
  OwnershipStatus,
  ReportItem,
  ReportStatus,
  ReviewItem,
  ReviewStatus,
  Shop,
  ShopCategory,
  ShopFormPayload,
  ShopStatus,
  UserProfile,
} from '../types';
import { downloadCsvFile } from '../utils/discovery';
import { buildGoogleMapsLink } from '../utils/maps';
import { AdminLoginPage } from './AdminLoginPage';

const ADMIN_SECTION_LABELS: Record<AdminSection, string> = {
  overview: 'Dashboard Overview',
  'platform-analytics': 'Platform Analytics',
  'manage-businesses': 'Manage Businesses',
  'pending-approvals': 'Pending Approvals',
  'ownership-claims': 'Ownership & Verification',
  'promotions-moderation': 'Promotions Moderation',
  'data-quality': 'Data Quality Center',
  'location-verification': 'Location Verification',
  'duplicate-detection': 'Duplicate Detection',
  'import-local-shops': 'Import Local Shops',
  categories: 'Categories',
  reviews: 'Reviews',
  reports: 'Reports and Complaints',
  'vendor-accounts': 'Vendor Accounts',
  'customer-accounts': 'Customer Accounts',
  enquiries: 'Enquiries',
  'audit-logs': 'Audit Logs',
};

interface DraftProduct {
  name: string;
  price: string;
  category: string;
  availability: 'In stock' | 'Enquiry only' | 'Out of stock';
  description: string;
  imageUrl: string;
}

interface DraftImage {
  imageUrl: string;
  caption: string;
  isPrimary: boolean;
}

export const AdminDashboardPage: React.FC = () => {
  const {
    sessionUser,
    authLoading,
    logout,
    navigate,
    adminSection,
    navigateAdmin,
    refreshPublicData,
  } = useApp();

  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [facets, setFacets] = useState<AdminFilterFacets>({
    categories: [],
    cities: [],
    dataSources: [],
  });
  const [shops, setShops] = useState<Shop[]>([]);
  const [categories, setCategories] = useState<ShopCategory[]>([]);
  const [customers, setCustomers] = useState<UserProfile[]>([]);
  const [vendors, setVendors] = useState<UserProfile[]>([]);
  const [enquiries, setEnquiries] = useState<CustomerEnquiry[]>([]);
  const [reviews, setReviews] = useState<ReviewItem[]>([]);
  const [reports, setReports] = useState<ReportItem[]>([]);
  const [auditLogs, setAuditLogs] = useState<AdminAuditLog[]>([]);
  const [alerts, setAlerts] = useState<AdminAlertItem[]>([]);
  const [intelligenceRefreshSeq, setIntelligenceRefreshSeq] = useState(0);
  const [reportDraftNotes, setReportDraftNotes] = useState<Record<string, string>>({});
  const [reviewDraftNotes, setReviewDraftNotes] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [passwordModalOpen, setPasswordModalOpen] = useState(false);

  // Manage Businesses (Paginated DB-side directory & moderation)
  const [bizSearchInput, setBizSearchInput] = useState('');
  const [bizSearchQuery, setBizSearchQuery] = useState('');
  const [bizStatusFilter, setBizStatusFilter] = useState<'all' | ShopStatus>('all');
  const [bizOwnershipFilter, setBizOwnershipFilter] = useState<
    'all' | 'unclaimed' | 'verification_pending' | 'verified' | 'verification_rejected'
  >('all');
  const [bizCategoryFilter, setBizCategoryFilter] = useState('all');
  const [bizCityFilter, setBizCityFilter] = useState('all');
  const [bizDataSourceFilter, setBizDataSourceFilter] = useState('all');
  const [bizSortBy, setBizSortBy] = useState<'newest' | 'name'>('newest');
  const [bizPage, setBizPage] = useState(1);
  const [bizPageSize, setBizPageSize] = useState(25);
  const [bizRows, setBizRows] = useState<Shop[]>([]);
  const [bizTotal, setBizTotal] = useState(0);
  const [bizTotalPages, setBizTotalPages] = useState(1);
  const [bizLoading, setBizLoading] = useState(false);
  const [updatingOwnership, setUpdatingOwnership] = useState(false);

  // Bulk selection & mandatory review modal
  const [selectedBusinesses, setSelectedBusinesses] = useState<Record<string, Shop>>({});
  const [bulkModalStatus, setBulkModalStatus] = useState<ShopStatus | null>(null);
  const [bulkReviewConfirmed, setBulkReviewConfirmed] = useState(false);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);

  // View Business Details modal
  const [viewingShop, setViewingShop] = useState<Shop | null>(null);

  // Import Local Shops (GeoJSON) Page State
  const [schemaInfo, setSchemaInfo] = useState<BusinessesSchemaInspection | null>(null);
  const [loadingSchema, setLoadingSchema] = useState(false);
  const [osmFile, setOsmFile] = useState<File | null>(null);
  const [osmFileName, setOsmFileName] = useState('');
  const [osmText, setOsmText] = useState('');
  const [showPasteGeoJson, setShowPasteGeoJson] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewData, setPreviewData] = useState<OsmPreviewResponse | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<Set<string>>(new Set());
  const [categoryOverrides, setCategoryOverrides] = useState<Record<string, string>>({});
  const [previewFilter, setPreviewFilter] = useState<'all' | 'importable' | 'duplicates' | 'unnamed'>('all');
  const [previewSearch, setPreviewSearch] = useState('');
  const [importingOsm, setImportingOsm] = useState(false);
  const [osmError, setOsmError] = useState<string | null>(null);
  const [osmResult, setOsmResult] = useState<OsmImportResponse | null>(null);

  // Add / Edit Shop Modal State
  const [shopModalOpen, setShopModalOpen] = useState(false);
  const [editingShopId, setEditingShopId] = useState<string | null>(null);
  const [editingShopRecord, setEditingShopRecord] = useState<Shop | null>(null);
  const [savingShop, setSavingShop] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [editGeocodeLoading, setEditGeocodeLoading] = useState(false);
  const [editGeocodeError, setEditGeocodeError] = useState<string | null>(null);
  const [editGeocodeCandidates, setEditGeocodeCandidates] = useState<GeocodeCandidate[]>([]);
  const [togglingInvestigation, setTogglingInvestigation] = useState(false);

  const [formName, setFormName] = useState('');
  const [formCategoryId, setFormCategoryId] = useState('');
  const [formOwnerName, setFormOwnerName] = useState('');
  const [formOwnerEmail, setFormOwnerEmail] = useState('');
  const [formMobile, setFormMobile] = useState('');
  const [formEmail, setFormEmail] = useState('');
  const [formWebsite, setFormWebsite] = useState('');
  const [formOpeningHours, setFormOpeningHours] = useState('Mon–Sat: 9:00 AM – 8:00 PM');
  const [formIsOpenNow, setFormIsOpenNow] = useState(true);
  const [formStatus, setFormStatus] = useState<ShopStatus>('active');
  const [formFeatured, setFormFeatured] = useState(false);
  const [formDescription, setFormDescription] = useState('');

  const [formAddressLine, setFormAddressLine] = useState('');
  const [formState, setFormState] = useState('');
  const [formDistrict, setFormDistrict] = useState('');
  const [formCity, setFormCity] = useState('');
  const [formArea, setFormArea] = useState('');
  const [formPinCode, setFormPinCode] = useState('');
  const [formLatitude, setFormLatitude] = useState('');
  const [formLongitude, setFormLongitude] = useState('');
  const [formGoogleMapsUrl, setFormGoogleMapsUrl] = useState('');

  const [formImages, setFormImages] = useState<DraftImage[]>([]);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [formProducts, setFormProducts] = useState<DraftProduct[]>([]);

  // Delete confirmation modal
  const [confirmDeleteShop, setConfirmDeleteShop] = useState<Shop | null>(null);
  const [deletingShop, setDeletingShop] = useState(false);

  // Manage Products modal for an existing shop
  const [productModalShop, setProductModalShop] = useState<Shop | null>(null);
  const [prodName, setProdName] = useState('');
  const [prodPrice, setProdPrice] = useState('');
  const [prodCat, setProdCat] = useState('');
  const [prodAvail, setProdAvail] = useState<'In stock' | 'Enquiry only' | 'Out of stock'>('In stock');
  const [prodDesc, setProdDesc] = useState('');
  const [prodImageUrl, setProdImageUrl] = useState('');
  const [savingProduct, setSavingProduct] = useState(false);

  // Category Form State
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCatId, setEditingCatId] = useState<string | null>(null);
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('storefront');
  const [catDesc, setCatDesc] = useState('');
  const [savingCat, setSavingCat] = useState(false);

  const notifySuccess = (msg: string) => {
    setBannerError(null);
    setBannerSuccess(msg);
    setTimeout(() => setBannerSuccess(null), 5000);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === '/' && !inField) {
        const searchEl = document.querySelector<HTMLInputElement>('input[type="search"]');
        if (searchEl) {
          e.preventDefault();
          searchEl.focus();
        }
      } else if (e.key === 'Escape' && inField) {
        target.blur();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setBannerError(null);
    try {
      const [data, alertsRes] = await Promise.all([
        api.getAdminOverview(),
        api.adminGetAlerts().catch(() => ({ alerts: [] as AdminAlertItem[] })),
      ]);
      setStats(data.stats || null);
      if (data.facets) {
        setFacets(data.facets);
      }
      setShops(data.shops);
      setCategories(data.categories);
      setCustomers(data.customers);
      setVendors(data.vendors || []);
      setEnquiries(data.enquiries);
      setReviews(data.reviews || []);
      setReports(data.reports || []);
      setAuditLogs(data.auditLogs || []);
      setAlerts(alertsRes.alerts || []);
      setProductModalShop((prev) =>
        prev ? data.shops.find((s) => s.id === prev.id) || prev : null
      );
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to load admin overview');
    } finally {
      setLoading(false);
    }
  }, []);

  const effectiveBizStatus: 'all' | ShopStatus =
    adminSection === 'pending-approvals' ? 'pending' : bizStatusFilter;

  const loadManageBusinesses = useCallback(async () => {
    setBizLoading(true);
    try {
      const res = await api.adminGetBusinesses({
        q: bizSearchQuery,
        status: effectiveBizStatus,
        verificationStatus: bizOwnershipFilter,
        category: bizCategoryFilter,
        city: bizCityFilter,
        dataSource: bizDataSourceFilter,
        sortBy: bizSortBy,
        page: bizPage,
        pageSize: bizPageSize,
      });
      setBizRows(res.businesses);
      setBizTotal(res.total);
      setBizTotalPages(res.totalPages);
      if (res.page !== bizPage) {
        setBizPage(res.page);
      }
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to load businesses directory');
    } finally {
      setBizLoading(false);
    }
  }, [
    bizSearchQuery,
    effectiveBizStatus,
    bizOwnershipFilter,
    bizCategoryFilter,
    bizCityFilter,
    bizDataSourceFilter,
    bizSortBy,
    bizPage,
    bizPageSize,
  ]);

  useEffect(() => {
    if (sessionUser?.role === 'admin') {
      loadOverview();
    }
  }, [sessionUser, loadOverview]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setBizSearchQuery((prev) => {
        if (prev !== bizSearchInput) {
          setBizPage(1);
        }
        return bizSearchInput;
      });
    }, 280);
    return () => clearTimeout(timer);
  }, [bizSearchInput]);

  useEffect(() => {
    if (
      sessionUser?.role === 'admin' &&
      (adminSection === 'manage-businesses' || adminSection === 'pending-approvals')
    ) {
      loadManageBusinesses();
    }
  }, [sessionUser, adminSection, loadManageBusinesses]);

  const openManageBusinessesWith = (opts: {
    status?: 'all' | ShopStatus;
    dataSource?: string;
    category?: string;
    city?: string;
  }) => {
    if (opts.status !== undefined) setBizStatusFilter(opts.status);
    if (opts.dataSource !== undefined) setBizDataSourceFilter(opts.dataSource);
    if (opts.category !== undefined) setBizCategoryFilter(opts.category);
    if (opts.city !== undefined) setBizCityFilter(opts.city);
    setBizPage(1);
    if (opts.status === 'pending' && (!opts.dataSource || opts.dataSource === 'all')) {
      navigateAdmin('pending-approvals');
    } else {
      navigateAdmin('manage-businesses');
    }
  };

  const selectedBusinessList = useMemo(
    () => Object.values(selectedBusinesses),
    [selectedBusinesses]
  );

  const allOnPageSelected = useMemo(
    () => bizRows.length > 0 && bizRows.every((row) => Boolean(selectedBusinesses[row.id])),
    [bizRows, selectedBusinesses]
  );

  const toggleSelectBusiness = (shop: Shop) => {
    setSelectedBusinesses((prev) => {
      const next = { ...prev };
      if (next[shop.id]) {
        delete next[shop.id];
      } else {
        next[shop.id] = shop;
      }
      return next;
    });
  };

  const toggleSelectCurrentPage = () => {
    setSelectedBusinesses((prev) => {
      const next = { ...prev };
      if (allOnPageSelected) {
        for (const row of bizRows) {
          delete next[row.id];
        }
      } else {
        for (const row of bizRows) {
          if (Object.keys(next).length >= 200) break;
          next[row.id] = row;
        }
      }
      return next;
    });
  };

  const loadBusinessesSchema = useCallback(async () => {
    setLoadingSchema(true);
    try {
      const schema = await api.adminGetBusinessesSchema();
      setSchemaInfo(schema);
    } catch (err: any) {
      setPreviewError(err?.message || 'Failed to inspect public.businesses columns');
    } finally {
      setLoadingSchema(false);
    }
  }, []);

  useEffect(() => {
    if (
      sessionUser?.role === 'admin' &&
      adminSection === 'import-local-shops' &&
      !schemaInfo &&
      !loadingSchema
    ) {
      loadBusinessesSchema();
    }
  }, [sessionUser, adminSection, schemaInfo, loadingSchema, loadBusinessesSchema]);

  const filteredPreviewItems = useMemo<OsmPreviewShop[]>(() => {
    if (!previewData) return [];
    const q = previewSearch.trim().toLowerCase();
    return previewData.items.filter((item) => {
      if (previewFilter === 'importable' && !item.importable) return false;
      if (
        previewFilter === 'duplicates' &&
        item.duplicateStatus !== 'existing_db' &&
        item.duplicateStatus !== 'duplicate_in_file'
      ) {
        return false;
      }
      if (previewFilter === 'unnamed' && item.name.trim().length >= 2) return false;
      if (!q) return true;
      const hay =
        `${item.name} ${item.osmId} ${item.osmTag} ${item.category} ${item.address} ${item.area} ${item.city} ${item.pincode} ${item.phone}`.toLowerCase();
      return hay.includes(q);
    });
  }, [previewData, previewFilter, previewSearch]);

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-surface-container-low font-body text-body-md text-light-on-surface-variant">
        Verifying administrator session...
      </div>
    );
  }

  if (!sessionUser) {
    return <AdminLoginPage />;
  }

  if (sessionUser.role !== 'admin') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-light-surface-container-low p-6 font-body text-light-on-surface">
        <div className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-8 shadow-sm flex flex-col gap-4 text-center">
          <span className="w-12 h-12 rounded-full bg-light-error-container text-light-on-error-container mx-auto flex items-center justify-center">
            <span className="material-symbols-outlined text-headline-sm" aria-hidden="true">
              gpp_bad
            </span>
          </span>
          <h1 className="font-headline text-headline-md text-light-on-surface">
            Administrator access required
          </h1>
          <p className="font-body text-body-md text-light-on-surface-variant">
            You are signed in as <strong>{sessionUser.email}</strong> with role{' '}
            <strong className="capitalize">{sessionUser.role}</strong>. This protected console is
            restricted to authorized administrator accounts.
          </p>
          <div className="flex flex-col gap-2 pt-2">
            <button
              type="button"
              onClick={() => logout()}
              className="w-full px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container cursor-pointer"
            >
              Sign out &amp; switch to Admin Login
            </button>
            <button
              type="button"
              onClick={() => navigate('home')}
              className="w-full px-4 py-2.5 rounded border border-light-outline-variant font-label text-label-lg text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
            >
              Return to marketplace
            </button>
          </div>
        </div>
      </div>
    );
  }

  const openAddShopModal = () => {
    setEditingShopId(null);
    setEditingShopRecord(null);
    setEditGeocodeCandidates([]);
    setEditGeocodeError(null);
    setFormName('');
    setFormCategoryId(categories[0]?.id || '');
    setFormOwnerName('');
    setFormOwnerEmail('');
    setFormMobile('');
    setFormEmail('');
    setFormWebsite('');
    setFormOpeningHours('Mon–Sat: 9:00 AM – 8:00 PM');
    setFormIsOpenNow(true);
    setFormStatus('active');
    setFormFeatured(false);
    setFormDescription('');
    setFormAddressLine('');
    setFormState('');
    setFormDistrict('');
    setFormCity('');
    setFormArea('');
    setFormPinCode('');
    setFormLatitude('');
    setFormLongitude('');
    setFormGoogleMapsUrl('');
    setFormImages([]);
    setImageUrlInput('');
    setFormProducts([]);
    setShopModalOpen(true);
  };

  const openEditShopModal = (shop: Shop) => {
    setEditingShopId(shop.id);
    setEditingShopRecord(shop);
    setEditGeocodeCandidates([]);
    setEditGeocodeError(null);
    setFormName(shop.name);
    setFormCategoryId(shop.categoryId);
    setFormOwnerName(shop.ownerName);
    setFormOwnerEmail(shop.ownerEmail);
    setFormMobile(shop.mobileNumber);
    setFormEmail(shop.email);
    setFormWebsite(shop.website);
    setFormOpeningHours(shop.openingHours);
    setFormIsOpenNow(shop.isOpenNow);
    setFormStatus(shop.status);
    setFormFeatured(shop.featured);
    setFormDescription(shop.description);
    setFormAddressLine(shop.location?.addressLine || '');
    setFormState(shop.location?.state || '');
    setFormDistrict(shop.location?.district || '');
    setFormCity(shop.location?.city || '');
    setFormArea(shop.location?.area || '');
    setFormPinCode(shop.location?.pinCode || '');
    setFormLatitude(
      shop.location?.latitude !== null && shop.location?.latitude !== undefined
        ? String(shop.location.latitude)
        : ''
    );
    setFormLongitude(
      shop.location?.longitude !== null && shop.location?.longitude !== undefined
        ? String(shop.location.longitude)
        : ''
    );
    setFormGoogleMapsUrl(shop.location?.googleMapsUrl || '');
    setFormImages(
      shop.images.map((img) => ({
        imageUrl: img.imageUrl,
        caption: img.caption,
        isPrimary: img.isPrimary,
      }))
    );
    setImageUrlInput('');
    setFormProducts([]);
    setShopModalOpen(true);
  };

  const handleEditModalGeocode = async () => {
    if (!editingShopId) return;
    setEditGeocodeLoading(true);
    setEditGeocodeError(null);
    setEditGeocodeCandidates([]);
    try {
      const res = await api.adminGeocodeBusiness(editingShopId, {
        addressLine: formAddressLine.trim(),
        area: formArea.trim(),
        city: formCity.trim(),
        district: formDistrict.trim(),
        state: formState.trim(),
        pinCode: formPinCode.trim(),
      });
      setEditGeocodeCandidates(res.candidates);
      if (res.candidates.length === 0) {
        setEditGeocodeError(`No coordinate matches found for "${res.query}".`);
      }
    } catch (err: any) {
      setEditGeocodeError(err?.message || 'Geocoding failed');
    } finally {
      setEditGeocodeLoading(false);
    }
  };

  const handleToggleViewingInvestigation = async (shop: Shop) => {
    setTogglingInvestigation(true);
    setBannerError(null);
    try {
      const nextFlag = !shop.needsInvestigation;
      await api.adminSetInvestigationFlag({
        ids: [shop.id],
        needsInvestigation: nextFlag,
        note: nextFlag ? shop.investigationNote || 'Flagged from business details audit' : '',
      });
      const refreshed = await api.getShopById(shop.id);
      setViewingShop(refreshed.shop);
      setIntelligenceRefreshSeq((n) => n + 1);
      notifySuccess(
        nextFlag
          ? `Marked "${shop.name}" as Needs Investigation (listing status preserved).`
          : `Cleared Needs Investigation flag for "${shop.name}".`
      );
      await loadOverview();
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to update investigation flag');
    } finally {
      setTogglingInvestigation(false);
    }
  };

  const handlePhotoUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadingPhoto(true);
    setBannerError(null);
    try {
      const uploaded: DraftImage[] = [];
      for (const file of Array.from(files)) {
        const res = await api.uploadImage(file);
        uploaded.push({
          imageUrl: res.imageUrl,
          caption: file.name.replace(/\.[^.]+$/, ''),
          isPrimary: formImages.length === 0 && uploaded.length === 0,
        });
      }
      setFormImages((prev) => [...prev, ...uploaded]);
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to upload photo');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleAddImageUrl = () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    setFormImages((prev) => [
      ...prev,
      { imageUrl: trimmed, caption: '', isPrimary: prev.length === 0 },
    ]);
    setImageUrlInput('');
  };

  const handleSaveShop = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingShop(true);
    setBannerError(null);
    try {
      const payload: ShopFormPayload = {
        name: formName.trim(),
        categoryId: formCategoryId,
        ownerName: formOwnerName.trim(),
        ownerEmail: formOwnerEmail.trim(),
        mobileNumber: formMobile.trim(),
        email: formEmail.trim(),
        website: formWebsite.trim(),
        description: formDescription.trim(),
        openingHours: formOpeningHours.trim(),
        isOpenNow: formIsOpenNow,
        status: formStatus,
        featured: formFeatured,
        location: {
          addressLine: formAddressLine.trim(),
          state: formState.trim(),
          district: formDistrict.trim(),
          city: formCity.trim(),
          area: formArea.trim(),
          pinCode: formPinCode.trim(),
          latitude: formLatitude.trim() ? Number(formLatitude.trim()) : null,
          longitude: formLongitude.trim() ? Number(formLongitude.trim()) : null,
          googleMapsUrl: formGoogleMapsUrl.trim(),
        },
        images: formImages,
        products: editingShopId
          ? undefined
          : formProducts.filter((p) => p.name.trim() && p.price.trim()),
      };

      if (editingShopId) {
        await api.adminUpdateShop(editingShopId, payload);
        notifySuccess(`Updated "${formName}" in database.`);
      } else {
        await api.adminCreateShop(payload);
        notifySuccess(`Added "${formName}" to database.`);
      }
      setShopModalOpen(false);
      setIntelligenceRefreshSeq((n) => n + 1);
      await Promise.all([
        loadOverview(),
        adminSection === 'manage-businesses' || adminSection === 'pending-approvals'
          ? loadManageBusinesses()
          : Promise.resolve(),
        refreshPublicData(),
      ]);
    } catch (err: any) {
      setBannerError(err?.message || 'Could not save shop details');
    } finally {
      setSavingShop(false);
    }
  };

  const handleStatusChange = async (shopId: string, status: ShopStatus) => {
    try {
      const res = await api.adminUpdateShopStatus(shopId, status);
      if (viewingShop && viewingShop.id === shopId) {
        setViewingShop(res.shop);
      }
      notifySuccess(
        status === 'active'
          ? `Approved listing for "${res.shop.name}" (Listing: active · Ownership: ${res.shop.ownershipStatus}).`
          : `Updated "${res.shop.name}" listing status to ${status}.`
      );
      setIntelligenceRefreshSeq((n) => n + 1);
      await Promise.all([
        loadOverview(),
        adminSection === 'manage-businesses' || adminSection === 'pending-approvals'
          ? loadManageBusinesses()
          : Promise.resolve(),
        refreshPublicData(),
      ]);
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to update status');
    }
  };

  const handleAdminOwnershipStatusChange = async (
    shop: Shop,
    ownershipStatus: OwnershipStatus
  ) => {
    setUpdatingOwnership(true);
    setBannerError(null);
    try {
      const res = await api.adminUpdateOwnershipStatus(shop.id, { ownershipStatus });
      if (viewingShop && viewingShop.id === shop.id) {
        setViewingShop(res.shop);
      }
      notifySuccess(`Updated ownership status for "${shop.name}" to ${res.shop.ownershipStatus}.`);
      setIntelligenceRefreshSeq((n) => n + 1);
      await Promise.all([
        loadOverview(),
        adminSection === 'manage-businesses' || adminSection === 'pending-approvals'
          ? loadManageBusinesses()
          : Promise.resolve(),
        refreshPublicData(),
      ]);
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to update ownership status');
    } finally {
      setUpdatingOwnership(false);
    }
  };

  const openViewingShopById = async (shopId: string) => {
    try {
      const found =
        bizRows.find((s) => s.id === shopId) || shops.find((s) => s.id === shopId);
      if (found) {
        setViewingShop(found);
        return;
      }
      const res = await api.getShopById(shopId);
      setViewingShop(res.shop);
    } catch (err: any) {
      setBannerError(err?.message || 'Could not load shop details');
    }
  };

  const handleConfirmBulkAction = async () => {
    if (!bulkModalStatus || !bulkReviewConfirmed || selectedBusinessList.length === 0) return;
    setBulkSubmitting(true);
    setBannerError(null);
    try {
      const ids = selectedBusinessList.map((s) => s.id);
      const res = await api.adminBulkUpdateBusinessStatus({
        ids,
        status: bulkModalStatus,
        reviewedConfirmed: true,
      });
      setBulkModalStatus(null);
      setBulkReviewConfirmed(false);
      setSelectedBusinesses({});
      notifySuccess(
        `Bulk updated ${res.updatedCount} reviewed business record${res.updatedCount === 1 ? '' : 's'} to "${res.status}"${res.failedCount > 0 ? ` (${res.failedCount} failed)` : ''}.`
      );
      setIntelligenceRefreshSeq((n) => n + 1);
      await Promise.all([
        loadOverview(),
        adminSection === 'manage-businesses' || adminSection === 'pending-approvals'
          ? loadManageBusinesses()
          : Promise.resolve(),
        refreshPublicData(),
      ]);
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to apply bulk status update');
    } finally {
      setBulkSubmitting(false);
    }
  };

  const handleToggleFeatured = async (shopId: string) => {
    try {
      await api.adminToggleShopFeatured(shopId);
      setIntelligenceRefreshSeq((n) => n + 1);
      await Promise.all([
        loadOverview(),
        adminSection === 'manage-businesses' || adminSection === 'pending-approvals'
          ? loadManageBusinesses()
          : Promise.resolve(),
        refreshPublicData(),
      ]);
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to update featured flag');
    }
  };

  const handleConfirmDeleteShop = async () => {
    if (!confirmDeleteShop) return;
    setDeletingShop(true);
    try {
      await api.adminDeleteShop(confirmDeleteShop.id);
      notifySuccess(`Deleted "${confirmDeleteShop.name}" from database.`);
      setSelectedBusinesses((prev) => {
        const next = { ...prev };
        delete next[confirmDeleteShop.id];
        return next;
      });
      if (viewingShop?.id === confirmDeleteShop.id) {
        setViewingShop(null);
      }
      setConfirmDeleteShop(null);
      setIntelligenceRefreshSeq((n) => n + 1);
      await Promise.all([
        loadOverview(),
        adminSection === 'manage-businesses' || adminSection === 'pending-approvals'
          ? loadManageBusinesses()
          : Promise.resolve(),
        refreshPublicData(),
      ]);
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to delete shop');
    } finally {
      setDeletingShop(false);
    }
  };

  const handleAddProductToShop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!productModalShop) return;
    setSavingProduct(true);
    try {
      await api.adminAddProduct(productModalShop.id, {
        name: prodName.trim(),
        price: prodPrice.trim(),
        category: prodCat.trim() || productModalShop.categoryName,
        availability: prodAvail,
        description: prodDesc.trim(),
        imageUrl: prodImageUrl.trim(),
      });
      setProdName('');
      setProdPrice('');
      setProdCat('');
      setProdDesc('');
      setProdImageUrl('');
      notifySuccess('Product added to shop.');
      await Promise.all([loadOverview(), refreshPublicData()]);
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to add product');
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProductFromShop = async (productId: string) => {
    try {
      await api.adminDeleteProduct(productId);
      notifySuccess('Product deleted.');
      await Promise.all([loadOverview(), refreshPublicData()]);
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to delete product');
    }
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCat(true);
    try {
      if (editingCatId) {
        await api.adminUpdateCategory(editingCatId, {
          name: catName.trim(),
          icon: catIcon.trim() || 'storefront',
          description: catDesc.trim(),
        });
        notifySuccess('Category updated.');
      } else {
        await api.adminCreateCategory({
          name: catName.trim(),
          icon: catIcon.trim() || 'storefront',
          description: catDesc.trim(),
        });
        notifySuccess('Category created.');
      }
      setCatModalOpen(false);
      await Promise.all([loadOverview(), refreshPublicData()]);
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to save category');
    } finally {
      setSavingCat(false);
    }
  };

  const handleDeleteCategory = async (catId: string) => {
    try {
      await api.adminDeleteCategory(catId);
      notifySuccess('Category deleted.');
      await Promise.all([loadOverview(), refreshPublicData()]);
    } catch (err: any) {
      setBannerError(err?.message || 'Cannot delete category');
    }
  };

  const totalCount = stats?.totalBusinesses ?? shops.length;
  const pendingCount = stats?.pendingBusinesses ?? shops.filter((s) => s.status === 'pending').length;
  const activeCount = stats?.activeBusinesses ?? shops.filter((s) => s.status === 'active').length;
  const rejectedCount = stats?.rejectedBusinesses ?? shops.filter((s) => s.status === 'rejected').length;
  const suspendedCount = stats?.suspendedBusinesses ?? shops.filter((s) => s.status === 'suspended').length;
  const osmCount = stats?.openStreetMapBusinesses ?? 0;
  const totalVendorsCount = stats?.totalVendors ?? vendors.length;
  const totalCustomersCount = stats?.totalCustomers ?? customers.length;
  const verifiedBusinessesCount = stats?.verifiedBusinesses ?? 0;
  const pendingClaimsCount = stats?.pendingOwnershipClaims ?? 0;
  const pendingPromotionsCount = stats?.pendingPromotions ?? 0;
  const publishedPromotionsCount = stats?.publishedPromotions ?? 0;
  const openReportsCount =
    stats?.openReports ??
    reports.filter((r) => r.status === 'Open' || r.status === 'Under Review').length;
  const publishedReviewsCount =
    stats?.publishedReviews ?? reviews.filter((r) => r.status === 'Published').length;
  const totalReviewsCount = stats?.totalReviews ?? reviews.length;
  const repliedEnquiriesCount =
    stats?.repliedEnquiries ??
    enquiries.filter((e) => {
      const s = e.status as string;
      return s === 'Responded' || s === 'Replied';
    }).length;
  const totalEnquiriesCount = stats?.totalEnquiries ?? enquiries.length;

  const handleModerateReview = async (reviewId: string, status: ReviewStatus) => {
    try {
      await api.adminModerateReview(reviewId, {
        status,
        moderationNote: reviewDraftNotes[reviewId] || '',
      });
      notifySuccess(`Review updated to ${status}.`);
      await loadOverview();
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to moderate review');
    }
  };

  const handleUpdateReport = async (reportId: string, status: ReportStatus) => {
    try {
      await api.adminUpdateReport(reportId, {
        status,
        adminNote: reportDraftNotes[reportId] || '',
      });
      notifySuccess(`Report marked as ${status}.`);
      await loadOverview();
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to update report');
    }
  };

  const handleToggleUserAccount = async (userId: string) => {
    try {
      const res = await api.adminToggleUserStatus(userId);
      notifySuccess(`${res.user.name} (${res.user.role}) is now ${res.user.status}.`);
      await loadOverview();
    } catch (err: any) {
      setBannerError(err?.message || 'Failed to update account status');
    }
  };

  const runGeoJsonPreview = async (opts: { file?: File | null; geojson?: unknown }) => {
    setLoadingPreview(true);
    setPreviewError(null);
    setOsmError(null);
    try {
      const preview = await api.adminPreviewGeoJson(opts);
      setPreviewData(preview);
      setSchemaInfo(preview.schema);
      setSelectedKeys(new Set(preview.items.filter((i) => i.importable).map((i) => i.previewKey)));
      setCategoryOverrides({});
    } catch (err: any) {
      setPreviewData(null);
      setSelectedKeys(new Set());
      setPreviewError(err?.message || 'Failed to parse GeoJSON file');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleOsmFileChange = async (file: File | null) => {
    setOsmFile(file);
    setOsmFileName(file ? file.name : '');
    setOsmResult(null);
    setOsmError(null);
    setPreviewError(null);
    if (!file) {
      setPreviewData(null);
      setSelectedKeys(new Set());
      return;
    }
    await runGeoJsonPreview({ file });
  };

  const handlePreviewPastedGeoJson = async () => {
    setOsmResult(null);
    setOsmError(null);
    setPreviewError(null);
    if (!osmText.trim()) {
      setPreviewError('Please paste GeoJSON FeatureCollection content or upload a file.');
      return;
    }
    try {
      const parsed = JSON.parse(osmText);
      setOsmFile(null);
      setOsmFileName('Pasted GeoJSON');
      await runGeoJsonPreview({ geojson: parsed });
    } catch {
      setPreviewError('Invalid JSON syntax in pasted GeoJSON.');
    }
  };

  const togglePreviewRow = (previewKey: string, importable: boolean) => {
    if (!importable) return;
    setSelectedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(previewKey)) next.delete(previewKey);
      else next.add(previewKey);
      return next;
    });
  };

  const selectAllImportable = () => {
    if (!previewData) return;
    setSelectedKeys(new Set(previewData.items.filter((i) => i.importable).map((i) => i.previewKey)));
  };

  const deselectAllPreview = () => {
    setSelectedKeys(new Set());
  };

  const handleImportSelectedShops = async () => {
    if (!previewData) return;
    const chosen = previewData.items.filter(
      (item) => item.importable && selectedKeys.has(item.previewKey)
    );
    if (chosen.length === 0) {
      setOsmError('Please select at least one shop in the preview table to import.');
      return;
    }

    setImportingOsm(true);
    setOsmError(null);
    setOsmResult(null);

    try {
      const payloadItems: OsmSelectableItemInput[] = chosen.map((item) => ({
        elementType: item.elementType,
        elementId: item.elementId,
        osmId: item.osmId,
        name: item.name,
        category:
          categoryOverrides[item.previewKey] !== undefined
            ? categoryOverrides[item.previewKey]
            : item.category,
        address: item.address,
        city: item.city,
        district: item.district,
        state: item.state,
        area: item.area,
        pincode: item.pincode,
        phone: item.phone,
        website: item.website,
        openingHours: item.openingHours,
        latitude: item.latitude,
        longitude: item.longitude,
        description: item.description,
        imageUrl: item.imageUrl,
      }));

      const res = await api.adminImportSelectedOsmShops(payloadItems);
      setOsmResult(res);
      if (res.importedCount > 0) {
        notifySuccess(
          `Imported ${res.importedCount} shop${res.importedCount === 1 ? '' : 's'} as pending approval${res.failedCount > 0 ? ` (${res.failedCount} failed)` : ''}.`
        );
      } else if (res.failedCount > 0) {
        setOsmError(`Import finished with ${res.failedCount} failed record(s).`);
      }

      // Refresh admin data & re-run preview so imported OSM elements now reflect DB duplicate detection
      await loadOverview();
      if (osmFile) {
        await runGeoJsonPreview({ file: osmFile });
      } else if (osmText.trim()) {
        try {
          await runGeoJsonPreview({ geojson: JSON.parse(osmText) });
        } catch {
          // ignore
        }
      }
    } catch (err: any) {
      setOsmError(err?.message || 'Failed to import selected shops into public.businesses');
    } finally {
      setImportingOsm(false);
    }
  };

  const navItems: {
    id: AdminSection;
    label: string;
    icon: string;
    badge?: string | number;
    badgeTone?: 'neutral' | 'secondary' | 'error';
  }[] = [
    { id: 'overview', label: 'Dashboard Overview', icon: 'analytics' },
    { id: 'platform-analytics', label: 'Platform Analytics', icon: 'monitoring' },
    {
      id: 'manage-businesses',
      label: 'Manage Businesses',
      icon: 'storefront',
      badge: totalCount.toLocaleString(),
      badgeTone: 'neutral',
    },
    {
      id: 'pending-approvals',
      label: 'Pending Approvals',
      icon: 'pending_actions',
      badge: pendingCount > 0 ? pendingCount.toLocaleString() : undefined,
      badgeTone: 'secondary',
    },
    {
      id: 'ownership-claims',
      label: 'Ownership Claims',
      icon: 'verified_user',
      badge: pendingClaimsCount > 0 ? pendingClaimsCount : undefined,
      badgeTone: 'secondary',
    },
    {
      id: 'promotions-moderation',
      label: 'Promotions Moderation',
      icon: 'campaign',
      badge: pendingPromotionsCount > 0 ? pendingPromotionsCount : undefined,
      badgeTone: 'secondary',
    },
    { id: 'data-quality', label: 'Data Quality Center', icon: 'fact_check' },
    { id: 'location-verification', label: 'Location Verification', icon: 'pin_drop' },
    { id: 'duplicate-detection', label: 'Duplicate Detection', icon: 'difference' },
    { id: 'import-local-shops', label: 'Import Local Shops', icon: 'upload_file' },
    {
      id: 'categories',
      label: 'Categories',
      icon: 'category',
      badge: categories.length,
      badgeTone: 'neutral',
    },
    {
      id: 'reviews',
      label: 'Reviews',
      icon: 'reviews',
      badge: reviews.length,
      badgeTone: 'neutral',
    },
    {
      id: 'reports',
      label: 'Reports and Complaints',
      icon: 'flag',
      badge: openReportsCount > 0 ? openReportsCount : undefined,
      badgeTone: 'error',
    },
    {
      id: 'vendor-accounts',
      label: 'Vendor Accounts',
      icon: 'badge',
      badge: totalVendorsCount,
      badgeTone: 'neutral',
    },
    {
      id: 'customer-accounts',
      label: 'Customer Accounts',
      icon: 'group',
      badge: totalCustomersCount,
      badgeTone: 'neutral',
    },
    {
      id: 'enquiries',
      label: 'Enquiries',
      icon: 'mail',
      badge: totalEnquiriesCount,
      badgeTone: 'neutral',
    },
    { id: 'audit-logs', label: 'Audit Logs', icon: 'history' },
  ];

  const handleSidebarNavigate = (section: AdminSection) => {
    if (section === 'pending-approvals' || section === 'manage-businesses') {
      setBizPage(1);
    }
    navigateAdmin(section);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-light-surface-container-low text-light-on-surface font-body">
      {/* Persistent Sticky Admin Sidebar */}
      <aside className="w-full lg:w-64 shrink-0 bg-light-surface border-b lg:border-b-0 lg:border-r border-light-outline-variant lg:sticky lg:top-0 lg:h-screen flex flex-col justify-between">
        <div className="flex flex-col min-h-0 flex-1">
          <div className="h-16 px-5 border-b border-light-outline-variant flex items-center justify-between shrink-0">
            <button
              type="button"
              onClick={() => navigateAdmin('overview')}
              className="flex items-center gap-2.5 text-light-primary cursor-pointer"
            >
              <span className="w-8 h-8 rounded bg-light-primary text-light-on-primary flex items-center justify-center">
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  admin_panel_settings
                </span>
              </span>
              <span className="font-headline text-title-lg text-light-on-surface">NearNest</span>
            </button>
            <span className="px-2 py-0.5 rounded-full bg-light-secondary-container text-light-on-secondary-container font-label text-label-sm">
              Admin
            </span>
          </div>

          <nav
            aria-label="Admin Navigation"
            className="p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-y-auto flex-1"
          >
            {navItems.map((item) => {
              const isActive = adminSection === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSidebarNavigate(item.id)}
                  className={`flex items-center justify-between gap-2.5 px-3 py-2 rounded font-label text-label-md shrink-0 text-left cursor-pointer whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:bg-light-surface-container-low'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full font-label text-label-sm tabular-nums ${
                        isActive
                          ? 'bg-light-on-primary/20 text-light-on-primary'
                          : item.badgeTone === 'error'
                          ? 'bg-light-error text-light-on-error'
                          : item.badgeTone === 'secondary'
                          ? 'bg-light-secondary text-light-on-secondary'
                          : 'bg-light-surface-container text-light-on-surface'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:flex flex-col gap-1 p-3 border-t border-light-outline-variant shrink-0">
          <div className="px-3 py-2 text-body-sm text-light-on-surface-variant truncate">
            {sessionUser.email}
          </div>
          <button
            type="button"
            onClick={() => navigate('home')}
            className="flex items-center gap-3 px-3 py-2 rounded text-light-primary hover:bg-light-surface-container-low font-label text-label-md cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              public
            </span>
            <span>Customer website</span>
          </button>
          <ThemeToggle variant="menu" />
          <button
            type="button"
            onClick={() => setPasswordModalOpen(true)}
            className="flex items-center gap-3 px-3 py-2 rounded text-light-on-surface-variant hover:bg-light-surface-container-low font-label text-label-md cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              lock
            </span>
            <span>Account &amp; Password</span>
          </button>
          <button
            type="button"
            onClick={() => logout()}
            className="flex items-center gap-3 px-3 py-2 rounded text-light-on-surface-variant hover:bg-light-surface-container-low font-label text-label-md cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              logout
            </span>
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Admin Workspace */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="min-h-16 py-2 bg-light-surface border-b border-light-outline-variant px-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3 min-w-0">
            {adminSection !== 'overview' && (
              <button
                type="button"
                onClick={() => navigateAdmin('overview')}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-md hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
              >
                <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                  arrow_back
                </span>
                <span>Back to Dashboard Overview</span>
              </button>
            )}
            <div className="min-w-0">
              <p className="font-label text-label-sm text-light-on-surface-variant">
                Admin Console / {ADMIN_SECTION_LABELS[adminSection]}
              </p>
              <h1 className="font-headline text-headline-sm text-light-on-surface truncate">
                {ADMIN_SECTION_LABELS[adminSection]}
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => navigateAdmin('import-local-shops')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface text-light-primary font-label text-label-lg hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                upload_file
              </span>
              <span>Import Local Shops</span>
            </button>
            <button
              type="button"
              onClick={openAddShopModal}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                add_business
              </span>
              <span>Add new shop</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6 max-w-7xl w-full mx-auto flex flex-col gap-6">
          {bannerError && (
            <div className="px-4 py-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-md">
              {bannerError}
            </div>
          )}
          {bannerSuccess && (
            <div className="px-4 py-3 rounded bg-success-container text-on-success-container font-label text-label-md">
              {bannerSuccess}
            </div>
          )}

          {/* Dashboard Overview Section */}
          {adminSection === 'overview' && (
            <div className="flex flex-col gap-6">
              {/* 6 Live Platform Metric Cards */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                <button
                  type="button"
                  onClick={() => openManageBusinessesWith({ status: 'all', dataSource: 'all' })}
                  className="text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-md p-4 transition-colors cursor-pointer"
                >
                  <p className="font-body text-body-sm text-light-on-surface-variant">Total Businesses</p>
                  <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-1">
                    {loading && !stats ? '—' : totalCount.toLocaleString()}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => navigateAdmin('pending-approvals')}
                  className="text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-md p-4 transition-colors cursor-pointer"
                >
                  <p className="font-body text-body-sm text-light-on-surface-variant">Pending Businesses</p>
                  <p className="font-headline text-headline-md text-light-secondary tabular-nums mt-1">
                    {loading && !stats ? '—' : pendingCount.toLocaleString()}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => openManageBusinessesWith({ status: 'active' })}
                  className="text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-md p-4 transition-colors cursor-pointer"
                >
                  <p className="font-body text-body-sm text-light-on-surface-variant">Active Businesses</p>
                  <p className="font-headline text-headline-md text-light-primary tabular-nums mt-1">
                    {loading && !stats ? '—' : activeCount.toLocaleString()}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => openManageBusinessesWith({ status: 'rejected' })}
                  className="text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-md p-4 transition-colors cursor-pointer"
                >
                  <p className="font-body text-body-sm text-light-on-surface-variant">Rejected Businesses</p>
                  <p className="font-headline text-headline-md text-light-error tabular-nums mt-1">
                    {loading && !stats ? '—' : rejectedCount.toLocaleString()}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => navigateAdmin('vendor-accounts')}
                  className="text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-md p-4 transition-colors cursor-pointer"
                >
                  <p className="font-body text-body-sm text-light-on-surface-variant">Total Vendors</p>
                  <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-1">
                    {loading && !stats ? '—' : totalVendorsCount.toLocaleString()}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => navigateAdmin('customer-accounts')}
                  className="text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-md p-4 transition-colors cursor-pointer"
                >
                  <p className="font-body text-body-sm text-light-on-surface-variant">Total Customers</p>
                  <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-1">
                    {loading && !stats ? '—' : totalCustomersCount.toLocaleString()}
                  </p>
                </button>
              </div>

              {/* Hyperlocal Marketplace & Automated Approval KPIs */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
                <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Approved Vendors
                  </p>
                  <p className="font-headline text-headline-md text-light-secondary tabular-nums mt-1">
                    {loading && !stats ? '—' : (stats?.approvedVendors ?? 0).toLocaleString()}
                  </p>
                </div>
                <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Flagged / Pending Alerts
                  </p>
                  <p className="font-headline text-headline-md text-light-error tabular-nums mt-1">
                    {loading && !stats
                      ? '—'
                      : (stats?.flaggedBusinesses ?? alerts.length).toLocaleString()}
                  </p>
                </div>
                <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Total Products
                  </p>
                  <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-1">
                    {loading && !stats ? '—' : (stats?.totalProducts ?? 0).toLocaleString()}
                  </p>
                </div>
                <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Total Orders
                  </p>
                  <p className="font-headline text-headline-md text-light-primary tabular-nums mt-1">
                    {loading && !stats ? '—' : (stats?.totalOrders ?? 0).toLocaleString()}
                  </p>
                </div>
                <div className="bg-light-surface border border-light-outline-variant rounded-md p-4">
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Active Orders
                  </p>
                  <p className="font-headline text-headline-md text-light-secondary tabular-nums mt-1">
                    {loading && !stats ? '—' : (stats?.activeOrders ?? 0).toLocaleString()}
                  </p>
                </div>
              </div>

              {/* Quick-Review Moderation Triage Queue */}
              <section className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      Quick-Review Triage Queue
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Jump straight into items waiting for administrator approval or moderation.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                  {(
                    [
                      {
                        label: 'Pending businesses',
                        count: pendingCount,
                        icon: 'pending_actions',
                        section: 'pending-approvals' as AdminSection,
                        urgent: pendingCount > 0,
                      },
                      {
                        label: 'Ownership claims',
                        count: stats?.pendingOwnershipClaims ?? 0,
                        icon: 'verified_user',
                        section: 'ownership-claims' as AdminSection,
                        urgent: (stats?.pendingOwnershipClaims ?? 0) > 0,
                      },
                      {
                        label: 'Pending promotions',
                        count: stats?.pendingPromotions ?? 0,
                        icon: 'campaign',
                        section: 'promotions-moderation' as AdminSection,
                        urgent: (stats?.pendingPromotions ?? 0) > 0,
                      },
                      {
                        label: 'Open reports',
                        count: reports.filter((r) => r.status === 'Open').length,
                        icon: 'flag',
                        section: 'reports' as AdminSection,
                        urgent: reports.some((r) => r.status === 'Open'),
                      },
                      {
                        label: 'New enquiries',
                        count: enquiries.filter((e) => e.status === 'New').length,
                        icon: 'mail',
                        section: 'enquiries' as AdminSection,
                        urgent: enquiries.some((e) => e.status === 'New'),
                      },
                    ]
                  ).map((item) => (
                    <button
                      key={item.section}
                      type="button"
                      onClick={() => navigateAdmin(item.section)}
                      className={`text-left rounded-md border p-3.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                        item.urgent
                          ? 'border-light-primary/50 bg-light-surface-container-low hover:border-light-primary'
                          : 'border-light-outline-variant bg-light-surface hover:border-light-primary'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-label text-label-sm text-light-on-surface-variant truncate">
                          {item.label}
                        </p>
                        <p className="font-headline text-headline-sm text-light-on-surface tabular-nums mt-0.5">
                          {item.count.toLocaleString()}
                        </p>
                      </div>
                      <span
                        className={`material-symbols-outlined text-title-lg shrink-0 ${
                          item.urgent ? 'text-light-primary' : 'text-light-outline'
                        }`}
                        aria-hidden="true"
                      >
                        {item.icon}
                      </span>
                    </button>
                  ))}
                </div>
              </section>

              <AdminDirectoryInsightsCharts onOpenBulkTools={() => navigateAdmin('categories')} />

              {/* Suspicious Account Alerts & Flagged Registrations */}
              <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      Suspicious Account Alerts &amp; Flagged Registrations ({alerts.length})
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Duplicate phone numbers, nearby same-category overlap, spam patterns, and incomplete registrations awaiting review
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigateAdmin('pending-approvals')}
                    className="font-label text-label-md text-light-primary hover:underline cursor-pointer"
                  >
                    Open Pending Queue →
                  </button>
                </div>

                {alerts.length === 0 ? (
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    No suspicious or flagged vendor registrations detected.
                  </p>
                ) : (
                  <div className="divide-y divide-light-outline-variant border-t border-light-outline-variant">
                    {alerts.slice(0, 10).map((alert) => (
                      <div
                        key={alert.id}
                        className="py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 font-label text-label-sm">
                            <span
                              className={
                                alert.severity === 'high'
                                  ? 'text-light-error font-semibold uppercase'
                                  : 'text-warning font-semibold uppercase'
                              }
                            >
                              {alert.severity} · {alert.approvalStatus}
                            </span>
                            <span aria-hidden="true">·</span>
                            <span className="text-light-on-surface-variant tabular-nums">
                              {new Date(alert.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="font-title text-title-sm text-light-on-surface mt-0.5">
                            {alert.shopName}
                          </p>
                          <p className="font-body text-body-sm text-light-on-surface-variant">
                            {[
                              alert.ownerName ? `Owner: ${alert.ownerName}` : '',
                              alert.mobileNumber ? `Phone: ${alert.mobileNumber}` : '',
                              [alert.city, alert.pinCode].filter(Boolean).join(' '),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                          <p className="font-body text-body-sm text-light-error mt-0.5">
                            {alert.reason}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={() => openViewingShopById(alert.shopId)}
                            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                          >
                            Inspect
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(alert.shopId, 'active')}
                            className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer"
                          >
                            Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(alert.shopId, 'rejected')}
                            className="px-3 py-1.5 rounded border border-light-outline-variant text-light-error font-label text-label-sm hover:bg-light-error-container/30 cursor-pointer"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            onClick={() => handleStatusChange(alert.shopId, 'suspended')}
                            className="px-3 py-1.5 rounded border border-light-outline-variant text-light-on-surface-variant font-label text-label-sm cursor-pointer"
                          >
                            Suspend
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Intelligence Quick-Launch Cards */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <button
                  type="button"
                  onClick={() => navigateAdmin('data-quality')}
                  className="text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-md p-5 flex items-start gap-3.5 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded bg-light-surface-container text-light-primary flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      fact_check
                    </span>
                  </span>
                  <div>
                    <h2 className="font-title text-title-sm text-light-on-surface">
                      Data Quality Center
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                      Audit missing phone numbers, uncategorized listings, hours, and PIN codes.
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigateAdmin('location-verification')}
                  className="text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-md p-5 flex items-start gap-3.5 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded bg-light-secondary-container text-light-on-secondary-container flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      pin_drop
                    </span>
                  </span>
                  <div>
                    <h2 className="font-title text-title-sm text-light-on-surface">
                      Location Verification
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                      Verify coordinates, street addresses, city/area mapping, and Maps URLs.
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigateAdmin('duplicate-detection')}
                  className="text-left bg-light-surface border border-light-outline-variant hover:border-light-primary rounded-md p-5 flex items-start gap-3.5 transition-colors cursor-pointer"
                >
                  <span className="w-10 h-10 rounded bg-warning-container text-on-warning-container flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      difference
                    </span>
                  </span>
                  <div>
                    <h2 className="font-title text-title-sm text-light-on-surface">
                      Duplicate Detection
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                      Spot duplicate OpenStreetMap IDs and matching business names across cities.
                    </p>
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <section className="lg:col-span-6 bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      Platform activity &amp; moderation summary
                    </h2>
                    <button
                      type="button"
                      onClick={() => openManageBusinessesWith({ status: 'pending', dataSource: '__osm__' })}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                        fact_check
                      </span>
                      <span>Review OpenStreetMap Queue</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                    <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        OpenStreetMap Imports
                      </p>
                      <p className="font-headline text-headline-md text-light-primary tabular-nums mt-1">
                        {osmCount.toLocaleString()}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setBizOwnershipFilter('verified');
                        setBizStatusFilter('all');
                        setBizPage(1);
                        navigateAdmin('manage-businesses');
                      }}
                      className="text-left p-4 rounded border border-light-outline-variant hover:border-light-primary bg-light-surface-container-low cursor-pointer"
                    >
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Owner Verified Shops
                      </p>
                      <p className="font-headline text-headline-md text-light-secondary tabular-nums mt-1">
                        {verifiedBusinessesCount.toLocaleString()}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateAdmin('ownership-claims')}
                      className="text-left p-4 rounded border border-light-outline-variant hover:border-light-primary bg-light-surface-container-low cursor-pointer"
                    >
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Claims Pending Review
                      </p>
                      <p className="font-headline text-headline-md text-light-primary tabular-nums mt-1">
                        {pendingClaimsCount.toLocaleString()}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateAdmin('promotions-moderation')}
                      className="text-left p-4 rounded border border-light-outline-variant hover:border-light-primary bg-light-surface-container-low cursor-pointer"
                    >
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Promotions Queue / Live
                      </p>
                      <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-1">
                        {pendingPromotionsCount} / {publishedPromotionsCount}
                      </p>
                    </button>
                    <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Suspended Businesses
                      </p>
                      <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-1">
                        {suspendedCount.toLocaleString()}
                      </p>
                    </div>
                    <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Reports · Enquiries
                      </p>
                      <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-1">
                        {openReportsCount} · {repliedEnquiriesCount}/{totalEnquiriesCount}
                      </p>
                    </div>
                  </div>
                  <div className="border-t border-light-outline-variant pt-4">
                    <h3 className="font-title text-title-sm text-light-on-surface mb-3">
                      Active listings by category
                    </h3>
                    <div className="flex flex-col gap-2">
                      {categories.map((cat) => (
                        <div key={cat.id} className="flex items-center justify-between text-body-sm">
                          <span className="text-light-on-surface">{cat.name}</span>
                          <span className="font-label text-label-md text-light-primary tabular-nums">
                            {(cat.shopCount ?? 0).toLocaleString()} active shops
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </section>

                <section className="lg:col-span-6 bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      Recent administrative audit trail
                    </h2>
                    <button
                      type="button"
                      onClick={() => navigateAdmin('audit-logs')}
                      className="font-label text-label-md text-light-primary hover:underline cursor-pointer"
                    >
                      View all
                    </button>
                  </div>
                  {auditLogs.length === 0 ? (
                    <p className="font-body text-body-md text-light-on-surface-variant">
                      No administrative actions logged yet.
                    </p>
                  ) : (
                    <div className="divide-y divide-light-outline-variant">
                      {auditLogs.slice(0, 8).map((log) => (
                        <div key={log.id} className="py-2.5 flex flex-col gap-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-label text-label-sm text-light-primary">
                              {log.action}
                            </span>
                            <span className="font-body text-body-sm text-light-outline tabular-nums">
                              {new Date(log.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="font-body text-body-sm text-light-on-surface">{log.summary}</p>
                          <p className="font-body text-body-sm text-light-on-surface-variant">
                            By {log.adminEmail}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          )}

          {/* Platform Analytics Section */}
          {adminSection === 'platform-analytics' && (
            <div className="flex flex-col gap-6">
              <AdminDirectoryInsightsCharts onOpenBulkTools={() => navigateAdmin('categories')} />
              <AdminPlatformAnalyticsSection refreshTrigger={intelligenceRefreshSeq} />
            </div>
          )}

          {/* Manage Businesses & Dedicated Pending Approvals (Scalable Searchable & Paginated Table + Bulk Review) */}
          {(adminSection === 'manage-businesses' || adminSection === 'pending-approvals') && (
            <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden flex flex-col">
              <div className="p-5 border-b border-light-outline-variant flex flex-col gap-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      {adminSection === 'pending-approvals'
                        ? `Pending Approvals (${pendingCount.toLocaleString()})`
                        : 'Manage Businesses'}
                    </h2>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                      Listing approval (Pending, Active, Rejected, Suspended) is strictly separated
                      from Ownership status (Unclaimed, Verification Pending, Verified, Verification
                      Rejected). OpenStreetMap imports remain Unclaimed until a verified claim is
                      approved.
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBizDataSourceFilter((prev) => (prev === '__osm__' ? 'all' : '__osm__'));
                        setBizPage(1);
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded font-label text-label-sm cursor-pointer ${
                        bizDataSourceFilter === '__osm__'
                          ? 'bg-light-primary text-light-on-primary'
                          : 'border border-light-outline-variant text-light-primary hover:bg-light-surface-container-low'
                      }`}
                    >
                      <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                        travel_explore
                      </span>
                      <span>Review OpenStreetMap Records ({osmCount.toLocaleString()})</span>
                    </button>
                    <button
                      type="button"
                      disabled={bizRows.length === 0}
                      onClick={() =>
                        downloadCsvFile(`nearnest-businesses-page-${bizPage}.csv`, [
                          ['Name', 'Category', 'Status', 'Ownership', 'City', 'Area', 'Phone', 'Source'],
                          ...bizRows.map((s) => [
                            s.name,
                            s.categoryName || '',
                            s.status,
                            s.ownershipStatus || 'Unclaimed',
                            s.location?.city || '',
                            s.location?.area || '',
                            s.mobileNumber || '',
                            s.dataSource || '',
                          ]),
                        ])
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:border-light-primary disabled:opacity-45 cursor-pointer"
                    >
                      <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                        download
                      </span>
                      <span>Export CSV</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBizSearchInput('');
                        setBizSearchQuery('');
                        setBizStatusFilter('all');
                        setBizOwnershipFilter('all');
                        setBizCategoryFilter('all');
                        setBizCityFilter('all');
                        setBizDataSourceFilter('all');
                        setBizSortBy('newest');
                        setBizPage(1);
                      }}
                      className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant hover:bg-light-surface-container-low cursor-pointer"
                    >
                      Reset filters
                    </button>
                  </div>
                </div>

                {/* Status Filter Pills (Hidden when dedicated Pending Approvals view is active) */}
                {adminSection !== 'pending-approvals' && (
                  <div className="flex flex-wrap items-center gap-2">
                    {(
                      [
                        { id: 'all', label: `All (${totalCount.toLocaleString()})` },
                        { id: 'pending', label: `Pending (${pendingCount.toLocaleString()})` },
                        { id: 'active', label: `Active (${activeCount.toLocaleString()})` },
                        { id: 'rejected', label: `Rejected (${rejectedCount.toLocaleString()})` },
                        { id: 'suspended', label: `Suspended (${suspendedCount.toLocaleString()})` },
                      ] as const
                    ).map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => {
                          setBizStatusFilter(st.id);
                          setBizPage(1);
                        }}
                        className={`px-3 py-1.5 rounded font-label text-label-sm cursor-pointer ${
                          bizStatusFilter === st.id
                            ? 'bg-light-primary text-light-on-primary'
                            : 'border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low'
                        }`}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                )}

                {/* Search + Ownership, Category, City, Data Source Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                  <div className="relative lg:col-span-2">
                    <span
                      className="material-symbols-outlined text-title-md text-light-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    >
                      search
                    </span>
                    <input
                      type="search"
                      value={bizSearchInput}
                      onChange={(e) => setBizSearchInput(e.target.value)}
                      placeholder="Search business name, address, city, phone, OSM ID... (press /)"
                      className="w-full rounded border border-light-outline-variant bg-light-surface pl-9 pr-8 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                    />
                    {bizSearchInput && (
                      <button
                        type="button"
                        onClick={() => setBizSearchInput('')}
                        aria-label="Clear search"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-light-outline hover:text-light-on-surface cursor-pointer font-label text-label-md"
                      >
                        ×
                      </button>
                    )}
                  </div>

                  <select
                    aria-label="Filter by ownership status"
                    value={bizOwnershipFilter}
                    onChange={(e) => {
                      setBizOwnershipFilter(
                        e.target.value as
                          | 'all'
                          | 'unclaimed'
                          | 'verification_pending'
                          | 'verified'
                          | 'verification_rejected'
                      );
                      setBizPage(1);
                    }}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                  >
                    <option value="all">All ownership states</option>
                    <option value="unclaimed">Unclaimed</option>
                    <option value="verification_pending">Verification Pending</option>
                    <option value="verified">Owner Verified</option>
                    <option value="verification_rejected">Verification Rejected</option>
                  </select>

                  <select
                    aria-label="Filter by category"
                    value={bizCategoryFilter}
                    onChange={(e) => {
                      setBizCategoryFilter(e.target.value);
                      setBizPage(1);
                    }}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                  >
                    <option value="all">All categories</option>
                    <option value="__uncategorized__">Uncategorized</option>
                    {facets.categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by city"
                    value={bizCityFilter}
                    onChange={(e) => {
                      setBizCityFilter(e.target.value);
                      setBizPage(1);
                    }}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                  >
                    <option value="all">All cities</option>
                    {facets.cities.map((city) => (
                      <option key={city} value={city}>
                        {city}
                      </option>
                    ))}
                  </select>

                  <select
                    aria-label="Filter by data source"
                    value={bizDataSourceFilter}
                    onChange={(e) => {
                      setBizDataSourceFilter(e.target.value);
                      setBizPage(1);
                    }}
                    className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm focus:border-light-primary focus:outline-none"
                  >
                    <option value="all">All data sources</option>
                    <option value="__osm__">OpenStreetMap (All)</option>
                    {facets.dataSources.map((src) => (
                      <option key={src} value={src}>
                        {src}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Pagination Info + Page Size & Sort */}
                <div className="flex flex-wrap items-center justify-between gap-3 text-body-sm text-light-on-surface-variant">
                  <p className="tabular-nums">
                    Showing{' '}
                    <strong className="text-light-on-surface">
                      {bizTotal === 0 ? 0 : (bizPage - 1) * bizPageSize + 1}–
                      {Math.min(bizTotal, bizPage * bizPageSize)}
                    </strong>{' '}
                    of <strong className="text-light-on-surface">{bizTotal.toLocaleString()}</strong> matching records
                  </p>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="Sort businesses"
                      value={bizSortBy}
                      onChange={(e) => {
                        setBizSortBy(e.target.value as 'newest' | 'name');
                        setBizPage(1);
                      }}
                      className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1 font-body text-body-sm"
                    >
                      <option value="newest">Newest first</option>
                      <option value="name">Name (A–Z)</option>
                    </select>
                    <select
                      aria-label="Rows per page"
                      value={bizPageSize}
                      onChange={(e) => {
                        setBizPageSize(Number(e.target.value));
                        setBizPage(1);
                      }}
                      className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1 font-body text-body-sm"
                    >
                      <option value={25}>25 / page</option>
                      <option value={50}>50 / page</option>
                      <option value={100}>100 / page</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Bulk Selection Review Bar */}
              {selectedBusinessList.length > 0 && (
                <div className="px-5 py-3 bg-light-secondary-container/60 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="font-label text-label-md text-light-on-surface tabular-nums">
                      {selectedBusinessList.length} record{selectedBusinessList.length === 1 ? '' : 's'} selected
                    </span>
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      (Review required before bulk moderation)
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setBulkReviewConfirmed(false);
                        setBulkModalStatus('active');
                      }}
                      className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer"
                    >
                      Review &amp; Bulk Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkReviewConfirmed(false);
                        setBulkModalStatus('rejected');
                      }}
                      className="px-3 py-1.5 rounded border border-light-error text-light-error bg-light-surface font-label text-label-sm cursor-pointer"
                    >
                      Review &amp; Bulk Reject
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkReviewConfirmed(false);
                        setBulkModalStatus('suspended');
                      }}
                      className="px-3 py-1.5 rounded border border-light-outline-variant text-light-on-surface bg-light-surface font-label text-label-sm cursor-pointer"
                    >
                      Review &amp; Bulk Suspend
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedBusinesses({})}
                      className="px-3 py-1.5 rounded font-label text-label-sm text-light-on-surface-variant hover:underline cursor-pointer"
                    >
                      Clear selection
                    </button>
                  </div>
                </div>
              )}

              {/* Data Table */}
              {bizLoading ? (
                <div className="p-10 text-center font-body text-body-md text-light-on-surface-variant">
                  Loading business records from database...
                </div>
              ) : bizRows.length === 0 ? (
                <div className="p-10 text-center flex flex-col items-center gap-3">
                  <p className="font-body text-body-md text-light-on-surface-variant">
                    No business records match the selected search or filter criteria.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setBizSearchInput('');
                      setBizSearchQuery('');
                      setBizStatusFilter('all');
                      setBizOwnershipFilter('all');
                      setBizCategoryFilter('all');
                      setBizCityFilter('all');
                      setBizDataSourceFilter('all');
                      setBizPage(1);
                    }}
                    className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-primary cursor-pointer"
                  >
                    Clear all filters
                  </button>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <tr>
                        <th className="px-4 py-3 w-10">
                          <input
                            type="checkbox"
                            checked={allOnPageSelected}
                            onChange={toggleSelectCurrentPage}
                            aria-label="Select all businesses on this page"
                            className="w-4 h-4 cursor-pointer"
                          />
                        </th>
                        <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                          Business name
                        </th>
                        <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                          Category
                        </th>
                        <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                          Address
                        </th>
                        <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                          City
                        </th>
                        <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                          Phone
                        </th>
                        <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                          Data source
                        </th>
                        <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                          Ownership status
                        </th>
                        <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                          Listing status
                        </th>
                        <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant text-right">
                          Actions
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {bizRows.map((shop) => {
                        const isSelected = Boolean(selectedBusinesses[shop.id]);
                        const ownershipStatus = shop.ownershipStatus || 'Unclaimed';
                        const addressText =
                          shop.location?.addressLine ||
                          [shop.location?.area, shop.location?.district].filter(Boolean).join(', ') ||
                          '—';
                        return (
                          <tr
                            key={shop.id}
                            className={`hover:bg-light-surface-container-low/50 ${
                              isSelected ? 'bg-light-secondary-container/25' : ''
                            }`}
                          >
                            <td className="px-4 py-3.5 align-top">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => toggleSelectBusiness(shop)}
                                aria-label={`Select ${shop.name}`}
                                className="w-4 h-4 mt-1 cursor-pointer"
                              />
                            </td>
                            <td className="px-4 py-3.5 align-top min-w-[200px]">
                              <button
                                type="button"
                                onClick={() => setViewingShop(shop)}
                                className="text-left font-title text-title-sm text-light-on-surface hover:text-light-primary cursor-pointer"
                              >
                                {shop.name}
                              </button>
                              {shop.osmId && (
                                <p className="font-mono text-label-sm text-light-on-surface-variant mt-0.5">
                                  {shop.osmId}
                                </p>
                              )}
                            </td>
                            <td className="px-4 py-3.5 align-top font-body text-body-sm text-light-on-surface whitespace-nowrap">
                              {shop.categoryName || 'Uncategorized'}
                            </td>
                            <td className="px-4 py-3.5 align-top font-body text-body-sm text-light-on-surface-variant min-w-[180px] max-w-[240px]">
                              <p className="line-clamp-2">{addressText}</p>
                              {shop.location?.pinCode && (
                                <span className="font-mono text-label-sm text-light-outline">
                                  PIN {shop.location.pinCode}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 align-top font-body text-body-sm text-light-on-surface whitespace-nowrap">
                              {shop.location?.city || '—'}
                            </td>
                            <td className="px-4 py-3.5 align-top font-body text-body-sm text-light-on-surface-variant whitespace-nowrap">
                              {shop.mobileNumber || '—'}
                            </td>
                            <td className="px-4 py-3.5 align-top whitespace-nowrap font-body text-body-sm text-light-on-surface-variant">
                              {shop.dataSource || 'Manual'}
                            </td>
                            <td className="px-4 py-3.5 align-top whitespace-nowrap">
                              <span
                                className={`font-label text-label-sm ${
                                  ownershipStatus === 'Verified'
                                    ? 'text-light-secondary'
                                    : ownershipStatus === 'Verification Rejected'
                                    ? 'text-light-error'
                                    : ownershipStatus === 'Verification Pending'
                                    ? 'text-light-primary'
                                    : 'text-light-on-surface-variant'
                                }`}
                              >
                                {ownershipStatus === 'Verified' ? 'Owner Verified' : ownershipStatus}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 align-top whitespace-nowrap">
                              <span
                                className={`font-label text-label-sm capitalize ${
                                  shop.status === 'active'
                                    ? 'text-light-secondary'
                                    : shop.status === 'pending'
                                    ? 'text-light-primary'
                                    : 'text-light-error'
                                }`}
                              >
                                {shop.status}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 align-top text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setViewingShop(shop)}
                                  className="px-2 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:bg-light-surface-container-low cursor-pointer"
                                >
                                  View
                                </button>
                                <button
                                  type="button"
                                  onClick={() => openEditShopModal(shop)}
                                  className="px-2 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                                >
                                  Edit
                                </button>
                                {shop.status !== 'active' && (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusChange(shop.id, 'active')}
                                    className="px-2 py-1 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer"
                                  >
                                    Approve
                                  </button>
                                )}
                                {shop.status !== 'rejected' && (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusChange(shop.id, 'rejected')}
                                    className="px-2 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-error hover:bg-light-error-container/30 cursor-pointer"
                                  >
                                    Reject
                                  </button>
                                )}
                                {shop.status !== 'suspended' && (
                                  <button
                                    type="button"
                                    onClick={() => handleStatusChange(shop.id, 'suspended')}
                                    className="px-2 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant hover:bg-light-surface-container-low cursor-pointer"
                                  >
                                    Suspend
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteShop(shop)}
                                  className="px-2 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-error hover:bg-light-error-container/40 cursor-pointer"
                                >
                                  Delete
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Database Pagination Bar */}
              {bizTotalPages > 1 && (
                <div className="px-5 py-4 border-t border-light-outline-variant flex flex-wrap items-center justify-between gap-3 bg-light-surface-container-low/50">
                  <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                    Page {bizPage} of {bizTotalPages.toLocaleString()}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={bizPage <= 1 || bizLoading}
                      onClick={() => setBizPage(1)}
                      className="px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
                    >
                      First
                    </button>
                    <button
                      type="button"
                      disabled={bizPage <= 1 || bizLoading}
                      onClick={() => setBizPage((p) => Math.max(1, p - 1))}
                      className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
                    >
                      Previous
                    </button>
                    <button
                      type="button"
                      disabled={bizPage >= bizTotalPages || bizLoading}
                      onClick={() => setBizPage((p) => Math.min(bizTotalPages, p + 1))}
                      className="px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
                    >
                      Next
                    </button>
                    <button
                      type="button"
                      disabled={bizPage >= bizTotalPages || bizLoading}
                      onClick={() => setBizPage(bizTotalPages)}
                      className="px-2.5 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm disabled:opacity-40 cursor-pointer"
                    >
                      Last
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {/* Ownership Claims & Verification Moderation */}
          {adminSection === 'ownership-claims' && (
            <OwnershipClaimsSection
              refreshTrigger={intelligenceRefreshSeq}
              onViewShopById={openViewingShopById}
              onSuccess={notifySuccess}
              onGlobalRefresh={async () => {
                setIntelligenceRefreshSeq((n) => n + 1);
                await Promise.all([loadOverview(), refreshPublicData()]);
              }}
            />
          )}

          {/* Vendor Promotions & Product Video Moderation */}
          {adminSection === 'promotions-moderation' && (
            <PromotionsModerationSection
              refreshTrigger={intelligenceRefreshSeq}
              onSuccess={notifySuccess}
              onGlobalRefresh={async () => {
                setIntelligenceRefreshSeq((n) => n + 1);
                await Promise.all([loadOverview(), refreshPublicData()]);
              }}
            />
          )}

          {/* Data Quality Center */}
          {adminSection === 'data-quality' && (
            <DataQualitySection
              refreshTrigger={intelligenceRefreshSeq}
              categories={categories}
              dataSources={facets?.dataSources || []}
              onViewShop={(shop) => setViewingShop(shop)}
              onEditShop={(shop) => openEditShopModal(shop)}
              onJumpToLocationVerification={() => navigateAdmin('location-verification')}
              onJumpToDuplicates={() => navigateAdmin('duplicate-detection')}
              onJumpToPendingApprovals={() => navigateAdmin('pending-approvals')}
              onSuccess={notifySuccess}
              onGlobalRefresh={async () => {
                setIntelligenceRefreshSeq((n) => n + 1);
                await Promise.all([loadOverview(), refreshPublicData()]);
              }}
            />
          )}

          {/* Location Verification */}
          {adminSection === 'location-verification' && (
            <LocationVerificationSection
              refreshTrigger={intelligenceRefreshSeq}
              onSuccess={notifySuccess}
              onGlobalRefresh={async () => {
                setIntelligenceRefreshSeq((n) => n + 1);
                await Promise.all([loadOverview(), refreshPublicData()]);
              }}
            />
          )}

          {/* Duplicate Detection */}
          {adminSection === 'duplicate-detection' && (
            <DuplicateDetectionSection
              refreshTrigger={intelligenceRefreshSeq}
              onViewShop={(shop) => setViewingShop(shop)}
              onSuccess={notifySuccess}
              onGlobalRefresh={async () => {
                setIntelligenceRefreshSeq((n) => n + 1);
                await Promise.all([loadOverview(), refreshPublicData()]);
              }}
            />
          )}

          {/* Import Local Shops (GeoJSON) Page */}
          {adminSection === 'import-local-shops' && (
            <div className="flex flex-col gap-6">
              {/* Upload & Schema Inspection Card */}
              <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <h2 className="font-headline text-headline-sm text-light-on-surface">
                      Import Local Shops from OpenStreetMap GeoJSON
                    </h2>
                    <p className="font-body text-body-md text-light-on-surface-variant mt-1">
                      Upload an Overpass Turbo <code className="px-1.5 py-0.5 rounded bg-light-surface-container text-body-sm">.geojson</code> or <code className="px-1.5 py-0.5 rounded bg-light-surface-container text-body-sm">.json</code> file, inspect the target table schema, review extracted shops, select rows, and import directly into{' '}
                      <code className="px-1.5 py-0.5 rounded bg-light-surface-container text-body-sm">public.businesses</code>{' '}
                      as pending approval. Missing fields remain blank and are never invented.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={loadBusinessesSchema}
                    disabled={loadingSchema}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
                  >
                    <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                      schema
                    </span>
                    <span>{loadingSchema ? 'Inspecting...' : 'Refresh table schema'}</span>
                  </button>
                </div>

                {/* Live Inspected public.businesses Schema */}
                <div className="p-4 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-title text-title-sm text-light-on-surface">
                      Inspected target table: <span className="text-light-primary">{schemaInfo?.table || 'public.businesses'}</span>
                    </span>
                    {schemaInfo && (
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        {schemaInfo.columns.length} columns verified ({schemaInfo.mode} backend)
                      </span>
                    )}
                  </div>
                  {loadingSchema && !schemaInfo ? (
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Inspecting database columns...
                    </p>
                  ) : schemaInfo ? (
                    <div className="flex flex-wrap gap-1.5">
                      {schemaInfo.columns.map((col) => (
                        <span
                          key={col.name}
                          className={`px-2 py-0.5 rounded font-mono text-label-sm border ${
                            col.required
                              ? 'bg-light-secondary-container text-light-on-secondary-container border-light-secondary/30'
                              : 'bg-light-surface text-light-on-surface-variant border-light-outline-variant'
                          }`}
                          title={`${col.name}: ${col.type}${col.format ? ` (${col.format})` : ''} · ${col.required ? 'required' : 'optional/default'}`}
                        >
                          {col.name}
                          <span className="opacity-70 ml-1">
                            ({col.required ? 'req' : col.type})
                          </span>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="font-body text-body-sm text-light-error">
                      Could not inspect table columns.
                    </p>
                  )}
                </div>

                {/* File Upload Controls */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 rounded-md border-2 border-dashed border-light-outline-variant bg-light-surface-container-low/50">
                  <div className="flex flex-col gap-1">
                    <p className="font-title text-title-md text-light-on-surface">
                      Select GeoJSON FeatureCollection file
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Accepts <span className="font-medium">.geojson</span> and <span className="font-medium">.json</span> exports from OpenStreetMap Overpass Turbo (up to 10MB).
                    </p>
                    {osmFileName && (
                      <p className="font-label text-label-md text-light-primary mt-1">
                        Loaded: {osmFileName}
                        {osmFile ? ` (${Math.max(1, Math.round(osmFile.size / 1024))} KB)` : ''}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container cursor-pointer whitespace-nowrap">
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        upload_file
                      </span>
                      <span>{loadingPreview ? 'Parsing GeoJSON...' : 'Choose GeoJSON File'}</span>
                      <input
                        type="file"
                        accept=".geojson,.json,application/geo+json,application/json"
                        onChange={(e) => {
                          handleOsmFileChange(e.target.files?.[0] || null);
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setShowPasteGeoJson((v) => !v)}
                      className="px-3.5 py-2.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-on-surface hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
                    >
                      {showPasteGeoJson ? 'Hide paste box' : 'Paste JSON instead'}
                    </button>
                  </div>
                </div>

                {showPasteGeoJson && (
                  <div className="flex flex-col gap-2">
                    <textarea
                      rows={5}
                      value={osmText}
                      onChange={(e) => setOsmText(e.target.value)}
                      placeholder='{"type":"FeatureCollection","features":[...]}'
                      className="rounded border border-light-outline-variant px-3 py-2 font-mono text-body-sm"
                    />
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={handlePreviewPastedGeoJson}
                        disabled={loadingPreview}
                        className="px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md cursor-pointer"
                      >
                        {loadingPreview ? 'Parsing...' : 'Parse & Preview GeoJSON'}
                      </button>
                    </div>
                  </div>
                )}

                {previewError && (
                  <div className="px-4 py-3 rounded bg-light-error-container text-light-on-error-container font-body text-body-md">
                    {previewError}
                  </div>
                )}
              </section>

              {/* Import Result Banner (Success + Failed Breakdown) */}
              {osmResult && (
                <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="font-headline text-headline-sm text-light-on-surface">
                      Import Results Summary
                    </h3>
                    <button
                      type="button"
                      onClick={() => openManageBusinessesWith({ status: 'pending', dataSource: '__osm__' })}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                    >
                      <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                        pending_actions
                      </span>
                      <span>Review &amp; Approve Pending Shops ({pendingCount.toLocaleString()})</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-4 rounded bg-success-container text-on-success-container">
                      <p className="font-label text-label-sm">Successful Imports</p>
                      <p className="font-headline text-headline-md tabular-nums mt-0.5">
                        {osmResult.importedCount}
                      </p>
                    </div>
                    <div
                      className={`p-4 rounded ${
                        osmResult.failedCount > 0
                          ? 'bg-light-error-container text-light-on-error-container'
                          : 'bg-light-surface-container-low text-light-on-surface'
                      }`}
                    >
                      <p className="font-label text-label-sm">Failed Records</p>
                      <p className="font-headline text-headline-md tabular-nums mt-0.5">
                        {osmResult.failedCount}
                      </p>
                    </div>
                    <div className="p-4 rounded bg-warning-container text-on-warning-container">
                      <p className="font-label text-label-sm">Skipped Duplicates</p>
                      <p className="font-headline text-headline-md tabular-nums mt-0.5">
                        {osmResult.skippedDuplicates}
                      </p>
                    </div>
                    <div className="p-4 rounded bg-light-surface-container-low text-light-on-surface">
                      <p className="font-label text-label-sm">Status Assigned</p>
                      <p className="font-title text-title-md mt-1">pending approval</p>
                    </div>
                  </div>

                  {osmResult.failedRecords.length > 0 && (
                    <div className="border border-light-error/30 rounded p-4 bg-light-error-container/30">
                      <p className="font-title text-title-sm text-light-error mb-2">
                        Failed records ({osmResult.failedRecords.length})
                      </p>
                      <ul className="space-y-1 font-body text-body-sm text-light-on-surface">
                        {osmResult.failedRecords.map((rec, idx) => (
                          <li key={`${rec.osmId || rec.name}-${idx}`}>
                            <strong>{rec.name}</strong>
                            {rec.osmId ? ` (${rec.osmId})` : ''}: {rec.reason}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}

              {/* Discovered Shops Preview & Selection Table */}
              {previewData && (
                <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden">
                  <div className="p-5 border-b border-light-outline-variant flex flex-col gap-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-headline text-headline-sm text-light-on-surface">
                          Discovered Shops Preview ({previewData.totalFeatures})
                        </h3>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          Duplicates are detected using OSM element type &amp; ID (node / way / relation). Only checked rows will be imported as pending.
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={selectAllImportable}
                          className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                        >
                          Select all ready ({previewData.importableCount})
                        </button>
                        <button
                          type="button"
                          onClick={deselectAllPreview}
                          className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant hover:bg-light-surface-container-low cursor-pointer"
                        >
                          Deselect all
                        </button>
                        <button
                          type="button"
                          onClick={handleImportSelectedShops}
                          disabled={importingOsm || selectedKeys.size === 0}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                            cloud_upload
                          </span>
                          <span>
                            {importingOsm
                              ? 'Importing selected...'
                              : `Import Selected Shops (${selectedKeys.size})`}
                          </span>
                        </button>
                      </div>
                    </div>

                    {osmError && (
                      <div className="px-4 py-2.5 rounded bg-light-error-container text-light-on-error-container font-body text-body-sm">
                        {osmError}
                      </div>
                    )}

                    {/* Preview Filter Chips & Search */}
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2">
                        {(
                          [
                            { id: 'all', label: `All (${previewData.items.length})` },
                            { id: 'importable', label: `Ready (${previewData.importableCount})` },
                            { id: 'duplicates', label: `Duplicates (${previewData.duplicateCount})` },
                            { id: 'unnamed', label: `Unnamed (${previewData.unnamedCount})` },
                          ] as const
                        ).map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setPreviewFilter(f.id)}
                            className={`px-3 py-1 rounded font-label text-label-sm cursor-pointer ${
                              previewFilter === f.id
                                ? 'bg-light-primary text-light-on-primary'
                                : 'border border-light-outline-variant text-light-on-surface-variant hover:bg-light-surface-container-low'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                      </div>
                      <input
                        type="search"
                        value={previewSearch}
                        onChange={(e) => setPreviewSearch(e.target.value)}
                        placeholder="Filter by name, OSM ID, area, city, PIN..."
                        className="rounded border border-light-outline-variant px-3 py-1.5 font-body text-body-sm w-full sm:w-72"
                      />
                    </div>
                  </div>

                  {filteredPreviewItems.length === 0 ? (
                    <div className="p-8 text-center font-body text-body-md text-light-on-surface-variant">
                      No preview features match the current filter.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                          <tr>
                            <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant w-10">
                              Pick
                            </th>
                            <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                              Business &amp; OSM ID
                            </th>
                            <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                              Category
                            </th>
                            <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                              Address &amp; Location
                            </th>
                            <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                              Contact &amp; Hours
                            </th>
                            <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                              Coordinates
                            </th>
                            <th className="px-4 py-3 font-label text-label-sm text-light-on-surface-variant">
                              Import Status
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-light-outline-variant">
                          {filteredPreviewItems.map((item) => {
                            const isChecked = selectedKeys.has(item.previewKey);
                            const currentCat =
                              categoryOverrides[item.previewKey] !== undefined
                                ? categoryOverrides[item.previewKey]
                                : item.category;
                            const locationLine = [item.area, item.city, item.district, item.state]
                              .filter(Boolean)
                              .join(', ');
                            return (
                              <tr
                                key={item.previewKey}
                                className={
                                  item.importable
                                    ? 'hover:bg-light-surface-container-low/50'
                                    : 'bg-light-surface-container-low/60 opacity-75'
                                }
                              >
                                <td className="px-4 py-3 align-top">
                                  <input
                                    type="checkbox"
                                    disabled={!item.importable}
                                    checked={isChecked}
                                    onChange={() => togglePreviewRow(item.previewKey, item.importable)}
                                    aria-label={`Select ${item.name || item.osmId || 'feature'}`}
                                    className="w-4 h-4 mt-1 cursor-pointer disabled:cursor-not-allowed"
                                  />
                                </td>
                                <td className="px-4 py-3 align-top min-w-[180px]">
                                  <p className="font-title text-title-sm text-light-on-surface">
                                    {item.name || '(Unnamed feature)'}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                    {item.osmId ? (
                                      <span className="px-1.5 py-0.5 rounded bg-light-surface-container font-mono text-label-sm text-light-primary">
                                        {item.osmId}
                                      </span>
                                    ) : (
                                      <span className="font-body text-body-sm text-light-outline">
                                        No OSM ID
                                      </span>
                                    )}
                                    {item.osmTag && (
                                      <span className="px-1.5 py-0.5 rounded border border-light-outline-variant font-mono text-label-sm text-light-on-surface-variant">
                                        {item.osmTag}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="px-4 py-3 align-top min-w-[160px]">
                                  <select
                                    disabled={!item.importable}
                                    value={currentCat}
                                    onChange={(e) =>
                                      setCategoryOverrides((prev) => ({
                                        ...prev,
                                        [item.previewKey]: e.target.value,
                                      }))
                                    }
                                    className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-body text-body-sm w-full disabled:opacity-60"
                                  >
                                    <option value="">Uncategorized (leave blank)</option>
                                    {categories.map((c) => (
                                      <option key={c.id} value={c.name}>
                                        {c.name}
                                      </option>
                                    ))}
                                  </select>
                                </td>
                                <td className="px-4 py-3 align-top min-w-[200px] font-body text-body-sm">
                                  <p className="text-light-on-surface">
                                    {item.address || '—'}
                                  </p>
                                  <p className="text-light-on-surface-variant">
                                    {locationLine || '—'}
                                    {item.pincode ? ` (${item.pincode})` : ''}
                                  </p>
                                </td>
                                <td className="px-4 py-3 align-top min-w-[190px] font-body text-body-sm">
                                  <p className="text-light-on-surface">
                                    {item.phone || '—'}
                                  </p>
                                  {item.website ? (
                                    <a
                                      href={item.website}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-light-primary hover:underline block truncate max-w-[190px]"
                                    >
                                      {item.website}
                                    </a>
                                  ) : (
                                    <p className="text-light-outline">—</p>
                                  )}
                                  <p className="text-light-on-surface-variant mt-0.5">
                                    {item.openingHours || '—'}
                                  </p>
                                </td>
                                <td className="px-4 py-3 align-top whitespace-nowrap font-mono text-label-sm text-light-on-surface-variant">
                                  {item.latitude !== null && item.longitude !== null
                                    ? `${item.latitude.toFixed(5)}, ${item.longitude.toFixed(5)}`
                                    : '—'}
                                </td>
                                <td className="px-4 py-3 align-top whitespace-nowrap">
                                  {item.duplicateStatus === 'existing_db' ? (
                                    <span
                                      className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm"
                                      title={item.skipReason}
                                    >
                                      Duplicate in DB
                                    </span>
                                  ) : item.duplicateStatus === 'duplicate_in_file' ? (
                                    <span
                                      className="px-2 py-0.5 rounded-full bg-warning-container text-on-warning-container font-label text-label-sm"
                                      title={item.skipReason}
                                    >
                                      Duplicate in file
                                    </span>
                                  ) : !item.importable ? (
                                    <span
                                      className="px-2 py-0.5 rounded-full bg-light-error-container text-light-on-error-container font-label text-label-sm"
                                      title={item.skipReason}
                                    >
                                      Missing name
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 rounded-full bg-success-container text-on-success-container font-label text-label-sm">
                                      Ready (pending)
                                    </span>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </section>
              )}
            </div>
          )}

          {/* Categories Tab */}
          {adminSection === 'categories' && (
            <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden">
              <div className="p-4 border-b border-light-outline-variant flex items-center justify-between gap-3">
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Shop categories
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditingCatId(null);
                    setCatName('');
                    setCatIcon('storefront');
                    setCatDesc('');
                    setCatModalOpen(true);
                  }}
                  className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
                >
                  Add category
                </button>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                        Category
                      </th>
                      <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                        Active Shops
                      </th>
                      <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant text-right">
                        Actions
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {categories.map((cat) => (
                      <tr key={cat.id}>
                        <td className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <span
                              className="material-symbols-outlined text-title-md text-light-primary"
                              aria-hidden="true"
                            >
                              {cat.icon}
                            </span>
                            <div>
                              <p className="font-title text-title-sm text-light-on-surface">
                                {cat.name}
                              </p>
                              <p className="font-body text-body-sm text-light-on-surface-variant">
                                {cat.description}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-5 py-4 tabular-nums font-body text-body-md">
                          {cat.shopCount ?? 0}
                        </td>
                        <td className="px-5 py-4 text-right space-x-2 whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingCatId(cat.id);
                              setCatName(cat.name);
                              setCatIcon(cat.icon);
                              setCatDesc(cat.description);
                              setCatModalOpen(true);
                            }}
                            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteCategory(cat.id)}
                            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-error cursor-pointer"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {adminSection === 'categories' && (
            <AdminBulkRecategorizePanel
              onDataChanged={async () => {
                await Promise.all([loadOverview(), refreshPublicData()]);
              }}
            />
          )}

          {/* Enquiries Tab */}
          {adminSection === 'enquiries' && (
            <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden">
              <div className="p-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Customer enquiries ({enquiries.length})
                </h2>
                <button
                  type="button"
                  disabled={enquiries.length === 0}
                  onClick={() =>
                    downloadCsvFile('nearnest-enquiries.csv', [
                      ['Customer', 'Contact', 'Shop', 'Topic', 'Message', 'Status', 'Created'],
                      ...enquiries.map((e) => [
                        e.customerName,
                        e.customerContact,
                        e.shopName,
                        e.topic,
                        e.message,
                        e.status,
                        e.createdAt,
                      ]),
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:border-light-primary disabled:opacity-45 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    download
                  </span>
                  <span>Export CSV</span>
                </button>
              </div>
              {enquiries.length === 0 ? (
                <div className="p-8 text-center font-body text-body-md text-light-on-surface-variant">
                  No customer enquiries recorded yet.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <tr>
                        <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                          Customer
                        </th>
                        <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                          Shop
                        </th>
                        <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                          Message
                        </th>
                        <th className="px-5 py-3 font-label text-label-md text-light-on-surface-variant">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {enquiries.map((enq) => (
                        <tr key={enq.id}>
                          <td className="px-5 py-4">
                            <p className="font-title text-title-sm text-light-on-surface">
                              {enq.customerName}
                            </p>
                            <p className="font-body text-body-sm text-light-on-surface-variant">
                              {enq.customerContact}
                            </p>
                          </td>
                          <td className="px-5 py-4 font-body text-body-md">{enq.shopName}</td>
                          <td className="px-5 py-4 font-body text-body-sm text-light-on-surface-variant max-w-md">
                            <span className="font-medium text-light-on-surface">{enq.topic}: </span>
                            {enq.message}
                          </td>
                          <td className="px-5 py-4 whitespace-nowrap">
                            <span
                              className={`px-2.5 py-0.5 rounded font-label text-label-sm ${
                                (enq.status as string) === 'Responded' || (enq.status as string) === 'Replied'
                                  ? 'bg-success-container text-on-success-container'
                                  : enq.status === 'Closed'
                                  ? 'bg-light-surface-container text-light-on-surface-variant'
                                  : 'bg-warning-container text-on-warning-container'
                              }`}
                            >
                              {(enq.status as string) === 'Replied' ? 'Responded' : enq.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          )}

          {/* Review Moderation Tab */}
          {adminSection === 'reviews' && (
            <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden">
              <div className="p-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Moderate customer reviews ({reviews.length})
                </h2>
                <button
                  type="button"
                  disabled={reviews.length === 0}
                  onClick={() =>
                    downloadCsvFile('nearnest-reviews.csv', [
                      ['Shop', 'Customer', 'Rating', 'Status', 'Title', 'Comment', 'Created'],
                      ...reviews.map((r) => [
                        r.shopName,
                        r.customerName,
                        r.rating,
                        r.status,
                        r.title || '',
                        r.comment,
                        r.createdAt,
                      ]),
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:border-light-primary disabled:opacity-45 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    download
                  </span>
                  <span>Export CSV</span>
                </button>
              </div>
              {reviews.length === 0 ? (
                <div className="p-8 text-center font-body text-body-md text-light-on-surface-variant">
                  No customer reviews submitted yet.
                </div>
              ) : (
                <div className="divide-y divide-light-outline-variant">
                  {reviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="flex flex-col gap-1 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-title text-title-sm text-light-on-surface">
                            {rev.shopName}
                          </span>
                          <span className="font-label text-label-sm text-light-secondary">
                            {'★'.repeat(rev.rating)}
                            {'☆'.repeat(5 - rev.rating)}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                              rev.status === 'Published'
                                ? 'bg-success-container text-on-success-container'
                                : rev.status === 'Hidden'
                                ? 'bg-warning-container text-on-warning-container'
                                : 'bg-light-error-container text-light-on-error-container'
                            }`}
                          >
                            {rev.status}
                          </span>
                        </div>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          By {rev.customerName} · {new Date(rev.createdAt).toLocaleDateString()}
                        </p>
                        {rev.title && (
                          <p className="font-title text-title-sm text-light-on-surface">
                            {rev.title}
                          </p>
                        )}
                        <p className="font-body text-body-md text-light-on-surface">{rev.comment}</p>
                      </div>
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                        <input
                          type="text"
                          value={reviewDraftNotes[rev.id] ?? rev.moderationNote ?? ''}
                          onChange={(e) =>
                            setReviewDraftNotes((prev) => ({ ...prev, [rev.id]: e.target.value }))
                          }
                          placeholder="Moderation note (optional)"
                          className="rounded border border-light-outline-variant px-3 py-1.5 font-body text-body-sm w-full sm:w-52"
                        />
                        <button
                          type="button"
                          onClick={() => handleModerateReview(rev.id, 'Published')}
                          className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer"
                        >
                          Publish
                        </button>
                        <button
                          type="button"
                          onClick={() => handleModerateReview(rev.id, 'Hidden')}
                          className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface cursor-pointer"
                        >
                          Hide
                        </button>
                        <button
                          type="button"
                          onClick={() => handleModerateReview(rev.id, 'Removed')}
                          className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-error cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Reports & Complaints Tab */}
          {adminSection === 'reports' && (
            <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden">
              <div className="p-4 border-b border-light-outline-variant flex flex-wrap items-center justify-between gap-3">
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Reports &amp; complaints ({reports.length})
                </h2>
                <button
                  type="button"
                  disabled={reports.length === 0}
                  onClick={() =>
                    downloadCsvFile('nearnest-reports.csv', [
                      ['Reason', 'Target Type', 'Shop', 'Reporter', 'Status', 'Details', 'Created'],
                      ...reports.map((r) => [
                        r.reason,
                        r.targetType,
                        r.shopName || '',
                        r.reporterName,
                        r.status,
                        r.details,
                        r.createdAt,
                      ]),
                    ])
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-outline-variant bg-light-surface font-label text-label-sm text-light-on-surface hover:border-light-primary disabled:opacity-45 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                    download
                  </span>
                  <span>Export CSV</span>
                </button>
              </div>
              {reports.length === 0 ? (
                <div className="p-8 text-center font-body text-body-md text-light-on-surface-variant">
                  No reports or complaints filed.
                </div>
              ) : (
                <div className="divide-y divide-light-outline-variant">
                  {reports.map((rpt) => (
                    <div
                      key={rpt.id}
                      className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                    >
                      <div className="flex flex-col gap-1 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-title text-title-sm text-light-on-surface">
                            {rpt.reason}
                          </span>
                          <span className="font-label text-label-sm text-light-primary">
                            {rpt.targetType === 'review'
                              ? 'Review Report'
                              : rpt.targetType === 'promotion'
                              ? 'Video / Promo Report'
                              : 'Business Report'}
                          </span>
                          {rpt.shopName && (
                            <span className="font-label text-label-sm text-light-on-surface-variant">
                              · {rpt.shopName}
                            </span>
                          )}
                          <span
                            className={`px-2 py-0.5 rounded font-label text-label-sm ${
                              rpt.status === 'Resolved'
                                ? 'bg-success-container text-on-success-container'
                                : rpt.status === 'Dismissed'
                                ? 'bg-light-surface-container text-light-on-surface-variant'
                                : rpt.status === 'Under Review'
                                ? 'bg-warning-container text-on-warning-container'
                                : 'bg-light-error-container text-light-on-error-container'
                            }`}
                          >
                            {rpt.status}
                          </span>
                        </div>
                        <p className="font-body text-body-sm text-light-on-surface-variant">
                          Submitted by {rpt.reporterName}
                          {rpt.reporterEmail ? ` (${rpt.reporterEmail})` : ''} ·{' '}
                          {new Date(rpt.createdAt).toLocaleString()}
                          {rpt.reviewId ? ` · Review ID: ${rpt.reviewId}` : ''}
                          {rpt.promotionId ? ` · Promotion ID: ${rpt.promotionId}` : ''}
                        </p>
                        <p className="font-body text-body-md text-light-on-surface">{rpt.details}</p>
                      </div>
                      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 shrink-0">
                        <input
                          type="text"
                          value={reportDraftNotes[rpt.id] ?? rpt.adminNote ?? ''}
                          onChange={(e) =>
                            setReportDraftNotes((prev) => ({ ...prev, [rpt.id]: e.target.value }))
                          }
                          placeholder="Resolution note..."
                          className="rounded border border-light-outline-variant px-3 py-1.5 font-body text-body-sm w-full sm:w-48"
                        />
                        <button
                          type="button"
                          onClick={() => handleUpdateReport(rpt.id, 'Under Review')}
                          className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm cursor-pointer"
                        >
                          Review
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateReport(rpt.id, 'Resolved')}
                          className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer"
                        >
                          Resolve
                        </button>
                        <button
                          type="button"
                          onClick={() => handleUpdateReport(rpt.id, 'Dismissed')}
                          className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface-variant cursor-pointer"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Vendor Accounts */}
          {adminSection === 'vendor-accounts' && (
            <AccountsSection
              role="vendor"
              accounts={vendors}
              onToggleAccount={handleToggleUserAccount}
            />
          )}

          {/* Customer Accounts */}
          {adminSection === 'customer-accounts' && (
            <AccountsSection
              role="customer"
              accounts={customers}
              onToggleAccount={handleToggleUserAccount}
            />
          )}

          {/* Audit Logs */}
          {adminSection === 'audit-logs' && (
            <AuditLogsSection refreshTrigger={intelligenceRefreshSeq} />
          )}
        </main>
      </div>

      {/* Add / Edit Shop Modal */}
      {shopModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-3xl bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg my-8 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-light-outline-variant">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                {editingShopId ? 'Edit shop details' : 'Add new shop manually'}
              </h2>
              <button
                type="button"
                onClick={() => setShopModalOpen(false)}
                aria-label="Close modal"
                className="p-1.5 rounded text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {editingShopRecord?.originalSnapshot && (
              <div className="mb-4 p-3 rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-sm">
                <p className="font-label text-label-sm text-light-on-surface-variant">
                  Original Imported Record ({editingShopRecord.originalSnapshot.dataSource || editingShopRecord.dataSource || 'Manual'}
                  {editingShopRecord.originalSnapshot.osmId ? ` · ${editingShopRecord.originalSnapshot.osmId}` : ''})
                </p>
                <p className="text-light-on-surface mt-0.5">
                  {[
                    editingShopRecord.originalSnapshot.addressLine,
                    editingShopRecord.originalSnapshot.area,
                    editingShopRecord.originalSnapshot.city,
                    editingShopRecord.originalSnapshot.district,
                    editingShopRecord.originalSnapshot.state,
                    editingShopRecord.originalSnapshot.pinCode ? `PIN ${editingShopRecord.originalSnapshot.pinCode}` : '',
                  ]
                    .filter(Boolean)
                    .join(', ') || 'Original address fields were NULL'}
                </p>
              </div>
            )}

            <form onSubmit={handleSaveShop} className="flex flex-col gap-5">
              {/* Core Details */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">Shop name *</span>
                  <input
                    type="text"
                    required
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g. Sri Lakshmi Grocery Mart"
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Business category *
                  </span>
                  <select
                    required
                    value={formCategoryId}
                    onChange={(e) => setFormCategoryId(e.target.value)}
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  >
                    <option value="">-- Select category --</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Owner / Contact name
                  </span>
                  <input
                    type="text"
                    value={formOwnerName}
                    onChange={(e) => setFormOwnerName(e.target.value)}
                    placeholder="Owner or contact person (optional)"
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Phone / Mobile number
                  </span>
                  <input
                    type="tel"
                    value={formMobile}
                    onChange={(e) => setFormMobile(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Contact email
                  </span>
                  <input
                    type="email"
                    value={formEmail}
                    onChange={(e) => setFormEmail(e.target.value)}
                    placeholder="shop@example.com"
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Website URL
                  </span>
                  <input
                    type="url"
                    value={formWebsite}
                    onChange={(e) => setFormWebsite(e.target.value)}
                    placeholder="https://example.com"
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Opening hours
                  </span>
                  <input
                    type="text"
                    value={formOpeningHours}
                    onChange={(e) => setFormOpeningHours(e.target.value)}
                    placeholder="Mon–Sun: 8:00 AM – 9:00 PM"
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Listing status
                  </span>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as ShopStatus)}
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  >
                    <option value="active">Active (Visible on customer site)</option>
                    <option value="pending">Pending approval</option>
                    <option value="rejected">Rejected</option>
                    <option value="suspended">Suspended (Temporarily disabled)</option>
                    <option value="inactive">Inactive (Hidden)</option>
                  </select>
                </label>

                <div className="flex items-center gap-6 pt-5">
                  <label className="flex items-center gap-2 font-body text-body-md cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formIsOpenNow}
                      onChange={(e) => setFormIsOpenNow(e.target.checked)}
                    />
                    <span>Open now</span>
                  </label>
                  <label className="flex items-center gap-2 font-body text-body-md cursor-pointer">
                    <input
                      type="checkbox"
                      checked={formFeatured}
                      onChange={(e) => setFormFeatured(e.target.checked)}
                    />
                    <span>Featured</span>
                  </label>
                </div>
              </div>

              <label className="flex flex-col gap-1">
                <span className="font-label text-label-md text-light-on-surface">
                  Shop description &amp; services
                </span>
                <textarea
                  rows={3}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Describe the shop, specialties, and local services..."
                  className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                />
              </label>

              {/* Location & Google Maps */}
              <div className="border-t border-light-outline-variant pt-4 flex flex-col gap-3">
                <h3 className="font-title text-title-md text-light-on-surface">
                  Address &amp; manual location details
                </h3>
                <label className="flex flex-col gap-1">
                  <span className="font-label text-label-md text-light-on-surface">
                    Complete street address
                  </span>
                  <input
                    type="text"
                    value={formAddressLine}
                    onChange={(e) => setFormAddressLine(e.target.value)}
                    placeholder="Door No, Street, Landmark"
                    className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                  />
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-md text-light-on-surface">State</span>
                    <input
                      type="text"
                      value={formState}
                      onChange={(e) => setFormState(e.target.value)}
                      placeholder="e.g. Karnataka"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-md text-light-on-surface">
                      District
                    </span>
                    <input
                      type="text"
                      value={formDistrict}
                      onChange={(e) => setFormDistrict(e.target.value)}
                      placeholder="e.g. Bengaluru Urban"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-md text-light-on-surface">City</span>
                    <input
                      type="text"
                      value={formCity}
                      onChange={(e) => setFormCity(e.target.value)}
                      placeholder="e.g. Bengaluru"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-md text-light-on-surface">
                      Area / Locality
                    </span>
                    <input
                      type="text"
                      value={formArea}
                      onChange={(e) => setFormArea(e.target.value)}
                      placeholder="e.g. Indiranagar"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-md text-light-on-surface">
                      PIN code
                    </span>
                    <input
                      type="text"
                      value={formPinCode}
                      onChange={(e) => setFormPinCode(e.target.value)}
                      placeholder="e.g. 560038"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-md text-light-on-surface">
                      Google Maps URL
                    </span>
                    <input
                      type="url"
                      value={formGoogleMapsUrl}
                      onChange={(e) => setFormGoogleMapsUrl(e.target.value)}
                      placeholder="https://maps.google.com/..."
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                    />
                  </label>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-md text-light-on-surface">
                      Latitude (optional)
                    </span>
                    <input
                      type="number"
                      step="any"
                      value={formLatitude}
                      onChange={(e) => setFormLatitude(e.target.value)}
                      placeholder="12.9716"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="font-label text-label-md text-light-on-surface">
                      Longitude (optional)
                    </span>
                    <input
                      type="number"
                      step="any"
                      value={formLongitude}
                      onChange={(e) => setFormLongitude(e.target.value)}
                      placeholder="77.5946"
                      className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
                    />
                  </label>
                </div>

                {editingShopId && (
                  <div className="p-3 rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-label text-label-sm text-light-on-surface-variant">
                        Controlled Geocoding (only enabled when reliable street/city/PIN reference is filled)
                      </span>
                      <button
                        type="button"
                        onClick={handleEditModalGeocode}
                        disabled={editGeocodeLoading}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded border border-light-primary text-light-primary font-label text-label-sm hover:bg-light-surface disabled:opacity-50 cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                          travel_explore
                        </span>
                        <span>{editGeocodeLoading ? 'Looking up...' : 'Suggest Coordinates from Address'}</span>
                      </button>
                    </div>
                    {editGeocodeError && (
                      <p className="font-body text-body-sm text-light-error">{editGeocodeError}</p>
                    )}
                    {editGeocodeCandidates.length > 0 && (
                      <div className="flex flex-col gap-1.5">
                        {editGeocodeCandidates.map((cand, idx) => (
                          <div
                            key={`${cand.latitude}-${cand.longitude}-${idx}`}
                            className="flex flex-wrap items-center justify-between gap-2 p-2 rounded bg-light-surface border border-light-outline-variant font-body text-body-sm"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-light-on-surface truncate">{cand.displayName}</p>
                              <p className="font-mono text-label-sm text-light-primary">
                                {cand.latitude.toFixed(6)}, {cand.longitude.toFixed(6)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setFormLatitude(String(cand.latitude));
                                setFormLongitude(String(cand.longitude));
                              }}
                              className="px-2.5 py-1 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer"
                            >
                              Use Coordinates
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Shop Photos Upload */}
              <div className="border-t border-light-outline-variant pt-4 flex flex-col gap-3">
                <h3 className="font-title text-title-md text-light-on-surface">Shop photos</h3>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface-container-low font-label text-label-md text-light-primary cursor-pointer hover:bg-light-surface-container">
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      upload
                    </span>
                    <span>{uploadingPhoto ? 'Uploading...' : 'Upload shop photo(s)'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,image/gif"
                      multiple
                      disabled={uploadingPhoto}
                      onChange={(e) => handlePhotoUpload(e.target.files)}
                      className="hidden"
                    />
                  </label>
                  <div className="flex flex-1 min-w-[220px] gap-2">
                    <input
                      type="url"
                      value={imageUrlInput}
                      onChange={(e) => setImageUrlInput(e.target.value)}
                      placeholder="Or paste https:// image URL"
                      className="flex-1 rounded border border-light-outline-variant px-3 py-2 font-body text-body-sm"
                    />
                    <button
                      type="button"
                      onClick={handleAddImageUrl}
                      className="px-3 py-2 rounded border border-light-outline-variant font-label text-label-sm cursor-pointer"
                    >
                      Add URL
                    </button>
                  </div>
                </div>
                {formImages.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    {formImages.map((img, idx) => (
                      <div
                        key={idx}
                        className="border border-light-outline-variant rounded p-2 flex flex-col gap-1.5"
                      >
                        <ResilientImage
                          src={img.imageUrl}
                          alt={img.caption || 'Shop photo'}
                          className="w-full h-24 object-cover rounded"
                        />
                        <div className="flex items-center justify-between gap-1">
                          <button
                            type="button"
                            onClick={() =>
                              setFormImages((prev) =>
                                prev.map((x, i) => ({ ...x, isPrimary: i === idx }))
                              )
                            }
                            className={`font-label text-label-sm cursor-pointer ${
                              img.isPrimary ? 'text-light-secondary' : 'text-light-on-surface-variant'
                            }`}
                          >
                            {img.isPrimary ? 'Primary' : 'Set primary'}
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setFormImages((prev) => prev.filter((_, i) => i !== idx))
                            }
                            className="font-label text-label-sm text-light-error cursor-pointer"
                          >
                            Remove
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Optional Initial Products when creating a new shop */}
              {!editingShopId && (
                <div className="border-t border-light-outline-variant pt-4 flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <h3 className="font-title text-title-md text-light-on-surface">
                      Products &amp; services (optional)
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setFormProducts((prev) => [
                          ...prev,
                          {
                            name: '',
                            price: '',
                            category: '',
                            availability: 'In stock',
                            description: '',
                            imageUrl: '',
                          },
                        ])
                      }
                      className="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-primary cursor-pointer"
                    >
                      + Add item
                    </button>
                  </div>
                  {formProducts.map((p, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-3 rounded border border-light-outline-variant bg-light-surface-container-low"
                    >
                      <input
                        type="text"
                        placeholder="Item name"
                        value={p.name}
                        onChange={(e) =>
                          setFormProducts((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, name: e.target.value } : x))
                          )
                        }
                        className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 text-body-sm"
                      />
                      <input
                        type="text"
                        placeholder="Price (e.g. ₹250)"
                        value={p.price}
                        onChange={(e) =>
                          setFormProducts((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, price: e.target.value } : x))
                          )
                        }
                        className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 text-body-sm"
                      />
                      <input
                        type="text"
                        placeholder="Short description"
                        value={p.description}
                        onChange={(e) =>
                          setFormProducts((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, description: e.target.value } : x
                            )
                          )
                        }
                        className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 text-body-sm"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          setFormProducts((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="text-light-error font-label text-label-sm cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-light-outline-variant">
                <button
                  type="button"
                  onClick={() => setShopModalOpen(false)}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-lg cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingShop}
                  className="px-5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-lg hover:bg-light-primary-container disabled:opacity-60 cursor-pointer"
                >
                  {savingShop ? 'Saving...' : editingShopId ? 'Save changes' : 'Save & publish shop'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Manage Products Modal */}
      {productModalShop && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-2xl bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-light-outline-variant">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Products &amp; services · {productModalShop.name}
              </h2>
              <button
                type="button"
                onClick={() => setProductModalShop(null)}
                className="p-1 text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form
              onSubmit={handleAddProductToShop}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded bg-light-surface-container-low border border-light-outline-variant mb-4"
            >
              <input
                type="text"
                required
                value={prodName}
                onChange={(e) => setProdName(e.target.value)}
                placeholder="Product or service name *"
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-body-sm"
              />
              <input
                type="text"
                required
                value={prodPrice}
                onChange={(e) => setProdPrice(e.target.value)}
                placeholder="Price (e.g. ₹499 or $12) *"
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-body-sm"
              />
              <input
                type="text"
                value={prodCat}
                onChange={(e) => setProdCat(e.target.value)}
                placeholder="Subcategory"
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-body-sm"
              />
              <select
                value={prodAvail}
                onChange={(e) =>
                  setProdAvail(e.target.value as 'In stock' | 'Enquiry only' | 'Out of stock')
                }
                className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-body-sm"
              >
                <option value="In stock">In stock</option>
                <option value="Enquiry only">Enquiry only</option>
                <option value="Out of stock">Out of stock</option>
              </select>
              <input
                type="text"
                value={prodDesc}
                onChange={(e) => setProdDesc(e.target.value)}
                placeholder="Short description"
                className="sm:col-span-2 rounded border border-light-outline-variant bg-light-surface px-3 py-2 text-body-sm"
              />
              <div className="sm:col-span-2 flex justify-end">
                <button
                  type="submit"
                  disabled={savingProduct}
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
                >
                  {savingProduct ? 'Adding...' : 'Add item'}
                </button>
              </div>
            </form>

            {productModalShop.products.length === 0 ? (
              <p className="font-body text-body-md text-light-on-surface-variant text-center py-6">
                No products or services added to this shop yet.
              </p>
            ) : (
              <div className="divide-y divide-light-outline-variant">
                {productModalShop.products.map((prod) => (
                  <div key={prod.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-title text-title-sm text-light-on-surface">
                        {prod.name} · <span className="text-light-primary">{prod.price}</span>
                      </p>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        {prod.availability} · {prod.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteProductFromShop(prod.id)}
                      className="px-3 py-1 rounded border border-light-outline-variant font-label text-label-sm text-light-error cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Delete Shop Confirmation Modal */}
      {confirmDeleteShop && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg flex flex-col gap-4">
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Delete shop permanently?
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant">
              This will permanently remove <strong>{confirmDeleteShop.name}</strong> along with its
              location, photos, products, and enquiries from the database.
            </p>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setConfirmDeleteShop(null)}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingShop}
                onClick={handleConfirmDeleteShop}
                className="px-4 py-2 rounded bg-light-error text-light-on-error font-label text-label-md cursor-pointer"
              >
                {deletingShop ? 'Deleting...' : 'Confirm delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Category Modal */}
      {catModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg">
            <h2 className="font-headline text-headline-sm text-light-on-surface mb-4">
              {editingCatId ? 'Edit category' : 'Add category'}
            </h2>
            <form onSubmit={handleSaveCategory} className="flex flex-col gap-3">
              <input
                type="text"
                required
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                placeholder="Category name *"
                className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
              />
              <input
                type="text"
                value={catIcon}
                onChange={(e) => setCatIcon(e.target.value)}
                placeholder="Material icon (e.g. storefront, bakery_dining)"
                className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
              />
              <textarea
                rows={2}
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                placeholder="Description"
                className="rounded border border-light-outline-variant px-3 py-2 font-body text-body-md"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCatModalOpen(false)}
                  className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingCat}
                  className="px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md cursor-pointer"
                >
                  {savingCat ? 'Saving...' : 'Save category'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* View Business Details Modal */}
      {viewingShop && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-3xl bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg my-8 max-h-[90vh] overflow-y-auto flex flex-col gap-5">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-light-outline-variant">
              <div>
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  {viewingShop.name}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  <span className="capitalize font-medium text-light-on-surface">
                    Listing: {viewingShop.status}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span className="font-medium text-light-primary">
                    Ownership: {viewingShop.ownershipStatus || 'Unclaimed'}
                  </span>
                  <span aria-hidden="true"> · </span>
                  <span>{viewingShop.categoryName || 'Uncategorized'}</span>
                  <span aria-hidden="true"> · </span>
                  <span>Source: {viewingShop.dataSource || 'Manual'}</span>
                  {viewingShop.osmId ? ` · ${viewingShop.osmId}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setViewingShop(null)}
                aria-label="Close business details"
                className="p-1.5 rounded text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {/* Data Quality & Investigation Summary */}
            <div className="p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-label text-label-sm text-light-on-surface">
                    Completeness: <strong className="font-mono">{viewingShop.completenessScore ?? 0}%</strong>
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full font-label text-label-sm ${
                      viewingShop.dataQualityStatus === 'Complete'
                        ? 'bg-success-container text-on-success-container'
                        : viewingShop.dataQualityStatus === 'Needs Investigation'
                        ? 'bg-light-error-container text-light-on-error-container'
                        : 'bg-warning-container text-on-warning-container'
                    }`}
                  >
                    {viewingShop.dataQualityStatus || 'Incomplete'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={togglingInvestigation}
                  onClick={() => handleToggleViewingInvestigation(viewingShop)}
                  className={`px-2.5 py-1 rounded font-label text-label-sm disabled:opacity-50 cursor-pointer ${
                    viewingShop.needsInvestigation
                      ? 'border border-light-outline-variant bg-light-surface text-light-secondary'
                      : 'border border-light-error text-light-error'
                  }`}
                >
                  {togglingInvestigation
                    ? 'Updating...'
                    : viewingShop.needsInvestigation
                    ? 'Clear Needs Investigation Flag'
                    : 'Flag Needs Investigation'}
                </button>
              </div>
              {viewingShop.needsInvestigation && (
                <p className="font-body text-body-sm text-light-error">
                  Investigation Note: {viewingShop.investigationNote || 'Flagged for manual review'}
                </p>
              )}
              {((viewingShop.missingFields && viewingShop.missingFields.length > 0) ||
                viewingShop.hasInvalidCoordinates) && (
                <div className="flex flex-wrap gap-1.5">
                  {viewingShop.hasInvalidCoordinates && (
                    <span className="px-2 py-0.5 rounded bg-light-error-container text-light-on-error-container font-label text-label-sm">
                      Invalid Coordinates
                    </span>
                  )}
                  {(viewingShop.missingFields || []).map((field) => (
                    <span
                      key={field}
                      className="px-2 py-0.5 rounded bg-warning-container text-on-warning-container font-label text-label-sm"
                    >
                      Missing {field}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 font-body text-body-sm">
              <div className="p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
                <p className="font-label text-label-sm text-light-on-surface-variant">Address &amp; Location</p>
                <p className="text-light-on-surface">{viewingShop.location?.addressLine || '—'}</p>
                <p className="text-light-on-surface-variant">
                  {[
                    viewingShop.location?.area,
                    viewingShop.location?.city,
                    viewingShop.location?.district,
                    viewingShop.location?.state,
                  ]
                    .filter(Boolean)
                    .join(', ') || 'Location fields not provided'}
                </p>
                <p className="text-light-on-surface-variant">
                  PIN: {viewingShop.location?.pinCode || '—'}
                </p>
                {viewingShop.location?.latitude !== null &&
                  viewingShop.location?.latitude !== undefined &&
                  viewingShop.location?.longitude !== null &&
                  viewingShop.location?.longitude !== undefined && (
                    <p
                      className={`font-mono text-label-sm ${
                        viewingShop.hasInvalidCoordinates ? 'text-light-error' : 'text-light-primary'
                      }`}
                    >
                      {viewingShop.location.latitude}, {viewingShop.location.longitude}
                      {viewingShop.hasInvalidCoordinates ? ' (Invalid)' : ''}
                    </p>
                  )}
              </div>

              <div className="p-3.5 rounded bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1">
                <p className="font-label text-label-sm text-light-on-surface-variant">Contact &amp; Hours</p>
                <p className="text-light-on-surface">Phone: {viewingShop.mobileNumber || '—'}</p>
                <p className="text-light-on-surface">
                  Website:{' '}
                  {viewingShop.website ? (
                    <a
                      href={viewingShop.website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-light-primary hover:underline break-all"
                    >
                      {viewingShop.website}
                    </a>
                  ) : (
                    '—'
                  )}
                </p>
                <p className="text-light-on-surface">Hours: {viewingShop.openingHours || '—'}</p>
                <p className="text-light-on-surface-variant">
                  Owner linked: {viewingShop.ownerId ? 'Yes' : 'No (unclaimed directory listing)'}
                </p>
              </div>
            </div>

            {viewingShop.description && (
              <div className="p-3.5 rounded border border-light-outline-variant font-body text-body-sm text-light-on-surface">
                <p className="font-label text-label-sm text-light-on-surface-variant mb-1">Description</p>
                <p>{viewingShop.description}</p>
              </div>
            )}

            {viewingShop.originalSnapshot && (
              <div className="p-3.5 rounded border border-light-outline-variant bg-light-surface-container-low/50 flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-label text-label-sm text-light-on-surface">
                    Original Imported Values vs Current Record (Audit Trail)
                  </p>
                  <span className="font-mono text-label-sm text-light-outline">
                    {viewingShop.originalSnapshot.dataSource || viewingShop.dataSource || 'Manual'} ·{' '}
                    {new Date(viewingShop.originalSnapshot.capturedAt).toLocaleDateString()}
                  </span>
                </div>
                <div className="overflow-x-auto border border-light-outline-variant rounded bg-light-surface">
                  <table className="w-full text-left border-collapse font-body text-body-sm">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <tr>
                        <th className="px-2.5 py-1.5 font-label text-label-sm">Field</th>
                        <th className="px-2.5 py-1.5 font-label text-label-sm">Original</th>
                        <th className="px-2.5 py-1.5 font-label text-label-sm">Current</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant">
                      {[
                        {
                          label: 'Address',
                          orig: viewingShop.originalSnapshot.addressLine || '—',
                          curr: viewingShop.location?.addressLine || '—',
                        },
                        {
                          label: 'City / District / State',
                          orig:
                            [
                              viewingShop.originalSnapshot.city,
                              viewingShop.originalSnapshot.district,
                              viewingShop.originalSnapshot.state,
                            ]
                              .filter(Boolean)
                              .join(', ') || '—',
                          curr:
                            [
                              viewingShop.location?.city,
                              viewingShop.location?.district,
                              viewingShop.location?.state,
                            ]
                              .filter(Boolean)
                              .join(', ') || '—',
                        },
                        {
                          label: 'PIN Code',
                          orig: viewingShop.originalSnapshot.pinCode || '—',
                          curr: viewingShop.location?.pinCode || '—',
                        },
                        {
                          label: 'Phone',
                          orig: viewingShop.originalSnapshot.phone || '—',
                          curr: viewingShop.mobileNumber || '—',
                        },
                        {
                          label: 'Website',
                          orig: viewingShop.originalSnapshot.website || '—',
                          curr: viewingShop.website || '—',
                        },
                        {
                          label: 'Opening Hours',
                          orig: viewingShop.originalSnapshot.openingHours || '—',
                          curr: viewingShop.openingHours || '—',
                        },
                        {
                          label: 'Coordinates',
                          orig:
                            viewingShop.originalSnapshot.latitude !== null &&
                            viewingShop.originalSnapshot.longitude !== null
                              ? `${viewingShop.originalSnapshot.latitude}, ${viewingShop.originalSnapshot.longitude}`
                              : '—',
                          curr:
                            viewingShop.location?.latitude !== null &&
                            viewingShop.location?.latitude !== undefined &&
                            viewingShop.location?.longitude !== null &&
                            viewingShop.location?.longitude !== undefined
                              ? `${viewingShop.location.latitude}, ${viewingShop.location.longitude}`
                              : '—',
                        },
                      ].map((row) => {
                        const changed = row.orig !== row.curr;
                        return (
                          <tr
                            key={row.label}
                            className={changed ? 'bg-light-secondary-container/25' : ''}
                          >
                            <td className="px-2.5 py-1.5 font-label text-label-sm">
                              {row.label}
                              {changed && (
                                <span className="ml-1 px-1 py-0.5 rounded bg-light-primary text-light-on-primary text-[10px]">
                                  Edited
                                </span>
                              )}
                            </td>
                            <td className="px-2.5 py-1.5 text-light-on-surface-variant">{row.orig}</td>
                            <td className="px-2.5 py-1.5 text-light-on-surface">{row.curr}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-3 pt-3 border-t border-light-outline-variant">
              <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded bg-light-surface-container-low border border-light-outline-variant">
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Ownership Status:{' '}
                  <strong className="text-light-on-surface">
                    {viewingShop.ownershipStatus || 'Unclaimed'}
                  </strong>
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      'Unclaimed',
                      'Claim requested',
                      'Verification Pending',
                      'Verified',
                      'Verification Rejected',
                      'Suspended',
                    ] as OwnershipStatus[]
                  ).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      disabled={updatingOwnership || viewingShop.ownershipStatus === opt}
                      onClick={() => handleAdminOwnershipStatusChange(viewingShop, opt)}
                      className={`px-2.5 py-1 rounded font-label text-label-sm border cursor-pointer disabled:opacity-45 ${
                        viewingShop.ownershipStatus === opt
                          ? 'bg-light-primary text-light-on-primary border-light-primary'
                          : 'bg-light-surface border-light-outline-variant text-light-on-surface hover:bg-light-surface-container'
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  {buildGoogleMapsLink(viewingShop) && (
                    <a
                      href={buildGoogleMapsLink(viewingShop)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low"
                    >
                      Open in Google Maps
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      const target = viewingShop;
                      setViewingShop(null);
                      openEditShopModal(target);
                    }}
                    className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-primary hover:bg-light-surface-container-low cursor-pointer"
                  >
                    Edit Business
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {viewingShop.status !== 'active' && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange(viewingShop.id, 'active')}
                      className="px-3.5 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer"
                    >
                      Approve (Set Active)
                    </button>
                  )}
                  {viewingShop.status !== 'rejected' && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange(viewingShop.id, 'rejected')}
                      className="px-3.5 py-1.5 rounded border border-light-error text-light-error font-label text-label-sm cursor-pointer"
                    >
                      Reject
                    </button>
                  )}
                  {viewingShop.status !== 'suspended' && (
                    <button
                      type="button"
                      onClick={() => handleStatusChange(viewingShop.id, 'suspended')}
                      className="px-3.5 py-1.5 rounded border border-light-outline-variant text-light-on-surface-variant font-label text-label-sm cursor-pointer"
                    >
                      Suspend
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Review & Confirm Bulk Action Modal */}
      {bulkModalStatus && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-3xl bg-light-surface border border-light-outline-variant rounded-lg p-6 shadow-lg my-8 max-h-[90vh] flex flex-col gap-4">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-light-outline-variant">
              <div>
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Review &amp; Confirm Bulk{' '}
                  {bulkModalStatus === 'active'
                    ? 'Approval'
                    : bulkModalStatus === 'rejected'
                    ? 'Rejection'
                    : 'Suspension'}
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                  Inspect each selected record below before updating {selectedBusinessList.length}{' '}
                  business{selectedBusinessList.length === 1 ? '' : 'es'} to{' '}
                  <strong className="capitalize">{bulkModalStatus}</strong>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBulkModalStatus(null)}
                aria-label="Close bulk review modal"
                className="p-1.5 rounded text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>

            {bulkModalStatus === 'active' && (
              <div className="px-4 py-3 rounded bg-light-surface-container-low border border-light-outline-variant font-body text-body-sm text-light-on-surface">
                Approving sets <code className="px-1 rounded bg-light-surface">status = active</code>.
                Records without verified ownership retain{' '}
                <code className="px-1 rounded bg-light-surface">verification_status = pending</code>{' '}
                and are not marked as owner-verified.
              </div>
            )}

            <div className="overflow-y-auto max-h-72 border border-light-outline-variant rounded">
              <table className="w-full text-left border-collapse">
                <thead className="bg-light-surface-container-low border-b border-light-outline-variant sticky top-0">
                  <tr>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      Business
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      Category &amp; City
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      Source
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant">
                      Current Status
                    </th>
                    <th className="px-3 py-2 font-label text-label-sm text-light-on-surface-variant text-right">
                      Remove
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-light-outline-variant">
                  {selectedBusinessList.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-body text-body-sm text-light-on-surface">
                        <p className="font-medium">{item.name}</p>
                        {item.osmId && (
                          <p className="font-mono text-label-sm text-light-outline">{item.osmId}</p>
                        )}
                      </td>
                      <td className="px-3 py-2 font-body text-body-sm text-light-on-surface-variant">
                        {item.categoryName || 'Uncategorized'} · {item.location?.city || '—'}
                      </td>
                      <td className="px-3 py-2 font-body text-body-sm text-light-on-surface-variant">
                        {item.dataSource || 'Manual'}
                      </td>
                      <td className="px-3 py-2 font-label text-label-sm capitalize">
                        {item.status} · ver: {item.verificationStatus || 'pending'}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => toggleSelectBusiness(item)}
                          className="font-label text-label-sm text-light-error hover:underline cursor-pointer"
                        >
                          Exclude
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded border border-light-outline-variant bg-light-surface-container-low cursor-pointer">
              <input
                type="checkbox"
                checked={bulkReviewConfirmed}
                onChange={(e) => setBulkReviewConfirmed(e.target.checked)}
                className="mt-1 w-4 h-4 cursor-pointer"
              />
              <span className="font-body text-body-sm text-light-on-surface">
                I have reviewed all {selectedBusinessList.length} selected business record
                {selectedBusinessList.length === 1 ? '' : 's'} above and confirm setting their
                status to <strong className="capitalize">{bulkModalStatus}</strong>.
              </span>
            </label>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setBulkModalStatus(null)}
                className="px-4 py-2 rounded border border-light-outline-variant font-label text-label-md cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!bulkReviewConfirmed || bulkSubmitting || selectedBusinessList.length === 0}
                onClick={handleConfirmBulkAction}
                className={`px-5 py-2 rounded font-label text-label-md disabled:opacity-45 cursor-pointer ${
                  bulkModalStatus === 'rejected'
                    ? 'bg-light-error text-light-on-error'
                    : bulkModalStatus === 'active'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'bg-light-primary text-light-on-primary'
                }`}
              >
                {bulkSubmitting
                  ? 'Updating records...'
                  : `Confirm Bulk ${
                      bulkModalStatus === 'active'
                        ? 'Approve'
                        : bulkModalStatus === 'rejected'
                        ? 'Reject'
                        : 'Suspend'
                    }`}
              </button>
            </div>
          </div>
        </div>
      )}

      {passwordModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Admin account password settings"
          className="fixed inset-0 z-50 bg-light-on-surface/50 flex items-center justify-center p-4 overflow-y-auto"
          onClick={() => setPasswordModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-light-surface border border-light-outline-variant rounded-lg p-5 shadow-xl flex flex-col gap-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="font-headline text-headline-sm text-light-on-surface">
                Account &amp; Password
              </span>
              <button
                type="button"
                aria-label="Close password settings"
                onClick={() => setPasswordModalOpen(false)}
                className="p-1 rounded text-light-outline hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                  close
                </span>
              </button>
            </div>
            <SetPasswordCard compact />
          </div>
        </div>
      )}
    </div>
  );
};
