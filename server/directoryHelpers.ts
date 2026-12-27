import type { db as dbInstance } from './db.ts';
import type { ShopCategoryRecord, ShopRecord } from './types.ts';
import { explainCategoryMatch, resolveCoreCategoryName } from '../shared/categoryAliases.ts';

type NearNestDB = typeof dbInstance;

export function suggestCoreCategory(
  rawCategory: string | null | undefined,
  categories: ShopCategoryRecord[]
): { categoryId: string; categoryName: string; reason: string } | null {
  return explainCategoryMatch(rawCategory, categories);
}

export async function fetchAllShopsReadOnly(db: NearNestDB, includeAllStatuses = true): Promise<ShopRecord[]> {
  const all: ShopRecord[] = [];
  for (let page = 1; page <= 10; page++) {
    const batch = await db.listShopsPaginated({
      includeAllStatuses,
      status: 'all',
      page,
      pageSize: 100,
    });
    all.push(...batch.businesses);
    if (page >= batch.totalPages || batch.businesses.length === 0) break;
  }
  return all;
}

export async function buildDirectoryInsights(db: NearNestDB) {
  const [categories, shops] = await Promise.all([
    db.listCategories(),
    fetchAllShopsReadOnly(db, true),
  ]);

  const coreLowerSet = new Set(
    categories
      .map((c) => c.name.trim().toLowerCase())
      .filter((n) => n && n !== 'other')
  );

  const otherBreakdownMap = new Map<string, number>();
  const statusMap = new Map<string, number>();
  const ownershipMap = new Map<string, number>();
  const growthMap = new Map<string, number>();
  const completenessBuckets = [
    { label: '0–25%', min: 0, max: 25, count: 0 },
    { label: '26–50%', min: 26, max: 50, count: 0 },
    { label: '51–75%', min: 51, max: 75, count: 0 },
    { label: '76–100%', min: 76, max: 100, count: 0 },
  ];

  const catCounts = new Map<string, number>();
  for (const c of categories) {
    catCounts.set(c.name, 0);
  }

  let activeCount = 0;
  let otherTotal = 0;

  for (const s of shops) {
    const st = String(s.status || 'unknown').toLowerCase();
    statusMap.set(st, (statusMap.get(st) || 0) + 1);
    if (st === 'active') activeCount++;

    const own = String(s.ownershipStatus || 'Unclaimed');
    ownershipMap.set(own, (ownershipMap.get(own) || 0) + 1);

    const score = Number.isFinite(Number(s.profileCompletion))
      ? Number(s.profileCompletion)
      : Number(s.completenessScore || 0);
    const bucket =
      completenessBuckets.find((b) => score >= b.min && score <= b.max) ||
      completenessBuckets[0];
    bucket.count++;

    const created = s.createdAt ? new Date(s.createdAt) : null;
    if (created && !Number.isNaN(created.getTime())) {
      const ym = `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}`;
      growthMap.set(ym, (growthMap.get(ym) || 0) + 1);
    }

    const rawCat = String(s.categoryName || '').trim();
    const matchedName = resolveCoreCategoryName(rawCat, categories);
    if (matchedName) {
      catCounts.set(matchedName, (catCounts.get(matchedName) || 0) + 1);
    } else {
      otherTotal++;
      const key = rawCat || '(Blank)';
      otherBreakdownMap.set(key, (otherBreakdownMap.get(key) || 0) + 1);
      if (catCounts.has('Other')) {
        catCounts.set('Other', (catCounts.get('Other') || 0) + 1);
      }
    }
  }

  const categoryDistribution = categories.map((c) => ({
    id: c.id,
    name: c.name,
    count: catCounts.get(c.name) || 0,
    isOther: c.name.trim().toLowerCase() === 'other',
  }));

  const otherBreakdown = Array.from(otherBreakdownMap.entries())
    .map(([rawCategory, count]) => ({
      rawCategory,
      count,
      suggestion: explainCategoryMatch(rawCategory === '(Blank)' ? '' : rawCategory, categories),
    }))
    .sort((a, b) => b.count - a.count || a.rawCategory.localeCompare(b.rawCategory));

  const sortedMonths = Array.from(growthMap.keys()).sort();
  let running = 0;
  const growthByMonth = sortedMonths.map((month) => {
    const added = growthMap.get(month) || 0;
    running += added;
    return { month, added, cumulative: running };
  });

  // If fewer than 2 months exist, pad a baseline label so area charts render cleanly
  if (growthByMonth.length === 1) {
    const [y, m] = growthByMonth[0].month.split('-').map(Number);
    const prev = new Date(y, (m || 1) - 2, 1);
    const prevMonth = `${prev.getFullYear()}-${String(prev.getMonth() + 1).padStart(2, '0')}`;
    growthByMonth.unshift({ month: prevMonth, added: 0, cumulative: 0 });
  }

  const statusBreakdown = Array.from(statusMap.entries())
    .map(([status, count]) => ({ status, count }))
    .sort((a, b) => b.count - a.count);

  const ownershipBreakdown = Array.from(ownershipMap.entries())
    .map(([ownershipStatus, count]) => ({ ownershipStatus, count }))
    .sort((a, b) => b.count - a.count);

  return {
    totalShops: shops.length,
    activeShops: activeCount,
    coreCategoryCount: coreLowerSet.size,
    otherGroupedCount: otherTotal,
    categoryDistribution,
    otherBreakdown,
    growthByMonth,
    completenessBuckets: completenessBuckets.map(({ label, count }) => ({ label, count })),
    statusBreakdown,
    ownershipBreakdown,
    generatedAt: new Date().toISOString(),
  };
}

