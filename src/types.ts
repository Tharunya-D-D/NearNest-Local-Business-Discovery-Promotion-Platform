export type PageRoute =
  | 'home'
  | 'explore'
  | 'nearby-offers'
  | 'shorts'
  | 'cart-checkout'
  | 'business-details'
  | 'customer-login'
  | 'customer-register'
  | 'customer-profile'
  | 'vendor-login'
  | 'vendor-register'
  | 'vendor-dashboard'
  | 'vendor-claim'
  | 'vendor-products'
  | 'vendor-delivery'
  | 'vendor-orders'
  | 'vendor-offers'
  | 'vendor-promotions'
  | 'vendor-enquiries'
  | 'vendor-analytics'
  | 'admin-login'
  | 'admin-dashboard';

export type ShopStatus = 'active' | 'inactive' | 'pending' | 'rejected' | 'suspended';

export type VendorApprovalStatus =
  | 'APPROVED'
  | 'PENDING_DETAILS'
  | 'FLAGGED_REVIEW'
  | 'REJECTED'
  | 'SUSPENDED';

export type FulfillmentType = 'delivery' | 'pickup';
export type DeliveryMode = 'vendor_delivery' | 'shop_pickup' | 'both';
export type OrderPaymentMethod = 'cod' | 'pay_at_pickup' | 'upi_reference';
export type OrderStatus =
  | 'Pending'
  | 'Accepted'
  | 'Confirmed'
  | 'Preparing'
  | 'Ready'
  | 'Dispatched'
  | 'Out for Delivery'
  | 'Delivered'
  | 'Picked Up'
  | 'Cancelled'
  | 'Rejected';

export type OwnershipStatus =
  | 'Unclaimed'
  | 'Claim requested'
  | 'Verification Pending'
  | 'Verified'
  | 'Verification Rejected'
  | 'Suspended';

export type UserRole = 'admin' | 'vendor' | 'customer';

export type ReviewStatus = 'Published' | 'Hidden' | 'Removed';

export type ReportStatus = 'Open' | 'Under Review' | 'Resolved' | 'Dismissed';

export type PromotionalPostType =
  | 'Offer'
  | 'Discount Campaign'
  | 'New Arrival'
  | 'Product Video';

export type PromotionalMediaType = 'image' | 'video';

export type PromotionalPostStatus =
  | 'Draft'
  | 'Pending Moderation'
  | 'Published'
  | 'Expired'
  | 'Rejected';

export interface ShopCategory {
  id: string;
  name: string;
  slug: string;
  icon: string;
  description: string;
  shopCount?: number;
  createdAt: string;
}

export interface ShopLocation {
  id: string;
  shopId: string;
  addressLine: string;
  state: string;
  district: string;
  city: string;
  area: string;
  pinCode: string;
  latitude: number | null;
  longitude: number | null;
  googleMapsUrl: string;
}

export interface ShopImage {
  id: string;
  shopId: string;
  imageUrl: string;
  caption: string;
  isPrimary: boolean;
  sortOrder: number;
}

export interface ShopDeliverySettings {
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  deliveryAvailable: boolean;
  deliveryRadiusKm: number;
  deliveryFee: number;
  minOrderAmount: number;
  prepTimeMinutes: number;
  pickupInstructions: string;
  deliveryMode: DeliveryMode;
  thirdPartyProvider: string | null;
}

export interface ProductItem {
  id: string;
  shopId: string;
  name: string;
  description: string;
  category: string;
  brand?: string;
  unit?: string;
  price: string;
  priceAmount?: number | null;
  stockQty?: number;
  sku?: string;
  autoUnavailable?: boolean;
  availability: 'In stock' | 'Enquiry only' | 'Out of stock';
  imageUrl: string;
  views: number;
  createdAt: string;
}

export interface OfferItem {
  id: string;
  shopId: string;
  shopName?: string;
  shopCity?: string;
  shopArea?: string;
  shopCategoryName?: string;
  shopOwnershipStatus?: OwnershipStatus;
  shopMobile?: string;
  title: string;
  description: string;
  code: string;
  badgeText: string;
  imageUrl?: string;
  originalPrice?: number | null;
  discountedPrice?: number | null;
  startDate?: string;
  validUntilDate: string;
  offerCategory?: string;
  status: 'Active' | 'Paused' | 'Expired';
  isExpired?: boolean;
  createdAt: string;
}

