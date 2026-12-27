import type {
  AdminAlertItem,
  AdminAuditLog,
  AdminDashboardStats,
  AdminFilterFacets,
  AdminPlatformAnalyticsResult,
  BulkEditBusinessesResponse,
  BulkStatusResponse,
  BusinessesSchemaInspection,
  BusinessHealthScoreResult,
  CartItem,
  CustomerAddress,
  CustomerEnquiry,
  DataQualityIssueType,
  DataQualityResponse,
  DeliveryAddressSnapshot,
  DuplicateDetectionResponse,
  DuplicateKind,
  EnquiryStatus,
  ExploreFilters,
  FulfillmentType,
  GeocodeCandidate,
  LocalPulseAnalyticsResponse,
  LocationOptions,
  LocationVerificationFilter,
  LocationVerificationResponse,
  NearbyOffersFeedResponse,
  NearbySearchResult,
  OfferItem,
  OrderItemRecord,
  OrderPaymentMethod,
  OrderRecord,
  OrderStatus,
  OsmImportResponse,
  OsmPreviewResponse,
  OsmSelectableItemInput,
  OwnershipClaimItem,
  OwnershipStatus,
  PaginatedAuditLogsResponse,
  PaginatedBusinessesResponse,
  PaginatedShopsResponse,
  ProductItem,
  PromotionalMediaType,
  PromotionalPost,
  PromotionalPostType,
  ReportItem,
  ReportStatus,
  ReviewItem,
  ReviewStatus,
  SearchHistoryRecord,
  SearchSuggestionItem,
  SessionUser,
  Shop,
  ShopCategory,
  ShopDeliverySettings,
  ShopFormPayload,
  ShopStatus,
  UserProfile,
  VendorApprovalResult,
  VendorSalesOverview,
  VerificationHistoryEntry,
} from '../types';
import { hasStaticSupabaseFallback, staticSupabaseApi } from './staticSupabaseFallback';

// Session token kept strictly in JS memory (never localStorage/sessionStorage)
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

const rawApiBase = String(import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');
const supaBaseUrl = String(import.meta.env.VITE_SUPABASE_URL || '')
  .trim()
  .replace(/\/+$/, '');
export const API_BASE_URL =
  /^https?:\/\/[^/\s]+/i.test(rawApiBase) && rawApiBase !== supaBaseUrl
    ? rawApiBase
    : '';

export function isCrossOriginApi(): boolean {
  return Boolean(API_BASE_URL);
}

function isStaticHostWithoutApi(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.location.hostname.endsWith('.github.io') &&
    !API_BASE_URL
  );
}

class StaticHostApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StaticHostApiError';
  }
}

export function resolveApiUrl(path: string): string {
  return API_BASE_URL && path.startsWith('/api') ? `${API_BASE_URL}${path}` : path;
}