export async function buildOtherCategorySummary(db: NearNestDB) {
  const [categories, shops] = await Promise.all([
    db.listCategories(),
    fetchAllShopsReadOnly(db, true),
  ]);

  const coreCategories = categories.filter((c) => c.name.trim().toLowerCase() !== 'other');
  const coreLowerSet = new Set(coreCategories.map((c) => c.name.trim().toLowerCase()));

  const groupsMap = new Map<
    string,
    {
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
    }
  >();

  for (const s of shops) {
    const rawCat = String(s.categoryName || '').trim();
    const rawLower = rawCat.toLowerCase();
    if (rawLower && rawLower !== 'other' && coreLowerSet.has(rawLower)) {
      continue;
    }
    const label = rawCat || '(Blank)';
    if (!groupsMap.has(label)) {
      groupsMap.set(label, {
        rawCategory: label,
        suggestion: suggestCoreCategory(rawCat, categories),
        shops: [],
      });
    }
    groupsMap.get(label)!.shops.push({
      id: s.id,
      name: s.name,
      city: s.location?.city || '',
      area: s.location?.area || '',
      status: s.status,
      featured: Boolean(s.featured),
      dataSource: s.dataSource || 'Manual',
      profileCompletion: s.profileCompletion ?? s.completenessScore ?? 0,
    });
  }

  const groups = Array.from(groupsMap.values()).sort(
    (a, b) => b.shops.length - a.shops.length || a.rawCategory.localeCompare(b.rawCategory)
  );

  return {
    totalOtherShops: groups.reduce((sum, g) => sum + g.shops.length, 0),
    coreCategories: coreCategories.map((c) => ({ id: c.id, name: c.name })),
    groups,
    generatedAt: new Date().toISOString(),
  };
}

export async function buildVendorChartSeries(db: NearNestDB, shopId: string) {
  const orders = await db.listVendorOrders(shopId);
  const now = new Date();
  const dailyMap = new Map<string, { date: string; label: string; revenue: number; orders: number }>();

  for (let i = 13; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(now.getDate() - i);
    const iso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    dailyMap.set(iso, { date: iso, label, revenue: 0, orders: 0 });
  }

  const hourBuckets = Array.from({ length: 24 }, (_, hour) => ({
    hour,
    label:
      hour === 0
        ? '12a'
        : hour < 12
        ? `${hour}a`
        : hour === 12
        ? '12p'
        : `${hour - 12}p`,
    orders: 0,
    revenue: 0,
  }));

  const statusMap = new Map<string, number>();
  let totalRevenue = 0;
  let completedCount = 0;
  let cancelledCount = 0;

  for (const order of orders) {
    const status = String(order.status || 'Pending');
    statusMap.set(status, (statusMap.get(status) || 0) + 1);
    const amount = Number(order.totalAmount || 0);
    const isCancelled = status === 'Cancelled' || status === 'Rejected';
    if (!isCancelled) {
      totalRevenue += amount;
    } else {
      cancelledCount++;
    }
    if (status === 'Delivered' || status === 'Completed') {
      completedCount++;
    }

    const dt = order.createdAt ? new Date(order.createdAt) : null;
    if (dt && !Number.isNaN(dt.getTime())) {
      const iso = dt.toISOString().slice(0, 10);
      const dayEntry = dailyMap.get(iso);
      if (dayEntry) {
        dayEntry.orders += 1;
        if (!isCancelled) dayEntry.revenue += Math.round(amount * 100) / 100;
      }
      const h = dt.getHours();
      if (hourBuckets[h]) {
        hourBuckets[h].orders += 1;
        if (!isCancelled) hourBuckets[h].revenue += Math.round(amount * 100) / 100;
      }
    }
  }

  // Show peak window from 7 AM to 11 PM plus any active off-hours
  const peakHours = hourBuckets.filter((b) => (b.hour >= 7 && b.hour <= 22) || b.orders > 0);
  const peakHour = [...hourBuckets].sort((a, b) => b.orders - a.orders)[0] || null;
  const nonCancelledCount = Math.max(0, orders.length - cancelledCount);

  return {
    shopId,
    totals: {
      orders: orders.length,
      revenue: Math.round(totalRevenue * 100) / 100,
      avgOrderValue: nonCancelledCount > 0 ? Math.round((totalRevenue / nonCancelledCount) * 100) / 100 : 0,
      completionRate: orders.length > 0 ? Math.round((completedCount / orders.length) * 100) : 0,
      peakHourLabel: peakHour && peakHour.orders > 0 ? peakHour.label : '—',
    },
    dailyRevenue: Array.from(dailyMap.values()),
    peakHours,
    statusBreakdown: Array.from(statusMap.entries()).map(([status, count]) => ({ status, count })),
    generatedAt: new Date().toISOString(),
  };
}

