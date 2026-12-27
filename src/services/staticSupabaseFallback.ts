import {
  EXTENDED_CATEGORIES,
  getCategorySearchTerms,
  resolveCoreCategoryName,
} from '../../shared/categoryAliases';
import { getPublicSupabaseClient } from '../lib/supabase';
import type {
  ExploreFilters,
  LocationOptions,
  NearbyOffersFeedResponse,
  NearbySearchResult,
  NearbyShopResult,
  OfferItem,
  PaginatedShopsResponse,
  PromotionalPost,
  ReviewItem,
  SearchSuggestionItem,
  Shop,
  ShopCategory,
} from '../types';

function slugifySimple(input: string): string {
  return String(input || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'local';
}

function categoryIconForName(name: string): string {
  const n = name.toLowerCase();
  if (n.includes('grocer') || n.includes('supermarket') || n.includes('dairy')) return 'shopping_basket';
  if (n.includes('bak')) return 'bakery_dining';
  if (n.includes('restaur') || n.includes('cafe') || n.includes('food')) return 'restaurant';
  if (n.includes('cloth') || n.includes('fashion') || n.includes('shoe')) return 'checkroom';
  if (n.includes('electron') || n.includes('mobile')) return 'devices';
  if (n.includes('pharm') || n.includes('medical')) return 'local_pharmacy';
  if (n.includes('station') || n.includes('book')) return 'menu_book';
  if (n.includes('beauty') || n.includes('salon') || n.includes('spa')) return 'spa';
  if (n.includes('hardw') || n.includes('paint')) return 'handyman';
  if (n.includes('jewel') || n.includes('gold') || n.includes('silver')) return 'diamond';
  if (n.includes('car') || n.includes('auto')) return 'directions_car';
  if (n.includes('bike') || n.includes('two-wheeler') || n.includes('motor')) return 'two_wheeler';
  if (n.includes('photo') || n.includes('print')) return 'photo_camera';
  if (n.includes('furnit') || n.includes('home')) return 'chair';
  if (n.includes('pet')) return 'pets';
  if (n.includes('fit') || n.includes('sport') || n.includes('gym')) return 'fitness_center';
  if (n.includes('flor') || n.includes('gift') || n.includes('flower')) return 'local_florist';
  return 'storefront';
}

function categoryDescriptionForName(name: string): string {
  const ext = EXTENDED_CATEGORIES.find((c) => c.name.toLowerCase() === name.trim().toLowerCase());
  if (ext) return ext.description;
  const n = name.toLowerCase();
  if (n.includes('grocer')) return 'Neighborhood supermarkets, kirana stores, fresh produce, and dairy';
  if (n.includes('bak')) return 'Fresh breads, cakes, pastries, sweets, and local confectionery';
  if (n.includes('restaur')) return 'Local restaurants, cafes, tiffin centers, and eateries';
  if (n.includes('cloth')) return 'Clothing boutiques, sarees, garments, tailoring, and footwear';
  if (n.includes('electron')) return 'Electronics, mobiles, appliances, and electrical shops';
  if (n.includes('pharm')) return 'Medical stores, pharmacies, chemists, and wellness essentials';
  if (n.includes('station')) return 'Books, stationery, office supplies, and school essentials';
  if (n.includes('beauty') || n.includes('salon')) return 'Hair salons, beauty parlours, spas, and grooming studios';
  if (n.includes('hardw')) return 'Hardware, paints, plywood, timber, and building supplies';
  return 'Other local neighborhood shops and independent services';
}

function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function mapRowToShop(row: any, catByLower: Map<string, string>): Shop {
  const id = String(row.id);
  const name = String(row.name || 'Local Business');
  const rawCategory = String(row.category || '').trim() || 'Other';
  const categoryId = catByLower.get(rawCategory.toLowerCase()) || slugifySimple(rawCategory);
  const lat = row.latitude != null && Number.isFinite(Number(row.latitude)) ? Number(row.latitude) : null;
  const lng = row.longitude != null && Number.isFinite(Number(row.longitude)) ? Number(row.longitude) : null;
  const createdAt = String(row.created_at || new Date().toISOString());
  const imgUrl = typeof row.image_url === 'string' ? row.image_url.trim() : '';

  return {
    id,
    slug: `${slugifySimple(name)}-${id.slice(0, 6)}`,
    name,
    categoryId,
    categoryName: rawCategory,
    ownerId: null,
    ownerName: '',
    ownerEmail: '',
    mobileNumber: String(row.phone || ''),
    email: '',
    website: String(row.website || ''),
    description: String(row.description || ''),
    shortDescription: String(row.description || '').slice(0, 140),
    openingHours: String(row.opening_hours || ''),
    isOpenNow: true,
    status: 'active',
    ownershipStatus:
      String(row.verification_status || '').toLowerCase() === 'verified' ? 'Verified' : 'Unclaimed',
    verificationStatus: String(row.verification_status || 'unclaimed'),
    dataSource: String(row.data_source || 'OpenStreetMap'),
    osmId: row.osm_id ? String(row.osm_id) : '',
    featured: false,
    createdAt,
    updatedAt: createdAt,
    location: {
      id: `loc-${id}`,
      shopId: id,
      addressLine: String(row.address || ''),
      area: String(row.area || ''),
      city: String(row.city || ''),
      district: String(row.district || ''),
      state: String(row.state || ''),
      pinCode: String(row.pincode || ''),
      latitude: lat,
      longitude: lng,
      googleMapsUrl:
        lat !== null && lng !== null
          ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
          : '',
    },
    images: imgUrl
      ? [
          {
            id: `img-${id}`,
            shopId: id,
            imageUrl: imgUrl,
            caption: name,
            isPrimary: true,
            sortOrder: 0,
          },
        ]
      : [],
    products: [],
    offers: [],
  };
}

let cachedDirectory: {
  expiresAt: number;
  categories: ShopCategory[];
  shops: Shop[];
} | null = null;

export function hasStaticSupabaseFallback(): boolean {
  return Boolean(getPublicSupabaseClient());
}

async function loadPublicDirectory(): Promise<{ categories: ShopCategory[]; shops: Shop[] }> {
  if (cachedDirectory && Date.now() < cachedDirectory.expiresAt) {
    return { categories: cachedDirectory.categories, shops: cachedDirectory.shops };
  }

  const client = getPublicSupabaseClient();
  if (!client) {
    throw new Error(
      'Backend API is unreachable. Set VITE_API_BASE_URL to your NearNest server, or configure VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY for direct read-only browsing.'
    );
  }

  const [catsRes, bizRes] = await Promise.all([
    client.from('categories').select('id, name, created_at').order('name', { ascending: true }),
    client
      .from('businesses')
      .select(
        'id, name, category, address, city, district, state, area, pincode, phone, website, opening_hours, latitude, longitude, description, image_url, osm_id, data_source, verification_status, status, created_at'
      )
      .eq('status', 'active')
      .limit(1000),
  ]);

  if (catsRes.error) {
    throw new Error(catsRes.error.message || 'Failed to load categories from Supabase');
  }
  if (bizRes.error) {
    throw new Error(bizRes.error.message || 'Failed to load businesses from Supabase');
  }

  const rawCats = catsRes.data || [];
  const existingLower = new Set(rawCats.map((c: any) => String(c.name || '').trim().toLowerCase()));
  const mergedCatRows = [
    ...rawCats.map((c: any) => ({
      id: String(c.id),
      name: String(c.name || 'Other'),
      createdAt: String(c.created_at || new Date().toISOString()),
    })),
    ...EXTENDED_CATEGORIES.filter((ext) => !existingLower.has(ext.name.toLowerCase())).map((ext) => ({
      id: ext.id,
      name: ext.name,
      createdAt: new Date().toISOString(),
    })),
  ];

  const catByLower = new Map<string, string>();
  for (const c of mergedCatRows) {
    catByLower.set(c.name.trim().toLowerCase(), c.id);
  }

  const shops = (bizRes.data || []).map((row: any) => mapRowToShop(row, catByLower));

  const coreCatList = mergedCatRows
    .map((c) => ({ name: c.name.trim() }))
    .filter((c) => c.name && c.name.toLowerCase() !== 'other');

  const counts = new Map<string, number>();
  let otherCount = 0;
  for (const s of shops) {
    const matched = resolveCoreCategoryName(s.categoryName, coreCatList);
    if (matched) {
      const k = matched.toLowerCase();
      counts.set(k, (counts.get(k) || 0) + 1);
    } else {
      otherCount += 1;
    }
  }

  const categories: ShopCategory[] = mergedCatRows
    .map((c) => {
      const key = c.name.trim().toLowerCase();
      return {
        id: c.id,
        name: c.name,
        slug: slugifySimple(c.name),
        icon: categoryIconForName(c.name),
        description: categoryDescriptionForName(c.name),
        shopCount: key === 'other' ? otherCount : counts.get(key) || 0,
        createdAt: c.createdAt,
      };
    })
    .sort((a, b) => {
      const aOther = a.name.trim().toLowerCase() === 'other';
      const bOther = b.name.trim().toLowerCase() === 'other';
      if (aOther !== bOther) return aOther ? 1 : -1;
      return a.name.localeCompare(b.name);
    });

  cachedDirectory = {
    expiresAt: Date.now() + 60_000,
    categories,
    shops,
  };
  return { categories, shops };
}

function shopMatchesCategoryFilter(
  shop: Shop,
  categoryIdOrName: string,
  categories: ShopCategory[]
): boolean {
  if (!categoryIdOrName || categoryIdOrName === 'all') return true;
  const catObj = categories.find(
    (c) => c.id === categoryIdOrName || c.name.toLowerCase() === categoryIdOrName.toLowerCase()
  );
  const targetName = (catObj?.name || categoryIdOrName).trim().toLowerCase();
  const coreCats = categories.filter((c) => c.name.trim().toLowerCase() !== 'other');
  const resolved = resolveCoreCategoryName(shop.categoryName, coreCats);
  if (targetName === 'other') {
    return resolved === null;
  }
  return (
    (resolved !== null && resolved.toLowerCase() === targetName) ||
    shop.categoryName.trim().toLowerCase() === targetName
  );
}

function shopMatchesQuery(shop: Shop, query: string, categories: ShopCategory[]): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const coreCats = categories.filter((c) => c.name.trim().toLowerCase() !== 'other');
  const aliasTerms = getCategorySearchTerms(q, coreCats);
  const resolvedQueryCat = resolveCoreCategoryName(q, coreCats);
  const resolvedShopCat = resolveCoreCategoryName(shop.categoryName, coreCats);
  const hay = [
    shop.name,
    shop.categoryName,
    shop.location?.addressLine || '',
    shop.location?.area || '',
    shop.location?.city || '',
    shop.location?.pinCode || '',
    shop.mobileNumber || '',
    shop.description || '',
  ]
    .join(' ')
    .toLowerCase();
  if (hay.includes(q)) return true;
  if (resolvedQueryCat && resolvedShopCat && resolvedQueryCat.toLowerCase() === resolvedShopCat.toLowerCase()) {
    return true;
  }
  return aliasTerms.some((term) => shop.categoryName.toLowerCase().includes(term));
}