async function withStaticFallback<T>(
  apiCall: () => Promise<T>,
  fallback: () => Promise<T>
): Promise<T> {
  if (isStaticHostWithoutApi() && hasStaticSupabaseFallback()) {
    return fallback();
  }
  try {
    return await apiCall();
  } catch (err) {
    if (err instanceof StaticHostApiError && hasStaticSupabaseFallback()) {
      return fallback();
    }
    throw err;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('X-Requested-With', 'NearNest');
  if (inMemoryToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const url = resolveApiUrl(path);
  const res = await fetch(url, {
    ...init,
    headers,
    credentials: isCrossOriginApi() ? 'include' : 'same-origin',
  });

  const text = await res.text();
  const isHtmlResponse = /^\s*<!doctype html|^\s*<html/i.test(text);
  let data: any = {};
  if (text && !isHtmlResponse) {
    try {
      data = JSON.parse(text);
    } catch {
      data = { error: text };
    }
  } else if (isHtmlResponse && path.startsWith('/api')) {
    data = {
      error:
        'Backend API is unreachable. Static hosts like GitHub Pages require VITE_API_BASE_URL pointing to a running NearNest server.',
    };
  }

  if (isHtmlResponse && path.startsWith('/api')) {
    throw new StaticHostApiError(data.error);
  }
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export const api = {
  // Auth
  getSession(): Promise<{
    user: SessionUser | null;
    profile?: UserProfile | null;
    favorites?: string[];
    adminSetupRequired: boolean;
  }> {
    return withStaticFallback(
      () => request('/api/auth/me'),
      async () => ({ user: null, profile: null, favorites: [], adminSetupRequired: false })
    );
  },

  bootstrapAdmin(payload: { name: string; email: string; password: string }): Promise<{
    token: string;
    user: SessionUser;
    profile: UserProfile;
  }> {
    return request('/api/admin/bootstrap', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  loginAdmin(payload: { email: string; password: string }): Promise<{
    token: string;
    user: SessionUser;
    profile: UserProfile;
  }> {
    return request('/api/admin/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  registerUser(payload: {
    name: string;
    email: string;
    password: string;
    role: 'customer' | 'vendor';
    phone?: string;
    state?: string;
    district?: string;
    city?: string;
    area?: string;
    pinCode?: string;
    notifyOffers?: boolean;
  }): Promise<{
    token: string;
    user: SessionUser;
    profile: UserProfile;
    favorites: string[];
  }> {
    return request('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  loginUser(payload: {
    email: string;
    password: string;
    expectedRole?: 'customer' | 'vendor';
  }): Promise<{
    token: string;
    user: SessionUser;
    profile: UserProfile;
    favorites: string[];
  }> {
    return request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  logout(): Promise<{ ok: boolean }> {
    return request('/api/auth/logout', { method: 'POST' });
  },

  forgotPassword(email: string): Promise<{
    ok: boolean;
    message: string;
    devResetToken?: string;
    expiresAt?: string;
  }> {
    return request('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  resetPassword(payload: {
    email: string;
    token: string;
    newPassword: string;
  }): Promise<{ ok: boolean; message: string }> {
    return request('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getGoogleOAuthUrl(intendedRole: 'customer' | 'vendor' = 'customer'): Promise<{
    configured: boolean;
    provider?: 'supabase' | 'google';
    supabaseUrl?: string;
    supabaseAnonKey?: string;
    redirectTo?: string;
    authUrl?: string;
    error?: string;
  }> {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    return request(
      `/api/auth/oauth/google?intendedRole=${encodeURIComponent(intendedRole)}&origin=${encodeURIComponent(origin)}`
    );
  },

  exchangeGoogleOAuth(payload: {
    code?: string;
    supabaseAccessToken?: string;
    redirectUri?: string;
    intendedRole?: 'customer' | 'vendor';
  }): Promise<{
    token: string;
    user: SessionUser;
    profile: UserProfile;
    favorites: string[];
    isNew?: boolean;
  }> {
    return request('/api/auth/oauth/google/exchange', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  applyForVendorAccess(): Promise<{
    profile: UserProfile;
    user: SessionUser;
    upgraded: boolean;
  }> {
    return request('/api/customer/apply-vendor', {
      method: 'POST',
    });
  },

  // Public discovery
  getCategories(): Promise<{ categories: ShopCategory[] }> {
    return withStaticFallback(
      () => request('/api/categories'),
      () => staticSupabaseApi.getCategories()
    );
  },

  getLocationOptions(): Promise<LocationOptions> {
    return withStaticFallback(
      () => request('/api/locations/options'),
      () => staticSupabaseApi.getLocationOptions()
    );
  },

  searchShops(
    filters: Partial<ExploreFilters> & { featuredOnly?: boolean; page?: number; pageSize?: number }
  ): Promise<PaginatedShopsResponse> {
    const params = new URLSearchParams();
    if (filters.query?.trim()) params.set('q', filters.query.trim());
    if (filters.categoryId && filters.categoryId !== 'all') params.set('categoryId', filters.categoryId);
    if (filters.state?.trim()) params.set('state', filters.state.trim());
    if (filters.district?.trim()) params.set('district', filters.district.trim());
    if (filters.city?.trim()) params.set('city', filters.city.trim());
    if (filters.area?.trim()) params.set('area', filters.area.trim());
    if (filters.pinCode?.trim()) params.set('pinCode', filters.pinCode.trim());
    if (filters.openNowOnly) params.set('openNow', 'true');
    if (filters.hasOfferOnly) params.set('hasOfferOnly', 'true');
    if (filters.featuredOnly) params.set('featuredOnly', 'true');
    if (filters.sortBy) params.set('sortBy', filters.sortBy);
    if (filters.page) params.set('page', String(filters.page));
    if (filters.pageSize) params.set('pageSize', String(filters.pageSize));
    const qs = params.toString();
    return withStaticFallback(
      () => request(`/api/shops${qs ? `?${qs}` : ''}`),
      () => staticSupabaseApi.searchShops(filters)
    );
  },

  getShopById(id: string): Promise<{ shop: Shop }> {
    return withStaticFallback(
      () => request(`/api/shops/${encodeURIComponent(id)}`),
      () => staticSupabaseApi.getShopById(id)
    );
  },

  getSearchSuggestions(
    q: string,
    city?: string,
    limit = 8
  ): Promise<{ suggestions: SearchSuggestionItem[] }> {
    const sp = new URLSearchParams();
    sp.set('q', q);
    if (city?.trim()) sp.set('city', city.trim());
    sp.set('limit', String(limit));
    return withStaticFallback(
      () => request(`/api/search/suggestions?${sp.toString()}`),
      () => staticSupabaseApi.getSearchSuggestions(q, city, limit)
    );
  },

  searchNearby(params: {
    q?: string;
    categoryId?: string;
    category?: string;
    city?: string;
    area?: string;
    pinCode?: string;
    lat?: number | null;
    lng?: number | null;
    radiusKm?: number;
    sortBy?: 'best_match' | 'nearest' | 'lowest_price' | 'fastest_delivery' | 'highest_rated';
    deliveryOnly?: boolean;
    pickupOnly?: boolean;
    openNow?: boolean;
    limit?: number;
    saveHistory?: boolean;
  }): Promise<NearbySearchResult> {
    const sp = new URLSearchParams();
    if (params.q?.trim()) sp.set('q', params.q.trim());
    if (params.categoryId && params.categoryId !== 'all') sp.set('categoryId', params.categoryId);
    if (params.category && params.category !== 'all') sp.set('category', params.category);
    if (params.city?.trim()) sp.set('city', params.city.trim());
    if (params.area?.trim()) sp.set('area', params.area.trim());
    if (params.pinCode?.trim()) sp.set('pinCode', params.pinCode.trim());
    if (params.lat !== undefined && params.lat !== null) sp.set('lat', String(params.lat));
    if (params.lng !== undefined && params.lng !== null) sp.set('lng', String(params.lng));
    if (params.radiusKm) sp.set('radiusKm', String(params.radiusKm));
    if (params.sortBy) sp.set('sortBy', params.sortBy);
    if (params.deliveryOnly) sp.set('deliveryOnly', 'true');
    if (params.pickupOnly) sp.set('pickupOnly', 'true');
    if (params.openNow) sp.set('openNow', 'true');
    if (params.limit) sp.set('limit', String(params.limit));
    if (params.saveHistory === false) sp.set('saveHistory', '0');
    const qs = sp.toString();
    return withStaticFallback(
      () => request(`/api/search/nearby${qs ? `?${qs}` : ''}`),
      () => staticSupabaseApi.searchNearby(params)
    );
  },

  getShopReviews(id: string): Promise<{ reviews: ReviewItem[] }> {
    return withStaticFallback(
      () => request(`/api/shops/${encodeURIComponent(id)}/reviews`),
      () => staticSupabaseApi.getShopReviews(id)
    );
  },

  getActiveOffers(): Promise<{ offers: OfferItem[] }> {
    return withStaticFallback(
      () => request('/api/offers'),
      () => staticSupabaseApi.getActiveOffers()
    );
  },

  submitEnquiry(payload: {
    shopId: string;
    customerName: string;
    customerContact: string;
    topic: string;
    message: string;
    productId?: string | null;
    productName?: string;
  }): Promise<{ enquiry: CustomerEnquiry }> {
    return request('/api/enquiries', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  submitReport(payload: {
    shopId?: string | null;
    targetType?: 'shop' | 'review' | 'promotion' | 'general';
    reviewId?: string | null;
    promotionId?: string | null;
    reporterName?: string;
    reporterEmail?: string;
    reason: string;
    details: string;
  }): Promise<{ report: ReportItem }> {
    return request('/api/reports', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Customer account
  getCustomerData(): Promise<{
    profile: UserProfile | null;
    favorites: string[];
    favoriteOfferIds?: string[];
    enquiries: CustomerEnquiry[];
    reviews: ReviewItem[];
  }> {
    return request('/api/customer/me');
  },

  updateCustomerProfile(payload: {
    name: string;
    phone?: string;
    state?: string;
    district?: string;
    city?: string;
    area?: string;
    pinCode?: string;
  }): Promise<{ profile: UserProfile }> {
    return request('/api/customer/me', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  toggleFavorite(shopId: string): Promise<{ favorites: string[] }> {
    return request(`/api/customer/favorites/${encodeURIComponent(shopId)}`, {
      method: 'POST',
    });
  },

  listFavoriteOffers(): Promise<{ offers: OfferItem[]; offerIds: string[] }> {
    return request('/api/customer/favorite-offers');
  },

  toggleFavoriteOffer(offerId: string): Promise<{ offerIds: string[] }> {
    return request(`/api/customer/favorite-offers/${encodeURIComponent(offerId)}`, {
      method: 'POST',
    });
  },

  submitReview(payload: {
    shopId: string;
    rating: number;
    title: string;
    comment: string;
  }): Promise<{ review: ReviewItem }> {
    return request('/api/customer/reviews', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateReview(
    reviewId: string,
    payload: { rating: number; title: string; comment: string }
  ): Promise<{ review: ReviewItem }> {
    return request(`/api/customer/reviews/${encodeURIComponent(reviewId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  deleteReview(reviewId: string): Promise<{ deleted: boolean }> {
    return request(`/api/customer/reviews/${encodeURIComponent(reviewId)}`, {
      method: 'DELETE',
    });
  },

  // Customer Addresses, Cart, Search History, Orders
  getCustomerAddresses(): Promise<{ addresses: CustomerAddress[] }> {
    return request('/api/customer/addresses');
  },

  saveCustomerAddress(
    payload: {
      label?: string;
      recipientName?: string;
      phone?: string;
      addressLine: string;
      area?: string;
      city: string;
      district?: string;
      state?: string;
      pinCode: string;
      landmark?: string;
      latitude?: number | null;
      longitude?: number | null;
      isDefault?: boolean;
    },
    addressId?: string
  ): Promise<{ address: CustomerAddress }> {
    if (addressId) {
      return request(`/api/customer/addresses/${encodeURIComponent(addressId)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
    }
    return request('/api/customer/addresses', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteCustomerAddress(addressId: string): Promise<{ deleted: boolean }> {
    return request(`/api/customer/addresses/${encodeURIComponent(addressId)}`, {
      method: 'DELETE',
    });
  },

  getCustomerCart(): Promise<{ items: CartItem[] }> {
    return request('/api/customer/cart');
  },

  addToCart(productId: string, quantity = 1): Promise<{ items: CartItem[] }> {
    return request('/api/customer/cart', {
      method: 'POST',
      body: JSON.stringify({ productId, quantity }),
    });
  },

  updateCartQuantity(productId: string, quantity: number): Promise<{ items: CartItem[] }> {
    return request(`/api/customer/cart/${encodeURIComponent(productId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ quantity }),
    });
  },

  removeFromCart(productId: string): Promise<{ items: CartItem[] }> {
    return request(`/api/customer/cart/${encodeURIComponent(productId)}`, {
      method: 'DELETE',
    });
  },

  getSearchHistory(): Promise<{ history: SearchHistoryRecord[] }> {
    return request('/api/customer/search-history');
  },

  clearSearchHistory(): Promise<{ cleared: boolean }> {
    return request('/api/customer/search-history', { method: 'DELETE' });
  },

  getCustomerOrders(): Promise<{ orders: OrderRecord[] }> {
    return request('/api/customer/orders');
  },

  placeOrder(payload: {
    shopId: string;
    fulfillmentType: FulfillmentType;
    paymentMethod: OrderPaymentMethod;
    paymentReference?: string;
    deliverySlot?: string;
    deliveryAddressId?: string | null;
    deliveryAddress?: Partial<DeliveryAddressSnapshot> | null;
    customerPhone?: string;
    notes?: string;
    idempotencyKey?: string;
    items?: { productId: string; quantity: number }[];
  }): Promise<{ order: OrderRecord; duplicate: boolean }> {
    return request('/api/customer/orders', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  cancelCustomerOrder(orderId: string, reason?: string): Promise<{ order: OrderRecord }> {
    return request(`/api/customer/orders/${encodeURIComponent(orderId)}/cancel`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    });
  },

  // Shop Owner / Vendor
  registerShop(payload: ShopFormPayload): Promise<{
    shop: Shop;
    approvalResult?: VendorApprovalResult;
    token: string | null;
    user: SessionUser | null;
    message: string;
  }> {
    return request('/api/shops/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getVendorShops(): Promise<{
    shops: Shop[];
    enquiries: CustomerEnquiry[];
  }> {
    return request('/api/vendor/shops');
  },

  updateVendorShop(
    shopId: string,
    payload: ShopFormPayload
  ): Promise<{ shop: Shop; approvalResult?: VendorApprovalResult | null }> {
    return request(`/api/vendor/shops/${encodeURIComponent(shopId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  updateVendorDeliverySettings(
    shopId: string,
    payload: Partial<ShopDeliverySettings>
  ): Promise<{ shop: Shop; deliverySettings: ShopDeliverySettings }> {
    return request(`/api/vendor/shops/${encodeURIComponent(shopId)}/delivery-settings`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  getVendorOrders(
    shopId?: string,
    status?: string
  ): Promise<{ orders: OrderRecord[]; salesOverview: VendorSalesOverview }> {
    const sp = new URLSearchParams();
    if (shopId) sp.set('shopId', shopId);
    if (status && status !== 'all') sp.set('status', status);
    const qs = sp.toString();
    return request(`/api/vendor/orders${qs ? `?${qs}` : ''}`);
  },

  updateVendorOrderStatus(
    orderId: string,
    payload: { status: OrderStatus; note?: string; reason?: string }
  ): Promise<{ order: OrderRecord; salesOverview: VendorSalesOverview }> {
    return request(`/api/vendor/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  saveVendorProduct(
    shopId: string,
    payload: {
      id?: string;
      name: string;
      price: string;
      priceAmount?: number | null;
      brand?: string;
      unit?: string;
      stockQty?: number;
      sku?: string;
      category?: string;
      availability: 'In stock' | 'Enquiry only' | 'Out of stock';
      description: string;
      imageUrl?: string;
    }
  ): Promise<{ product: ProductItem }> {
    if (payload.id) {
      return request(
        `/api/vendor/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(payload.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        }
      );
    }
    return request(`/api/vendor/shops/${encodeURIComponent(shopId)}/products`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  updateVendorProductStock(
    shopId: string,
    productId: string,
    stockQty: number
  ): Promise<{ product: ProductItem }> {
    return request(
      `/api/vendor/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(productId)}/stock`,
      {
        method: 'PATCH',
        body: JSON.stringify({ stockQty }),
      }
    );
  },

  deleteVendorProduct(shopId: string, productId: string): Promise<{ deleted: boolean }> {
    return request(
      `/api/vendor/shops/${encodeURIComponent(shopId)}/products/${encodeURIComponent(productId)}`,
      { method: 'DELETE' }
    );
  },

  saveVendorOffer(
    shopId: string,
    payload: {
      id?: string;
      title: string;
      code: string;
      validUntilDate: string;
      description: string;
      badgeText?: string;
      imageUrl?: string;
      originalPrice?: number | null;
      discountedPrice?: number | null;
      startDate?: string;
      offerCategory?: string;
    }
  ): Promise<{ offer: OfferItem }> {
    if (payload.id) {
      return request(
        `/api/vendor/shops/${encodeURIComponent(shopId)}/offers/${encodeURIComponent(payload.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        }
      );
    }
    return request(`/api/vendor/shops/${encodeURIComponent(shopId)}/offers`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  toggleVendorOfferStatus(shopId: string, offerId: string): Promise<{ offer: OfferItem }> {
    return request(
      `/api/vendor/shops/${encodeURIComponent(shopId)}/offers/${encodeURIComponent(offerId)}/toggle`,
      { method: 'PATCH' }
    );
  },

  deleteVendorOffer(shopId: string, offerId: string): Promise<{ deleted: boolean }> {
    return request(
      `/api/vendor/shops/${encodeURIComponent(shopId)}/offers/${encodeURIComponent(offerId)}`,
      { method: 'DELETE' }
    );
  },

  replyToEnquiry(
    shopId: string,
    enquiryId: string,
    replyMessage: string
  ): Promise<{ enquiry: CustomerEnquiry }> {
    return request(
      `/api/vendor/shops/${encodeURIComponent(shopId)}/enquiries/${encodeURIComponent(enquiryId)}/reply`,
      {
        method: 'POST',
        body: JSON.stringify({ replyMessage }),
      }
    );
  },

  updateEnquiryStatus(
    shopId: string,
    enquiryId: string,
    status: EnquiryStatus | 'Replied'
  ): Promise<{ enquiry: CustomerEnquiry }> {
    return request(
      `/api/vendor/shops/${encodeURIComponent(shopId)}/enquiries/${encodeURIComponent(enquiryId)}/status`,
      {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      }
    );
  },

  getVendorHealthScore(shopId: string): Promise<{ healthScore: BusinessHealthScoreResult }> {
    return request(`/api/vendor/shops/${encodeURIComponent(shopId)}/health-score`);
  },

  getVendorVerificationHistory(shopId: string): Promise<{ history: VerificationHistoryEntry[] }> {
    return request(`/api/vendor/shops/${encodeURIComponent(shopId)}/verification-history`);
  },

  // Module 3: Vendor Ownership Claiming
  searchClaimableBusinesses(params: {
    q?: string;
    city?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedBusinessesResponse> {
    const sp = new URLSearchParams();
    if (params.q?.trim()) sp.set('q', params.q.trim());
    if (params.city?.trim()) sp.set('city', params.city.trim());
    if (params.page) sp.set('page', String(params.page));
    if (params.pageSize) sp.set('pageSize', String(params.pageSize));
    const qs = sp.toString();
    return request(`/api/vendor/claimable-businesses${qs ? `?${qs}` : ''}`);
  },

  getVendorClaims(): Promise<{ claims: OwnershipClaimItem[] }> {
    return request('/api/vendor/claims');
  },

  submitBusinessOwnershipClaim(
    shopId: string,
    payload: {
      verificationMethod: string;
      contactPhone?: string;
      registrationNumber?: string;
      documentUrl?: string;
      notes?: string;
    }
  ): Promise<{ claim: OwnershipClaimItem }> {
    return request(`/api/vendor/businesses/${encodeURIComponent(shopId)}/claim`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Module 4: Vendor Promotion Studio & Public Tracking
  getVendorPromotions(shopId?: string): Promise<{ promotions: PromotionalPost[] }> {
    const qs = shopId ? `?shopId=${encodeURIComponent(shopId)}` : '';
    return request(`/api/vendor/promotions${qs}`);
  },

  getVendorPromotionAnalytics(shopId?: string): Promise<{
    summary: {
      totalPosts: number;
      publishedPosts: number;
      pendingPosts: number;
      draftPosts: number;
      expiredPosts: number;
      rejectedPosts: number;
      totalViews: number;
      totalClicks: number;
      ctrPercent: number;
    };
    byType: { postType: PromotionalPostType; count: number; views: number; clicks: number }[];
    posts: PromotionalPost[];
  }> {
    const qs = shopId ? `?shopId=${encodeURIComponent(shopId)}` : '';
    return request(`/api/vendor/analytics/promotions${qs}`);
  },

  getVendorLocalPulseAnalytics(shopId: string): Promise<LocalPulseAnalyticsResponse> {
    return request(`/api/vendor/analytics/local-pulse?shopId=${encodeURIComponent(shopId)}`);
  },

  saveVendorPromotion(
    shopId: string,
    payload: {
      id?: string;
      postType: PromotionalPostType;
      mediaType: PromotionalMediaType;
      mediaUrl: string;
      productName: string;
      description: string;
      price?: string;
      discountText?: string;
      promoCode?: string;
      expiresAt: string;
      businessLocation?: string;
      categoryId?: string;
      categoryName?: string;
      linkedProductId?: string | null;
      linkedProductName?: string;
      copyrightConfirmed?: boolean;
      submitForModeration?: boolean;
      revertToDraft?: boolean;
    }
  ): Promise<{ promotion: PromotionalPost }> {
    if (payload.id) {
      return request(
        `/api/vendor/shops/${encodeURIComponent(shopId)}/promotions/${encodeURIComponent(payload.id)}`,
        {
          method: 'PUT',
          body: JSON.stringify(payload),
        }
      );
    }
    return request(`/api/vendor/shops/${encodeURIComponent(shopId)}/promotions`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  deleteVendorPromotion(shopId: string, promoId: string): Promise<{ deleted: boolean }> {
    return request(
      `/api/vendor/shops/${encodeURIComponent(shopId)}/promotions/${encodeURIComponent(promoId)}`,
      { method: 'DELETE' }
    );
  },

  listPublicPromotions(params?: {
    shopId?: string;
    postType?: string;
    category?: string;
    city?: string;
    limit?: number;
  }): Promise<{ promotions: PromotionalPost[] }> {
    const sp = new URLSearchParams();
    if (params?.shopId) sp.set('shopId', params.shopId);
    if (params?.postType && params.postType !== 'all') sp.set('postType', params.postType);
    if (params?.category && params.category !== 'all') sp.set('category', params.category);
    if (params?.city?.trim()) sp.set('city', params.city.trim());
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return withStaticFallback(
      () => request(`/api/promotions${qs ? `?${qs}` : ''}`),
      () => staticSupabaseApi.listPublicPromotions()
    );
  },

  getNearbyOffersFeed(params?: {
    q?: string;
    category?: string;
    city?: string;
    district?: string;
    area?: string;
    pinCode?: string;
    postType?: string;
    mediaType?: string;
    includeExpired?: boolean;
    limit?: number;
  }): Promise<NearbyOffersFeedResponse> {
    const sp = new URLSearchParams();
    if (params?.q?.trim()) sp.set('q', params.q.trim());
    if (params?.category && params.category !== 'all') sp.set('category', params.category);
    if (params?.city?.trim()) sp.set('city', params.city.trim());
    if (params?.district?.trim()) sp.set('district', params.district.trim());
    if (params?.area?.trim()) sp.set('area', params.area.trim());
    if (params?.pinCode?.trim()) sp.set('pinCode', params.pinCode.trim());
    if (params?.postType && params.postType !== 'all') sp.set('postType', params.postType);
    if (params?.mediaType && params.mediaType !== 'all') sp.set('mediaType', params.mediaType);
    if (params?.includeExpired) sp.set('includeExpired', 'true');
    if (params?.limit) sp.set('limit', String(params.limit));
    const qs = sp.toString();
    return withStaticFallback(
      () => request(`/api/nearby-feed${qs ? `?${qs}` : ''}`),
      () => staticSupabaseApi.getNearbyOffersFeed()
    );
  },

  trackPromotionEvent(
    promoId: string,
    event: 'view' | 'click' | 'share'
  ): Promise<{ viewsCount: number; clicksCount: number }> {
    return request(`/api/promotions/${encodeURIComponent(promoId)}/track`, {
      method: 'POST',
      body: JSON.stringify({ event }),
    });
  },

  trackProductView(productId: string): Promise<{ views: number }> {
    return request(`/api/products/${encodeURIComponent(productId)}/view`, {
      method: 'POST',
    });
  },

  recordUserEvent(payload: {
    eventType:
      | 'business_view'
      | 'product_view'
      | 'search'
      | 'promotion_view'
      | 'promotion_click'
      | 'offer_impression'
      | 'offer_click'
      | 'favorite_add';
    shopId?: string;
    productId?: string;
    promotionId?: string;
    categoryName?: string;
    city?: string;
    area?: string;
    pinCode?: string;
    searchQuery?: string;
  }): Promise<{ recorded: boolean }> {
    return request('/api/events', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  // Upload
  uploadImage(file: File): Promise<{ imageUrl: string }> {
    const formData = new FormData();
    formData.append('image', file);
    return request('/api/upload', {
      method: 'POST',
      body: formData,
    });
  },

  uploadMedia(file: File): Promise<{ mediaUrl: string; mediaType: PromotionalMediaType }> {
    const formData = new FormData();
    formData.append('file', file);
    return request('/api/upload-media', {
      method: 'POST',
      body: formData,
    });
  },

  // Admin
  adminGetStats(): Promise<{
    stats: AdminDashboardStats;
    facets: AdminFilterFacets;
  }> {
    return request('/api/admin/stats');
  },

  getAdminPlatformAnalytics(): Promise<AdminPlatformAnalyticsResult> {
    return request('/api/admin/analytics');
  },

  adminGetBusinesses(params: {
    q?: string;
    status?: string;
    category?: string;
    city?: string;
    dataSource?: string;
    verificationStatus?: string;
    sortBy?: 'newest' | 'name';
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedBusinessesResponse> {
    const sp = new URLSearchParams();
    if (params.q?.trim()) sp.set('q', params.q.trim());
    if (params.status && params.status !== 'all') sp.set('status', params.status);
    if (params.category && params.category !== 'all') sp.set('category', params.category);
    if (params.city && params.city !== 'all') sp.set('city', params.city);
    if (params.dataSource && params.dataSource !== 'all') sp.set('dataSource', params.dataSource);
    if (params.verificationStatus && params.verificationStatus !== 'all') {
      sp.set('verificationStatus', params.verificationStatus);
    }
    if (params.sortBy) sp.set('sortBy', params.sortBy);
    if (params.page) sp.set('page', String(params.page));
    if (params.pageSize) sp.set('pageSize', String(params.pageSize));
    const qs = sp.toString();
    return request(`/api/admin/businesses${qs ? `?${qs}` : ''}`);
  },

  adminBulkUpdateBusinessStatus(payload: {
    ids: string[];
    status: ShopStatus;
    reviewedConfirmed: boolean;
  }): Promise<BulkStatusResponse> {
    return request('/api/admin/businesses/bulk-status', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getAdminOverview(): Promise<{
    stats?: AdminDashboardStats;
    facets?: AdminFilterFacets;
    shops: Shop[];
    categories: ShopCategory[];
    customers: UserProfile[];
    vendors: UserProfile[];
    enquiries: CustomerEnquiry[];
    reviews: ReviewItem[];
    reports: ReportItem[];
    auditLogs: AdminAuditLog[];
  }> {
    return request('/api/admin/overview');
  },

  adminCreateShop(payload: ShopFormPayload): Promise<{ shop: Shop }> {
    return request('/api/admin/shops', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  adminUpdateShop(shopId: string, payload: ShopFormPayload): Promise<{ shop: Shop }> {
    return request(`/api/admin/shops/${encodeURIComponent(shopId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  adminUpdateShopStatus(shopId: string, status: ShopStatus): Promise<{ shop: Shop }> {
    return request(`/api/admin/shops/${encodeURIComponent(shopId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
  },

  adminToggleShopFeatured(shopId: string): Promise<{ shop: Shop }> {
    return request(`/api/admin/shops/${encodeURIComponent(shopId)}/featured`, {
      method: 'PATCH',
    });
  },

  adminDeleteShop(shopId: string): Promise<{ deleted: boolean }> {
    return request(`/api/admin/shops/${encodeURIComponent(shopId)}`, {
      method: 'DELETE',
    });
  },

  adminGetBusinessesSchema(): Promise<BusinessesSchemaInspection> {
    return request('/api/admin/businesses-schema');
  },

  adminPreviewGeoJson(payload: {
    file?: File | null;
    geojson?: unknown;
  }): Promise<OsmPreviewResponse> {
    if (payload.file) {
      const formData = new FormData();
      formData.append('file', payload.file);
      return request('/api/admin/import-geojson/preview', {
        method: 'POST',
        body: formData,
      });
    }
    return request('/api/admin/import-geojson/preview', {
      method: 'POST',
      body: JSON.stringify({
        geojson: payload.geojson,
      }),
    });
  },

  adminImportSelectedOsmShops(items: OsmSelectableItemInput[]): Promise<OsmImportResponse> {
    return request('/api/admin/import-geojson', {
      method: 'POST',
      body: JSON.stringify({ items }),
    });
  },

  adminImportGeoJson(payload: {
    file?: File | null;
    geojson?: unknown;
    defaults?: {
      city?: string;
      area?: string;
      district?: string;
      state?: string;
      pinCode?: string;
      fallbackCategory?: string;
    };
  }): Promise<OsmImportResponse> {
    if (payload.file) {
      const formData = new FormData();
      formData.append('file', payload.file);
      if (payload.defaults) {
        formData.append('defaults', JSON.stringify(payload.defaults));
      }
      return request('/api/admin/import-geojson', {
        method: 'POST',
        body: formData,
      });
    }
    return request('/api/admin/import-geojson', {
      method: 'POST',
      body: JSON.stringify({
        geojson: payload.geojson,
        defaults: payload.defaults || {},
      }),
    });
  },

  adminAddProduct(
    shopId: string,
    payload: {
      name: string;
      price: string;
      category?: string;
      availability: 'In stock' | 'Enquiry only' | 'Out of stock';
      description: string;
      imageUrl?: string;
    }
  ): Promise<{ product: ProductItem }> {
    return request(`/api/admin/shops/${encodeURIComponent(shopId)}/products`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  adminDeleteProduct(productId: string): Promise<{ deleted: boolean }> {
    return request(`/api/admin/products/${encodeURIComponent(productId)}`, {
      method: 'DELETE',
    });
  },

  adminCreateCategory(payload: {
    name: string;
    icon?: string;
    description?: string;
  }): Promise<{ category: ShopCategory }> {
    return request('/api/admin/categories', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  adminUpdateCategory(
    id: string,
    payload: { name: string; icon?: string; description?: string }
  ): Promise<{ category: ShopCategory }> {
    return request(`/api/admin/categories/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  adminDeleteCategory(id: string): Promise<{ deleted: boolean }> {
    return request(`/api/admin/categories/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  adminToggleUserStatus(id: string): Promise<{ user: UserProfile }> {
    return request(`/api/admin/users/${encodeURIComponent(id)}/toggle`, {
      method: 'PATCH',
    });
  },

  adminModerateReview(
    reviewId: string,
    payload: { status: ReviewStatus; moderationNote?: string }
  ): Promise<{ review: ReviewItem }> {
    return request(`/api/admin/reviews/${encodeURIComponent(reviewId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  adminUpdateReport(
    reportId: string,
    payload: { status: ReportStatus; adminNote?: string }
  ): Promise<{ report: ReportItem }> {
    return request(`/api/admin/reports/${encodeURIComponent(reportId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  adminGetDataQuality(params: {
    issueType?: DataQualityIssueType;
    dataSource?: string;
    q?: string;
    page?: number;
    pageSize?: number;
  }): Promise<DataQualityResponse> {
    const sp = new URLSearchParams();
    if (params.issueType) sp.set('issueType', params.issueType);
    if (params.dataSource && params.dataSource !== 'all') sp.set('dataSource', params.dataSource);
    if (params.q?.trim()) sp.set('q', params.q.trim());
    if (params.page) sp.set('page', String(params.page));
    if (params.pageSize) sp.set('pageSize', String(params.pageSize));
    const qs = sp.toString();
    return request(`/api/admin/data-quality${qs ? `?${qs}` : ''}`);
  },

  adminSetInvestigationFlag(payload: {
    ids: string[];
    needsInvestigation: boolean;
    note?: string;
  }): Promise<{ updatedCount: number; skippedCount: number; needsInvestigation: boolean }> {
    return request('/api/admin/data-quality/investigation', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  adminBulkEditBusinesses(payload: {
    ids: string[];
    categoryId?: string;
    area?: string;
    city?: string;
    district?: string;
    state?: string;
    pinCode?: string;
    openingHours?: string;
    website?: string;
    needsInvestigation?: boolean;
    investigationNote?: string;
  }): Promise<BulkEditBusinessesResponse> {
    return request('/api/admin/data-quality/bulk-edit', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async adminDownloadDataQualityCsv(params: {
    issueType?: DataQualityIssueType;
    dataSource?: string;
    q?: string;
  }): Promise<void> {
    const sp = new URLSearchParams();
    if (params.issueType) sp.set('issueType', params.issueType);
    if (params.dataSource && params.dataSource !== 'all') sp.set('dataSource', params.dataSource);
    if (params.q?.trim()) sp.set('q', params.q.trim());
    const qs = sp.toString();

    const headers = new Headers();
    headers.set('X-Requested-With', 'NearNest');
    if (inMemoryToken) {
      headers.set('Authorization', `Bearer ${inMemoryToken}`);
    }

    const res = await fetch(resolveApiUrl(`/api/admin/data-quality/export${qs ? `?${qs}` : ''}`), {
      headers,
      credentials: isCrossOriginApi() ? 'include' : 'same-origin',
    });
    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      throw new Error(errText || `Failed to export CSV (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `nearnest-data-quality-${params.issueType || 'all'}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  adminGeocodeBusiness(
    shopId: string,
    overrides?: {
      addressLine?: string;
      area?: string;
      city?: string;
      district?: string;
      state?: string;
      pinCode?: string;
    }
  ): Promise<{ query: string; candidates: GeocodeCandidate[] }> {
    return request(`/api/admin/businesses/${encodeURIComponent(shopId)}/geocode`, {
      method: 'POST',
      body: JSON.stringify(overrides || {}),
    });
  },

  adminGetLocationVerification(params: {
    filter?: LocationVerificationFilter;
    q?: string;
    page?: number;
    pageSize?: number;
  }): Promise<LocationVerificationResponse> {
    const sp = new URLSearchParams();
    if (params.filter) sp.set('filter', params.filter);
    if (params.q?.trim()) sp.set('q', params.q.trim());
    if (params.page) sp.set('page', String(params.page));
    if (params.pageSize) sp.set('pageSize', String(params.pageSize));
    const qs = sp.toString();
    return request(`/api/admin/location-verification${qs ? `?${qs}` : ''}`);
  },

  adminVerifyBusinessLocation(
    shopId: string,
    payload: {
      addressLine?: string;
      area?: string;
      city?: string;
      district?: string;
      state?: string;
      pinCode?: string;
      latitude?: number | null;
      longitude?: number | null;
      googleMapsUrl?: string;
    }
  ): Promise<{ shop: Shop }> {
    return request(`/api/admin/businesses/${encodeURIComponent(shopId)}/location`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  adminGetDuplicates(params: {
    kind?: DuplicateKind;
    q?: string;
    page?: number;
    pageSize?: number;
  }): Promise<DuplicateDetectionResponse> {
    const sp = new URLSearchParams();
    if (params.kind) sp.set('kind', params.kind);
    if (params.q?.trim()) sp.set('q', params.q.trim());
    if (params.page) sp.set('page', String(params.page));
    if (params.pageSize) sp.set('pageSize', String(params.pageSize));
    const qs = sp.toString();
    return request(`/api/admin/duplicates${qs ? `?${qs}` : ''}`);
  },

  adminResolveDuplicates(payload: {
    keepId: string;
    rejectIds: string[];
    action: 'rejected' | 'suspended';
  }): Promise<{ updatedCount: number; failedCount: number; skippedCount: number; keepId: string; action: string }> {
    return request('/api/admin/duplicates/resolve', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  mergeAdminDuplicateCluster(payload: {
    primaryId: string;
    duplicateIds: string[];
  }): Promise<{
    mergedCount: number;
    failedCount: number;
    primaryShop: Shop | null;
    filledFields: string[];
  }> {
    return request('/api/admin/duplicates/merge', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  getAdminVerificationHistory(shopId: string): Promise<{ history: VerificationHistoryEntry[] }> {
    return request(`/api/admin/shops/${encodeURIComponent(shopId)}/verification-history`);
  },

  adminUpdateOwnershipStatus(
    shopId: string,
    payload: { ownershipStatus: OwnershipStatus; ownerUserId?: string; note?: string }
  ): Promise<{ shop: Shop }> {
    return request(`/api/admin/shops/${encodeURIComponent(shopId)}/ownership-status`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  adminGetOwnershipClaims(params?: { status?: string; q?: string }): Promise<{ claims: OwnershipClaimItem[] }> {
    const sp = new URLSearchParams();
    if (params?.status && params.status !== 'all') sp.set('status', params.status);
    if (params?.q?.trim()) sp.set('q', params.q.trim());
    const qs = sp.toString();
    return request(`/api/admin/ownership-claims${qs ? `?${qs}` : ''}`);
  },

  adminReviewOwnershipClaim(
    claimId: string,
    payload: {
      decision: 'Verified' | 'Verification Rejected' | 'Verification Pending';
      adminNote?: string;
      alsoActivateListing?: boolean;
    }
  ): Promise<{ claim: OwnershipClaimItem; shop: Shop | null }> {
    return request(`/api/admin/ownership-claims/${encodeURIComponent(claimId)}/review`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  adminGetPromotions(params?: {
    status?: string;
    postType?: string;
    q?: string;
  }): Promise<{ promotions: PromotionalPost[] }> {
    const sp = new URLSearchParams();
    if (params?.status && params.status !== 'all') sp.set('status', params.status);
    if (params?.postType && params.postType !== 'all') sp.set('postType', params.postType);
    if (params?.q?.trim()) sp.set('q', params.q.trim());
    const qs = sp.toString();
    return request(`/api/admin/promotions${qs ? `?${qs}` : ''}`);
  },

  adminModeratePromotion(
    promoId: string,
    payload: { status: 'Published' | 'Rejected' | 'Expired'; moderationNote?: string }
  ): Promise<{ promotion: PromotionalPost }> {
    return request(`/api/admin/promotions/${encodeURIComponent(promoId)}/moderate`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  adminGetAlerts(): Promise<{ alerts: AdminAlertItem[] }> {
    return request('/api/admin/alerts');
  },

  adminGetAuditLogs(params: {
    q?: string;
    action?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedAuditLogsResponse> {
    const sp = new URLSearchParams();
    if (params.q?.trim()) sp.set('q', params.q.trim());
    if (params.action && params.action !== 'all') sp.set('action', params.action);
    if (params.page) sp.set('page', String(params.page));
    if (params.pageSize) sp.set('pageSize', String(params.pageSize));
    const qs = sp.toString();
    return request(`/api/admin/audit-logs${qs ? `?${qs}` : ''}`);
  },

  // Growth & Directory Helpers
  getFollowedFeed(shopIds: string[]): Promise<{
    items: {
      id: string;
      kind: 'offer' | 'promotion' | 'product';
      shopId: string;
      shopName: string;
      shopCategory: string;
      title: string;
      subtitle: string;
      priceText: string;
      badge: string;
      imageUrl: string;
      createdAt: string;
      validUntilDate?: string;
      code?: string;
      productId?: string;
      unitPrice?: number;
    }[];
    shopCount: number;
    generatedAt: string;
  }> {
    const qs = encodeURIComponent(shopIds.join(','));
    return withStaticFallback(
      () => request(`/api/followed-feed?shopIds=${qs}`),
      async () => ({ items: [], shopCount: 0, generatedAt: new Date().toISOString() })
    );
  },

  getVendorChartAnalytics(shopId: string): Promise<{
    shopId: string;
    totals: {
      orders: number;
      revenue: number;
      avgOrderValue: number;
      completionRate: number;
      peakHourLabel: string;
    };
    dailyRevenue: { date: string; label: string; revenue: number; orders: number }[];
    peakHours: { hour: number; label: string; orders: number; revenue: number }[];
    statusBreakdown: { status: string; count: number }[];
    generatedAt: string;
  }> {
    return request(`/api/vendor/analytics/charts?shopId=${encodeURIComponent(shopId)}`);
  },

  adminGetDirectoryInsights(): Promise<{
    totalShops: number;
    activeShops: number;
    coreCategoryCount: number;
    otherGroupedCount: number;
    categoryDistribution: { id: string; name: string; count: number; isOther: boolean }[];
    otherBreakdown: {
      rawCategory: string;
      count: number;
      suggestion: { categoryId: string; categoryName: string; reason: string } | null;
    }[];
    growthByMonth: { month: string; added: number; cumulative: number }[];
    completenessBuckets: { label: string; count: number }[];
    statusBreakdown: { status: string; count: number }[];
    ownershipBreakdown: { ownershipStatus: string; count: number }[];
    generatedAt: string;
  }> {
    return request('/api/admin/directory-insights');
  },

  adminGetOtherCategorySummary(): Promise<{
    totalOtherShops: number;
    coreCategories: { id: string; name: string }[];
    groups: {
      rawCategory: string;
      suggestion: { categoryId: string; categoryName: string; reason: string } | null;
      shops: {
        id: string;
        name: string;
        city: string;
        area: string;
        status: string;
        featured: boolean;
        dataSource: string;
        profileCompletion: number;
      }[];
    }[];
    generatedAt: string;
  }> {
    return request('/api/admin/other-category-summary');
  },

  adminBulkBusinessAction(payload: {
    ids: string[];
    action: 'approve' | 'flag' | 'suspend' | 'feature' | 'unfeature' | 'recategorize';
    targetCategoryId?: string;
    reviewedConfirmed: boolean;
  }): Promise<{
    action: string;
    updatedCount: number;
    failedCount: number;
    skippedCount: number;
    status?: string;
    categoryName?: string;
  }> {
    return request('/api/admin/businesses/bulk-action', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};
