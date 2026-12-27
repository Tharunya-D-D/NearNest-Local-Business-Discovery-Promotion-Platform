import { resolveCoreCategoryName } from '../../shared/categoryAliases';
import type { OrderRecord, Shop } from '../types';

export interface RecentlyViewedShop {
  id: string;
  name: string;
  categoryName: string;
  area: string;
  city: string;
  imageUrl: string;
  isOpenNow?: boolean;
  viewedAt: number;
}

export interface SavedSearchShortcut {
  id: string;
  label: string;
  query: string;
  categoryId: string;
  city: string;
  area: string;
  pinCode: string;
  openNowOnly: boolean;
  hasOfferOnly: boolean;
  deliveryOnly: boolean;
  pickupOnly: boolean;
  radiusKm?: number;
  savedAt: number;
}

const RECENT_SHOPS_KEY = 'nearnest_recent_shops';
const SAVED_SEARCHES_KEY = 'nearnest_saved_searches';
const MAX_RECENT_SHOPS = 8;
const MAX_SAVED_SEARCHES = 8;

function safeReadJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

export function getRecentlyViewedShops(): RecentlyViewedShop[] {
  const list = safeReadJson<RecentlyViewedShop[]>(RECENT_SHOPS_KEY, []);
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item.id === 'string' && typeof item.name === 'string')
    .sort((a, b) => (b.viewedAt || 0) - (a.viewedAt || 0))
    .slice(0, MAX_RECENT_SHOPS);
}

export function recordRecentlyViewedShop(shop: Shop): void {
  if (!shop?.id || !shop?.name) return;
  const primaryImg =
    shop.images?.find((img) => img.isPrimary)?.imageUrl || shop.images?.[0]?.imageUrl || '';
  const entry: RecentlyViewedShop = {
    id: shop.id,
    name: shop.name,
    categoryName: shop.categoryName || 'Local Business',
    area: shop.location?.area || '',
    city: shop.location?.city || '',
    imageUrl: primaryImg,
    isOpenNow: shop.isOpenNow,
    viewedAt: Date.now(),
  };
  const existing = getRecentlyViewedShops().filter((item) => item.id !== shop.id);
  const next = [entry, ...existing].slice(0, MAX_RECENT_SHOPS);
  safeWriteJson(RECENT_SHOPS_KEY, next);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('nearnest:recent-shops-changed'));
  }
}

export function clearRecentlyViewedShops(): void {
  safeWriteJson(RECENT_SHOPS_KEY, []);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('nearnest:recent-shops-changed'));
  }
}

export function getSavedSearchShortcuts(): SavedSearchShortcut[] {
  const list = safeReadJson<SavedSearchShortcut[]>(SAVED_SEARCHES_KEY, []);
  if (!Array.isArray(list)) return [];
  return list
    .filter((item) => item && typeof item.id === 'string' && typeof item.label === 'string')
    .sort((a, b) => (b.savedAt || 0) - (a.savedAt || 0))
    .slice(0, MAX_SAVED_SEARCHES);
}