export const staticSupabaseApi = {
  async getCategories(): Promise<{ categories: ShopCategory[] }> {
    const { categories } = await loadPublicDirectory();
    return { categories };
  },

  async getLocationOptions(): Promise<LocationOptions> {
    const { shops } = await loadPublicDirectory();
    const uniq = (vals: (string | undefined)[]) =>
      Array.from(new Set(vals.map((v) => String(v || '').trim()).filter(Boolean))).sort();
    return {
      states: uniq(shops.map((s) => s.location?.state)),
      districts: uniq(shops.map((s) => s.location?.district)),
      cities: uniq(shops.map((s) => s.location?.city)),
      areas: uniq(shops.map((s) => s.location?.area)),
      pinCodes: uniq(shops.map((s) => s.location?.pinCode)),
    };
  },

  async searchShops(
    filters: Partial<ExploreFilters> & { featuredOnly?: boolean; page?: number; pageSize?: number }
  ): Promise<PaginatedShopsResponse> {
    const { categories, shops } = await loadPublicDirectory();
    const page = Math.max(1, Math.floor(Number(filters.page) || 1));
    const pageSize = Math.min(100, Math.max(1, Math.floor(Number(filters.pageSize) || 24)));

    let list = shops.filter((s) => {
      if (filters.categoryId && !shopMatchesCategoryFilter(s, filters.categoryId, categories)) {
        return false;
      }
      if (filters.query?.trim() && !shopMatchesQuery(s, filters.query, categories)) {
        return false;
      }
      if (filters.state?.trim() && !(s.location?.state || '').toLowerCase().includes(filters.state.trim().toLowerCase())) {
        return false;
      }
      if (filters.district?.trim() && !(s.location?.district || '').toLowerCase().includes(filters.district.trim().toLowerCase())) {
        return false;
      }
      if (filters.city?.trim() && !(s.location?.city || '').toLowerCase().includes(filters.city.trim().toLowerCase())) {
        return false;
      }
      if (filters.area?.trim() && !(s.location?.area || '').toLowerCase().includes(filters.area.trim().toLowerCase())) {
        return false;
      }
      if (filters.pinCode?.trim() && !(s.location?.pinCode || '').toLowerCase().includes(filters.pinCode.trim().toLowerCase())) {
        return false;
      }
      if (filters.hasOfferOnly && s.offers.length === 0) return false;
      if (filters.featuredOnly && !s.featured) return false;
      return true;
    });

    if (filters.sortBy === 'name') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    } else {
      list = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    const total = list.length;
    const totalPages = Math.max(1, Math.ceil(total / pageSize));
    const offset = (page - 1) * pageSize;
    return {
      shops: list.slice(offset, offset + pageSize),
      total,
      page,
      pageSize,
      totalPages,
    };
  },

  async getShopById(id: string): Promise<{ shop: Shop }> {
    const { shops } = await loadPublicDirectory();
    const shop = shops.find((s) => s.id === id);
    if (!shop) {
      throw new Error('Shop not found');
    }
    return { shop };
  },

  async getSearchSuggestions(
    q: string,
    city?: string,
    limit = 8
  ): Promise<{ suggestions: SearchSuggestionItem[] }> {
    const term = q.trim().toLowerCase();
    if (!term) return { suggestions: [] };
    const { categories, shops } = await loadPublicDirectory();
    const out: SearchSuggestionItem[] = [];
    const seen = new Set<string>();
    const add = (item: SearchSuggestionItem) => {
      const k = `${item.type}:${item.label.toLowerCase()}`;
      if (seen.has(k) || out.length >= limit) return;
      seen.add(k);
      out.push(item);
    };
    const matchedCatName = resolveCoreCategoryName(term, categories);
    for (const c of categories) {
      if (
        c.name.toLowerCase().includes(term) ||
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
    for (const s of shops) {
      if (city?.trim() && !(s.location?.city || '').toLowerCase().includes(city.trim().toLowerCase())) {
        continue;
      }
      if (shopMatchesQuery(s, term, categories)) {
        add({
          type: 'shop',
          label: s.name,
          sublabel: [s.categoryName, s.location?.area || s.location?.city].filter(Boolean).join(' · '),
          shopId: s.id,
        });
      }
    }
    return { suggestions: out.slice(0, limit) };
  },

  async searchNearby(params: {
    q?: string;
    categoryId?: string;
    category?: string;
    city?: string;
    area?: string;
    pinCode?: string;
    lat?: number | null;
    lng?: number | null;
    radiusKm?: number;
    limit?: number;
  }): Promise<NearbySearchResult> {
    const { categories, shops } = await loadPublicDirectory();
    const hasCoords =
      params.lat != null &&
      params.lng != null &&
      Number.isFinite(params.lat) &&
      Number.isFinite(params.lng);

    const results: NearbyShopResult[] = [];
    for (const shop of shops) {
      const catFilter = params.categoryId && params.categoryId !== 'all' ? params.categoryId : params.category;
      if (catFilter && catFilter !== 'all' && !shopMatchesCategoryFilter(shop, catFilter, categories)) {
        continue;
      }
      if (params.q?.trim() && !shopMatchesQuery(shop, params.q, categories)) continue;
      if (params.city?.trim() && !(shop.location?.city || '').toLowerCase().includes(params.city.trim().toLowerCase())) {
        if (!hasCoords) continue;
      }
      if (params.area?.trim() && !(shop.location?.area || '').toLowerCase().includes(params.area.trim().toLowerCase())) {
        if (!hasCoords) continue;
      }
      if (params.pinCode?.trim() && !(shop.location?.pinCode || '').toLowerCase().includes(params.pinCode.trim().toLowerCase())) {
        if (!hasCoords) continue;
      }
      let distanceKm: number | null = null;
      if (hasCoords && shop.location?.latitude != null && shop.location?.longitude != null) {
        distanceKm = haversineKm(params.lat!, params.lng!, shop.location.latitude, shop.location.longitude);
        if (params.radiusKm && params.radiusKm > 0 && distanceKm > params.radiusKm) continue;
      }
      results.push({
        shop,
        distanceKm,
        estimatedDeliveryMinutes: null,
        availableProductsCount: 0,
        matchingProductsCount: 0,
        ratingAvg: shop.ratingAvg || 0,
        ratingCount: shop.ratingCount || 0,
        withinDeliveryRadius: false,
        rankingScore: distanceKm !== null ? Math.max(0, 100 - distanceKm * 5) : 50,
      });
    }
    results.sort((a, b) => (a.distanceKm ?? 9999) - (b.distanceKm ?? 9999) || a.shop.name.localeCompare(b.shop.name));
    const limited = results.slice(0, params.limit || 50);
    return {
      products: [],
      shops: limited,
      bestNearbyShop: limited[0] || null,
      totalProducts: 0,
      totalShops: results.length,
    };
  },

  async getShopReviews(_id: string): Promise<{ reviews: ReviewItem[] }> {
    return { reviews: [] };
  },

  async getActiveOffers(): Promise<{ offers: OfferItem[] }> {
    return { offers: [] };
  },

  async listPublicPromotions(): Promise<{ promotions: PromotionalPost[] }> {
    return { promotions: [] };
  },

  async getNearbyOffersFeed(): Promise<NearbyOffersFeedResponse> {
    const { categories } = await loadPublicDirectory();
    const loc = await this.getLocationOptions();
    return {
      promotions: [],
      offers: [],
      trendingProducts: [],
      facets: {
        cities: loc.cities,
        districts: loc.districts,
        areas: loc.areas,
        pinCodes: loc.pinCodes,
        categories: categories.map((c) => c.name),
      },
    };
  },
};
