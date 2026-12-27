// Client-side non-destructive persistence helpers for NearNest growth features.
// Keeps existing Supabase database tables and rows completely untouched.

const SHOPPING_LISTS_KEY = 'nearnest:shopping-lists:v1';
const LOYALTY_CARDS_KEY = 'nearnest:loyalty-cards:v1';
const WEEKLY_HOURS_PREFIX = 'nearnest:weekly-hours:v1:';
const PRODUCT_VARIANTS_PREFIX = 'nearnest:product-variants:v1:';
const COMBO_BUNDLES_PREFIX = 'nearnest:combo-bundles:v1:';
const OFFER_SCHEDULES_PREFIX = 'nearnest:offer-schedules:v1:';

function safeRead<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

// ---------- 1. Reusable Customer Shopping Lists ----------

export interface ShoppingListItem {
  id: string;
  name: string;
  quantity: number;
  checked: boolean;
  shopId?: string;
  shopName?: string;
  productId?: string;
  unitPrice?: number;
  imageUrl?: string;
  note?: string;
}

export interface ShoppingList {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  items: ShoppingListItem[];
}

export function getShoppingLists(userId?: string | null): ShoppingList[] {
  const key = `${SHOPPING_LISTS_KEY}:${userId || 'guest'}`;
  const lists = safeRead<ShoppingList[]>(key, []);
  return Array.isArray(lists) ? lists : [];
}

export function saveShoppingLists(lists: ShoppingList[], userId?: string | null): void {
  const key = `${SHOPPING_LISTS_KEY}:${userId || 'guest'}`;
  safeWrite(key, lists);
  window.dispatchEvent(new CustomEvent('nearnest:shopping-lists-changed'));
}

export function createShoppingList(name: string, userId?: string | null): ShoppingList {
  const lists = getShoppingLists(userId);
  const now = new Date().toISOString();
  const next: ShoppingList = {
    id: `list_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name: name.trim() || 'New List',
    createdAt: now,
    updatedAt: now,
    items: [],
  };
  saveShoppingLists([next, ...lists], userId);
  return next;
}

export function addItemToShoppingList(
  listId: string,
  item: Omit<ShoppingListItem, 'id' | 'checked'>,
  userId?: string | null
): ShoppingList[] {
  const lists = getShoppingLists(userId);
  const next = lists.map((list) => {
    if (list.id !== listId) return list;
    const existing = item.productId
      ? list.items.find((i) => i.productId === item.productId)
      : list.items.find((i) => i.name.toLowerCase() === item.name.trim().toLowerCase());
    const items = existing
      ? list.items.map((i) =>
          i.id === existing.id ? { ...i, quantity: i.quantity + Math.max(1, item.quantity || 1) } : i
        )
      : [
          ...list.items,
          {
            ...item,
            id: `item_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            name: item.name.trim(),
            quantity: Math.max(1, item.quantity || 1),
            checked: false,
          },
        ];
    return { ...list, updatedAt: new Date().toISOString(), items };
  });
  saveShoppingLists(next, userId);
  return next;
}

// ---------- 2. Local Loyalty Stamp Cards ----------

export interface LoyaltyCard {
  shopId: string;
  shopName: string;
  categoryName?: string;
  stamps: number;
  target: number;
  rewardLabel: string;
  lastStampAt: string;
  redeemedCount: number;
  lastRewardCode?: string;
}

export function getLoyaltyCards(userId?: string | null): LoyaltyCard[] {
  const key = `${LOYALTY_CARDS_KEY}:${userId || 'guest'}`;
  const cards = safeRead<LoyaltyCard[]>(key, []);
  return Array.isArray(cards) ? cards : [];
}

export function saveLoyaltyCards(cards: LoyaltyCard[], userId?: string | null): void {
  const key = `${LOYALTY_CARDS_KEY}:${userId || 'guest'}`;
  safeWrite(key, cards);
  window.dispatchEvent(new CustomEvent('nearnest:loyalty-cards-changed'));
}