export function saveSearchShortcut(
  shortcut: Omit<SavedSearchShortcut, 'id' | 'savedAt'>
): SavedSearchShortcut[] {
  const trimmedLabel = shortcut.label.trim();
  if (!trimmedLabel) return getSavedSearchShortcuts();
  const nextItem: SavedSearchShortcut = {
    ...shortcut,
    label: trimmedLabel,
    id: `ss_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    savedAt: Date.now(),
  };
  const existing = getSavedSearchShortcuts().filter(
    (s) => s.label.toLowerCase() !== trimmedLabel.toLowerCase()
  );
  const next = [nextItem, ...existing].slice(0, MAX_SAVED_SEARCHES);
  safeWriteJson(SAVED_SEARCHES_KEY, next);
  return next;
}

export function removeSearchShortcut(id: string): SavedSearchShortcut[] {
  const next = getSavedSearchShortcuts().filter((s) => s.id !== id);
  safeWriteJson(SAVED_SEARCHES_KEY, next);
  return next;
}

export function getOfferExpiryMeta(
  validUntilDate?: string | null
): { label: string; urgent: boolean; expired: boolean } | null {
  if (!validUntilDate) return null;
  const parsed = new Date(`${validUntilDate.slice(0, 10)}T23:59:59`);
  if (Number.isNaN(parsed.getTime())) {
    return { label: `Until ${validUntilDate}`, urgent: false, expired: false };
  }
  const now = new Date();
  const diffMs = parsed.getTime() - now.getTime();
  const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  if (diffMs < 0) {
    return { label: 'Expired', urgent: true, expired: true };
  }
  if (diffDays <= 0) {
    return { label: 'Ends today', urgent: true, expired: false };
  }
  if (diffDays === 1) {
    return { label: 'Ends tomorrow', urgent: true, expired: false };
  }
  if (diffDays <= 3) {
    return { label: `${diffDays}d left`, urgent: true, expired: false };
  }
  if (diffDays <= 14) {
    return { label: `${diffDays}d left`, urgent: false, expired: false };
  }
  return { label: `Until ${validUntilDate.slice(0, 10)}`, urgent: false, expired: false };
}

export function buildOrderWhatsAppUrl(order: OrderRecord, shopName: string): string | null {
  const digits = (order.customerPhone || '').replace(/\D/g, '');
  if (digits.length < 10) return null;
  const phone = digits.length === 10 ? `91${digits}` : digits;
  const itemsText = order.items
    .slice(0, 5)
    .map((item) => `${item.quantity}x ${item.productName}`)
    .join(', ');
  const moreSuffix = order.items.length > 5 ? ` (+${order.items.length - 5} more)` : '';
  const fulfillment = order.fulfillmentType === 'delivery' ? 'Home Delivery' : 'Shop Pickup';
  const lines = [
    `Hello ${order.customerName},`,
    `Update on your ${shopName} order ${order.orderNumber}:`,
    `Status: ${order.status}`,
    `Fulfillment: ${fulfillment}`,
    `Items: ${itemsText}${moreSuffix}`,
    `Total: ₹${order.totalAmount.toFixed(2)}`,
    '',
    'Thank you for shopping local via NearNest!',
  ];
  return `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`;
}

function escapeHtml(raw: string): string {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function printOrderSlip(
  order: OrderRecord,
  shopName: string,
  shopAddress?: string,
  documentTitle = 'Order Slip'
): void {
  if (typeof document === 'undefined') return;

  const addressParts = order.deliveryAddressSnapshot
    ? [
        order.deliveryAddressSnapshot.addressLine,
        order.deliveryAddressSnapshot.area,
        order.deliveryAddressSnapshot.city,
        order.deliveryAddressSnapshot.pinCode,
      ]
        .filter(Boolean)
        .join(', ')
    : '';

  const rowsHtml = order.items
    .map(
      (item) => `
        <tr>
          <td>
            <div class="item-name">${escapeHtml(item.productName)}</div>
            ${
              item.brand || item.unit
                ? `<div class="muted">${escapeHtml([item.brand, item.unit].filter(Boolean).join(' · '))}</div>`
                : ''
            }
          </td>
          <td class="num">${item.quantity}</td>
          <td class="num">₹${item.lineTotal.toFixed(2)}</td>
        </tr>
      `
    )
    .join('');

  const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(documentTitle)} ${escapeHtml(order.orderNumber)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #111827; margin: 0; padding: 20px; font-size: 13px; }
    .slip { max-width: 420px; margin: 0 auto; border: 1px solid #d1d5db; border-radius: 6px; padding: 18px; }
    .brand { font-size: 18px; font-weight: 700; margin: 0 0 2px; }
    .muted { color: #6b7280; font-size: 11px; }
    .divider { border-top: 1px dashed #9ca3af; margin: 12px 0; }
    .row { display: flex; justify-content: space-between; gap: 12px; margin: 3px 0; }
    .label { color: #4b5563; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th { text-align: left; font-size: 11px; text-transform: uppercase; color: #6b7280; border-bottom: 1px solid #d1d5db; padding-bottom: 4px; }
    td { padding: 6px 0; border-bottom: 1px solid #f3f4f6; vertical-align: top; }
    .num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
    .item-name { font-weight: 600; }
    .total { font-size: 15px; font-weight: 700; margin-top: 6px; }
    .footer { text-align: center; margin-top: 14px; font-size: 11px; color: #6b7280; }
    @media print { body { padding: 0; } .slip { border: none; max-width: none; } }
  </style>
</head>
<body>
  <div class="slip">
    <p class="brand">${escapeHtml(shopName)}</p>
    ${shopAddress ? `<p class="muted" style="margin:0 0 6px;">${escapeHtml(shopAddress)}</p>` : ''}
    <p class="muted" style="margin:0;">${escapeHtml(documentTitle)} · NearNest Local</p>
    <div class="divider"></div>
    <div class="row"><span class="label">Order #</span><strong>${escapeHtml(order.orderNumber)}</strong></div>
    <div class="row"><span class="label">Date</span><span>${escapeHtml(new Date(order.createdAt).toLocaleString())}</span></div>
    <div class="row"><span class="label">Status</span><strong>${escapeHtml(order.status)}</strong></div>
    <div class="row"><span class="label">Fulfillment</span><span>${order.fulfillmentType === 'delivery' ? 'Home Delivery' : 'Shop Pickup'}</span></div>
    <div class="row"><span class="label">Payment</span><span>${escapeHtml(order.paymentMethod.toUpperCase())}</span></div>
    <div class="row"><span class="label">Slot</span><span>${escapeHtml(order.deliverySlot || 'Standard')}</span></div>
    <div class="divider"></div>
    <div class="row"><span class="label">Customer</span><strong>${escapeHtml(order.customerName)}</strong></div>
    ${order.customerPhone ? `<div class="row"><span class="label">Phone</span><span>${escapeHtml(order.customerPhone)}</span></div>` : ''}
    ${addressParts ? `<p class="muted" style="margin:6px 0 0;"><strong>Address:</strong> ${escapeHtml(addressParts)}${order.deliveryAddressSnapshot?.landmark ? ` (${escapeHtml(order.deliveryAddressSnapshot.landmark)})` : ''}</p>` : ''}
    ${order.notes ? `<p class="muted" style="margin:6px 0 0;"><strong>Note:</strong> ${escapeHtml(order.notes)}</p>` : ''}
    <div class="divider"></div>
    <table>
      <thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Total</th></tr></thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    <div class="divider"></div>
    <div class="row"><span class="label">Subtotal</span><span class="num">₹${order.subtotalAmount.toFixed(2)}</span></div>
    <div class="row"><span class="label">Delivery Fee</span><span class="num">₹${order.deliveryFeeAmount.toFixed(2)}</span></div>
    <div class="row total"><span>Total</span><span class="num">₹${order.totalAmount.toFixed(2)}</span></div>
    <p class="footer">Thank you for supporting your local neighborhood shop!</p>
  </div>
</body>
</html>`;

  const iframe = document.createElement('iframe');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = '0';
  document.body.appendChild(iframe);

  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) {
    document.body.removeChild(iframe);
    return;
  }
  doc.open();
  doc.write(html);
  doc.close();

  const cleanup = () => {
    window.setTimeout(() => {
      if (iframe.parentNode) {
        iframe.parentNode.removeChild(iframe);
      }
    }, 500);
  };

  window.setTimeout(() => {
    try {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
    } finally {
      cleanup();
    }
  }, 150);
}

