import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import {
  generateSessionToken,
  hashPassword,
  hashToken,
  sanitizeExternalUrl,
  sanitizeImageUrl,
  sanitizeMediaUrl,
  verifyPassword,
} from './auth.ts';
import {
  EXTENDED_CATEGORIES,
  getCategorySearchTerms,
  resolveCoreCategoryName,
} from '../shared/categoryAliases.ts';
import type {
  AdminAlertItem,
  AdminAuditLogRecord,
  AdminDashboardStats,
  AdminFilterFacets,
  AdminPlatformAnalyticsResult,
  BulkEditBusinessesInput,
  BusinessHealthPillar,
  BusinessHealthScoreResult,
  CartItemRecord,
  CustomerAddressRecord,
  CustomerEnquiryRecord,
  DataQualityIssueType,
  DataQualityResult,
  DataQualityTier,
  DeliveryAddressSnapshot,
  DeliveryMode,
  DuplicateCluster,
  DuplicateDetectionResult,
  DuplicateKind,
  EnrichedPromotionalPostRecord,
  EnquiryStatus,
  FulfillmentType,
  LocalPulseAnalyticsResult,
  LocalPulseTrendPoint,
  LocationVerificationFilter,
  LocationVerificationResult,
  NearbyOffersFeedResult,
  NearbyProductResult,
  NearbySearchResult,
  NearbyShopResult,
  OfferRecord,
  OrderItemRecord,
  OrderPaymentMethod,
  OrderRecord,
  OrderStatus,
  OrderStatusHistoryItem,
  OriginalBusinessSnapshot,
  OwnershipClaimRecord,
  OwnershipStatus,
  PaginatedAuditLogsResult,
  PaginatedShopsResult,
  ProductRecord,
  PromotionalMediaType,
  PromotionalPostRecord,
  PromotionalPostStatus,
  PromotionalPostType,
  ReportRecord,
  ReportStatus,
  ReviewRecord,
  ReviewStatus,
  SearchHistoryRecord,
  SearchSuggestionItem,
  SessionUser,
  ShopCategoryRecord,
  ShopDeliverySettings,
  ShopImageRecord,
  ShopInput,
  ShopRecord,
  ShopStatus,
  TrendingProductRecord,
  UserEventType,
  UserRecord,
  UserRole,
  VendorApprovalStatus,
  VendorGrowthSuggestion,
  VendorSalesOverview,
  VerificationHistoryEntry,
} from './types.ts';

const DEFAULT_CATEGORIES: { id: string; name: string; slug: string; icon: string; description: string }[] = [
  {
    id: 'cat-grocery',
    name: 'Grocery',
    slug: 'grocery',
    icon: 'local_grocery_store',
    description: 'Neighborhood markets, fresh produce, and everyday essentials',
  },
  {
    id: 'cat-bakery',
    name: 'Bakery',
    slug: 'bakery',
    icon: 'bakery_dining',
    description: 'Artisan breads, cakes, and neighborhood patisseries',
  },
  {
    id: 'cat-restaurant',
    name: 'Restaurant',
    slug: 'restaurant',
    icon: 'restaurant',
    description: 'Local dining, cafes, tiffins, and neighborhood kitchens',
  },
  {
    id: 'cat-clothing',
    name: 'Clothing',
    slug: 'clothing',
    icon: 'checkroom',
    description: 'Apparel stores, tailors, boutiques, and footwear',
  },
  {
    id: 'cat-electronics',
    name: 'Electronics',
    slug: 'electronics',
    icon: 'devices',
    description: 'Gadgets, mobile stores, accessories, and repair shops',
  },
  {
    id: 'cat-pharmacy',
    name: 'Pharmacy',
    slug: 'pharmacy',
    icon: 'local_pharmacy',
    description: 'Medical stores, pharmacies, and health essentials',
  },
  {
    id: 'cat-stationery',
    name: 'Stationery',
    slug: 'stationery',
    icon: 'edit_note',
    description: 'Books, school supplies, print shops, and office stationery',
  },
  {
    id: 'cat-beauty',
    name: 'Beauty and Salon',
    slug: 'beauty-and-salon',
    icon: 'content_cut',
    description: 'Salons, barbershops, beauty parlors, and grooming',
  },
  {
    id: 'cat-hardware',
    name: 'Hardware',
    slug: 'hardware',
    icon: 'hardware',
    description: 'Tools, paints, plumbing, electricals, and home hardware',
  },
  {
    id: 'cat-other',
    name: 'Other',
    slug: 'other',
    icon: 'storefront',
    description: 'Independent local shops and neighborhood services',
  },
];

function slugifySimple(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'category';
}

function slugify(value: string): string {
  const base = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `${base || 'shop'}-${crypto.randomBytes(3).toString('hex')}`;
}

function categoryIconForName(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('grocer') || n.includes('supermarket') || n.includes('produce')) return 'local_grocery_store';
  if (n.includes('baker') || n.includes('pastry')) return 'bakery_dining';
  if (n.includes('restaurant') || n.includes('food') || n.includes('dining')) return 'restaurant';
  if (n.includes('cafe') || n.includes('coffee')) return 'local_cafe';
  if (n.includes('cloth') || n.includes('fashion') || n.includes('apparel') || n.includes('tailor')) return 'checkroom';
  if (n.includes('electron') || n.includes('mobile') || n.includes('computer')) return 'devices';
  if (n.includes('pharm') || n.includes('medic') || n.includes('chemist') || n.includes('health')) return 'local_pharmacy';
  if (n.includes('stationer') || n.includes('print') || n.includes('office')) return 'edit_note';
  if (n.includes('book')) return 'menu_book';
  if (n.includes('beauty') || n.includes('salon') || n.includes('hair')) return 'content_cut';
  if (n.includes('hardware') || n.includes('tool') || n.includes('home')) return 'hardware';
  if (n.includes('florist') || n.includes('plant') || n.includes('gift')) return 'local_florist';
  if (n.includes('jewel') || n.includes('gold') || n.includes('silver')) return 'diamond';
  if (n.includes('car') || n.includes('auto') || n.includes('tyre')) return 'directions_car';
  if (n.includes('bike') || n.includes('two-wheeler') || n.includes('scooter') || n.includes('cycle')) return 'two_wheeler';
  if (n.includes('photo')) return 'photo_camera';
  if (n.includes('furniture') || n.includes('decor')) return 'chair';
  if (n.includes('pet') || n.includes('vet')) return 'pets';
  if (n.includes('fitness') || n.includes('sport') || n.includes('gym')) return 'fitness_center';
  if (n.includes('art') || n.includes('craft')) return 'palette';
  return 'storefront';
}

function categoryDescriptionForName(name: string): string {
  const ext = EXTENDED_CATEGORIES.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
  if (ext) return ext.description;
  const found = DEFAULT_CATEGORIES.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
  return found?.description || `Local ${name.toLowerCase()} storefronts and services`;
}

function normalizeShopStatus(raw: string | null | undefined): ShopStatus {
  const val = (raw || 'pending').trim().toLowerCase();
  if (val === 'active' || val === 'approved' || val === 'published') return 'active';
  if (val === 'suspended') return 'suspended';
  if (val === 'inactive' || val === 'disabled') return 'inactive';
  if (val === 'rejected' || val === 'declined') return 'rejected';
  return 'pending';
}

function sanitizePostgrestSearch(raw: string): string {
  return raw
    .replace(/[,()\\*]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isOwnerVerifiedStatus(verificationStatus: string | null | undefined, hasOwnerId: boolean): boolean {
  if (!hasOwnerId) return false;
  const norm = String(verificationStatus || '').trim().toLowerCase();
  return norm === 'verified' || norm === 'owner_verified' || norm === 'approved';
}

function computeOwnershipStatus(
  verificationStatus: string | null | undefined,
  hasOwnerId: boolean,
  hasPendingClaim = false
): OwnershipStatus {
  const norm = String(verificationStatus || '').trim().toLowerCase();
  if (norm === 'suspended') {
    return 'Suspended';
  }
  if (isOwnerVerifiedStatus(verificationStatus, hasOwnerId)) {
    return 'Verified';
  }
  if (norm === 'claim_requested' || norm === 'claim requested') {
    return 'Claim requested';
  }
  if (norm === 'verification_pending' || norm === 'verification pending' || hasPendingClaim) {
    return 'Verification Pending';
  }
  if (norm === 'verification_rejected' || norm === 'verification rejected' || norm === 'rejected') {
    return 'Verification Rejected';
  }
  return 'Unclaimed';
}

function ownershipStatusToRawValue(status: OwnershipStatus): string {
  if (status === 'Verified') return 'verified';
  if (status === 'Claim requested') return 'claim_requested';
  if (status === 'Verification Pending') return 'verification_pending';
  if (status === 'Verification Rejected') return 'verification_rejected';
  if (status === 'Suspended') return 'suspended';
  return 'unclaimed';
}

function isInvalidBusinessName(name: string | null | undefined): boolean {
  const clean = String(name || '').trim();
  if (clean.length < 2) return true;
  if (/^[0-9\s\-_.,!?@#]+$/.test(clean)) return true;
  const lower = clean.toLowerCase();
  if (['test', 'sample', 'demo', 'unnamed', 'unknown', 'null', 'n/a', 'na', 'none', 'shop', 'business'].includes(lower)) {
    return true;
  }
  return false;
}

function isOutdatedListingRecord(updatedAt?: string | null, createdAt?: string | null): boolean {
  const ref = String(updatedAt || createdAt || '').trim();
  if (!ref) return false;
  const ts = Date.parse(ref);
  if (!Number.isFinite(ts)) return false;
  const cutoffMs = Date.now() - 180 * 24 * 60 * 60 * 1000;
  return ts < cutoffMs;
}

function isIncompleteCategoryName(categoryName: string | null | undefined): boolean {
  const cat = String(categoryName || '').trim().toLowerCase();
  return !cat || cat === 'uncategorized' || cat === 'other' || cat === 'unknown' || cat === 'general';
}

function parseTimeMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mins = Number(m[2]);
  if (!Number.isInteger(h) || !Number.isInteger(mins) || h < 0 || h > 23 || mins < 0 || mins > 59) {
    return null;
  }
  return h * 60 + mins;
}

function isShopReliableOpenNow(shop: ShopRecord): boolean {
  if (!shop.isOpenNow) return false;
  const hasHours = Boolean(
    shop.openingHours?.trim() || (shop.openingTime?.trim() && shop.closingTime?.trim())
  );
  if (!hasHours) return false;

  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();

  if (shop.openingTime && shop.closingTime) {
    const start = parseTimeMinutes(shop.openingTime);
    const end = parseTimeMinutes(shop.closingTime);
    if (start !== null && end !== null) {
      if (start <= end) return nowMins >= start && nowMins <= end;
      return nowMins >= start || nowMins <= end;
    }
  }

  const rangeMatch = /(\d{1,2}:\d{2})\s*[-–to]+\s*(\d{1,2}:\d{2})/i.exec(shop.openingHours || '');
  if (rangeMatch) {
    const start = parseTimeMinutes(rangeMatch[1]);
    const end = parseTimeMinutes(rangeMatch[2]);
    if (start !== null && end !== null) {
      if (start <= end) return nowMins >= start && nowMins <= end;
      return nowMins >= start || nowMins <= end;
    }
  }

  return true;
}

function extractCoordinatesFromGeometry(geometry: any): { lat: number | null; lng: number | null } {
  if (!geometry || typeof geometry !== 'object') return { lat: null, lng: null };
  const type = geometry.type;
  const coords = geometry.coordinates;
  if (!coords) return { lat: null, lng: null };

  const validatePair = (lng: any, lat: any): { lat: number | null; lng: number | null } => {
    const numLat = Number(lat);
    const numLng = Number(lng);
    if (
      !Number.isFinite(numLat) ||
      !Number.isFinite(numLng) ||
      numLat < -90 ||
      numLat > 90 ||
      numLng < -180 ||
      numLng > 180
    ) {
      return { lat: null, lng: null };
    }
    return { lat: Number(numLat.toFixed(6)), lng: Number(numLng.toFixed(6)) };
  };

  if (type === 'Point' && Array.isArray(coords) && coords.length >= 2) {
    return validatePair(coords[0], coords[1]);
  }

  // Polygon outer ring centroid
  if (type === 'Polygon' && Array.isArray(coords) && Array.isArray(coords[0]) && coords[0].length > 0) {
    const ring = coords[0];
    let sumLng = 0;
    let sumLat = 0;
    let count = 0;
    for (const pt of ring) {
      if (Array.isArray(pt) && pt.length >= 2 && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1]))) {
        sumLng += Number(pt[0]);
        sumLat += Number(pt[1]);
        count++;
      }
    }
    if (count > 0) return validatePair(sumLng / count, sumLat / count);
  }

  // MultiPolygon first polygon outer ring centroid
  if (
    type === 'MultiPolygon' &&
    Array.isArray(coords) &&
    Array.isArray(coords[0]) &&
    Array.isArray(coords[0][0]) &&
    coords[0][0].length > 0
  ) {
    const ring = coords[0][0];
    let sumLng = 0;
    let sumLat = 0;
    let count = 0;
    for (const pt of ring) {
      if (Array.isArray(pt) && pt.length >= 2 && Number.isFinite(Number(pt[0])) && Number.isFinite(Number(pt[1]))) {
        sumLng += Number(pt[0]);
        sumLat += Number(pt[1]);
        count++;
      }
    }
    if (count > 0) return validatePair(sumLng / count, sumLat / count);
  }

  // LineString midpoint
  if (type === 'LineString' && Array.isArray(coords) && coords.length > 0) {
    const mid = coords[Math.floor(coords.length / 2)];
    if (Array.isArray(mid) && mid.length >= 2) {
      return validatePair(mid[0], mid[1]);
    }
  }

  return { lat: null, lng: null };
}

function extractOsmElementIdentifier(
  feature: any,
  props: Record<string, any>
): { elementType: string; elementId: string; osmId: string } {
  const candidates = [
    feature?.id,
    props['@id'],
    props.osm_id,
    props.id,
  ];
  for (const cand of candidates) {
    const str = String(cand || '').trim();
    const m = /^(node|way|relation)\/(\d+)$/i.exec(str);
    if (m) {
      const elementType = m[1].toLowerCase();
      const elementId = m[2];
      return { elementType, elementId, osmId: `${elementType}/${elementId}` };
    }
  }

  const rawType = String(
    props['@type'] || props.osm_type || props.element_type || props.type || ''
  )
    .trim()
    .toLowerCase();
  const normalizedType =
    rawType === 'node' || rawType === 'way' || rawType === 'relation'
      ? rawType
      : rawType === 'n'
      ? 'node'
      : rawType === 'w'
      ? 'way'
      : rawType === 'r'
      ? 'relation'
      : '';

  const rawIdCandidates = [props['@osm_id'], props.osm_id, props.id, feature?.id];
  let numericOrRawId = '';
  for (const c of rawIdCandidates) {
    const s = String(c ?? '').trim();
    if (s && s !== 'undefined' && s !== 'null') {
      numericOrRawId = s;
      break;
    }
  }

  if (normalizedType && numericOrRawId) {
    return {
      elementType: normalizedType,
      elementId: numericOrRawId,
      osmId: `${normalizedType}/${numericOrRawId}`,
    };
  }

  if (numericOrRawId) {
    return {
      elementType: normalizedType,
      elementId: numericOrRawId,
      osmId: numericOrRawId,
    };
  }

  return { elementType: '', elementId: '', osmId: '' };
}

function buildOsmTagSummary(props: Record<string, any>): string {
  const keys = ['shop', 'amenity', 'craft', 'healthcare', 'office', 'tourism', 'leisure'];
  const parts: string[] = [];
  for (const k of keys) {
    const v = String(props[k] || '').trim();
    if (v) parts.push(`${k}=${v}`);
  }
  return parts.slice(0, 3).join(', ');
}

function mapOsmTagsToCategoryName(
  props: Record<string, any>,
  availableCategoryNames: string[]
): string {
  const matchAvailable = (target: string): string | null => {
    const found = availableCategoryNames.find((c) => c.toLowerCase() === target.toLowerCase());
    return found || null;
  };

  const shopTag = String(props.shop || '').trim().toLowerCase();
  const amenityTag = String(props.amenity || '').trim().toLowerCase();
  const craftTag = String(props.craft || '').trim().toLowerCase();
  const healthTag = String(props.healthcare || '').trim().toLowerCase();
  const officeTag = String(props.office || '').trim().toLowerCase();
  const tourismTag = String(props.tourism || '').trim().toLowerCase();
  const rawCategory = String(props.category || '').trim().toLowerCase();

  if (rawCategory) {
    const direct = matchAvailable(rawCategory);
    if (direct) return direct;
  }

  const tag = shopTag || amenityTag || craftTag || healthTag || officeTag || tourismTag;
  if (!tag) return '';

  const fallbackIfOtherExists = matchAvailable('Other') || '';

  if (
    [
      'supermarket',
      'convenience',
      'grocery',
      'greengrocer',
      'dairy',
      'butcher',
      'seafood',
      'spices',
      'beverages',
      'general',
      'department_store',
      'kiosk',
      'tea',
      'rice',
      'organic',
    ].includes(tag)
  ) {
    return matchAvailable('Grocery') || fallbackIfOtherExists;
  }
  if (['bakery', 'pastry', 'confectionery', 'cake', 'chocolate'].includes(tag)) {
    return matchAvailable('Bakery') || fallbackIfOtherExists;
  }
  if (
    [
      'restaurant',
      'cafe',
      'fast_food',
      'food_court',
      'ice_cream',
      'coffee',
      'bistro',
      'pub',
      'bar',
      'juice',
    ].includes(tag)
  ) {
    return matchAvailable('Restaurant') || fallbackIfOtherExists;
  }
  if (
    [
      'clothes',
      'fashion',
      'boutique',
      'shoes',
      'tailor',
      'jewelry',
      'jewellery',
      'bag',
      'fabric',
      'apparel',
      'garments',
      'watches',
    ].includes(tag)
  ) {
    return matchAvailable('Clothing') || fallbackIfOtherExists;
  }
  if (
    [
      'electronics',
      'mobile_phone',
      'computer',
      'appliance',
      'hifi',
      'telecommunication',
      'electrical',
      'radiotechnics',
    ].includes(tag)
  ) {
    return matchAvailable('Electronics') || fallbackIfOtherExists;
  }
  if (
    [
      'pharmacy',
      'chemist',
      'medical_supply',
      'optician',
      'clinic',
      'doctors',
      'dentist',
      'hospital',
      'medical',
      'veterinary',
    ].includes(tag)
  ) {
    return matchAvailable('Pharmacy') || fallbackIfOtherExists;
  }
  if (['stationery', 'books', 'bookshop', 'newsagent', 'copyshop', 'gift', 'printing'].includes(tag)) {
    return matchAvailable('Stationery') || fallbackIfOtherExists;
  }
  if (['beauty', 'hairdresser', 'cosmetics', 'perfumery', 'massage', 'salon', 'barber'].includes(tag)) {
    return matchAvailable('Beauty and Salon') || fallbackIfOtherExists;
  }
  if (
    [
      'hardware',
      'doityourself',
      'paint',
      'furniture',
      'tools',
      'plumber',
      'carpenter',
      'trade',
      'building_supplies',
      'houseware',
      'glaziery',
    ].includes(tag)
  ) {
    return matchAvailable('Hardware') || fallbackIfOtherExists;
  }

  return fallbackIfOtherExists;
}

export interface BusinessMetaRow {
  business_id: string;
  owner_id: string | null;
  owner_name: string;
  owner_email: string;
  email: string;
  short_description: string;
  is_open_now: number;
  featured: number;
  google_maps_url: string;
  extra_images_json: string;
  original_snapshot_json: string;
  needs_investigation: number;
  investigation_note: string;
  investigated_at: string;
  approval_status?: string;
  profile_completion?: number;
  flag_reason?: string;
  gst_number?: string;
  logo_url?: string;
  opening_time?: string;
  closing_time?: string;
  delivery_enabled?: number;
  pickup_enabled?: number;
  delivery_available?: number;
  delivery_radius_km?: number;
  delivery_fee?: number;
  min_order_amount?: number;
  prep_time_minutes?: number;
  pickup_instructions?: string;
  delivery_mode?: string;
  third_party_provider?: string | null;
  updated_at: string;
}

export function parseNumericPrice(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) {
    return Number(raw.toFixed(2));
  }
  const str = String(raw ?? '').trim();
  if (!str) return null;
  const cleaned = str.replace(/,/g, '');
  const match = cleaned.match(/(\d+(?:\.\d{1,2})?)/);
  if (!match) return null;
  const val = Number(match[1]);
  if (!Number.isFinite(val) || val < 0) return null;
  return Number(val.toFixed(2));
}

export function formatRupeePrice(amount: number): string {
  if (!Number.isFinite(amount)) return '₹0';
  return Number.isInteger(amount) ? `₹${amount}` : `₹${amount.toFixed(2)}`;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Number((R * c).toFixed(2));
}

function normalizePhoneDigits(phone: string): string {
  return String(phone || '').replace(/\D+/g, '');
}

function isSpammyRegistrationPattern(mobileNumber: string, shopName: string, addressLine: string): string | null {
  const digits = normalizePhoneDigits(mobileNumber);
  if (digits.length > 0 && digits.length < 7) {
    return 'Suspicious phone number with fewer than 7 digits';
  }
  if (digits.length >= 7) {
    const uniqueDigits = new Set(digits.split(''));
    if (uniqueDigits.size <= 1) {
      return `Repeated-digit dummy phone number (${mobileNumber})`;
    }
    if (
      digits === '1234567890' ||
      digits === '0123456789' ||
      digits === '9876543210' ||
      digits.endsWith('00000000')
    ) {
      return `Known placeholder phone number (${mobileNumber})`;
    }
  }
  const combined = `${shopName} ${addressLine}`.toLowerCase();
  if (/\b(asdf|testtest|dummyshop|scam|fake123)\b/.test(combined)) {
    return 'Suspicious placeholder text in shop registration details';
  }
  return null;
}

export function computeVendorProfileMetrics(input: {
  name?: string;
  ownerName?: string;
  mobileNumber?: string;
  categoryId?: string;
  addressLine?: string;
  city?: string;
  pinCode?: string;
  latitude?: number | null;
  longitude?: number | null;
  openingHours?: string;
  openingTime?: string;
  closingTime?: string;
  description?: string;
  imagesCount?: number;
  logoUrl?: string;
  gstNumber?: string;
}): {
  profileCompletion: number;
  missingMandatoryFields: string[];
  missingOptionalFields: string[];
} {
  const missingMandatory: string[] = [];
  if (!String(input.name || '').trim()) missingMandatory.push('Shop Name');
  if (!String(input.ownerName || '').trim()) missingMandatory.push('Owner Name');
  if (!String(input.mobileNumber || '').trim()) missingMandatory.push('Mobile Number');
  if (!String(input.categoryId || '').trim()) missingMandatory.push('Shop Category');
  if (!String(input.addressLine || '').trim()) missingMandatory.push('Complete Shop Address');
  if (!String(input.city || '').trim()) missingMandatory.push('City');
  if (!String(input.pinCode || '').trim()) missingMandatory.push('PIN Code');
  const validCoords =
    input.latitude !== null &&
    input.latitude !== undefined &&
    input.longitude !== null &&
    input.longitude !== undefined &&
    !areCoordinatesInvalid(input.latitude, input.longitude);
  if (!validCoords) missingMandatory.push('Shop Coordinates');
  const hasHours =
    Boolean(String(input.openingHours || '').trim()) ||
    Boolean(String(input.openingTime || '').trim() && String(input.closingTime || '').trim());
  if (!hasHours) missingMandatory.push('Opening & Closing Hours');

  const missingOptional: string[] = [];
  let optDone = 0;
  if (String(input.description || '').trim().length >= 5) optDone++;
  else missingOptional.push('Shop Description');
  if ((input.imagesCount || 0) > 0) optDone++;
  else missingOptional.push('Shop Photos');
  if (String(input.logoUrl || '').trim()) optDone++;
  else missingOptional.push('Shop Logo');
  if (String(input.gstNumber || '').trim()) optDone++;
  else missingOptional.push('GST / Registration Info');

  const mandatoryDone = 9 - missingMandatory.length;
  const mandatoryScore = (mandatoryDone / 9) * 70;
  const optionalScore = (optDone / 4) * 30;
  const profileCompletion = Math.min(100, Math.round(mandatoryScore + optionalScore));

  return {
    profileCompletion,
    missingMandatoryFields: missingMandatory,
    missingOptionalFields: missingOptional,
  };
}

function buildDeliverySettingsFromMeta(meta?: BusinessMetaRow): ShopDeliverySettings {
  const deliveryEnabled = Boolean(meta?.delivery_enabled ?? 0);
  const pickupEnabled = meta?.pickup_enabled !== undefined ? Boolean(meta.pickup_enabled) : true;
  const deliveryAvailable = meta?.delivery_available !== undefined ? Boolean(meta.delivery_available) : true;
  const deliveryRadiusKm = Number(meta?.delivery_radius_km ?? 5);
  const deliveryFee = Number(meta?.delivery_fee ?? 0);
  const minOrderAmount = Number(meta?.min_order_amount ?? 0);
  const prepTimeMinutes = Number(meta?.prep_time_minutes ?? 25);
  const rawMode = String(meta?.delivery_mode || '').trim();
  const deliveryMode: DeliveryMode =
    rawMode === 'vendor_delivery' || rawMode === 'shop_pickup' || rawMode === 'both'
      ? (rawMode as DeliveryMode)
      : deliveryEnabled && pickupEnabled
      ? 'both'
      : deliveryEnabled
      ? 'vendor_delivery'
      : 'shop_pickup';

  return {
    deliveryEnabled,
    pickupEnabled,
    deliveryAvailable,
    deliveryRadiusKm: Number.isFinite(deliveryRadiusKm) && deliveryRadiusKm > 0 ? deliveryRadiusKm : 5,
    deliveryFee: Number.isFinite(deliveryFee) && deliveryFee >= 0 ? deliveryFee : 0,
    minOrderAmount: Number.isFinite(minOrderAmount) && minOrderAmount >= 0 ? minOrderAmount : 0,
    prepTimeMinutes: Number.isFinite(prepTimeMinutes) && prepTimeMinutes > 0 ? prepTimeMinutes : 25,
    pickupInstructions: meta?.pickup_instructions || '',
    deliveryMode,
    thirdPartyProvider: meta?.third_party_provider ?? null,
  };
}

function deriveDefaultApprovalStatus(status: ShopStatus, meta?: BusinessMetaRow): VendorApprovalStatus {
  const raw = String(meta?.approval_status || '').trim().toUpperCase();
  if (
    raw === 'APPROVED' ||
    raw === 'PENDING_DETAILS' ||
    raw === 'FLAGGED_REVIEW' ||
    raw === 'REJECTED' ||
    raw === 'SUSPENDED'
  ) {
    return raw as VendorApprovalStatus;
  }
  if (status === 'active') return 'APPROVED';
  if (status === 'rejected') return 'REJECTED';
  if (status === 'suspended' || status === 'inactive') return 'SUSPENDED';
  if (meta?.flag_reason) return 'FLAGGED_REVIEW';
  return 'PENDING_DETAILS';
}

export function areCoordinatesInvalid(
  lat: number | null | undefined,
  lng: number | null | undefined
): boolean {
  const hasLat = lat !== null && lat !== undefined;
  const hasLng = lng !== null && lng !== undefined;
  if (!hasLat && !hasLng) return false;
  if (hasLat !== hasLng) return true;
  const nLat = Number(lat);
  const nLng = Number(lng);
  if (!Number.isFinite(nLat) || !Number.isFinite(nLng)) return true;
  if (nLat < -90 || nLat > 90 || nLng < -180 || nLng > 180) return true;
  if (nLat === 0 && nLng === 0) return true;
  return false;
}

function parseOriginalSnapshotJson(raw: string | null | undefined): OriginalBusinessSnapshot | null {
  if (!raw || typeof raw !== 'string' || !raw.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed as OriginalBusinessSnapshot;
  } catch {
    return null;
  }
}

function buildOriginalSnapshotFromShop(shop: ShopRecord): OriginalBusinessSnapshot {
  return {
    name: shop.name || '',
    categoryName: shop.categoryName || '',
    addressLine: shop.location?.addressLine || '',
    area: shop.location?.area || '',
    city: shop.location?.city || '',
    district: shop.location?.district || '',
    state: shop.location?.state || '',
    pinCode: shop.location?.pinCode || '',
    phone: shop.mobileNumber || '',
    website: shop.website || '',
    openingHours: shop.openingHours || '',
    latitude:
      shop.location?.latitude !== null && shop.location?.latitude !== undefined
        ? Number(shop.location.latitude)
        : null,
    longitude:
      shop.location?.longitude !== null && shop.location?.longitude !== undefined
        ? Number(shop.location.longitude)
        : null,
    description: shop.description || '',
    dataSource: shop.dataSource || 'manual',
    osmId: shop.osmId || '',
    capturedAt: new Date().toISOString(),
  };
}

function evaluateBusinessDataQuality(
  shop: ShopRecord,
  meta?: BusinessMetaRow
): {
  completenessScore: number;
  dataQualityStatus: DataQualityTier;
  missingFields: string[];
  hasInvalidCoordinates: boolean;
  needsInvestigation: boolean;
  investigationNote: string;
  investigatedAt: string;
  originalSnapshot: OriginalBusinessSnapshot | null;
} {
  const loc = shop.location;
  const lat = loc?.latitude ?? null;
  const lng = loc?.longitude ?? null;
  const invalidCoords = areCoordinatesInvalid(lat, lng);

  const missingFields: string[] = [];
  let completed = 0;

  if (loc?.addressLine?.trim()) completed++;
  else missingFields.push('Address');

  if (loc?.city?.trim()) completed++;
  else missingFields.push('City');

  if (loc?.district?.trim()) completed++;
  else missingFields.push('District');

  if (loc?.state?.trim()) completed++;
  else missingFields.push('State');

  if (loc?.pinCode?.trim()) completed++;
  else missingFields.push('PIN Code');

  if (shop.mobileNumber?.trim()) completed++;
  else missingFields.push('Phone');

  if (shop.website?.trim()) completed++;
  else missingFields.push('Website');

  if (shop.openingHours?.trim()) completed++;
  else missingFields.push('Opening Hours');

  const latValid =
    lat !== null &&
    Number.isFinite(lat) &&
    lat >= -90 &&
    lat <= 90 &&
    !(lat === 0 && lng === 0);
  const lngValid =
    lng !== null &&
    Number.isFinite(lng) &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0);

  if (latValid) completed++;
  else missingFields.push(lat !== null ? 'Valid Latitude' : 'Latitude');

  if (lngValid) completed++;
  else missingFields.push(lng !== null ? 'Valid Longitude' : 'Longitude');

  const catNorm = (shop.categoryName || '').trim().toLowerCase();
  if (!catNorm || catNorm === 'uncategorized' || catNorm === 'other') {
    missingFields.push('Category');
  }

  const flagged = Boolean(meta?.needs_investigation);
  const completenessScore = Math.round((completed / 10) * 100);
  const dataQualityStatus: DataQualityTier =
    flagged || invalidCoords
      ? 'Needs Investigation'
      : completed === 10
      ? 'Complete'
      : 'Incomplete';

  return {
    completenessScore,
    dataQualityStatus,
    missingFields,
    hasInvalidCoordinates: invalidCoords,
    needsInvestigation: flagged,
    investigationNote: meta?.investigation_note || '',
    investigatedAt: meta?.investigated_at || '',
    originalSnapshot: parseOriginalSnapshotJson(meta?.original_snapshot_json),
  };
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

export interface OsmPreviewResult {
  schema: BusinessesSchemaInspection;
  categories: ShopCategoryRecord[];
  totalFeatures: number;
  importableCount: number;
  duplicateCount: number;
  unnamedCount: number;
  items: OsmPreviewShop[];
}

export interface OsmImportFailedRecord {
  name: string;
  osmId: string;
  reason: string;
}

export interface OsmImportResult {
  totalFeatures: number;
  totalRequested: number;
  importedCount: number;
  failedCount: number;
  skippedDuplicates: number;
  skippedUnnamed: number;
  failedRecords: OsmImportFailedRecord[];
  inspectedColumns: string[];
  importedShops: ShopRecord[];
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

function isSafePublicSupabaseAnonKey(key: string): boolean {
  const trimmed = (key || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('sb_secret_')) return false;
  if (trimmed.startsWith('sb_publishable_')) return true;
  const parts = trimmed.split('.');
  if (parts.length !== 3) return false;
  try {
    const payload = JSON.parse(
      Buffer.from(parts[1].replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8')
    ) as { role?: string };
    return payload?.role === 'anon';
  } catch {
    return false;
  }
}

export class NearNestDatabase {
  private sqlite: DatabaseSync;
  private supabase: SupabaseClient | null = null;
  private supabaseUrl = '';
  private supabaseAuthKey = '';
  private supabaseServiceKey = '';
  private supabaseTablesPromise: Promise<Set<string>> | null = null;
  private adminFacetsCache: { facets: AdminFilterFacets; expiresAt: number } | null = null;
  private duplicateClustersCache: { clusters: DuplicateCluster[]; expiresAt: number } | null = null;
  public readonly mode: 'supabase' | 'sqlite';

  constructor() {
    const projectId = process.env.SUPABASE_PROJECT_ID?.trim() || 'fldznarxfsvpogxnjpdt';
    const supabaseUrl =
      process.env.SUPABASE_URL?.trim() ||
      (projectId ? `https://${projectId}.supabase.co` : '');
    const serviceRoleKey =
      process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
      process.env.SUPABASE_API_KEY?.trim() ||
      process.env.SUPABASE_KEY?.trim() ||
      '';
    const anonKey = process.env.SUPABASE_ANON_KEY?.trim() || '';

    const customSqlitePath = process.env.SQLITE_DB_PATH?.trim();
    const dbPath = customSqlitePath
      ? path.resolve(customSqlitePath)
      : path.join(path.resolve(process.cwd(), 'data'), 'nearnest.db');
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.sqlite = new DatabaseSync(dbPath);
    this.sqlite.exec('PRAGMA foreign_keys = OFF;');
    this.sqlite.exec('PRAGMA journal_mode = WAL;');

    if (supabaseUrl && serviceRoleKey) {
      this.mode = 'supabase';
      this.supabaseUrl = supabaseUrl;
      this.supabaseServiceKey = serviceRoleKey;
      this.supabaseAuthKey = anonKey || serviceRoleKey;
      this.supabase = createClient(supabaseUrl, serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
    } else {
      this.mode = 'sqlite';
    }

    this.initSqliteSchema();
  }

  private createEphemeralAuthClient(): SupabaseClient {
    return createClient(this.supabaseUrl, this.supabaseAuthKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  public getPublicSupabaseAuthConfig(): {
    enabled: boolean;
    url: string;
    anonKey: string;
  } {
    const candidateAnon =
      process.env.SUPABASE_ANON_KEY?.trim() ||
      process.env.VITE_SUPABASE_ANON_KEY?.trim() ||
      process.env.SUPABASE_PUBLISHABLE_KEY?.trim() ||
      '';
    return {
      enabled: this.mode === 'supabase' && Boolean(this.supabaseUrl),
      url: this.supabaseUrl,
      anonKey: isSafePublicSupabaseAnonKey(candidateAnon) ? candidateAnon : '',
    };
  }

  public async verifySupabaseAccessToken(
    accessToken: string
  ): Promise<{ id: string; email: string; name: string } | null> {
    if (this.mode !== 'supabase' || !this.supabase || !this.supabaseUrl) {
      return null;
    }
    const token = (accessToken || '').trim();
    if (!token) return null;

    try {
      const { data, error } = await this.supabase.auth.getUser(token);
      if (!error && data?.user) {
        const user = data.user;
        const email = String(user.email || '').trim().toLowerCase();
        if (!email || !email.includes('@')) return null;
        if (user.user_metadata?.email_verified === false && !user.email_confirmed_at) {
          console.warn('Supabase OAuth verification rejected unverified email');
          return null;
        }
        const name = String(
          user.user_metadata?.full_name || user.user_metadata?.name || ''
        ).trim();
        return { id: String(user.id || ''), email, name };
      }
      if (error) {
        console.warn('Supabase auth.getUser failed:', error.status, (error as any).code || error.message);
      }
    } catch {
      console.warn('Supabase auth.getUser threw an exception');
    }

    try {
      const resp = await fetch(`${this.supabaseUrl.replace(/\/$/, '')}/auth/v1/user`, {
        headers: {
          Authorization: `Bearer ${token}`,
          apikey: this.supabaseAuthKey || this.supabaseServiceKey,
        },
      });
      if (!resp.ok) {
        const errBody = await resp.json().catch(() => ({} as any));
        console.warn('Supabase /auth/v1/user failed:', resp.status, errBody?.error_code || errBody?.msg || '');
        return null;
      }
      const userJson = (await resp.json()) as any;
      const email = String(userJson?.email || '').trim().toLowerCase();
      if (!email || !email.includes('@')) return null;
      if (userJson?.user_metadata?.email_verified === false && !userJson?.email_confirmed_at) {
        console.warn('Supabase OAuth REST verification rejected unverified email');
        return null;
      }
      const name = String(
        userJson?.user_metadata?.full_name || userJson?.user_metadata?.name || ''
      ).trim();
      return { id: String(userJson?.id || ''), email, name };
    } catch {
      console.warn('Supabase /auth/v1/user threw an exception');
      return null;
    }
  }

  private async getSupabaseTables(): Promise<Set<string>> {
    if (this.mode !== 'supabase' || !this.supabase) return new Set();
    if (!this.supabaseTablesPromise) {
      this.supabaseTablesPromise = (async () => {
        try {
          const key =
            process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
            process.env.SUPABASE_API_KEY?.trim() ||
            process.env.SUPABASE_KEY?.trim() ||
            this.supabaseAuthKey;
          const res = await fetch(`${this.supabaseUrl}/rest/v1/`, {
            headers: { apikey: key, Authorization: `Bearer ${key}` },
          });
          const openapi = await res.json().catch(() => ({}));
          return new Set(Object.keys(openapi?.definitions || {}));
        } catch {
          return new Set(['businesses', 'categories']);
        }
      })();
    }
    return this.supabaseTablesPromise;
  }

  private async hasSupabaseTable(name: string): Promise<boolean> {
    if (this.mode !== 'supabase' || !this.supabase) return false;
    const tables = await this.getSupabaseTables();
    return tables.has(name);
  }

  private initSqliteSchema(): void {
    const db = this.sqlite;

    db.exec(`
      CREATE TABLE IF NOT EXISTS shop_categories (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL UNIQUE,
        slug TEXT NOT NULL UNIQUE,
        icon TEXT NOT NULL DEFAULT 'storefront',
        description TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS profiles (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL CHECK (role IN ('admin', 'vendor', 'customer')),
        phone TEXT NOT NULL DEFAULT '',
        state TEXT NOT NULL DEFAULT '',
        district TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        area TEXT NOT NULL DEFAULT '',
        pin_code TEXT NOT NULL DEFAULT '',
        notify_offers INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Suspended')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS shops (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        category_id TEXT NOT NULL,
        category_name TEXT NOT NULL,
        owner_id TEXT NULL,
        owner_name TEXT NOT NULL,
        owner_email TEXT NOT NULL DEFAULT '',
        mobile_number TEXT NOT NULL,
        email TEXT NOT NULL DEFAULT '',
        website TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL,
        short_description TEXT NOT NULL DEFAULT '',
        opening_hours TEXT NOT NULL,
        is_open_now INTEGER NOT NULL DEFAULT 1,
        status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('active', 'inactive', 'pending', 'rejected', 'suspended')),
        verification_status TEXT NOT NULL DEFAULT 'pending',
        data_source TEXT NOT NULL DEFAULT 'manual',
        osm_id TEXT NULL,
        featured INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS shop_locations (
        id TEXT PRIMARY KEY,
        shop_id TEXT NOT NULL UNIQUE,
        address_line TEXT NOT NULL,
        state TEXT NOT NULL,
        district TEXT NOT NULL,
        city TEXT NOT NULL,
        area TEXT NOT NULL,
        pin_code TEXT NOT NULL,
        latitude REAL NULL,
        longitude REAL NULL,
        google_maps_url TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS shop_images (
        id TEXT PRIMARY KEY,
        shop_id TEXT NOT NULL,
        image_url TEXT NOT NULL,
        caption TEXT NOT NULL DEFAULT '',
        is_primary INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS business_meta (
        business_id TEXT PRIMARY KEY,
        owner_id TEXT NULL,
        owner_name TEXT NOT NULL DEFAULT '',
        owner_email TEXT NOT NULL DEFAULT '',
        email TEXT NOT NULL DEFAULT '',
        short_description TEXT NOT NULL DEFAULT '',
        is_open_now INTEGER NOT NULL DEFAULT 1,
        featured INTEGER NOT NULL DEFAULT 0,
        google_maps_url TEXT NOT NULL DEFAULT '',
        extra_images_json TEXT NOT NULL DEFAULT '[]',
        original_snapshot_json TEXT NOT NULL DEFAULT '',
        needs_investigation INTEGER NOT NULL DEFAULT 0,
        investigation_note TEXT NOT NULL DEFAULT '',
        investigated_at TEXT NOT NULL DEFAULT '',
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS products (
        id TEXT PRIMARY KEY,
        shop_id TEXT NOT NULL,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        category TEXT NOT NULL DEFAULT 'General',
        price TEXT NOT NULL,
        availability TEXT NOT NULL DEFAULT 'In stock' CHECK (availability IN ('In stock', 'Enquiry only', 'Out of stock')),
        image_url TEXT NOT NULL DEFAULT '',
        views INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS offers (
        id TEXT PRIMARY KEY,
        shop_id TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        code TEXT NOT NULL,
        badge_text TEXT NOT NULL DEFAULT 'Special Offer',
        valid_until_date TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Active' CHECK (status IN ('Active', 'Paused', 'Expired')),
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS customer_enquiries (
        id TEXT PRIMARY KEY,
        shop_id TEXT NOT NULL,
        shop_name TEXT NOT NULL,
        customer_id TEXT NULL,
        customer_name TEXT NOT NULL,
        customer_contact TEXT NOT NULL,
        topic TEXT NOT NULL,
        message TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Replied')),
        reply_message TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        replied_at TEXT NULL
      );

      CREATE TABLE IF NOT EXISTS favorites (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        shop_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (user_id, shop_id)
      );

      CREATE TABLE IF NOT EXISTS reviews (
        id TEXT PRIMARY KEY,
        shop_id TEXT NOT NULL,
        shop_name TEXT NOT NULL,
        customer_id TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
        title TEXT NOT NULL DEFAULT '',
        comment TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Published' CHECK (status IN ('Published', 'Hidden', 'Removed')),
        moderation_note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        shop_id TEXT NULL,
        shop_name TEXT NOT NULL DEFAULT '',
        reporter_id TEXT NULL,
        reporter_name TEXT NOT NULL,
        reporter_email TEXT NOT NULL DEFAULT '',
        reason TEXT NOT NULL,
        details TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Under Review', 'Resolved', 'Dismissed')),
        admin_note TEXT NOT NULL DEFAULT '',
        resolved_by TEXT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS admin_audit_logs (
        id TEXT PRIMARY KEY,
        admin_id TEXT NOT NULL,
        admin_email TEXT NOT NULL,
        action TEXT NOT NULL,
        target_type TEXT NOT NULL,
        target_id TEXT NOT NULL,
        summary TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS ownership_claims (
        id TEXT PRIMARY KEY,
        shop_id TEXT NOT NULL,
        shop_name TEXT NOT NULL,
        shop_city TEXT NOT NULL DEFAULT '',
        shop_data_source TEXT NOT NULL DEFAULT '',
        listing_status TEXT NOT NULL DEFAULT 'pending',
        vendor_id TEXT NOT NULL,
        vendor_name TEXT NOT NULL,
        vendor_email TEXT NOT NULL,
        claimant_role TEXT NOT NULL DEFAULT 'Owner',
        contact_phone TEXT NOT NULL DEFAULT '',
        verification_method TEXT NOT NULL,
        registration_number TEXT NOT NULL DEFAULT '',
        document_url TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Verification Pending'
          CHECK (status IN ('Verification Pending', 'Verified', 'Verification Rejected')),
        admin_note TEXT NOT NULL DEFAULT '',
        reviewed_by TEXT NULL,
        reviewed_at TEXT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS promotional_posts (
        id TEXT PRIMARY KEY,
        shop_id TEXT NOT NULL,
        shop_name TEXT NOT NULL,
        vendor_id TEXT NOT NULL,
        post_type TEXT NOT NULL DEFAULT 'Offer'
          CHECK (post_type IN ('Offer', 'Discount Campaign', 'New Arrival', 'Product Video')),
        media_type TEXT NOT NULL DEFAULT 'image' CHECK (media_type IN ('image', 'video')),
        media_url TEXT NOT NULL,
        product_name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        price TEXT NOT NULL DEFAULT '',
        discount_text TEXT NOT NULL DEFAULT '',
        promo_code TEXT NOT NULL DEFAULT '',
        expires_at TEXT NOT NULL,
        business_location TEXT NOT NULL DEFAULT '',
        category_id TEXT NOT NULL DEFAULT '',
        category_name TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Draft'
          CHECK (status IN ('Draft', 'Pending Moderation', 'Published', 'Expired', 'Rejected')),
        moderation_note TEXT NOT NULL DEFAULT '',
        moderated_by TEXT NULL,
        moderated_at TEXT NULL,
        views_count INTEGER NOT NULL DEFAULT 0,
        clicks_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('admin', 'vendor', 'customer')),
        email TEXT NOT NULL,
        name TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS product_images (
        id TEXT PRIMARY KEY,
        product_id TEXT NOT NULL,
        shop_id TEXT NOT NULL,
        image_url TEXT NOT NULL,
        caption TEXT NOT NULL DEFAULT '',
        is_primary INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS promotion_events (
        id TEXT PRIMARY KEY,
        promotion_id TEXT NOT NULL,
        shop_id TEXT NOT NULL,
        event_type TEXT NOT NULL CHECK (event_type IN ('view', 'click', 'share')),
        city TEXT NOT NULL DEFAULT '',
        area TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS user_events (
        id TEXT PRIMARY KEY,
        event_type TEXT NOT NULL CHECK (
          event_type IN ('business_view', 'product_view', 'search', 'promotion_view', 'promotion_click', 'enquiry', 'favorite_add')
        ),
        shop_id TEXT NULL,
        product_id TEXT NULL,
        promotion_id TEXT NULL,
        category_name TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        area TEXT NOT NULL DEFAULT '',
        pin_code TEXT NOT NULL DEFAULT '',
        search_query TEXT NOT NULL DEFAULT '',
        actor_role TEXT NOT NULL DEFAULT 'anonymous',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS demand_requests (
        id TEXT PRIMARY KEY,
        customer_id TEXT NULL,
        category_name TEXT NOT NULL DEFAULT '',
        query_text TEXT NOT NULL,
        city TEXT NOT NULL DEFAULT '',
        area TEXT NOT NULL DEFAULT '',
        pin_code TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Open' CHECK (status IN ('Open', 'Matched', 'Closed')),
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles(role);
      CREATE INDEX IF NOT EXISTS idx_shops_status ON shops(status);
      CREATE INDEX IF NOT EXISTS idx_shops_category ON shops(category_id);
      CREATE INDEX IF NOT EXISTS idx_shops_owner ON shops(owner_id);
      CREATE INDEX IF NOT EXISTS idx_locations_search ON shop_locations(state, district, city, area, pin_code);
      CREATE INDEX IF NOT EXISTS idx_products_shop ON products(shop_id);
      CREATE INDEX IF NOT EXISTS idx_product_images_product ON product_images(product_id);
      CREATE INDEX IF NOT EXISTS idx_images_shop ON shop_images(shop_id);
      CREATE INDEX IF NOT EXISTS idx_enquiries_shop ON customer_enquiries(shop_id);
      CREATE INDEX IF NOT EXISTS idx_reviews_shop ON reviews(shop_id);
      CREATE INDEX IF NOT EXISTS idx_reviews_customer ON reviews(customer_id);
      CREATE INDEX IF NOT EXISTS idx_reports_status ON reports(status);
      CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON admin_audit_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_claims_shop ON ownership_claims(shop_id);
      CREATE INDEX IF NOT EXISTS idx_claims_vendor ON ownership_claims(vendor_id);
      CREATE INDEX IF NOT EXISTS idx_claims_status ON ownership_claims(status);
      CREATE INDEX IF NOT EXISTS idx_promos_shop ON promotional_posts(shop_id);
      CREATE INDEX IF NOT EXISTS idx_promos_vendor ON promotional_posts(vendor_id);
      CREATE INDEX IF NOT EXISTS idx_promos_status ON promotional_posts(status);
      CREATE INDEX IF NOT EXISTS idx_promos_expires ON promotional_posts(expires_at);
      CREATE INDEX IF NOT EXISTS idx_promotion_events_promo ON promotion_events(promotion_id);
      CREATE INDEX IF NOT EXISTS idx_user_events_type ON user_events(event_type);
      CREATE INDEX IF NOT EXISTS idx_user_events_shop ON user_events(shop_id);
      CREATE INDEX IF NOT EXISTS idx_user_events_category ON user_events(category_name);
      CREATE INDEX IF NOT EXISTS idx_user_events_city_area ON user_events(city, area);
      CREATE INDEX IF NOT EXISTS idx_user_events_created ON user_events(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_demand_requests_location ON demand_requests(city, area, pin_code);
    `);

    // Migrate legacy SQLite shops table if status CHECK constraint omits 'suspended'
    const shopsSchemaRow = db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'shops'")
      .get() as { sql?: string } | undefined;
    if (shopsSchemaRow?.sql && !shopsSchemaRow.sql.includes("'suspended'")) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.exec(`
          CREATE TABLE shops_migrated (
            id TEXT PRIMARY KEY,
            slug TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            category_id TEXT NOT NULL,
            category_name TEXT NOT NULL,
            owner_id TEXT NULL,
            owner_name TEXT NOT NULL,
            owner_email TEXT NOT NULL DEFAULT '',
            mobile_number TEXT NOT NULL,
            email TEXT NOT NULL DEFAULT '',
            website TEXT NOT NULL DEFAULT '',
            description TEXT NOT NULL,
            short_description TEXT NOT NULL DEFAULT '',
            opening_hours TEXT NOT NULL,
            is_open_now INTEGER NOT NULL DEFAULT 1,
            status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('active', 'inactive', 'pending', 'rejected', 'suspended')),
            verification_status TEXT NOT NULL DEFAULT 'pending',
            data_source TEXT NOT NULL DEFAULT 'manual',
            osm_id TEXT NULL,
            featured INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          INSERT INTO shops_migrated SELECT * FROM shops;
          DROP TABLE shops;
          ALTER TABLE shops_migrated RENAME TO shops;
          CREATE INDEX IF NOT EXISTS idx_shops_status ON shops(status);
          CREATE INDEX IF NOT EXISTS idx_shops_category ON shops(category_id);
          CREATE INDEX IF NOT EXISTS idx_shops_owner ON shops(owner_id);
        `);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }

    // Idempotently migrate business_meta columns for Data Quality audit snapshots & investigation flags
    const metaCols = db.prepare('PRAGMA table_info(business_meta)').all() as { name: string }[];
    const metaColNames = new Set(metaCols.map((c) => c.name));
    if (!metaColNames.has('original_snapshot_json')) {
      db.exec("ALTER TABLE business_meta ADD COLUMN original_snapshot_json TEXT NOT NULL DEFAULT '';");
    }
    if (!metaColNames.has('needs_investigation')) {
      db.exec('ALTER TABLE business_meta ADD COLUMN needs_investigation INTEGER NOT NULL DEFAULT 0;');
    }
    if (!metaColNames.has('investigation_note')) {
      db.exec("ALTER TABLE business_meta ADD COLUMN investigation_note TEXT NOT NULL DEFAULT '';");
    }
    if (!metaColNames.has('investigated_at')) {
      db.exec("ALTER TABLE business_meta ADD COLUMN investigated_at TEXT NOT NULL DEFAULT '';");
    }
    if (!metaColNames.has('approval_status')) {
      db.exec("ALTER TABLE business_meta ADD COLUMN approval_status TEXT NOT NULL DEFAULT '';");
    }
    if (!metaColNames.has('profile_completion')) {
      db.exec('ALTER TABLE business_meta ADD COLUMN profile_completion INTEGER NOT NULL DEFAULT 0;');
    }
    if (!metaColNames.has('flag_reason')) {
      db.exec("ALTER TABLE business_meta ADD COLUMN flag_reason TEXT NOT NULL DEFAULT '';");
    }
    if (!metaColNames.has('gst_number')) {
      db.exec("ALTER TABLE business_meta ADD COLUMN gst_number TEXT NOT NULL DEFAULT '';");
    }
    if (!metaColNames.has('logo_url')) {
      db.exec("ALTER TABLE business_meta ADD COLUMN logo_url TEXT NOT NULL DEFAULT '';");
    }
    if (!metaColNames.has('opening_time')) {
      db.exec("ALTER TABLE business_meta ADD COLUMN opening_time TEXT NOT NULL DEFAULT '';");
    }
    if (!metaColNames.has('closing_time')) {
      db.exec("ALTER TABLE business_meta ADD COLUMN closing_time TEXT NOT NULL DEFAULT '';");
    }
    if (!metaColNames.has('delivery_enabled')) {
      db.exec('ALTER TABLE business_meta ADD COLUMN delivery_enabled INTEGER NOT NULL DEFAULT 0;');
    }
    if (!metaColNames.has('pickup_enabled')) {
      db.exec('ALTER TABLE business_meta ADD COLUMN pickup_enabled INTEGER NOT NULL DEFAULT 1;');
    }
    if (!metaColNames.has('delivery_available')) {
      db.exec('ALTER TABLE business_meta ADD COLUMN delivery_available INTEGER NOT NULL DEFAULT 1;');
    }
    if (!metaColNames.has('delivery_radius_km')) {
      db.exec('ALTER TABLE business_meta ADD COLUMN delivery_radius_km REAL NOT NULL DEFAULT 5;');
    }
    if (!metaColNames.has('delivery_fee')) {
      db.exec('ALTER TABLE business_meta ADD COLUMN delivery_fee REAL NOT NULL DEFAULT 0;');
    }
    if (!metaColNames.has('min_order_amount')) {
      db.exec('ALTER TABLE business_meta ADD COLUMN min_order_amount REAL NOT NULL DEFAULT 0;');
    }
    if (!metaColNames.has('prep_time_minutes')) {
      db.exec('ALTER TABLE business_meta ADD COLUMN prep_time_minutes INTEGER NOT NULL DEFAULT 25;');
    }
    if (!metaColNames.has('pickup_instructions')) {
      db.exec("ALTER TABLE business_meta ADD COLUMN pickup_instructions TEXT NOT NULL DEFAULT '';");
    }
    if (!metaColNames.has('delivery_mode')) {
      db.exec("ALTER TABLE business_meta ADD COLUMN delivery_mode TEXT NOT NULL DEFAULT 'shop_pickup';");
    }
    if (!metaColNames.has('third_party_provider')) {
      db.exec('ALTER TABLE business_meta ADD COLUMN third_party_provider TEXT NULL;');
    }

    // Idempotently migrate products columns for hyperlocal inventory & pricing
    const prodCols = db.prepare('PRAGMA table_info(products)').all() as { name: string }[];
    const prodColNames = new Set(prodCols.map((c) => c.name));
    if (!prodColNames.has('brand')) {
      db.exec("ALTER TABLE products ADD COLUMN brand TEXT NOT NULL DEFAULT '';");
    }
    if (!prodColNames.has('unit')) {
      db.exec("ALTER TABLE products ADD COLUMN unit TEXT NOT NULL DEFAULT '';");
    }
    if (!prodColNames.has('price_amount')) {
      db.exec('ALTER TABLE products ADD COLUMN price_amount REAL NULL;');
    }
    if (!prodColNames.has('stock_qty')) {
      db.exec('ALTER TABLE products ADD COLUMN stock_qty INTEGER NOT NULL DEFAULT 10;');
    }
    if (!prodColNames.has('sku')) {
      db.exec("ALTER TABLE products ADD COLUMN sku TEXT NOT NULL DEFAULT '';");
    }
    if (!prodColNames.has('auto_unavailable')) {
      db.exec('ALTER TABLE products ADD COLUMN auto_unavailable INTEGER NOT NULL DEFAULT 0;');
    }

    // Backfill numeric price_amount for existing products when missing
    const unparsedProducts = db
      .prepare('SELECT id, price, availability, stock_qty FROM products WHERE price_amount IS NULL')
      .all() as { id: string; price: string; availability: string; stock_qty: number }[];
    if (unparsedProducts.length > 0) {
      const updateProdAmt = db.prepare(
        'UPDATE products SET price_amount = ?, auto_unavailable = ? WHERE id = ?'
      );
      for (const pr of unparsedProducts) {
        const parsed = parseNumericPrice(pr.price);
        const autoUnavail = pr.availability === 'Out of stock' || Number(pr.stock_qty ?? 0) <= 0 ? 1 : 0;
        updateProdAmt.run(parsed, autoUnavail, pr.id);
      }
    }

    // Hyperlocal shopping & delivery tables
    db.exec(`
      CREATE TABLE IF NOT EXISTS customer_addresses (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        label TEXT NOT NULL DEFAULT 'Home',
        recipient_name TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL DEFAULT '',
        address_line TEXT NOT NULL,
        area TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL,
        district TEXT NOT NULL DEFAULT '',
        state TEXT NOT NULL DEFAULT '',
        pin_code TEXT NOT NULL,
        landmark TEXT NOT NULL DEFAULT '',
        latitude REAL NULL,
        longitude REAL NULL,
        is_default INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS cart_items (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        shop_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (user_id, shop_id, product_id)
      );

      CREATE TABLE IF NOT EXISTS orders (
        id TEXT PRIMARY KEY,
        order_number TEXT NOT NULL UNIQUE,
        customer_id TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        customer_email TEXT NOT NULL DEFAULT '',
        customer_phone TEXT NOT NULL DEFAULT '',
        shop_id TEXT NOT NULL,
        shop_name TEXT NOT NULL,
        shop_phone TEXT NOT NULL DEFAULT '',
        shop_city TEXT NOT NULL DEFAULT '',
        shop_area TEXT NOT NULL DEFAULT '',
        shop_address TEXT NOT NULL DEFAULT '',
        fulfillment_type TEXT NOT NULL CHECK (fulfillment_type IN ('delivery', 'pickup')),
        payment_method TEXT NOT NULL CHECK (payment_method IN ('cod', 'pay_at_pickup', 'upi_reference')),
        payment_reference TEXT NOT NULL DEFAULT '',
        delivery_slot TEXT NOT NULL DEFAULT 'ASAP',
        delivery_address_id TEXT NULL,
        delivery_address_snapshot_json TEXT NOT NULL DEFAULT '',
        pickup_instructions TEXT NOT NULL DEFAULT '',
        subtotal_amount REAL NOT NULL DEFAULT 0,
        delivery_fee_amount REAL NOT NULL DEFAULT 0,
        total_amount REAL NOT NULL DEFAULT 0,
        estimated_minutes INTEGER NOT NULL DEFAULT 30,
        distance_km REAL NULL,
        status TEXT NOT NULL DEFAULT 'Pending',
        rejection_reason TEXT NOT NULL DEFAULT '',
        cancellation_reason TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        idempotency_key TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS order_items (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        product_id TEXT NOT NULL,
        product_name TEXT NOT NULL,
        brand TEXT NOT NULL DEFAULT '',
        unit TEXT NOT NULL DEFAULT '',
        image_url TEXT NOT NULL DEFAULT '',
        unit_price REAL NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0),
        line_total REAL NOT NULL
      );

      CREATE TABLE IF NOT EXISTS order_status_history (
        id TEXT PRIMARY KEY,
        order_id TEXT NOT NULL,
        status TEXT NOT NULL,
        note TEXT NOT NULL DEFAULT '',
        actor_role TEXT NOT NULL DEFAULT 'system',
        actor_name TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS search_history (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        query_text TEXT NOT NULL,
        category_name TEXT NOT NULL DEFAULT '',
        city TEXT NOT NULL DEFAULT '',
        area TEXT NOT NULL DEFAULT '',
        pin_code TEXT NOT NULL DEFAULT '',
        results_count INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_customer_addresses_user ON customer_addresses(user_id);
      CREATE INDEX IF NOT EXISTS idx_cart_items_user ON cart_items(user_id);
      CREATE INDEX IF NOT EXISTS idx_orders_customer ON orders(customer_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_orders_shop ON orders(shop_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_orders_idempotency ON orders(customer_id, idempotency_key);
      CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);
      CREATE INDEX IF NOT EXISTS idx_order_history_order ON order_status_history(order_id, created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_search_history_user ON search_history(user_id, created_at DESC);
    `);

    // Idempotently migrate ownership_claims columns & CHECK constraint
    const claimCols = db.prepare('PRAGMA table_info(ownership_claims)').all() as { name: string }[];
    const claimColNames = new Set(claimCols.map((c) => c.name));
    if (!claimColNames.has('shop_city')) {
      db.exec("ALTER TABLE ownership_claims ADD COLUMN shop_city TEXT NOT NULL DEFAULT '';");
    }
    if (!claimColNames.has('shop_data_source')) {
      db.exec("ALTER TABLE ownership_claims ADD COLUMN shop_data_source TEXT NOT NULL DEFAULT '';");
    }
    if (!claimColNames.has('listing_status')) {
      db.exec("ALTER TABLE ownership_claims ADD COLUMN listing_status TEXT NOT NULL DEFAULT 'pending';");
    }
    if (!claimColNames.has('claimant_role')) {
      db.exec("ALTER TABLE ownership_claims ADD COLUMN claimant_role TEXT NOT NULL DEFAULT 'Owner';");
    }

    const claimSchemaRow = db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'ownership_claims'")
      .get() as { sql?: string } | undefined;
    if (claimSchemaRow?.sql && !claimSchemaRow.sql.includes("'Claim requested'")) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.exec(`
          CREATE TABLE ownership_claims_migrated (
            id TEXT PRIMARY KEY,
            shop_id TEXT NOT NULL,
            shop_name TEXT NOT NULL,
            shop_city TEXT NOT NULL DEFAULT '',
            shop_data_source TEXT NOT NULL DEFAULT '',
            listing_status TEXT NOT NULL DEFAULT 'pending',
            vendor_id TEXT NOT NULL,
            vendor_name TEXT NOT NULL,
            vendor_email TEXT NOT NULL,
            claimant_role TEXT NOT NULL DEFAULT 'Owner',
            contact_phone TEXT NOT NULL DEFAULT '',
            verification_method TEXT NOT NULL,
            registration_number TEXT NOT NULL DEFAULT '',
            document_url TEXT NOT NULL DEFAULT '',
            notes TEXT NOT NULL DEFAULT '',
            status TEXT NOT NULL DEFAULT 'Verification Pending'
              CHECK (status IN ('Claim requested', 'Verification Pending', 'Verified', 'Verification Rejected')),
            admin_note TEXT NOT NULL DEFAULT '',
            reviewed_by TEXT NULL,
            reviewed_at TEXT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          );
          INSERT INTO ownership_claims_migrated (
            id, shop_id, shop_name, shop_city, shop_data_source, listing_status,
            vendor_id, vendor_name, vendor_email, claimant_role, contact_phone,
            verification_method, registration_number, document_url, notes, status,
            admin_note, reviewed_by, reviewed_at, created_at, updated_at
          ) SELECT
            id, shop_id, shop_name, shop_city, shop_data_source, listing_status,
            vendor_id, vendor_name, vendor_email, claimant_role, contact_phone,
            verification_method, registration_number, document_url, notes, status,
            admin_note, reviewed_by, reviewed_at, created_at, updated_at
          FROM ownership_claims;
          DROP TABLE ownership_claims;
          ALTER TABLE ownership_claims_migrated RENAME TO ownership_claims;
          CREATE INDEX IF NOT EXISTS idx_claims_shop ON ownership_claims(shop_id);
          CREATE INDEX IF NOT EXISTS idx_claims_vendor ON ownership_claims(vendor_id);
          CREATE INDEX IF NOT EXISTS idx_claims_status ON ownership_claims(status);
        `);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }

    // Master platform enhancements tables & column migrations (additive & idempotent)
    db.exec(`
      CREATE TABLE IF NOT EXISTS password_reset_tokens (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        email TEXT NOT NULL,
        token_hash TEXT NOT NULL,
        expires_at TEXT NOT NULL,
        used_at TEXT NULL,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS verification_history (
        id TEXT PRIMARY KEY,
        shop_id TEXT NOT NULL,
        claim_id TEXT NULL,
        previous_status TEXT NOT NULL DEFAULT '',
        new_status TEXT NOT NULL,
        actor_id TEXT NULL,
        actor_email TEXT NOT NULL DEFAULT '',
        actor_role TEXT NOT NULL DEFAULT 'system',
        note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS favorite_offers (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        offer_id TEXT NOT NULL,
        created_at TEXT NOT NULL,
        UNIQUE (user_id, offer_id)
      );

      CREATE INDEX IF NOT EXISTS idx_reset_tokens_email ON password_reset_tokens(email, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_verif_history_shop ON verification_history(shop_id, created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_fav_offers_user ON favorite_offers(user_id);
    `);

    const offerCols = db.prepare('PRAGMA table_info(offers)').all() as { name: string }[];
    const offerColNames = new Set(offerCols.map((c) => c.name));
    if (!offerColNames.has('image_url')) db.exec("ALTER TABLE offers ADD COLUMN image_url TEXT NOT NULL DEFAULT '';");
    if (!offerColNames.has('original_price')) db.exec('ALTER TABLE offers ADD COLUMN original_price REAL NULL;');
    if (!offerColNames.has('discounted_price')) db.exec('ALTER TABLE offers ADD COLUMN discounted_price REAL NULL;');
    if (!offerColNames.has('start_date')) db.exec("ALTER TABLE offers ADD COLUMN start_date TEXT NOT NULL DEFAULT '';");
    if (!offerColNames.has('offer_category')) db.exec("ALTER TABLE offers ADD COLUMN offer_category TEXT NOT NULL DEFAULT '';");

    const enqSchemaRow = db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'customer_enquiries'")
      .get() as { sql?: string } | undefined;
    if (enqSchemaRow?.sql && !enqSchemaRow.sql.includes("'Responded'")) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.exec(`
          CREATE TABLE customer_enquiries_migrated (
            id TEXT PRIMARY KEY,
            shop_id TEXT NOT NULL,
            shop_name TEXT NOT NULL,
            customer_id TEXT NULL,
            customer_name TEXT NOT NULL,
            customer_contact TEXT NOT NULL,
            product_id TEXT NULL,
            product_name TEXT NOT NULL DEFAULT '',
            topic TEXT NOT NULL,
            message TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Pending', 'Responded', 'Closed')),
            reply_message TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            replied_at TEXT NULL,
            closed_at TEXT NULL
          );
          INSERT INTO customer_enquiries_migrated (
            id, shop_id, shop_name, customer_id, customer_name, customer_contact,
            product_id, product_name, topic, message, status, reply_message, created_at, replied_at, closed_at
          ) SELECT
            id, shop_id, shop_name, customer_id, customer_name, customer_contact,
            NULL, '', topic, message,
            CASE WHEN status = 'Replied' THEN 'Responded' ELSE status END,
            reply_message, created_at, replied_at, NULL
          FROM customer_enquiries;
          DROP TABLE customer_enquiries;
          ALTER TABLE customer_enquiries_migrated RENAME TO customer_enquiries;
          CREATE INDEX IF NOT EXISTS idx_enquiries_shop ON customer_enquiries(shop_id);
        `);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    } else {
      const enqCols = db.prepare('PRAGMA table_info(customer_enquiries)').all() as { name: string }[];
      const enqColNames = new Set(enqCols.map((c) => c.name));
      if (!enqColNames.has('product_id')) db.exec('ALTER TABLE customer_enquiries ADD COLUMN product_id TEXT NULL;');
      if (!enqColNames.has('product_name')) db.exec("ALTER TABLE customer_enquiries ADD COLUMN product_name TEXT NOT NULL DEFAULT '';");
      if (!enqColNames.has('closed_at')) db.exec('ALTER TABLE customer_enquiries ADD COLUMN closed_at TEXT NULL;');
    }

    const revCols = db.prepare('PRAGMA table_info(reviews)').all() as { name: string }[];
    const revColNames = new Set(revCols.map((c) => c.name));
    if (!revColNames.has('verified_purchase')) {
      db.exec('ALTER TABLE reviews ADD COLUMN verified_purchase INTEGER NOT NULL DEFAULT 0;');
    }

    const repCols = db.prepare('PRAGMA table_info(reports)').all() as { name: string }[];
    const repColNames = new Set(repCols.map((c) => c.name));
    if (!repColNames.has('target_type')) db.exec("ALTER TABLE reports ADD COLUMN target_type TEXT NOT NULL DEFAULT 'shop';");
    if (!repColNames.has('review_id')) db.exec('ALTER TABLE reports ADD COLUMN review_id TEXT NULL;');
    if (!repColNames.has('promotion_id')) db.exec('ALTER TABLE reports ADD COLUMN promotion_id TEXT NULL;');

    const promoCols = db.prepare('PRAGMA table_info(promotional_posts)').all() as { name: string }[];
    const promoColNames = new Set(promoCols.map((c) => c.name));
    if (!promoColNames.has('linked_product_id')) db.exec("ALTER TABLE promotional_posts ADD COLUMN linked_product_id TEXT NOT NULL DEFAULT '';");
    if (!promoColNames.has('linked_product_name')) db.exec("ALTER TABLE promotional_posts ADD COLUMN linked_product_name TEXT NOT NULL DEFAULT '';");
    if (!promoColNames.has('copyright_confirmed')) db.exec('ALTER TABLE promotional_posts ADD COLUMN copyright_confirmed INTEGER NOT NULL DEFAULT 0;');

    const evtSchemaRow = db
      .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'user_events'")
      .get() as { sql?: string } | undefined;
    if (evtSchemaRow?.sql && !evtSchemaRow.sql.includes("'offer_impression'")) {
      db.exec('BEGIN IMMEDIATE;');
      try {
        db.exec(`
          CREATE TABLE user_events_migrated (
            id TEXT PRIMARY KEY,
            event_type TEXT NOT NULL CHECK (
              event_type IN (
                'business_view', 'product_view', 'search',
                'promotion_view', 'promotion_click',
                'offer_impression', 'offer_click',
                'enquiry', 'favorite_add'
              )
            ),
            shop_id TEXT NULL,
            product_id TEXT NULL,
            promotion_id TEXT NULL,
            category_name TEXT NOT NULL DEFAULT '',
            city TEXT NOT NULL DEFAULT '',
            area TEXT NOT NULL DEFAULT '',
            pin_code TEXT NOT NULL DEFAULT '',
            search_query TEXT NOT NULL DEFAULT '',
            actor_role TEXT NOT NULL DEFAULT 'anonymous',
            created_at TEXT NOT NULL
          );
          INSERT INTO user_events_migrated SELECT * FROM user_events;
          DROP TABLE user_events;
          ALTER TABLE user_events_migrated RENAME TO user_events;
          CREATE INDEX IF NOT EXISTS idx_user_events_type ON user_events(event_type);
          CREATE INDEX IF NOT EXISTS idx_user_events_shop ON user_events(shop_id);
          CREATE INDEX IF NOT EXISTS idx_user_events_category ON user_events(category_name);
          CREATE INDEX IF NOT EXISTS idx_user_events_city_area ON user_events(city, area);
          CREATE INDEX IF NOT EXISTS idx_user_events_created ON user_events(created_at DESC);
        `);
        db.exec('COMMIT;');
      } catch (err) {
        db.exec('ROLLBACK;');
        throw err;
      }
    }

    if (this.mode === 'sqlite') {
      const countRow = db.prepare('SELECT COUNT(*) AS count FROM shop_categories').get() as { count: number };
      if (countRow.count === 0) {
        const insertCat = db.prepare(
          'INSERT OR IGNORE INTO shop_categories (id, name, slug, icon, description, created_at) VALUES (?, ?, ?, ?, ?, ?)'
        );
        const now = new Date().toISOString();
        for (const cat of DEFAULT_CATEGORIES) {
          insertCat.run(cat.id, cat.name, cat.slug, cat.icon, cat.description, now);
        }
      }
    }
  }

  private invalidateFacetsCache(): void {
    this.adminFacetsCache = null;
    this.duplicateClustersCache = null;
  }

  private async fetchAllActiveSupabaseRows(selectColumns: string): Promise<any[]> {
    if (!this.supabase) return [];
    const results: any[] = [];
    const batchSize = 1000;
    for (let offset = 0; offset < 50000; offset += batchSize) {
      const { data, error } = await this.supabase
        .from('businesses')
        .select(selectColumns)
        .eq('status', 'active')
        .range(offset, offset + batchSize - 1);
      if (error || !data || data.length === 0) break;
      results.push(...data);
      if (data.length < batchSize) break;
    }
    return results;
  }

  // ---------------- CATEGORIES (public.categories in Supabase) ----------------

  async listCategories(): Promise<ShopCategoryRecord[]> {
    if (this.mode === 'supabase' && this.supabase) {
      const { data: cats, error } = await this.supabase
        .from('categories')
        .select('id, name, created_at')
        .order('name', { ascending: true });
      if (error) {
        console.error('Supabase listCategories error:', error);
        throw new Error('Failed to load categories', { cause: error });
      }

      const activeBusinesses = await this.fetchAllActiveSupabaseRows('category, status');

      const existingLowerNames = new Set(
        (cats || []).map((c: any) => String(c.name || '').trim().toLowerCase())
      );
      const mergedCatRows = [
        ...(cats || []).map((c: any) => ({
          id: String(c.id),
          name: String(c.name || 'Other'),
          createdAt: c.created_at || new Date().toISOString(),
        })),
        ...EXTENDED_CATEGORIES.filter((ext) => !existingLowerNames.has(ext.name.toLowerCase())).map(
          (ext) => ({
            id: ext.id,
            name: ext.name,
            createdAt: new Date().toISOString(),
          })
        ),
      ];

      const coreCatList = mergedCatRows
        .map((c) => ({ name: c.name.trim() }))
        .filter((c) => c.name && c.name.toLowerCase() !== 'other');

      const countMap = new Map<string, number>();
      let otherCount = 0;
      for (const b of activeBusinesses) {
        if (normalizeShopStatus(b.status) !== 'active') continue;
        const matchedName = resolveCoreCategoryName(b.category, coreCatList);
        if (matchedName) {
          const key = matchedName.toLowerCase();
          countMap.set(key, (countMap.get(key) || 0) + 1);
        } else {
          otherCount += 1;
        }
      }

      const mapped = mergedCatRows.map((c) => {
        const name = c.name;
        const key = name.trim().toLowerCase();
        return {
          id: c.id,
          name,
          slug: slugifySimple(name),
          icon: categoryIconForName(name),
          description: categoryDescriptionForName(name),
          shopCount: key === 'other' ? otherCount : countMap.get(key) || 0,
          createdAt: c.createdAt,
        };
      });

      return mapped.sort((a, b) => {
        const aOther = a.name.trim().toLowerCase() === 'other';
        const bOther = b.name.trim().toLowerCase() === 'other';
        if (aOther !== bOther) return aOther ? 1 : -1;
        return a.name.localeCompare(b.name);
      });
    }

    const db = this.sqlite;
    const rows = db
      .prepare(
        `SELECT c.id, c.name, c.slug, c.icon, c.description, c.created_at,
                COUNT(CASE WHEN s.status = 'active' THEN 1 END) AS shop_count
         FROM shop_categories c
         LEFT JOIN shops s ON s.category_id = c.id
         GROUP BY c.id
         ORDER BY c.name ASC`
      )
      .all() as any[];

    const coreIds = rows
      .filter((r) => String(r.name || '').trim().toLowerCase() !== 'other')
      .map((r) => r.id);
    const unmatchedCountRow =
      coreIds.length > 0
        ? (db
            .prepare(
              `SELECT COUNT(*) AS cnt FROM shops WHERE status = 'active' AND (category_id IS NULL OR category_id = '' OR category_id NOT IN (${coreIds
                .map(() => '?')
                .join(',')}))`
            )
            .get(...coreIds) as { cnt: number })
        : { cnt: 0 };

    return rows
      .map((r) => {
        const isOther = String(r.name || '').trim().toLowerCase() === 'other';
        return {
          id: r.id,
          name: r.name,
          slug: r.slug,
          icon: r.icon,
          description: r.description,
          shopCount: isOther ? Number(unmatchedCountRow?.cnt || 0) : Number(r.shop_count || 0),
          createdAt: r.created_at,
        };
      })
      .sort((a, b) => {
        const aOther = a.name.trim().toLowerCase() === 'other';
        const bOther = b.name.trim().toLowerCase() === 'other';
        if (aOther !== bOther) return aOther ? 1 : -1;
        return a.name.localeCompare(b.name);
      });
  }

  async getCategoryById(idOrName: string): Promise<ShopCategoryRecord | null> {
    const trimmed = (idOrName || '').trim();
    if (!trimmed) return null;

    if (this.mode === 'supabase' && this.supabase) {
      let data: any = null;
      if (/^\d+$/.test(trimmed)) {
        const res = await this.supabase
          .from('categories')
          .select('id, name, created_at')
          .eq('id', Number(trimmed))
          .maybeSingle();
        data = res.data;
      }
      if (!data) {
        const res = await this.supabase
          .from('categories')
          .select('id, name, created_at')
          .ilike('name', trimmed)
          .maybeSingle();
        data = res.data;
      }
      if (!data) {
        const ext = EXTENDED_CATEGORIES.find(
          (c) => c.id === trimmed || c.name.toLowerCase() === trimmed.toLowerCase()
        );
        if (ext) {
          return {
            id: ext.id,
            name: ext.name,
            slug: slugifySimple(ext.name),
            icon: ext.icon,
            description: ext.description,
            createdAt: new Date().toISOString(),
          };
        }
        return null;
      }
      const name = String(data.name || 'Other');
      return {
        id: String(data.id),
        name,
        slug: slugifySimple(name),
        icon: categoryIconForName(name),
        description: categoryDescriptionForName(name),
        createdAt: data.created_at || new Date().toISOString(),
      };
    }

    const row = this.sqlite
      .prepare(
        'SELECT id, name, slug, icon, description, created_at FROM shop_categories WHERE id = ? OR LOWER(name) = LOWER(?)'
      )
      .get(trimmed, trimmed) as any;
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      slug: row.slug,
      icon: row.icon,
      description: row.description,
      createdAt: row.created_at,
    };
  }

  async createCategory(input: { name: string; icon?: string; description?: string }): Promise<ShopCategoryRecord> {
    const name = input.name.trim();

    if (this.mode === 'supabase' && this.supabase) {
      const existing = await this.getCategoryById(name);
      if (existing) {
        throw new Error('Category already exists');
      }
      const { data, error } = await this.supabase
        .from('categories')
        .insert({ name })
        .select('id, name, created_at')
        .single();
      if (error || !data) {
        console.error('Supabase createCategory error:', error);
        throw new Error('Could not create category', { cause: error });
      }
      this.invalidateFacetsCache();
      return {
        id: String(data.id),
        name: data.name,
        slug: slugifySimple(data.name),
        icon: categoryIconForName(data.name),
        description: categoryDescriptionForName(data.name),
        shopCount: 0,
        createdAt: data.created_at,
      };
    }

    const id = `cat-${crypto.randomBytes(5).toString('hex')}`;
    const slug = slugify(name);
    const icon = (input.icon || 'storefront').trim();
    const description = (input.description || '').trim();
    const now = new Date().toISOString();

    this.sqlite
      .prepare('INSERT INTO shop_categories (id, name, slug, icon, description, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, name, slug, icon, description, now);

    return { id, name, slug, icon, description, shopCount: 0, createdAt: now };
  }

  async updateCategory(
    id: string,
    input: { name: string; icon?: string; description?: string }
  ): Promise<ShopCategoryRecord | null> {
    const name = input.name.trim();

    if (this.mode === 'supabase' && this.supabase) {
      const existing = await this.getCategoryById(id);
      if (!existing) return null;
      const numericId = Number(existing.id);
      const { data, error } = await this.supabase
        .from('categories')
        .update({ name })
        .eq('id', Number.isFinite(numericId) ? numericId : existing.id)
        .select('id, name, created_at')
        .maybeSingle();
      if (error || !data) return null;
      if (existing.name !== name) {
        await this.supabase.from('businesses').update({ category: name }).ilike('category', existing.name);
      }
      this.invalidateFacetsCache();
      return {
        id: String(data.id),
        name: data.name,
        slug: slugifySimple(data.name),
        icon: categoryIconForName(data.name),
        description: categoryDescriptionForName(data.name),
        createdAt: data.created_at,
      };
    }

    const icon = (input.icon || 'storefront').trim();
    const description = (input.description || '').trim();
    const res = this.sqlite
      .prepare('UPDATE shop_categories SET name = ?, icon = ?, description = ? WHERE id = ?')
      .run(name, icon, description, id);
    if (res.changes === 0) return null;
    this.sqlite.prepare('UPDATE shops SET category_name = ? WHERE category_id = ?').run(name, id);
    return this.getCategoryById(id);
  }

  async deleteCategory(id: string): Promise<{ deleted: boolean; reason?: string }> {
    if (this.mode === 'supabase' && this.supabase) {
      const existing = await this.getCategoryById(id);
      if (!existing) return { deleted: false, reason: 'Category not found' };
      const { count } = await this.supabase
        .from('businesses')
        .select('id', { count: 'exact', head: true })
        .ilike('category', existing.name);
      if ((count || 0) > 0) {
        return { deleted: false, reason: 'Category is currently assigned to existing businesses' };
      }
      const numericId = Number(existing.id);
      const { error } = await this.supabase
        .from('categories')
        .delete()
        .eq('id', Number.isFinite(numericId) ? numericId : existing.id);
      if (error) return { deleted: false, reason: 'Failed to delete category' };
      this.invalidateFacetsCache();
      return { deleted: true };
    }

    const used = this.sqlite.prepare('SELECT COUNT(*) AS count FROM shops WHERE category_id = ?').get(id) as {
      count: number;
    };
    if (used.count > 0) {
      return { deleted: false, reason: 'Category is currently assigned to existing shops' };
    }
    const res = this.sqlite.prepare('DELETE FROM shop_categories WHERE id = ?').run(id);
    return { deleted: res.changes > 0 };
  }

  // ---------------- BUSINESSES / SHOPS (public.businesses in Supabase) ----------------

  private getBusinessMetaMap(businessIds?: string[]): Map<string, BusinessMetaRow> {
    const map = new Map<string, BusinessMetaRow>();
    const rows = (
      businessIds && businessIds.length > 0
        ? this.sqlite
            .prepare(
              `SELECT * FROM business_meta WHERE business_id IN (${businessIds.map(() => '?').join(',')})`
            )
            .all(...businessIds)
        : this.sqlite.prepare('SELECT * FROM business_meta').all()
    ) as unknown as BusinessMetaRow[];
    for (const r of rows) {
      map.set(r.business_id, r);
    }
    return map;
  }

  private getPendingClaimShopIds(businessIds?: string[]): Set<string> {
    const rows = (
      businessIds && businessIds.length > 0
        ? this.sqlite
            .prepare(
              `SELECT DISTINCT shop_id FROM ownership_claims WHERE status = 'Verification Pending' AND shop_id IN (${businessIds
                .map(() => '?')
                .join(',')})`
            )
            .all(...businessIds)
        : this.sqlite
            .prepare("SELECT DISTINCT shop_id FROM ownership_claims WHERE status = 'Verification Pending'")
            .all()
    ) as { shop_id: string }[];
    return new Set(rows.map((r) => String(r.shop_id)));
  }

  private getSqliteProductsAndOffersByShopIds(businessIds?: string[]): {
    productsByShop: Map<string, ProductRecord[]>;
    offersByShop: Map<string, OfferRecord[]>;
  } {
    const productsByShop = new Map<string, ProductRecord[]>();
    const offersByShop = new Map<string, OfferRecord[]>();

    const prodRows = businessIds && businessIds.length > 0
      ? (this.sqlite
          .prepare(
            `SELECT * FROM products WHERE shop_id IN (${businessIds.map(() => '?').join(',')}) ORDER BY created_at DESC`
          )
          .all(...businessIds) as any[])
      : (this.sqlite.prepare('SELECT * FROM products ORDER BY created_at DESC').all() as any[]);

    for (const p of prodRows) {
      const list = productsByShop.get(p.shop_id) || [];
      const stockQty = Number(p.stock_qty ?? 10);
      const priceAmount =
        p.price_amount !== null && p.price_amount !== undefined
          ? Number(p.price_amount)
          : parseNumericPrice(p.price);
      const autoUnavailable = Boolean(p.auto_unavailable) || (stockQty <= 0 && p.availability !== 'Enquiry only');
      list.push({
        id: p.id,
        shopId: p.shop_id,
        name: p.name,
        description: p.description || '',
        category: p.category || 'General',
        brand: p.brand || '',
        unit: p.unit || '',
        price: p.price,
        priceAmount,
        stockQty,
        sku: p.sku || '',
        autoUnavailable,
        availability: stockQty <= 0 && p.availability !== 'Enquiry only' ? 'Out of stock' : p.availability,
        imageUrl: p.image_url || '',
        views: Number(p.views || 0),
        createdAt: p.created_at,
      });
      productsByShop.set(p.shop_id, list);
    }

    const offerRows = businessIds && businessIds.length > 0
      ? (this.sqlite
          .prepare(
            `SELECT * FROM offers WHERE shop_id IN (${businessIds.map(() => '?').join(',')}) ORDER BY created_at DESC`
          )
          .all(...businessIds) as any[])
      : (this.sqlite.prepare('SELECT * FROM offers ORDER BY created_at DESC').all() as any[]);

    const todayStr = new Date().toISOString().slice(0, 10);
    for (const o of offerRows) {
      const list = offersByShop.get(o.shop_id) || [];
      const isExpired = Boolean(o.valid_until_date && String(o.valid_until_date).slice(0, 10) < todayStr);
      list.push({
        id: o.id,
        shopId: o.shop_id,
        title: o.title,
        description: o.description || '',
        code: o.code,
        badgeText: o.badge_text || 'Special Offer',
        imageUrl: o.image_url || '',
        originalPrice: o.original_price !== null && o.original_price !== undefined ? Number(o.original_price) : null,
        discountedPrice: o.discounted_price !== null && o.discounted_price !== undefined ? Number(o.discounted_price) : null,
        startDate: o.start_date || '',
        validUntilDate: o.valid_until_date,
        offerCategory: o.offer_category || '',
        status: isExpired && o.status === 'Active' ? 'Expired' : o.status,
        isExpired,
        createdAt: o.created_at,
      });
      offersByShop.set(o.shop_id, list);
    }

    return { productsByShop, offersByShop };
  }

  private getPublishedReviewAggregatesMap(businessIds?: string[]): Map<string, { avg: number; count: number }> {
    const map = new Map<string, { avg: number; count: number }>();
    const rows = (
      businessIds && businessIds.length > 0
        ? this.sqlite
            .prepare(
              `SELECT shop_id, AVG(rating) AS avg_rating, COUNT(*) AS cnt
               FROM reviews
               WHERE status = 'Published' AND shop_id IN (${businessIds.map(() => '?').join(',')})
               GROUP BY shop_id`
            )
            .all(...businessIds)
        : this.sqlite
            .prepare(
              `SELECT shop_id, AVG(rating) AS avg_rating, COUNT(*) AS cnt
               FROM reviews
               WHERE status = 'Published'
               GROUP BY shop_id`
            )
            .all()
    ) as { shop_id: string; avg_rating: number; cnt: number }[];
    for (const r of rows) {
      map.set(String(r.shop_id), {
        avg: Number(Number(r.avg_rating || 0).toFixed(1)),
        count: Number(r.cnt || 0),
      });
    }
    return map;
  }

  private upsertBusinessMeta(
    businessId: string,
    patch: Partial<{
      ownerId: string | null;
      ownerName: string;
      ownerEmail: string;
      email: string;
      shortDescription: string;
      isOpenNow: boolean;
      featured: boolean;
      googleMapsUrl: string;
      extraImages: ShopImageRecord[];
      originalSnapshot: OriginalBusinessSnapshot | null;
      needsInvestigation: boolean;
      investigationNote: string;
      investigatedAt: string;
      approvalStatus: VendorApprovalStatus | string;
      profileCompletion: number;
      flagReason: string;
      gstNumber: string;
      logoUrl: string;
      openingTime: string;
      closingTime: string;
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
    }>
  ): void {
    const existing = this.sqlite
      .prepare('SELECT * FROM business_meta WHERE business_id = ?')
      .get(businessId) as unknown as BusinessMetaRow | undefined;

    const now = new Date().toISOString();
    const ownerId = patch.ownerId !== undefined ? patch.ownerId : existing?.owner_id ?? null;
    const ownerName = patch.ownerName !== undefined ? patch.ownerName : existing?.owner_name ?? '';
    const ownerEmail = patch.ownerEmail !== undefined ? patch.ownerEmail : existing?.owner_email ?? '';
    const email = patch.email !== undefined ? patch.email : existing?.email ?? '';
    const shortDescription =
      patch.shortDescription !== undefined ? patch.shortDescription : existing?.short_description ?? '';
    const isOpenNow =
      patch.isOpenNow !== undefined ? (patch.isOpenNow ? 1 : 0) : existing?.is_open_now ?? 1;
    const featured =
      patch.featured !== undefined ? (patch.featured ? 1 : 0) : existing?.featured ?? 0;
    const googleMapsUrl =
      patch.googleMapsUrl !== undefined ? patch.googleMapsUrl : existing?.google_maps_url ?? '';
    const extraImagesJson =
      patch.extraImages !== undefined
        ? JSON.stringify(patch.extraImages)
        : existing?.extra_images_json ?? '[]';
    // Never overwrite an already captured original snapshot
    const originalSnapshotJson =
      existing?.original_snapshot_json && existing.original_snapshot_json.trim()
        ? existing.original_snapshot_json
        : patch.originalSnapshot
        ? JSON.stringify(patch.originalSnapshot)
        : '';
    const needsInvestigation =
      patch.needsInvestigation !== undefined
        ? patch.needsInvestigation
          ? 1
          : 0
        : existing?.needs_investigation ?? 0;
    const investigationNote =
      patch.investigationNote !== undefined
        ? patch.investigationNote
        : existing?.investigation_note ?? '';
    const investigatedAt =
      patch.investigatedAt !== undefined ? patch.investigatedAt : existing?.investigated_at ?? '';

    const approvalStatus =
      patch.approvalStatus !== undefined ? String(patch.approvalStatus) : existing?.approval_status ?? '';
    const profileCompletion =
      patch.profileCompletion !== undefined
        ? Number(patch.profileCompletion)
        : Number(existing?.profile_completion ?? 0);
    const flagReason = patch.flagReason !== undefined ? patch.flagReason : existing?.flag_reason ?? '';
    const gstNumber = patch.gstNumber !== undefined ? patch.gstNumber : existing?.gst_number ?? '';
    const logoUrl = patch.logoUrl !== undefined ? patch.logoUrl : existing?.logo_url ?? '';
    const openingTime = patch.openingTime !== undefined ? patch.openingTime : existing?.opening_time ?? '';
    const closingTime = patch.closingTime !== undefined ? patch.closingTime : existing?.closing_time ?? '';
    const deliveryEnabled =
      patch.deliveryEnabled !== undefined
        ? patch.deliveryEnabled
          ? 1
          : 0
        : existing?.delivery_enabled ?? 0;
    const pickupEnabled =
      patch.pickupEnabled !== undefined
        ? patch.pickupEnabled
          ? 1
          : 0
        : existing?.pickup_enabled ?? 1;
    const deliveryAvailable =
      patch.deliveryAvailable !== undefined
        ? patch.deliveryAvailable
          ? 1
          : 0
        : existing?.delivery_available ?? 1;
    const deliveryRadiusKm =
      patch.deliveryRadiusKm !== undefined
        ? Number(patch.deliveryRadiusKm)
        : Number(existing?.delivery_radius_km ?? 5);
    const deliveryFee =
      patch.deliveryFee !== undefined ? Number(patch.deliveryFee) : Number(existing?.delivery_fee ?? 0);
    const minOrderAmount =
      patch.minOrderAmount !== undefined
        ? Number(patch.minOrderAmount)
        : Number(existing?.min_order_amount ?? 0);
    const prepTimeMinutes =
      patch.prepTimeMinutes !== undefined
        ? Number(patch.prepTimeMinutes)
        : Number(existing?.prep_time_minutes ?? 25);
    const pickupInstructions =
      patch.pickupInstructions !== undefined
        ? patch.pickupInstructions
        : existing?.pickup_instructions ?? '';
    const deliveryMode =
      patch.deliveryMode !== undefined
        ? patch.deliveryMode
        : existing?.delivery_mode || (deliveryEnabled && pickupEnabled ? 'both' : deliveryEnabled ? 'vendor_delivery' : 'shop_pickup');
    const thirdPartyProvider =
      patch.thirdPartyProvider !== undefined
        ? patch.thirdPartyProvider
        : existing?.third_party_provider ?? null;

    this.sqlite
      .prepare(
        `INSERT INTO business_meta (
          business_id, owner_id, owner_name, owner_email, email, short_description,
          is_open_now, featured, google_maps_url, extra_images_json,
          original_snapshot_json, needs_investigation, investigation_note, investigated_at,
          approval_status, profile_completion, flag_reason, gst_number, logo_url,
          opening_time, closing_time, delivery_enabled, pickup_enabled, delivery_available,
          delivery_radius_km, delivery_fee, min_order_amount, prep_time_minutes,
          pickup_instructions, delivery_mode, third_party_provider, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(business_id) DO UPDATE SET
          owner_id = excluded.owner_id,
          owner_name = excluded.owner_name,
          owner_email = excluded.owner_email,
          email = excluded.email,
          short_description = excluded.short_description,
          is_open_now = excluded.is_open_now,
          featured = excluded.featured,
          google_maps_url = excluded.google_maps_url,
          extra_images_json = excluded.extra_images_json,
          original_snapshot_json = excluded.original_snapshot_json,
          needs_investigation = excluded.needs_investigation,
          investigation_note = excluded.investigation_note,
          investigated_at = excluded.investigated_at,
          approval_status = excluded.approval_status,
          profile_completion = excluded.profile_completion,
          flag_reason = excluded.flag_reason,
          gst_number = excluded.gst_number,
          logo_url = excluded.logo_url,
          opening_time = excluded.opening_time,
          closing_time = excluded.closing_time,
          delivery_enabled = excluded.delivery_enabled,
          pickup_enabled = excluded.pickup_enabled,
          delivery_available = excluded.delivery_available,
          delivery_radius_km = excluded.delivery_radius_km,
          delivery_fee = excluded.delivery_fee,
          min_order_amount = excluded.min_order_amount,
          prep_time_minutes = excluded.prep_time_minutes,
          pickup_instructions = excluded.pickup_instructions,
          delivery_mode = excluded.delivery_mode,
          third_party_provider = excluded.third_party_provider,
          updated_at = excluded.updated_at`
      )
      .run(
        businessId,
        ownerId,
        ownerName,
        ownerEmail,
        email,
        shortDescription,
        isOpenNow,
        featured,
        googleMapsUrl,
        extraImagesJson,
        originalSnapshotJson,
        needsInvestigation,
        investigationNote,
        investigatedAt,
        approvalStatus,
        profileCompletion,
        flagReason,
        gstNumber,
        logoUrl,
        openingTime,
        closingTime,
        deliveryEnabled,
        pickupEnabled,
        deliveryAvailable,
        deliveryRadiusKm,
        deliveryFee,
        minOrderAmount,
        prepTimeMinutes,
        pickupInstructions,
        deliveryMode,
        thirdPartyProvider,
        now
      );
  }

  private captureOriginalSnapshotIfMissing(shop: ShopRecord): void {
    const existing = this.sqlite
      .prepare('SELECT original_snapshot_json FROM business_meta WHERE business_id = ?')
      .get(shop.id) as { original_snapshot_json?: string } | undefined;
    if (existing?.original_snapshot_json && existing.original_snapshot_json.trim()) {
      return;
    }
    this.upsertBusinessMeta(shop.id, {
      originalSnapshot: buildOriginalSnapshotFromShop(shop),
    });
  }

  private getFlaggedInvestigationIds(): string[] {
    const rows = this.sqlite
      .prepare('SELECT business_id FROM business_meta WHERE needs_investigation = 1')
      .all() as { business_id: string }[];
    return rows.map((r) => String(r.business_id)).filter(Boolean);
  }

  private mapSupabaseBusinessRow(
    row: any,
    categoriesByLowerName: Map<string, { id: string; name: string }>,
    meta: BusinessMetaRow | undefined,
    products: ProductRecord[],
    offers: OfferRecord[],
    hasPendingClaim = false,
    promotions?: PromotionalPostRecord[]
  ): ShopRecord {
    const rawCatName = String(row.category || '').trim();
    const matchedCat = rawCatName ? categoriesByLowerName.get(rawCatName.toLowerCase()) : undefined;
    const categoryId = matchedCat ? matchedCat.id : rawCatName;
    const categoryName = matchedCat ? matchedCat.name : rawCatName;

    const images: ShopImageRecord[] = [];
    const primaryUrl = sanitizeImageUrl(row.image_url);
    if (primaryUrl) {
      images.push({
        id: `${row.id}-img-0`,
        shopId: row.id,
        imageUrl: primaryUrl,
        caption: row.name || '',
        isPrimary: true,
        sortOrder: 0,
      });
    }
    if (meta?.extra_images_json) {
      try {
        const extra = JSON.parse(meta.extra_images_json) as ShopImageRecord[];
        if (Array.isArray(extra)) {
          for (const img of extra) {
            const cleanUrl = sanitizeImageUrl(img.imageUrl);
            if (cleanUrl && !images.some((x) => x.imageUrl === cleanUrl)) {
              images.push({
                id: img.id || `${row.id}-img-${images.length}`,
                shopId: row.id,
                imageUrl: cleanUrl,
                caption: img.caption || '',
                isPrimary: images.length === 0 ? Boolean(img.isPrimary ?? true) : Boolean(img.isPrimary),
                sortOrder: images.length,
              });
            }
          }
        }
      } catch {
        // Ignore malformed extra images JSON
      }
    }

    const description = String(row.description || '').trim();
    const shortDescription = meta?.short_description || description.slice(0, 140);
    const ownerId = meta?.owner_id || null;
    const ownershipStatus = computeOwnershipStatus(row.verification_status, Boolean(ownerId), hasPendingClaim);

    const normalizedStatus = normalizeShopStatus(row.status);
    const latNum =
      row.latitude !== null && row.latitude !== undefined && Number.isFinite(Number(row.latitude))
        ? Number(row.latitude)
        : null;
    const lngNum =
      row.longitude !== null && row.longitude !== undefined && Number.isFinite(Number(row.longitude))
        ? Number(row.longitude)
        : null;
    const profileMetrics = computeVendorProfileMetrics({
      name: row.name,
      ownerName: meta?.owner_name || '',
      mobileNumber: row.phone || '',
      categoryId,
      addressLine: row.address || '',
      city: row.city || '',
      pinCode: row.pincode || '',
      latitude: latNum,
      longitude: lngNum,
      openingHours: row.opening_hours || '',
      openingTime: meta?.opening_time || '',
      closingTime: meta?.closing_time || '',
      description,
      imagesCount: images.length,
      logoUrl: meta?.logo_url || '',
      gstNumber: meta?.gst_number || '',
    });
    const ratingInfo = this.getPublishedReviewAggregatesMap([String(row.id)]).get(String(row.id));

    const baseShop: ShopRecord = {
      id: row.id,
      slug: row.id,
      name: row.name || '',
      categoryId,
      categoryName,
      ownerId,
      ownerName: meta?.owner_name || '',
      ownerEmail: meta?.owner_email || '',
      mobileNumber: row.phone || '',
      email: meta?.email || '',
      website: row.website || '',
      description,
      shortDescription,
      openingHours: row.opening_hours || '',
      openingTime: meta?.opening_time || '',
      closingTime: meta?.closing_time || '',
      isOpenNow: meta ? Boolean(meta.is_open_now) : true,
      status: normalizedStatus,
      approvalStatus: deriveDefaultApprovalStatus(normalizedStatus, meta),
      profileCompletion: profileMetrics.profileCompletion,
      missingMandatoryFields: profileMetrics.missingMandatoryFields,
      missingOptionalFields: profileMetrics.missingOptionalFields,
      flagReason: meta?.flag_reason || '',
      gstNumber: meta?.gst_number || '',
      logoUrl: meta?.logo_url || '',
      deliverySettings: buildDeliverySettingsFromMeta(meta),
      ratingAvg: ratingInfo?.avg || 0,
      ratingCount: ratingInfo?.count || 0,
      verificationStatus: row.verification_status || ownershipStatusToRawValue(ownershipStatus),
      ownershipStatus,
      dataSource: row.data_source || 'manual',
      osmId: row.osm_id || '',
      featured: meta ? Boolean(meta.featured) : false,
      createdAt: row.created_at || new Date().toISOString(),
      updatedAt: meta?.updated_at || row.created_at || new Date().toISOString(),
      location: {
        id: row.id,
        shopId: row.id,
        addressLine: row.address || '',
        state: row.state || '',
        district: row.district || '',
        city: row.city || '',
        area: row.area || '',
        pinCode: row.pincode || '',
        latitude: latNum,
        longitude: lngNum,
        googleMapsUrl: meta?.google_maps_url || '',
      },
      images,
      products,
      offers,
      ...(promotions ? { promotions } : {}),
    };

    const quality = evaluateBusinessDataQuality(baseShop, meta);
    return { ...baseShop, ...quality };
  }

  private mapSqliteShop(
    row: any,
    locRow: any,
    imagesRows: any[],
    productRows: any[],
    offerRows: any[],
    meta?: BusinessMetaRow,
    hasPendingClaim = false,
    promotions?: PromotionalPostRecord[]
  ): ShopRecord {
    const ownerId = row.owner_id || null;
    const ownershipStatus = computeOwnershipStatus(row.verification_status, Boolean(ownerId), hasPendingClaim);
    const normalizedStatus = normalizeShopStatus(row.status);
    const latNum =
      locRow && locRow.latitude !== null && locRow.latitude !== undefined
        ? Number(locRow.latitude)
        : null;
    const lngNum =
      locRow && locRow.longitude !== null && locRow.longitude !== undefined
        ? Number(locRow.longitude)
        : null;
    const profileMetrics = computeVendorProfileMetrics({
      name: row.name,
      ownerName: row.owner_name,
      mobileNumber: row.mobile_number,
      categoryId: row.category_id,
      addressLine: locRow?.address_line || '',
      city: locRow?.city || '',
      pinCode: locRow?.pin_code || '',
      latitude: latNum,
      longitude: lngNum,
      openingHours: row.opening_hours,
      openingTime: meta?.opening_time || '',
      closingTime: meta?.closing_time || '',
      description: row.description,
      imagesCount: imagesRows.length,
      logoUrl: meta?.logo_url || '',
      gstNumber: meta?.gst_number || '',
    });
    const ratingInfo = this.getPublishedReviewAggregatesMap([String(row.id)]).get(String(row.id));

    const baseShop: ShopRecord = {
      id: row.id,
      slug: row.slug,
      name: row.name,
      categoryId: row.category_id,
      categoryName: row.category_name,
      ownerId,
      ownerName: row.owner_name,
      ownerEmail: row.owner_email || '',
      mobileNumber: row.mobile_number,
      email: row.email || '',
      website: row.website || '',
      description: row.description,
      shortDescription: row.short_description || '',
      openingHours: row.opening_hours,
      openingTime: meta?.opening_time || '',
      closingTime: meta?.closing_time || '',
      isOpenNow: Boolean(row.is_open_now),
      status: normalizedStatus,
      approvalStatus: deriveDefaultApprovalStatus(normalizedStatus, meta),
      profileCompletion: profileMetrics.profileCompletion,
      missingMandatoryFields: profileMetrics.missingMandatoryFields,
      missingOptionalFields: profileMetrics.missingOptionalFields,
      flagReason: meta?.flag_reason || '',
      gstNumber: meta?.gst_number || '',
      logoUrl: meta?.logo_url || '',
      deliverySettings: buildDeliverySettingsFromMeta(meta),
      ratingAvg: ratingInfo?.avg || 0,
      ratingCount: ratingInfo?.count || 0,
      verificationStatus: row.verification_status || ownershipStatusToRawValue(ownershipStatus),
      ownershipStatus,
      dataSource: row.data_source || 'manual',
      osmId: row.osm_id || '',
      featured: Boolean(row.featured),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      location: locRow
        ? {
            id: locRow.id,
            shopId: locRow.shop_id,
            addressLine: locRow.address_line,
            state: locRow.state,
            district: locRow.district,
            city: locRow.city,
            area: locRow.area,
            pinCode: locRow.pin_code,
            latitude: latNum,
            longitude: lngNum,
            googleMapsUrl: locRow.google_maps_url || '',
          }
        : null,
      images: imagesRows.map((img) => ({
        id: img.id,
        shopId: img.shop_id,
        imageUrl: img.image_url,
        caption: img.caption || '',
        isPrimary: Boolean(img.is_primary),
        sortOrder: Number(img.sort_order || 0),
      })),
      products: productRows.map((p) => {
        const stockQty = Number(p.stock_qty ?? 10);
        const priceAmount =
          p.price_amount !== null && p.price_amount !== undefined
            ? Number(p.price_amount)
            : parseNumericPrice(p.price);
        const autoUnavailable =
          Boolean(p.auto_unavailable) || (stockQty <= 0 && p.availability !== 'Enquiry only');
        return {
          id: p.id,
          shopId: p.shop_id,
          name: p.name,
          description: p.description || '',
          category: p.category || 'General',
          brand: p.brand || '',
          unit: p.unit || '',
          price: p.price,
          priceAmount,
          stockQty,
          sku: p.sku || '',
          autoUnavailable,
          availability: stockQty <= 0 && p.availability !== 'Enquiry only' ? 'Out of stock' : p.availability,
          imageUrl: p.image_url || '',
          views: Number(p.views || 0),
          createdAt: p.created_at,
        };
      }),
      offers: offerRows.map((o) => {
        const todayStr = new Date().toISOString().slice(0, 10);
        const isExpired = Boolean(o.valid_until_date && String(o.valid_until_date).slice(0, 10) < todayStr);
        return {
          id: o.id,
          shopId: o.shop_id,
          title: o.title,
          description: o.description || '',
          code: o.code,
          badgeText: o.badge_text || 'Special Offer',
          imageUrl: o.image_url || '',
          originalPrice: o.original_price !== null && o.original_price !== undefined ? Number(o.original_price) : null,
          discountedPrice: o.discounted_price !== null && o.discounted_price !== undefined ? Number(o.discounted_price) : null,
          startDate: o.start_date || '',
          validUntilDate: o.valid_until_date,
          offerCategory: o.offer_category || '',
          status: isExpired && o.status === 'Active' ? 'Expired' : o.status,
          isExpired,
          createdAt: o.created_at,
        };
      }),
      ...(promotions ? { promotions } : {}),
    };

    const quality = evaluateBusinessDataQuality(baseShop, meta);
    return { ...baseShop, ...quality };
  }

  async listShopsPaginated(filters: {
    q?: string;
    categoryId?: string;
    category?: string;
    state?: string;
    district?: string;
    city?: string;
    area?: string;
    pinCode?: string;
    dataSource?: string;
    verificationStatus?: string;
    openNow?: boolean;
    hasOfferOnly?: boolean;
    featuredOnly?: boolean;
    status?: string;
    includeAllStatuses?: boolean;
    ownerId?: string;
    sortBy?: 'newest' | 'name' | 'offers' | 'featured';
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedShopsResult> {
    const page = Math.max(1, Math.floor(Number(filters.page) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(filters.pageSize) || 24)));
    const offset = (page - 1) * pageSize;

    if (this.mode === 'supabase' && this.supabase) {
      const { data: catRows } = await this.supabase.from('categories').select('id, name');
      const categoriesByLowerName = new Map<string, { id: string; name: string }>();
      const categoriesById = new Map<string, string>();
      for (const c of catRows || []) {
        const name = String(c.name || '');
        categoriesByLowerName.set(name.trim().toLowerCase(), { id: String(c.id), name });
        categoriesById.set(String(c.id), name);
      }
      for (const ext of EXTENDED_CATEGORIES) {
        const key = ext.name.trim().toLowerCase();
        if (!categoriesByLowerName.has(key)) {
          categoriesByLowerName.set(key, { id: ext.id, name: ext.name });
        }
        if (!categoriesById.has(ext.id)) {
          categoriesById.set(ext.id, ext.name);
        }
      }

      let idWhitelist: string[] | null = null;
      const intersectIds = (candidateIds: string[]) => {
        if (idWhitelist === null) {
          idWhitelist = candidateIds;
        } else {
          const set = new Set(candidateIds);
          idWhitelist = idWhitelist.filter((id) => set.has(id));
        }
      };

      if (filters.ownerId) {
        const ownedRows = this.sqlite
          .prepare('SELECT business_id FROM business_meta WHERE owner_id = ?')
          .all(filters.ownerId) as { business_id: string }[];
        intersectIds(ownedRows.map((r) => r.business_id));
      }
      if (filters.hasOfferOnly) {
        const offerRows = this.sqlite
          .prepare("SELECT DISTINCT shop_id FROM offers WHERE status = 'Active'")
          .all() as { shop_id: string }[];
        intersectIds(offerRows.map((r) => r.shop_id));
      }
      if (filters.featuredOnly) {
        const featRows = this.sqlite
          .prepare('SELECT business_id FROM business_meta WHERE featured = 1')
          .all() as { business_id: string }[];
        intersectIds(featRows.map((r) => r.business_id));
      }
      const normOwnerFilter = String(filters.verificationStatus || '').trim().toLowerCase();
      if (normOwnerFilter === 'verified' || normOwnerFilter === 'approved') {
        const ownedRows = this.sqlite
          .prepare("SELECT business_id FROM business_meta WHERE owner_id IS NOT NULL AND owner_id <> ''")
          .all() as { business_id: string }[];
        intersectIds(ownedRows.map((r) => r.business_id));
      }

      const resolvedWhitelist = idWhitelist as string[] | null;
      if (resolvedWhitelist !== null && resolvedWhitelist.length === 0) {
        return { businesses: [], total: 0, page, pageSize, totalPages: 1 };
      }

      let query = this.supabase.from('businesses').select('*', { count: 'exact' });

      if (resolvedWhitelist !== null) {
        query = query.in('id', resolvedWhitelist);
      }

      if (!filters.includeAllStatuses) {
        query = query.eq('status', 'active');
      } else if (filters.status && filters.status !== 'all') {
        const norm = filters.status.trim().toLowerCase();
        if (norm === 'suspended' || norm === 'inactive') {
          query = query.in('status', ['suspended', 'inactive']);
        } else {
          query = query.eq('status', norm);
        }
      }

      let resolvedCategoryName: string | null = null;
      if (filters.categoryId && filters.categoryId !== 'all') {
        resolvedCategoryName = categoriesById.get(filters.categoryId) || filters.categoryId;
      } else if (filters.category && filters.category !== 'all') {
        resolvedCategoryName = filters.category.trim();
      }
      if (resolvedCategoryName) {
        if (resolvedCategoryName === '__uncategorized__') {
          query = query.or('category.is.null,category.eq.');
        } else {
          const coreCatList = Array.from(categoriesByLowerName.values())
            .map((c) => ({ name: c.name.trim() }))
            .filter((c) => c.name && c.name.toLowerCase() !== 'other');

          const activeCatRows = await this.fetchAllActiveSupabaseRows('category');
          const distinctRaw = Array.from(
            new Set(
              activeCatRows
                .map((r: any) => String(r.category || '').trim())
                .filter(Boolean)
            )
          );

          const isOtherFilter = resolvedCategoryName.trim().toLowerCase() === 'other';
          const targetLower = resolvedCategoryName.trim().toLowerCase();
          const sanitizePostgrest = (v: string) => v.replace(/["(),]/g, '');

          if (isOtherFilter) {
            const matchedNonOtherRaw = distinctRaw
              .filter((raw) => resolveCoreCategoryName(raw, coreCatList) !== null)
              .map(sanitizePostgrest)
              .filter(Boolean);
            const excluded = Array.from(
              new Set([
                ...coreCatList.map((c) => sanitizePostgrest(c.name)).filter(Boolean),
                ...matchedNonOtherRaw,
              ])
            );
            if (excluded.length > 0) {
              const notClauses = excluded.map((n) => `category.not.ilike."${n}"`).join(',');
              query = query.or(`category.is.null,category.eq.,and(${notClauses})`);
            } else {
              query = query.ilike('category', 'Other');
            }
          } else {
            const matchedRawValues = distinctRaw
              .filter((raw) => {
                const resolved = resolveCoreCategoryName(raw, coreCatList);
                return (
                  (resolved && resolved.toLowerCase() === targetLower) ||
                  raw.toLowerCase() === targetLower
                );
              })
              .map(sanitizePostgrest)
              .filter(Boolean);
            const candidates = Array.from(
              new Set([sanitizePostgrest(resolvedCategoryName), ...matchedRawValues])
            ).filter(Boolean);
            if (candidates.length === 1) {
              query = query.ilike('category', candidates[0]);
            } else if (candidates.length > 1) {
              query = query.or(candidates.map((n) => `category.ilike."${n}"`).join(','));
            }
          }
        }
      }

      if (filters.state?.trim()) {
        query = query.ilike('state', `%${filters.state.trim()}%`);
      }
      if (filters.district?.trim()) {
        query = query.ilike('district', `%${filters.district.trim()}%`);
      }
      if (filters.city?.trim()) {
        query = query.ilike('city', `%${filters.city.trim()}%`);
      }
      if (filters.area?.trim()) {
        query = query.ilike('area', `%${filters.area.trim()}%`);
      }
      if (filters.pinCode?.trim()) {
        query = query.ilike('pincode', `%${filters.pinCode.trim()}%`);
      }
      if (filters.dataSource && filters.dataSource !== 'all') {
        const ds = filters.dataSource.trim();
        if (ds === '__osm__') {
          query = query.or('data_source.ilike.OpenStreetMap,data_source.ilike.osm');
        } else {
          query = query.ilike('data_source', ds);
        }
      }
      if (filters.verificationStatus && filters.verificationStatus !== 'all') {
        const vf = filters.verificationStatus.trim().toLowerCase();
        if (vf === 'verified' || vf === 'approved') {
          query = query.in('verification_status', ['verified', 'owner_verified', 'approved']);
        } else if (vf === 'verification_pending' || vf === 'verification pending') {
          const pendingClaimIds = [...this.getPendingClaimShopIds()].filter((id) =>
            /^[a-zA-Z0-9_-]{4,64}$/.test(id)
          );
          if (pendingClaimIds.length > 0) {
            query = query.or(
              `verification_status.ilike.verification_pending,id.in.(${pendingClaimIds.slice(0, 150).join(',')})`
            );
          } else {
            query = query.ilike('verification_status', 'verification_pending');
          }
        } else if (vf === 'verification_rejected' || vf === 'verification rejected') {
          query = query.ilike('verification_status', 'verification_rejected');
        } else if (vf === 'unclaimed') {
          query = query.or(
            'verification_status.is.null,verification_status.ilike.unclaimed,verification_status.ilike.pending'
          );
        } else {
          query = query.ilike('verification_status', filters.verificationStatus.trim());
        }
      }

      if (filters.q?.trim()) {
        const safeQ = sanitizePostgrestSearch(filters.q);
        if (safeQ) {
          const coreCatList = Array.from(categoriesByLowerName.values())
            .map((c) => ({ name: c.name.trim() }))
            .filter((c) => c.name && c.name.toLowerCase() !== 'other');
          const aliasTerms = getCategorySearchTerms(filters.q, coreCatList)
            .map((t) => sanitizePostgrestSearch(t))
            .filter(Boolean)
            .slice(0, 30);
          const categoryClauses = [
            `category.ilike.%${safeQ}%`,
            ...aliasTerms.map((term) => `category.ilike.%${term}%`),
          ];
          query = query.or(
            [
              `name.ilike.%${safeQ}%`,
              ...categoryClauses,
              `address.ilike.%${safeQ}%`,
              `city.ilike.%${safeQ}%`,
              `area.ilike.%${safeQ}%`,
              `pincode.ilike.%${safeQ}%`,
              `phone.ilike.%${safeQ}%`,
              `osm_id.ilike.%${safeQ}%`,
            ].join(',')
          );
        }
      }

      if (filters.sortBy === 'name') {
        query = query.order('name', { ascending: true }).order('id', { ascending: true });
      } else {
        query = query.order('created_at', { ascending: false }).order('id', { ascending: true });
      }

      const { data, error, count } = await query.range(offset, offset + pageSize - 1);

      if (error) {
        // Out-of-range page when dataset shrank: return empty gracefully
        if (error.code === 'PGRST103') {
          return { businesses: [], total: 0, page, pageSize, totalPages: 1 };
        }
        console.error('Supabase listShopsPaginated error:', error);
        throw new Error('Failed to fetch businesses from Supabase', { cause: error });
      }

      const total = count ?? (data ? data.length : 0);
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const rows = data || [];
      if (rows.length === 0) {
        return { businesses: [], total, page, pageSize, totalPages };
      }

      const ids = rows.map((r: any) => String(r.id));
      const metaMap = this.getBusinessMetaMap(ids);
      const pendingClaimIds = this.getPendingClaimShopIds(ids);
      const { productsByShop, offersByShop } = this.getSqliteProductsAndOffersByShopIds(ids);

      let mapped: ShopRecord[] = rows.map((row: any) =>
        this.mapSupabaseBusinessRow(
          row,
          categoriesByLowerName,
          metaMap.get(row.id),
          productsByShop.get(row.id) || [],
          offersByShop.get(row.id) || [],
          pendingClaimIds.has(String(row.id))
        )
      );

      if (filters.openNow) {
        mapped = mapped.filter((s) => isShopReliableOpenNow(s));
      }

      return { businesses: mapped, total, page, pageSize, totalPages };
    }

    // SQLite fallback
    const allMatching = await this.listSqliteShops(filters);
    const total = allMatching.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const paged = allMatching.slice(offset, offset + pageSize);
    return { businesses: paged, total, page, pageSize, totalPages };
  }

  private async listSqliteShops(filters: {
    q?: string;
    categoryId?: string;
    category?: string;
    state?: string;
    district?: string;
    city?: string;
    area?: string;
    pinCode?: string;
    dataSource?: string;
    verificationStatus?: string;
    openNow?: boolean;
    hasOfferOnly?: boolean;
    featuredOnly?: boolean;
    status?: string;
    includeAllStatuses?: boolean;
    ownerId?: string;
    sortBy?: 'newest' | 'name' | 'offers' | 'featured';
  }): Promise<ShopRecord[]> {
    const db = this.sqlite;
    const conditions: string[] = [];
    const params: any[] = [];

    if (!filters.includeAllStatuses) {
      conditions.push("s.status = 'active'");
    } else if (filters.status && filters.status !== 'all') {
      const norm = filters.status.trim().toLowerCase();
      if (norm === 'suspended' || norm === 'inactive') {
        conditions.push("s.status IN ('suspended', 'inactive')");
      } else {
        conditions.push('s.status = ?');
        params.push(norm);
      }
    }

    if (filters.ownerId) {
      conditions.push('s.owner_id = ?');
      params.push(filters.ownerId);
    }
    if (filters.categoryId && filters.categoryId !== 'all') {
      if (filters.categoryId === '__uncategorized__') {
        conditions.push("(s.category_name IS NULL OR s.category_name = '')");
      } else {
        const catRow = this.sqlite
          .prepare('SELECT id, name FROM shop_categories WHERE id = ?')
          .get(filters.categoryId) as { id: string; name: string } | undefined;
        if (catRow && catRow.name.trim().toLowerCase() === 'other') {
          const coreNames = (
            this.sqlite
              .prepare("SELECT name FROM shop_categories WHERE LOWER(TRIM(name)) != 'other'")
              .all() as { name: string }[]
          ).map((r) => r.name.trim().toLowerCase());
          if (coreNames.length > 0) {
            conditions.push(
              `(s.category_name IS NULL OR s.category_name = '' OR LOWER(TRIM(s.category_name)) NOT IN (${coreNames
                .map(() => '?')
                .join(',')}))`
            );
            params.push(...coreNames);
          } else {
            conditions.push('s.category_id = ?');
            params.push(filters.categoryId);
          }
        } else {
          conditions.push('s.category_id = ?');
          params.push(filters.categoryId);
        }
      }
    }
    if (filters.category && filters.category !== 'all') {
      if (filters.category === '__uncategorized__') {
        conditions.push("(s.category_name IS NULL OR s.category_name = '')");
      } else if (filters.category.trim().toLowerCase() === 'other') {
        const coreNames = (
          this.sqlite
            .prepare("SELECT name FROM shop_categories WHERE LOWER(TRIM(name)) != 'other'")
            .all() as { name: string }[]
        ).map((r) => r.name.trim().toLowerCase());
        if (coreNames.length > 0) {
          conditions.push(
            `(s.category_name IS NULL OR s.category_name = '' OR LOWER(TRIM(s.category_name)) NOT IN (${coreNames
              .map(() => '?')
              .join(',')}))`
          );
          params.push(...coreNames);
        } else {
          conditions.push('LOWER(s.category_name) = LOWER(?)');
          params.push(filters.category.trim());
        }
      } else {
        conditions.push('LOWER(s.category_name) = LOWER(?)');
        params.push(filters.category.trim());
      }
    }
    if (filters.dataSource && filters.dataSource !== 'all') {
      const ds = filters.dataSource.trim();
      if (ds === '__osm__') {
        conditions.push("LOWER(s.data_source) IN ('openstreetmap', 'osm')");
      } else {
        conditions.push('LOWER(s.data_source) = LOWER(?)');
        params.push(ds);
      }
    }
    if (filters.verificationStatus && filters.verificationStatus !== 'all') {
      const vf = filters.verificationStatus.trim().toLowerCase();
      if (vf === 'verified' || vf === 'approved') {
        conditions.push(
          "s.owner_id IS NOT NULL AND s.owner_id <> '' AND LOWER(s.verification_status) IN ('verified', 'owner_verified', 'approved')"
        );
      } else if (vf === 'verification_pending' || vf === 'verification pending') {
        conditions.push(
          "(LOWER(s.verification_status) = 'verification_pending' OR EXISTS (SELECT 1 FROM ownership_claims c WHERE c.shop_id = s.id AND c.status = 'Verification Pending'))"
        );
      } else if (vf === 'verification_rejected' || vf === 'verification rejected') {
        conditions.push("LOWER(s.verification_status) = 'verification_rejected'");
      } else if (vf === 'unclaimed') {
        conditions.push(
          "(s.owner_id IS NULL OR s.owner_id = '') AND LOWER(s.verification_status) NOT IN ('verification_pending', 'verification_rejected') AND NOT EXISTS (SELECT 1 FROM ownership_claims c WHERE c.shop_id = s.id AND c.status = 'Verification Pending')"
        );
      } else {
        conditions.push('LOWER(s.verification_status) = LOWER(?)');
        params.push(filters.verificationStatus.trim());
      }
    }
    if (filters.openNow) {
      conditions.push('s.is_open_now = 1');
    }
    if (filters.featuredOnly) {
      conditions.push('s.featured = 1');
    }
    if (filters.state?.trim()) {
      conditions.push('LOWER(l.state) LIKE LOWER(?)');
      params.push(`%${filters.state.trim()}%`);
    }
    if (filters.district?.trim()) {
      conditions.push('LOWER(l.district) LIKE LOWER(?)');
      params.push(`%${filters.district.trim()}%`);
    }
    if (filters.city?.trim()) {
      conditions.push('LOWER(l.city) LIKE LOWER(?)');
      params.push(`%${filters.city.trim()}%`);
    }
    if (filters.area?.trim()) {
      conditions.push('LOWER(l.area) LIKE LOWER(?)');
      params.push(`%${filters.area.trim()}%`);
    }
    if (filters.pinCode?.trim()) {
      conditions.push('LOWER(l.pin_code) LIKE LOWER(?)');
      params.push(`%${filters.pinCode.trim()}%`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const shopRows = db
      .prepare(
        `SELECT s.*, l.id AS loc_id, l.address_line, l.state, l.district, l.city, l.area, l.pin_code,
                l.latitude, l.longitude, l.google_maps_url
         FROM shops s
         LEFT JOIN shop_locations l ON l.shop_id = s.id
         ${whereClause}
         ORDER BY s.featured DESC, s.created_at DESC`
      )
      .all(...params) as any[];

    if (shopRows.length === 0) return [];

    const ids = shopRows.map((r) => String(r.id));
    const metaMap = this.getBusinessMetaMap(ids);
    const pendingClaimIds = this.getPendingClaimShopIds(ids);
    const imagesStmt = db.prepare('SELECT * FROM shop_images WHERE shop_id = ? ORDER BY is_primary DESC, sort_order ASC');
    const productsStmt = db.prepare('SELECT * FROM products WHERE shop_id = ? ORDER BY created_at DESC');
    const offersStmt = db.prepare('SELECT * FROM offers WHERE shop_id = ? ORDER BY created_at DESC');

    const records = shopRows.map((row) => {
      const loc = row.loc_id
        ? {
            id: row.loc_id,
            shop_id: row.id,
            address_line: row.address_line,
            state: row.state,
            district: row.district,
            city: row.city,
            area: row.area,
            pin_code: row.pin_code,
            latitude: row.latitude,
            longitude: row.longitude,
            google_maps_url: row.google_maps_url,
          }
        : null;
      const imgs = imagesStmt.all(row.id) as any[];
      const prods = productsStmt.all(row.id) as any[];
      const offs = offersStmt.all(row.id) as any[];
      return this.mapSqliteShop(row, loc, imgs, prods, offs, metaMap.get(row.id), pendingClaimIds.has(String(row.id)));
    });

    return this.applyInMemoryShopFilters(records, filters);
  }

  async listShops(filters: {
    q?: string;
    categoryId?: string;
    category?: string;
    state?: string;
    district?: string;
    city?: string;
    area?: string;
    pinCode?: string;
    dataSource?: string;
    openNow?: boolean;
    hasOfferOnly?: boolean;
    featuredOnly?: boolean;
    status?: string;
    includeAllStatuses?: boolean;
    ownerId?: string;
    sortBy?: 'newest' | 'name' | 'offers' | 'featured';
    limit?: number;
  }): Promise<ShopRecord[]> {
    const res = await this.listShopsPaginated({
      ...filters,
      page: 1,
      pageSize: filters.limit || 100,
    });
    return res.businesses;
  }

  private applyInMemoryShopFilters(
    records: ShopRecord[],
    filters: {
      q?: string;
      state?: string;
      district?: string;
      city?: string;
      area?: string;
      pinCode?: string;
      openNow?: boolean;
      hasOfferOnly?: boolean;
      sortBy?: 'newest' | 'name' | 'offers' | 'featured';
    }
  ): ShopRecord[] {
    let result = records.filter((shop) => {
      const loc = shop.location;
      if (filters.state?.trim() && !loc?.state.toLowerCase().includes(filters.state.trim().toLowerCase())) {
        return false;
      }
      if (
        filters.district?.trim() &&
        !loc?.district.toLowerCase().includes(filters.district.trim().toLowerCase())
      ) {
        return false;
      }
      if (filters.city?.trim() && !loc?.city.toLowerCase().includes(filters.city.trim().toLowerCase())) {
        return false;
      }
      if (filters.area?.trim() && !loc?.area.toLowerCase().includes(filters.area.trim().toLowerCase())) {
        return false;
      }
      if (
        filters.pinCode?.trim() &&
        !loc?.pinCode.toLowerCase().includes(filters.pinCode.trim().toLowerCase())
      ) {
        return false;
      }
      if (filters.openNow && !isShopReliableOpenNow(shop)) {
        return false;
      }
      if (filters.hasOfferOnly && !shop.offers.some((o) => o.status === 'Active' && !o.isExpired)) {
        return false;
      }
      if (filters.q?.trim()) {
        const q = filters.q.trim().toLowerCase();
        const productText = shop.products.map((p) => `${p.name} ${p.description} ${p.category}`).join(' ');
        const locText = loc
          ? `${loc.addressLine} ${loc.area} ${loc.city} ${loc.district} ${loc.state} ${loc.pinCode}`
          : '';
        const haystack =
          `${shop.name} ${shop.categoryName} ${shop.description} ${shop.shortDescription} ${shop.ownerName} ${shop.mobileNumber} ${shop.osmId || ''} ${locText} ${productText}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    if (filters.sortBy === 'name') {
      result = [...result].sort((a, b) => a.name.localeCompare(b.name));
    } else if (filters.sortBy === 'offers') {
      result = [...result].sort((a, b) => {
        const aHas = a.offers.some((o) => o.status === 'Active') ? 1 : 0;
        const bHas = b.offers.some((o) => o.status === 'Active') ? 1 : 0;
        return bHas - aHas;
      });
    } else if (filters.sortBy === 'featured') {
      result = [...result].sort((a, b) => Number(b.featured) - Number(a.featured));
    }
    return result;
  }

  async getAdminDashboardStats(): Promise<AdminDashboardStats> {
    this.autoExpirePromotionalPosts();
    const pendingClaimsCountRow = this.sqlite
      .prepare("SELECT COUNT(*) AS count FROM ownership_claims WHERE status = 'Verification Pending'")
      .get() as { count: number };
    const promoStatsRow = this.sqlite
      .prepare(
        `SELECT
          SUM(CASE WHEN status = 'Pending Moderation' THEN 1 ELSE 0 END) AS pending_promos,
          SUM(CASE WHEN status = 'Published' THEN 1 ELSE 0 END) AS published_promos
         FROM promotional_posts`
      )
      .get() as { pending_promos?: number; published_promos?: number };

    const totalProductsRow = this.sqlite
      .prepare('SELECT COUNT(*) AS count FROM products')
      .get() as { count: number };
    const ordersStatsRow = this.sqlite
      .prepare(
        `SELECT
          COUNT(*) AS total_orders,
          SUM(CASE WHEN status NOT IN ('Delivered', 'Picked Up', 'Cancelled', 'Rejected') THEN 1 ELSE 0 END) AS active_orders
         FROM orders`
      )
      .get() as { total_orders?: number; active_orders?: number };
    const flaggedCountRow = this.sqlite
      .prepare(
        `SELECT COUNT(*) AS count FROM business_meta WHERE approval_status = 'FLAGGED_REVIEW'`
      )
      .get() as { count: number };

    if (this.mode === 'supabase' && this.supabase) {
      const ownedRows = this.sqlite
        .prepare("SELECT business_id FROM business_meta WHERE owner_id IS NOT NULL AND owner_id <> ''")
        .all() as { business_id: string }[];
      const ownedIds = ownedRows.map((r) => r.business_id);

      const [
        totalRes,
        pendingRes,
        activeRes,
        rejectedRes,
        suspendedRes,
        osmRes,
        verifiedRes,
        catsRes,
        vendors,
        customers,
        reviews,
        enquiries,
        reports,
      ] = await Promise.all([
        this.supabase.from('businesses').select('id', { count: 'exact', head: true }),
        this.supabase.from('businesses').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
        this.supabase.from('businesses').select('id', { count: 'exact', head: true }).eq('status', 'active'),
        this.supabase.from('businesses').select('id', { count: 'exact', head: true }).eq('status', 'rejected'),
        this.supabase
          .from('businesses')
          .select('id', { count: 'exact', head: true })
          .in('status', ['suspended', 'inactive']),
        this.supabase
          .from('businesses')
          .select('id', { count: 'exact', head: true })
          .or('data_source.ilike.OpenStreetMap,data_source.ilike.osm'),
        ownedIds.length > 0
          ? this.supabase
              .from('businesses')
              .select('id', { count: 'exact', head: true })
              .in('id', ownedIds.slice(0, 500))
              .in('verification_status', ['verified', 'owner_verified', 'approved'])
          : Promise.resolve({ count: 0 }),
        this.supabase.from('categories').select('id', { count: 'exact', head: true }),
        this.listUsersByRole('vendor'),
        this.listUsersByRole('customer'),
        this.listAllReviews(),
        this.listEnquiries({}),
        this.listReports(),
      ]);

      return {
        totalBusinesses: totalRes.count || 0,
        pendingBusinesses: pendingRes.count || 0,
        activeBusinesses: activeRes.count || 0,
        rejectedBusinesses: rejectedRes.count || 0,
        suspendedBusinesses: suspendedRes.count || 0,
        openStreetMapBusinesses: osmRes.count || 0,
        verifiedBusinesses: verifiedRes.count || 0,
        approvedVendors: verifiedRes.count || 0,
        flaggedBusinesses: Number(flaggedCountRow?.count || 0),
        pendingOwnershipClaims: Number(pendingClaimsCountRow?.count || 0),
        pendingPromotions: Number(promoStatsRow?.pending_promos || 0),
        publishedPromotions: Number(promoStatsRow?.published_promos || 0),
        totalVendors: vendors.length,
        totalCustomers: customers.length,
        totalCategories: catsRes.count || 0,
        totalProducts: Number(totalProductsRow?.count || 0),
        totalOrders: Number(ordersStatsRow?.total_orders || 0),
        activeOrders: Number(ordersStatsRow?.active_orders || 0),
        publishedReviews: reviews.filter((r) => r.status === 'Published').length,
        totalReviews: reviews.length,
        repliedEnquiries: enquiries.filter((e) => {
          const s = e.status as string;
          return s === 'Responded' || s === 'Replied';
        }).length,
        totalEnquiries: enquiries.length,
        openReports: reports.filter((r) => r.status === 'Open' || r.status === 'Under Review').length,
      };
    }

    const db = this.sqlite;
    const countRow = db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
          SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
          SUM(CASE WHEN status = 'rejected' THEN 1 ELSE 0 END) AS rejected,
          SUM(CASE WHEN status IN ('suspended', 'inactive') THEN 1 ELSE 0 END) AS suspended,
          SUM(CASE WHEN LOWER(data_source) IN ('openstreetmap', 'osm') THEN 1 ELSE 0 END) AS osm,
          SUM(CASE WHEN owner_id IS NOT NULL AND owner_id <> '' AND LOWER(verification_status) IN ('verified', 'owner_verified', 'approved') THEN 1 ELSE 0 END) AS verified,
          SUM(CASE WHEN owner_id IS NOT NULL AND owner_id <> '' AND status = 'active' THEN 1 ELSE 0 END) AS approved_vendors
         FROM shops`
      )
      .get() as any;

    const [cats, vendors, customers, reviews, enquiries, reports] = await Promise.all([
      this.listCategories(),
      this.listUsersByRole('vendor'),
      this.listUsersByRole('customer'),
      this.listAllReviews(),
      this.listEnquiries({}),
      this.listReports(),
    ]);

    return {
      totalBusinesses: Number(countRow?.total || 0),
      pendingBusinesses: Number(countRow?.pending || 0),
      activeBusinesses: Number(countRow?.active || 0),
      rejectedBusinesses: Number(countRow?.rejected || 0),
      suspendedBusinesses: Number(countRow?.suspended || 0),
      openStreetMapBusinesses: Number(countRow?.osm || 0),
      verifiedBusinesses: Number(countRow?.verified || 0),
      approvedVendors: Number(countRow?.approved_vendors || 0),
      flaggedBusinesses: Number(flaggedCountRow?.count || 0),
      pendingOwnershipClaims: Number(pendingClaimsCountRow?.count || 0),
      pendingPromotions: Number(promoStatsRow?.pending_promos || 0),
      publishedPromotions: Number(promoStatsRow?.published_promos || 0),
      totalVendors: vendors.length,
      totalCustomers: customers.length,
      totalCategories: cats.length,
      totalProducts: Number(totalProductsRow?.count || 0),
      totalOrders: Number(ordersStatsRow?.total_orders || 0),
      activeOrders: Number(ordersStatsRow?.active_orders || 0),
      publishedReviews: reviews.filter((r) => r.status === 'Published').length,
      totalReviews: reviews.length,
      repliedEnquiries: enquiries.filter((e) => {
        const s = e.status as string;
        return s === 'Responded' || s === 'Replied';
      }).length,
      totalEnquiries: enquiries.length,
      openReports: reports.filter((r) => r.status === 'Open' || r.status === 'Under Review').length,
    };
  }

  async getAdminFilterFacets(): Promise<AdminFilterFacets> {
    if (this.mode === 'supabase' && this.supabase) {
      if (this.adminFacetsCache && this.adminFacetsCache.expiresAt > Date.now()) {
        return this.adminFacetsCache.facets;
      }

      const citySet = new Set<string>();
      const categorySet = new Set<string>();
      const dataSourceSet = new Set<string>();

      const [{ count: totalCount }, { data: catRows }] = await Promise.all([
        this.supabase.from('businesses').select('id', { count: 'exact', head: true }),
        this.supabase.from('categories').select('name'),
      ]);

      for (const c of catRows || []) {
        const name = String(c.name || '').trim();
        if (name) categorySet.add(name);
      }

      const total = totalCount || 0;
      const chunkSize = 1000;
      const offsets: number[] = [];
      for (let off = 0; off < total; off += chunkSize) {
        offsets.push(off);
      }

      // Query slim 3-column facets in small concurrent batches so all 24k+ cities/categories/data sources appear
      const concurrency = 5;
      for (let i = 0; i < offsets.length; i += concurrency) {
        const batchOffsets = offsets.slice(i, i + concurrency);
        const batchRes = await Promise.all(
          batchOffsets.map((off) =>
            this.supabase!
              .from('businesses')
              .select('city, category, data_source')
              .order('id', { ascending: true })
              .range(off, off + chunkSize - 1)
          )
        );
        for (const res of batchRes) {
          for (const row of res.data || []) {
            const city = String(row.city || '').trim();
            const cat = String(row.category || '').trim();
            const ds = String(row.data_source || '').trim();
            if (city) citySet.add(city);
            if (cat) categorySet.add(cat);
            if (ds) dataSourceSet.add(ds);
          }
        }
      }

      const facets: AdminFilterFacets = {
        categories: [...categorySet].sort((a, b) => a.localeCompare(b)),
        cities: [...citySet].sort((a, b) => a.localeCompare(b)),
        dataSources: [...dataSourceSet].sort((a, b) => a.localeCompare(b)),
      };
      this.adminFacetsCache = { facets, expiresAt: Date.now() + 60_000 };
      return facets;
    }

    const db = this.sqlite;
    const catRows = db.prepare('SELECT DISTINCT category_name FROM shops').all() as { category_name: string }[];
    const tableCats = db.prepare('SELECT name FROM shop_categories').all() as { name: string }[];
    const cityRows = db.prepare('SELECT DISTINCT city FROM shop_locations').all() as { city: string }[];
    const dsRows = db.prepare('SELECT DISTINCT data_source FROM shops').all() as { data_source: string }[];

    const uniq = (arr: string[]) => [...new Set(arr.map((s) => (s || '').trim()).filter(Boolean))].sort();
    return {
      categories: uniq([...tableCats.map((c) => c.name), ...catRows.map((c) => c.category_name)]),
      cities: uniq(cityRows.map((r) => r.city)),
      dataSources: uniq(dsRows.map((r) => r.data_source)),
    };
  }

  private async mapSupabaseRowsToShops(rows: any[]): Promise<ShopRecord[]> {
    if (!this.supabase || rows.length === 0) return [];
    const { data: catRows } = await this.supabase.from('categories').select('id, name');
    const categoriesByLowerName = new Map<string, { id: string; name: string }>();
    for (const c of catRows || []) {
      const name = String(c.name || '');
      categoriesByLowerName.set(name.trim().toLowerCase(), { id: String(c.id), name });
    }
    const ids = rows.map((r: any) => String(r.id));
    const metaMap = this.getBusinessMetaMap(ids);
    const pendingClaimIds = this.getPendingClaimShopIds(ids);
    const { productsByShop, offersByShop } = this.getSqliteProductsAndOffersByShopIds(ids);
    return rows.map((row: any) =>
      this.mapSupabaseBusinessRow(
        row,
        categoriesByLowerName,
        metaMap.get(row.id),
        productsByShop.get(row.id) || [],
        offersByShop.get(row.id) || [],
        pendingClaimIds.has(String(row.id))
      )
    );
  }

  private applySupabaseDataQualityFilters(
    query: any,
    issueType: DataQualityIssueType,
    dataSource: string | undefined,
    q: string | undefined,
    safeFlaggedIds: string[]
  ): any {
    const missingAddressOr = 'address.is.null,address.eq.';
    const missingCityOr = 'city.is.null,city.eq.';
    const missingDistrictOr = 'district.is.null,district.eq.';
    const missingStateOr = 'state.is.null,state.eq.';
    const missingPinOr = 'pincode.is.null,pincode.eq.';
    const missingPhoneOr = 'phone.is.null,phone.eq.';
    const missingWebsiteOr = 'website.is.null,website.eq.';
    const missingHoursOr = 'opening_hours.is.null,opening_hours.eq.';
    const missingCoordsOr = 'latitude.is.null,longitude.is.null';
    const missingCatOr = 'category.is.null,category.eq.,category.ilike.Uncategorized,category.ilike.Other';
    const invalidCoordsOr =
      'and(latitude.not.is.null,longitude.is.null),and(latitude.is.null,longitude.not.is.null),latitude.lt.-90,latitude.gt.90,longitude.lt.-180,longitude.gt.180,and(latitude.eq.0,longitude.eq.0)';
    const anyMissing10Or = [
      missingAddressOr,
      missingCityOr,
      missingDistrictOr,
      missingStateOr,
      missingPinOr,
      missingPhoneOr,
      missingWebsiteOr,
      missingHoursOr,
      missingCoordsOr,
    ].join(',');

    let next = query;
    const cappedFlagged = safeFlaggedIds.slice(0, 150);

    if (issueType === 'complete') {
      next = next
        .not('address', 'is', null)
        .neq('address', '')
        .not('city', 'is', null)
        .neq('city', '')
        .not('district', 'is', null)
        .neq('district', '')
        .not('state', 'is', null)
        .neq('state', '')
        .not('pincode', 'is', null)
        .neq('pincode', '')
        .not('phone', 'is', null)
        .neq('phone', '')
        .not('website', 'is', null)
        .neq('website', '')
        .not('opening_hours', 'is', null)
        .neq('opening_hours', '')
        .not('latitude', 'is', null)
        .not('longitude', 'is', null)
        .gte('latitude', -90)
        .lte('latitude', 90)
        .gte('longitude', -180)
        .lte('longitude', 180)
        .or('latitude.neq.0,longitude.neq.0');
      if (cappedFlagged.length > 0) {
        next = next.not('id', 'in', `(${cappedFlagged.join(',')})`);
      }
    } else if (issueType === 'needs_investigation') {
      const combinedOr =
        cappedFlagged.length > 0
          ? `${invalidCoordsOr},id.in.(${cappedFlagged.join(',')})`
          : invalidCoordsOr;
      next = next.or(combinedOr);
    } else if (issueType === 'incomplete') {
      next = next
        .or(anyMissing10Or)
        .or(
          'and(latitude.is.null,longitude.is.null),and(latitude.gte.-90,latitude.lte.90,longitude.gte.-180,longitude.lte.180)'
        )
        .or('latitude.is.null,latitude.neq.0,longitude.neq.0');
      if (cappedFlagged.length > 0) {
        next = next.not('id', 'in', `(${cappedFlagged.join(',')})`);
      }
    } else if (issueType === 'ready_for_review') {
      next = next
        .eq('status', 'pending')
        .not('name', 'is', null)
        .neq('name', '')
        .or('city.neq.,address.neq.')
        .or(
          'and(latitude.is.null,longitude.is.null),and(latitude.gte.-90,latitude.lte.90,longitude.gte.-180,longitude.lte.180)'
        );
      if (cappedFlagged.length > 0) {
        next = next.not('id', 'in', `(${cappedFlagged.join(',')})`);
      }
    } else if (issueType === 'invalid_coordinates') {
      next = next.or(invalidCoordsOr);
    } else if (issueType === 'invalid_names') {
      next = next.or('name.is.null,name.eq.,name.ilike.test,name.ilike.sample,name.ilike.unnamed,name.ilike.unknown');
    } else if (issueType === 'outdated_listings') {
      const cutoffIso = new Date(Date.now() - 180 * 24 * 60 * 60 * 1000).toISOString();
      next = next.lt('created_at', cutoffIso);
    } else if (issueType === 'incomplete_categories' || issueType === 'missing_category') {
      next = next.or(missingCatOr);
    } else if (issueType === 'missing_address') {
      next = next.or(missingAddressOr);
    } else if (issueType === 'missing_city') {
      next = next.or(missingCityOr);
    } else if (issueType === 'missing_district') {
      next = next.or(missingDistrictOr);
    } else if (issueType === 'missing_state') {
      next = next.or(missingStateOr);
    } else if (issueType === 'missing_pincode') {
      next = next.or(missingPinOr);
    } else if (issueType === 'missing_phone') {
      next = next.or(missingPhoneOr);
    } else if (issueType === 'missing_website') {
      next = next.or(missingWebsiteOr);
    } else if (issueType === 'missing_opening_hours') {
      next = next.or(missingHoursOr);
    } else if (issueType === 'missing_coordinates') {
      next = next.or(missingCoordsOr);
    }

    if (dataSource && dataSource !== 'all') {
      const ds = dataSource.trim();
      if (ds === '__osm__') {
        next = next.or('data_source.ilike.OpenStreetMap,data_source.ilike.osm');
      } else {
        next = next.ilike('data_source', ds);
      }
    }

    if (q?.trim()) {
      const safeQ = sanitizePostgrestSearch(q);
      if (safeQ) {
        next = next.or(
          `name.ilike.%${safeQ}%,city.ilike.%${safeQ}%,district.ilike.%${safeQ}%,state.ilike.%${safeQ}%,area.ilike.%${safeQ}%,pincode.ilike.%${safeQ}%,address.ilike.%${safeQ}%,osm_id.ilike.%${safeQ}%`
        );
      }
    }

    return next;
  }

  private matchesDataQualityIssue(s: ShopRecord, issueType: DataQualityIssueType): boolean {
    const loc = s.location;
    if (issueType === 'all') return true;
    if (issueType === 'complete') return s.dataQualityStatus === 'Complete';
    if (issueType === 'incomplete') return s.dataQualityStatus === 'Incomplete';
    if (issueType === 'needs_investigation') return s.dataQualityStatus === 'Needs Investigation';
    if (issueType === 'ready_for_review') {
      return (
        s.status === 'pending' &&
        s.dataQualityStatus !== 'Needs Investigation' &&
        Boolean(s.name.trim()) &&
        Boolean(loc?.addressLine?.trim() || loc?.city?.trim())
      );
    }
    if (issueType === 'invalid_coordinates') return Boolean(s.hasInvalidCoordinates);
    if (issueType === 'invalid_names') return isInvalidBusinessName(s.name);
    if (issueType === 'outdated_listings') return isOutdatedListingRecord(s.updatedAt, s.createdAt);
    if (issueType === 'incomplete_categories' || issueType === 'missing_category') {
      return isIncompleteCategoryName(s.categoryName);
    }
    if (issueType === 'missing_address') return !loc?.addressLine?.trim();
    if (issueType === 'missing_city') return !loc?.city?.trim();
    if (issueType === 'missing_district') return !loc?.district?.trim();
    if (issueType === 'missing_state') return !loc?.state?.trim();
    if (issueType === 'missing_pincode') return !loc?.pinCode?.trim();
    if (issueType === 'missing_phone') return !s.mobileNumber.trim();
    if (issueType === 'missing_website') return !s.website.trim();
    if (issueType === 'missing_opening_hours') return !s.openingHours.trim();
    if (issueType === 'missing_coordinates') {
      return (
        loc?.latitude === null ||
        loc?.latitude === undefined ||
        loc?.longitude === null ||
        loc?.longitude === undefined
      );
    }
    return true;
  }

  async getDataQualityOverviewAndList(params: {
    issueType?: DataQualityIssueType;
    dataSource?: string;
    q?: string;
    page?: number;
    pageSize?: number;
  }): Promise<DataQualityResult> {
    const issueType: DataQualityIssueType = params.issueType || 'all';
    const page = Math.max(1, Math.floor(Number(params.page) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(params.pageSize) || 25)));
    const offset = (page - 1) * pageSize;

    if (this.mode === 'supabase' && this.supabase) {
      const flaggedIds = this.getFlaggedInvestigationIds();
      const safeFlaggedIds = flaggedIds.filter((id) => /^[a-zA-Z0-9_-]{4,64}$/.test(id));
      const countHead = (filterFn: (q: any) => any) =>
        filterFn(this.supabase!.from('businesses').select('id', { count: 'exact', head: true }));

      const [
        totRes,
        completeRes,
        needsInvRes,
        readyRes,
        addrRes,
        cityRes,
        districtRes,
        stateRes,
        pinRes,
        phoneRes,
        websiteRes,
        hoursRes,
        coordsRes,
        locRes,
        invalidRes,
        invalidNamesRes,
        outdatedRes,
        catRes,
        dupResult,
      ] = await Promise.all([
        this.supabase.from('businesses').select('id', { count: 'exact', head: true }),
        countHead((q) => this.applySupabaseDataQualityFilters(q, 'complete', undefined, undefined, safeFlaggedIds)),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'needs_investigation', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'ready_for_review', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'missing_address', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'missing_city', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'missing_district', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'missing_state', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'missing_pincode', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'missing_phone', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'missing_website', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'missing_opening_hours', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'missing_coordinates', undefined, undefined, safeFlaggedIds)
        ),
        this.supabase
          .from('businesses')
          .select('id', { count: 'exact', head: true })
          .or('address.is.null,address.eq.,pincode.is.null,pincode.eq.,latitude.is.null,longitude.is.null'),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'invalid_coordinates', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'invalid_names', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'outdated_listings', undefined, undefined, safeFlaggedIds)
        ),
        countHead((q) =>
          this.applySupabaseDataQualityFilters(q, 'missing_category', undefined, undefined, safeFlaggedIds)
        ),
        this.getDuplicateClusters({ kind: 'all', page: 1, pageSize: 1 }),
      ]);

      let listQuery = this.applySupabaseDataQualityFilters(
        this.supabase.from('businesses').select('*', { count: 'exact' }),
        issueType,
        params.dataSource,
        params.q,
        safeFlaggedIds
      );

      const { data, error, count } = await listQuery
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error && error.code !== 'PGRST103') {
        throw new Error('Failed to load data quality audit from Supabase', { cause: error });
      }

      const rows = data || [];
      const total = count ?? rows.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const businesses = await this.mapSupabaseRowsToShops(rows);

      const totalBusinesses = totRes.count || 0;
      const completeRecords = completeRes.count || 0;
      const needsInvestigationRecords = needsInvRes.count || 0;
      const incompleteRecords = Math.max(
        0,
        totalBusinesses - completeRecords - needsInvestigationRecords
      );

      return {
        summary: {
          totalBusinesses,
          completeRecords,
          incompleteRecords,
          needsInvestigationRecords,
          missingAddress: addrRes.count || 0,
          missingCity: cityRes.count || 0,
          missingDistrict: districtRes.count || 0,
          missingState: stateRes.count || 0,
          missingPinCode: pinRes.count || 0,
          missingPhone: phoneRes.count || 0,
          missingWebsite: websiteRes.count || 0,
          missingOpeningHours: hoursRes.count || 0,
          missingCoordinates: coordsRes.count || 0,
          missingLocationRecords: locRes.count || 0,
          invalidCoordinates: invalidRes.count || 0,
          invalidNames: invalidNamesRes.count || 0,
          outdatedListings: outdatedRes.count || 0,
          incompleteCategories: catRes.count || 0,
          missingCategory: catRes.count || 0,
          possibleDuplicates: dupResult.summary.totalDuplicateRecords,
          readyForReviewRecords: readyRes.count || 0,
        },
        businesses,
        total,
        page,
        pageSize,
        totalPages,
      };
    }

    const [filteredList, allUnfiltered, dupResult] = await Promise.all([
      this.listSqliteShops({ includeAllStatuses: true, dataSource: params.dataSource, q: params.q }),
      params.q?.trim() || (params.dataSource && params.dataSource !== 'all')
        ? this.listSqliteShops({ includeAllStatuses: true })
        : Promise.resolve(null as ShopRecord[] | null),
      this.getDuplicateClusters({ kind: 'all', page: 1, pageSize: 1 }),
    ]);

    const universe = allUnfiltered || filteredList;
    const filtered = filteredList.filter((s) => this.matchesDataQualityIssue(s, issueType));
    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));

    const missingLocCount = universe.filter(
      (s) =>
        !s.location?.addressLine?.trim() ||
        !s.location?.pinCode?.trim() ||
        s.location?.latitude === null ||
        s.location?.latitude === undefined ||
        s.location?.longitude === null ||
        s.location?.longitude === undefined
    ).length;

    const incompleteCatCount = universe.filter((s) =>
      this.matchesDataQualityIssue(s, 'incomplete_categories')
    ).length;

    return {
      summary: {
        totalBusinesses: universe.length,
        completeRecords: universe.filter((s) => this.matchesDataQualityIssue(s, 'complete')).length,
        incompleteRecords: universe.filter((s) => this.matchesDataQualityIssue(s, 'incomplete')).length,
        needsInvestigationRecords: universe.filter((s) =>
          this.matchesDataQualityIssue(s, 'needs_investigation')
        ).length,
        missingAddress: universe.filter((s) => this.matchesDataQualityIssue(s, 'missing_address')).length,
        missingCity: universe.filter((s) => this.matchesDataQualityIssue(s, 'missing_city')).length,
        missingDistrict: universe.filter((s) => this.matchesDataQualityIssue(s, 'missing_district')).length,
        missingState: universe.filter((s) => this.matchesDataQualityIssue(s, 'missing_state')).length,
        missingPinCode: universe.filter((s) => this.matchesDataQualityIssue(s, 'missing_pincode')).length,
        missingPhone: universe.filter((s) => this.matchesDataQualityIssue(s, 'missing_phone')).length,
        missingWebsite: universe.filter((s) => this.matchesDataQualityIssue(s, 'missing_website')).length,
        missingOpeningHours: universe.filter((s) =>
          this.matchesDataQualityIssue(s, 'missing_opening_hours')
        ).length,
        missingCoordinates: universe.filter((s) =>
          this.matchesDataQualityIssue(s, 'missing_coordinates')
        ).length,
        missingLocationRecords: missingLocCount,
        invalidCoordinates: universe.filter((s) =>
          this.matchesDataQualityIssue(s, 'invalid_coordinates')
        ).length,
        invalidNames: universe.filter((s) => this.matchesDataQualityIssue(s, 'invalid_names')).length,
        outdatedListings: universe.filter((s) =>
          this.matchesDataQualityIssue(s, 'outdated_listings')
        ).length,
        incompleteCategories: incompleteCatCount,
        missingCategory: incompleteCatCount,
        possibleDuplicates: dupResult.summary.totalDuplicateRecords,
        readyForReviewRecords: universe.filter((s) =>
          this.matchesDataQualityIssue(s, 'ready_for_review')
        ).length,
      },
      businesses: filtered.slice(offset, offset + pageSize),
      total,
      page,
      pageSize,
      totalPages,
    };
  }

  async getFilteredDataQualityForExport(params: {
    issueType?: DataQualityIssueType;
    dataSource?: string;
    q?: string;
    maxRows?: number;
  }): Promise<ShopRecord[]> {
    const issueType: DataQualityIssueType = params.issueType || 'all';
    const maxRows = Math.min(10000, Math.max(1, params.maxRows || 5000));

    if (this.mode === 'supabase' && this.supabase) {
      const safeFlaggedIds = this.getFlaggedInvestigationIds().filter((id) =>
        /^[a-zA-Z0-9_-]{4,64}$/.test(id)
      );
      const batchSize = 1000;
      const collected: any[] = [];
      for (let off = 0; off < maxRows; off += batchSize) {
        const end = Math.min(off + batchSize - 1, maxRows - 1);
        const query = this.applySupabaseDataQualityFilters(
          this.supabase.from('businesses').select('*'),
          issueType,
          params.dataSource,
          params.q,
          safeFlaggedIds
        );
        const { data, error } = await query
          .order('created_at', { ascending: false })
          .order('id', { ascending: true })
          .range(off, end);
        if (error || !data || data.length === 0) break;
        collected.push(...data);
        if (data.length < batchSize) break;
      }
      return this.mapSupabaseRowsToShops(collected);
    }

    const allShops = await this.listSqliteShops({
      includeAllStatuses: true,
      dataSource: params.dataSource,
      q: params.q,
    });
    return allShops.filter((s) => this.matchesDataQualityIssue(s, issueType)).slice(0, maxRows);
  }

  async setBusinessInvestigationFlag(
    ids: string[],
    needsInvestigation: boolean,
    note = ''
  ): Promise<{ updatedCount: number; skippedCount: number }> {
    const uniqueIds = [...new Set(ids.map((id) => String(id || '').trim()).filter(Boolean))].slice(0, 200);
    if (uniqueIds.length === 0) return { updatedCount: 0, skippedCount: 0 };

    const cleanNote = note.trim().slice(0, 500);
    const now = new Date().toISOString();
    let updatedCount = 0;

    if (this.mode === 'supabase' && this.supabase) {
      const { data: rows } = await this.supabase
        .from('businesses')
        .select('*')
        .in('id', uniqueIds);
      const shops = await this.mapSupabaseRowsToShops(rows || []);
      for (const shop of shops) {
        this.captureOriginalSnapshotIfMissing(shop);
        this.upsertBusinessMeta(shop.id, {
          needsInvestigation,
          investigationNote: needsInvestigation ? cleanNote : '',
          investigatedAt: needsInvestigation ? now : '',
        });
        updatedCount++;
      }
      return {
        updatedCount,
        skippedCount: Math.max(0, uniqueIds.length - updatedCount),
      };
    }

    for (const id of uniqueIds) {
      const existing = await this.getShopById(id, true);
      if (!existing) continue;
      this.captureOriginalSnapshotIfMissing(existing);
      this.upsertBusinessMeta(id, {
        needsInvestigation,
        investigationNote: needsInvestigation ? cleanNote : '',
        investigatedAt: needsInvestigation ? now : '',
      });
      updatedCount++;
    }
    return {
      updatedCount,
      skippedCount: Math.max(0, uniqueIds.length - updatedCount),
    };
  }

  async bulkEditBusinesses(
    input: BulkEditBusinessesInput
  ): Promise<{ updatedCount: number; failedCount: number; skippedCount: number }> {
    const uniqueIds = [
      ...new Set((input.ids || []).map((x) => String(x || '').trim()).filter(Boolean)),
    ].slice(0, 200);
    if (uniqueIds.length === 0) {
      return { updatedCount: 0, failedCount: 0, skippedCount: 0 };
    }

    let resolvedCategory: ShopCategoryRecord | null = null;
    if (input.categoryId !== undefined && input.categoryId.trim() !== '') {
      resolvedCategory = await this.getCategoryById(input.categoryId.trim());
      if (!resolvedCategory) {
        throw new Error('Selected business category does not exist');
      }
    }

    const supaPatch: Record<string, any> = {};
    if (resolvedCategory) supaPatch.category = resolvedCategory.name;
    if (input.area !== undefined) supaPatch.area = input.area.trim();
    if (input.city !== undefined) supaPatch.city = input.city.trim();
    if (input.district !== undefined) supaPatch.district = input.district.trim();
    if (input.state !== undefined) supaPatch.state = input.state.trim();
    if (input.pinCode !== undefined) supaPatch.pincode = input.pinCode.trim();
    if (input.openingHours !== undefined) supaPatch.opening_hours = input.openingHours.trim();
    if (input.website !== undefined) supaPatch.website = sanitizeExternalUrl(input.website);

    const hasFieldUpdates = Object.keys(supaPatch).length > 0;
    const hasMetaFlag = input.needsInvestigation !== undefined;
    if (!hasFieldUpdates && !hasMetaFlag) {
      return { updatedCount: 0, failedCount: 0, skippedCount: uniqueIds.length };
    }

    const now = new Date().toISOString();
    let updatedCount = 0;
    let failedCount = 0;

    if (this.mode === 'supabase' && this.supabase) {
      const { data: existingRows, error: fetchErr } = await this.supabase
        .from('businesses')
        .select('*')
        .in('id', uniqueIds);
      if (fetchErr) {
        throw new Error(fetchErr.message || 'Failed to load selected businesses');
      }

      const existingShops = await this.mapSupabaseRowsToShops(existingRows || []);
      const foundIds = existingShops.map((s) => s.id);
      for (const s of existingShops) {
        this.captureOriginalSnapshotIfMissing(s);
      }

      if (hasFieldUpdates && foundIds.length > 0) {
        for (let i = 0; i < foundIds.length; i += 100) {
          const chunk = foundIds.slice(i, i + 100);
          const { error: updErr } = await this.supabase
            .from('businesses')
            .update(supaPatch)
            .in('id', chunk);
          if (updErr) {
            failedCount += chunk.length;
          } else {
            updatedCount += chunk.length;
          }
        }
      } else {
        updatedCount = foundIds.length;
      }

      if (hasMetaFlag) {
        for (const id of foundIds) {
          this.upsertBusinessMeta(id, {
            needsInvestigation: Boolean(input.needsInvestigation),
            investigationNote: input.needsInvestigation ? (input.investigationNote || '').trim() : '',
            investigatedAt: input.needsInvestigation ? now : '',
          });
        }
      }

      this.invalidateFacetsCache();
      return {
        updatedCount,
        failedCount,
        skippedCount: Math.max(0, uniqueIds.length - foundIds.length),
      };
    }

    const db = this.sqlite;
    let foundCount = 0;
    for (const id of uniqueIds) {
      const existing = await this.getShopById(id, true);
      if (!existing) continue;
      foundCount++;
      this.captureOriginalSnapshotIfMissing(existing);

      db.exec('BEGIN IMMEDIATE');
      try {
        if (resolvedCategory || input.openingHours !== undefined || input.website !== undefined) {
          const nextCatId = resolvedCategory ? resolvedCategory.id : existing.categoryId;
          const nextCatName = resolvedCategory ? resolvedCategory.name : existing.categoryName;
          const nextHours =
            input.openingHours !== undefined ? input.openingHours.trim() : existing.openingHours;
          const nextWeb =
            input.website !== undefined ? sanitizeExternalUrl(input.website) : existing.website;

          db.prepare(
            `UPDATE shops SET category_id = ?, category_name = ?, opening_hours = ?, website = ?, updated_at = ? WHERE id = ?`
          ).run(nextCatId, nextCatName, nextHours, nextWeb, now, id);
        }

        if (
          input.area !== undefined ||
          input.city !== undefined ||
          input.district !== undefined ||
          input.state !== undefined ||
          input.pinCode !== undefined
        ) {
          db.prepare(
            `INSERT INTO shop_locations (
              id, shop_id, address_line, state, district, city, area, pin_code,
              latitude, longitude, google_maps_url, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(shop_id) DO UPDATE SET
              state = excluded.state,
              district = excluded.district,
              city = excluded.city,
              area = excluded.area,
              pin_code = excluded.pin_code`
          ).run(
            existing.location?.id || `loc-${crypto.randomBytes(5).toString('hex')}`,
            id,
            existing.location?.addressLine || '',
            input.state !== undefined ? input.state.trim() : existing.location?.state || '',
            input.district !== undefined ? input.district.trim() : existing.location?.district || '',
            input.city !== undefined ? input.city.trim() : existing.location?.city || '',
            input.area !== undefined ? input.area.trim() : existing.location?.area || '',
            input.pinCode !== undefined ? input.pinCode.trim() : existing.location?.pinCode || '',
            existing.location?.latitude ?? null,
            existing.location?.longitude ?? null,
            existing.location?.googleMapsUrl || '',
            now
          );
          db.prepare('UPDATE shops SET updated_at = ? WHERE id = ?').run(now, id);
        }

        db.exec('COMMIT');
        if (hasMetaFlag) {
          this.upsertBusinessMeta(id, {
            needsInvestigation: Boolean(input.needsInvestigation),
            investigationNote: input.needsInvestigation ? (input.investigationNote || '').trim() : '',
            investigatedAt: input.needsInvestigation ? now : '',
          });
        }
        updatedCount++;
      } catch {
        db.exec('ROLLBACK');
        failedCount++;
      }
    }

    this.invalidateFacetsCache();
    return {
      updatedCount,
      failedCount,
      skippedCount: Math.max(0, uniqueIds.length - foundCount),
    };
  }

  async getLocationVerificationOverviewAndList(params: {
    filter?: LocationVerificationFilter;
    q?: string;
    page?: number;
    pageSize?: number;
  }): Promise<LocationVerificationResult> {
    const filter: LocationVerificationFilter = params.filter || 'missing_coordinates';
    const page = Math.max(1, Math.floor(Number(params.page) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(params.pageSize) || 25)));
    const offset = (page - 1) * pageSize;

    const missingCoordsOr = 'latitude.is.null,longitude.is.null';
    const missingPinOr = 'pincode.is.null,pincode.eq.';
    const missingCityAreaOr = 'city.is.null,city.eq.,area.is.null,area.eq.';

    if (this.mode === 'supabase' && this.supabase) {
      const [totRes, withCoordsRes, missingCoordsRes, missingPinRes, missingCityAreaRes] =
        await Promise.all([
          this.supabase.from('businesses').select('id', { count: 'exact', head: true }),
          this.supabase
            .from('businesses')
            .select('id', { count: 'exact', head: true })
            .not('latitude', 'is', null)
            .not('longitude', 'is', null),
          this.supabase.from('businesses').select('id', { count: 'exact', head: true }).or(missingCoordsOr),
          this.supabase.from('businesses').select('id', { count: 'exact', head: true }).or(missingPinOr),
          this.supabase.from('businesses').select('id', { count: 'exact', head: true }).or(missingCityAreaOr),
        ]);

      let query = this.supabase.from('businesses').select('*', { count: 'exact' });
      if (filter === 'missing_coordinates') {
        query = query.or(missingCoordsOr);
      } else if (filter === 'missing_pincode') {
        query = query.or(missingPinOr);
      } else if (filter === 'missing_city_area') {
        query = query.or(missingCityAreaOr);
      } else if (filter === 'has_coordinates') {
        query = query.not('latitude', 'is', null).not('longitude', 'is', null);
      }

      if (params.q?.trim()) {
        const safeQ = sanitizePostgrestSearch(params.q);
        if (safeQ) {
          query = query.or(
            `name.ilike.%${safeQ}%,address.ilike.%${safeQ}%,area.ilike.%${safeQ}%,city.ilike.%${safeQ}%,district.ilike.%${safeQ}%,state.ilike.%${safeQ}%,pincode.ilike.%${safeQ}%`
          );
        }
      }

      const { data, error, count } = await query
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(offset, offset + pageSize - 1);

      if (error && error.code !== 'PGRST103') {
        throw new Error('Failed to load location verification queue', { cause: error });
      }

      const rows = data || [];
      const total = count ?? rows.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const businesses = await this.mapSupabaseRowsToShops(rows);

      return {
        summary: {
          totalBusinesses: totRes.count || 0,
          withCoordinates: withCoordsRes.count || 0,
          missingCoordinates: missingCoordsRes.count || 0,
          missingPinCode: missingPinRes.count || 0,
          missingCityOrArea: missingCityAreaRes.count || 0,
        },
        businesses,
        total,
        page,
        pageSize,
        totalPages,
      };
    }

    const allShops = await this.listSqliteShops({ includeAllStatuses: true, q: params.q });
    const hasCoords = (s: ShopRecord) =>
      s.location?.latitude !== null &&
      s.location?.latitude !== undefined &&
      s.location?.longitude !== null &&
      s.location?.longitude !== undefined;
    const missingPin = (s: ShopRecord) => !s.location?.pinCode?.trim();
    const missingCityArea = (s: ShopRecord) =>
      !s.location?.city?.trim() || !s.location?.area?.trim();

    const filtered = allShops.filter((s) => {
      if (filter === 'missing_coordinates') return !hasCoords(s);
      if (filter === 'missing_pincode') return missingPin(s);
      if (filter === 'missing_city_area') return missingCityArea(s);
      if (filter === 'has_coordinates') return hasCoords(s);
      return true;
    });

    const allUnfiltered = params.q?.trim()
      ? await this.listSqliteShops({ includeAllStatuses: true })
      : allShops;

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    return {
      summary: {
        totalBusinesses: allUnfiltered.length,
        withCoordinates: allUnfiltered.filter(hasCoords).length,
        missingCoordinates: allUnfiltered.filter((s) => !hasCoords(s)).length,
        missingPinCode: allUnfiltered.filter(missingPin).length,
        missingCityOrArea: allUnfiltered.filter(missingCityArea).length,
      },
      businesses: filtered.slice(offset, offset + pageSize),
      total,
      page,
      pageSize,
      totalPages,
    };
  }

  async verifyBusinessLocation(
    id: string,
    patch: {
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
  ): Promise<ShopRecord | null> {
    const existing = await this.getShopById(id, true);
    if (!existing) return null;

    // Permanently preserve original imported / pre-edit values before modifying
    this.captureOriginalSnapshotIfMissing(existing);

    const nextAddress =
      patch.addressLine !== undefined ? patch.addressLine.trim() : existing.location?.addressLine || '';
    const nextArea = patch.area !== undefined ? patch.area.trim() : existing.location?.area || '';
    const nextCity = patch.city !== undefined ? patch.city.trim() : existing.location?.city || '';
    const nextDistrict =
      patch.district !== undefined ? patch.district.trim() : existing.location?.district || '';
    const nextState = patch.state !== undefined ? patch.state.trim() : existing.location?.state || '';
    const nextPin = patch.pinCode !== undefined ? patch.pinCode.trim() : existing.location?.pinCode || '';
    const nextLat =
      patch.latitude !== undefined ? patch.latitude : existing.location?.latitude ?? null;
    const nextLng =
      patch.longitude !== undefined ? patch.longitude : existing.location?.longitude ?? null;
    const nextMaps =
      patch.googleMapsUrl !== undefined
        ? sanitizeExternalUrl(patch.googleMapsUrl)
        : existing.location?.googleMapsUrl || '';

    if (this.mode === 'supabase' && this.supabase) {
      const { error } = await this.supabase
        .from('businesses')
        .update({
          address: nextAddress,
          area: nextArea,
          city: nextCity,
          district: nextDistrict,
          state: nextState,
          pincode: nextPin,
          latitude: nextLat,
          longitude: nextLng,
        })
        .eq('id', id);

      if (error) {
        throw new Error(error.message || 'Failed to update business location', { cause: error });
      }
      this.upsertBusinessMeta(id, { googleMapsUrl: nextMaps });
      this.invalidateFacetsCache();
      return this.getShopById(id, true);
    }

    const now = new Date().toISOString();
    this.sqlite
      .prepare(
        `INSERT INTO shop_locations (
          id, shop_id, address_line, state, district, city, area, pin_code,
          latitude, longitude, google_maps_url, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(shop_id) DO UPDATE SET
          address_line = excluded.address_line,
          state = excluded.state,
          district = excluded.district,
          city = excluded.city,
          area = excluded.area,
          pin_code = excluded.pin_code,
          latitude = excluded.latitude,
          longitude = excluded.longitude,
          google_maps_url = excluded.google_maps_url`
      )
      .run(
        existing.location?.id || `loc-${crypto.randomBytes(5).toString('hex')}`,
        id,
        nextAddress,
        nextState,
        nextDistrict,
        nextCity,
        nextArea,
        nextPin,
        nextLat,
        nextLng,
        nextMaps,
        now
      );
    this.sqlite.prepare('UPDATE shops SET updated_at = ? WHERE id = ?').run(now, id);
    this.invalidateFacetsCache();
    return this.getShopById(id, true);
  }

  async getDuplicateClusters(params: {
    kind?: DuplicateKind;
    q?: string;
    page?: number;
    pageSize?: number;
  }): Promise<DuplicateDetectionResult> {
    const kind: DuplicateKind = params.kind || 'all';
    const page = Math.max(1, Math.floor(Number(params.page) || 1));
    const pageSize = Math.min(50, Math.max(1, Math.floor(Number(params.pageSize) || 15)));

    let allClusters: DuplicateCluster[];

    if (this.duplicateClustersCache && this.duplicateClustersCache.expiresAt > Date.now()) {
      allClusters = this.duplicateClustersCache.clusters;
    } else if (this.mode === 'supabase' && this.supabase) {
      const { count: totalCount } = await this.supabase
        .from('businesses')
        .select('id', { count: 'exact', head: true })
        .in('status', ['active', 'pending']);

      const total = totalCount || 0;
      const chunkSize = 1000;
      const offsets: number[] = [];
      for (let off = 0; off < total; off += chunkSize) {
        offsets.push(off);
      }

      const slimRows: any[] = [];
      const concurrency = 5;
      for (let i = 0; i < offsets.length; i += concurrency) {
        const batch = offsets.slice(i, i + concurrency);
        const batchRes = await Promise.all(
          batch.map((off) =>
            this.supabase!
              .from('businesses')
              .select('id, name, category, address, city, area, pincode, phone, osm_id, data_source, status, verification_status, created_at')
              .in('status', ['active', 'pending'])
              .order('id', { ascending: true })
              .range(off, off + chunkSize - 1)
          )
        );
        for (const res of batchRes) {
          for (const row of res.data || []) {
            slimRows.push(row);
          }
        }
      }

      const osmGroups = new Map<string, any[]>();
      const nameLocGroups = new Map<string, any[]>();

      for (const r of slimRows) {
        const osmKey = String(r.osm_id || '').trim().toLowerCase();
        if (osmKey) {
          const list = osmGroups.get(osmKey) || [];
          list.push(r);
          osmGroups.set(osmKey, list);
        }
        const normName = String(r.name || '')
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        const locKey =
          String(r.pincode || '').trim() ||
          String(r.city || '').trim().toLowerCase();
        if (normName && locKey) {
          const key = `${normName}::${locKey}`;
          const list = nameLocGroups.get(key) || [];
          list.push(r);
          nameLocGroups.set(key, list);
        }
      }

      const rawClusters: {
        clusterKey: string;
        matchType: 'osm_id' | 'name_location';
        matchLabel: string;
        rows: any[];
      }[] = [];
      const seenOsmIds = new Set<string>();

      for (const [osmKey, rows] of osmGroups.entries()) {
        if (rows.length > 1) {
          for (const r of rows) seenOsmIds.add(String(r.id));
          rawClusters.push({
            clusterKey: `osm:${osmKey}`,
            matchType: 'osm_id',
            matchLabel: `Duplicate OSM ID (${rows[0].osm_id})`,
            rows,
          });
        }
      }

      for (const [key, rows] of nameLocGroups.entries()) {
        if (rows.length > 1) {
          const allAlreadyGroupedBySameOsm = rows.every((r) => seenOsmIds.has(String(r.id)));
          if (allAlreadyGroupedBySameOsm) continue;
          const [displayName, locPart] = key.split('::');
          rawClusters.push({
            clusterKey: `nameloc:${key}`,
            matchType: 'name_location',
            matchLabel: `"${rows[0].name || displayName}" · ${rows[0].city || locPart}`,
            rows,
          });
        }
      }

      rawClusters.sort((a, b) => b.rows.length - a.rows.length);

      allClusters = rawClusters.map((c) => ({
        clusterKey: c.clusterKey,
        matchType: c.matchType,
        matchLabel: c.matchLabel,
        count: c.rows.length,
        records: c.rows.map((r) => ({
          id: String(r.id),
          slug: String(r.id),
          name: r.name || '',
          categoryId: r.category || '',
          categoryName: r.category || '',
          ownerId: null,
          ownerName: '',
          ownerEmail: '',
          mobileNumber: r.phone || '',
          email: '',
          website: '',
          description: '',
          shortDescription: '',
          openingHours: '',
          isOpenNow: true,
          status: normalizeShopStatus(r.status),
          verificationStatus: r.verification_status || 'unclaimed',
          ownershipStatus: computeOwnershipStatus(r.verification_status, false),
          dataSource: r.data_source || 'manual',
          osmId: r.osm_id || '',
          featured: false,
          createdAt: r.created_at || new Date().toISOString(),
          updatedAt: r.created_at || new Date().toISOString(),
          location: {
            id: String(r.id),
            shopId: String(r.id),
            addressLine: r.address || '',
            state: '',
            district: '',
            city: r.city || '',
            area: r.area || '',
            pinCode: r.pincode || '',
            latitude: null,
            longitude: null,
            googleMapsUrl: '',
          },
          images: [],
          products: [],
          offers: [],
        })),
      }));

      this.duplicateClustersCache = { clusters: allClusters, expiresAt: Date.now() + 30_000 };
    } else {
      const allShops = await this.listSqliteShops({ includeAllStatuses: true });
      const candidates = allShops.filter((s) => s.status === 'active' || s.status === 'pending');

      const osmGroups = new Map<string, ShopRecord[]>();
      const nameLocGroups = new Map<string, ShopRecord[]>();
      for (const s of candidates) {
        const osmKey = (s.osmId || '').trim().toLowerCase();
        if (osmKey) {
          const list = osmGroups.get(osmKey) || [];
          list.push(s);
          osmGroups.set(osmKey, list);
        }
        const normName = s.name
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
        const locKey =
          (s.location?.pinCode || '').trim() ||
          (s.location?.city || '').trim().toLowerCase();
        if (normName && locKey) {
          const key = `${normName}::${locKey}`;
          const list = nameLocGroups.get(key) || [];
          list.push(s);
          nameLocGroups.set(key, list);
        }
      }

      const built: DuplicateCluster[] = [];
      const seenOsmIds = new Set<string>();
      for (const [osmKey, list] of osmGroups.entries()) {
        if (list.length > 1) {
          for (const s of list) seenOsmIds.add(s.id);
          built.push({
            clusterKey: `osm:${osmKey}`,
            matchType: 'osm_id',
            matchLabel: `Duplicate OSM ID (${list[0].osmId})`,
            count: list.length,
            records: list,
          });
        }
      }
      for (const [key, list] of nameLocGroups.entries()) {
        if (list.length > 1) {
          if (list.every((s) => seenOsmIds.has(s.id))) continue;
          const [displayName, locPart] = key.split('::');
          built.push({
            clusterKey: `nameloc:${key}`,
            matchType: 'name_location',
            matchLabel: `"${list[0].name || displayName}" · ${list[0].location?.city || locPart}`,
            count: list.length,
            records: list,
          });
        }
      }
      built.sort((a, b) => b.count - a.count);
      allClusters = built;
    }

    const q = params.q?.trim().toLowerCase() || '';
    const filtered = allClusters.filter((c) => {
      if (kind !== 'all' && c.matchType !== kind) return false;
      if (!q) return true;
      return (
        c.matchLabel.toLowerCase().includes(q) ||
        c.records.some(
          (r) =>
            r.name.toLowerCase().includes(q) ||
            (r.osmId || '').toLowerCase().includes(q) ||
            (r.location?.city || '').toLowerCase().includes(q) ||
            (r.location?.pinCode || '').toLowerCase().includes(q)
        )
      );
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const offset = (page - 1) * pageSize;

    const osmIdClusters = allClusters.filter((c) => c.matchType === 'osm_id').length;
    const nameLocationClusters = allClusters.filter((c) => c.matchType === 'name_location').length;
    const totalDuplicateRecords = allClusters.reduce((acc, c) => acc + c.count, 0);

    return {
      summary: {
        totalClusters: allClusters.length,
        osmIdClusters,
        nameLocationClusters,
        totalDuplicateRecords,
      },
      clusters: filtered.slice(offset, offset + pageSize),
      total,
      page,
      pageSize,
      totalPages,
    };
  }

  async resolveDuplicateCluster(input: {
    keepId: string;
    rejectIds: string[];
    action: 'rejected' | 'suspended';
  }): Promise<{ updatedCount: number; failedCount: number; skippedCount: number }> {
    const cleanRejectIds = [...new Set(input.rejectIds.map((x) => String(x).trim()))].filter(
      (id) => id && id !== input.keepId
    );
    if (cleanRejectIds.length === 0) {
      return { updatedCount: 0, failedCount: 0, skippedCount: 0 };
    }
    const res = await this.bulkUpdateShopStatus(cleanRejectIds, input.action);
    this.invalidateFacetsCache();
    return res;
  }

  async mergeDuplicateCluster(input: {
    keepId: string;
    mergeIds: string[];
    adminId: string;
    adminEmail: string;
  }): Promise<{
    primaryShop: ShopRecord;
    mergedCount: number;
    fieldsFilled: string[];
    reassignedRecordsCount: number;
  }> {
    const primary = await this.getShopById(input.keepId, true);
    if (!primary) {
      throw new Error('Primary business record not found');
    }

    const cleanMergeIds = [...new Set(input.mergeIds.map((x) => String(x || '').trim()))].filter(
      (id) => id && id !== primary.id
    );
    if (cleanMergeIds.length === 0) {
      throw new Error('Select at least one duplicate record to merge into the primary record');
    }

    const duplicates: ShopRecord[] = [];
    for (const mid of cleanMergeIds) {
      const dup = await this.getShopById(mid, true);
      if (dup) duplicates.push(dup);
    }
    if (duplicates.length === 0) {
      throw new Error('No matching duplicate records found');
    }

    // Preserve original snapshots before modifying either primary or duplicates
    this.captureOriginalSnapshotIfMissing(primary);
    for (const d of duplicates) {
      this.captureOriginalSnapshotIfMissing(d);
    }

    const fieldsFilled: string[] = [];
    const pickMissing = (current: string, getter: (s: ShopRecord) => string, label: string): string => {
      if (current && current.trim()) return current;
      for (const d of duplicates) {
        const candidate = (getter(d) || '').trim();
        if (candidate) {
          fieldsFilled.push(label);
          return candidate;
        }
      }
      return current || '';
    };

    const nextPhone = pickMissing(primary.mobileNumber, (s) => s.mobileNumber, 'Phone');
    const nextEmail = pickMissing(primary.email, (s) => s.email, 'Email');
    const nextWebsite = pickMissing(primary.website, (s) => s.website, 'Website');
    const nextHours = pickMissing(primary.openingHours, (s) => s.openingHours, 'Opening Hours');
    const nextDescription = pickMissing(primary.description, (s) => s.description, 'Description');
    const nextAddress = pickMissing(primary.location?.addressLine || '', (s) => s.location?.addressLine || '', 'Address');
    const nextArea = pickMissing(primary.location?.area || '', (s) => s.location?.area || '', 'Area');
    const nextCity = pickMissing(primary.location?.city || '', (s) => s.location?.city || '', 'City');
    const nextDistrict = pickMissing(primary.location?.district || '', (s) => s.location?.district || '', 'District');
    const nextState = pickMissing(primary.location?.state || '', (s) => s.location?.state || '', 'State');
    const nextPin = pickMissing(primary.location?.pinCode || '', (s) => s.location?.pinCode || '', 'PIN Code');

    let nextLat = primary.location?.latitude ?? null;
    let nextLng = primary.location?.longitude ?? null;
    if (nextLat === null || nextLng === null) {
      for (const d of duplicates) {
        if (
          d.location?.latitude !== null &&
          d.location?.latitude !== undefined &&
          d.location?.longitude !== null &&
          d.location?.longitude !== undefined &&
          !areCoordinatesInvalid(d.location.latitude, d.location.longitude)
        ) {
          nextLat = d.location.latitude;
          nextLng = d.location.longitude;
          fieldsFilled.push('Coordinates');
          break;
        }
      }
    }

    const now = new Date().toISOString();
    if (this.mode === 'supabase' && this.supabase) {
      await this.supabase
        .from('businesses')
        .update({
          phone: nextPhone,
          website: nextWebsite,
          opening_hours: nextHours,
          description: nextDescription,
          address: nextAddress,
          area: nextArea,
          city: nextCity,
          district: nextDistrict,
          state: nextState,
          pincode: nextPin,
          latitude: nextLat,
          longitude: nextLng,
        })
        .eq('id', primary.id);
      if (nextEmail && !primary.email) {
        this.upsertBusinessMeta(primary.id, { email: nextEmail });
      }
    } else {
      this.sqlite
        .prepare(
          `UPDATE shops SET mobile_number = ?, email = ?, website = ?, opening_hours = ?, description = ?, updated_at = ? WHERE id = ?`
        )
        .run(nextPhone, nextEmail, nextWebsite, nextHours, nextDescription, now, primary.id);
      this.sqlite
        .prepare(
          `INSERT INTO shop_locations (
            id, shop_id, address_line, state, district, city, area, pin_code,
            latitude, longitude, google_maps_url, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(shop_id) DO UPDATE SET
            address_line = excluded.address_line,
            state = excluded.state,
            district = excluded.district,
            city = excluded.city,
            area = excluded.area,
            pin_code = excluded.pin_code,
            latitude = excluded.latitude,
            longitude = excluded.longitude`
        )
        .run(
          primary.location?.id || `loc-${crypto.randomBytes(5).toString('hex')}`,
          primary.id,
          nextAddress,
          nextState,
          nextDistrict,
          nextCity,
          nextArea,
          nextPin,
          nextLat,
          nextLng,
          primary.location?.googleMapsUrl || '',
          now
        );
    }

    // Safely reassign child records without deleting primary business or losing valid products/reviews
    let reassignedRecordsCount = 0;
    const db = this.sqlite;
    db.exec('BEGIN IMMEDIATE;');
    try {
      for (const dup of duplicates) {
        reassignedRecordsCount += Number(db.prepare('UPDATE products SET shop_id = ? WHERE shop_id = ?').run(primary.id, dup.id).changes);
        reassignedRecordsCount += Number(db.prepare('UPDATE offers SET shop_id = ? WHERE shop_id = ?').run(primary.id, dup.id).changes);
        reassignedRecordsCount += Number(db.prepare('UPDATE customer_enquiries SET shop_id = ? WHERE shop_id = ?').run(primary.id, dup.id).changes);
        reassignedRecordsCount += Number(db.prepare('UPDATE orders SET shop_id = ?, shop_name = ? WHERE shop_id = ?').run(primary.id, primary.name, dup.id).changes);
        reassignedRecordsCount += Number(db.prepare('UPDATE promotional_posts SET shop_id = ?, shop_name = ? WHERE shop_id = ?').run(primary.id, primary.name, dup.id).changes);
        reassignedRecordsCount += Number(db.prepare('UPDATE reports SET shop_id = ?, shop_name = ? WHERE shop_id = ?').run(primary.id, primary.name, dup.id).changes);
        reassignedRecordsCount += Number(db.prepare('UPDATE shop_images SET shop_id = ? WHERE shop_id = ?').run(primary.id, dup.id).changes);

        // Avoid duplicate reviews per customer when reassigning
        const dupReviews = db.prepare('SELECT id, customer_id FROM reviews WHERE shop_id = ?').all(dup.id) as { id: string; customer_id: string }[];
        for (const dr of dupReviews) {
          const existsOnPrimary = db
            .prepare('SELECT id FROM reviews WHERE shop_id = ? AND customer_id = ?')
            .get(primary.id, dr.customer_id);
          if (!existsOnPrimary) {
            reassignedRecordsCount += Number(
              db
                .prepare('UPDATE reviews SET shop_id = ?, shop_name = ? WHERE id = ?')
                .run(primary.id, primary.name, dr.id).changes
            );
          }
        }

        // Avoid duplicate favorites per user when reassigning
        const dupFavs = db.prepare('SELECT id, user_id FROM favorites WHERE shop_id = ?').all(dup.id) as { id: string; user_id: string }[];
        for (const df of dupFavs) {
          const existsFav = db
            .prepare('SELECT id FROM favorites WHERE shop_id = ? AND user_id = ?')
            .get(primary.id, df.user_id);
          if (!existsFav) {
            reassignedRecordsCount += Number(db.prepare('UPDATE favorites SET shop_id = ? WHERE id = ?').run(primary.id, df.id).changes);
          }
        }
      }
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    // Mark duplicates rejected (never delete historical business rows) & record audit note
    await this.bulkUpdateShopStatus(
      duplicates.map((d) => d.id),
      'rejected'
    );
    for (const dup of duplicates) {
      this.upsertBusinessMeta(dup.id, {
        needsInvestigation: false,
        investigationNote: `Merged into primary listing "${primary.name}" (${primary.id}) by ${input.adminEmail}`,
        investigatedAt: now,
      });
    }

    await this.createAuditLog({
      adminId: input.adminId,
      adminEmail: input.adminEmail,
      action: 'ADMIN_DUPLICATES_MERGED',
      targetType: 'business',
      targetId: primary.id,
      summary: `Merged ${duplicates.length} duplicate record(s) [${duplicates.map((d) => d.id).join(', ')}] into "${primary.name}" (${primary.id}); filled [${fieldsFilled.join(', ') || 'none'}]; reassigned ${reassignedRecordsCount} child record(s).`,
    });

    this.invalidateFacetsCache();
    const updatedPrimary = (await this.getShopById(primary.id, true)) || primary;
    return {
      primaryShop: updatedPrimary,
      mergedCount: duplicates.length,
      fieldsFilled,
      reassignedRecordsCount,
    };
  }

  async getShopById(id: string, includeUnpublished = false): Promise<ShopRecord | null> {
    this.autoExpirePromotionalPosts();
    if (this.mode === 'supabase' && this.supabase) {
      let query = this.supabase.from('businesses').select('*').eq('id', id);
      if (!includeUnpublished) {
        query = query.eq('status', 'active');
      }
      const { data, error } = await query.maybeSingle();
      if (error || !data) return null;
      if (!includeUnpublished && normalizeShopStatus(data.status) !== 'active') {
        return null;
      }

      const { data: catRows } = await this.supabase.from('categories').select('id, name');
      const categoriesByLowerName = new Map<string, { id: string; name: string }>();
      for (const c of catRows || []) {
        const name = String(c.name || '');
        categoriesByLowerName.set(name.trim().toLowerCase(), { id: String(c.id), name });
      }
      const metaMap = this.getBusinessMetaMap([data.id]);
      const pendingClaimIds = this.getPendingClaimShopIds([String(data.id)]);
      const { productsByShop, offersByShop } = this.getSqliteProductsAndOffersByShopIds([data.id]);
      const promotions = this.getPublishedPromotionsForShop(String(data.id));

      return this.mapSupabaseBusinessRow(
        data,
        categoriesByLowerName,
        metaMap.get(data.id),
        productsByShop.get(data.id) || [],
        offersByShop.get(data.id) || [],
        pendingClaimIds.has(String(data.id)),
        promotions
      );
    }

    const db = this.sqlite;
    const row = (
      includeUnpublished
        ? db.prepare('SELECT * FROM shops WHERE id = ?').get(id)
        : db.prepare("SELECT * FROM shops WHERE id = ? AND status = 'active'").get(id)
    ) as any;
    if (!row) return null;
    const loc = db.prepare('SELECT * FROM shop_locations WHERE shop_id = ?').get(row.id) as any;
    const imgs = db
      .prepare('SELECT * FROM shop_images WHERE shop_id = ? ORDER BY is_primary DESC, sort_order ASC')
      .all(row.id) as any[];
    const prods = db.prepare('SELECT * FROM products WHERE shop_id = ? ORDER BY created_at DESC').all(row.id) as any[];
    const offs = db.prepare('SELECT * FROM offers WHERE shop_id = ? ORDER BY created_at DESC').all(row.id) as any[];
    const metaMap = this.getBusinessMetaMap([row.id]);
    const pendingClaimIds = this.getPendingClaimShopIds([String(row.id)]);
    const promotions = this.getPublishedPromotionsForShop(String(row.id));
    return this.mapSqliteShop(
      row,
      loc,
      imgs,
      prods,
      offs,
      metaMap.get(row.id),
      pendingClaimIds.has(String(row.id)),
      promotions
    );
  }

  async createShop(
    input: ShopInput,
    options?: { ownerId?: string | null; statusOverride?: ShopStatus; dataSource?: string }
  ): Promise<ShopRecord> {
    const category = await this.getCategoryById(input.categoryId);
    if (!category) {
      throw new Error('Selected business category does not exist');
    }

    const now = new Date().toISOString();
    const status: ShopStatus = options?.statusOverride || input.status || 'pending';
    const dataSource = options?.dataSource || input.dataSource || 'manual';
    const verificationStatus =
      input.verificationStatus ||
      (dataSource.toLowerCase() === 'osm' || dataSource.toLowerCase() === 'openstreetmap'
        ? 'unclaimed'
        : options?.ownerId
        ? 'verification_pending'
        : 'unclaimed');
    const shortDesc =
      (input.shortDescription || '').trim() ||
      (input.description || '').trim().slice(0, 140);

    const lat =
      input.location.latitude !== undefined &&
      input.location.latitude !== null &&
      !Number.isNaN(Number(input.location.latitude))
        ? Number(input.location.latitude)
        : null;
    const lng =
      input.location.longitude !== undefined &&
      input.location.longitude !== null &&
      !Number.isNaN(Number(input.location.longitude))
        ? Number(input.location.longitude)
        : null;
    const mapsUrl = sanitizeExternalUrl(input.location.googleMapsUrl);
    const website = sanitizeExternalUrl(input.website);
    const logoUrl = sanitizeImageUrl(input.logoUrl);

    const cleanImages = (input.images || [])
      .map((img, idx) => ({
        id: `img-${crypto.randomBytes(5).toString('hex')}`,
        imageUrl: sanitizeImageUrl(img.imageUrl),
        caption: (img.caption || '').trim(),
        isPrimary: idx === 0 ? Boolean(img.isPrimary ?? true) : Boolean(img.isPrimary),
        sortOrder: idx,
      }))
      .filter((img) => Boolean(img.imageUrl));

    const primaryImageUrl =
      cleanImages.find((i) => i.isPrimary)?.imageUrl || cleanImages[0]?.imageUrl || logoUrl || '';

    const cleanProducts = (input.products || [])
      .filter((p) => p.name.trim() && p.price.trim())
      .map((p) => {
        const stockQty = Number.isFinite(Number(p.stockQty)) ? Math.max(0, Math.floor(Number(p.stockQty))) : 10;
        const priceAmount =
          p.priceAmount !== undefined && p.priceAmount !== null && Number.isFinite(Number(p.priceAmount))
            ? Number(p.priceAmount)
            : parseNumericPrice(p.price);
        const requestedAvail = p.availability || 'In stock';
        const availability =
          stockQty <= 0 && requestedAvail !== 'Enquiry only' ? 'Out of stock' : requestedAvail;
        const autoUnavailable = stockQty <= 0 && requestedAvail !== 'Enquiry only' ? 1 : 0;
        return {
          id: `prod-${crypto.randomBytes(5).toString('hex')}`,
          name: p.name.trim(),
          description: (p.description || '').trim(),
          category: (p.category || category.name).trim(),
          brand: (p.brand || '').trim(),
          unit: (p.unit || '').trim(),
          price: p.price.trim(),
          priceAmount,
          stockQty,
          sku: (p.sku || '').trim(),
          autoUnavailable,
          availability,
          imageUrl: sanitizeImageUrl(p.imageUrl),
        };
      });

    const profileMetrics = computeVendorProfileMetrics({
      name: input.name,
      ownerName: input.ownerName,
      mobileNumber: input.mobileNumber,
      categoryId: category.id,
      addressLine: input.location.addressLine,
      city: input.location.city,
      pinCode: input.location.pinCode,
      latitude: lat,
      longitude: lng,
      openingHours: input.openingHours,
      openingTime: input.openingTime,
      closingTime: input.closingTime,
      description: input.description,
      imagesCount: cleanImages.length,
      logoUrl,
      gstNumber: input.gstNumber,
    });

    const approvalStatus: VendorApprovalStatus =
      input.approvalStatus ||
      (status === 'active' ? 'APPROVED' : status === 'rejected' ? 'REJECTED' : status === 'suspended' ? 'SUSPENDED' : 'PENDING_DETAILS');

    const ds = input.deliverySettings || {};
    const deliveryEnabled = Boolean(ds.deliveryEnabled ?? false);
    const pickupEnabled = ds.pickupEnabled !== undefined ? Boolean(ds.pickupEnabled) : true;
    const deliveryAvailable = ds.deliveryAvailable !== undefined ? Boolean(ds.deliveryAvailable) : true;
    const deliveryRadiusKm = Number(ds.deliveryRadiusKm ?? 5) > 0 ? Number(ds.deliveryRadiusKm ?? 5) : 5;
    const deliveryFee = Number(ds.deliveryFee ?? 0) >= 0 ? Number(ds.deliveryFee ?? 0) : 0;
    const minOrderAmount = Number(ds.minOrderAmount ?? 0) >= 0 ? Number(ds.minOrderAmount ?? 0) : 0;
    const prepTimeMinutes = Number(ds.prepTimeMinutes ?? 25) > 0 ? Math.round(Number(ds.prepTimeMinutes ?? 25)) : 25;
    const deliveryMode: DeliveryMode =
      ds.deliveryMode || (deliveryEnabled && pickupEnabled ? 'both' : deliveryEnabled ? 'vendor_delivery' : 'shop_pickup');

    if (this.mode === 'supabase' && this.supabase) {
      const { data: inserted, error: bizErr } = await this.supabase
        .from('businesses')
        .insert({
          name: input.name.trim(),
          category: category.name,
          address: input.location.addressLine.trim(),
          city: input.location.city.trim(),
          district: input.location.district.trim(),
          state: input.location.state.trim(),
          area: input.location.area.trim(),
          pincode: input.location.pinCode.trim(),
          phone: input.mobileNumber.trim(),
          website,
          opening_hours: input.openingHours.trim(),
          latitude: lat,
          longitude: lng,
          description: input.description.trim(),
          image_url: primaryImageUrl,
          osm_id: input.osmId || null,
          data_source: dataSource,
          verification_status: verificationStatus,
          status,
        })
        .select('*')
        .single();

      if (bizErr || !inserted) {
        console.error('Supabase createShop error:', bizErr);
        throw new Error(bizErr?.message || 'Failed to save business in Supabase', { cause: bizErr });
      }

      const businessId = String(inserted.id);
      this.upsertBusinessMeta(businessId, {
        ownerId: options?.ownerId || null,
        ownerName: input.ownerName.trim(),
        ownerEmail: (input.ownerEmail || input.email || '').trim(),
        email: (input.email || '').trim(),
        shortDescription: shortDesc,
        isOpenNow: input.isOpenNow ?? true,
        featured: Boolean(input.featured),
        googleMapsUrl: mapsUrl,
        approvalStatus,
        profileCompletion: input.profileCompletion ?? profileMetrics.profileCompletion,
        flagReason: input.flagReason || '',
        gstNumber: (input.gstNumber || '').trim(),
        logoUrl,
        openingTime: (input.openingTime || '').trim(),
        closingTime: (input.closingTime || '').trim(),
        deliveryEnabled,
        pickupEnabled,
        deliveryAvailable,
        deliveryRadiusKm,
        deliveryFee,
        minOrderAmount,
        prepTimeMinutes,
        pickupInstructions: (ds.pickupInstructions || '').trim(),
        deliveryMode,
        thirdPartyProvider: ds.thirdPartyProvider ?? null,
        extraImages: cleanImages.map((img) => ({
          id: img.id,
          shopId: businessId,
          imageUrl: img.imageUrl,
          caption: img.caption,
          isPrimary: img.isPrimary,
          sortOrder: img.sortOrder,
        })),
      });

      if (cleanProducts.length > 0) {
        const insertProd = this.sqlite.prepare(
          `INSERT INTO products (id, shop_id, name, description, category, brand, unit, price, price_amount, stock_qty, sku, auto_unavailable, availability, image_url, views, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
        );
        for (const p of cleanProducts) {
          insertProd.run(
            p.id,
            businessId,
            p.name,
            p.description,
            p.category,
            p.brand,
            p.unit,
            p.price,
            p.priceAmount,
            p.stockQty,
            p.sku,
            p.autoUnavailable,
            p.availability,
            p.imageUrl,
            now
          );
        }
      }

      const created = await this.getShopById(businessId, true);
      if (!created) throw new Error('Business created but could not be retrieved');
      this.captureOriginalSnapshotIfMissing(created);
      this.invalidateFacetsCache();
      return this.getShopById(businessId, true) as Promise<ShopRecord>;
    }

    const shopId = `shop-${crypto.randomBytes(6).toString('hex')}`;
    const slug = slugify(input.name);
    const locId = `loc-${crypto.randomBytes(5).toString('hex')}`;
    const db = this.sqlite;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `INSERT INTO shops (
          id, slug, name, category_id, category_name, owner_id, owner_name, owner_email,
          mobile_number, email, website, description, short_description, opening_hours,
          is_open_now, status, verification_status, data_source, osm_id, featured, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        shopId,
        slug,
        (input.name || '').trim(),
        category.id,
        category.name,
        options?.ownerId || null,
        (input.ownerName || '').trim(),
        (input.ownerEmail || input.email || '').trim(),
        (input.mobileNumber || '').trim(),
        (input.email || '').trim(),
        website,
        (input.description || '').trim(),
        shortDesc,
        (input.openingHours || '').trim(),
        (input.isOpenNow ?? true) ? 1 : 0,
        status,
        verificationStatus,
        dataSource,
        input.osmId || null,
        input.featured ? 1 : 0,
        now,
        now
      );

      db.prepare(
        `INSERT INTO shop_locations (
          id, shop_id, address_line, state, district, city, area, pin_code,
          latitude, longitude, google_maps_url, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        locId,
        shopId,
        (input.location?.addressLine || '').trim(),
        (input.location?.state || '').trim(),
        (input.location?.district || '').trim(),
        (input.location?.city || '').trim(),
        (input.location?.area || '').trim(),
        (input.location?.pinCode || '').trim(),
        lat,
        lng,
        mapsUrl,
        now
      );

      const insertImg = db.prepare(
        `INSERT INTO shop_images (id, shop_id, image_url, caption, is_primary, sort_order, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      );
      for (const img of cleanImages) {
        insertImg.run(img.id, shopId, img.imageUrl, img.caption, img.isPrimary ? 1 : 0, img.sortOrder, now);
      }

      const insertProd = db.prepare(
        `INSERT INTO products (id, shop_id, name, description, category, brand, unit, price, price_amount, stock_qty, sku, auto_unavailable, availability, image_url, views, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      );
      for (const p of cleanProducts) {
        insertProd.run(
          p.id,
          shopId,
          p.name,
          p.description,
          p.category,
          p.brand,
          p.unit,
          p.price,
          p.priceAmount,
          p.stockQty,
          p.sku,
          p.autoUnavailable,
          p.availability,
          p.imageUrl,
          now
        );
      }
      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw new Error('Failed to create shop record', { cause: err });
    }

    this.upsertBusinessMeta(shopId, {
      ownerId: options?.ownerId || null,
      ownerName: input.ownerName.trim(),
      ownerEmail: (input.ownerEmail || input.email || '').trim(),
      email: (input.email || '').trim(),
      shortDescription: shortDesc,
      isOpenNow: input.isOpenNow ?? true,
      featured: Boolean(input.featured),
      googleMapsUrl: mapsUrl,
      approvalStatus,
      profileCompletion: input.profileCompletion ?? profileMetrics.profileCompletion,
      flagReason: input.flagReason || '',
      gstNumber: (input.gstNumber || '').trim(),
      logoUrl,
      openingTime: (input.openingTime || '').trim(),
      closingTime: (input.closingTime || '').trim(),
      deliveryEnabled,
      pickupEnabled,
      deliveryAvailable,
      deliveryRadiusKm,
      deliveryFee,
      minOrderAmount,
      prepTimeMinutes,
      pickupInstructions: (ds.pickupInstructions || '').trim(),
      deliveryMode,
      thirdPartyProvider: ds.thirdPartyProvider ?? null,
    });

    const created = await this.getShopById(shopId, true);
    if (!created) throw new Error('Shop created but could not be loaded');
    this.captureOriginalSnapshotIfMissing(created);
    this.invalidateFacetsCache();
    return this.getShopById(shopId, true) as Promise<ShopRecord>;
  }

  async updateShop(id: string, input: ShopInput): Promise<ShopRecord | null> {
    const existing = await this.getShopById(id, true);
    if (!existing) return null;

    // Permanently preserve original values before first edit
    this.captureOriginalSnapshotIfMissing(existing);

    let categoryName = existing.categoryName;
    let categoryId = existing.categoryId;
    if (input.categoryId) {
      const category = await this.getCategoryById(input.categoryId);
      if (!category) throw new Error('Selected business category does not exist');
      categoryName = category.name;
      categoryId = category.id;
    }

    const now = new Date().toISOString();
    const shortDesc =
      (input.shortDescription || '').trim() ||
      input.description.trim().slice(0, 140);
    const lat =
      input.location.latitude !== undefined &&
      input.location.latitude !== null &&
      !Number.isNaN(Number(input.location.latitude))
        ? Number(input.location.latitude)
        : null;
    const lng =
      input.location.longitude !== undefined &&
      input.location.longitude !== null &&
      !Number.isNaN(Number(input.location.longitude))
        ? Number(input.location.longitude)
        : null;
    const mapsUrl = sanitizeExternalUrl(input.location.googleMapsUrl);
    const website = sanitizeExternalUrl(input.website);
    const logoUrl = input.logoUrl !== undefined ? sanitizeImageUrl(input.logoUrl) : existing.logoUrl || '';

    const cleanImages = input.images
      ? input.images
          .map((img, idx) => ({
            id: `img-${crypto.randomBytes(5).toString('hex')}`,
            imageUrl: sanitizeImageUrl(img.imageUrl),
            caption: (img.caption || '').trim(),
            isPrimary: idx === 0 ? Boolean(img.isPrimary ?? true) : Boolean(img.isPrimary),
            sortOrder: idx,
          }))
          .filter((img) => Boolean(img.imageUrl))
      : null;

    const nextStatus = input.status || existing.status;
    let nextVerificationStatus = existing.verificationStatus || ownershipStatusToRawValue(existing.ownershipStatus);
    if (input.verificationStatus) {
      nextVerificationStatus = input.verificationStatus;
    }

    const nextImagesCount = cleanImages !== null ? cleanImages.length : existing.images.length;
    const profileMetrics = computeVendorProfileMetrics({
      name: input.name,
      ownerName: input.ownerName,
      mobileNumber: input.mobileNumber,
      categoryId,
      addressLine: input.location.addressLine,
      city: input.location.city,
      pinCode: input.location.pinCode,
      latitude: lat,
      longitude: lng,
      openingHours: input.openingHours,
      openingTime: input.openingTime !== undefined ? input.openingTime : existing.openingTime,
      closingTime: input.closingTime !== undefined ? input.closingTime : existing.closingTime,
      description: input.description,
      imagesCount: nextImagesCount,
      logoUrl,
      gstNumber: input.gstNumber !== undefined ? input.gstNumber : existing.gstNumber,
    });

    const ds = input.deliverySettings;

    if (this.mode === 'supabase' && this.supabase) {
      const nextPrimaryImage =
        cleanImages !== null
          ? cleanImages.find((i) => i.isPrimary)?.imageUrl || cleanImages[0]?.imageUrl || ''
          : existing.images.find((i) => i.isPrimary)?.imageUrl || existing.images[0]?.imageUrl || '';

      const { error } = await this.supabase
        .from('businesses')
        .update({
          name: input.name.trim(),
          category: categoryName,
          address: input.location.addressLine.trim(),
          city: input.location.city.trim(),
          district: input.location.district.trim(),
          state: input.location.state.trim(),
          area: input.location.area.trim(),
          pincode: input.location.pinCode.trim(),
          phone: input.mobileNumber.trim(),
          website,
          opening_hours: input.openingHours.trim(),
          latitude: lat,
          longitude: lng,
          description: input.description.trim(),
          image_url: nextPrimaryImage,
          status: nextStatus,
          verification_status: nextVerificationStatus,
        })
        .eq('id', id);

      if (error) {
        console.error('Supabase updateShop error:', error);
        throw new Error(error.message || 'Failed to update business', { cause: error });
      }

      this.upsertBusinessMeta(id, {
        ownerId: existing.ownerId,
        ownerName: input.ownerName.trim(),
        ownerEmail: (input.ownerEmail || input.email || existing.ownerEmail).trim(),
        email: (input.email || existing.email || '').trim(),
        shortDescription: shortDesc,
        isOpenNow: input.isOpenNow ?? existing.isOpenNow,
        featured: input.featured ?? existing.featured,
        googleMapsUrl: mapsUrl,
        ...(input.approvalStatus ? { approvalStatus: input.approvalStatus } : {}),
        profileCompletion: input.profileCompletion ?? profileMetrics.profileCompletion,
        ...(input.flagReason !== undefined ? { flagReason: input.flagReason } : {}),
        ...(input.gstNumber !== undefined ? { gstNumber: input.gstNumber.trim() } : {}),
        ...(input.logoUrl !== undefined ? { logoUrl } : {}),
        ...(input.openingTime !== undefined ? { openingTime: input.openingTime.trim() } : {}),
        ...(input.closingTime !== undefined ? { closingTime: input.closingTime.trim() } : {}),
        ...(ds?.deliveryEnabled !== undefined ? { deliveryEnabled: ds.deliveryEnabled } : {}),
        ...(ds?.pickupEnabled !== undefined ? { pickupEnabled: ds.pickupEnabled } : {}),
        ...(ds?.deliveryAvailable !== undefined ? { deliveryAvailable: ds.deliveryAvailable } : {}),
        ...(ds?.deliveryRadiusKm !== undefined ? { deliveryRadiusKm: ds.deliveryRadiusKm } : {}),
        ...(ds?.deliveryFee !== undefined ? { deliveryFee: ds.deliveryFee } : {}),
        ...(ds?.minOrderAmount !== undefined ? { minOrderAmount: ds.minOrderAmount } : {}),
        ...(ds?.prepTimeMinutes !== undefined ? { prepTimeMinutes: ds.prepTimeMinutes } : {}),
        ...(ds?.pickupInstructions !== undefined ? { pickupInstructions: ds.pickupInstructions } : {}),
        ...(ds?.deliveryMode !== undefined ? { deliveryMode: ds.deliveryMode } : {}),
        extraImages:
          cleanImages !== null
            ? cleanImages.map((img) => ({
                id: img.id,
                shopId: id,
                imageUrl: img.imageUrl,
                caption: img.caption,
                isPrimary: img.isPrimary,
                sortOrder: img.sortOrder,
              }))
            : undefined,
      });

      this.invalidateFacetsCache();
      return this.getShopById(id, true);
    }

    const db = this.sqlite;
    db.exec('BEGIN IMMEDIATE');
    try {
      db.prepare(
        `UPDATE shops SET
          name = ?, category_id = ?, category_name = ?, owner_name = ?, owner_email = ?,
          mobile_number = ?, email = ?, website = ?, description = ?, short_description = ?,
          opening_hours = ?, is_open_now = ?, status = ?, verification_status = ?, featured = ?, updated_at = ?
         WHERE id = ?`
      ).run(
        input.name.trim(),
        categoryId,
        categoryName,
        input.ownerName.trim(),
        (input.ownerEmail || input.email || existing.ownerEmail).trim(),
        input.mobileNumber.trim(),
        (input.email || '').trim(),
        website,
        input.description.trim(),
        shortDesc,
        input.openingHours.trim(),
        (input.isOpenNow ?? existing.isOpenNow) ? 1 : 0,
        nextStatus,
        nextVerificationStatus,
        (input.featured ?? existing.featured) ? 1 : 0,
        now,
        id
      );

      db.prepare(
        `INSERT INTO shop_locations (
          id, shop_id, address_line, state, district, city, area, pin_code,
          latitude, longitude, google_maps_url, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(shop_id) DO UPDATE SET
          address_line = excluded.address_line,
          state = excluded.state,
          district = excluded.district,
          city = excluded.city,
          area = excluded.area,
          pin_code = excluded.pin_code,
          latitude = excluded.latitude,
          longitude = excluded.longitude,
          google_maps_url = excluded.google_maps_url`
      ).run(
        existing.location?.id || `loc-${crypto.randomBytes(5).toString('hex')}`,
        id,
        input.location.addressLine.trim(),
        input.location.state.trim(),
        input.location.district.trim(),
        input.location.city.trim(),
        input.location.area.trim(),
        input.location.pinCode.trim(),
        lat,
        lng,
        mapsUrl,
        now
      );

      if (cleanImages !== null) {
        db.prepare('DELETE FROM shop_images WHERE shop_id = ?').run(id);
        const insertImg = db.prepare(
          `INSERT INTO shop_images (id, shop_id, image_url, caption, is_primary, sort_order, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        for (const img of cleanImages) {
          insertImg.run(img.id, id, img.imageUrl, img.caption, img.isPrimary ? 1 : 0, img.sortOrder, now);
        }
      }

      db.exec('COMMIT');
    } catch (err) {
      db.exec('ROLLBACK');
      throw new Error('Failed to update shop record', { cause: err });
    }

    this.upsertBusinessMeta(id, {
      ownerId: existing.ownerId,
      ownerName: input.ownerName.trim(),
      ownerEmail: (input.ownerEmail || input.email || existing.ownerEmail).trim(),
      email: (input.email || existing.email || '').trim(),
      shortDescription: shortDesc,
      isOpenNow: input.isOpenNow ?? existing.isOpenNow,
      featured: input.featured ?? existing.featured,
      googleMapsUrl: mapsUrl,
      ...(input.approvalStatus ? { approvalStatus: input.approvalStatus } : {}),
      profileCompletion: input.profileCompletion ?? profileMetrics.profileCompletion,
      ...(input.flagReason !== undefined ? { flagReason: input.flagReason } : {}),
      ...(input.gstNumber !== undefined ? { gstNumber: input.gstNumber.trim() } : {}),
      ...(input.logoUrl !== undefined ? { logoUrl } : {}),
      ...(input.openingTime !== undefined ? { openingTime: input.openingTime.trim() } : {}),
      ...(input.closingTime !== undefined ? { closingTime: input.closingTime.trim() } : {}),
      ...(ds?.deliveryEnabled !== undefined ? { deliveryEnabled: ds.deliveryEnabled } : {}),
      ...(ds?.pickupEnabled !== undefined ? { pickupEnabled: ds.pickupEnabled } : {}),
      ...(ds?.deliveryAvailable !== undefined ? { deliveryAvailable: ds.deliveryAvailable } : {}),
      ...(ds?.deliveryRadiusKm !== undefined ? { deliveryRadiusKm: ds.deliveryRadiusKm } : {}),
      ...(ds?.deliveryFee !== undefined ? { deliveryFee: ds.deliveryFee } : {}),
      ...(ds?.minOrderAmount !== undefined ? { minOrderAmount: ds.minOrderAmount } : {}),
      ...(ds?.prepTimeMinutes !== undefined ? { prepTimeMinutes: ds.prepTimeMinutes } : {}),
      ...(ds?.pickupInstructions !== undefined ? { pickupInstructions: ds.pickupInstructions } : {}),
      ...(ds?.deliveryMode !== undefined ? { deliveryMode: ds.deliveryMode } : {}),
    });

    this.invalidateFacetsCache();
    return this.getShopById(id, true);
  }

  async updateShopStatus(id: string, status: ShopStatus): Promise<ShopRecord | null> {
    const existing = await this.getShopById(id, true);
    if (!existing) return null;

    const nextApprovalStatus: VendorApprovalStatus | undefined =
      status === 'active'
        ? 'APPROVED'
        : status === 'rejected'
        ? 'REJECTED'
        : status === 'suspended' || status === 'inactive'
        ? 'SUSPENDED'
        : undefined;

    if (this.mode === 'supabase' && this.supabase) {
      let { error } = await this.supabase
        .from('businesses')
        .update({ status })
        .eq('id', id);

      if (error && status === 'suspended') {
        const retry = await this.supabase
          .from('businesses')
          .update({ status: 'inactive' })
          .eq('id', id);
        error = retry.error;
      }

      if (error) {
        console.error('Supabase updateShopStatus error:', error);
        return null;
      }
      if (nextApprovalStatus) {
        this.upsertBusinessMeta(id, {
          approvalStatus: nextApprovalStatus,
          ...(status === 'active' ? { flagReason: '' } : {}),
        });
      }
      this.invalidateFacetsCache();
      return this.getShopById(id, true);
    }

    const now = new Date().toISOString();
    const res = this.sqlite
      .prepare('UPDATE shops SET status = ?, updated_at = ? WHERE id = ?')
      .run(status, now, id);
    if (res.changes === 0) return null;
    if (nextApprovalStatus) {
      this.upsertBusinessMeta(id, {
        approvalStatus: nextApprovalStatus,
        ...(status === 'active' ? { flagReason: '' } : {}),
      });
    }
    this.invalidateFacetsCache();
    return this.getShopById(id, true);
  }

  async bulkUpdateShopStatus(
    ids: string[],
    status: ShopStatus
  ): Promise<{ updatedCount: number; failedCount: number; skippedCount: number }> {
    const uniqueIds = [...new Set(ids.map((x) => String(x || '').trim()).filter(Boolean))];
    if (uniqueIds.length === 0) {
      return { updatedCount: 0, failedCount: 0, skippedCount: 0 };
    }

    const nextApprovalStatus: VendorApprovalStatus | undefined =
      status === 'active'
        ? 'APPROVED'
        : status === 'rejected'
        ? 'REJECTED'
        : status === 'suspended' || status === 'inactive'
        ? 'SUSPENDED'
        : undefined;

    let updatedCount = 0;
    let failedCount = 0;

    if (this.mode === 'supabase' && this.supabase) {
      let foundCount = 0;

      for (let i = 0; i < uniqueIds.length; i += 200) {
        const chunk = uniqueIds.slice(i, i + 200);
        const { data: existingRows, error: fetchErr } = await this.supabase
          .from('businesses')
          .select('id')
          .in('id', chunk);

        if (fetchErr) {
          failedCount += chunk.length;
          continue;
        }
        const matchedIds = (existingRows || []).map((r: any) => String(r.id));
        foundCount += matchedIds.length;
        if (matchedIds.length === 0) continue;

        let { error } = await this.supabase
          .from('businesses')
          .update({ status })
          .in('id', matchedIds);

        if (error && status === 'suspended') {
          const retry = await this.supabase
            .from('businesses')
            .update({ status: 'inactive' })
            .in('id', matchedIds);
          error = retry.error;
        }

        if (error) {
          console.error('Supabase bulkUpdateShopStatus chunk error:', error);
          failedCount += matchedIds.length;
        } else {
          updatedCount += matchedIds.length;
          if (nextApprovalStatus) {
            for (const matchedId of matchedIds) {
              this.upsertBusinessMeta(matchedId, {
                approvalStatus: nextApprovalStatus,
                ...(status === 'active' ? { flagReason: '' } : {}),
              });
            }
          }
        }
      }

      const skippedCount = Math.max(0, uniqueIds.length - foundCount - failedCount);
      this.invalidateFacetsCache();
      return { updatedCount, failedCount, skippedCount };
    }

    const now = new Date().toISOString();
    const db = this.sqlite;
    const syncedIds: string[] = [];
    db.exec('BEGIN IMMEDIATE');
    try {
      const selectStmt = db.prepare('SELECT id FROM shops WHERE id = ?');
      const updateStmt = db.prepare('UPDATE shops SET status = ?, updated_at = ? WHERE id = ?');
      let foundCount = 0;
      for (const id of uniqueIds) {
        const row = selectStmt.get(id) as any;
        if (!row) continue;
        foundCount++;
        const res = updateStmt.run(status, now, id);
        if (res.changes > 0) {
          updatedCount++;
          syncedIds.push(id);
        }
      }
      db.exec('COMMIT');
      if (nextApprovalStatus) {
        for (const syncedId of syncedIds) {
          this.upsertBusinessMeta(syncedId, {
            approvalStatus: nextApprovalStatus,
            ...(status === 'active' ? { flagReason: '' } : {}),
          });
        }
      }
      this.invalidateFacetsCache();
      return {
        updatedCount,
        failedCount: 0,
        skippedCount: Math.max(0, uniqueIds.length - foundCount),
      };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  async toggleShopFeatured(id: string): Promise<ShopRecord | null> {
    const existing = await this.getShopById(id, true);
    if (!existing) return null;
    const next = !existing.featured;

    if (this.mode === 'supabase' && this.supabase) {
      this.upsertBusinessMeta(id, { featured: next });
      return this.getShopById(id, true);
    }

    const now = new Date().toISOString();
    this.sqlite
      .prepare('UPDATE shops SET featured = ?, updated_at = ? WHERE id = ?')
      .run(next ? 1 : 0, now, id);
    return this.getShopById(id, true);
  }

  async deleteShop(id: string): Promise<boolean> {
    if (this.mode === 'supabase' && this.supabase) {
      const { error, count } = await this.supabase
        .from('businesses')
        .delete({ count: 'exact' })
        .eq('id', id);
      if (error) {
        console.error('Supabase deleteShop error:', error);
        return false;
      }
      if ((count || 0) > 0) {
        this.sqlite.prepare('DELETE FROM business_meta WHERE business_id = ?').run(id);
        this.sqlite.prepare('DELETE FROM products WHERE shop_id = ?').run(id);
        this.sqlite.prepare('DELETE FROM offers WHERE shop_id = ?').run(id);
        this.sqlite.prepare('DELETE FROM customer_enquiries WHERE shop_id = ?').run(id);
        this.sqlite.prepare('DELETE FROM favorites WHERE shop_id = ?').run(id);
        this.sqlite.prepare('DELETE FROM reviews WHERE shop_id = ?').run(id);
        this.sqlite.prepare('DELETE FROM ownership_claims WHERE shop_id = ?').run(id);
        this.sqlite.prepare('DELETE FROM promotional_posts WHERE shop_id = ?').run(id);
        this.invalidateFacetsCache();
        return true;
      }
      return false;
    }

    const res = this.sqlite.prepare('DELETE FROM shops WHERE id = ?').run(id);
    if (res.changes > 0) {
      this.sqlite.prepare('DELETE FROM ownership_claims WHERE shop_id = ?').run(id);
      this.sqlite.prepare('DELETE FROM promotional_posts WHERE shop_id = ?').run(id);
      this.invalidateFacetsCache();
      return true;
    }
    return false;
  }

  async getLocationOptions(): Promise<{
    states: string[];
    districts: string[];
    cities: string[];
    areas: string[];
    pinCodes: string[];
  }> {
    if (this.mode === 'supabase' && this.supabase) {
      const rows = await this.fetchAllActiveSupabaseRows('state, district, city, area, pincode');
      const uniq = (arr: any[]) =>
        [...new Set(arr.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean))].sort();
      return {
        states: uniq(rows.map((r: any) => r.state)),
        districts: uniq(rows.map((r: any) => r.district)),
        cities: uniq(rows.map((r: any) => r.city)),
        areas: uniq(rows.map((r: any) => r.area)),
        pinCodes: uniq(rows.map((r: any) => r.pincode)),
      };
    }

    const rows = this.sqlite
      .prepare(
        `SELECT l.state, l.district, l.city, l.area, l.pin_code
         FROM shop_locations l
         INNER JOIN shops s ON s.id = l.shop_id
         WHERE s.status = 'active'`
      )
      .all() as any[];

    const uniq = (arr: any[]) =>
      [...new Set(arr.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean))].sort();
    return {
      states: uniq(rows.map((r) => r.state)),
      districts: uniq(rows.map((r) => r.district)),
      cities: uniq(rows.map((r) => r.city)),
      areas: uniq(rows.map((r) => r.area)),
      pinCodes: uniq(rows.map((r) => r.pin_code)),
    };
  }

  async inspectBusinessesSchema(): Promise<BusinessesSchemaInspection> {
    if (this.mode === 'supabase' && this.supabase) {
      try {
        const key = this.supabaseServiceKey || this.supabaseAuthKey;
        const res = await fetch(`${this.supabaseUrl}/rest/v1/`, {
          headers: { apikey: key, Authorization: `Bearer ${key}` },
        });
        if (!res.ok) {
          throw new Error(`Supabase OpenAPI schema request failed (${res.status})`);
        }
        const openapi = await res.json();
        const def = openapi?.definitions?.businesses;
        if (!def || !def.properties) {
          throw new Error('Table public.businesses was not found in Supabase schema');
        }
        const requiredSet = new Set<string>(Array.isArray(def.required) ? def.required : []);
        const columns: InspectedTableColumn[] = Object.entries(def.properties).map(
          ([colName, meta]: [string, any]) => {
            const desc = String(meta?.description || '');
            const hasDefault =
              meta?.default !== undefined ||
              desc.includes('Note:\nThis is a Primary Key') ||
              colName === 'id' ||
              colName === 'created_at';
            const isRequired = requiredSet.has(colName) && !hasDefault;
            return {
              name: colName,
              type: String(meta?.type || 'string'),
              format: meta?.format ? String(meta.format) : undefined,
              required: isRequired,
              nullable: !requiredSet.has(colName),
              hasDefault,
            };
          }
        );
        return {
          table: 'public.businesses',
          mode: 'supabase',
          columns,
        };
      } catch (err: any) {
        console.error('Supabase inspectBusinessesSchema error:', err);
        throw new Error(err?.message || 'Failed to inspect public.businesses columns', { cause: err });
      }
    }

    const pragmaRows = this.sqlite.prepare('PRAGMA table_info(shops)').all() as any[];
    const columns: InspectedTableColumn[] = pragmaRows.map((col) => ({
      name: String(col.name),
      type: String(col.type || 'TEXT').toLowerCase(),
      required: Boolean(col.notnull) && col.dflt_value === null && col.pk === 0,
      nullable: !col.notnull,
      hasDefault: col.dflt_value !== null || col.pk === 1,
    }));
    return {
      table: 'public.businesses',
      mode: 'sqlite',
      columns,
    };
  }

  private async getExistingOsmIdMap(): Promise<Map<string, string>> {
    const existingMap = new Map<string, string>();
    if (this.mode === 'supabase' && this.supabase) {
      const batchSize = 1000;
      for (let offset = 0; offset < 100000; offset += batchSize) {
        const { data: existingRows, error } = await this.supabase
          .from('businesses')
          .select('id, osm_id')
          .not('osm_id', 'is', null)
          .order('id', { ascending: true })
          .range(offset, offset + batchSize - 1);
        if (error) {
          console.error('Supabase getExistingOsmIdMap error:', error);
          throw new Error('Failed to check existing OSM records in public.businesses', {
            cause: error,
          });
        }
        if (!existingRows || existingRows.length === 0) break;
        for (const r of existingRows) {
          const key = String(r.osm_id || '').trim().toLowerCase();
          if (key) existingMap.set(key, String(r.id));
        }
        if (existingRows.length < batchSize) break;
      }
    } else {
      const rows = this.sqlite
        .prepare('SELECT id, osm_id FROM shops WHERE osm_id IS NOT NULL')
        .all() as { id: string; osm_id: string }[];
      for (const r of rows) {
        const key = String(r.osm_id || '').trim().toLowerCase();
        if (key) existingMap.set(key, String(r.id));
      }
    }
    return existingMap;
  }

  async previewOsmGeoJson(geojson: any): Promise<OsmPreviewResult> {
    const rawFeatures: any[] = Array.isArray(geojson)
      ? geojson
      : geojson?.type === 'FeatureCollection' && Array.isArray(geojson.features)
      ? geojson.features
      : geojson?.type === 'Feature'
      ? [geojson]
      : [];

    if (rawFeatures.length === 0) {
      throw new Error('GeoJSON contains no features. Please upload a valid FeatureCollection.');
    }

    const [schema, categories, existingDbMap] = await Promise.all([
      this.inspectBusinessesSchema(),
      this.listCategories(),
      this.getExistingOsmIdMap(),
    ]);
    const categoryNames = categories.map((c) => c.name);
    const seenInFile = new Set<string>();

    const items: OsmPreviewShop[] = [];
    let importableCount = 0;
    let duplicateCount = 0;
    let unnamedCount = 0;

    rawFeatures.forEach((feature, idx) => {
      if (!feature || typeof feature !== 'object') return;
      const props = (
        feature.properties && typeof feature.properties === 'object' ? feature.properties : {}
      ) as Record<string, any>;

      const name = String(
        props.name || props['name:en'] || props.brand || props.operator || ''
      ).trim();

      const { elementType, elementId, osmId } = extractOsmElementIdentifier(feature, props);
      const osmKey = osmId.trim().toLowerCase();

      let duplicateStatus: 'none' | 'existing_db' | 'duplicate_in_file' = 'none';
      let existingBusinessId: string | null = null;
      if (osmKey) {
        if (existingDbMap.has(osmKey)) {
          duplicateStatus = 'existing_db';
          existingBusinessId = existingDbMap.get(osmKey) || null;
        } else if (seenInFile.has(osmKey)) {
          duplicateStatus = 'duplicate_in_file';
        } else {
          seenInFile.add(osmKey);
        }
      }

      const osmTag = buildOsmTagSummary(props);
      const category = mapOsmTagsToCategoryName(props, categoryNames);
      const { lat, lng } = extractCoordinatesFromGeometry(feature.geometry);

      const houseNo = String(props['addr:housenumber'] || '').trim();
      const street = String(props['addr:street'] || props['addr:place'] || '').trim();
      const fullAddr = String(props['addr:full'] || '').trim();
      const area = String(
        props['addr:suburb'] ||
          props['addr:neighbourhood'] ||
          props['addr:locality'] ||
          props['addr:quarter'] ||
          props['addr:hamlet'] ||
          ''
      ).trim();
      const city = String(
        props['addr:city'] ||
          props['addr:town'] ||
          props['addr:village'] ||
          props['addr:municipality'] ||
          ''
      ).trim();
      const district = String(props['addr:district'] || props['addr:county'] || '').trim();
      const state = String(props['addr:state'] || props['addr:province'] || '').trim();
      const pincode = String(props['addr:postcode'] || '').trim();

      const streetLine = [houseNo, street].filter(Boolean).join(' ').trim();
      const address = fullAddr || streetLine;

      const phone = String(
        props.phone || props['contact:phone'] || props['contact:mobile'] || props.mobile || ''
      ).trim();
      const website = sanitizeExternalUrl(
        props.website || props['contact:website'] || props.url || ''
      );
      const openingHours = String(props.opening_hours || '').trim();
      const imageUrl = sanitizeImageUrl(props.image || props['image:url'] || '');
      const description = String(props.description || props.note || '').trim();

      let skipReason = '';
      if (!name || name.length < 2) {
        skipReason = 'Missing business name in GeoJSON';
        unnamedCount++;
      } else if (duplicateStatus === 'existing_db') {
        skipReason = `Already exists in public.businesses (${osmId})`;
        duplicateCount++;
      } else if (duplicateStatus === 'duplicate_in_file') {
        skipReason = `Duplicate element in uploaded file (${osmId})`;
        duplicateCount++;
      }

      const importable = !skipReason;
      if (importable) importableCount++;

      items.push({
        previewKey: osmId ? `${osmId}#${idx}` : `idx-${idx}`,
        elementType,
        elementId,
        osmId,
        name: name.slice(0, 140),
        osmTag,
        category,
        address,
        city,
        district,
        state,
        area,
        pincode,
        phone,
        website,
        openingHours,
        latitude: lat,
        longitude: lng,
        description: description.slice(0, 2000),
        imageUrl,
        duplicateStatus,
        existingBusinessId,
        importable,
        skipReason,
      });
    });

    return {
      schema,
      categories,
      totalFeatures: rawFeatures.length,
      importableCount,
      duplicateCount,
      unnamedCount,
      items,
    };
  }

  async importSelectedOsmShops(
    selectedItems: OsmSelectableItemInput[]
  ): Promise<OsmImportResult> {
    if (!Array.isArray(selectedItems) || selectedItems.length === 0) {
      throw new Error('Please select at least one shop to import.');
    }

    const [schema, categories, existingDbMap] = await Promise.all([
      this.inspectBusinessesSchema(),
      this.listCategories(),
      this.getExistingOsmIdMap(),
    ]);

    const columnMap = new Map(schema.columns.map((c) => [c.name, c]));
    const categoryNames = categories.map((c) => c.name);
    const categoriesByLowerName = new Map<string, { id: string; name: string }>();
    for (const c of categories) {
      categoriesByLowerName.set(c.name.trim().toLowerCase(), { id: c.id, name: c.name });
    }

    const seenInBatch = new Set<string>();
    let skippedDuplicates = 0;
    let skippedUnnamed = 0;
    const failedRecords: OsmImportFailedRecord[] = [];
    const candidatePayloads: {
      row: Record<string, any>;
      rawItem: OsmSelectableItemInput;
      osmId: string;
    }[] = [];

    for (const raw of selectedItems) {
      const name = typeof raw?.name === 'string' ? raw.name.trim().slice(0, 140) : '';
      const rawElementType =
        typeof raw?.elementType === 'string' ? raw.elementType.trim().toLowerCase() : '';
      const rawElementId = typeof raw?.elementId === 'string' ? raw.elementId.trim() : '';
      let osmId = typeof raw?.osmId === 'string' ? raw.osmId.trim() : '';
      if (!osmId && rawElementType && rawElementId) {
        osmId = `${rawElementType}/${rawElementId}`;
      }
      const osmKey = osmId.toLowerCase();

      if (!name || name.length < 2) {
        skippedUnnamed++;
        failedRecords.push({
          name: name || '(Unnamed)',
          osmId,
          reason: 'Missing business name (must be at least 2 characters)',
        });
        continue;
      }

      if (osmKey) {
        if (existingDbMap.has(osmKey) || seenInBatch.has(osmKey)) {
          skippedDuplicates++;
          continue;
        }
        seenInBatch.add(osmKey);
      }

      const requestedCat = typeof raw?.category === 'string' ? raw.category.trim() : '';
      const matchedCat = requestedCat
        ? categoryNames.find((c) => c.toLowerCase() === requestedCat.toLowerCase()) || requestedCat
        : '';

      const lat =
        raw?.latitude !== undefined && raw?.latitude !== null && Number.isFinite(Number(raw.latitude))
          ? Number(raw.latitude)
          : null;
      const lng =
        raw?.longitude !== undefined && raw?.longitude !== null && Number.isFinite(Number(raw.longitude))
          ? Number(raw.longitude)
          : null;

      if (lat !== null && (lat < -90 || lat > 90)) {
        failedRecords.push({ name, osmId, reason: 'Invalid latitude coordinate' });
        continue;
      }
      if (lng !== null && (lng < -180 || lng > 180)) {
        failedRecords.push({ name, osmId, reason: 'Invalid longitude coordinate' });
        continue;
      }

      const candidateValues: Record<string, any> = {
        name,
        category: matchedCat,
        address: typeof raw?.address === 'string' ? raw.address.trim() : '',
        city: typeof raw?.city === 'string' ? raw.city.trim() : '',
        district: typeof raw?.district === 'string' ? raw.district.trim() : '',
        state: typeof raw?.state === 'string' ? raw.state.trim() : '',
        area: typeof raw?.area === 'string' ? raw.area.trim() : '',
        pincode: typeof raw?.pincode === 'string' ? raw.pincode.trim() : '',
        phone: typeof raw?.phone === 'string' ? raw.phone.trim() : '',
        website: sanitizeExternalUrl(raw?.website),
        opening_hours: typeof raw?.openingHours === 'string' ? raw.openingHours.trim() : '',
        latitude: lat,
        longitude: lng,
        description: typeof raw?.description === 'string' ? raw.description.trim().slice(0, 2000) : '',
        image_url: sanitizeImageUrl(raw?.imageUrl),
        osm_id: osmId || null,
        data_source: 'osm',
        verification_status: 'unclaimed',
        status: 'pending',
      };

      // Map strictly to columns confirmed to exist in public.businesses
      const filteredRow: Record<string, any> = {};
      for (const [colName, val] of Object.entries(candidateValues)) {
        const colInfo = columnMap.get(colName);
        if (!colInfo) continue;
        if (typeof val === 'string') {
          if (val === '' && !colInfo.required) {
            filteredRow[colName] = null;
          } else {
            filteredRow[colName] = val;
          }
        } else {
          filteredRow[colName] = val;
        }
      }

      candidatePayloads.push({ row: filteredRow, rawItem: raw, osmId });
    }

    const importedShops: ShopRecord[] = [];
    const inspectedColumns = Object.keys(candidatePayloads[0]?.row || {});

    if (candidatePayloads.length > 0) {
      if (this.mode === 'supabase' && this.supabase) {
        const chunkSize = 100;
        for (let i = 0; i < candidatePayloads.length; i += chunkSize) {
          const chunkItems = candidatePayloads.slice(i, i + chunkSize);
          const { data: insertedRows, error } = await this.supabase
            .from('businesses')
            .insert(chunkItems.map((x) => x.row))
            .select('*');

          if (!error && insertedRows) {
            for (const row of insertedRows) {
              const mapped = this.mapSupabaseBusinessRow(
                row,
                categoriesByLowerName,
                undefined,
                [],
                []
              );
              this.upsertBusinessMeta(mapped.id, {
                originalSnapshot: buildOriginalSnapshotFromShop(mapped),
              });
              importedShops.push(this.mapSupabaseBusinessRow(
                row,
                categoriesByLowerName,
                this.getBusinessMetaMap([mapped.id]).get(mapped.id),
                [],
                []
              ));
            }
          } else {
            // Chunk failed: retry row-by-row so valid shops import and exact failures are captured
            for (const item of chunkItems) {
              const { data: singleRow, error: rowErr } = await this.supabase
                .from('businesses')
                .insert(item.row)
                .select('*')
                .single();
              if (rowErr || !singleRow) {
                failedRecords.push({
                  name: item.row.name || '(Unnamed)',
                  osmId: item.osmId,
                  reason: rowErr?.message || 'Database insert failed',
                });
              } else {
                const mapped = this.mapSupabaseBusinessRow(
                  singleRow,
                  categoriesByLowerName,
                  undefined,
                  [],
                  []
                );
                this.upsertBusinessMeta(mapped.id, {
                  originalSnapshot: buildOriginalSnapshotFromShop(mapped),
                });
                importedShops.push(
                  this.mapSupabaseBusinessRow(
                    singleRow,
                    categoriesByLowerName,
                    this.getBusinessMetaMap([mapped.id]).get(mapped.id),
                    [],
                    []
                  )
                );
              }
            }
          }
        }
      } else {
        for (const item of candidatePayloads) {
          try {
            const raw = item.rawItem;
            const catName = item.row.category || (raw.category || '').trim();
            const catObj = catName
              ? categories.find((c) => c.name.toLowerCase() === String(catName).toLowerCase()) ||
                categories[0]
              : categories.find((c) => c.name.toLowerCase() === 'other') || categories[0];
            const created = await this.createShop(
              {
                name: item.row.name,
                categoryId: catObj?.id || catName || '',
                ownerName: '',
                mobileNumber: typeof raw.phone === 'string' ? raw.phone.trim() : '',
                website: sanitizeExternalUrl(raw.website),
                description: typeof raw.description === 'string' ? raw.description.trim().slice(0, 2000) : '',
                openingHours: typeof raw.openingHours === 'string' ? raw.openingHours.trim() : '',
                status: 'pending',
                verificationStatus: 'unclaimed',
                dataSource: 'osm',
                osmId: item.osmId || undefined,
                location: {
                  addressLine: typeof raw.address === 'string' ? raw.address.trim() : '',
                  state: typeof raw.state === 'string' ? raw.state.trim() : '',
                  district: typeof raw.district === 'string' ? raw.district.trim() : '',
                  city: typeof raw.city === 'string' ? raw.city.trim() : '',
                  area: typeof raw.area === 'string' ? raw.area.trim() : '',
                  pinCode: typeof raw.pincode === 'string' ? raw.pincode.trim() : '',
                  latitude:
                    raw.latitude !== undefined && raw.latitude !== null && Number.isFinite(Number(raw.latitude))
                      ? Number(raw.latitude)
                      : null,
                  longitude:
                    raw.longitude !== undefined && raw.longitude !== null && Number.isFinite(Number(raw.longitude))
                      ? Number(raw.longitude)
                      : null,
                },
                images: sanitizeImageUrl(raw.imageUrl)
                  ? [{ imageUrl: sanitizeImageUrl(raw.imageUrl), isPrimary: true }]
                  : [],
              },
              { statusOverride: 'pending', dataSource: 'osm' }
            );
            importedShops.push(created);
          } catch (err: any) {
            failedRecords.push({
              name: item.row.name || '(Unnamed)',
              osmId: item.osmId,
              reason: err?.message || 'Insert failed',
            });
          }
        }
      }
      this.invalidateFacetsCache();
    }

    return {
      totalFeatures: selectedItems.length,
      totalRequested: selectedItems.length,
      importedCount: importedShops.length,
      failedCount: failedRecords.length,
      skippedDuplicates,
      skippedUnnamed,
      failedRecords,
      inspectedColumns,
      importedShops,
    };
  }

  async importOsmGeoJson(
    geojson: any,
    defaults: {
      city?: string;
      area?: string;
      district?: string;
      state?: string;
      pinCode?: string;
      fallbackCategory?: string;
    } = {}
  ): Promise<OsmImportResult> {
    const preview = await this.previewOsmGeoJson(geojson);
    const selectable: OsmSelectableItemInput[] = preview.items
      .filter((item) => item.importable)
      .map((item) => ({
        elementType: item.elementType,
        elementId: item.elementId,
        osmId: item.osmId,
        name: item.name,
        category: item.category || defaults.fallbackCategory || '',
        address: item.address,
        city: item.city || defaults.city || '',
        district: item.district || defaults.district || '',
        state: item.state || defaults.state || '',
        area: item.area || defaults.area || '',
        pincode: item.pincode || defaults.pinCode || '',
        phone: item.phone,
        website: item.website,
        openingHours: item.openingHours,
        latitude: item.latitude,
        longitude: item.longitude,
        description: item.description,
        imageUrl: item.imageUrl,
      }));

    if (selectable.length === 0) {
      return {
        totalFeatures: preview.totalFeatures,
        totalRequested: 0,
        importedCount: 0,
        failedCount: 0,
        skippedDuplicates: preview.duplicateCount,
        skippedUnnamed: preview.unnamedCount,
        failedRecords: [],
        inspectedColumns: preview.schema.columns.map((c) => c.name),
        importedShops: [],
      };
    }

    const res = await this.importSelectedOsmShops(selectable);
    return {
      ...res,
      totalFeatures: preview.totalFeatures,
      skippedDuplicates: res.skippedDuplicates + preview.duplicateCount,
      skippedUnnamed: res.skippedUnnamed + preview.unnamedCount,
    };
  }

  // ---------------- PRODUCTS (auxiliary persistence) ----------------

  async createProduct(
    shopId: string,
    data: {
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
    }
  ): Promise<ProductRecord> {
    const id = `prod-${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    const stockQty =
      data.stockQty !== undefined && Number.isFinite(Number(data.stockQty))
        ? Math.max(0, Math.floor(Number(data.stockQty)))
        : data.availability === 'Out of stock'
        ? 0
        : 10;
    const priceAmount =
      data.priceAmount !== undefined && data.priceAmount !== null && Number.isFinite(Number(data.priceAmount))
        ? Number(Number(data.priceAmount).toFixed(2))
        : parseNumericPrice(data.price);
    const requestedAvail = data.availability || 'In stock';
    const finalAvail: 'In stock' | 'Enquiry only' | 'Out of stock' =
      stockQty <= 0 && requestedAvail !== 'Enquiry only'
        ? 'Out of stock'
        : stockQty > 0 && requestedAvail === 'Out of stock'
        ? 'In stock'
        : requestedAvail;
    const autoUnavailable = finalAvail === 'Out of stock' || stockQty <= 0;

    const record: ProductRecord = {
      id,
      shopId,
      name: data.name.trim(),
      description: (data.description || '').trim(),
      category: (data.category || 'General').trim(),
      brand: (data.brand || '').trim(),
      unit: (data.unit || '').trim(),
      price: data.price.trim() || (priceAmount !== null ? formatRupeePrice(priceAmount) : ''),
      priceAmount,
      stockQty,
      sku: (data.sku || '').trim(),
      autoUnavailable,
      availability: finalAvail,
      imageUrl: sanitizeImageUrl(data.imageUrl),
      views: 0,
      createdAt: now,
    };

    this.sqlite
      .prepare(
        `INSERT INTO products (id, shop_id, name, description, category, brand, unit, price, price_amount, stock_qty, sku, auto_unavailable, availability, image_url, views, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      )
      .run(
        record.id,
        record.shopId,
        record.name,
        record.description,
        record.category,
        record.brand || '',
        record.unit || '',
        record.price,
        record.priceAmount ?? null,
        record.stockQty ?? 0,
        record.sku || '',
        autoUnavailable ? 1 : 0,
        record.availability,
        record.imageUrl,
        record.createdAt
      );
    return record;
  }

  async updateProduct(
    productId: string,
    shopId: string | null,
    data: {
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
    }
  ): Promise<ProductRecord | null> {
    const cleanImg = sanitizeImageUrl(data.imageUrl);
    const db = this.sqlite;
    const existingRow = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as any;
    if (!existingRow) return null;
    if (shopId && existingRow.shop_id !== shopId) return null;

    const stockQty =
      data.stockQty !== undefined && Number.isFinite(Number(data.stockQty))
        ? Math.max(0, Math.floor(Number(data.stockQty)))
        : data.availability === 'Out of stock'
        ? 0
        : Number(existingRow.stock_qty ?? 10);
    const priceAmount =
      data.priceAmount !== undefined && data.priceAmount !== null && Number.isFinite(Number(data.priceAmount))
        ? Number(Number(data.priceAmount).toFixed(2))
        : parseNumericPrice(data.price);
    const requestedAvail = data.availability || existingRow.availability || 'In stock';
    const finalAvail: 'In stock' | 'Enquiry only' | 'Out of stock' =
      stockQty <= 0 && requestedAvail !== 'Enquiry only'
        ? 'Out of stock'
        : stockQty > 0 && requestedAvail === 'Out of stock'
        ? 'In stock'
        : requestedAvail;
    const autoUnavailable = finalAvail === 'Out of stock' || stockQty <= 0;

    const sql = shopId
      ? 'UPDATE products SET name = ?, description = ?, category = ?, brand = ?, unit = ?, price = ?, price_amount = ?, stock_qty = ?, sku = ?, auto_unavailable = ?, availability = ?, image_url = ? WHERE id = ? AND shop_id = ?'
      : 'UPDATE products SET name = ?, description = ?, category = ?, brand = ?, unit = ?, price = ?, price_amount = ?, stock_qty = ?, sku = ?, auto_unavailable = ?, availability = ?, image_url = ? WHERE id = ?';
    const args = shopId
      ? [
          data.name.trim(),
          (data.description || '').trim(),
          (data.category || 'General').trim(),
          (data.brand || '').trim(),
          (data.unit || '').trim(),
          data.price.trim() || (priceAmount !== null ? formatRupeePrice(priceAmount) : ''),
          priceAmount,
          stockQty,
          (data.sku || '').trim(),
          autoUnavailable ? 1 : 0,
          finalAvail,
          cleanImg,
          productId,
          shopId,
        ]
      : [
          data.name.trim(),
          (data.description || '').trim(),
          (data.category || 'General').trim(),
          (data.brand || '').trim(),
          (data.unit || '').trim(),
          data.price.trim() || (priceAmount !== null ? formatRupeePrice(priceAmount) : ''),
          priceAmount,
          stockQty,
          (data.sku || '').trim(),
          autoUnavailable ? 1 : 0,
          finalAvail,
          cleanImg,
          productId,
        ];
    const res = db.prepare(sql).run(...args);
    if (res.changes === 0) return null;
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as any;
    return {
      id: row.id,
      shopId: row.shop_id,
      name: row.name,
      description: row.description || '',
      category: row.category || 'General',
      brand: row.brand || '',
      unit: row.unit || '',
      price: row.price,
      priceAmount:
        row.price_amount !== null && row.price_amount !== undefined
          ? Number(row.price_amount)
          : parseNumericPrice(row.price),
      stockQty: Number(row.stock_qty ?? 0),
      sku: row.sku || '',
      autoUnavailable: Boolean(row.auto_unavailable),
      availability: row.availability,
      imageUrl: row.image_url || '',
      views: Number(row.views || 0),
      createdAt: row.created_at,
    };
  }

  async updateProductStock(
    productId: string,
    shopId: string | null,
    stockQtyInput: number
  ): Promise<ProductRecord | null> {
    const stockQty = Math.max(0, Math.floor(Number(stockQtyInput)));
    const db = this.sqlite;
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as any;
    if (!existing) return null;
    if (shopId && existing.shop_id !== shopId) return null;

    const nextAvail: 'In stock' | 'Enquiry only' | 'Out of stock' =
      stockQty <= 0
        ? 'Out of stock'
        : existing.availability === 'Out of stock'
        ? 'In stock'
        : existing.availability || 'In stock';
    const autoUnavailable = stockQty <= 0 ? 1 : 0;

    db.prepare('UPDATE products SET stock_qty = ?, availability = ?, auto_unavailable = ? WHERE id = ?').run(
      stockQty,
      nextAvail,
      autoUnavailable,
      productId
    );
    const row = db.prepare('SELECT * FROM products WHERE id = ?').get(productId) as any;
    return {
      id: row.id,
      shopId: row.shop_id,
      name: row.name,
      description: row.description || '',
      category: row.category || 'General',
      brand: row.brand || '',
      unit: row.unit || '',
      price: row.price,
      priceAmount:
        row.price_amount !== null && row.price_amount !== undefined
          ? Number(row.price_amount)
          : parseNumericPrice(row.price),
      stockQty: Number(row.stock_qty ?? 0),
      sku: row.sku || '',
      autoUnavailable: Boolean(row.auto_unavailable),
      availability: row.availability,
      imageUrl: row.image_url || '',
      views: Number(row.views || 0),
      createdAt: row.created_at,
    };
  }

  async deleteProduct(productId: string, shopId: string | null): Promise<boolean> {
    const res = shopId
      ? this.sqlite.prepare('DELETE FROM products WHERE id = ? AND shop_id = ?').run(productId, shopId)
      : this.sqlite.prepare('DELETE FROM products WHERE id = ?').run(productId);
    return res.changes > 0;
  }

  // ---------------- OFFERS & FAVORITE OFFERS ----------------

  private mapOfferRow(o: any, extras?: Partial<OfferRecord>): OfferRecord {
    const todayStr = new Date().toISOString().slice(0, 10);
    const isExpired = Boolean(
      o.valid_until_date && String(o.valid_until_date).slice(0, 10) < todayStr
    );
    const rawStatus = (o.status || 'Active') as OfferRecord['status'];
    const effectiveStatus: OfferRecord['status'] =
      isExpired && rawStatus === 'Active' ? 'Expired' : rawStatus;

    return {
      id: String(o.id),
      shopId: String(o.shop_id),
      title: String(o.title),
      description: String(o.description || ''),
      code: String(o.code || ''),
      badgeText: String(o.badge_text || 'Special Offer'),
      imageUrl: String(o.image_url || ''),
      originalPrice:
        o.original_price !== null && o.original_price !== undefined
          ? Number(o.original_price)
          : null,
      discountedPrice:
        o.discounted_price !== null && o.discounted_price !== undefined
          ? Number(o.discounted_price)
          : null,
      startDate: String(o.start_date || ''),
      validUntilDate: String(o.valid_until_date || ''),
      offerCategory: String(o.offer_category || ''),
      status: effectiveStatus,
      isExpired,
      createdAt: String(o.created_at),
      ...extras,
    };
  }

  async createOffer(
    shopId: string,
    data: {
      title: string;
      code: string;
      validUntilDate: string;
      description?: string;
      badgeText?: string;
      imageUrl?: string;
      originalPrice?: number | null;
      discountedPrice?: number | null;
      startDate?: string;
      offerCategory?: string;
    }
  ): Promise<OfferRecord> {
    const orig =
      data.originalPrice !== undefined && data.originalPrice !== null && Number.isFinite(Number(data.originalPrice))
        ? Number(Number(data.originalPrice).toFixed(2))
        : null;
    const disc =
      data.discountedPrice !== undefined && data.discountedPrice !== null && Number.isFinite(Number(data.discountedPrice))
        ? Number(Number(data.discountedPrice).toFixed(2))
        : null;
    if (orig !== null && disc !== null && disc > orig) {
      throw new Error('Discounted price cannot exceed original price');
    }
    const startDate = (data.startDate || '').trim().slice(0, 10);
    const validUntilDate = (data.validUntilDate || '2026-12-31').trim().slice(0, 10);
    if (startDate && validUntilDate && validUntilDate < startDate) {
      throw new Error('Expiry date must be on or after the start date');
    }

    const id = `off-${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    const imageUrl = sanitizeImageUrl(data.imageUrl);
    const offerCategory = (data.offerCategory || '').trim();

    this.sqlite
      .prepare(
        `INSERT INTO offers (
          id, shop_id, title, description, code, badge_text,
          image_url, original_price, discounted_price, start_date, offer_category,
          valid_until_date, status, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?)`
      )
      .run(
        id,
        shopId,
        data.title.trim(),
        (data.description || '').trim(),
        data.code.trim().toUpperCase(),
        (data.badgeText || 'Special Offer').trim(),
        imageUrl,
        orig,
        disc,
        startDate,
        offerCategory,
        validUntilDate,
        now
      );
    const row = this.sqlite.prepare('SELECT * FROM offers WHERE id = ?').get(id) as any;
    return this.mapOfferRow(row);
  }

  async updateOffer(
    offerId: string,
    shopId: string | null,
    data: {
      title: string;
      code: string;
      validUntilDate: string;
      description?: string;
      badgeText?: string;
      imageUrl?: string;
      originalPrice?: number | null;
      discountedPrice?: number | null;
      startDate?: string;
      offerCategory?: string;
    }
  ): Promise<OfferRecord | null> {
    const db = this.sqlite;
    const orig =
      data.originalPrice !== undefined && data.originalPrice !== null && Number.isFinite(Number(data.originalPrice))
        ? Number(Number(data.originalPrice).toFixed(2))
        : null;
    const disc =
      data.discountedPrice !== undefined && data.discountedPrice !== null && Number.isFinite(Number(data.discountedPrice))
        ? Number(Number(data.discountedPrice).toFixed(2))
        : null;
    if (orig !== null && disc !== null && disc > orig) {
      throw new Error('Discounted price cannot exceed original price');
    }
    const startDate = (data.startDate || '').trim().slice(0, 10);
    const validUntilDate = (data.validUntilDate || '2026-12-31').trim().slice(0, 10);
    if (startDate && validUntilDate && validUntilDate < startDate) {
      throw new Error('Expiry date must be on or after the start date');
    }
    const imageUrl = sanitizeImageUrl(data.imageUrl);
    const offerCategory = (data.offerCategory || '').trim();

    const sql = shopId
      ? "UPDATE offers SET title = ?, code = ?, valid_until_date = ?, description = ?, badge_text = ?, image_url = ?, original_price = ?, discounted_price = ?, start_date = ?, offer_category = ?, status = 'Active' WHERE id = ? AND shop_id = ?"
      : "UPDATE offers SET title = ?, code = ?, valid_until_date = ?, description = ?, badge_text = ?, image_url = ?, original_price = ?, discounted_price = ?, start_date = ?, offer_category = ?, status = 'Active' WHERE id = ?";
    const args = shopId
      ? [
          data.title.trim(),
          data.code.trim().toUpperCase(),
          validUntilDate,
          (data.description || '').trim(),
          (data.badgeText || 'Special Offer').trim(),
          imageUrl,
          orig,
          disc,
          startDate,
          offerCategory,
          offerId,
          shopId,
        ]
      : [
          data.title.trim(),
          data.code.trim().toUpperCase(),
          validUntilDate,
          (data.description || '').trim(),
          (data.badgeText || 'Special Offer').trim(),
          imageUrl,
          orig,
          disc,
          startDate,
          offerCategory,
          offerId,
        ];
    const res = db.prepare(sql).run(...args);
    if (res.changes === 0) return null;
    const row = db.prepare('SELECT * FROM offers WHERE id = ?').get(offerId) as any;
    return this.mapOfferRow(row);
  }

  async toggleOfferStatus(offerId: string, shopId: string | null): Promise<OfferRecord | null> {
    const db = this.sqlite;
    const existing = (
      shopId
        ? db.prepare('SELECT * FROM offers WHERE id = ? AND shop_id = ?').get(offerId, shopId)
        : db.prepare('SELECT * FROM offers WHERE id = ?').get(offerId)
    ) as any;
    if (!existing) return null;
    const next = existing.status === 'Active' ? 'Paused' : 'Active';
    db.prepare('UPDATE offers SET status = ? WHERE id = ?').run(next, offerId);
    const row = db.prepare('SELECT * FROM offers WHERE id = ?').get(offerId) as any;
    return this.mapOfferRow(row);
  }

  async deleteOffer(offerId: string, shopId: string | null): Promise<boolean> {
    const res = shopId
      ? this.sqlite.prepare('DELETE FROM offers WHERE id = ? AND shop_id = ?').run(offerId, shopId)
      : this.sqlite.prepare('DELETE FROM offers WHERE id = ?').run(offerId);
    if (res.changes > 0) {
      this.sqlite.prepare('DELETE FROM favorite_offers WHERE offer_id = ?').run(offerId);
    }
    return res.changes > 0;
  }

  async listActiveOffers(): Promise<(OfferRecord & { shopName: string })[]> {
    const todayStr = new Date().toISOString().slice(0, 10);
    const offerRows = (
      this.sqlite
        .prepare("SELECT * FROM offers WHERE status = 'Active' ORDER BY created_at DESC")
        .all() as any[]
    ).filter((o) => !o.valid_until_date || String(o.valid_until_date).slice(0, 10) >= todayStr);

    if (offerRows.length === 0) return [];

    if (this.mode === 'supabase' && this.supabase) {
      const shopIds = [...new Set(offerRows.map((o) => o.shop_id))];
      const { data: activeBiz } = await this.supabase
        .from('businesses')
        .select('id, name, status')
        .in('id', shopIds)
        .eq('status', 'active');
      const activeMap = new Map<string, string>();
      for (const b of activeBiz || []) {
        activeMap.set(String(b.id), String(b.name));
      }
      return offerRows
        .filter((o) => activeMap.has(o.shop_id))
        .map((o) =>
          this.mapOfferRow(o, {
            shopName: activeMap.get(o.shop_id) || 'Local Shop',
          }) as OfferRecord & { shopName: string }
        );
    }

    const rows = this.sqlite
      .prepare(
        `SELECT o.*, s.name AS shop_name
         FROM offers o
         INNER JOIN shops s ON s.id = o.shop_id
         WHERE o.status = 'Active' AND s.status = 'active'
         ORDER BY o.created_at DESC`
      )
      .all() as any[];

    return rows
      .filter((o) => !o.valid_until_date || String(o.valid_until_date).slice(0, 10) >= todayStr)
      .map((o) => this.mapOfferRow(o, { shopName: o.shop_name }) as OfferRecord & { shopName: string });
  }

  async listFavoriteOfferIds(userId: string): Promise<string[]> {
    const rows = this.sqlite
      .prepare('SELECT offer_id FROM favorite_offers WHERE user_id = ? ORDER BY created_at DESC')
      .all(userId) as { offer_id: string }[];
    return rows.map((r) => String(r.offer_id));
  }

  async toggleFavoriteOffer(userId: string, offerId: string): Promise<string[]> {
    const existing = this.sqlite
      .prepare('SELECT id FROM favorite_offers WHERE user_id = ? AND offer_id = ?')
      .get(userId, offerId) as { id?: string } | undefined;
    if (existing?.id) {
      this.sqlite.prepare('DELETE FROM favorite_offers WHERE id = ?').run(existing.id);
    } else {
      const offer = this.sqlite.prepare('SELECT id FROM offers WHERE id = ?').get(offerId);
      if (!offer) {
        throw new Error('Offer not found');
      }
      this.sqlite
        .prepare('INSERT INTO favorite_offers (id, user_id, offer_id, created_at) VALUES (?, ?, ?, ?)')
        .run(`favoff-${crypto.randomBytes(5).toString('hex')}`, userId, offerId, new Date().toISOString());
    }
    return this.listFavoriteOfferIds(userId);
  }

  async listFavoriteOffers(userId: string): Promise<OfferRecord[]> {
    const ids = await this.listFavoriteOfferIds(userId);
    if (ids.length === 0) return [];
    const rows = this.sqlite
      .prepare(`SELECT * FROM offers WHERE id IN (${ids.map(() => '?').join(',')}) ORDER BY created_at DESC`)
      .all(...ids) as any[];
    const shopIds = [...new Set(rows.map((r) => String(r.shop_id)))];
    const shopMap = new Map<string, ShopRecord>();
    await Promise.all(
      shopIds.map(async (sid) => {
        const shop = await this.getShopById(sid, true);
        if (shop) shopMap.set(sid, shop);
      })
    );
    return rows.map((o) => {
      const shop = shopMap.get(String(o.shop_id));
      return this.mapOfferRow(o, {
        shopName: shop?.name || 'Local Shop',
        shopCity: shop?.location?.city || '',
        shopArea: shop?.location?.area || '',
        shopCategoryName: shop?.categoryName || '',
        shopOwnershipStatus: shop?.ownershipStatus,
        shopMobile: shop?.mobileNumber || '',
      });
    });
  }

  // ---------------- CUSTOMER ENQUIRIES ----------------

  private mapEnquiryRow(e: any): CustomerEnquiryRecord {
    const rawStatus = String(e.status || 'New');
    const normalizedStatus: EnquiryStatus =
      rawStatus === 'Replied'
        ? 'Responded'
        : rawStatus === 'Pending' || rawStatus === 'Responded' || rawStatus === 'Closed'
        ? rawStatus
        : 'New';
    return {
      id: String(e.id),
      shopId: String(e.shop_id),
      shopName: String(e.shop_name || ''),
      customerId: e.customer_id || null,
      customerName: String(e.customer_name || ''),
      customerContact: String(e.customer_contact || ''),
      productId: e.product_id || null,
      productName: String(e.product_name || ''),
      topic: String(e.topic || ''),
      message: String(e.message || ''),
      status: normalizedStatus,
      replyMessage: String(e.reply_message || ''),
      createdAt: String(e.created_at),
      repliedAt: e.replied_at || null,
      closedAt: e.closed_at || null,
    };
  }

  async createEnquiry(input: {
    shopId: string;
    customerId?: string | null;
    customerName: string;
    customerContact: string;
    productId?: string | null;
    productName?: string;
    topic: string;
    message: string;
  }): Promise<CustomerEnquiryRecord> {
    const shop = await this.getShopById(input.shopId, false);
    if (!shop) {
      throw new Error('Shop not found or inactive');
    }
    let resolvedProductId: string | null = input.productId ? String(input.productId).trim() : null;
    let resolvedProductName = (input.productName || '').trim();
    if (resolvedProductId && !resolvedProductName) {
      const prod = this.sqlite
        .prepare('SELECT id, name FROM products WHERE id = ? AND shop_id = ?')
        .get(resolvedProductId, shop.id) as { id?: string; name?: string } | undefined;
      if (prod?.name) {
        resolvedProductName = prod.name;
      } else {
        resolvedProductId = null;
      }
    }

    const id = `enq-${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();

    const record: CustomerEnquiryRecord = {
      id,
      shopId: shop.id,
      shopName: shop.name,
      customerId: input.customerId || null,
      customerName: input.customerName.trim(),
      customerContact: input.customerContact.trim(),
      productId: resolvedProductId,
      productName: resolvedProductName,
      topic: input.topic.trim() || (resolvedProductName ? `Enquiry: ${resolvedProductName}` : `Enquiry for ${shop.name}`),
      message: input.message.trim(),
      status: 'New',
      replyMessage: '',
      createdAt: now,
      repliedAt: null,
      closedAt: null,
    };

    this.sqlite
      .prepare(
        `INSERT INTO customer_enquiries (
          id, shop_id, shop_name, customer_id, customer_name, customer_contact,
          product_id, product_name, topic, message, status, reply_message, created_at, replied_at, closed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, NULL, NULL)`
      )
      .run(
        record.id,
        record.shopId,
        record.shopName,
        record.customerId ?? null,
        record.customerName,
        record.customerContact,
        record.productId ?? null,
        record.productName ?? '',
        record.topic,
        record.message,
        record.status,
        record.createdAt
      );

    await this.recordUserEvent({
      eventType: 'enquiry',
      shopId: shop.id,
      productId: record.productId,
      categoryName: shop.categoryName,
      city: shop.location?.city || '',
      area: shop.location?.area || '',
      pinCode: shop.location?.pinCode || '',
      actorRole: input.customerId ? 'customer' : 'anonymous',
    });

    return record;
  }

  async listEnquiries(filter: {
    shopId?: string;
    customerId?: string;
    customerEmail?: string;
  }): Promise<CustomerEnquiryRecord[]> {
    const db = this.sqlite;
    const conditions: string[] = [];
    const params: any[] = [];
    if (filter.shopId) {
      conditions.push('shop_id = ?');
      params.push(filter.shopId);
    }
    if (filter.customerId && filter.customerEmail) {
      conditions.push('(customer_id = ? OR LOWER(customer_contact) = LOWER(?))');
      params.push(filter.customerId, filter.customerEmail);
    } else if (filter.customerId) {
      conditions.push('customer_id = ?');
      params.push(filter.customerId);
    } else if (filter.customerEmail) {
      conditions.push('LOWER(customer_contact) = LOWER(?)');
      params.push(filter.customerEmail);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = db
      .prepare(`SELECT * FROM customer_enquiries ${whereClause} ORDER BY created_at DESC`)
      .all(...params) as any[];
    return rows.map((e) => this.mapEnquiryRow(e));
  }

  async replyToEnquiry(
    enquiryId: string,
    shopId: string | null,
    replyMessage: string
  ): Promise<CustomerEnquiryRecord | null> {
    const now = new Date().toISOString();
    const db = this.sqlite;
    const res = shopId
      ? db
          .prepare(
            "UPDATE customer_enquiries SET status = 'Responded', reply_message = ?, replied_at = ? WHERE id = ? AND shop_id = ?"
          )
          .run(replyMessage.trim(), now, enquiryId, shopId)
      : db
          .prepare(
            "UPDATE customer_enquiries SET status = 'Responded', reply_message = ?, replied_at = ? WHERE id = ?"
          )
          .run(replyMessage.trim(), now, enquiryId);
    if (res.changes === 0) return null;
    const e = db.prepare('SELECT * FROM customer_enquiries WHERE id = ?').get(enquiryId) as any;
    return this.mapEnquiryRow(e);
  }

  async updateEnquiryStatus(
    enquiryId: string,
    shopId: string,
    status: EnquiryStatus
  ): Promise<CustomerEnquiryRecord | null> {
    const db = this.sqlite;
    const now = new Date().toISOString();
    const res =
      status === 'Responded'
        ? db
            .prepare(
              "UPDATE customer_enquiries SET status = 'Responded', replied_at = COALESCE(replied_at, ?), closed_at = NULL WHERE id = ? AND shop_id = ?"
            )
            .run(now, enquiryId, shopId)
        : status === 'Closed'
        ? db
            .prepare(
              "UPDATE customer_enquiries SET status = 'Closed', replied_at = COALESCE(replied_at, ?), closed_at = COALESCE(closed_at, ?) WHERE id = ? AND shop_id = ?"
            )
            .run(now, now, enquiryId, shopId)
        : db
            .prepare(
              'UPDATE customer_enquiries SET status = ?, closed_at = NULL WHERE id = ? AND shop_id = ?'
            )
            .run(status, enquiryId, shopId);
    if (res.changes === 0) return null;
    const e = db.prepare('SELECT * FROM customer_enquiries WHERE id = ?').get(enquiryId) as any;
    return this.mapEnquiryRow(e);
  }

  // ---------------- PROFILES, AUTH & ROLES ----------------

  private mapProfileRow(row: any): UserRecord {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role as UserRole,
      phone: row.phone || '',
      state: row.state || '',
      district: row.district || '',
      city: row.city || '',
      area: row.area || '',
      pinCode: row.pin_code || '',
      notifyOffers: Boolean(row.notify_offers),
      status: row.status === 'Suspended' ? 'Suspended' : 'Active',
      createdAt: row.created_at,
      updatedAt: row.updated_at || row.created_at,
    };
  }

  private upsertLocalProfileRow(profile: {
    id: string;
    name: string;
    email: string;
    role: UserRole;
    phone?: string;
    state?: string;
    district?: string;
    city?: string;
    area?: string;
    pinCode?: string;
    notifyOffers?: boolean;
    status?: 'Active' | 'Suspended';
    createdAt?: string;
    updatedAt?: string;
  }): UserRecord {
    const now = new Date().toISOString();
    const createdAt = profile.createdAt || now;
    const updatedAt = profile.updatedAt || now;
    this.sqlite
      .prepare(
        `INSERT INTO profiles (
          id, name, email, password_hash, role, phone, state, district, city, area, pin_code,
          notify_offers, status, created_at, updated_at
        ) VALUES (?, ?, ?, '', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          email = excluded.email,
          role = excluded.role,
          phone = excluded.phone,
          state = excluded.state,
          district = excluded.district,
          city = excluded.city,
          area = excluded.area,
          pin_code = excluded.pin_code,
          notify_offers = excluded.notify_offers,
          status = excluded.status,
          updated_at = excluded.updated_at`
      )
      .run(
        profile.id,
        profile.name,
        profile.email.toLowerCase(),
        profile.role,
        profile.phone || '',
        profile.state || '',
        profile.district || '',
        profile.city || '',
        profile.area || '',
        profile.pinCode || '',
        profile.notifyOffers ?? false ? 1 : 0,
        profile.status === 'Suspended' ? 'Suspended' : 'Active',
        createdAt,
        updatedAt
      );
    const row = this.sqlite.prepare('SELECT * FROM profiles WHERE id = ?').get(profile.id) as any;
    return this.mapProfileRow(row);
  }

  async countAdmins(): Promise<number> {
    if (this.mode === 'supabase' && this.supabase) {
      if (await this.hasSupabaseTable('profiles')) {
        const { count } = await this.supabase
          .from('profiles')
          .select('id', { count: 'exact', head: true })
          .eq('role', 'admin');
        if ((count || 0) > 0) return count || 0;
      }

      const localRow = this.sqlite
        .prepare("SELECT COUNT(*) AS count FROM profiles WHERE role = 'admin'")
        .get() as { count: number };
      if (localRow.count > 0) return localRow.count;

      try {
        const { data } = await this.supabase.auth.admin.listUsers({ page: 1, perPage: 200 });
        const authAdmins = (data?.users || []).filter(
          (u) => String(u.app_metadata?.role || '').toLowerCase() === 'admin'
        );
        return authAdmins.length;
      } catch {
        return 0;
      }
    }

    const row = this.sqlite
      .prepare("SELECT COUNT(*) AS count FROM profiles WHERE role = 'admin'")
      .get() as { count: number };
    return row.count;
  }

  async getUserByEmail(email: string): Promise<(UserRecord & { passwordHash: string }) | null> {
    const normalized = email.trim().toLowerCase();
    if (await this.hasSupabaseTable('profiles')) {
      const { data } = await this.supabase!
        .from('profiles')
        .select('*')
        .ilike('email', normalized)
        .maybeSingle();
      if (data) return { ...this.mapProfileRow(data), passwordHash: data.password_hash || '' };
    }

    const row = this.sqlite
      .prepare('SELECT * FROM profiles WHERE LOWER(email) = LOWER(?)')
      .get(normalized) as any;
    if (!row) return null;
    return { ...this.mapProfileRow(row), passwordHash: row.password_hash || '' };
  }

  async getUserById(id: string): Promise<UserRecord | null> {
    if (await this.hasSupabaseTable('profiles')) {
      const { data } = await this.supabase!.from('profiles').select('*').eq('id', id).maybeSingle();
      if (data) return this.mapProfileRow(data);
    }

    const row = this.sqlite.prepare('SELECT * FROM profiles WHERE id = ?').get(id) as any;
    return row ? this.mapProfileRow(row) : null;
  }

  async bootstrapFirstAdmin(input: {
    name: string;
    email: string;
    password: string;
  }): Promise<{ token: string; user: SessionUser; profile: UserRecord }> {
    const email = input.email.trim().toLowerCase();
    const name = input.name.trim() || 'Platform Admin';
    const now = new Date().toISOString();

    if (this.mode === 'supabase' && this.supabase) {
      const existingAdmins = await this.countAdmins();
      if (existingAdmins > 0) {
        throw new Error('Initial administrator account has already been configured');
      }

      const existingProfile = await this.getUserByEmail(email);
      if (existingProfile) {
        throw new Error('An account with this email already exists');
      }

      const { data: authData, error: authErr } = await this.supabase.auth.admin.createUser({
        email,
        password: input.password,
        email_confirm: true,
        user_metadata: { name },
        app_metadata: { role: 'admin' },
      });
      if (authErr || !authData.user) {
        throw new Error(authErr?.message || 'Failed to register administrator in Supabase Auth');
      }

      const profileId = authData.user.id;
      const hasSupaProfiles = await this.hasSupabaseTable('profiles');
      let profile: UserRecord;

      if (hasSupaProfiles) {
        const { data: inserted, error: profErr } = await this.supabase
          .from('profiles')
          .insert({
            id: profileId,
            name,
            email,
            password_hash: '',
            role: 'admin',
            status: 'Active',
            notify_offers: false,
            created_at: now,
            updated_at: now,
          })
          .select('*')
          .single();

        if (profErr || !inserted) {
          await this.supabase.auth.admin.deleteUser(profileId).catch(() => {});
          throw new Error('Failed to store administrator profile');
        }
        profile = this.mapProfileRow(inserted);
      } else {
        profile = this.upsertLocalProfileRow({
          id: profileId,
          name,
          email,
          role: 'admin',
          notifyOffers: false,
          status: 'Active',
          createdAt: now,
          updatedAt: now,
        });
      }

      const adminCountAfter = await this.countAdmins();
      if (adminCountAfter > 1) {
        if (hasSupaProfiles) {
          try {
            await this.supabase.from('profiles').delete().eq('id', profileId);
          } catch {}
        } else {
          this.sqlite.prepare('DELETE FROM profiles WHERE id = ?').run(profileId);
        }
        await this.supabase.auth.admin.deleteUser(profileId).catch(() => {});
        throw new Error('Initial administrator account has already been claimed');
      }

      const authClient = this.createEphemeralAuthClient();
      const { data: signInData, error: signInErr } = await authClient.auth.signInWithPassword({
        email,
        password: input.password,
      });
      if (signInErr || !signInData.session?.access_token) {
        throw new Error('Administrator account created, but sign-in failed');
      }

      await this.createAuditLog({
        adminId: profileId,
        adminEmail: email,
        action: 'ADMIN_BOOTSTRAP',
        targetType: 'system',
        targetId: profileId,
        summary: `Initial administrator account claimed by ${email}`,
      });

      return {
        token: signInData.session.access_token,
        user: { id: profile.id, email: profile.email, name: profile.name, role: 'admin' },
        profile,
      };
    }

    const db = this.sqlite;
    const id = `adm-${crypto.randomBytes(6).toString('hex')}`;
    const passwordHash = hashPassword(input.password);

    db.exec('BEGIN IMMEDIATE;');
    try {
      const countRow = db
        .prepare("SELECT COUNT(*) AS count FROM profiles WHERE role = 'admin'")
        .get() as { count: number };
      if (countRow.count > 0) {
        throw new Error('Initial administrator account has already been configured');
      }
      const dup = db.prepare('SELECT id FROM profiles WHERE LOWER(email) = LOWER(?)').get(email);
      if (dup) {
        throw new Error('An account with this email already exists');
      }
      db.prepare(
        `INSERT INTO profiles (
          id, name, email, password_hash, role, notify_offers, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'admin', 0, 'Active', ?, ?)`
      ).run(id, name, email, passwordHash, now, now);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    }

    const { rawToken, tokenHash } = generateSessionToken();
    await this.createLocalSession({
      tokenHash,
      userId: id,
      role: 'admin',
      email,
      name,
    });
    await this.createAuditLog({
      adminId: id,
      adminEmail: email,
      action: 'ADMIN_BOOTSTRAP',
      targetType: 'system',
      targetId: id,
      summary: `Initial administrator account claimed by ${email}`,
    });

    const profile = (await this.getUserById(id))!;
    return {
      token: rawToken,
      user: { id, email, name, role: 'admin' },
      profile,
    };
  }

  async registerAccount(input: {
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
  }): Promise<{ token: string; profile: UserRecord }> {
    if (input.role !== 'customer' && input.role !== 'vendor') {
      throw new Error('Invalid registration role');
    }

    const email = input.email.trim().toLowerCase();
    const name = input.name.trim();
    const now = new Date().toISOString();

    if (this.mode === 'supabase' && this.supabase) {
      const { data: authData, error: authErr } = await this.supabase.auth.admin.createUser({
        email,
        password: input.password,
        email_confirm: true,
        user_metadata: { name },
        app_metadata: { role: input.role },
      });
      if (authErr || !authData.user) {
        throw new Error(authErr?.message || 'Failed to register user with Supabase Auth');
      }

      const profileId = authData.user.id;
      const hasSupaProfiles = await this.hasSupabaseTable('profiles');
      let profile: UserRecord;

      if (hasSupaProfiles) {
        const { data: inserted, error: profErr } = await this.supabase
          .from('profiles')
          .insert({
            id: profileId,
            name,
            email,
            password_hash: '',
            role: input.role,
            phone: (input.phone || '').trim(),
            state: (input.state || '').trim(),
            district: (input.district || '').trim(),
            city: (input.city || '').trim(),
            area: (input.area || '').trim(),
            pin_code: (input.pinCode || '').trim(),
            notify_offers: input.notifyOffers ?? true,
            status: 'Active',
            created_at: now,
            updated_at: now,
          })
          .select('*')
          .single();

        if (profErr || !inserted) {
          await this.supabase.auth.admin.deleteUser(profileId).catch(() => {});
          throw new Error('Failed to create user profile');
        }
        profile = this.mapProfileRow(inserted);
      } else {
        profile = this.upsertLocalProfileRow({
          id: profileId,
          name,
          email,
          role: input.role,
          phone: (input.phone || '').trim(),
          state: (input.state || '').trim(),
          district: (input.district || '').trim(),
          city: (input.city || '').trim(),
          area: (input.area || '').trim(),
          pinCode: (input.pinCode || '').trim(),
          notifyOffers: input.notifyOffers ?? true,
          status: 'Active',
          createdAt: now,
          updatedAt: now,
        });
      }

      const authClient = this.createEphemeralAuthClient();
      const { data: signInData, error: signInErr } = await authClient.auth.signInWithPassword({
        email,
        password: input.password,
      });
      if (signInErr || !signInData.session?.access_token) {
        throw new Error('Account registered, please sign in with your email and password');
      }

      return {
        token: signInData.session.access_token,
        profile,
      };
    }

    const id = `${input.role === 'vendor' ? 'vnd' : 'usr'}-${crypto.randomBytes(6).toString('hex')}`;
    const passwordHash = hashPassword(input.password);
    this.sqlite
      .prepare(
        `INSERT INTO profiles (
          id, name, email, password_hash, role, phone, state, district, city, area, pin_code,
          notify_offers, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?, ?)`
      )
      .run(
        id,
        name,
        email,
        passwordHash,
        input.role,
        (input.phone || '').trim(),
        (input.state || '').trim(),
        (input.district || '').trim(),
        (input.city || '').trim(),
        (input.area || '').trim(),
        (input.pinCode || '').trim(),
        input.notifyOffers ?? true ? 1 : 0,
        now,
        now
      );

    const { rawToken, tokenHash } = generateSessionToken();
    await this.createLocalSession({
      tokenHash,
      userId: id,
      role: input.role,
      email,
      name,
    });

    const profile = (await this.getUserById(id))!;
    return { token: rawToken, profile };
  }

  async authenticateAccount(
    emailInput: string,
    password: string
  ): Promise<{ token: string; profile: UserRecord } | { suspended: true } | null> {
    const email = emailInput.trim().toLowerCase();

    if (this.mode === 'supabase' && this.supabase) {
      const authClient = this.createEphemeralAuthClient();
      const { data, error } = await authClient.auth.signInWithPassword({ email, password });
      if (error || !data.user || !data.session?.access_token) {
        return null;
      }

      let profile = await this.getUserById(data.user.id);
      if (!profile) {
        const metaRoleRaw = String(data.user.app_metadata?.role || '').toLowerCase();
        const resolvedRole: UserRole =
          metaRoleRaw === 'admin' || metaRoleRaw === 'vendor' ? metaRoleRaw : 'customer';
        const displayName =
          String(data.user.user_metadata?.name || '').trim() ||
          (data.user.email ? data.user.email.split('@')[0] : 'NearNest User');
        profile = this.upsertLocalProfileRow({
          id: data.user.id,
          name: displayName,
          email: (data.user.email || email).toLowerCase(),
          role: resolvedRole,
          status: 'Active',
        });
      }

      if (profile.status === 'Suspended') {
        return { suspended: true };
      }
      return { token: data.session.access_token, profile };
    }

    const row = await this.getUserByEmail(email);
    if (!row || !row.passwordHash || !verifyPassword(password, row.passwordHash)) {
      return null;
    }
    if (row.status === 'Suspended') {
      return { suspended: true };
    }
    const { rawToken, tokenHash } = generateSessionToken();
    await this.createLocalSession({
      tokenHash,
      userId: row.id,
      role: row.role,
      email: row.email,
      name: row.name,
    });
    const { passwordHash: _ignored, ...profile } = row;
    return { token: rawToken, profile };
  }

  async verifyAccessToken(rawToken: string): Promise<SessionUser | null> {
    if (this.mode === 'supabase' && this.supabase) {
      const { data, error } = await this.supabase.auth.getUser(rawToken);
      if (!error && data?.user) {
        let profile = await this.getUserById(data.user.id);
        if (!profile) {
          const metaRoleRaw = String(data.user.app_metadata?.role || '').toLowerCase();
          const resolvedRole: UserRole =
            metaRoleRaw === 'admin' || metaRoleRaw === 'vendor' ? metaRoleRaw : 'customer';
          const displayName =
            String(data.user.user_metadata?.name || '').trim() ||
            (data.user.email ? data.user.email.split('@')[0] : 'NearNest User');
          profile = this.upsertLocalProfileRow({
            id: data.user.id,
            name: displayName,
            email: (data.user.email || '').toLowerCase(),
            role: resolvedRole,
            status: 'Active',
          });
        }

        if (!profile || profile.status !== 'Active') return null;
        return {
          id: profile.id,
          email: profile.email,
          name: profile.name,
          role: profile.role,
        };
      }
    }

    const tokenHash = hashToken(rawToken);
    const nowIso = new Date().toISOString();
    const row = this.sqlite
      .prepare(
        `SELECT p.id, p.email, p.name, p.role, p.status
         FROM sessions s
         JOIN profiles p ON p.id = s.user_id
         WHERE s.token_hash = ? AND s.expires_at > ?`
      )
      .get(tokenHash, nowIso) as any;

    if (!row || row.status !== 'Active') return null;
    return {
      id: row.id,
      email: row.email,
      name: row.name,
      role: row.role as UserRole,
    };
  }

  async revokeAccessToken(rawToken: string): Promise<void> {
    if (this.mode === 'supabase' && this.supabase) {
      await this.supabase.auth.admin.signOut(rawToken).catch(() => {});
    }
    this.sqlite.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashToken(rawToken));
  }

  async promoteCustomerToVendor(userId: string): Promise<void> {
    const profile = await this.getUserById(userId);
    if (!profile || profile.role !== 'customer') return;
    const now = new Date().toISOString();

    if (this.mode === 'supabase' && this.supabase) {
      if (await this.hasSupabaseTable('profiles')) {
        await this.supabase
          .from('profiles')
          .update({ role: 'vendor', updated_at: now })
          .eq('id', userId);
      }
      this.sqlite
        .prepare("UPDATE profiles SET role = 'vendor', updated_at = ? WHERE id = ?")
        .run(now, userId);
      this.sqlite.prepare("UPDATE sessions SET role = 'vendor' WHERE user_id = ?").run(userId);
      await this.supabase.auth.admin
        .updateUserById(userId, { app_metadata: { role: 'vendor' } })
        .catch(() => {});
      return;
    }

    this.sqlite
      .prepare("UPDATE profiles SET role = 'vendor', updated_at = ? WHERE id = ?")
      .run(now, userId);
    this.sqlite.prepare("UPDATE sessions SET role = 'vendor' WHERE user_id = ?").run(userId);
  }

  async applyCustomerForVendorAccess(userId: string): Promise<{ profile: UserRecord; upgraded: boolean }> {
    const profile = await this.getUserById(userId);
    if (!profile) {
      throw new Error('User account not found');
    }
    if (profile.status === 'Suspended') {
      throw new Error('Suspended accounts cannot apply for vendor access');
    }
    if (profile.role === 'vendor' || profile.role === 'admin') {
      return { profile, upgraded: false };
    }
    await this.promoteCustomerToVendor(userId);
    const updated = (await this.getUserById(userId)) || { ...profile, role: 'vendor' as UserRole };
    return { profile: updated, upgraded: true };
  }

  async createPasswordResetToken(emailInput: string): Promise<{
    ok: true;
    issued: boolean;
    resetToken?: string;
    expiresAt?: string;
    email?: string;
  }> {
    const email = emailInput.trim().toLowerCase();
    const user = await this.getUserByEmail(email);
    if (!user || user.status === 'Suspended') {
      return { ok: true, issued: false };
    }

    const rawToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 15 * 60 * 1000).toISOString();
    const id = `rst-${crypto.randomBytes(5).toString('hex')}`;

    this.sqlite
      .prepare('UPDATE password_reset_tokens SET used_at = ? WHERE user_id = ? AND used_at IS NULL')
      .run(now.toISOString(), user.id);

    this.sqlite
      .prepare(
        `INSERT INTO password_reset_tokens (id, user_id, email, token_hash, expires_at, used_at, created_at)
         VALUES (?, ?, ?, ?, ?, NULL, ?)`
      )
      .run(id, user.id, user.email, tokenHash, expiresAt, now.toISOString());

    return {
      ok: true,
      issued: true,
      resetToken: rawToken,
      expiresAt,
      email: user.email,
    };
  }

  async consumePasswordResetToken(
    emailInput: string,
    rawToken: string,
    newPassword: string
  ): Promise<{ profile: UserRecord }> {
    const email = emailInput.trim().toLowerCase();
    const tokenHash = hashToken(rawToken.trim());
    const nowIso = new Date().toISOString();

    const row = this.sqlite
      .prepare(
        `SELECT * FROM password_reset_tokens
         WHERE LOWER(email) = LOWER(?) AND token_hash = ? AND used_at IS NULL AND expires_at > ?
         ORDER BY created_at DESC LIMIT 1`
      )
      .get(email, tokenHash, nowIso) as any;

    if (!row) {
      throw new Error('Reset link or token is invalid or has expired');
    }

    const user = await this.getUserById(String(row.user_id));
    if (!user || user.status === 'Suspended') {
      throw new Error('Account is unavailable for password reset');
    }

    if (this.mode === 'supabase' && this.supabase) {
      const { error } = await this.supabase.auth.admin.updateUserById(user.id, {
        password: newPassword,
      });
      if (error) {
        throw new Error(error.message || 'Failed to update password in Supabase Auth');
      }
    }

    const newHash = hashPassword(newPassword);
    this.sqlite
      .prepare('UPDATE profiles SET password_hash = ?, updated_at = ? WHERE id = ?')
      .run(newHash, nowIso, user.id);
    this.sqlite
      .prepare('UPDATE password_reset_tokens SET used_at = ? WHERE id = ?')
      .run(nowIso, row.id);
    this.sqlite.prepare('DELETE FROM sessions WHERE user_id = ?').run(user.id);

    return { profile: user };
  }

  async findOrLinkOAuthUser(input: {
    email: string;
    name: string;
    intendedRole?: 'customer' | 'vendor';
    supabaseUserId?: string;
  }): Promise<{ token: string; profile: UserRecord; isNew: boolean } | { suspended: true }> {
    const email = input.email.trim().toLowerCase();
    const cleanName = input.name.trim() || email.split('@')[0] || 'NearNest User';
    const existing = await this.getUserByEmail(email);

    if (existing) {
      if (existing.status === 'Suspended') {
        return { suspended: true };
      }
      const { passwordHash: _ignored, ...profile } = existing;
      const { rawToken, tokenHash } = generateSessionToken();
      await this.createLocalSession({
        tokenHash,
        userId: profile.id,
        role: profile.role,
        email: profile.email,
        name: profile.name,
      });
      return { token: rawToken, profile, isNew: false };
    }

    const role: UserRole = input.intendedRole === 'vendor' ? 'vendor' : 'customer';
    const now = new Date().toISOString();
    let userId = (input.supabaseUserId || '').trim();

    if (this.mode === 'supabase' && this.supabase && !userId) {
      const randomPassword = crypto.randomBytes(20).toString('hex');
      const { data: authData, error: authErr } = await this.supabase.auth.admin.createUser({
        email,
        password: randomPassword,
        email_confirm: true,
        user_metadata: { name: cleanName },
        app_metadata: { role },
      });
      if (!authErr && authData?.user) {
        userId = authData.user.id;
      }
    }

    if (!userId) {
      userId = `${role === 'vendor' ? 'vnd' : 'usr'}-${crypto.randomBytes(6).toString('hex')}`;
    }

    let profile: UserRecord;
    if (this.mode === 'supabase' && this.supabase && (await this.hasSupabaseTable('profiles'))) {
      const { data: inserted } = await this.supabase
        .from('profiles')
        .upsert(
          {
            id: userId,
            name: cleanName,
            email,
            password_hash: '',
            role,
            phone: '',
            state: '',
            district: '',
            city: '',
            area: '',
            pin_code: '',
            notify_offers: true,
            status: 'Active',
            created_at: now,
            updated_at: now,
          },
          { onConflict: 'id' }
        )
        .select('*')
        .single();
      profile = inserted
        ? this.mapProfileRow(inserted)
        : this.upsertLocalProfileRow({ id: userId, name: cleanName, email, role, status: 'Active', createdAt: now, updatedAt: now });
    } else {
      profile = this.upsertLocalProfileRow({
        id: userId,
        name: cleanName,
        email,
        role,
        status: 'Active',
        createdAt: now,
        updatedAt: now,
      });
    }

    const { rawToken, tokenHash } = generateSessionToken();
    await this.createLocalSession({
      tokenHash,
      userId: profile.id,
      role: profile.role,
      email: profile.email,
      name: profile.name,
    });
    return { token: rawToken, profile, isNew: true };
  }

  async updateUserProfile(
    userId: string,
    data: { name: string; phone?: string; state?: string; district?: string; city?: string; area?: string; pinCode?: string }
  ): Promise<UserRecord | null> {
    const now = new Date().toISOString();
    if ((await this.hasSupabaseTable('profiles')) && this.supabase) {
      const { data: updated, error } = await this.supabase
        .from('profiles')
        .update({
          name: data.name.trim(),
          phone: (data.phone || '').trim(),
          state: (data.state || '').trim(),
          district: (data.district || '').trim(),
          city: (data.city || '').trim(),
          area: (data.area || '').trim(),
          pin_code: (data.pinCode || '').trim(),
          updated_at: now,
        })
        .eq('id', userId)
        .select('*')
        .maybeSingle();
      if (error || !updated) return null;
      return this.mapProfileRow(updated);
    }

    const res = this.sqlite
      .prepare(
        'UPDATE profiles SET name = ?, phone = ?, state = ?, district = ?, city = ?, area = ?, pin_code = ?, updated_at = ? WHERE id = ?'
      )
      .run(
        data.name.trim(),
        (data.phone || '').trim(),
        (data.state || '').trim(),
        (data.district || '').trim(),
        (data.city || '').trim(),
        (data.area || '').trim(),
        (data.pinCode || '').trim(),
        now,
        userId
      );
    if (res.changes === 0) return null;
    return this.getUserById(userId);
  }

  async listUsersByRole(role: UserRole): Promise<UserRecord[]> {
    if ((await this.hasSupabaseTable('profiles')) && this.supabase) {
      const { data } = await this.supabase
        .from('profiles')
        .select('*')
        .eq('role', role)
        .order('created_at', { ascending: false });
      return (data || []).map((u: any) => this.mapProfileRow(u));
    }

    const rows = this.sqlite
      .prepare('SELECT * FROM profiles WHERE role = ? ORDER BY created_at DESC')
      .all(role) as any[];
    return rows.map((u) => this.mapProfileRow(u));
  }

  async toggleUserStatus(userId: string): Promise<UserRecord | null> {
    const existing = await this.getUserById(userId);
    if (!existing) return null;
    if (existing.role === 'admin') {
      throw new Error('Administrator status cannot be toggled via user moderation');
    }
    const next = existing.status === 'Active' ? 'Suspended' : 'Active';
    const now = new Date().toISOString();

    if (this.mode === 'supabase' && this.supabase) {
      if (await this.hasSupabaseTable('profiles')) {
        await this.supabase
          .from('profiles')
          .update({ status: next, updated_at: now })
          .eq('id', userId);
      } else {
        this.sqlite
          .prepare('UPDATE profiles SET status = ?, updated_at = ? WHERE id = ?')
          .run(next, now, userId);
      }
      await this.supabase.auth.admin
        .updateUserById(userId, { ban_duration: next === 'Suspended' ? '876000h' : 'none' })
        .catch(() => {});
      return this.getUserById(userId);
    }

    this.sqlite
      .prepare('UPDATE profiles SET status = ?, updated_at = ? WHERE id = ?')
      .run(next, now, userId);
    if (next === 'Suspended') {
      this.sqlite.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
    }
    return this.getUserById(userId);
  }

  // ---------------- FAVORITES ----------------

  async listFavorites(userId: string): Promise<string[]> {
    const rows = this.sqlite.prepare('SELECT shop_id FROM favorites WHERE user_id = ?').all(userId) as any[];
    return rows.map((r) => r.shop_id);
  }

  async toggleFavorite(userId: string, shopId: string): Promise<string[]> {
    const db = this.sqlite;
    const existing = db
      .prepare('SELECT id FROM favorites WHERE user_id = ? AND shop_id = ?')
      .get(userId, shopId) as any;
    if (existing) {
      db.prepare('DELETE FROM favorites WHERE id = ?').run(existing.id);
    } else {
      db.prepare('INSERT INTO favorites (id, user_id, shop_id, created_at) VALUES (?, ?, ?, ?)').run(
        `fav-${crypto.randomBytes(5).toString('hex')}`,
        userId,
        shopId,
        new Date().toISOString()
      );
      const shop = await this.getShopById(shopId, true);
      await this.recordUserEvent({
        eventType: 'favorite_add',
        shopId,
        categoryName: shop?.categoryName || '',
        city: shop?.location?.city || '',
        area: shop?.location?.area || '',
        pinCode: shop?.location?.pinCode || '',
        actorRole: 'customer',
      });
    }
    return this.listFavorites(userId);
  }

  // ---------------- REVIEWS ----------------

  private mapReviewRow(row: any): ReviewRecord {
    return {
      id: row.id,
      shopId: row.shop_id,
      shopName: row.shop_name,
      customerId: row.customer_id,
      customerName: row.customer_name,
      rating: Number(row.rating),
      title: row.title || '',
      comment: row.comment,
      status: row.status as ReviewStatus,
      verifiedPurchase: Boolean(row.verified_purchase),
      moderationNote: row.moderation_note || '',
      createdAt: row.created_at,
      updatedAt: row.updated_at || row.created_at,
    };
  }

  async listShopReviews(shopId: string, viewerCustomerId?: string | null): Promise<ReviewRecord[]> {
    const rows = viewerCustomerId
      ? (this.sqlite
          .prepare(
            "SELECT * FROM reviews WHERE shop_id = ? AND (status = 'Published' OR customer_id = ?) ORDER BY created_at DESC"
          )
          .all(shopId, viewerCustomerId) as any[])
      : (this.sqlite
          .prepare("SELECT * FROM reviews WHERE shop_id = ? AND status = 'Published' ORDER BY created_at DESC")
          .all(shopId) as any[]);
    return rows.map((r) => this.mapReviewRow(r));
  }

  async listCustomerReviews(customerId: string): Promise<ReviewRecord[]> {
    const rows = this.sqlite
      .prepare('SELECT * FROM reviews WHERE customer_id = ? ORDER BY created_at DESC')
      .all(customerId) as any[];
    return rows.map((r) => this.mapReviewRow(r));
  }

  async listAllReviews(): Promise<ReviewRecord[]> {
    const rows = this.sqlite
      .prepare('SELECT * FROM reviews ORDER BY created_at DESC')
      .all() as any[];
    return rows.map((r) => this.mapReviewRow(r));
  }

  async createCustomerReview(input: {
    shopId: string;
    customerId: string;
    customerName: string;
    rating: number;
    title: string;
    comment: string;
  }): Promise<ReviewRecord> {
    const shop = await this.getShopById(input.shopId, false);
    if (!shop) {
      throw new Error('Shop not found or not currently active');
    }

    const existing = this.sqlite
      .prepare('SELECT id FROM reviews WHERE shop_id = ? AND customer_id = ? LIMIT 1')
      .get(shop.id, input.customerId) as { id?: string } | undefined;
    if (existing?.id) {
      throw new Error('You have already reviewed this business. You can edit your existing review instead.');
    }

    const orderMatch = this.sqlite
      .prepare(
        "SELECT id FROM orders WHERE customer_id = ? AND shop_id = ? AND status IN ('Delivered', 'Picked Up') LIMIT 1"
      )
      .get(input.customerId, shop.id) as { id?: string } | undefined;
    const verifiedPurchase = Boolean(orderMatch?.id);

    const id = `rev-${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    const record: ReviewRecord = {
      id,
      shopId: shop.id,
      shopName: shop.name,
      customerId: input.customerId,
      customerName: input.customerName.trim(),
      rating: Math.max(1, Math.min(5, Math.round(input.rating))),
      title: input.title.trim(),
      comment: input.comment.trim(),
      status: 'Published',
      verifiedPurchase,
      moderationNote: '',
      createdAt: now,
      updatedAt: now,
    };

    this.sqlite
      .prepare(
        `INSERT INTO reviews (
          id, shop_id, shop_name, customer_id, customer_name, rating, title, comment,
          status, verified_purchase, moderation_note, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Published', ?, '', ?, ?)`
      )
      .run(
        record.id,
        record.shopId,
        record.shopName,
        record.customerId,
        record.customerName,
        record.rating,
        record.title,
        record.comment,
        verifiedPurchase ? 1 : 0,
        record.createdAt,
        record.updatedAt
      );
    return record;
  }

  async updateCustomerOwnReview(
    reviewId: string,
    customerId: string,
    input: { rating: number; title: string; comment: string }
  ): Promise<ReviewRecord | null> {
    const now = new Date().toISOString();
    const rating = Math.max(1, Math.min(5, Math.round(input.rating)));
    const res = this.sqlite
      .prepare(
        'UPDATE reviews SET rating = ?, title = ?, comment = ?, updated_at = ? WHERE id = ? AND customer_id = ?'
      )
      .run(rating, input.title.trim(), input.comment.trim(), now, reviewId, customerId);
    if (res.changes === 0) return null;
    const row = this.sqlite.prepare('SELECT * FROM reviews WHERE id = ?').get(reviewId) as any;
    return row ? this.mapReviewRow(row) : null;
  }

  async deleteCustomerOwnReview(reviewId: string, customerId: string): Promise<boolean> {
    const res = this.sqlite
      .prepare('DELETE FROM reviews WHERE id = ? AND customer_id = ?')
      .run(reviewId, customerId);
    return res.changes > 0;
  }

  async moderateReview(
    reviewId: string,
    status: ReviewStatus,
    moderationNote?: string
  ): Promise<ReviewRecord | null> {
    const now = new Date().toISOString();
    const note = (moderationNote || '').trim();
    const res = this.sqlite
      .prepare('UPDATE reviews SET status = ?, moderation_note = ?, updated_at = ? WHERE id = ?')
      .run(status, note, now, reviewId);
    if (res.changes === 0) return null;
    const row = this.sqlite.prepare('SELECT * FROM reviews WHERE id = ?').get(reviewId) as any;
    return row ? this.mapReviewRow(row) : null;
  }

  // ---------------- REPORTS & COMPLAINTS ----------------

  private mapReportRow(row: any): ReportRecord {
    return {
      id: row.id,
      targetType: (row.target_type || (row.review_id ? 'review' : row.promotion_id ? 'promotion' : row.shop_id ? 'shop' : 'general')) as ReportRecord['targetType'],
      shopId: row.shop_id || null,
      shopName: row.shop_name || '',
      reviewId: row.review_id || null,
      promotionId: row.promotion_id || null,
      reporterId: row.reporter_id || null,
      reporterName: row.reporter_name,
      reporterEmail: row.reporter_email || '',
      reason: row.reason,
      details: row.details,
      status: row.status as ReportStatus,
      adminNote: row.admin_note || '',
      resolvedBy: row.resolved_by || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at || row.created_at,
    };
  }

  async createReport(input: {
    targetType?: 'shop' | 'review' | 'promotion' | 'general';
    shopId?: string | null;
    reviewId?: string | null;
    promotionId?: string | null;
    reporterId?: string | null;
    reporterName: string;
    reporterEmail?: string;
    reason: string;
    details: string;
  }): Promise<ReportRecord> {
    let shopName = '';
    let shopId: string | null = input.shopId || null;
    const reviewId = input.reviewId ? String(input.reviewId).trim() : null;
    const promotionId = input.promotionId ? String(input.promotionId).trim() : null;

    if (!shopId && reviewId) {
      const rev = this.sqlite
        .prepare('SELECT shop_id, shop_name FROM reviews WHERE id = ?')
        .get(reviewId) as { shop_id?: string; shop_name?: string } | undefined;
      if (rev?.shop_id) {
        shopId = rev.shop_id;
        shopName = rev.shop_name || '';
      }
    }

    if (!shopId && promotionId) {
      const promo = this.sqlite
        .prepare('SELECT shop_id, shop_name FROM promotional_posts WHERE id = ?')
        .get(promotionId) as { shop_id?: string; shop_name?: string } | undefined;
      if (promo?.shop_id) {
        shopId = promo.shop_id;
        shopName = promo.shop_name || '';
      }
    }

    if (shopId && !shopName) {
      const shop = await this.getShopById(shopId, true);
      if (shop) {
        shopId = shop.id;
        shopName = shop.name;
      }
    }

    const requestedTarget = input.targetType === 'general' ? 'shop' : input.targetType;
    const targetType: NonNullable<ReportRecord['targetType']> =
      requestedTarget ||
      (reviewId ? 'review' : promotionId ? 'promotion' : 'shop');

    const id = `rpt-${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    const record: ReportRecord = {
      id,
      targetType,
      shopId,
      shopName,
      reviewId,
      promotionId,
      reporterId: input.reporterId || null,
      reporterName: input.reporterName.trim(),
      reporterEmail: (input.reporterEmail || '').trim(),
      reason: input.reason.trim(),
      details: input.details.trim(),
      status: 'Open',
      adminNote: '',
      resolvedBy: null,
      createdAt: now,
      updatedAt: now,
    };

    this.sqlite
      .prepare(
        `INSERT INTO reports (
          id, target_type, shop_id, shop_name, review_id, promotion_id,
          reporter_id, reporter_name, reporter_email, reason, details,
          status, admin_note, resolved_by, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Open', '', NULL, ?, ?)`
      )
      .run(
        record.id,
        targetType,
        record.shopId ?? null,
        record.shopName,
        record.reviewId ?? null,
        record.promotionId ?? null,
        record.reporterId ?? null,
        record.reporterName,
        record.reporterEmail,
        record.reason,
        record.details,
        record.createdAt,
        record.updatedAt
      );
    return record;
  }

  async listReports(): Promise<ReportRecord[]> {
    const rows = this.sqlite
      .prepare('SELECT * FROM reports ORDER BY created_at DESC')
      .all() as any[];
    return rows.map((r) => this.mapReportRow(r));
  }

  async updateReportStatus(
    reportId: string,
    status: ReportStatus,
    adminNote: string,
    resolvedBy: string
  ): Promise<ReportRecord | null> {
    const now = new Date().toISOString();
    const res = this.sqlite
      .prepare(
        'UPDATE reports SET status = ?, admin_note = ?, resolved_by = ?, updated_at = ? WHERE id = ?'
      )
      .run(status, adminNote.trim(), resolvedBy, now, reportId);
    if (res.changes === 0) return null;
    const row = this.sqlite.prepare('SELECT * FROM reports WHERE id = ?').get(reportId) as any;
    return row ? this.mapReportRow(row) : null;
  }

  // ---------------- ADMIN AUDIT LOGS ----------------

  async createAuditLog(input: {
    adminId: string;
    adminEmail: string;
    action: string;
    targetType: string;
    targetId: string;
    summary: string;
  }): Promise<AdminAuditLogRecord> {
    const record: AdminAuditLogRecord = {
      id: `log-${crypto.randomBytes(5).toString('hex')}`,
      adminId: input.adminId,
      adminEmail: input.adminEmail,
      action: input.action,
      targetType: input.targetType,
      targetId: input.targetId,
      summary: input.summary,
      createdAt: new Date().toISOString(),
    };

    this.sqlite
      .prepare(
        `INSERT INTO admin_audit_logs (
          id, admin_id, admin_email, action, target_type, target_id, summary, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        record.id,
        record.adminId,
        record.adminEmail,
        record.action,
        record.targetType,
        record.targetId,
        record.summary,
        record.createdAt
      );
    return record;
  }

  async listAuditLogs(limit = 100): Promise<AdminAuditLogRecord[]> {
    const rows = this.sqlite
      .prepare('SELECT * FROM admin_audit_logs ORDER BY created_at DESC LIMIT ?')
      .all(limit) as any[];
    return rows.map((row) => ({
      id: row.id,
      adminId: row.admin_id,
      adminEmail: row.admin_email,
      action: row.action,
      targetType: row.target_type,
      targetId: row.target_id,
      summary: row.summary,
      createdAt: row.created_at,
    }));
  }

  async listAuditLogsPaginated(params: {
    q?: string;
    action?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedAuditLogsResult> {
    const page = Math.max(1, Math.floor(Number(params.page) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(params.pageSize) || 30)));
    const offset = (page - 1) * pageSize;

    const conditions: string[] = [];
    const sqlParams: any[] = [];
    if (params.action && params.action !== 'all') {
      conditions.push('action = ?');
      sqlParams.push(params.action);
    }
    if (params.q?.trim()) {
      conditions.push('(LOWER(summary) LIKE LOWER(?) OR LOWER(admin_email) LIKE LOWER(?) OR LOWER(action) LIKE LOWER(?) OR LOWER(target_id) LIKE LOWER(?))');
      const like = `%${params.q.trim()}%`;
      sqlParams.push(like, like, like, like);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const countRow = this.sqlite
      .prepare(`SELECT COUNT(*) AS count FROM admin_audit_logs ${whereClause}`)
      .get(...sqlParams) as { count: number };
    const rows = this.sqlite
      .prepare(`SELECT * FROM admin_audit_logs ${whereClause} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
      .all(...sqlParams, pageSize, offset) as any[];

    const total = Number(countRow?.count || 0);
    return {
      logs: rows.map((row) => ({
        id: row.id,
        adminId: row.admin_id,
        adminEmail: row.admin_email,
        action: row.action,
        targetType: row.target_type,
        targetId: row.target_id,
        summary: row.summary,
        createdAt: row.created_at,
      })),
      total,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
    };
  }

  // ---------------- LOCAL SESSIONS ----------------

  private async createLocalSession(input: {
    tokenHash: string;
    userId: string;
    role: UserRole;
    email: string;
    name: string;
  }): Promise<void> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
    this.sqlite
      .prepare(
        `INSERT INTO sessions (token_hash, user_id, role, email, name, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        input.tokenHash,
        input.userId,
        input.role,
        input.email,
        input.name,
        expiresAt,
        now.toISOString()
      );
  }

  // ---------------- MODULE 3: OWNERSHIP CLAIMS & VERIFICATION ----------------

  private async recordVerificationHistory(input: {
    shopId: string;
    claimId?: string | null;
    previousStatus?: string;
    newStatus: OwnershipStatus | string;
    note?: string;
    actorId?: string | null;
    actorEmail?: string;
    actorRole?: UserRole | 'system';
  }): Promise<void> {
    const id = `vh-${crypto.randomBytes(5).toString('hex')}`;
    const now = new Date().toISOString();
    try {
      this.sqlite
        .prepare(
          `INSERT INTO verification_history (
            id, shop_id, claim_id, previous_status, new_status, actor_id, actor_email, actor_role, note, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          id,
          input.shopId,
          input.claimId ?? null,
          (input.previousStatus || '').trim(),
          String(input.newStatus || ''),
          input.actorId ?? null,
          (input.actorEmail || '').trim(),
          input.actorRole || 'system',
          (input.note || '').trim(),
          now
        );
      if (await this.hasSupabaseTable('verification_history')) {
        await this.supabase!.from('verification_history').insert({
          id,
          shop_id: input.shopId,
          claim_id: input.claimId ?? null,
          previous_status: (input.previousStatus || '').trim(),
          new_status: String(input.newStatus || ''),
          actor_id: input.actorId ?? null,
          actor_email: (input.actorEmail || '').trim(),
          actor_role: input.actorRole || 'system',
          note: (input.note || '').trim(),
          created_at: now,
        });
      }
    } catch {
      // Non-blocking audit log write
    }
  }

  async listVerificationHistory(shopId: string): Promise<VerificationHistoryEntry[]> {
    const rows = this.sqlite
      .prepare('SELECT * FROM verification_history WHERE shop_id = ? ORDER BY created_at DESC')
      .all(shopId) as any[];
    return rows.map((r) => ({
      id: String(r.id),
      shopId: String(r.shop_id),
      claimId: r.claim_id || null,
      previousStatus: String(r.previous_status || ''),
      newStatus: String(r.new_status || ''),
      actorId: r.actor_id || null,
      actorEmail: String(r.actor_email || ''),
      actorRole: String(r.actor_role || 'system'),
      note: String(r.note || ''),
      createdAt: String(r.created_at),
    }));
  }

  private mapOwnershipClaimRow(
    row: any,
    shop?: ShopRecord | null,
    history?: VerificationHistoryEntry[]
  ): OwnershipClaimRecord {
    return {
      id: String(row.id),
      shopId: String(row.shop_id),
      shopName: String(row.shop_name || shop?.name || ''),
      shopCity: String(shop?.location?.city || row.shop_city || ''),
      shopDataSource: String(shop?.dataSource || row.shop_data_source || ''),
      listingStatus: (shop?.status || row.listing_status || 'pending') as ShopStatus,
      vendorId: String(row.vendor_id),
      vendorName: String(row.vendor_name || ''),
      vendorEmail: String(row.vendor_email || ''),
      claimantRole: String(row.claimant_role || 'Owner'),
      contactPhone: String(row.contact_phone || ''),
      verificationMethod: String(row.verification_method || 'Business Document'),
      registrationNumber: String(row.registration_number || ''),
      proofDocumentUrl: String(row.document_url || ''),
      proofNotes: String(row.notes || ''),
      status: row.status as OwnershipClaimRecord['status'],
      adminNote: String(row.admin_note || ''),
      reviewedBy: row.reviewed_by || null,
      reviewedAt: row.reviewed_at || null,
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at || row.created_at),
      history,
    };
  }

  private async enrichOwnershipClaims(rows: any[]): Promise<OwnershipClaimRecord[]> {
    if (rows.length === 0) return [];
    const uniqueShopIds = Array.from(new Set(rows.map((r) => String(r.shop_id)).filter(Boolean)));
    const shopPairs = await Promise.all(
      uniqueShopIds.map(async (sid) => [sid, await this.getShopById(sid, true)] as const)
    );
    const historyPairs = await Promise.all(
      uniqueShopIds.map(async (sid) => [sid, await this.listVerificationHistory(sid)] as const)
    );
    const shopMap = new Map<string, ShopRecord | null>(shopPairs);
    const historyMap = new Map<string, VerificationHistoryEntry[]>(historyPairs);
    return rows.map((row) =>
      this.mapOwnershipClaimRow(
        row,
        shopMap.get(String(row.shop_id)) ?? null,
        historyMap.get(String(row.shop_id)) ?? []
      )
    );
  }

  private async syncBusinessOwnershipToDb(
    shopId: string,
    ownerId: string | null,
    ownershipStatus: OwnershipStatus,
    ownerInfo?: { name?: string; email?: string }
  ): Promise<void> {
    const rawVerif = ownershipStatusToRawValue(ownershipStatus);
    const now = new Date().toISOString();

    if (this.mode === 'supabase' && this.supabase) {
      await this.supabase
        .from('businesses')
        .update({ verification_status: rawVerif })
        .eq('id', shopId);
      this.upsertBusinessMeta(shopId, {
        ownerId,
        ...(ownerInfo?.name !== undefined ? { ownerName: ownerInfo.name } : {}),
        ...(ownerInfo?.email !== undefined ? { ownerEmail: ownerInfo.email } : {}),
      });
      this.invalidateFacetsCache();
      return;
    }

    const patchOwnerName = ownerInfo?.name !== undefined ? ownerInfo.name : undefined;
    const patchOwnerEmail = ownerInfo?.email !== undefined ? ownerInfo.email : undefined;

    if (patchOwnerName !== undefined || patchOwnerEmail !== undefined) {
      const existingRow = this.sqlite
        .prepare('SELECT owner_name, owner_email FROM shops WHERE id = ?')
        .get(shopId) as { owner_name?: string; owner_email?: string } | undefined;
      this.sqlite
        .prepare(
          'UPDATE shops SET owner_id = ?, owner_name = ?, owner_email = ?, verification_status = ?, updated_at = ? WHERE id = ?'
        )
        .run(
          ownerId,
          patchOwnerName !== undefined ? patchOwnerName : existingRow?.owner_name || '',
          patchOwnerEmail !== undefined ? patchOwnerEmail : existingRow?.owner_email || '',
          rawVerif,
          now,
          shopId
        );
    } else {
      this.sqlite
        .prepare('UPDATE shops SET owner_id = ?, verification_status = ?, updated_at = ? WHERE id = ?')
        .run(ownerId, rawVerif, now, shopId);
    }
    this.invalidateFacetsCache();
  }

  async listClaimableBusinesses(filters: {
    q?: string;
    city?: string;
    page?: number;
    pageSize?: number;
  }): Promise<PaginatedShopsResult> {
    const page = Math.max(1, Math.floor(Number(filters.page) || 1));
    const pageSize = Math.min(50, Math.max(1, Math.floor(Number(filters.pageSize) || 15)));
    return this.listShopsPaginated({
      q: filters.q,
      city: filters.city,
      verificationStatus: 'unclaimed',
      includeAllStatuses: true,
      page,
      pageSize,
    });
  }

  async listVendorOwnershipClaims(vendorId: string): Promise<OwnershipClaimRecord[]> {
    const rows = this.sqlite
      .prepare('SELECT * FROM ownership_claims WHERE vendor_id = ? ORDER BY created_at DESC')
      .all(vendorId) as any[];
    return this.enrichOwnershipClaims(rows);
  }

  async listAdminOwnershipClaims(filters?: { status?: string; q?: string }): Promise<OwnershipClaimRecord[]> {
    const conditions: string[] = [];
    const params: any[] = [];
    if (filters?.status && filters.status !== 'all') {
      conditions.push('status = ?');
      params.push(filters.status);
    }
    if (filters?.q?.trim()) {
      const like = `%${filters.q.trim()}%`;
      conditions.push(
        '(LOWER(shop_name) LIKE LOWER(?) OR LOWER(vendor_name) LIKE LOWER(?) OR LOWER(vendor_email) LIKE LOWER(?) OR LOWER(registration_number) LIKE LOWER(?))'
      );
      params.push(like, like, like, like);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.sqlite
      .prepare(`SELECT * FROM ownership_claims ${whereClause} ORDER BY created_at DESC`)
      .all(...params) as any[];
    return this.enrichOwnershipClaims(rows);
  }

  async createOwnershipClaim(
    input: {
      shopId: string;
      vendorId: string;
      vendorName: string;
      vendorEmail: string;
      claimantRole?: string;
      contactPhone: string;
      verificationMethod: string;
      registrationNumber?: string;
      documentUrl?: string;
      notes?: string;
    },
    options?: { preserveOwnerId?: boolean }
  ): Promise<OwnershipClaimRecord> {
    const shop = await this.getShopById(input.shopId, true);
    if (!shop) {
      throw new Error('Business listing not found');
    }
    if (shop.ownershipStatus === 'Verified' && shop.ownerId && shop.ownerId !== input.vendorId) {
      throw new Error('This business already has a verified owner');
    }
    if (shop.ownershipStatus === 'Verified' && shop.ownerId === input.vendorId) {
      throw new Error('You are already the verified owner of this business');
    }

    const existingPending = this.sqlite
      .prepare(
        "SELECT id FROM ownership_claims WHERE shop_id = ? AND vendor_id = ? AND status IN ('Verification Pending', 'Claim requested')"
      )
      .get(shop.id, input.vendorId) as { id: string } | undefined;
    if (existingPending) {
      throw new Error('You already have an active verification request pending review for this business');
    }

    const cleanDocUrl = sanitizeMediaUrl(input.documentUrl);
    const cleanReg = (input.registrationNumber || '').trim();
    const initialClaimStatus: OwnershipClaimRecord['status'] =
      cleanDocUrl || cleanReg ? 'Verification Pending' : 'Claim requested';

    const id = `claim-${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const record: OwnershipClaimRecord = {
      id,
      shopId: shop.id,
      shopName: shop.name,
      shopCity: shop.location?.city || '',
      shopDataSource: shop.dataSource || '',
      listingStatus: shop.status,
      vendorId: input.vendorId,
      vendorName: input.vendorName.trim(),
      vendorEmail: input.vendorEmail.trim(),
      claimantRole: (input.claimantRole || 'Owner').trim(),
      contactPhone: input.contactPhone.trim(),
      verificationMethod: input.verificationMethod.trim() || 'Business Registration Document',
      registrationNumber: cleanReg,
      proofDocumentUrl: cleanDocUrl,
      proofNotes: (input.notes || '').trim().slice(0, 1500),
      status: initialClaimStatus,
      adminNote: '',
      reviewedBy: null,
      reviewedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    this.sqlite
      .prepare(
        `INSERT INTO ownership_claims (
          id, shop_id, shop_name, shop_city, shop_data_source, listing_status,
          vendor_id, vendor_name, vendor_email, claimant_role, contact_phone,
          verification_method, registration_number, document_url, notes, status,
          admin_note, reviewed_by, reviewed_at, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', NULL, NULL, ?, ?)`
      )
      .run(
        record.id,
        record.shopId,
        record.shopName,
        record.shopCity,
        record.shopDataSource,
        record.listingStatus,
        record.vendorId,
        record.vendorName,
        record.vendorEmail,
        record.claimantRole,
        record.contactPhone,
        record.verificationMethod,
        record.registrationNumber,
        record.proofDocumentUrl,
        record.proofNotes,
        record.status,
        record.createdAt,
        record.updatedAt
      );

    await this.syncBusinessOwnershipToDb(
      shop.id,
      options?.preserveOwnerId ? input.vendorId : null,
      initialClaimStatus,
      options?.preserveOwnerId
        ? { name: record.vendorName, email: record.vendorEmail }
        : undefined
    );

    await this.recordVerificationHistory({
      shopId: shop.id,
      claimId: record.id,
      previousStatus: shop.ownershipStatus || 'Unclaimed',
      newStatus: initialClaimStatus,
      note: record.proofNotes || `Submitted via ${record.verificationMethod}`,
      actorId: record.vendorId,
      actorEmail: record.vendorEmail || record.vendorName,
      actorRole: 'vendor',
    });

    if (await this.hasSupabaseTable('ownership_claims')) {
      await this.supabase!.from('ownership_claims').insert({
        id: record.id,
        shop_id: record.shopId,
        shop_name: record.shopName,
        vendor_id: record.vendorId,
        vendor_name: record.vendorName,
        vendor_email: record.vendorEmail,
        contact_phone: record.contactPhone,
        verification_method: record.verificationMethod,
        registration_number: record.registrationNumber,
        document_url: record.proofDocumentUrl,
        notes: record.proofNotes,
        status: record.status,
        admin_note: '',
        created_at: record.createdAt,
        updated_at: record.updatedAt,
      });
    }

    const history = await this.listVerificationHistory(shop.id);
    return { ...record, history };
  }

  async reviewOwnershipClaim(
    claimId: string,
    input: {
      decision: 'Verified' | 'Verification Rejected' | 'Verification Pending';
      adminId: string;
      adminNote?: string;
      alsoActivateListing?: boolean;
    }
  ): Promise<{ claim: OwnershipClaimRecord; shop: ShopRecord | null } | null> {
    const row = this.sqlite
      .prepare('SELECT * FROM ownership_claims WHERE id = ?')
      .get(claimId) as any;
    if (!row) return null;

    const now = new Date().toISOString();
    const note = (input.adminNote || '').trim();

    this.sqlite
      .prepare(
        'UPDATE ownership_claims SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?'
      )
      .run(input.decision, note, input.adminId, now, now, claimId);

    if (input.decision === 'Verified') {
      // Supersede any other competing pending claims on this shop
      this.sqlite
        .prepare(
          "UPDATE ownership_claims SET status = 'Verification Rejected', admin_note = ?, reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE shop_id = ? AND id <> ? AND status IN ('Verification Pending', 'Claim requested')"
        )
        .run(
          'Superseded by another approved ownership verification claim.',
          input.adminId,
          now,
          now,
          row.shop_id,
          claimId
        );

      await this.promoteCustomerToVendor(String(row.vendor_id));
      await this.syncBusinessOwnershipToDb(String(row.shop_id), String(row.vendor_id), 'Verified', {
        name: String(row.vendor_name || ''),
        email: String(row.vendor_email || ''),
      });
      if (input.alsoActivateListing) {
        await this.updateShopStatus(String(row.shop_id), 'active');
      }
    } else if (input.decision === 'Verification Pending') {
      await this.syncBusinessOwnershipToDb(String(row.shop_id), null, 'Verification Pending');
    } else {
      const remainingPending = this.sqlite
        .prepare(
          "SELECT COUNT(*) AS count FROM ownership_claims WHERE shop_id = ? AND status IN ('Verification Pending', 'Claim requested')"
        )
        .get(row.shop_id) as { count: number };

      if ((remainingPending?.count || 0) > 0) {
        await this.syncBusinessOwnershipToDb(String(row.shop_id), null, 'Verification Pending');
      } else {
        await this.syncBusinessOwnershipToDb(String(row.shop_id), null, 'Verification Rejected');
      }
    }

    await this.recordVerificationHistory({
      shopId: String(row.shop_id),
      claimId,
      previousStatus: String(row.status || 'Verification Pending'),
      newStatus: input.decision,
      note:
        note ||
        (input.decision === 'Verified'
          ? 'Administrator approved ownership verification'
          : input.decision === 'Verification Pending'
          ? 'Administrator requested additional verification proof'
          : 'Administrator rejected ownership verification claim'),
      actorId: input.adminId,
      actorEmail: 'Administrator',
      actorRole: 'admin',
    });

    if (await this.hasSupabaseTable('ownership_claims')) {
      await this.supabase!
        .from('ownership_claims')
        .update({
          status: input.decision,
          admin_note: note,
          reviewed_by: input.adminId,
          reviewed_at: now,
          updated_at: now,
        })
        .eq('id', claimId);
    }

    const updatedRow = this.sqlite.prepare('SELECT * FROM ownership_claims WHERE id = ?').get(claimId) as any;
    const shop = await this.getShopById(String(row.shop_id), true);
    const history = await this.listVerificationHistory(String(row.shop_id));
    return {
      claim: this.mapOwnershipClaimRow(updatedRow, shop, history),
      shop,
    };
  }

  async adminUpdateBusinessOwnershipStatus(
    shopId: string,
    input: {
      ownershipStatus: OwnershipStatus;
      ownerUserId?: string | null;
      adminId: string;
      note?: string;
    }
  ): Promise<ShopRecord | null> {
    const existing = await this.getShopById(shopId, true);
    if (!existing) return null;

    if (input.ownershipStatus === 'Verified') {
      const targetOwnerId = (input.ownerUserId || existing.ownerId || '').trim();
      if (!targetOwnerId) {
        throw new Error(
          'Cannot mark ownership as Verified without a linked owner account. Approve a vendor claim first.'
        );
      }
      const ownerUser = await this.getUserById(targetOwnerId);
      await this.promoteCustomerToVendor(targetOwnerId);
      await this.syncBusinessOwnershipToDb(shopId, targetOwnerId, 'Verified', {
        name: ownerUser?.name || existing.ownerName,
        email: ownerUser?.email || existing.ownerEmail,
      });
    } else if (input.ownershipStatus === 'Suspended') {
      await this.syncBusinessOwnershipToDb(shopId, existing.ownerId || null, 'Suspended');
    } else if (input.ownershipStatus === 'Claim requested') {
      await this.syncBusinessOwnershipToDb(shopId, null, 'Claim requested');
    } else if (input.ownershipStatus === 'Verification Pending') {
      await this.syncBusinessOwnershipToDb(shopId, null, 'Verification Pending');
    } else if (input.ownershipStatus === 'Verification Rejected') {
      await this.syncBusinessOwnershipToDb(shopId, null, 'Verification Rejected', { name: '', email: '' });
    } else {
      await this.syncBusinessOwnershipToDb(shopId, null, 'Unclaimed', { name: '', email: '' });
    }

    await this.recordVerificationHistory({
      shopId,
      previousStatus: existing.ownershipStatus || 'Unclaimed',
      newStatus: input.ownershipStatus,
      note: input.note || `Ownership status updated to ${input.ownershipStatus}`,
      actorId: input.adminId,
      actorEmail: 'Administrator',
      actorRole: 'admin',
    });

    return this.getShopById(shopId, true);
  }

  // ---------------- MODULE 4: VENDOR PROMOTION STUDIO ----------------

  private mapPromotionalPostRow(row: any): PromotionalPostRecord {
    return {
      id: String(row.id),
      shopId: String(row.shop_id),
      shopName: String(row.shop_name || ''),
      vendorId: String(row.vendor_id),
      postType: row.post_type as PromotionalPostType,
      mediaType: row.media_type as PromotionalMediaType,
      mediaUrl: String(row.media_url || ''),
      productName: String(row.product_name || ''),
      description: String(row.description || ''),
      price: String(row.price || ''),
      discountText: String(row.discount_text || ''),
      promoCode: String(row.promo_code || ''),
      expiresAt: String(row.expires_at || ''),
      businessLocation: String(row.business_location || ''),
      categoryId: String(row.category_id || ''),
      categoryName: String(row.category_name || ''),
      linkedProductId: row.linked_product_id || null,
      linkedProductName: String(row.linked_product_name || ''),
      copyrightConfirmed: Boolean(row.copyright_confirmed),
      status: row.status as PromotionalPostStatus,
      moderationNote: String(row.moderation_note || ''),
      moderatedBy: row.moderated_by || null,
      moderatedAt: row.moderated_at || null,
      viewsCount: Number(row.views_count || 0),
      clicksCount: Number(row.clicks_count || 0),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at || row.created_at),
    };
  }

  autoExpirePromotionalPosts(): void {
    const now = new Date();
    const todayDateStr = now.toISOString().slice(0, 10);
    const res = this.sqlite
      .prepare(
        "UPDATE promotional_posts SET status = 'Expired', updated_at = ? WHERE status = 'Published' AND expires_at <> '' AND substr(expires_at, 1, 10) < ?"
      )
      .run(now.toISOString(), todayDateStr);
    if (res.changes > 0 && this.mode === 'supabase' && this.supabase) {
      // Best-effort sync of newly expired rows if supabase table exists
      this.hasSupabaseTable('promotional_posts').then((exists) => {
        if (!exists || !this.supabase) return;
        this.supabase
          .from('promotional_posts')
          .update({ status: 'Expired', updated_at: now.toISOString() })
          .eq('status', 'Published')
          .lt('expires_at', todayDateStr);
      });
    }
  }

  private getPublishedPromotionsForShop(shopId: string): PromotionalPostRecord[] {
    const rows = this.sqlite
      .prepare(
        "SELECT * FROM promotional_posts WHERE shop_id = ? AND status = 'Published' ORDER BY created_at DESC"
      )
      .all(shopId) as any[];
    return rows.map((r) => this.mapPromotionalPostRow(r));
  }

  async createPromotionalPost(input: {
    shopId: string;
    shopName: string;
    vendorId: string;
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
  }): Promise<PromotionalPostRecord> {
    const id = `promo-${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const status: PromotionalPostStatus = input.submitForModeration ? 'Pending Moderation' : 'Draft';
    const mediaUrl = sanitizeMediaUrl(input.mediaUrl);
    if (!mediaUrl) {
      throw new Error('A valid uploaded image or video URL is required');
    }

    let linkedProductId: string | null = input.linkedProductId ? String(input.linkedProductId).trim() : null;
    let linkedProductName = (input.linkedProductName || '').trim();
    if (linkedProductId) {
      const prod = this.sqlite
        .prepare('SELECT id, name FROM products WHERE id = ? AND shop_id = ?')
        .get(linkedProductId, input.shopId) as { id?: string; name?: string } | undefined;
      if (prod?.id) {
        linkedProductName = prod.name || linkedProductName;
      } else {
        linkedProductId = null;
      }
    }

    const record: PromotionalPostRecord = {
      id,
      shopId: input.shopId,
      shopName: input.shopName.trim(),
      vendorId: input.vendorId,
      postType: input.postType,
      mediaType: input.mediaType,
      mediaUrl,
      productName: input.productName.trim(),
      description: input.description.trim(),
      price: (input.price || '').trim(),
      discountText: (input.discountText || '').trim(),
      promoCode: (input.promoCode || '').trim().toUpperCase(),
      expiresAt: input.expiresAt.trim(),
      businessLocation: (input.businessLocation || '').trim(),
      categoryId: (input.categoryId || '').trim(),
      categoryName: (input.categoryName || '').trim(),
      linkedProductId,
      linkedProductName,
      copyrightConfirmed: Boolean(input.copyrightConfirmed),
      status,
      moderationNote: '',
      moderatedBy: null,
      moderatedAt: null,
      viewsCount: 0,
      clicksCount: 0,
      createdAt: now,
      updatedAt: now,
    };

    this.sqlite
      .prepare(
        `INSERT INTO promotional_posts (
          id, shop_id, shop_name, vendor_id, post_type, media_type, media_url,
          product_name, description, price, discount_text, promo_code, expires_at,
          business_location, category_id, category_name,
          linked_product_id, linked_product_name, copyright_confirmed,
          status, moderation_note, moderated_by, moderated_at, views_count, clicks_count, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', NULL, NULL, 0, 0, ?, ?)`
      )
      .run(
        record.id,
        record.shopId,
        record.shopName,
        record.vendorId ?? null,
        record.postType,
        record.mediaType,
        record.mediaUrl,
        record.productName,
        record.description,
        record.price,
        record.discountText,
        record.promoCode,
        record.expiresAt,
        record.businessLocation,
        record.categoryId,
        record.categoryName,
        record.linkedProductId ?? null,
        record.linkedProductName ?? '',
        record.copyrightConfirmed ? 1 : 0,
        record.status,
        record.createdAt,
        record.updatedAt
      );

    if (await this.hasSupabaseTable('promotional_posts')) {
      await this.supabase!.from('promotional_posts').insert({
        id: record.id,
        shop_id: record.shopId,
        shop_name: record.shopName,
        vendor_id: record.vendorId,
        post_type: record.postType,
        media_type: record.mediaType,
        media_url: record.mediaUrl,
        product_name: record.productName,
        description: record.description,
        price: record.price,
        discount_text: record.discountText,
        promo_code: record.promoCode,
        expires_at: record.expiresAt,
        business_location: record.businessLocation,
        category_id: record.categoryId,
        category_name: record.categoryName,
        linked_product_id: record.linkedProductId,
        linked_product_name: record.linkedProductName,
        copyright_confirmed: record.copyrightConfirmed,
        status: record.status,
        created_at: record.createdAt,
        updated_at: record.updatedAt,
      });
    }

    return record;
  }

  async updatePromotionalPost(
    promoId: string,
    shopId: string,
    vendorId: string,
    input: {
      postType?: PromotionalPostType;
      mediaType?: PromotionalMediaType;
      mediaUrl?: string;
      productName?: string;
      description?: string;
      price?: string;
      discountText?: string;
      promoCode?: string;
      expiresAt?: string;
      businessLocation?: string;
      categoryId?: string;
      categoryName?: string;
      linkedProductId?: string | null;
      linkedProductName?: string;
      copyrightConfirmed?: boolean;
      submitForModeration?: boolean;
      revertToDraft?: boolean;
    }
  ): Promise<PromotionalPostRecord | null> {
    this.autoExpirePromotionalPosts();
    const existingRow = this.sqlite
      .prepare('SELECT * FROM promotional_posts WHERE id = ? AND shop_id = ? AND vendor_id = ?')
      .get(promoId, shopId, vendorId) as any;
    if (!existingRow) return null;

    const existing = this.mapPromotionalPostRow(existingRow);
    const now = new Date().toISOString();

    const nextMediaUrl =
      input.mediaUrl !== undefined ? sanitizeMediaUrl(input.mediaUrl) : existing.mediaUrl;
    if (!nextMediaUrl) {
      throw new Error('A valid image or video URL is required');
    }

    let linkedProductId = existing.linkedProductId || null;
    let linkedProductName = existing.linkedProductName || '';
    if (input.linkedProductId !== undefined) {
      if (input.linkedProductId) {
        const prod = this.sqlite
          .prepare('SELECT id, name FROM products WHERE id = ? AND shop_id = ?')
          .get(String(input.linkedProductId), shopId) as { id?: string; name?: string } | undefined;
        linkedProductId = prod?.id || null;
        linkedProductName = prod?.name || (input.linkedProductName || '').trim();
      } else {
        linkedProductId = null;
        linkedProductName = '';
      }
    }

    let nextStatus: PromotionalPostStatus = existing.status;
    if (input.submitForModeration) {
      nextStatus = 'Pending Moderation';
    } else if (input.revertToDraft) {
      nextStatus = 'Draft';
    } else if (existing.status === 'Published' || existing.status === 'Rejected' || existing.status === 'Expired') {
      // Editing an already moderated or expired promotion returns it to Draft for re-review
      nextStatus = 'Draft';
    }

    const updated: PromotionalPostRecord = {
      ...existing,
      postType: input.postType || existing.postType,
      mediaType: input.mediaType || existing.mediaType,
      mediaUrl: nextMediaUrl,
      productName: input.productName !== undefined ? input.productName.trim() : existing.productName,
      description: input.description !== undefined ? input.description.trim() : existing.description,
      price: input.price !== undefined ? input.price.trim() : existing.price,
      discountText: input.discountText !== undefined ? input.discountText.trim() : existing.discountText,
      promoCode:
        input.promoCode !== undefined ? input.promoCode.trim().toUpperCase() : existing.promoCode,
      expiresAt: input.expiresAt !== undefined ? input.expiresAt.trim() : existing.expiresAt,
      businessLocation:
        input.businessLocation !== undefined ? input.businessLocation.trim() : existing.businessLocation,
      categoryId: input.categoryId !== undefined ? input.categoryId.trim() : existing.categoryId,
      categoryName: input.categoryName !== undefined ? input.categoryName.trim() : existing.categoryName,
      linkedProductId,
      linkedProductName,
      copyrightConfirmed:
        input.copyrightConfirmed !== undefined
          ? Boolean(input.copyrightConfirmed)
          : Boolean(existing.copyrightConfirmed),
      status: nextStatus,
      moderationNote: input.submitForModeration || input.revertToDraft ? '' : existing.moderationNote,
      updatedAt: now,
    };

    this.sqlite
      .prepare(
        `UPDATE promotional_posts SET
          post_type = ?, media_type = ?, media_url = ?, product_name = ?, description = ?,
          price = ?, discount_text = ?, promo_code = ?, expires_at = ?, business_location = ?,
          category_id = ?, category_name = ?, linked_product_id = ?, linked_product_name = ?,
          copyright_confirmed = ?, status = ?, moderation_note = ?, updated_at = ?
         WHERE id = ? AND shop_id = ? AND vendor_id = ?`
      )
      .run(
        updated.postType,
        updated.mediaType,
        updated.mediaUrl,
        updated.productName,
        updated.description,
        updated.price,
        updated.discountText,
        updated.promoCode,
        updated.expiresAt,
        updated.businessLocation,
        updated.categoryId,
        updated.categoryName,
        updated.linkedProductId ?? null,
        updated.linkedProductName ?? '',
        updated.copyrightConfirmed ? 1 : 0,
        updated.status,
        updated.moderationNote,
        updated.updatedAt,
        promoId,
        shopId,
        vendorId
      );

    if (await this.hasSupabaseTable('promotional_posts')) {
      await this.supabase!
        .from('promotional_posts')
        .update({
          post_type: updated.postType,
          media_type: updated.mediaType,
          media_url: updated.mediaUrl,
          product_name: updated.productName,
          description: updated.description,
          price: updated.price,
          discount_text: updated.discountText,
          promo_code: updated.promoCode,
          expires_at: updated.expiresAt,
          business_location: updated.businessLocation,
          category_id: updated.categoryId,
          category_name: updated.categoryName,
          linked_product_id: updated.linkedProductId,
          linked_product_name: updated.linkedProductName,
          copyright_confirmed: updated.copyrightConfirmed,
          status: updated.status,
          moderation_note: updated.moderationNote,
          updated_at: updated.updatedAt,
        })
        .eq('id', promoId);
    }

    return updated;
  }

  async deletePromotionalPost(promoId: string, shopId: string, vendorId: string): Promise<boolean> {
    const existing = this.sqlite
      .prepare('SELECT media_url FROM promotional_posts WHERE id = ? AND shop_id = ? AND vendor_id = ?')
      .get(promoId, shopId, vendorId) as { media_url?: string } | undefined;

    const res = this.sqlite
      .prepare('DELETE FROM promotional_posts WHERE id = ? AND shop_id = ? AND vendor_id = ?')
      .run(promoId, shopId, vendorId);
    if (res.changes > 0 && (await this.hasSupabaseTable('promotional_posts'))) {
      await this.supabase!.from('promotional_posts').delete().eq('id', promoId);
    }

    const mediaUrl = existing?.media_url ? String(existing.media_url) : '';
    if (res.changes > 0 && mediaUrl.startsWith('/uploads/')) {
      try {
        const promoRefs = (
          this.sqlite.prepare('SELECT COUNT(*) AS cnt FROM promotional_posts WHERE media_url = ?').get(mediaUrl) as { cnt: number }
        )?.cnt || 0;
        const imgRefs = (
          this.sqlite.prepare('SELECT COUNT(*) AS cnt FROM shop_images WHERE image_url = ?').get(mediaUrl) as { cnt: number }
        )?.cnt || 0;
        const prodRefs = (
          this.sqlite.prepare('SELECT COUNT(*) AS cnt FROM products WHERE image_url = ?').get(mediaUrl) as { cnt: number }
        )?.cnt || 0;
        const offerRefs = (
          this.sqlite.prepare('SELECT COUNT(*) AS cnt FROM offers WHERE image_url = ?').get(mediaUrl) as { cnt: number }
        )?.cnt || 0;
        if (promoRefs + imgRefs + prodRefs + offerRefs === 0) {
          const safeFilename = path.basename(mediaUrl);
          const uploadsDir = path.resolve(process.cwd(), 'data', 'uploads');
          const filePath = path.resolve(uploadsDir, safeFilename);
          if (filePath.startsWith(uploadsDir + path.sep) && fs.existsSync(filePath)) {
            fs.unlinkSync(filePath);
          }
        }
      } catch {
        // Ignore non-fatal file unlink errors
      }
    }
    return res.changes > 0;
  }

  async listVendorPromotions(vendorId: string, shopId?: string): Promise<PromotionalPostRecord[]> {
    this.autoExpirePromotionalPosts();
    const rows = shopId
      ? (this.sqlite
          .prepare('SELECT * FROM promotional_posts WHERE vendor_id = ? AND shop_id = ? ORDER BY created_at DESC')
          .all(vendorId, shopId) as any[])
      : (this.sqlite
          .prepare('SELECT * FROM promotional_posts WHERE vendor_id = ? ORDER BY created_at DESC')
          .all(vendorId) as any[]);
    return rows.map((r) => this.mapPromotionalPostRow(r));
  }

  async listAdminPromotions(filters?: {
    status?: string;
    postType?: string;
    q?: string;
  }): Promise<PromotionalPostRecord[]> {
    this.autoExpirePromotionalPosts();
    const conditions: string[] = [];
    const params: any[] = [];
    if (filters?.status && filters.status !== 'all') {
      conditions.push('status = ?');
      params.push(filters.status);
    }
    if (filters?.postType && filters.postType !== 'all') {
      conditions.push('post_type = ?');
      params.push(filters.postType);
    }
    if (filters?.q?.trim()) {
      const like = `%${filters.q.trim()}%`;
      conditions.push(
        '(LOWER(product_name) LIKE LOWER(?) OR LOWER(shop_name) LIKE LOWER(?) OR LOWER(description) LIKE LOWER(?) OR LOWER(category_name) LIKE LOWER(?))'
      );
      params.push(like, like, like, like);
    }
    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const rows = this.sqlite
      .prepare(`SELECT * FROM promotional_posts ${whereClause} ORDER BY created_at DESC`)
      .all(...params) as any[];
    return rows.map((r) => this.mapPromotionalPostRow(r));
  }

  async adminModeratePromotion(
    promoId: string,
    input: {
      status: 'Published' | 'Rejected' | 'Expired';
      moderationNote?: string;
      adminId: string;
    }
  ): Promise<PromotionalPostRecord | null> {
    const row = this.sqlite.prepare('SELECT * FROM promotional_posts WHERE id = ?').get(promoId) as any;
    if (!row) return null;

    const now = new Date().toISOString();
    const note = (input.moderationNote || '').trim();
    this.sqlite
      .prepare(
        'UPDATE promotional_posts SET status = ?, moderation_note = ?, moderated_by = ?, moderated_at = ?, updated_at = ? WHERE id = ?'
      )
      .run(input.status, note, input.adminId, now, now, promoId);

    if (await this.hasSupabaseTable('promotional_posts')) {
      await this.supabase!
        .from('promotional_posts')
        .update({
          status: input.status,
          moderation_note: note,
          moderated_by: input.adminId,
          moderated_at: now,
          updated_at: now,
        })
        .eq('id', promoId);
    }

    const updated = this.sqlite.prepare('SELECT * FROM promotional_posts WHERE id = ?').get(promoId) as any;
    return updated ? this.mapPromotionalPostRow(updated) : null;
  }

  async listPublicPromotions(filters?: {
    shopId?: string;
    postType?: string;
    category?: string;
    city?: string;
    limit?: number;
  }): Promise<PromotionalPostRecord[]> {
    this.autoExpirePromotionalPosts();
    const conditions: string[] = ["status = 'Published'"];
    const params: any[] = [];
    if (filters?.shopId) {
      conditions.push('shop_id = ?');
      params.push(filters.shopId);
    }
    if (filters?.postType && filters.postType !== 'all') {
      conditions.push('post_type = ?');
      params.push(filters.postType);
    }
    if (filters?.category && filters.category !== 'all') {
      conditions.push('LOWER(category_name) = LOWER(?)');
      params.push(filters.category.trim());
    }
    if (filters?.city?.trim()) {
      conditions.push('LOWER(business_location) LIKE LOWER(?)');
      params.push(`%${filters.city.trim()}%`);
    }
    const limit = Math.min(100, Math.max(1, Math.floor(Number(filters?.limit) || 40)));
    const rows = this.sqlite
      .prepare(`SELECT * FROM promotional_posts WHERE ${conditions.join(' AND ')} ORDER BY created_at DESC LIMIT ?`)
      .all(...params, limit) as any[];
    if (rows.length === 0) return [];

    const shopIds = [...new Set(rows.map((r) => String(r.shop_id)))];
    const activeShopIds = new Set<string>();
    if (this.mode === 'supabase' && this.supabase) {
      const { data: activeBiz } = await this.supabase
        .from('businesses')
        .select('id, status')
        .in('id', shopIds)
        .eq('status', 'active');
      for (const b of activeBiz || []) activeShopIds.add(String(b.id));
    } else {
      const activeRows = this.sqlite
        .prepare(
          `SELECT id FROM shops WHERE status = 'active' AND id IN (${shopIds.map(() => '?').join(',')})`
        )
        .all(...shopIds) as { id: string }[];
      for (const r of activeRows) activeShopIds.add(String(r.id));
    }

    return rows
      .filter((r) => activeShopIds.has(String(r.shop_id)))
      .map((r) => this.mapPromotionalPostRow(r));
  }

  async trackPromotionEvent(
    promoId: string,
    event: 'view' | 'click' | 'share'
  ): Promise<{ viewsCount: number; clicksCount: number } | null> {
    this.autoExpirePromotionalPosts();
    const col = event === 'view' ? 'views_count' : 'clicks_count';
    const res = this.sqlite
      .prepare(`UPDATE promotional_posts SET ${col} = ${col} + 1 WHERE id = ? AND status = 'Published'`)
      .run(promoId);
    if (res.changes === 0) return null;
    const row = this.sqlite
      .prepare('SELECT id, shop_id, category_name, business_location, views_count, clicks_count FROM promotional_posts WHERE id = ?')
      .get(promoId) as
      | {
          id: string;
          shop_id: string;
          category_name: string;
          business_location: string;
          views_count: number;
          clicks_count: number;
        }
      | undefined;
    if (!row) return null;

    const now = new Date().toISOString();
    const shop = await this.getShopById(String(row.shop_id), true);
    const city = shop?.location?.city || row.business_location || '';
    const area = shop?.location?.area || '';
    this.sqlite
      .prepare(
        'INSERT INTO promotion_events (id, promotion_id, shop_id, event_type, city, area, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
      )
      .run(`pe-${crypto.randomBytes(6).toString('hex')}`, promoId, row.shop_id, event, city, area, now);

    await this.recordUserEvent({
      eventType: event === 'view' ? 'promotion_view' : 'promotion_click',
      shopId: String(row.shop_id),
      promotionId: promoId,
      categoryName: String(row.category_name || shop?.categoryName || ''),
      city,
      area,
      pinCode: shop?.location?.pinCode || '',
    });

    return {
      viewsCount: Number(row.views_count || 0),
      clicksCount: Number(row.clicks_count || 0),
    };
  }

  async incrementProductView(productId: string): Promise<number | null> {
    const res = this.sqlite.prepare('UPDATE products SET views = views + 1 WHERE id = ?').run(productId);
    if (res.changes === 0) return null;
    const row = this.sqlite
      .prepare('SELECT shop_id, category, views FROM products WHERE id = ?')
      .get(productId) as { shop_id: string; category: string; views: number } | undefined;
    if (!row) return null;
    const shop = await this.getShopById(String(row.shop_id), true);
    await this.recordUserEvent({
      eventType: 'product_view',
      shopId: String(row.shop_id),
      productId,
      categoryName: shop?.categoryName || String(row.category || ''),
      city: shop?.location?.city || '',
      area: shop?.location?.area || '',
      pinCode: shop?.location?.pinCode || '',
    });
    return Number(row.views || 0);
  }

  // ---------------- MODULE 8: USER EVENTS (LOCAL PULSE) ----------------

  async recordUserEvent(input: {
    eventType: UserEventType;
    shopId?: string | null;
    productId?: string | null;
    promotionId?: string | null;
    categoryName?: string;
    city?: string;
    area?: string;
    pinCode?: string;
    searchQuery?: string;
    actorRole?: string;
  }): Promise<void> {
    const id = `evt-${crypto.randomBytes(6).toString('hex')}`;
    const now = new Date().toISOString();
    const record = {
      id,
      event_type: input.eventType,
      shop_id: input.shopId || null,
      product_id: input.productId || null,
      promotion_id: input.promotionId || null,
      category_name: (input.categoryName || '').trim().slice(0, 120),
      city: (input.city || '').trim().slice(0, 100),
      area: (input.area || '').trim().slice(0, 120),
      pin_code: (input.pinCode || '').trim().slice(0, 20),
      search_query: (input.searchQuery || '').trim().slice(0, 140),
      actor_role: (input.actorRole || 'anonymous').trim().slice(0, 32),
      created_at: now,
    };

    try {
      this.sqlite
        .prepare(
          `INSERT INTO user_events (
            id, event_type, shop_id, product_id, promotion_id,
            category_name, city, area, pin_code, search_query, actor_role, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          record.id,
          record.event_type,
          record.shop_id,
          record.product_id,
          record.promotion_id,
          record.category_name,
          record.city,
          record.area,
          record.pin_code,
          record.search_query,
          record.actor_role,
          record.created_at
        );

      if (await this.hasSupabaseTable('user_events')) {
        await this.supabase!.from('user_events').insert(record);
      }
    } catch {
      // Never block user flows if analytics telemetry encounters a transient write error
    }
  }

  // ---------------- MODULE 5 & 6: NEARBY OFFERS FEED & NEARNEST SHORTS ----------------

  async listNearbyOffersFeed(filters?: {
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
  }): Promise<NearbyOffersFeedResult> {
    this.autoExpirePromotionalPosts();
    const includeExpired = Boolean(filters?.includeExpired);
    const rows = this.sqlite
      .prepare(
        includeExpired
          ? "SELECT * FROM promotional_posts WHERE status IN ('Published', 'Expired') ORDER BY created_at DESC"
          : "SELECT * FROM promotional_posts WHERE status = 'Published' ORDER BY created_at DESC"
      )
      .all() as any[];

    const promoShopIds = Array.from(new Set(rows.map((r) => String(r.shop_id)).filter(Boolean)));
    const shopCache = new Map<string, ShopRecord>();
    await Promise.all(
      promoShopIds.map(async (sid) => {
        const s = await this.getShopById(sid, true);
        if (s && s.status === 'active') {
          shopCache.set(sid, s);
        }
      })
    );

    const enrichedAll: EnrichedPromotionalPostRecord[] = [];
    for (const row of rows) {
      const shop = shopCache.get(String(row.shop_id));
      if (!shop) continue;
      const mapped = this.mapPromotionalPostRow(row);
      enrichedAll.push({
        ...mapped,
        shopCity: shop.location?.city || '',
        shopDistrict: shop.location?.district || '',
        shopArea: shop.location?.area || '',
        shopPinCode: shop.location?.pinCode || '',
        shopOwnershipStatus: shop.ownershipStatus,
        shopMobile: shop.mobileNumber || '',
      });
    }

    // Active offers & products from active local shops
    const activeOffersRows = this.sqlite
      .prepare("SELECT * FROM offers WHERE status = 'Active' ORDER BY created_at DESC LIMIT 120")
      .all() as any[];
    const offerShopIds = Array.from(
      new Set(activeOffersRows.map((o) => String(o.shop_id)).filter((id) => !shopCache.has(id)))
    );
    await Promise.all(
      offerShopIds.map(async (sid) => {
        const s = await this.getShopById(sid, true);
        if (s && s.status === 'active') {
          shopCache.set(sid, s);
        }
      })
    );

    const productRows = this.sqlite
      .prepare('SELECT * FROM products ORDER BY views DESC, created_at DESC LIMIT 120')
      .all() as any[];
    const prodShopIds = Array.from(
      new Set(productRows.map((p) => String(p.shop_id)).filter((id) => !shopCache.has(id)))
    );
    await Promise.all(
      prodShopIds.map(async (sid) => {
        const s = await this.getShopById(sid, true);
        if (s && s.status === 'active') {
          shopCache.set(sid, s);
        }
      })
    );

    const q = (filters?.q || '').trim().toLowerCase();
    const cat = (filters?.category || '').trim().toLowerCase();
    const city = (filters?.city || '').trim().toLowerCase();
    const district = (filters?.district || '').trim().toLowerCase();
    const area = (filters?.area || '').trim().toLowerCase();
    const pinCode = (filters?.pinCode || '').trim().toLowerCase();

    const matchesLocationAndCategory = (shop: ShopRecord | undefined, itemCategory?: string, itemLoc?: string) => {
      if (!shop) return false;
      if (cat && cat !== 'all') {
        const sc = (shop.categoryName || '').toLowerCase();
        const ic = (itemCategory || '').toLowerCase();
        if (sc !== cat && ic !== cat && !sc.includes(cat) && !ic.includes(cat)) return false;
      }
      if (city && !(shop.location?.city || '').toLowerCase().includes(city) && !(itemLoc || '').toLowerCase().includes(city)) {
        return false;
      }
      if (district && !(shop.location?.district || '').toLowerCase().includes(district)) {
        return false;
      }
      if (area && !(shop.location?.area || '').toLowerCase().includes(area) && !(itemLoc || '').toLowerCase().includes(area)) {
        return false;
      }
      if (pinCode && !(shop.location?.pinCode || '').toLowerCase().includes(pinCode)) {
        return false;
      }
      return true;
    };

    const limit = Math.min(100, Math.max(1, Math.floor(Number(filters?.limit) || 40)));
    const filteredPromos = enrichedAll
      .filter((p) => {
        if (filters?.postType && filters.postType !== 'all' && p.postType !== filters.postType) return false;
        if (filters?.mediaType && filters.mediaType !== 'all' && p.mediaType !== filters.mediaType) return false;
        const shop = shopCache.get(p.shopId);
        if (!matchesLocationAndCategory(shop, p.categoryName, p.businessLocation)) return false;
        if (q) {
          const hay = [
            p.productName,
            p.description,
            p.shopName,
            p.categoryName,
            p.discountText,
            p.promoCode,
            p.businessLocation,
            p.shopCity,
            p.shopArea,
          ]
            .join(' ')
            .toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .slice(0, limit);

    const filteredOffers: OfferRecord[] = [];
    for (const o of activeOffersRows) {
      const shop = shopCache.get(String(o.shop_id));
      const mappedOffer = this.mapOfferRow(o, {
        shopName: shop?.name || '',
        shopCity: shop?.location?.city || '',
        shopArea: shop?.location?.area || '',
        shopCategoryName: shop?.categoryName || '',
        shopOwnershipStatus: shop?.ownershipStatus,
        shopMobile: shop?.mobileNumber || '',
      });
      if (mappedOffer.isExpired && !includeExpired) continue;
      if (!matchesLocationAndCategory(shop, mappedOffer.offerCategory || shop?.categoryName)) continue;
      if (q) {
        const hay = [
          mappedOffer.title,
          mappedOffer.description,
          mappedOffer.code,
          mappedOffer.badgeText,
          mappedOffer.offerCategory || '',
          shop?.name || '',
          shop?.location?.city || '',
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) continue;
      }
      filteredOffers.push(mappedOffer);
    }

    const trendingProducts: TrendingProductRecord[] = [];
    for (const pr of productRows) {
      if (pr.availability === 'Out of stock') continue;
      const shop = shopCache.get(String(pr.shop_id));
      if (!matchesLocationAndCategory(shop, String(pr.category || shop?.categoryName || ''))) continue;
      if (q) {
        const hay = [pr.name, pr.description, pr.category, shop?.name || '', shop?.location?.city || '']
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) continue;
      }
      trendingProducts.push({
        id: String(pr.id),
        shopId: String(pr.shop_id),
        name: String(pr.name),
        description: String(pr.description || ''),
        category: String(pr.category || shop?.categoryName || 'General'),
        price: String(pr.price || ''),
        availability: (pr.availability || 'In stock') as ProductRecord['availability'],
        imageUrl: String(pr.image_url || ''),
        views: Number(pr.views || 0),
        createdAt: String(pr.created_at),
        shopName: shop?.name || '',
        shopCity: shop?.location?.city || '',
        shopDistrict: shop?.location?.district || '',
        shopArea: shop?.location?.area || '',
        shopPinCode: shop?.location?.pinCode || '',
        shopCategoryName: shop?.categoryName || '',
      });
      if (trendingProducts.length >= 24) break;
    }

    const citiesSet = new Set<string>();
    const districtsSet = new Set<string>();
    const areasSet = new Set<string>();
    const pinSet = new Set<string>();
    const catSet = new Set<string>();
    for (const s of shopCache.values()) {
      if (s.location?.city) citiesSet.add(s.location.city);
      if (s.location?.district) districtsSet.add(s.location.district);
      if (s.location?.area) areasSet.add(s.location.area);
      if (s.location?.pinCode) pinSet.add(s.location.pinCode);
      if (s.categoryName) catSet.add(s.categoryName);
    }

    return {
      promotions: filteredPromos,
      offers: filteredOffers.slice(0, 24),
      trendingProducts,
      facets: {
        cities: Array.from(citiesSet).sort(),
        districts: Array.from(districtsSet).sort(),
        areas: Array.from(areasSet).sort(),
        pinCodes: Array.from(pinSet).sort(),
        categories: Array.from(catSet).sort(),
      },
    };
  }

  // ---------------- MODULE 8 & 9: LOCAL PULSE ANALYTICS & GROWTH SUGGESTIONS ----------------

  async getVendorLocalPulseAnalytics(
    vendorId: string,
    shopId: string
  ): Promise<LocalPulseAnalyticsResult | null> {
    const shop = await this.getShopById(shopId, true);
    if (!shop || shop.ownerId !== vendorId) {
      return null;
    }

    const shopPromos = await this.listVendorPromotions(vendorId, shopId);
    const enquiries = await this.listEnquiries({ shopId });
    const favRow = this.sqlite
      .prepare('SELECT COUNT(*) AS count FROM favorites WHERE shop_id = ?')
      .get(shopId) as { count: number } | undefined;
    const favoritesCount = Number(favRow?.count || 0);

    const shopEvents = this.sqlite
      .prepare('SELECT * FROM user_events WHERE shop_id = ? ORDER BY created_at DESC LIMIT 2000')
      .all(shopId) as any[];

    const cityLower = (shop.location?.city || '').trim().toLowerCase();
    const catLower = (shop.categoryName || '').trim().toLowerCase();

    // Aggregated anonymized platform events (never exposes user IDs or coordinates)
    const platformEvents = this.sqlite
      .prepare('SELECT event_type, category_name, city, area, search_query, created_at FROM user_events ORDER BY created_at DESC LIMIT 4000')
      .all() as any[];

    let businessViews = 0;
    let productViewsFromEvents = 0;
    let promoViewsFromEvents = 0;
    let promoClicksFromEvents = 0;

    for (const ev of shopEvents) {
      if (ev.event_type === 'business_view') businessViews++;
      else if (ev.event_type === 'product_view') productViewsFromEvents++;
      else if (ev.event_type === 'promotion_view') promoViewsFromEvents++;
      else if (ev.event_type === 'promotion_click') promoClicksFromEvents++;
    }

    const productViewsSum = Math.max(
      productViewsFromEvents,
      shop.products.reduce((acc, p) => acc + (p.views || 0), 0)
    );
    const promotionViewsSum = Math.max(
      promoViewsFromEvents,
      shopPromos.reduce((acc, p) => acc + (p.viewsCount || 0), 0)
    );
    const promotionClicksSum = Math.max(
      promoClicksFromEvents,
      shopPromos.reduce((acc, p) => acc + (p.clicksCount || 0), 0)
    );

    let localSearchDemand = 0;
    const categoryCounter = new Map<string, number>();
    const localityCounter = new Map<string, { locality: string; city: string; count: number }>();
    const searchTermsCounter = new Map<string, number>();

    for (const ev of platformEvents) {
      const evCat = String(ev.category_name || '').trim();
      const evCity = String(ev.city || '').trim();
      const evArea = String(ev.area || '').trim();
      const evQuery = String(ev.search_query || '').trim();

      if (evCat) {
        categoryCounter.set(evCat, (categoryCounter.get(evCat) || 0) + 1);
      }

      if (evCity || evArea) {
        const locLabel = evArea || evCity;
        const key = `${locLabel.toLowerCase()}__${evCity.toLowerCase()}`;
        const existing = localityCounter.get(key) || {
          locality: locLabel,
          city: evCity || 'Local Area',
          count: 0,
        };
        existing.count += 1;
        localityCounter.set(key, existing);
      }

      if (ev.event_type === 'search') {
        const matchesCat = !catLower || !evCat || evCat.toLowerCase() === catLower;
        const matchesCity = !cityLower || !evCity || evCity.toLowerCase() === cityLower;
        if (matchesCat || matchesCity) {
          localSearchDemand++;
          if (evQuery) {
            const normQ = evQuery.toLowerCase();
            searchTermsCounter.set(normQ, (searchTermsCounter.get(normQ) || 0) + 1);
          }
        }
      }
    }

    // Build real 7-day daily trend buckets
    const now = new Date();
    const weeklyTrends: LocalPulseTrendPoint[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now);
      d.setDate(now.getDate() - i);
      const key = d.toISOString().slice(0, 10);
      const label = d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
      weeklyTrends.push({
        label,
        periodKey: key,
        businessViews: 0,
        productViews: 0,
        promotionClicks: 0,
        enquiries: 0,
        searches: 0,
      });
    }
    const weekMap = new Map(weeklyTrends.map((t) => [t.periodKey, t]));

    // Build real 4-month trend buckets
    const monthlyTrends: LocalPulseTrendPoint[] = [];
    for (let i = 3; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
      monthlyTrends.push({
        label,
        periodKey: key,
        businessViews: 0,
        productViews: 0,
        promotionClicks: 0,
        enquiries: 0,
        searches: 0,
      });
    }
    const monthMap = new Map(monthlyTrends.map((t) => [t.periodKey, t]));

    for (const ev of shopEvents) {
      const dayKey = String(ev.created_at || '').slice(0, 10);
      const monthKey = String(ev.created_at || '').slice(0, 7);
      const applyBucket = (b?: LocalPulseTrendPoint) => {
        if (!b) return;
        if (ev.event_type === 'business_view') b.businessViews++;
        else if (ev.event_type === 'product_view') b.productViews++;
        else if (ev.event_type === 'promotion_click') b.promotionClicks++;
        else if (ev.event_type === 'enquiry') b.enquiries++;
      };
      applyBucket(weekMap.get(dayKey));
      applyBucket(monthMap.get(monthKey));
    }

    for (const ev of platformEvents) {
      if (ev.event_type !== 'search') continue;
      const evCat = String(ev.category_name || '').toLowerCase();
      const evCity = String(ev.city || '').toLowerCase();
      if ((catLower && evCat === catLower) || (cityLower && evCity === cityLower) || (!evCat && !evCity)) {
        const dayKey = String(ev.created_at || '').slice(0, 10);
        const monthKey = String(ev.created_at || '').slice(0, 7);
        const wb = weekMap.get(dayKey);
        if (wb) wb.searches++;
        const mb = monthMap.get(monthKey);
        if (mb) mb.searches++;
      }
    }

    for (const enq of enquiries) {
      const dayKey = String(enq.createdAt || '').slice(0, 10);
      const monthKey = String(enq.createdAt || '').slice(0, 7);
      const wb = weekMap.get(dayKey);
      if (wb && !shopEvents.some((e) => e.event_type === 'enquiry' && String(e.created_at).slice(0, 10) === dayKey)) {
        wb.enquiries++;
      }
      const mb = monthMap.get(monthKey);
      if (mb && !shopEvents.some((e) => e.event_type === 'enquiry' && String(e.created_at).slice(0, 7) === monthKey)) {
        mb.enquiries++;
      }
    }

    const totalCategoryEvents = Array.from(categoryCounter.values()).reduce((a, b) => a + b, 0);
    const categoryInterest = Array.from(categoryCounter.entries())
      .map(([categoryName, count]) => ({
        categoryName,
        count,
        sharePercent: totalCategoryEvents > 0 ? Math.round((count / totalCategoryEvents) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const totalLocalityEvents = Array.from(localityCounter.values()).reduce((a, b) => a + b.count, 0);
    const localityDemand = Array.from(localityCounter.values())
      .map((entry) => ({
        locality: entry.locality,
        city: entry.city,
        count: entry.count,
        sharePercent: totalLocalityEvents > 0 ? Math.round((entry.count / totalLocalityEvents) * 100) : 0,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const topSearchQueries = Array.from(searchTermsCounter.entries())
      .map(([query, count]) => ({ query, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const enquiriesPending = enquiries.filter((e) => e.status === 'New' || e.status === 'Pending').length;
    const enquiriesReplied = enquiries.filter((e) => e.status === 'Responded' || e.status === 'Closed').length;

    // Module 9: Deterministic Rule-Based Smart Vendor Growth Suggestions
    const suggestions: VendorGrowthSuggestion[] = [];

    // Rule 1: Product receives many views but few enquiries
    const highViewProducts = shop.products.filter((p) => (p.views || 0) >= 5);
    for (const prod of highViewProducts.slice(0, 2)) {
      const matchingEnquiries = enquiries.filter((e) =>
        `${e.topic} ${e.message}`.toLowerCase().includes(prod.name.toLowerCase())
      ).length;
      if (matchingEnquiries === 0 || prod.views / Math.max(1, matchingEnquiries) >= 5) {
        suggestions.push({
          id: `sug-prod-ctr-${prod.id}`,
          severity: 'high',
          category: 'Catalog',
          title: `Clarify details for "${prod.name}"`,
          description: `"${prod.name}" has ${prod.views} customer views but ${matchingEnquiries} direct enquiries. Adding clearer pricing, pack sizes, or stock notes can convert more browsers into enquiries (enquiries reflect customer interest, not confirmed sales).`,
          metricLabel: `${prod.views} views · ${matchingEnquiries} enquiries`,
          actionLabel: 'Edit product',
          actionRoute: 'vendor-products',
        });
      }
    }

    // Rule 2: Promotion receives views but few clicks
    const lowCtrPromos = shopPromos.filter(
      (p) => p.status === 'Published' && p.viewsCount >= 5 && p.clicksCount / Math.max(1, p.viewsCount) < 0.08
    );
    for (const promo of lowCtrPromos.slice(0, 2)) {
      const ctr = promo.viewsCount > 0 ? ((promo.clicksCount / promo.viewsCount) * 100).toFixed(1) : '0.0';
      suggestions.push({
        id: `sug-promo-img-${promo.id}`,
        severity: 'high',
        category: 'Promotions',
        title: `Refresh media for "${promo.productName}"`,
        description: `Your ${promo.postType.toLowerCase()} received ${promo.viewsCount} views but only ${promo.clicksCount} clicks (${ctr}% CTR). Try updating its cover image or short video thumbnail and highlighting a clear offer.`,
        metricLabel: `${promo.viewsCount} views · ${promo.clicksCount} clicks`,
        actionLabel: 'Open Promotion Studio',
        actionRoute: 'vendor-promotions',
      });
    }

    // Rule 3: Increasing local search interest
    if (topSearchQueries.length > 0 || localSearchDemand >= 3) {
      const topTerm = topSearchQueries[0];
      suggestions.push({
        id: 'sug-search-interest',
        severity: 'medium',
        category: 'Search Demand',
        title: topTerm
          ? `Highlight items matching "${topTerm.query}"`
          : `Active search interest in ${shop.categoryName}`,
        description: topTerm
          ? `Local shoppers searched for "${topTerm.query}" ${topTerm.count} time${topTerm.count === 1 ? '' : 's'} recently. Feature matching stock in your catalog or publish a promotional post in Nearby Offers.`
          : `${localSearchDemand} local searches matched your category or city recently. Publish a New Arrival or Special Offer to capture nearby demand.`,
        metricLabel: `${localSearchDemand} local searches`,
        actionLabel: 'Create promotion',
        actionRoute: 'vendor-promotions',
      });
    }

    // Rule 4: Missing profile fields (openingHours, description, photos, website)
    const missingProfileItems: string[] = [];
    if (!shop.openingHours?.trim()) missingProfileItems.push('opening hours');
    if (!shop.description?.trim() || shop.description.trim().length < 20) missingProfileItems.push('business description');
    if (shop.images.length === 0) missingProfileItems.push('storefront photos');
    if (missingProfileItems.length > 0) {
      suggestions.push({
        id: 'sug-profile-completeness',
        severity: 'medium',
        category: 'Profile',
        title: `Complete your ${missingProfileItems[0]}`,
        description: `Your storefront is missing ${missingProfileItems.join(', ')}. Complete shop profiles build trust when customers compare local businesses.`,
        metricLabel: `${missingProfileItems.length} missing item${missingProfileItems.length === 1 ? '' : 's'}`,
        actionLabel: 'Update business profile',
        actionRoute: 'vendor-dashboard',
      });
    }

    // Rule 5: Unreplied pending enquiries
    if (enquiriesPending > 0) {
      suggestions.push({
        id: 'sug-pending-enquiries',
        severity: 'high',
        category: 'Enquiries',
        title: `Reply to ${enquiriesPending} pending customer enquir${enquiriesPending === 1 ? 'y' : 'ies'}`,
        description: `Fast replies help nearby customers confirm stock and visit your store. Enquiries represent buyer interest and do not represent confirmed sales.`,
        metricLabel: `${enquiriesPending} awaiting reply`,
        actionLabel: 'Open enquiry inbox',
        actionRoute: 'vendor-enquiries',
      });
    }

    // Rule 6: Empty catalog or no published promotions
    if (shop.products.length === 0) {
      suggestions.push({
        id: 'sug-add-products',
        severity: 'info',
        category: 'Catalog',
        title: 'Add products & pricing to your catalog',
        description: 'Shops with itemized products and clear prices receive more product availability enquiries.',
        metricLabel: '0 catalog items',
        actionLabel: 'Add first product',
        actionRoute: 'vendor-products',
      });
    }

    if (!shopPromos.some((p) => p.status === 'Published')) {
      suggestions.push({
        id: 'sug-publish-promo',
        severity: 'info',
        category: 'Promotions',
        title: 'Feature an offer or short video in Nearby Offers',
        description: 'Submit an approved offer, discount campaign, new arrival, or short product video so local shoppers discover your store in Nearby Offers & NearNest Shorts.',
        metricLabel: '0 live promotions',
        actionLabel: 'Open Promotion Studio',
        actionRoute: 'vendor-promotions',
      });
    }

    return {
      shopId: shop.id,
      shopName: shop.name,
      categoryName: shop.categoryName,
      city: shop.location?.city || '',
      area: shop.location?.area || '',
      summary: {
        businessViews,
        productViews: productViewsSum,
        promotionViews: promotionViewsSum,
        promotionClicks: promotionClicksSum,
        enquiriesTotal: enquiries.length,
        enquiriesPending,
        enquiriesReplied,
        favoritesCount,
        localSearchDemand,
      },
      weeklyTrends,
      monthlyTrends,
      categoryInterest,
      localityDemand,
      topSearchQueries,
      suggestions,
    };
  }

  async getVendorPromotionAnalytics(
    vendorId: string,
    shopId?: string
  ): Promise<{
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
    posts: PromotionalPostRecord[];
  }> {
    const posts = await this.listVendorPromotions(vendorId, shopId);
    let publishedPosts = 0;
    let pendingPosts = 0;
    let draftPosts = 0;
    let expiredPosts = 0;
    let rejectedPosts = 0;
    let totalViews = 0;
    let totalClicks = 0;

    const types: PromotionalPostType[] = ['Offer', 'Discount Campaign', 'New Arrival', 'Product Video'];
    const typeMap = new Map<PromotionalPostType, { count: number; views: number; clicks: number }>();
    for (const t of types) {
      typeMap.set(t, { count: 0, views: 0, clicks: 0 });
    }

    for (const p of posts) {
      if (p.status === 'Published') publishedPosts++;
      else if (p.status === 'Pending Moderation') pendingPosts++;
      else if (p.status === 'Draft') draftPosts++;
      else if (p.status === 'Expired') expiredPosts++;
      else if (p.status === 'Rejected') rejectedPosts++;
      totalViews += p.viewsCount;
      totalClicks += p.clicksCount;

      const bucket = typeMap.get(p.postType);
      if (bucket) {
        bucket.count += 1;
        bucket.views += p.viewsCount;
        bucket.clicks += p.clicksCount;
      }
    }

    const ctrPercent = totalViews > 0 ? Number(((totalClicks / totalViews) * 100).toFixed(1)) : 0;
    return {
      summary: {
        totalPosts: posts.length,
        publishedPosts,
        pendingPosts,
        draftPosts,
        expiredPosts,
        rejectedPosts,
        totalViews,
        totalClicks,
        ctrPercent,
      },
      byType: types.map((postType) => ({ postType, ...(typeMap.get(postType)!) })),
      posts,
    };
  }

  async getBusinessHealthScore(shopId: string): Promise<BusinessHealthScoreResult | null> {
    const shop = await this.getShopById(shopId, true);
    if (!shop) return null;

    const loc = shop.location;
    const missingChecklist: string[] = [];
    const actionableTips: string[] = [];

    // 1. Business Info (max 20)
    let infoScore = 0;
    if (shop.name?.trim() && !isInvalidBusinessName(shop.name)) infoScore += 3;
    else missingChecklist.push('Clear, valid business name');

    if (shop.categoryName?.trim() && !isIncompleteCategoryName(shop.categoryName)) infoScore += 3;
    else missingChecklist.push('Specific business category');

    if (loc?.addressLine?.trim() && loc?.city?.trim()) infoScore += 4;
    else missingChecklist.push('Complete street address and city');

    if (loc?.pinCode?.trim() && loc?.latitude !== null && loc?.longitude !== null) infoScore += 4;
    else missingChecklist.push('PIN code and verified GPS coordinates');

    if (shop.mobileNumber?.trim()) infoScore += 3;
    else missingChecklist.push('Public contact phone number');

    if (shop.description?.trim() && shop.description.trim().length >= 25) infoScore += 3;
    else missingChecklist.push('Detailed business description (25+ characters)');

    // 2. Product Catalogue (max 20)
    const products = shop.products || [];
    let catalogScore = 0;
    if (products.length >= 6) catalogScore = 17;
    else if (products.length >= 3) catalogScore = 14;
    else if (products.length >= 1) catalogScore = 8;
    else missingChecklist.push('Add products or services to your catalog');

    if (products.length > 0) {
      const wellDescribed = products.filter(
        (p) => Boolean(p.price?.trim() || p.priceAmount) && Boolean(p.imageUrl?.trim())
      ).length;
      if (wellDescribed >= Math.ceil(products.length * 0.5)) {
        catalogScore += 3;
      } else {
        missingChecklist.push('Add prices and photos to catalog items');
      }
    }

    // 3. Photos (max 15)
    const photoCount = (shop.images || []).filter((img) => Boolean(img.imageUrl?.trim())).length;
    let photosScore = 0;
    if (photoCount >= 3) photosScore = 15;
    else if (photoCount === 2) photosScore = 11;
    else if (photoCount === 1) photosScore = 7;
    else missingChecklist.push('Upload at least 3 storefront & interior photos');
    if (photoCount > 0 && photoCount < 3) {
      actionableTips.push(`Upload ${3 - photoCount} more storefront photo${3 - photoCount === 1 ? '' : 's'} to earn full photo points.`);
    }

    // 4. Opening Hours (max 10)
    const hasStructuredHours = Boolean(shop.openingTime?.trim() && shop.closingTime?.trim());
    const hasHoursText = Boolean(shop.openingHours?.trim());
    let hoursScore = 0;
    if (hasStructuredHours || (hasHoursText && /\d{1,2}:\d{2}/.test(shop.openingHours))) {
      hoursScore = 10;
    } else if (hasHoursText) {
      hoursScore = 6;
      missingChecklist.push('Use structured opening & closing times (e.g. 09:00 - 21:00)');
    } else {
      missingChecklist.push('Add daily opening and closing hours');
    }

    // 5. Customer Engagement (max 20)
    const now = Date.now();
    const thirtyDaysAgoIso = new Date(now - 30 * 24 * 60 * 60 * 1000).toISOString();
    const recentEvents = this.sqlite
      .prepare('SELECT event_type, created_at FROM user_events WHERE shop_id = ? AND created_at >= ?')
      .all(shopId, thirtyDaysAgoIso) as { event_type: string; created_at: string }[];

    const viewEvents = recentEvents.filter(
      (e) => e.event_type === 'business_view' || e.event_type === 'product_view' || e.event_type === 'promotion_view'
    ).length;
    const highIntentEvents = recentEvents.filter(
      (e) =>
        e.event_type === 'enquiry' ||
        e.event_type === 'favorite_add' ||
        e.event_type === 'promotion_click' ||
        e.event_type === 'offer_click'
    ).length;

    const enquiriesRow = this.sqlite
      .prepare('SELECT COUNT(*) AS cnt FROM customer_enquiries WHERE shop_id = ?')
      .get(shopId) as { cnt: number } | undefined;
    const reviewsRow = this.sqlite
      .prepare("SELECT COUNT(*) AS cnt FROM reviews WHERE shop_id = ? AND status = 'Published'")
      .get(shopId) as { cnt: number } | undefined;
    const favRow = this.sqlite
      .prepare('SELECT COUNT(*) AS cnt FROM favorites WHERE shop_id = ?')
      .get(shopId) as { cnt: number } | undefined;

    const engagementUnits =
      Math.min(10, Math.floor(viewEvents / 2)) +
      Math.min(10, (highIntentEvents + Number(enquiriesRow?.cnt || 0) + Number(favRow?.cnt || 0) + Number(reviewsRow?.cnt || 0)) * 2);
    const engagementScore = Math.min(20, engagementUnits);
    if (engagementScore < 10) {
      actionableTips.push('Publish a local offer or short video in Promotion Studio to attract nearby views and customer enquiries.');
    }

    // 6. Recent Updates (max 15)
    let recentScore = 0;
    const updatedTs = Date.parse(shop.updatedAt || shop.createdAt || '');
    if (Number.isFinite(updatedTs) && now - updatedTs <= 30 * 24 * 60 * 60 * 1000) {
      recentScore += 5;
    } else {
      actionableTips.push('Review and save your business profile details this month to keep your listing fresh.');
    }

    const activePromosRow = this.sqlite
      .prepare("SELECT COUNT(*) AS cnt FROM promotional_posts WHERE shop_id = ? AND status = 'Published'")
      .get(shopId) as { cnt: number } | undefined;
    const todayStr = new Date().toISOString().slice(0, 10);
    const activeOffersCount = (shop.offers || []).filter(
      (o) => o.status === 'Active' && (!o.validUntilDate || o.validUntilDate.slice(0, 10) >= todayStr)
    ).length;
    if ((activePromosRow?.cnt || 0) > 0 || activeOffersCount > 0) {
      recentScore += 5;
    } else {
      actionableTips.push('Create an active Nearby Offer or promotional post so local shoppers discover deals.');
    }

    const sixtyDaysAgoIso = new Date(now - 60 * 24 * 60 * 60 * 1000).toISOString();
    const recentProduct = products.some((p) => p.createdAt >= sixtyDaysAgoIso);
    if (recentProduct || products.length >= 3) {
      recentScore += 5;
    } else {
      actionableTips.push('Update or add fresh catalog items regularly so your stock stays current.');
    }

    const totalScore = Math.min(100, infoScore + catalogScore + photosScore + hoursScore + engagementScore + recentScore);
    const completionPercent = totalScore;
    const tierLabel: BusinessHealthScoreResult['tierLabel'] =
      totalScore >= 75 ? 'Strong Profile' : totalScore >= 45 ? 'Growing Profile' : 'Needs Attention';

    const breakdown: BusinessHealthPillar[] = [
      {
        key: 'business_info',
        label: 'Business Information',
        score: infoScore,
        maxScore: 20,
        summary: `${infoScore}/20 pts — name, category, full address, coordinates, phone & description`,
        missingItems: missingChecklist.filter((m) =>
          /name|category|address|PIN|phone|description/i.test(m)
        ),
      },
      {
        key: 'product_catalog',
        label: 'Product Catalogue',
        score: catalogScore,
        maxScore: 20,
        summary: `${catalogScore}/20 pts — ${products.length} catalog item(s) with pricing & photos`,
        missingItems: missingChecklist.filter((m) => /catalog|prices/i.test(m)),
      },
      {
        key: 'photos',
        label: 'Storefront Photos',
        score: photosScore,
        maxScore: 15,
        summary: `${photosScore}/15 pts — ${photoCount} uploaded photo(s)`,
        missingItems: missingChecklist.filter((m) => /photo/i.test(m)),
      },
      {
        key: 'opening_hours',
        label: 'Opening Hours',
        score: hoursScore,
        maxScore: 10,
        summary: `${hoursScore}/10 pts — ${hasStructuredHours ? `${shop.openingTime} - ${shop.closingTime}` : shop.openingHours || 'Not set'}`,
        missingItems: missingChecklist.filter((m) => /hours|opening/i.test(m)),
      },
      {
        key: 'customer_engagement',
        label: 'Customer Engagement',
        score: engagementScore,
        maxScore: 20,
        summary: `${engagementScore}/20 pts — genuine non-spam views, enquiries, saves & published reviews`,
        missingItems: [],
      },
      {
        key: 'recent_updates',
        label: 'Recent Updates',
        score: recentScore,
        maxScore: 15,
        summary: `${recentScore}/15 pts — recent profile refresh, active offers & catalog updates`,
        missingItems: [],
      },
    ];

    const sevenDaysAgoIso = new Date(now - 7 * 24 * 60 * 60 * 1000).toISOString();
    const fourteenDaysAgoIso = new Date(now - 14 * 24 * 60 * 60 * 1000).toISOString();
    const last7DaysEvents = recentEvents.filter((ev) => String(ev.created_at) >= sevenDaysAgoIso).length;
    const previous7DaysEvents = recentEvents.filter(
      (ev) => String(ev.created_at) >= fourteenDaysAgoIso && String(ev.created_at) < sevenDaysAgoIso
    ).length;
    const deltaPercent =
      previous7DaysEvents > 0
        ? Math.round(((last7DaysEvents - previous7DaysEvents) / previous7DaysEvents) * 100)
        : last7DaysEvents > 0
        ? 100
        : null;

    return {
      shopId: shop.id,
      shopName: shop.name,
      totalScore,
      maxScore: 100,
      completionPercent,
      tierLabel,
      breakdown,
      missingInfo: missingChecklist,
      improvementTips: actionableTips.slice(0, 5),
      activityTrend: {
        last7DaysEvents,
        previous7DaysEvents,
        deltaPercent,
        lastUpdatedAt: shop.updatedAt || shop.createdAt || new Date().toISOString(),
      },
      disclaimer:
        'NearNest Business Health Score reflects profile completeness, storefront media, and recent platform engagement. It does not measure customer satisfaction or serve as official ownership verification.',
    };
  }

  async getAdminPlatformAnalytics(): Promise<AdminPlatformAnalyticsResult> {
    const stats = await this.getAdminDashboardStats();
    const totalReviews = Number(
      (this.sqlite.prepare('SELECT COUNT(*) AS cnt FROM reviews').get() as { cnt: number } | undefined)?.cnt || 0
    );
    const totalEnquiries = Number(
      (this.sqlite.prepare('SELECT COUNT(*) AS cnt FROM customer_enquiries').get() as { cnt: number } | undefined)?.cnt || 0
    );
    const totalOffers = Number(
      (this.sqlite.prepare('SELECT COUNT(*) AS cnt FROM offers').get() as { cnt: number } | undefined)?.cnt || 0
    );
    const thirtyDaysAgoIso = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString();
    const events = this.sqlite
      .prepare('SELECT event_type, category_name, city, area, created_at FROM user_events ORDER BY created_at DESC LIMIT 8000')
      .all() as { event_type: string; category_name?: string; city?: string; area?: string; created_at: string }[];
    const totalEventsLast30Days = events.filter((e) => String(e.created_at) >= thirtyDaysAgoIso).length;

    const now = new Date();
    const monthBuckets: { periodKey: string; label: string }[] = [];
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const periodKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
      monthBuckets.push({ periodKey, label });
    }
    const vendorMap = new Map<string, number>(monthBuckets.map((b) => [b.periodKey, 0]));
    const bizCreatedMap = new Map<string, number>(monthBuckets.map((b) => [b.periodKey, 0]));
    const viewsByMonth = new Map<string, number>(monthBuckets.map((b) => [b.periodKey, 0]));
    const enquiriesByMonth = new Map<string, number>(monthBuckets.map((b) => [b.periodKey, 0]));

    const vendors = await this.listUsersByRole('vendor');
    for (const v of vendors) {
      const mk = String(v.createdAt || '').slice(0, 7);
      if (vendorMap.has(mk)) vendorMap.set(mk, (vendorMap.get(mk) || 0) + 1);
    }

    const catSearchCounts = new Map<string, number>();
    const catListingCounts = new Map<string, number>();
    const localityCounts = new Map<
      string,
      { locality: string; city: string; eventsCount: number; businessesCount: number }
    >();
    const eventTypeCounts = new Map<string, number>();

    for (const ev of events) {
      eventTypeCounts.set(ev.event_type, (eventTypeCounts.get(ev.event_type) || 0) + 1);
      const mk = String(ev.created_at || '').slice(0, 7);
      if (
        (ev.event_type === 'business_view' || ev.event_type === 'product_view' || ev.event_type === 'promotion_view') &&
        viewsByMonth.has(mk)
      ) {
        viewsByMonth.set(mk, (viewsByMonth.get(mk) || 0) + 1);
      }
      if (ev.event_type === 'enquiry' && enquiriesByMonth.has(mk)) {
        enquiriesByMonth.set(mk, (enquiriesByMonth.get(mk) || 0) + 1);
      }
      const cat = String(ev.category_name || '').trim();
      if (cat && (ev.event_type === 'search' || ev.event_type === 'business_view' || ev.event_type === 'product_view')) {
        catSearchCounts.set(cat, (catSearchCounts.get(cat) || 0) + (ev.event_type === 'search' ? 2 : 1));
      }
      const evCity = String(ev.city || '').trim();
      const evArea = String(ev.area || '').trim();
      if (evCity || evArea) {
        const loc = evArea || evCity;
        const key = `${loc.toLowerCase()}__${evCity.toLowerCase()}`;
        const prev = localityCounts.get(key) || {
          locality: loc,
          city: evCity || 'Local',
          eventsCount: 0,
          businessesCount: 0,
        };
        prev.eventsCount += 1;
        localityCounts.set(key, prev);
      }
    }

    if (this.mode === 'supabase' && this.supabase) {
      const { data: recentBiz } = await this.supabase
        .from('businesses')
        .select('created_at, status, category, city, area')
        .order('created_at', { ascending: false })
        .limit(1000);
      for (const b of recentBiz || []) {
        const mk = String(b.created_at || '').slice(0, 7);
        if (bizCreatedMap.has(mk)) {
          bizCreatedMap.set(mk, (bizCreatedMap.get(mk) || 0) + 1);
        }
        if (b.category) {
          const cat = String(b.category).trim();
          catListingCounts.set(cat, (catListingCounts.get(cat) || 0) + 1);
          if (catSearchCounts.size < 8) {
            catSearchCounts.set(cat, (catSearchCounts.get(cat) || 0) + 1);
          }
        }
        if (b.city || b.area) {
          const c = String(b.city || '').trim();
          const a = String(b.area || '').trim();
          const loc = a || c;
          const key = `${loc.toLowerCase()}__${c.toLowerCase()}`;
          const prev = localityCounts.get(key) || {
            locality: loc,
            city: c || 'Local',
            eventsCount: 0,
            businessesCount: 0,
          };
          prev.businessesCount += 1;
          localityCounts.set(key, prev);
        }
      }
    } else {
      const shopRows = this.sqlite
        .prepare(
          `SELECT s.created_at, s.status, s.category_name, l.city, l.area
           FROM shops s LEFT JOIN shop_locations l ON l.shop_id = s.id
           ORDER BY s.created_at DESC LIMIT 2000`
        )
        .all() as any[];
      for (const b of shopRows) {
        const mk = String(b.created_at || '').slice(0, 7);
        if (bizCreatedMap.has(mk)) {
          bizCreatedMap.set(mk, (bizCreatedMap.get(mk) || 0) + 1);
        }
        if (b.category_name) {
          const cat = String(b.category_name).trim();
          catListingCounts.set(cat, (catListingCounts.get(cat) || 0) + 1);
          if (catSearchCounts.size < 8) {
            catSearchCounts.set(cat, (catSearchCounts.get(cat) || 0) + 1);
          }
        }
        if (b.city || b.area) {
          const c = String(b.city || '').trim();
          const a = String(b.area || '').trim();
          const loc = a || c;
          const key = `${loc.toLowerCase()}__${c.toLowerCase()}`;
          const prev = localityCounts.get(key) || {
            locality: loc,
            city: c || 'Local',
            eventsCount: 0,
            businessesCount: 0,
          };
          prev.businessesCount += 1;
          localityCounts.set(key, prev);
        }
      }
    }

    const mostSearchedCategories = Array.from(catSearchCounts.entries())
      .map(([categoryName, searchCount]) => ({
        categoryName,
        searchCount,
        listingCount: catListingCounts.get(categoryName) || 0,
      }))
      .sort((a, b) => b.searchCount - a.searchCount)
      .slice(0, 8);

    const popularLocalities = Array.from(localityCounts.values())
      .sort((a, b) => b.eventsCount + b.businessesCount - (a.eventsCount + a.businessesCount))
      .slice(0, 8);

    const eventLabels: { eventType: UserEventType; label: string }[] = [
      { eventType: 'business_view', label: 'Business Views' },
      { eventType: 'product_view', label: 'Product Views' },
      { eventType: 'search', label: 'Searches' },
      { eventType: 'promotion_view', label: 'Promotion Views' },
      { eventType: 'promotion_click', label: 'Promotion Clicks' },
      { eventType: 'offer_impression', label: 'Offer Impressions' },
      { eventType: 'offer_click', label: 'Offer Clicks' },
      { eventType: 'enquiry', label: 'Customer Enquiries' },
      { eventType: 'favorite_add', label: 'Favorites Saved' },
    ];

    return {
      totals: {
        totalBusinesses: stats.totalBusinesses,
        activeBusinesses: stats.activeBusinesses,
        verifiedBusinesses: stats.verifiedBusinesses ?? 0,
        totalVendors: stats.totalVendors,
        totalCustomers: stats.totalCustomers,
        totalProducts: stats.totalProducts ?? 0,
        totalOffers,
        totalEnquiries,
        totalReviews,
        totalEventsLast30Days,
      },
      vendorRegistrationsTrend: monthBuckets.map((b) => ({
        period: b.periodKey,
        label: b.label,
        newVendors: vendorMap.get(b.periodKey) || 0,
        newBusinesses: bizCreatedMap.get(b.periodKey) || 0,
      })),
      businessGrowthTrend: monthBuckets.map((b) => ({
        period: b.periodKey,
        label: b.label,
        newListings: bizCreatedMap.get(b.periodKey) || 0,
        enquiries: enquiriesByMonth.get(b.periodKey) || 0,
        views: viewsByMonth.get(b.periodKey) || 0,
      })),
      mostSearchedCategories,
      popularLocalities,
      engagementBreakdown: eventLabels.map((e) => ({
        eventType: e.eventType,
        label: e.label,
        count: eventTypeCounts.get(e.eventType) || 0,
      })),
    };
  }

  async getSearchSuggestions(params: { q: string; city?: string; limit?: number }): Promise<SearchSuggestionItem[]> {
    const q = (params.q || '').trim().toLowerCase();
    const limit = Math.min(12, Math.max(1, Number(params.limit) || 8));
    if (!q || q.length < 1) return [];

    const suggestions: SearchSuggestionItem[] = [];
    const seenKeys = new Set<string>();
    const add = (item: SearchSuggestionItem) => {
      const key = `${item.type}:${item.label.toLowerCase()}`;
      if (seenKeys.has(key) || suggestions.length >= limit) return;
      seenKeys.add(key);
      suggestions.push(item);
    };

    const categories = await this.listCategories();
    const matchedCatName = resolveCoreCategoryName(q, categories);
    for (const c of categories) {
      if (
        c.name.toLowerCase().includes(q) ||
        (matchedCatName && c.name.toLowerCase() === matchedCatName.toLowerCase())
      ) {
        add({
          type: 'category',
          label: c.name,
          sublabel: `${c.shopCount || 0} active businesses`,
          categoryName: c.name,
        });
      }
    }

    const prodRows = this.sqlite
      .prepare('SELECT id, shop_id, name, category FROM products WHERE LOWER(name) LIKE LOWER(?) LIMIT 8')
      .all(`%${q}%`) as any[];
    for (const pr of prodRows) {
      const shop = await this.getShopById(String(pr.shop_id), false);
      if (shop) {
        add({
          type: 'product',
          label: String(pr.name),
          sublabel: `Product at ${shop.name}${shop.location?.city ? ` · ${shop.location.city}` : ''}`,
          shopId: shop.id,
        });
      }
    }

    const shopBatch = await this.listShopsPaginated({
      q,
      city: params.city,
      status: 'active',
      page: 1,
      pageSize: 8,
    });
    for (const s of shopBatch.businesses) {
      add({
        type: 'shop',
        label: s.name,
        sublabel: [s.categoryName, s.location?.area || s.location?.city].filter(Boolean).join(' · '),
        shopId: s.id,
      });
      if (s.location?.city && s.location.city.toLowerCase().includes(q)) {
        add({
          type: 'locality',
          label: s.location.city,
          sublabel: s.location.state || 'City',
          city: s.location.city,
          area: s.location.area || '',
        });
      }
    }

    return suggestions.slice(0, limit);
  }

  async uploadFileToSupabaseStorage(
    fileBuffer: Buffer,
    fileName: string,
    mimeType: string
  ): Promise<string | null> {
    if (this.mode !== 'supabase' || !this.supabase) return null;
    const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || 'shop-images';
    const objectPath = `shops/${fileName}`;
    const { error } = await this.supabase.storage
      .from(bucket)
      .upload(objectPath, fileBuffer, { contentType: mimeType, upsert: false });
    if (error) return null;
    const { data } = this.supabase.storage.from(bucket).getPublicUrl(objectPath);
    return data?.publicUrl || null;
  }

  // ---------------- HYPERLOCAL APPROVAL ENGINE ----------------

  async evaluateVendorApproval(
    input: ShopInput,
    options?: { ownerId?: string | null; excludeShopId?: string }
  ): Promise<{
    approvalStatus: VendorApprovalStatus;
    status: ShopStatus;
    verificationStatus: string;
    flagReason: string;
    profileCompletion: number;
    missingMandatoryFields: string[];
    missingOptionalFields: string[];
  }> {
    const metrics = computeVendorProfileMetrics({
      name: input.name,
      ownerName: input.ownerName,
      mobileNumber: input.mobileNumber,
      categoryId: input.categoryId,
      addressLine: input.location?.addressLine,
      city: input.location?.city,
      pinCode: input.location?.pinCode,
      latitude: input.location?.latitude ?? null,
      longitude: input.location?.longitude ?? null,
      openingHours: input.openingHours,
      openingTime: input.openingTime,
      closingTime: input.closingTime,
      description: input.description,
      imagesCount: (input.images || []).filter((i) => Boolean(i?.imageUrl)).length,
      logoUrl: input.logoUrl,
      gstNumber: input.gstNumber,
    });

    if (metrics.missingMandatoryFields.length > 0) {
      return {
        approvalStatus: 'PENDING_DETAILS',
        status: 'pending',
        verificationStatus: 'verification_pending',
        flagReason: '',
        ...metrics,
      };
    }

    const spamReason = isSpammyRegistrationPattern(
      input.mobileNumber,
      input.name,
      input.location?.addressLine || ''
    );
    if (spamReason) {
      return {
        approvalStatus: 'FLAGGED_REVIEW',
        status: 'pending',
        verificationStatus: 'verification_pending',
        flagReason: spamReason,
        ...metrics,
      };
    }

    // Duplicate & anomaly checks against existing shops
    const candidateDigits = normalizePhoneDigits(input.mobileNumber);
    const normName = input.name
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const normCity = (input.location?.city || '').trim().toLowerCase();
    const normPin = (input.location?.pinCode || '').trim().toLowerCase();
    const lat = input.location?.latitude ?? null;
    const lng = input.location?.longitude ?? null;

    interface CandidateRow {
      id: string;
      name: string;
      categoryId: string;
      categoryName: string;
      ownerId: string | null;
      mobileNumber: string;
      status: string;
      city: string;
      pinCode: string;
      latitude: number | null;
      longitude: number | null;
    }

    const candidateRows: CandidateRow[] = [];
    if (this.mode === 'supabase' && this.supabase) {
      const orClauses: string[] = [];
      const safeName = sanitizePostgrestSearch(input.name);
      if (safeName) orClauses.push(`name.ilike.%${safeName}%`);
      const lastDigits = candidateDigits.slice(-8);
      if (lastDigits.length >= 6) orClauses.push(`phone.ilike.%${lastDigits}%`);
      if (lat !== null && lng !== null) {
        orClauses.push(
          `and(latitude.gte.${lat - 0.002},latitude.lte.${lat + 0.002},longitude.gte.${lng - 0.002},longitude.lte.${lng + 0.002})`
        );
      }
      if (orClauses.length > 0) {
        const { data: bizRows } = await this.supabase
          .from('businesses')
          .select('id, name, category, phone, city, pincode, latitude, longitude, status')
          .neq('status', 'rejected')
          .or(orClauses.join(','))
          .limit(300);
        const ids = (bizRows || []).map((r: any) => String(r.id));
        const metaMap = ids.length > 0 ? this.getBusinessMetaMap(ids) : new Map<string, BusinessMetaRow>();
        for (const r of bizRows || []) {
          const meta = metaMap.get(String(r.id));
          candidateRows.push({
            id: String(r.id),
            name: String(r.name || ''),
            categoryId: String(r.category || ''),
            categoryName: String(r.category || ''),
            ownerId: meta?.owner_id || null,
            mobileNumber: String(r.phone || ''),
            status: normalizeShopStatus(r.status),
            city: String(r.city || ''),
            pinCode: String(r.pincode || ''),
            latitude: r.latitude !== null && r.latitude !== undefined ? Number(r.latitude) : null,
            longitude: r.longitude !== null && r.longitude !== undefined ? Number(r.longitude) : null,
          });
        }
      }
    } else {
      const rows = this.sqlite
        .prepare(
          `SELECT s.id, s.name, s.category_id, s.category_name, s.owner_id, s.mobile_number, s.status,
                  l.city, l.pin_code, l.latitude, l.longitude
           FROM shops s
           LEFT JOIN shop_locations l ON l.shop_id = s.id
           WHERE s.status <> 'rejected'`
        )
        .all() as any[];
      for (const r of rows) {
        candidateRows.push({
          id: String(r.id),
          name: String(r.name || ''),
          categoryId: String(r.category_id || ''),
          categoryName: String(r.category_name || ''),
          ownerId: r.owner_id || null,
          mobileNumber: String(r.mobile_number || ''),
          status: normalizeShopStatus(r.status),
          city: String(r.city || ''),
          pinCode: String(r.pin_code || ''),
          latitude: r.latitude !== null && r.latitude !== undefined ? Number(r.latitude) : null,
          longitude: r.longitude !== null && r.longitude !== undefined ? Number(r.longitude) : null,
        });
      }
    }

    const inputCategoryName = (await this.getCategoryById(input.categoryId))?.name || '';

    for (const s of candidateRows) {
      if (options?.excludeShopId && s.id === options.excludeShopId) continue;
      if (s.status === 'rejected') continue;
      const sameOwner = Boolean(options?.ownerId && s.ownerId && s.ownerId === options.ownerId);

      // Same phone number registered on a different shop/owner
      const existingDigits = normalizePhoneDigits(s.mobileNumber);
      if (
        !sameOwner &&
        candidateDigits.length >= 7 &&
        existingDigits.length >= 7 &&
        candidateDigits === existingDigits
      ) {
        return {
          approvalStatus: 'FLAGGED_REVIEW',
          status: 'pending',
          verificationStatus: 'verification_pending',
          flagReason: `Duplicate mobile number (${input.mobileNumber}) matches existing listing "${s.name}"`,
          ...metrics,
        };
      }

      // Same normalized shop name + city or PIN
      const existingName = s.name
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const existingCity = (s.city || '').trim().toLowerCase();
      const existingPin = (s.pinCode || '').trim().toLowerCase();
      if (
        !sameOwner &&
        normName &&
        existingName === normName &&
        ((normCity && existingCity === normCity) || (normPin && existingPin === normPin))
      ) {
        return {
          approvalStatus: 'FLAGGED_REVIEW',
          status: 'pending',
          verificationStatus: 'verification_pending',
          flagReason: `Duplicate shop name and city/PIN matches existing listing "${s.name}"`,
          ...metrics,
        };
      }

      // Identical/near-identical GPS coordinates (< 50m) with same category
      if (
        !sameOwner &&
        lat !== null &&
        lng !== null &&
        s.latitude !== null &&
        s.longitude !== null
      ) {
        const distKm = haversineKm(lat, lng, s.latitude, s.longitude);
        const sameCategory =
          (s.categoryId && s.categoryId === input.categoryId) ||
          (inputCategoryName && s.categoryName.toLowerCase() === inputCategoryName.toLowerCase()) ||
          s.categoryName.toLowerCase() === (input.categoryId || '').toLowerCase();
        if (distKm <= 0.05 && sameCategory) {
          return {
            approvalStatus: 'FLAGGED_REVIEW',
            status: 'pending',
            verificationStatus: 'verification_pending',
            flagReason: `Exact coordinate overlap (${Math.round(distKm * 1000)}m) in the same category with "${s.name}"`,
            ...metrics,
          };
        }
      }
    }

    return {
      approvalStatus: 'APPROVED',
      status: 'active',
      verificationStatus: 'verified',
      flagReason: '',
      ...metrics,
    };
  }

  // ---------------- DELIVERY SETTINGS ----------------

  async updateShopDeliverySettings(
    shopId: string,
    patch: Partial<ShopDeliverySettings>
  ): Promise<ShopRecord | null> {
    const existing = await this.getShopById(shopId, true);
    if (!existing) return null;

    const current = existing.deliverySettings || buildDeliverySettingsFromMeta(undefined);
    const deliveryEnabled =
      patch.deliveryEnabled !== undefined ? Boolean(patch.deliveryEnabled) : current.deliveryEnabled;
    const pickupEnabled =
      patch.pickupEnabled !== undefined ? Boolean(patch.pickupEnabled) : current.pickupEnabled;
    const deliveryAvailable =
      patch.deliveryAvailable !== undefined ? Boolean(patch.deliveryAvailable) : current.deliveryAvailable;
    const deliveryRadiusKm =
      patch.deliveryRadiusKm !== undefined && Number(patch.deliveryRadiusKm) > 0
        ? Number(Number(patch.deliveryRadiusKm).toFixed(2))
        : current.deliveryRadiusKm;
    const deliveryFee =
      patch.deliveryFee !== undefined && Number(patch.deliveryFee) >= 0
        ? Number(Number(patch.deliveryFee).toFixed(2))
        : current.deliveryFee;
    const minOrderAmount =
      patch.minOrderAmount !== undefined && Number(patch.minOrderAmount) >= 0
        ? Number(Number(patch.minOrderAmount).toFixed(2))
        : current.minOrderAmount;
    const prepTimeMinutes =
      patch.prepTimeMinutes !== undefined && Number(patch.prepTimeMinutes) >= 5
        ? Math.round(Number(patch.prepTimeMinutes))
        : current.prepTimeMinutes;
    const pickupInstructions =
      patch.pickupInstructions !== undefined
        ? String(patch.pickupInstructions).trim().slice(0, 400)
        : current.pickupInstructions;
    const deliveryMode: DeliveryMode =
      patch.deliveryMode ||
      (deliveryEnabled && pickupEnabled
        ? 'both'
        : deliveryEnabled
        ? 'vendor_delivery'
        : 'shop_pickup');

    this.upsertBusinessMeta(shopId, {
      deliveryEnabled,
      pickupEnabled,
      deliveryAvailable,
      deliveryRadiusKm,
      deliveryFee,
      minOrderAmount,
      prepTimeMinutes,
      pickupInstructions,
      deliveryMode,
      thirdPartyProvider: patch.thirdPartyProvider !== undefined ? patch.thirdPartyProvider : current.thirdPartyProvider,
    });

    return this.getShopById(shopId, true);
  }

  // ---------------- SMART NEARBY SEARCH & DISCOVERY ----------------

  async searchNearbyProductsAndShops(params: {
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
  }): Promise<NearbySearchResult> {
    const q = (params.q || '').trim().toLowerCase();
    const hasCoords =
      params.lat !== undefined &&
      params.lat !== null &&
      params.lng !== undefined &&
      params.lng !== null &&
      Number.isFinite(params.lat) &&
      Number.isFinite(params.lng);

    const activeShops: ShopRecord[] = [];
    for (let page = 1; page <= 5; page++) {
      const batch = await this.listShopsPaginated({
        status: 'active',
        categoryId: params.categoryId && params.categoryId !== 'all' ? params.categoryId : undefined,
        category: params.category && params.category !== 'all' ? params.category : undefined,
        openNow: params.openNow,
        page,
        pageSize: 100,
      });
      activeShops.push(...batch.businesses);
      if (page >= batch.totalPages || batch.businesses.length === 0) break;
    }

    const reviewAggs = this.getPublishedReviewAggregatesMap(activeShops.map((s) => s.id));
    const sortBy = params.sortBy || 'best_match';
    const maxRadius = params.radiusKm && params.radiusKm > 0 ? params.radiusKm : 50;

    const productResults: NearbyProductResult[] = [];
    const shopResults: NearbyShopResult[] = [];
    const categoryListForSearch = q && activeShops.length > 0 ? await this.listCategories() : [];
    const aliasTerms = q ? getCategorySearchTerms(q, categoryListForSearch) : [];
    const resolvedQueryCat = q ? resolveCoreCategoryName(q, categoryListForSearch) : null;

    for (const shop of activeShops) {
      if (params.openNow && !isShopReliableOpenNow(shop)) continue;
      const ds = shop.deliverySettings || buildDeliverySettingsFromMeta(undefined);
      if (params.deliveryOnly && !(ds.deliveryEnabled && ds.deliveryAvailable)) continue;
      if (params.pickupOnly && !ds.pickupEnabled) continue;

      const loc = shop.location;
      const cityLower = (loc?.city || '').toLowerCase();
      const areaLower = (loc?.area || '').toLowerCase();
      const pinLower = (loc?.pinCode || '').toLowerCase();

      let distanceKm: number | null = null;
      if (
        hasCoords &&
        loc?.latitude !== null &&
        loc?.latitude !== undefined &&
        loc?.longitude !== null &&
        loc?.longitude !== undefined
      ) {
        distanceKm = haversineKm(params.lat!, params.lng!, loc.latitude, loc.longitude);
        if (params.radiusKm && params.radiusKm > 0 && distanceKm > maxRadius) {
          continue;
        }
      }

      // Manual city / area / pin filters when provided (or fallback if no GPS)
      if (params.city?.trim() && !cityLower.includes(params.city.trim().toLowerCase())) {
        if (!hasCoords) continue;
      }
      if (params.area?.trim() && !areaLower.includes(params.area.trim().toLowerCase())) {
        if (!hasCoords) continue;
      }
      if (params.pinCode?.trim() && !pinLower.includes(params.pinCode.trim().toLowerCase())) {
        if (!hasCoords) continue;
      }

      const agg = reviewAggs.get(shop.id);
      const ratingAvg = agg?.avg || shop.ratingAvg || 0;
      const ratingCount = agg?.count || shop.ratingCount || 0;
      const withinDeliveryRadius =
        ds.deliveryEnabled &&
        ds.deliveryAvailable &&
        (distanceKm === null || distanceKm <= ds.deliveryRadiusKm);
      const estimatedDeliveryMinutes =
        ds.deliveryEnabled && ds.deliveryAvailable
          ? ds.prepTimeMinutes + (distanceKm !== null ? Math.round(distanceKm * 4 + 8) : 15)
          : ds.pickupEnabled
          ? ds.prepTimeMinutes
          : null;

      const availableProducts = shop.products.filter(
        (p) => p.availability !== 'Out of stock' && Number(p.stockQty ?? 10) > 0
      );

      const shopResolvedCat = q ? resolveCoreCategoryName(shop.categoryName, categoryListForSearch) : null;
      const shopMatchesQuery =
        !q ||
        shop.name.toLowerCase().includes(q) ||
        shop.categoryName.toLowerCase().includes(q) ||
        (resolvedQueryCat && shopResolvedCat && resolvedQueryCat.toLowerCase() === shopResolvedCat.toLowerCase()) ||
        aliasTerms.some((term) => shop.categoryName.toLowerCase().includes(term)) ||
        (loc?.area || '').toLowerCase().includes(q) ||
        (loc?.city || '').toLowerCase().includes(q);

      const matchingProducts = availableProducts.filter((p) => {
        if (!q) return true;
        const hay = `${p.name} ${p.brand || ''} ${p.category} ${p.description} ${shop.name}`.toLowerCase();
        return hay.includes(q);
      });

      const locBonus =
        (params.city && cityLower.includes(params.city.trim().toLowerCase()) ? 18 : 0) +
        (params.area && areaLower.includes(params.area.trim().toLowerCase()) ? 14 : 0) +
        (params.pinCode && pinLower.includes(params.pinCode.trim().toLowerCase()) ? 20 : 0);

      for (const p of matchingProducts) {
        const numericPrice = p.priceAmount ?? parseNumericPrice(p.price) ?? 0;
        const distScore = distanceKm !== null ? Math.max(0, 40 - distanceKm * 3.5) : 15 + locBonus;
        const deliveryScore =
          withinDeliveryRadius && ds.deliveryEnabled
            ? 18
            : ds.pickupEnabled
            ? 8
            : 0;
        const speedScore =
          estimatedDeliveryMinutes !== null ? Math.max(0, 15 - estimatedDeliveryMinutes * 0.2) : 0;
        const ratingScore = ratingAvg * 4 + Math.min(8, ratingCount * 0.8);
        const exactNameBoost =
          q && p.name.toLowerCase().startsWith(q)
            ? 16
            : q && p.name.toLowerCase().includes(q)
            ? 10
            : 0;
        const stockScore = Math.min(8, Number(p.stockQty ?? 10) * 0.5);
        const profileBonus = ((shop.profileCompletion ?? 70) / 100) * 5;
        const priceEfficiency = numericPrice > 0 ? Math.max(0, 8 - Math.log10(numericPrice + 1) * 2) : 2;
        const rankingScore = Number(
          (
            distScore +
            deliveryScore +
            speedScore +
            ratingScore +
            exactNameBoost +
            stockScore +
            profileBonus +
            priceEfficiency
          ).toFixed(2)
        );

        productResults.push({
          product: p,
          shopId: shop.id,
          shopName: shop.name,
          shopCategoryName: shop.categoryName,
          shopCity: loc?.city || '',
          shopArea: loc?.area || '',
          shopPinCode: loc?.pinCode || '',
          shopAddress: loc?.addressLine || '',
          shopImageUrl: shop.images?.[0]?.imageUrl || '',
          isOpenNow: shop.isOpenNow,
          openingHours: shop.openingHours,
          ratingAvg,
          ratingCount,
          distanceKm,
          estimatedDeliveryMinutes,
          deliveryEnabled: ds.deliveryEnabled,
          pickupEnabled: ds.pickupEnabled,
          deliveryAvailable: ds.deliveryAvailable,
          deliveryFee: ds.deliveryFee,
          minOrderAmount: ds.minOrderAmount,
          deliveryRadiusKm: ds.deliveryRadiusKm,
          withinDeliveryRadius,
          profileCompletion: shop.profileCompletion ?? 70,
          rankingScore,
        });
      }

      if (shopMatchesQuery || matchingProducts.length > 0) {
        const distScore = distanceKm !== null ? Math.max(0, 42 - distanceKm * 3.5) : 14 + locBonus;
        const availBoost = Math.min(18, availableProducts.length * 2.5);
        const matchBoost = matchingProducts.length > 0 ? 15 + Math.min(10, matchingProducts.length * 2) : 0;
        const deliveryScore = withinDeliveryRadius && ds.deliveryEnabled ? 15 : ds.pickupEnabled ? 7 : 0;
        const ratingScore = ratingAvg * 4.5 + Math.min(8, ratingCount * 0.8);
        const speedScore =
          estimatedDeliveryMinutes !== null ? Math.max(0, 12 - estimatedDeliveryMinutes * 0.15) : 0;
        const shopScore = Number(
          (distScore + availBoost + matchBoost + deliveryScore + ratingScore + speedScore).toFixed(2)
        );

        shopResults.push({
          shop,
          distanceKm,
          estimatedDeliveryMinutes,
          availableProductsCount: availableProducts.length,
          matchingProductsCount: matchingProducts.length,
          ratingAvg,
          ratingCount,
          withinDeliveryRadius,
          rankingScore: shopScore,
        });
      }
    }

    const compareProducts = (a: NearbyProductResult, b: NearbyProductResult): number => {
      if (sortBy === 'nearest') {
        const da = a.distanceKm ?? 99999;
        const db = b.distanceKm ?? 99999;
        return da - db || b.rankingScore - a.rankingScore;
      }
      if (sortBy === 'lowest_price') {
        const pa = a.product.priceAmount ?? parseNumericPrice(a.product.price) ?? 999999;
        const pb = b.product.priceAmount ?? parseNumericPrice(b.product.price) ?? 999999;
        return pa - pb || b.rankingScore - a.rankingScore;
      }
      if (sortBy === 'fastest_delivery') {
        const ta = a.estimatedDeliveryMinutes ?? 99999;
        const tb = b.estimatedDeliveryMinutes ?? 99999;
        return ta - tb || b.rankingScore - a.rankingScore;
      }
      if (sortBy === 'highest_rated') {
        return b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount || b.rankingScore - a.rankingScore;
      }
      return b.rankingScore - a.rankingScore;
    };

    const compareShops = (a: NearbyShopResult, b: NearbyShopResult): number => {
      if (sortBy === 'nearest') {
        const da = a.distanceKm ?? 99999;
        const db = b.distanceKm ?? 99999;
        return da - db || b.rankingScore - a.rankingScore;
      }
      if (sortBy === 'fastest_delivery') {
        const ta = a.estimatedDeliveryMinutes ?? 99999;
        const tb = b.estimatedDeliveryMinutes ?? 99999;
        return ta - tb || b.rankingScore - a.rankingScore;
      }
      if (sortBy === 'highest_rated') {
        return b.ratingAvg - a.ratingAvg || b.ratingCount - a.ratingCount || b.rankingScore - a.rankingScore;
      }
      return b.rankingScore - a.rankingScore;
    };

    productResults.sort(compareProducts);
    shopResults.sort(compareShops);

    const limit = params.limit && params.limit > 0 ? params.limit : 120;
    const bestNearbyShop =
      [...shopResults].sort((a, b) => b.rankingScore - a.rankingScore)[0] || null;

    return {
      products: productResults.slice(0, limit),
      shops: shopResults.slice(0, limit),
      bestNearbyShop,
      totalProducts: productResults.length,
      totalShops: shopResults.length,
    };
  }

  // ---------------- CUSTOMER SAVED ADDRESSES ----------------

  private mapAddressRow(row: any): CustomerAddressRecord {
    return {
      id: String(row.id),
      userId: String(row.user_id),
      label: row.label || 'Home',
      recipientName: row.recipient_name || '',
      phone: row.phone || '',
      addressLine: row.address_line || '',
      area: row.area || '',
      city: row.city || '',
      district: row.district || '',
      state: row.state || '',
      pinCode: row.pin_code || '',
      landmark: row.landmark || '',
      latitude: row.latitude !== null && row.latitude !== undefined ? Number(row.latitude) : null,
      longitude: row.longitude !== null && row.longitude !== undefined ? Number(row.longitude) : null,
      isDefault: Boolean(row.is_default),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async listCustomerAddresses(userId: string): Promise<CustomerAddressRecord[]> {
    const rows = this.sqlite
      .prepare(
        'SELECT * FROM customer_addresses WHERE user_id = ? ORDER BY is_default DESC, updated_at DESC'
      )
      .all(userId) as any[];
    return rows.map((r) => this.mapAddressRow(r));
  }

  async saveCustomerAddress(
    userId: string,
    input: {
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
  ): Promise<CustomerAddressRecord> {
    const db = this.sqlite;
    const now = new Date().toISOString();
    const existingCountRow = db
      .prepare('SELECT COUNT(*) AS cnt FROM customer_addresses WHERE user_id = ?')
      .get(userId) as { cnt: number };
    const shouldBeDefault = Boolean(input.isDefault) || Number(existingCountRow?.cnt || 0) === 0;

    const lat =
      input.latitude !== undefined && input.latitude !== null && Number.isFinite(Number(input.latitude))
        ? Number(input.latitude)
        : null;
    const lng =
      input.longitude !== undefined && input.longitude !== null && Number.isFinite(Number(input.longitude))
        ? Number(input.longitude)
        : null;

    db.exec('BEGIN IMMEDIATE');
    try {
      if (shouldBeDefault) {
        db.prepare('UPDATE customer_addresses SET is_default = 0 WHERE user_id = ?').run(userId);
      }
      if (addressId) {
        const res = db
          .prepare(
            `UPDATE customer_addresses
             SET label = ?, recipient_name = ?, phone = ?, address_line = ?, area = ?, city = ?,
                 district = ?, state = ?, pin_code = ?, landmark = ?, latitude = ?, longitude = ?,
                 is_default = ?, updated_at = ?
             WHERE id = ? AND user_id = ?`
          )
          .run(
            (input.label || 'Home').trim(),
            (input.recipientName || '').trim(),
            (input.phone || '').trim(),
            input.addressLine.trim(),
            (input.area || '').trim(),
            input.city.trim(),
            (input.district || '').trim(),
            (input.state || '').trim(),
            input.pinCode.trim(),
            (input.landmark || '').trim(),
            lat,
            lng,
            shouldBeDefault ? 1 : 0,
            now,
            addressId,
            userId
          );
        if (res.changes === 0) {
          throw new Error('Address not found');
        }
        db.exec('COMMIT');
        const updated = db.prepare('SELECT * FROM customer_addresses WHERE id = ?').get(addressId) as any;
        return this.mapAddressRow(updated);
      }

      const id = `addr-${crypto.randomBytes(5).toString('hex')}`;
      db.prepare(
        `INSERT INTO customer_addresses (
          id, user_id, label, recipient_name, phone, address_line, area, city,
          district, state, pin_code, landmark, latitude, longitude, is_default, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        id,
        userId,
        (input.label || 'Home').trim(),
        (input.recipientName || '').trim(),
        (input.phone || '').trim(),
        input.addressLine.trim(),
        (input.area || '').trim(),
        input.city.trim(),
        (input.district || '').trim(),
        (input.state || '').trim(),
        input.pinCode.trim(),
        (input.landmark || '').trim(),
        lat,
        lng,
        shouldBeDefault ? 1 : 0,
        now,
        now
      );
      db.exec('COMMIT');
      const created = db.prepare('SELECT * FROM customer_addresses WHERE id = ?').get(id) as any;
      return this.mapAddressRow(created);
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  async deleteCustomerAddress(userId: string, addressId: string): Promise<boolean> {
    const res = this.sqlite
      .prepare('DELETE FROM customer_addresses WHERE id = ? AND user_id = ?')
      .run(addressId, userId);
    return res.changes > 0;
  }

  // ---------------- CUSTOMER CART ----------------

  async listCartItems(userId: string): Promise<CartItemRecord[]> {
    const rows = this.sqlite
      .prepare('SELECT * FROM cart_items WHERE user_id = ? ORDER BY updated_at DESC')
      .all(userId) as any[];
    if (rows.length === 0) return [];

    const items: CartItemRecord[] = [];
    for (const row of rows) {
      const prod = this.sqlite.prepare('SELECT * FROM products WHERE id = ?').get(row.product_id) as any;
      if (!prod) continue;
      const shop = await this.getShopById(String(row.shop_id), false);
      if (!shop) continue;
      const ds = shop.deliverySettings || buildDeliverySettingsFromMeta(undefined);
      const unitPrice =
        prod.price_amount !== null && prod.price_amount !== undefined
          ? Number(prod.price_amount)
          : parseNumericPrice(prod.price) ?? 0;
      const availableStock = Number(prod.stock_qty ?? 0);
      items.push({
        id: row.id,
        userId,
        shopId: shop.id,
        shopName: shop.name,
        productId: prod.id,
        productName: prod.name,
        brand: prod.brand || '',
        unit: prod.unit || '',
        imageUrl: prod.image_url || '',
        unitPrice,
        priceDisplay: prod.price || formatRupeePrice(unitPrice),
        quantity: Number(row.quantity),
        availableStock: prod.availability === 'Out of stock' ? 0 : availableStock,
        deliveryEnabled: ds.deliveryEnabled,
        pickupEnabled: ds.pickupEnabled,
        deliveryAvailable: ds.deliveryAvailable,
        deliveryFee: ds.deliveryFee,
        minOrderAmount: ds.minOrderAmount,
        prepTimeMinutes: ds.prepTimeMinutes,
        deliveryRadiusKm: ds.deliveryRadiusKm,
        shopLatitude: shop.location?.latitude ?? null,
        shopLongitude: shop.location?.longitude ?? null,
        shopCity: shop.location?.city || '',
        shopArea: shop.location?.area || '',
        shopPinCode: shop.location?.pinCode || '',
        pickupInstructions: ds.pickupInstructions || '',
        updatedAt: row.updated_at,
      });
    }
    return items;
  }

  async upsertCartItem(
    userId: string,
    productId: string,
    quantity: number
  ): Promise<CartItemRecord[]> {
    const cleanQty = Math.floor(Number(quantity));
    const prod = this.sqlite.prepare('SELECT * FROM products WHERE id = ?').get(productId) as any;
    if (!prod) {
      throw new Error('Product not found');
    }
    const shop = await this.getShopById(String(prod.shop_id), false);
    if (!shop) {
      throw new Error('This shop is currently unavailable for orders');
    }
    const stockQty = Number(prod.stock_qty ?? 0);
    if (prod.availability === 'Out of stock' || stockQty <= 0) {
      throw new Error(`"${prod.name}" is currently out of stock`);
    }
    if (cleanQty <= 0) {
      await this.removeCartItem(userId, productId);
      return this.listCartItems(userId);
    }
    if (cleanQty > stockQty) {
      throw new Error(`Only ${stockQty} unit(s) available for "${prod.name}"`);
    }

    const now = new Date().toISOString();
    const existing = this.sqlite
      .prepare('SELECT id FROM cart_items WHERE user_id = ? AND product_id = ?')
      .get(userId, productId) as { id?: string } | undefined;

    if (existing?.id) {
      this.sqlite
        .prepare('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE id = ?')
        .run(cleanQty, now, existing.id);
    } else {
      const id = `cart-${crypto.randomBytes(5).toString('hex')}`;
      this.sqlite
        .prepare(
          'INSERT INTO cart_items (id, user_id, shop_id, product_id, quantity, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
        )
        .run(id, userId, shop.id, productId, cleanQty, now, now);
    }
    return this.listCartItems(userId);
  }

  async removeCartItem(userId: string, productId: string): Promise<CartItemRecord[]> {
    this.sqlite
      .prepare('DELETE FROM cart_items WHERE user_id = ? AND (product_id = ? OR id = ?)')
      .run(userId, productId, productId);
    return this.listCartItems(userId);
  }

  async clearCartForShop(userId: string, shopId?: string): Promise<void> {
    if (shopId) {
      this.sqlite.prepare('DELETE FROM cart_items WHERE user_id = ? AND shop_id = ?').run(userId, shopId);
    } else {
      this.sqlite.prepare('DELETE FROM cart_items WHERE user_id = ?').run(userId);
    }
  }

  // ---------------- CUSTOMER SEARCH HISTORY ----------------

  async listSearchHistory(userId: string, limit = 20): Promise<SearchHistoryRecord[]> {
    const rows = this.sqlite
      .prepare('SELECT * FROM search_history WHERE user_id = ? ORDER BY created_at DESC LIMIT ?')
      .all(userId, Math.min(50, Math.max(1, limit))) as any[];
    return rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      queryText: r.query_text,
      categoryName: r.category_name || '',
      city: r.city || '',
      area: r.area || '',
      pinCode: r.pin_code || '',
      resultsCount: Number(r.results_count || 0),
      createdAt: r.created_at,
    }));
  }

  async recordSearchHistory(
    userId: string,
    entry: {
      queryText: string;
      categoryName?: string;
      city?: string;
      area?: string;
      pinCode?: string;
      resultsCount?: number;
    }
  ): Promise<void> {
    const q = entry.queryText.trim();
    if (!q) return;
    const now = new Date().toISOString();
    const existing = this.sqlite
      .prepare(
        'SELECT id FROM search_history WHERE user_id = ? AND LOWER(query_text) = LOWER(?) AND LOWER(city) = LOWER(?)'
      )
      .get(userId, q, (entry.city || '').trim()) as { id?: string } | undefined;

    if (existing?.id) {
      this.sqlite
        .prepare('UPDATE search_history SET results_count = ?, created_at = ? WHERE id = ?')
        .run(Number(entry.resultsCount || 0), now, existing.id);
      return;
    }

    const id = `sh-${crypto.randomBytes(5).toString('hex')}`;
    this.sqlite
      .prepare(
        `INSERT INTO search_history (id, user_id, query_text, category_name, city, area, pin_code, results_count, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        userId,
        q.slice(0, 140),
        (entry.categoryName || '').trim(),
        (entry.city || '').trim(),
        (entry.area || '').trim(),
        (entry.pinCode || '').trim(),
        Number(entry.resultsCount || 0),
        now
      );
  }

  async clearSearchHistory(userId: string): Promise<void> {
    this.sqlite.prepare('DELETE FROM search_history WHERE user_id = ?').run(userId);
  }

  // ---------------- ORDERS & LIFECYCLE ----------------

  private mapOrderRow(row: any): OrderRecord {
    const itemRows = this.sqlite
      .prepare('SELECT * FROM order_items WHERE order_id = ?')
      .all(row.id) as any[];
    const historyRows = this.sqlite
      .prepare('SELECT * FROM order_status_history WHERE order_id = ? ORDER BY created_at ASC')
      .all(row.id) as any[];
    let snapshot: DeliveryAddressSnapshot | null = null;
    if (row.delivery_address_snapshot_json) {
      try {
        snapshot = JSON.parse(row.delivery_address_snapshot_json);
      } catch {
        snapshot = null;
      }
    }

    return {
      id: row.id,
      orderNumber: row.order_number,
      customerId: row.customer_id,
      customerName: row.customer_name,
      customerEmail: row.customer_email || '',
      customerPhone: row.customer_phone || '',
      shopId: row.shop_id,
      shopName: row.shop_name,
      shopPhone: row.shop_phone || '',
      shopCity: row.shop_city || '',
      shopArea: row.shop_area || '',
      shopAddress: row.shop_address || '',
      fulfillmentType: row.fulfillment_type as FulfillmentType,
      paymentMethod: row.payment_method as OrderPaymentMethod,
      paymentReference: row.payment_reference || '',
      deliverySlot: row.delivery_slot || 'ASAP',
      deliveryAddressId: row.delivery_address_id || null,
      deliveryAddressSnapshot: snapshot,
      pickupInstructions: row.pickup_instructions || '',
      subtotalAmount: Number(row.subtotal_amount || 0),
      deliveryFeeAmount: Number(row.delivery_fee_amount || 0),
      totalAmount: Number(row.total_amount || 0),
      estimatedMinutes: Number(row.estimated_minutes || 30),
      distanceKm: row.distance_km !== null && row.distance_km !== undefined ? Number(row.distance_km) : null,
      status: row.status as OrderStatus,
      rejectionReason: row.rejection_reason || '',
      cancellationReason: row.cancellation_reason || '',
      notes: row.notes || '',
      idempotencyKey: row.idempotency_key || '',
      items: itemRows.map((i) => ({
        id: i.id,
        orderId: i.order_id,
        productId: i.product_id,
        productName: i.product_name,
        brand: i.brand || '',
        unit: i.unit || '',
        imageUrl: i.image_url || '',
        unitPrice: Number(i.unit_price || 0),
        quantity: Number(i.quantity || 1),
        lineTotal: Number(i.line_total || 0),
      })),
      history: historyRows.map((h) => ({
        id: h.id,
        orderId: h.order_id,
        status: h.status as OrderStatus,
        note: h.note || '',
        actorRole: h.actor_role,
        actorName: h.actor_name || '',
        createdAt: h.created_at,
      })),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async getOrderById(orderId: string): Promise<OrderRecord | null> {
    const row = this.sqlite.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
    return row ? this.mapOrderRow(row) : null;
  }

  async createOrder(
    customer: SessionUser,
    input: {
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
    }
  ): Promise<{ order: OrderRecord; duplicate: boolean }> {
    const cleanKey = (input.idempotencyKey || '').trim();
    if (cleanKey) {
      const dup = this.sqlite
        .prepare('SELECT * FROM orders WHERE customer_id = ? AND idempotency_key = ?')
        .get(customer.id, cleanKey) as any;
      if (dup) {
        return { order: this.mapOrderRow(dup), duplicate: true };
      }
    }

    const shop = await this.getShopById(input.shopId, false);
    if (!shop) {
      throw new Error('Selected shop is unavailable or not active');
    }

    const ds = shop.deliverySettings || buildDeliverySettingsFromMeta(undefined);
    if (input.fulfillmentType === 'delivery') {
      if (!ds.deliveryEnabled || !ds.deliveryAvailable) {
        throw new Error(`Home delivery is currently unavailable for "${shop.name}". Try Shop Pickup instead.`);
      }
    } else if (!ds.pickupEnabled) {
      throw new Error(`Shop pickup is not enabled for "${shop.name}"`);
    }

    // Resolve delivery address snapshot if home delivery
    let addressId: string | null = input.deliveryAddressId || null;
    let addressSnapshot: DeliveryAddressSnapshot | null = null;
    if (input.fulfillmentType === 'delivery') {
      if (addressId) {
        const addrRow = this.sqlite
          .prepare('SELECT * FROM customer_addresses WHERE id = ? AND user_id = ?')
          .get(addressId, customer.id) as any;
        if (!addrRow) {
          throw new Error('Selected saved delivery address was not found');
        }
        addressSnapshot = {
          label: addrRow.label || 'Home',
          recipientName: addrRow.recipient_name || customer.name,
          phone: addrRow.phone || input.customerPhone || '',
          addressLine: addrRow.address_line,
          area: addrRow.area || '',
          city: addrRow.city,
          district: addrRow.district || '',
          state: addrRow.state || '',
          pinCode: addrRow.pin_code,
          landmark: addrRow.landmark || '',
          latitude: addrRow.latitude !== null && addrRow.latitude !== undefined ? Number(addrRow.latitude) : null,
          longitude: addrRow.longitude !== null && addrRow.longitude !== undefined ? Number(addrRow.longitude) : null,
        };
      } else if (input.deliveryAddress?.addressLine?.trim() && input.deliveryAddress?.city?.trim() && input.deliveryAddress?.pinCode?.trim()) {
        addressSnapshot = {
          label: (input.deliveryAddress.label || 'Delivery').trim(),
          recipientName: (input.deliveryAddress.recipientName || customer.name).trim(),
          phone: (input.deliveryAddress.phone || input.customerPhone || '').trim(),
          addressLine: input.deliveryAddress.addressLine.trim(),
          area: (input.deliveryAddress.area || '').trim(),
          city: input.deliveryAddress.city.trim(),
          district: (input.deliveryAddress.district || '').trim(),
          state: (input.deliveryAddress.state || '').trim(),
          pinCode: input.deliveryAddress.pinCode.trim(),
          landmark: (input.deliveryAddress.landmark || '').trim(),
          latitude:
            input.deliveryAddress.latitude !== undefined && input.deliveryAddress.latitude !== null
              ? Number(input.deliveryAddress.latitude)
              : null,
          longitude:
            input.deliveryAddress.longitude !== undefined && input.deliveryAddress.longitude !== null
              ? Number(input.deliveryAddress.longitude)
              : null,
        };
      } else {
        throw new Error('Complete delivery address (street, city, and PIN code) is required for Home Delivery');
      }
    }

    // Distance validation against shop delivery radius when coordinates exist
    let distanceKm: number | null = null;
    if (
      addressSnapshot?.latitude !== null &&
      addressSnapshot?.latitude !== undefined &&
      addressSnapshot?.longitude !== null &&
      addressSnapshot?.longitude !== undefined &&
      shop.location?.latitude !== null &&
      shop.location?.latitude !== undefined &&
      shop.location?.longitude !== null &&
      shop.location?.longitude !== undefined
    ) {
      distanceKm = haversineKm(
        shop.location.latitude,
        shop.location.longitude,
        addressSnapshot.latitude,
        addressSnapshot.longitude
      );
      if (input.fulfillmentType === 'delivery' && distanceKm > ds.deliveryRadiusKm) {
        throw new Error(
          `Delivery address is ${distanceKm} km away, outside "${shop.name}" delivery radius of ${ds.deliveryRadiusKm} km`
        );
      }
    }

    const customerProfile = await this.getUserById(customer.id);
    const db = this.sqlite;
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
      // Double-check idempotency inside lock
      if (cleanKey) {
        const dupInside = db
          .prepare('SELECT * FROM orders WHERE customer_id = ? AND idempotency_key = ?')
          .get(customer.id, cleanKey) as any;
        if (dupInside) {
          db.exec('ROLLBACK');
          return { order: this.mapOrderRow(dupInside), duplicate: true };
        }
      }

      // Resolve line items either from explicit input or customer cart for this shop
      const rawLines =
        Array.isArray(input.items) && input.items.length > 0
          ? input.items.map((x) => ({
              productId: String(x.productId || '').trim(),
              quantity: Math.floor(Number(x.quantity || 0)),
            }))
          : (
              db
                .prepare('SELECT product_id, quantity FROM cart_items WHERE user_id = ? AND shop_id = ?')
                .all(customer.id, shop.id) as { product_id: string; quantity: number }[]
            ).map((x) => ({ productId: x.product_id, quantity: Number(x.quantity) }));

      if (rawLines.length === 0) {
        throw new Error('Your cart for this shop is empty');
      }

      // Deduplicate/sum product lines
      const qtyByProduct = new Map<string, number>();
      for (const line of rawLines) {
        if (!line.productId || line.quantity <= 0) {
          throw new Error('Each item must specify a valid product and positive quantity');
        }
        qtyByProduct.set(line.productId, (qtyByProduct.get(line.productId) || 0) + line.quantity);
      }

      const validatedLines: {
        prodRow: any;
        quantity: number;
        unitPrice: number;
        lineTotal: number;
      }[] = [];
      let subtotal = 0;

      for (const [productId, quantity] of qtyByProduct.entries()) {
        const prodRow = db
          .prepare('SELECT * FROM products WHERE id = ? AND shop_id = ?')
          .get(productId, shop.id) as any;
        if (!prodRow) {
          throw new Error('One of the selected products does not belong to this shop');
        }
        const currentStock = Number(prodRow.stock_qty ?? 0);
        if (prodRow.availability === 'Out of stock' || currentStock <= 0) {
          throw new Error(`"${prodRow.name}" is out of stock`);
        }
        if (quantity > currentStock) {
          throw new Error(`Only ${currentStock} unit(s) remaining for "${prodRow.name}"`);
        }
        const unitPrice =
          prodRow.price_amount !== null && prodRow.price_amount !== undefined
            ? Number(prodRow.price_amount)
            : parseNumericPrice(prodRow.price) ?? 0;
        const lineTotal = Number((unitPrice * quantity).toFixed(2));
        subtotal = Number((subtotal + lineTotal).toFixed(2));
        validatedLines.push({ prodRow, quantity, unitPrice, lineTotal });
      }

      if (input.fulfillmentType === 'delivery' && ds.minOrderAmount > 0 && subtotal < ds.minOrderAmount) {
        throw new Error(
          `Minimum order for delivery from "${shop.name}" is ₹${ds.minOrderAmount} (current subtotal: ₹${subtotal})`
        );
      }

      const deliveryFeeAmount = input.fulfillmentType === 'delivery' ? Number(ds.deliveryFee || 0) : 0;
      const totalAmount = Number((subtotal + deliveryFeeAmount).toFixed(2));
      const estimatedMinutes =
        input.fulfillmentType === 'delivery'
          ? ds.prepTimeMinutes + (distanceKm !== null ? Math.round(distanceKm * 4 + 8) : 15)
          : ds.prepTimeMinutes;

      const orderId = `ord-${crypto.randomBytes(6).toString('hex')}`;
      const orderNumber = `NN-${new Date().toISOString().slice(2, 10).replace(/-/g, '')}-${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}`;

      db.prepare(
        `INSERT INTO orders (
          id, order_number, customer_id, customer_name, customer_email, customer_phone,
          shop_id, shop_name, shop_phone, shop_city, shop_area, shop_address,
          fulfillment_type, payment_method, payment_reference, delivery_slot,
          delivery_address_id, delivery_address_snapshot_json, pickup_instructions,
          subtotal_amount, delivery_fee_amount, total_amount, estimated_minutes, distance_km,
          status, rejection_reason, cancellation_reason, notes, idempotency_key, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, ?)`
      ).run(
        orderId,
        orderNumber,
        customer.id,
        customer.name,
        customer.email,
        (input.customerPhone || addressSnapshot?.phone || customerProfile?.phone || '').trim(),
        shop.id,
        shop.name,
        shop.mobileNumber || '',
        shop.location?.city || '',
        shop.location?.area || '',
        shop.location?.addressLine || '',
        input.fulfillmentType,
        input.paymentMethod,
        (input.paymentReference || '').trim(),
        (input.deliverySlot || 'ASAP').trim(),
        addressId,
        addressSnapshot ? JSON.stringify(addressSnapshot) : '',
        input.fulfillmentType === 'pickup' ? ds.pickupInstructions || '' : '',
        subtotal,
        deliveryFeeAmount,
        totalAmount,
        estimatedMinutes,
        distanceKm,
        'Pending',
        (input.notes || '').trim(),
        cleanKey,
        now,
        now
      );

      const insertItem = db.prepare(
        `INSERT INTO order_items (id, order_id, product_id, product_name, brand, unit, image_url, unit_price, quantity, line_total)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      );
      const decStock = db.prepare(
        `UPDATE products SET stock_qty = ?, availability = ?, auto_unavailable = ? WHERE id = ?`
      );

      for (const line of validatedLines) {
        insertItem.run(
          `oi-${crypto.randomBytes(5).toString('hex')}`,
          orderId,
          line.prodRow.id,
          line.prodRow.name,
          line.prodRow.brand || '',
          line.prodRow.unit || '',
          line.prodRow.image_url || '',
          line.unitPrice,
          line.quantity,
          line.lineTotal
        );

        const nextStock = Math.max(0, Number(line.prodRow.stock_qty ?? 0) - line.quantity);
        const nextAvail = nextStock <= 0 ? 'Out of stock' : line.prodRow.availability || 'In stock';
        decStock.run(nextStock, nextAvail, nextStock <= 0 ? 1 : 0, line.prodRow.id);
      }

      db.prepare(
        `INSERT INTO order_status_history (id, order_id, status, note, actor_role, actor_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `oh-${crypto.randomBytes(5).toString('hex')}`,
        orderId,
        'Pending',
        input.fulfillmentType === 'delivery'
          ? 'Order placed for local delivery'
          : 'Order placed for shop pickup',
        customer.role,
        customer.name,
        now
      );

      // Clear purchased cart items for this shop
      db.prepare('DELETE FROM cart_items WHERE user_id = ? AND shop_id = ?').run(customer.id, shop.id);

      db.exec('COMMIT');
      const created = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
      return { order: this.mapOrderRow(created), duplicate: false };
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  async listCustomerOrders(customerId: string): Promise<OrderRecord[]> {
    const rows = this.sqlite
      .prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY created_at DESC')
      .all(customerId) as any[];
    return rows.map((r) => this.mapOrderRow(r));
  }

  async cancelCustomerOrder(
    customerId: string,
    orderId: string,
    reason?: string
  ): Promise<OrderRecord> {
    const db = this.sqlite;
    const now = new Date().toISOString();
    db.exec('BEGIN IMMEDIATE');
    try {
      const row = db
        .prepare('SELECT * FROM orders WHERE id = ? AND customer_id = ?')
        .get(orderId, customerId) as any;
      if (!row) {
        throw new Error('Order not found');
      }
      const blocked: OrderStatus[] = [
        'Dispatched',
        'Out for Delivery',
        'Delivered',
        'Picked Up',
        'Cancelled',
        'Rejected',
      ];
      if (blocked.includes(row.status as OrderStatus)) {
        throw new Error(`Order cannot be cancelled after status is "${row.status}"`);
      }

      db.prepare(
        `UPDATE orders SET status = 'Cancelled', cancellation_reason = ?, updated_at = ? WHERE id = ?`
      ).run((reason || 'Cancelled by customer').trim(), now, orderId);

      // Restore stock atomically
      const items = db
        .prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?')
        .all(orderId) as { product_id: string; quantity: number }[];
      for (const item of items) {
        const prod = db.prepare('SELECT stock_qty, availability FROM products WHERE id = ?').get(item.product_id) as any;
        if (prod) {
          const nextStock = Number(prod.stock_qty ?? 0) + Number(item.quantity);
          const nextAvail = nextStock > 0 && prod.availability === 'Out of stock' ? 'In stock' : prod.availability;
          db.prepare(
            'UPDATE products SET stock_qty = ?, availability = ?, auto_unavailable = ? WHERE id = ?'
          ).run(nextStock, nextAvail, nextStock <= 0 ? 1 : 0, item.product_id);
        }
      }

      db.prepare(
        `INSERT INTO order_status_history (id, order_id, status, note, actor_role, actor_name, created_at)
         VALUES (?, ?, 'Cancelled', ?, 'customer', ?, ?)`
      ).run(
        `oh-${crypto.randomBytes(5).toString('hex')}`,
        orderId,
        (reason || 'Cancelled by customer before dispatch').trim(),
        row.customer_name || 'Customer',
        now
      );

      db.exec('COMMIT');
      const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
      return this.mapOrderRow(updated);
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  async listVendorOrders(shopId: string, statusFilter?: string): Promise<OrderRecord[]> {
    const rows =
      statusFilter && statusFilter !== 'all'
        ? (this.sqlite
            .prepare('SELECT * FROM orders WHERE shop_id = ? AND status = ? ORDER BY created_at DESC')
            .all(shopId, statusFilter) as any[])
        : (this.sqlite
            .prepare('SELECT * FROM orders WHERE shop_id = ? ORDER BY created_at DESC')
            .all(shopId) as any[]);
    return rows.map((r) => this.mapOrderRow(r));
  }

  async updateVendorOrderStatus(
    shopId: string,
    orderId: string,
    actor: SessionUser,
    nextStatus: OrderStatus,
    note?: string
  ): Promise<OrderRecord> {
    const db = this.sqlite;
    const now = new Date().toISOString();

    const allowedTransitions: Record<OrderStatus, OrderStatus[]> = {
      Pending: ['Accepted', 'Confirmed', 'Rejected'],
      Accepted: ['Confirmed', 'Preparing', 'Ready', 'Rejected'],
      Confirmed: ['Preparing', 'Ready', 'Dispatched', 'Rejected'],
      Preparing: ['Ready', 'Dispatched', 'Out for Delivery', 'Picked Up'],
      Ready: ['Dispatched', 'Out for Delivery', 'Picked Up', 'Delivered'],
      Dispatched: ['Out for Delivery', 'Delivered', 'Picked Up'],
      'Out for Delivery': ['Delivered'],
      Delivered: [],
      'Picked Up': [],
      Cancelled: [],
      Rejected: [],
    };

    db.exec('BEGIN IMMEDIATE');
    try {
      const row = db
        .prepare('SELECT * FROM orders WHERE id = ? AND shop_id = ?')
        .get(orderId, shopId) as any;
      if (!row) {
        throw new Error('Order not found for this shop');
      }

      const currentStatus = row.status as OrderStatus;
      if (currentStatus === nextStatus) {
        db.exec('ROLLBACK');
        return this.mapOrderRow(row);
      }

      const validNext = allowedTransitions[currentStatus] || [];
      if (!validNext.includes(nextStatus)) {
        throw new Error(`Invalid status transition from "${currentStatus}" to "${nextStatus}"`);
      }

      if (nextStatus === 'Rejected') {
        const cleanReason = (note || '').trim();
        if (cleanReason.length < 3) {
          throw new Error('Please provide a reason when rejecting an order');
        }
        db.prepare(
          `UPDATE orders SET status = 'Rejected', rejection_reason = ?, updated_at = ? WHERE id = ?`
        ).run(cleanReason, now, orderId);

        // Restore stock atomically on vendor rejection
        const items = db
          .prepare('SELECT product_id, quantity FROM order_items WHERE order_id = ?')
          .all(orderId) as { product_id: string; quantity: number }[];
        for (const item of items) {
          const prod = db.prepare('SELECT stock_qty, availability FROM products WHERE id = ?').get(item.product_id) as any;
          if (prod) {
            const nextStock = Number(prod.stock_qty ?? 0) + Number(item.quantity);
            const nextAvail = nextStock > 0 && prod.availability === 'Out of stock' ? 'In stock' : prod.availability;
            db.prepare(
              'UPDATE products SET stock_qty = ?, availability = ?, auto_unavailable = ? WHERE id = ?'
            ).run(nextStock, nextAvail, nextStock <= 0 ? 1 : 0, item.product_id);
          }
        }
      } else {
        db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, now, orderId);
      }

      db.prepare(
        `INSERT INTO order_status_history (id, order_id, status, note, actor_role, actor_name, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `oh-${crypto.randomBytes(5).toString('hex')}`,
        orderId,
        nextStatus,
        (note || `Order updated to ${nextStatus}`).trim(),
        actor.role,
        actor.name,
        now
      );

      db.exec('COMMIT');
      const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
      return this.mapOrderRow(updated);
    } catch (err) {
      db.exec('ROLLBACK');
      throw err;
    }
  }

  async getVendorSalesOverview(shopId: string): Promise<VendorSalesOverview> {
    const row = this.sqlite
      .prepare(
        `SELECT
          COUNT(*) AS total_orders,
          SUM(CASE WHEN status = 'Pending' THEN 1 ELSE 0 END) AS pending_orders,
          SUM(CASE WHEN status IN ('Accepted', 'Confirmed', 'Preparing', 'Ready', 'Dispatched', 'Out for Delivery') THEN 1 ELSE 0 END) AS active_orders,
          SUM(CASE WHEN status IN ('Delivered', 'Picked Up') THEN 1 ELSE 0 END) AS completed_orders,
          SUM(CASE WHEN status IN ('Cancelled', 'Rejected') THEN 1 ELSE 0 END) AS cancelled_orders,
          COALESCE(SUM(CASE WHEN status IN ('Delivered', 'Picked Up') THEN total_amount ELSE 0 END), 0) AS completed_revenue
         FROM orders WHERE shop_id = ?`
      )
      .get(shopId) as any;

    return {
      totalOrders: Number(row?.total_orders || 0),
      pendingOrders: Number(row?.pending_orders || 0),
      activeOrders: Number(row?.active_orders || 0),
      completedOrders: Number(row?.completed_orders || 0),
      cancelledOrRejectedOrders: Number(row?.cancelled_orders || 0),
      completedRevenue: Number(Number(row?.completed_revenue || 0).toFixed(2)),
    };
  }

  // ---------------- ADMIN SUSPICIOUS ALERTS ----------------

  async listAdminSuspiciousAlerts(): Promise<AdminAlertItem[]> {
    const alerts: AdminAlertItem[] = [];
    const flaggedMetaRows = this.sqlite
      .prepare(
        `SELECT * FROM business_meta
         WHERE approval_status IN ('FLAGGED_REVIEW', 'PENDING_DETAILS')
            OR (flag_reason IS NOT NULL AND flag_reason <> '')
         ORDER BY updated_at DESC
         LIMIT 80`
      )
      .all() as unknown as BusinessMetaRow[];

    const seenShopIds = new Set<string>();
    for (const meta of flaggedMetaRows) {
      const shop = await this.getShopById(meta.business_id, true);
      if (!shop) continue;
      if (shop.status === 'rejected') continue;
      const approvalStatus = shop.approvalStatus || deriveDefaultApprovalStatus(shop.status, meta);
      if (approvalStatus === 'APPROVED' && !meta.flag_reason) continue;

      seenShopIds.add(shop.id);
      const reason = meta.flag_reason || (approvalStatus === 'PENDING_DETAILS' ? 'Vendor registration missing mandatory location/hours details' : 'Requires administrative review');
      const alertType: AdminAlertItem['alertType'] =
        approvalStatus === 'PENDING_DETAILS'
          ? 'incomplete_pending'
          : reason.toLowerCase().includes('phone') || reason.toLowerCase().includes('mobile')
          ? 'duplicate_phone'
          : reason.toLowerCase().includes('coordinate') || reason.toLowerCase().includes('city')
          ? 'duplicate_location'
          : 'flagged_registration';

      alerts.push({
        id: `alert-${shop.id}`,
        severity: approvalStatus === 'FLAGGED_REVIEW' ? 'high' : 'medium',
        alertType,
        shopId: shop.id,
        shopName: shop.name,
        ownerName: shop.ownerName || 'Vendor',
        ownerEmail: shop.ownerEmail || shop.email || '',
        mobileNumber: shop.mobileNumber || '',
        city: shop.location?.city || '',
        pinCode: shop.location?.pinCode || '',
        approvalStatus,
        status: shop.status,
        reason,
        createdAt: shop.createdAt,
      });
    }

    return alerts;
  }
}

export const db = new NearNestDatabase();