export function addLoyaltyStamp(
  shop: { id: string; name: string; categoryName?: string },
  userId?: string | null,
  rewardLabel = '₹50 off or free local delivery'
): LoyaltyCard {
  const cards = getLoyaltyCards(userId);
  const existing = cards.find((c) => c.shopId === shop.id);
  const now = new Date().toISOString();
  if (existing) {
    const updated: LoyaltyCard = {
      ...existing,
      shopName: shop.name,
      stamps: existing.stamps + 1,
      lastStampAt: now,
    };
    saveLoyaltyCards(
      cards.map((c) => (c.shopId === shop.id ? updated : c)),
      userId
    );
    return updated;
  }
  const created: LoyaltyCard = {
    shopId: shop.id,
    shopName: shop.name,
    categoryName: shop.categoryName,
    stamps: 1,
    target: 5,
    rewardLabel,
    lastStampAt: now,
    redeemedCount: 0,
  };
  saveLoyaltyCards([created, ...cards], userId);
  return created;
}

export function redeemLoyaltyCard(shopId: string, userId?: string | null): LoyaltyCard | null {
  const cards = getLoyaltyCards(userId);
  const existing = cards.find((c) => c.shopId === shopId);
  if (!existing || existing.stamps < existing.target) return null;
  const code = `LOYAL-${shopId.slice(0, 4).toUpperCase()}-${Math.floor(1000 + Math.random() * 9000)}`;
  const updated: LoyaltyCard = {
    ...existing,
    stamps: Math.max(0, existing.stamps - existing.target),
    redeemedCount: existing.redeemedCount + 1,
    lastRewardCode: code,
  };
  saveLoyaltyCards(
    cards.map((c) => (c.shopId === shopId ? updated : c)),
    userId
  );
  return updated;
}

// ---------- 3. Vendor Weekly Store Hours & Holiday Closures ----------

export type DayKey = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export interface DailyHoursEntry {
  day: DayKey;
  closed: boolean;
  open: string;
  close: string;
}

export interface HolidayClosure {
  id: string;
  date: string;
  label: string;
}

export interface WeeklyHoursConfig {
  schedule: DailyHoursEntry[];
  holidays: HolidayClosure[];
  note: string;
  updatedAt: string;
}