// --- CSV Export & Product Import Helpers ---

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function downloadCsvFile(filename: string, rows: unknown[][]): void {
  if (typeof document === 'undefined') return;
  const csvContent = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const SAMPLE_PRODUCTS_CSV = [
  'name,brand,unit,price,priceAmount,stockQty,sku,category,availability,description,imageUrl',
  'Organic Basmati Rice,Local Farm,1 kg,₹140,140,25,RICE-1KG,Grocery,In stock,"Long grain aged basmati rice",',
  'Cold Pressed Coconut Oil,PureNest,500 ml,₹220,220,12,OIL-500,Grocery,In stock,"Unrefined wood-pressed oil",',
  'Fresh Sourdough Loaf,Artisan Bake,450 g,₹120,120,8,BRD-450,Bakery,In stock,"Baked daily every morning",',
].join('\r\n');

export interface ParsedCsvProductRow {
  rowNumber: number;
  name: string;
  brand: string;
  unit: string;
  price: string;
  priceAmount: number | null;
  stockQty: number;
  sku: string;
  category: string;
  availability: 'In stock' | 'Enquiry only' | 'Out of stock';
  description: string;
  imageUrl: string;
  error?: string;
}

function parseCsvLines(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  const normalized = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && normalized[i + 1] === '\n') i += 1;
      row.push(cell.trim());
      cell = '';
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }
  return rows;
}