export interface PromotionalPost {
  id: string;
  shopId: string;
  shopName: string;
  vendorId: string | null;
  categoryId: string;
  categoryName: string;
  businessLocation: string;
  postType: PromotionalPostType;
  mediaType: PromotionalMediaType;
  mediaUrl: string;
  productName: string;
  description: string;
  price: string;
  discountText: string;
  promoCode: string;
  expiresAt: string;
  linkedProductId?: string | null;
  linkedProductName?: string;
  copyrightConfirmed?: boolean;
  status: PromotionalPostStatus;
  moderationNote: string;
  moderatedBy: string | null;
  moderatedAt: string | null;
  viewsCount: number;
  clicksCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface VerificationHistoryEntry {
  id: string;
  shopId: string;
  claimId: string | null;
  previousStatus: string;
  newStatus: string;
  actorId: string | null;
  actorEmail: string;
  actorRole: string;
  note: string;
  createdAt: string;
}

export interface OwnershipClaimItem {
  id: string;
  shopId: string;
  shopName: string;
  shopCity: string;
  shopDataSource: string;
  listingStatus: ShopStatus;
  vendorId: string;
  vendorName: string;
  vendorEmail: string;
  claimantRole: string;
  contactPhone: string;
  verificationMethod: string;
  registrationNumber: string;
  proofDocumentUrl: string;
  proofNotes: string;
  status: 'Claim requested' | 'Verification Pending' | 'Verified' | 'Verification Rejected';
  adminNote: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  history?: VerificationHistoryEntry[];
  createdAt: string;
  updatedAt: string;
}

export type DataQualityTier = 'Complete' | 'Incomplete' | 'Needs Investigation';

export interface OriginalBusinessSnapshot {
  name: string;
  categoryName: string;
  addressLine: string;
  area: string;
  city: string;
  district: string;
  state: string;
  pinCode: string;
  phone: string;
  website: string;
  openingHours: string;
  latitude: number | null;
  longitude: number | null;
  description: string;
  dataSource: string;
  osmId: string;
  capturedAt: string;
}

export interface Shop {
  id: string;
  slug: string;
  name: string;
  categoryId: string;
  categoryName: string;
  ownerId: string | null;
  ownerName: string;
  ownerEmail: string;
  mobileNumber: string;
  email: string;
  website: string;
  description: string;
  shortDescription: string;
  openingHours: string;
  openingTime?: string;
  closingTime?: string;
  isOpenNow: boolean;
  status: ShopStatus;
  approvalStatus?: VendorApprovalStatus;
  profileCompletion?: number;
  missingMandatoryFields?: string[];
  missingOptionalFields?: string[];
  flagReason?: string;
  gstNumber?: string;
  logoUrl?: string;
  deliverySettings?: ShopDeliverySettings;
  ratingAvg?: number;
  ratingCount?: number;
  ownershipStatus: OwnershipStatus;
  verificationStatus?: string;
  dataSource?: string;
  osmId?: string;
  featured: boolean;
  createdAt: string;
  updatedAt: string;
  location: ShopLocation | null;
  images: ShopImage[];
  products: ProductItem[];
  offers: OfferItem[];
  promotions?: PromotionalPost[];
  completenessScore?: number;
  dataQualityStatus?: DataQualityTier;
  missingFields?: string[];
  hasInvalidCoordinates?: boolean;
  needsInvestigation?: boolean;
  investigationNote?: string;
  investigatedAt?: string;
  originalSnapshot?: OriginalBusinessSnapshot | null;
}

export type EnquiryStatus = 'New' | 'Pending' | 'Responded' | 'Closed';

export interface CustomerEnquiry {
  id: string;
  shopId: string;
  shopName: string;
  customerId: string | null;
  customerName: string;
  customerContact: string;
  productId?: string | null;
  productName?: string;
  topic: string;
  message: string;
  status: EnquiryStatus;
  replyMessage: string;
  createdAt: string;
  repliedAt: string | null;
  closedAt?: string | null;
}

export interface ReviewItem {
  id: string;
  shopId: string;
  shopName: string;
  customerId: string;
  customerName: string;
  rating: number;
  title: string;
  comment: string;
  verifiedPurchase?: boolean;
  status: ReviewStatus;
  moderationNote: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReportItem {
  id: string;
  shopId: string | null;
  shopName: string;
  targetType?: 'shop' | 'review' | 'promotion';
  reviewId?: string | null;
  promotionId?: string | null;
  reporterId: string | null;
  reporterName: string;
  reporterEmail: string;
  reason: string;
  details: string;
  status: ReportStatus;
  adminNote: string;
  resolvedBy: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAuditLog {
  id: string;
  adminId: string;
  adminEmail: string;
  action: string;
  targetType: string;
  targetId: string;
  summary: string;
  createdAt: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  phone: string;
  state: string;
  district: string;
  city: string;
  area: string;
  pinCode: string;
  notifyOffers: boolean;
  status: 'Active' | 'Suspended';
  createdAt: string;
  updatedAt?: string;
}

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export interface LocationOptions {
  states: string[];
  districts: string[];
  cities: string[];
  areas: string[];
  pinCodes: string[];
}

export interface ExploreFilters {
  query: string;
  categoryId: string;
  state: string;
  district: string;
  city: string;
  area: string;
  pinCode: string;
  openNowOnly: boolean;
  hasOfferOnly: boolean;
  sortBy: 'newest' | 'name' | 'offers' | 'featured';
}

export interface ShopFormPayload {
  name: string;
  categoryId: string;
  ownerName: string;
  ownerEmail?: string;
  mobileNumber: string;
  email?: string;
  website?: string;
  description: string;
  shortDescription?: string;
  openingHours: string;
  openingTime?: string;
  closingTime?: string;
  isOpenNow?: boolean;
  status?: ShopStatus;
  approvalStatus?: VendorApprovalStatus;
  profileCompletion?: number;
  flagReason?: string;
  gstNumber?: string;
  logoUrl?: string;
  deliverySettings?: Partial<ShopDeliverySettings>;
  allowIncompleteDraft?: boolean;
  featured?: boolean;
  password?: string;
  location: {
    addressLine: string;
    state: string;
    district: string;
    city: string;
    area: string;
    pinCode: string;
    latitude?: number | null;
    longitude?: number | null;
    googleMapsUrl?: string;
  };
  images?: {
    imageUrl: string;
    caption?: string;
    isPrimary?: boolean;
  }[];
  products?: {
    name: string;
    description?: string;
    category?: string;
    brand?: string;
    unit?: string;
    price: string;
    priceAmount?: number | null;
    stockQty?: number;
    sku?: string;
    availability?: 'In stock' | 'Enquiry only' | 'Out of stock';
    imageUrl?: string;
  }[];
}

export interface InspectedTableColumn {
  name: string;
  type: string;
  format?: string;
  required: boolean;
  nullable: boolean;
  hasDefault: boolean;
}

export interface BusinessesSchemaInspection {
  table: string;
  mode: 'supabase' | 'sqlite';
  columns: InspectedTableColumn[];
}

export interface OsmPreviewShop {
  previewKey: string;
  elementType: string;
  elementId: string;
  osmId: string;
  name: string;
  osmTag: string;
  category: string;
  address: string;
  city: string;
  district: string;
  state: string;
  area: string;
  pincode: string;
  phone: string;
  website: string;
  openingHours: string;
  latitude: number | null;
  longitude: number | null;
  description: string;
  imageUrl: string;
  duplicateStatus: 'none' | 'existing_db' | 'duplicate_in_file';
  existingBusinessId: string | null;
  importable: boolean;
  skipReason: string;
}

export interface OsmPreviewResponse {
  schema: BusinessesSchemaInspection;
  categories: ShopCategory[];
  totalFeatures: number;
  importableCount: number;
  duplicateCount: number;
  unnamedCount: number;
  items: OsmPreviewShop[];
}

export interface OsmSelectableItemInput {
  elementType?: string;
  elementId?: string;
  osmId?: string;
  name: string;
  category?: string;
  address?: string;
  city?: string;
  district?: string;
  state?: string;
  area?: string;
  pincode?: string;
  phone?: string;
  website?: string;
  openingHours?: string;
  latitude?: number | null;
  longitude?: number | null;
  description?: string;
  imageUrl?: string;
}

export interface OsmImportFailedRecord {
  name: string;
  osmId: string;
  reason: string;
}

export interface OsmImportResponse {
  totalFeatures: number;
  totalRequested: number;
  importedCount: number;
  failedCount: number;
  skippedDuplicates: number;
  skippedUnnamed: number;
  failedRecords: OsmImportFailedRecord[];
  inspectedColumns: string[];
  importedShops: Shop[];
}

export interface AdminDashboardStats {
  totalBusinesses: number;
  pendingBusinesses: number;
  activeBusinesses: number;
  rejectedBusinesses: number;
  suspendedBusinesses: number;
  openStreetMapBusinesses: number;
  verifiedBusinesses?: number;
  approvedVendors?: number;
  flaggedBusinesses?: number;
  pendingOwnershipClaims?: number;
  pendingPromotions?: number;
  publishedPromotions?: number;
  totalVendors: number;
  totalCustomers: number;
  totalCategories: number;
  totalProducts?: number;
  totalOrders?: number;
  activeOrders?: number;
  publishedReviews: number;
  totalReviews: number;
  repliedEnquiries: number;
  totalEnquiries: number;
  openReports: number;
}

export interface AdminFilterFacets {
  categories: string[];
  cities: string[];
  dataSources: string[];
}

export interface PaginatedBusinessesResponse {
  businesses: Shop[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface PaginatedShopsResponse {
  shops: Shop[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface BulkStatusResponse {
  updatedCount: number;
  failedCount: number;
  skippedCount: number;
  status: ShopStatus;
}

export type AdminSection =
  | 'overview'
  | 'platform-analytics'
  | 'manage-businesses'
  | 'pending-approvals'
  | 'ownership-claims'
  | 'promotions-moderation'
  | 'data-quality'
  | 'location-verification'
  | 'duplicate-detection'
  | 'import-local-shops'
  | 'categories'
  | 'reviews'
  | 'reports'
  | 'vendor-accounts'
  | 'customer-accounts'
  | 'enquiries'
  | 'audit-logs';

export type DataQualityIssueType =
  | 'all'
  | 'complete'
  | 'incomplete'
  | 'needs_investigation'
  | 'ready_for_review'
  | 'invalid_coordinates'
  | 'invalid_names'
  | 'outdated_listings'
  | 'incomplete_categories'
  | 'missing_address'
  | 'missing_city'
  | 'missing_district'
  | 'missing_state'
  | 'missing_pincode'
  | 'missing_phone'
  | 'missing_website'
  | 'missing_opening_hours'
  | 'missing_coordinates'
  | 'missing_category';

export interface DataQualitySummary {
  totalBusinesses: number;
  completeRecords: number;
  incompleteRecords: number;
  needsInvestigationRecords: number;
  missingAddress: number;
  missingCity: number;
  missingDistrict: number;
  missingState: number;
  missingPinCode: number;
  missingPhone: number;
  missingWebsite: number;
  missingOpeningHours: number;
  missingCoordinates: number;
  missingLocationRecords: number;
  invalidCoordinates: number;
  invalidNames: number;
  outdatedListings: number;
  incompleteCategories: number;
  missingCategory: number;
  possibleDuplicates: number;
  readyForReviewRecords: number;
}

export interface DataQualityResponse {
  summary: DataQualitySummary;
  businesses: Shop[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface BulkEditBusinessesResponse {
  updatedCount: number;
  failedCount: number;
  skippedCount: number;
}

export interface GeocodeCandidate {
  latitude: number;
  longitude: number;
  displayName: string;
  city: string;
  district: string;
  state: string;
  pinCode: string;
}

export type LocationVerificationFilter =
  | 'all'
  | 'missing_coordinates'
  | 'missing_pincode'
  | 'missing_city_area'
  | 'has_coordinates';

export interface LocationVerificationSummary {
  totalBusinesses: number;
  withCoordinates: number;
  missingCoordinates: number;
  missingPinCode: number;
  missingCityOrArea: number;
}

export interface LocationVerificationResponse {
  summary: LocationVerificationSummary;
  businesses: Shop[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export type DuplicateKind = 'all' | 'osm_id' | 'name_location';

export interface DuplicateCluster {
  clusterKey: string;
  matchType: 'osm_id' | 'name_location';
  matchLabel: string;
  count: number;
  records: Shop[];
}

export interface DuplicateDetectionSummary {
  totalClusters: number;
  osmIdClusters: number;
  nameLocationClusters: number;
  totalDuplicateRecords: number;
}

export interface DuplicateDetectionResponse {
  summary: DuplicateDetectionSummary;
  clusters: DuplicateCluster[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface PaginatedAuditLogsResponse {
  logs: AdminAuditLog[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface EnrichedPromotionalPost extends PromotionalPost {
  shopCity: string;
  shopDistrict: string;
  shopArea: string;
  shopPinCode: string;
  shopOwnershipStatus: OwnershipStatus;
  shopMobile: string;
}

export interface TrendingProduct extends ProductItem {
  shopName: string;
  shopCity: string;
  shopDistrict: string;
  shopArea: string;
  shopPinCode: string;
  shopCategoryName: string;
}

export interface NearbyOffersFeedResponse {
  promotions: EnrichedPromotionalPost[];
  offers: OfferItem[];
  trendingProducts: TrendingProduct[];
  facets: {
    cities: string[];
    districts: string[];
    areas: string[];
    pinCodes: string[];
    categories: string[];
  };
}

export interface VendorGrowthSuggestion {
  id: string;
  severity: 'high' | 'medium' | 'info';
  category: 'Catalog' | 'Promotions' | 'Search Demand' | 'Profile' | 'Enquiries';
  title: string;
  description: string;
  metricLabel: string;
  actionLabel: string;
  actionRoute:
    | 'vendor-dashboard'
    | 'vendor-products'
    | 'vendor-offers'
    | 'vendor-promotions'
    | 'vendor-enquiries';
}

export interface LocalPulseTrendPoint {
  label: string;
  periodKey: string;
  businessViews: number;
  productViews: number;
  promotionClicks: number;
  enquiries: number;
  searches: number;
}

export interface LocalPulseAnalyticsResponse {
  shopId: string;
  shopName: string;
  categoryName: string;
  city: string;
  area: string;
  summary: {
    businessViews: number;
    productViews: number;
    promotionViews: number;
    promotionClicks: number;
    enquiriesTotal: number;
    enquiriesPending: number;
    enquiriesReplied: number;
    favoritesCount: number;
    localSearchDemand: number;
  };
  weeklyTrends: LocalPulseTrendPoint[];
  monthlyTrends: LocalPulseTrendPoint[];
  categoryInterest: { categoryName: string; count: number; sharePercent: number }[];
  localityDemand: { locality: string; city: string; count: number; sharePercent: number }[];
  topSearchQueries: { query: string; count: number }[];
  suggestions: VendorGrowthSuggestion[];
}

export interface CustomerAddress {
  id: string;
  userId: string;
  label: string;
  recipientName: string;
  phone: string;
  addressLine: string;
  area: string;
  city: string;
  district: string;
  state: string;
  pinCode: string;
  landmark: string;
  latitude: number | null;
  longitude: number | null;
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CartItem {
  id: string;
  userId?: string;
  shopId: string;
  shopName: string;
  productId: string;
  productName: string;
  brand: string;
  unit: string;
  imageUrl: string;
  unitPrice: number;
  priceDisplay: string;
  quantity: number;
  availableStock: number;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  deliveryAvailable: boolean;
  deliveryFee: number;
  minOrderAmount: number;
  prepTimeMinutes: number;
  deliveryRadiusKm: number;
  shopLatitude: number | null;
  shopLongitude: number | null;
  shopCity: string;
  shopArea: string;
  shopPinCode: string;
  pickupInstructions: string;
  updatedAt?: string;
}

export interface OrderItem {
  id: string;
  orderId: string;
  productId: string;
  productName: string;
  brand: string;
  unit: string;
  imageUrl: string;
  unitPrice: number;
  quantity: number;
  lineTotal: number;
}

export interface OrderStatusHistoryItem {
  id: string;
  orderId: string;
  status: OrderStatus;
  note: string;
  actorRole: UserRole | 'system';
  actorName: string;
  createdAt: string;
}

export interface DeliveryAddressSnapshot {
  label: string;
  recipientName: string;
  phone: string;
  addressLine: string;
  area: string;
  city: string;
  district: string;
  state: string;
  pinCode: string;
  landmark: string;
  latitude: number | null;
  longitude: number | null;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shopId: string;
  shopName: string;
  shopPhone: string;
  shopCity: string;
  shopArea: string;
  shopAddress: string;
  fulfillmentType: FulfillmentType;
  paymentMethod: OrderPaymentMethod;
  paymentReference: string;
  deliverySlot: string;
  deliveryAddressId: string | null;
  deliveryAddressSnapshot: DeliveryAddressSnapshot | null;
  pickupInstructions: string;
  subtotalAmount: number;
  deliveryFeeAmount: number;
  totalAmount: number;
  estimatedMinutes: number;
  distanceKm: number | null;
  status: OrderStatus;
  rejectionReason: string;
  cancellationReason: string;
  notes: string;
  idempotencyKey: string;
  items: OrderItem[];
  history: OrderStatusHistoryItem[];
  createdAt: string;
  updatedAt: string;
}

export interface SearchHistoryItem {
  id: string;
  userId: string;
  queryText: string;
  categoryName: string;
  city: string;
  area: string;
  pinCode: string;
  resultsCount: number;
  createdAt: string;
}

export interface NearbyProductResult {
  product: ProductItem;
  shopId: string;
  shopName: string;
  shopCategoryName: string;
  shopCity: string;
  shopArea: string;
  shopPinCode: string;
  shopAddress: string;
  shopImageUrl: string;
  isOpenNow: boolean;
  openingHours: string;
  ratingAvg: number;
  ratingCount: number;
  distanceKm: number | null;
  estimatedDeliveryMinutes: number | null;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  deliveryAvailable: boolean;
  deliveryFee: number;
  minOrderAmount: number;
  deliveryRadiusKm: number;
  withinDeliveryRadius: boolean;
  profileCompletion: number;
  rankingScore: number;
}

export interface NearbyShopResult {
  shop: Shop;
  distanceKm: number | null;
  estimatedDeliveryMinutes: number | null;
  availableProductsCount: number;
  matchingProductsCount: number;
  ratingAvg: number;
  ratingCount: number;
  withinDeliveryRadius: boolean;
  rankingScore: number;
}

export interface NearbySearchResponse {
  products: NearbyProductResult[];
  shops: NearbyShopResult[];
  bestNearbyShop: NearbyShopResult | null;
  totalProducts: number;
  totalShops: number;
}

export interface AdminAlertItem {
  id: string;
  severity: 'high' | 'medium';
  alertType: 'flagged_registration' | 'duplicate_phone' | 'duplicate_location' | 'incomplete_pending';
  shopId: string;
  shopName: string;
  ownerName: string;
  ownerEmail: string;
  mobileNumber: string;
  city: string;
  pinCode: string;
  approvalStatus: VendorApprovalStatus;
  status: ShopStatus;
  reason: string;
  createdAt: string;
}

export interface VendorSalesOverview {
  totalOrders: number;
  pendingOrders: number;
  activeOrders: number;
  completedOrders: number;
  cancelledOrRejectedOrders: number;
  completedRevenue: number;
}

export interface VendorApprovalResult {
  approvalStatus: VendorApprovalStatus;
  status: ShopStatus;
  verificationStatus: string;
  flagReason: string;
  profileCompletion: number;
  missingMandatoryFields: string[];
  missingOptionalFields: string[];
}

export type OrderItemRecord = OrderItem;
export type SearchHistoryRecord = SearchHistoryItem;
export type NearbySearchResult = NearbySearchResponse;

export interface CustomerLocationState {
  source: 'unset' | 'gps' | 'manual';
  latitude: number | null;
  longitude: number | null;
  city: string;
  area: string;
  pinCode: string;
  state: string;
  label: string;
}

export interface BusinessHealthPillar {
  key:
    | 'business_info'
    | 'product_catalog'
    | 'photos'
    | 'opening_hours'
    | 'customer_engagement'
    | 'recent_updates';
  label: string;
  score: number;
  maxScore: number;
  summary: string;
  missingItems: string[];
}

export interface BusinessHealthScoreResult {
  shopId: string;
  shopName: string;
  totalScore: number;
  maxScore: number;
  completionPercent: number;
  tierLabel: 'Strong Profile' | 'Growing Profile' | 'Needs Attention';
  breakdown: BusinessHealthPillar[];
  missingInfo: string[];
  improvementTips: string[];
  activityTrend: {
    last7DaysEvents: number;
    previous7DaysEvents: number;
    deltaPercent: number | null;
    lastUpdatedAt: string;
  };
  disclaimer: string;
}

export interface SearchSuggestionItem {
  type: 'product' | 'category' | 'shop' | 'locality';
  label: string;
  sublabel: string;
  shopId?: string;
  categoryName?: string;
  city?: string;
  area?: string;
}

export interface AdminPlatformAnalyticsResult {
  totals: {
    totalBusinesses: number;
    activeBusinesses: number;
    verifiedBusinesses: number;
    totalVendors: number;
    totalCustomers: number;
    totalProducts: number;
    totalOffers: number;
    totalEnquiries: number;
    totalReviews: number;
    totalEventsLast30Days: number;
  };
  vendorRegistrationsTrend: {
    period: string;
    label: string;
    newVendors: number;
    newBusinesses: number;
  }[];
  businessGrowthTrend: {
    period: string;
    label: string;
    newListings: number;
    enquiries: number;
    views: number;
  }[];
  mostSearchedCategories: {
    categoryName: string;
    searchCount: number;
    listingCount: number;
  }[];
  popularLocalities: {
    locality: string;
    city: string;
    eventsCount: number;
    businessesCount: number;
  }[];
  engagementBreakdown: {
    eventType: string;
    label: string;
    count: number;
  }[];
}