export const DAYS_ORDER: DayKey[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function createDefaultWeeklyHours(): WeeklyHoursConfig {
  return {
    schedule: DAYS_ORDER.map((day) => ({
      day,
      closed: day === 'Sun',
      open: '09:00',
      close: '21:00',
    })),
    holidays: [],
    note: '',
    updatedAt: new Date().toISOString(),
  };
}

export function getWeeklyHours(shopId: string): WeeklyHoursConfig {
  const stored = safeRead<WeeklyHoursConfig | null>(`${WEEKLY_HOURS_PREFIX}${shopId}`, null);
  if (stored && Array.isArray(stored.schedule) && stored.schedule.length === 7) {
    return {
      ...stored,
      holidays: Array.isArray(stored.holidays) ? stored.holidays : [],
      note: stored.note || '',
    };
  }
  return createDefaultWeeklyHours();
}

export function saveWeeklyHours(shopId: string, config: WeeklyHoursConfig): void {
  safeWrite(`${WEEKLY_HOURS_PREFIX}${shopId}`, {
    ...config,
    updatedAt: new Date().toISOString(),
  });
}

export function summarizeWeeklyHours(config: WeeklyHoursConfig): string {
  const openDays = config.schedule.filter((d) => !d.closed);
  if (openDays.length === 0) return 'Temporarily closed';
  const sameTime = openDays.every((d) => d.open === openDays[0].open && d.close === openDays[0].close);
  if (sameTime && openDays.length === 7) {
    return `Daily ${openDays[0].open}–${openDays[0].close}`;
  }
  if (sameTime && openDays.length === 6 && config.schedule[6].closed) {
    return `Mon–Sat ${openDays[0].open}–${openDays[0].close}`;
  }
  return `${openDays.length} days/week · ${openDays[0].open}–${openDays[0].close}`;
}

// ---------- 4. Vendor Product Variants & Combo Bundles ----------

export interface ProductVariant {
  id: string;
  label: string;
  price: number;
  sku?: string;
  stockQty?: number;
}

export interface ComboBundle {
  id: string;
  name: string;
  description: string;
  productIds: string[];
  productNames: string[];
  regularPrice: number;
  bundlePrice: number;
  active: boolean;
  createdAt: string;
}

export function getProductVariantsMap(shopId: string): Record<string, ProductVariant[]> {
  return safeRead<Record<string, ProductVariant[]>>(`${PRODUCT_VARIANTS_PREFIX}${shopId}`, {});
}

export function saveProductVariantsMap(
  shopId: string,
  map: Record<string, ProductVariant[]>
): void {
  safeWrite(`${PRODUCT_VARIANTS_PREFIX}${shopId}`, map);
}

export function getComboBundles(shopId: string): ComboBundle[] {
  const list = safeRead<ComboBundle[]>(`${COMBO_BUNDLES_PREFIX}${shopId}`, []);
  return Array.isArray(list) ? list : [];
}

export function saveComboBundles(shopId: string, bundles: ComboBundle[]): void {
  safeWrite(`${COMBO_BUNDLES_PREFIX}${shopId}`, bundles);
}

// ---------- 5. Vendor Scheduled Offer Publishing & Expiry Alerts ----------

export interface OfferScheduleMeta {
  offerId: string;
  publishAt?: string;
  alertDaysBefore: number;
  autoPauseExpired: boolean;
  note?: string;
}

export function getOfferSchedulesMap(shopId: string): Record<string, OfferScheduleMeta> {
  return safeRead<Record<string, OfferScheduleMeta>>(`${OFFER_SCHEDULES_PREFIX}${shopId}`, {});
}

export function saveOfferSchedulesMap(
  shopId: string,
  map: Record<string, OfferScheduleMeta>
): void {
  safeWrite(`${OFFER_SCHEDULES_PREFIX}${shopId}`, map);
}

export function getOfferScheduleStatus(
  validUntilDate: string | undefined,
  meta?: OfferScheduleMeta
): { state: 'scheduled' | 'ending_soon' | 'expired' | 'live'; label: string; daysLeft: number | null } {
  const now = new Date();
  now.setHours(0, 0, 0, 0);

  if (meta?.publishAt) {
    const pub = new Date(meta.publishAt);
    pub.setHours(0, 0, 0, 0);
    if (!Number.isNaN(pub.getTime()) && pub.getTime() > now.getTime()) {
      const diffDays = Math.ceil((pub.getTime() - now.getTime()) / 86400000);
      return {
        state: 'scheduled',
        label: `Scheduled in ${diffDays}d (${meta.publishAt})`,
        daysLeft: diffDays,
      };
    }
  }

  if (validUntilDate) {
    const end = new Date(validUntilDate);
    end.setHours(0, 0, 0, 0);
    if (!Number.isNaN(end.getTime())) {
      const diffDays = Math.ceil((end.getTime() - now.getTime()) / 86400000);
      if (diffDays < 0) {
        return { state: 'expired', label: `Expired ${Math.abs(diffDays)}d ago`, daysLeft: diffDays };
      }
      const threshold = meta?.alertDaysBefore ?? 5;
      if (diffDays <= threshold) {
        return {
          state: 'ending_soon',
          label: diffDays === 0 ? 'Expires today' : `Ends in ${diffDays}d`,
          daysLeft: diffDays,
        };
      }
      return { state: 'live', label: `${diffDays}d remaining`, daysLeft: diffDays };
    }
  }

  return { state: 'live', label: 'Active', daysLeft: null };
}