export function parseProductsCsv(
  text: string,
  defaultCategory = 'Products & Services'
): { rows: ParsedCsvProductRow[]; headerError?: string } {
  const matrix = parseCsvLines(text);
  if (matrix.length < 2) {
    return {
      rows: [],
      headerError: 'CSV needs a header row and at least one product row.',
    };
  }

  const headers = matrix[0].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const findCol = (...names: string[]) => headers.findIndex((h) => names.includes(h));

  const nameIdx = findCol('name', 'productname', 'title', 'item');
  if (nameIdx === -1) {
    return {
      rows: [],
      headerError: 'Missing required "name" column in CSV header.',
    };
  }

  const brandIdx = findCol('brand');
  const unitIdx = findCol('unit', 'size', 'packsize');
  const priceIdx = findCol('price', 'displayprice', 'mrp');
  const priceAmountIdx = findCol('priceamount', 'amount', 'numericprice', 'rate');
  const stockIdx = findCol('stockqty', 'stock', 'qty', 'quantity');
  const skuIdx = findCol('sku', 'code');
  const categoryIdx = findCol('category');
  const availIdx = findCol('availability', 'status');
  const descIdx = findCol('description', 'desc', 'details');
  const imgIdx = findCol('imageurl', 'image', 'photo');

  const getCell = (r: string[], idx: number) => (idx >= 0 && idx < r.length ? r[idx].trim() : '');

  const rows: ParsedCsvProductRow[] = matrix.slice(1).map((r, i) => {
    const rowNumber = i + 2;
    const name = getCell(r, nameIdx);
    const rawPrice = getCell(r, priceIdx);
    const rawPriceAmount = getCell(r, priceAmountIdx);
    const rawStock = getCell(r, stockIdx);
    const rawAvail = getCell(r, availIdx).toLowerCase();

    let priceAmount: number | null = null;
    if (rawPriceAmount) {
      const cleaned = rawPriceAmount.replace(/[^0-9.]/g, '');
      const n = Number(cleaned);
      if (cleaned && Number.isFinite(n) && n >= 0) priceAmount = n;
    } else if (rawPrice) {
      const cleaned = rawPrice.replace(/[^0-9.]/g, '');
      const n = Number(cleaned);
      if (cleaned && Number.isFinite(n) && n >= 0) priceAmount = n;
    }

    const parsedStock = rawStock ? Number(rawStock) : 10;
    const stockQty =
      Number.isFinite(parsedStock) && parsedStock >= 0 ? Math.floor(parsedStock) : -1;

    let availability: 'In stock' | 'Enquiry only' | 'Out of stock' = 'In stock';
    if (rawAvail.includes('enquiry')) {
      availability = 'Enquiry only';
    } else if (rawAvail.includes('out') || stockQty === 0) {
      availability = 'Out of stock';
    }

    const displayPrice = rawPrice || (priceAmount !== null ? `₹${priceAmount}` : '');

    let error: string | undefined;
    if (!name) {
      error = 'Missing product name';
    } else if (stockQty < 0) {
      error = 'Invalid stock quantity';
    } else if (!displayPrice && priceAmount === null) {
      error = 'Missing price';
    }

    return {
      rowNumber,
      name,
      brand: getCell(r, brandIdx),
      unit: getCell(r, unitIdx),
      price: displayPrice,
      priceAmount,
      stockQty: stockQty < 0 ? 0 : stockQty,
      sku: getCell(r, skuIdx),
      category: getCell(r, categoryIdx) || defaultCategory,
      availability,
      description: getCell(r, descIdx),
      imageUrl: getCell(r, imgIdx),
      error,
    };
  });

  return { rows };
}

// --- Client-Side Review Helpful Votes & Local Photo Preview Helpers ---

const REVIEW_HELPFUL_KEY = 'nearnest_review_helpful_votes';
const REVIEW_PHOTOS_KEY = 'nearnest_review_photos';

export function getReviewHelpfulVotes(): Record<string, boolean> {
  const data = safeReadJson<Record<string, boolean>>(REVIEW_HELPFUL_KEY, {});
  return data && typeof data === 'object' ? data : {};
}