export async function buildFollowedFeed(db: NearNestDB, shopIds: string[]) {
  const uniqueIds = [...new Set(shopIds.map((s) => s.trim()).filter(Boolean))].slice(0, 30);
  if (uniqueIds.length === 0) {
    return { items: [], shopCount: 0, generatedAt: new Date().toISOString() };
  }
  const idSet = new Set(uniqueIds);

  const [shopResults, activeOffers, publicPromos] = await Promise.all([
    Promise.all(uniqueIds.map((id) => db.getShopById(id, false).catch(() => null))),
    db.listActiveOffers().catch(() => []),
    db.listPublicPromotions({ limit: 80 }).catch(() => []),
  ]);

  const shopsById = new Map<string, ShopRecord>();
  for (const s of shopResults) {
    if (s) shopsById.set(s.id, s);
  }

  type FeedEntry = {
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
  };

  const items: FeedEntry[] = [];

  for (const offer of activeOffers) {
    if (!idSet.has(offer.shopId)) continue;
    const shop = shopsById.get(offer.shopId);
    items.push({
      id: `offer:${offer.id}`,
      kind: 'offer',
      shopId: offer.shopId,
      shopName: offer.shopName || shop?.name || 'Local Shop',
      shopCategory: shop?.categoryName || 'Other',
      title: offer.title,
      subtitle: offer.description || '',
      priceText: offer.discountedPrice != null ? `₹${offer.discountedPrice}` : '',
      badge: offer.badgeText || 'Offer',
      imageUrl: offer.imageUrl || shop?.images?.[0]?.imageUrl || '',
      createdAt: offer.startDate || offer.createdAt || new Date().toISOString(),
      validUntilDate: offer.validUntilDate || undefined,
      code: offer.code || undefined,
    });
  }

  const promosList = Array.isArray(publicPromos)
    ? publicPromos
    : (publicPromos as any)?.promotions || [];
  for (const promo of promosList) {
    if (!idSet.has(promo.shopId)) continue;
    const shop = shopsById.get(promo.shopId);
    items.push({
      id: `promo:${promo.id}`,
      kind: 'promotion',
      shopId: promo.shopId,
      shopName: promo.shopName || shop?.name || 'Local Shop',
      shopCategory: shop?.categoryName || promo.categoryName || 'Other',
      title: promo.productName || promo.title || 'New Promotion',
      subtitle: promo.description || '',
      priceText: promo.price || promo.discountText || '',
      badge: promo.postType || 'Update',
      imageUrl: promo.mediaUrl || shop?.images?.[0]?.imageUrl || '',
      createdAt: promo.createdAt || promo.publishedAt || new Date().toISOString(),
      validUntilDate: promo.expiresAt || undefined,
    });
  }

  for (const shop of shopsById.values()) {
    const recentProducts = (shop.products || [])
      .filter((p) => p.availability === 'In stock')
      .slice(0, 3);
    for (const p of recentProducts) {
      const numericPrice =
        typeof p.priceAmount === 'number' && Number.isFinite(p.priceAmount)
          ? p.priceAmount
          : Number(String(p.price || '').replace(/[^0-9.]/g, '')) || 0;
      items.push({
        id: `product:${p.id}`,
        kind: 'product',
        shopId: shop.id,
        shopName: shop.name,
        shopCategory: shop.categoryName || 'Other',
        title: p.name,
        subtitle: p.brand || p.unit || p.description || 'In stock now',
        priceText: p.price || (numericPrice > 0 ? `₹${numericPrice}` : ''),
        badge: 'In Stock',
        imageUrl: p.imageUrl || shop.images?.[0]?.imageUrl || '',
        createdAt: p.createdAt || shop.updatedAt || new Date().toISOString(),
        productId: p.id,
        unitPrice: numericPrice,
      });
    }
  }

  items.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  return {
    items: items.slice(0, 40),
    shopCount: shopsById.size,
    generatedAt: new Date().toISOString(),
  };
}