export function toggleReviewHelpfulVote(reviewId: string): Record<string, boolean> {
  const current = getReviewHelpfulVotes();
  const next = { ...current };
  if (next[reviewId]) {
    delete next[reviewId];
  } else {
    next[reviewId] = true;
  }
  safeWriteJson(REVIEW_HELPFUL_KEY, next);
  return next;
}

export function getReviewPhotos(): Record<string, string> {
  const data = safeReadJson<Record<string, string>>(REVIEW_PHOTOS_KEY, {});
  return data && typeof data === 'object' ? data : {};
}

export function saveReviewPhotoLocal(reviewId: string, dataUrl: string): Record<string, string> {
  const current = getReviewPhotos();
  const next = { ...current, [reviewId]: dataUrl };
  safeWriteJson(REVIEW_PHOTOS_KEY, next);
  return next;
}

export function removeReviewPhotoLocal(reviewId: string): Record<string, string> {
  const current = getReviewPhotos();
  const next = { ...current };
  delete next[reviewId];
  safeWriteJson(REVIEW_PHOTOS_KEY, next);
  return next;
}

export function compressImageToDataUrl(file: File, maxDim = 720, quality = 0.72): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image file'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas not available'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

// --- Saved Shorts Bookmarks (localStorage) ---

const SAVED_SHORTS_KEY = 'nearnest_saved_shorts';

export function getSavedShortIds(): string[] {
  const data = safeReadJson<string[]>(SAVED_SHORTS_KEY, []);
  return Array.isArray(data) ? data.filter((x) => typeof x === 'string') : [];
}

export function toggleSavedShortId(shortId: string): string[] {
  const current = new Set(getSavedShortIds());
  if (current.has(shortId)) {
    current.delete(shortId);
  } else {
    current.add(shortId);
  }
  const next = Array.from(current).slice(0, 200);
  safeWriteJson(SAVED_SHORTS_KEY, next);
  return next;
}

// --- Vendor Daily Order Cap & Rush-Hour Pause Metadata (per-shop localStorage) ---

export interface VendorOrderControlPrefs {
  dailyCapEnabled: boolean;
  dailyCapMax: number;
  pauseReason: string;
  pauseUntilIso: string | null;
}

const VENDOR_ORDER_CTRL_PREFIX = 'nearnest_vendor_order_ctrl_';

const DEFAULT_VENDOR_ORDER_CTRL: VendorOrderControlPrefs = {
  dailyCapEnabled: false,
  dailyCapMax: 50,
  pauseReason: '',
  pauseUntilIso: null,
};

export function getVendorOrderControlPrefs(shopId: string): VendorOrderControlPrefs {
  const data = safeReadJson<Partial<VendorOrderControlPrefs>>(
    `${VENDOR_ORDER_CTRL_PREFIX}${shopId}`,
    DEFAULT_VENDOR_ORDER_CTRL
  );
  return {
    dailyCapEnabled: Boolean(data?.dailyCapEnabled),
    dailyCapMax:
      typeof data?.dailyCapMax === 'number' && Number.isFinite(data.dailyCapMax) && data.dailyCapMax >= 1
        ? Math.round(data.dailyCapMax)
        : 50,
    pauseReason: typeof data?.pauseReason === 'string' ? data.pauseReason : '',
    pauseUntilIso: typeof data?.pauseUntilIso === 'string' ? data.pauseUntilIso : null,
  };
}

export function saveVendorOrderControlPrefs(
  shopId: string,
  prefs: VendorOrderControlPrefs
): void {
  safeWriteJson(`${VENDOR_ORDER_CTRL_PREFIX}${shopId}`, prefs);
}

// --- Category Display Grouping ("Other" fallback for non-core categories) ---

export function formatCategoryLabel(
  rawCategoryName: string | null | undefined,
  categories: { name: string }[]
): string {
  const raw = String(rawCategoryName || '').trim();
  if (!raw) return 'Other';
  const lower = raw.toLowerCase();
  if (lower === 'other') return 'Other';
  if (categories.length === 0) return raw;
  const resolved = resolveCoreCategoryName(raw, categories);
  if (resolved) return resolved;
  return `Other (${raw})`;
}


