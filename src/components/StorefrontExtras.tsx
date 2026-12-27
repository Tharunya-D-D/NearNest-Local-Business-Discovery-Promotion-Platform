import React, { useMemo, useState } from 'react';
import {
  addItemToShoppingList,
  createShoppingList,
  DAYS_ORDER,
  getComboBundles,
  getShoppingLists,
  getWeeklyHours,
  summarizeWeeklyHours,
} from '../utils/growthFeatures';
import { buildShopShareUrl } from '../utils/share';

// ---------- 1. Storefront Weekly Hours & Upcoming Holiday Closures ----------

export const StorefrontHoursCard: React.FC<{
  shopId: string;
  fallbackHours?: string;
  isOpenNow?: boolean;
  ownershipStatus?: string;
  prepTimeMinutes?: number | null;
}> = ({ shopId, fallbackHours, isOpenNow, ownershipStatus, prepTimeMinutes }) => {
  const config = useMemo(() => getWeeklyHours(shopId), [shopId]);
  const todayIso = new Date().toISOString().slice(0, 10);
  const todayName = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date().getDay()];
  const todayHoliday = config.holidays.find((h) => h.date === todayIso);
  const upcomingHolidays = config.holidays.filter((h) => h.date >= todayIso).slice(0, 3);
  const todayEntry = config.schedule.find((d) => d.day === todayName);
  const summary = summarizeWeeklyHours(config);

  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-title-md text-light-secondary" aria-hidden="true">
            schedule
          </span>
          <h3 className="font-headline text-headline-sm text-light-on-surface">
            Hours &amp; Trust
          </h3>
        </div>
        <span
          className={`px-2.5 py-0.5 rounded font-label text-label-sm ${
            todayHoliday
              ? 'bg-light-error-container text-light-on-error-container'
              : isOpenNow || (todayEntry && !todayEntry.closed)
              ? 'bg-success-container text-on-success-container'
              : 'bg-light-surface-container text-light-on-surface-variant'
          }`}
        >
          {todayHoliday
            ? `Holiday: ${todayHoliday.label}`
            : todayEntry && !todayEntry.closed
            ? `Today: ${todayEntry.open}–${todayEntry.close}`
            : fallbackHours || (isOpenNow ? 'Open now' : 'Closed today')}
        </span>
      </div>

      {/* Trust & Response Badges */}
      <div className="flex flex-wrap gap-2">
        {ownershipStatus === 'Verified' && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-secondary-container/60 text-light-on-surface font-label text-label-sm">
            <span className="material-symbols-outlined text-body-md text-light-secondary" aria-hidden="true">
              verified
            </span>
            Verified owner
          </span>
        )}
        {typeof prepTimeMinutes === 'number' && prepTimeMinutes > 0 && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-surface-container text-light-on-surface font-label text-label-sm tabular-nums">
            <span className="material-symbols-outlined text-body-md text-light-primary" aria-hidden="true">
              timer
            </span>
            Avg prep ~{prepTimeMinutes}m
          </span>
        )}
        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-light-surface-container text-light-on-surface-variant font-label text-label-sm">
          {summary}
        </span>
      </div>

      {/* Compact 7-day grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
        {DAYS_ORDER.map((day) => {
          const entry = config.schedule.find((d) => d.day === day);
          const isToday = day === todayName;
          return (
            <div
              key={day}
              className={`rounded border px-2.5 py-2 text-center ${
                isToday
                  ? 'border-light-primary bg-light-surface-container-low'
                  : 'border-light-outline-variant bg-light-surface'
              }`}
            >
              <p
                className={`font-label text-label-sm ${
                  isToday ? 'text-light-primary' : 'text-light-on-surface-variant'
                }`}
              >
                {day}
              </p>
              <p className="font-body text-body-sm text-light-on-surface tabular-nums mt-0.5">
                {entry && !entry.closed ? `${entry.open}–${entry.close}` : 'Closed'}
              </p>
            </div>
          );
        })}
      </div>

      {upcomingHolidays.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant">
          <span className="font-label text-label-sm text-light-error">Upcoming closures:</span>
          {upcomingHolidays.map((h) => (
            <span
              key={h.id}
              className="px-2 py-0.5 rounded bg-light-error-container/50 text-light-on-error-container font-label text-label-sm tabular-nums"
            >
              {h.date} · {h.label}
            </span>
          ))}
        </div>
      )}
    </section>
  );
};

// ---------- 2. Storefront Combo Bundles Strip ----------

export const StorefrontBundlesStrip: React.FC<{
  shopId: string;
  onAddBundle?: (productIds: string[], bundleName: string) => void;
}> = ({ shopId, onAddBundle }) => {
  const bundles = useMemo(
    () => getComboBundles(shopId).filter((b) => b.active),
    [shopId]
  );
  if (bundles.length === 0) return null;

  return (
    <section className="flex flex-col gap-3 mb-5">
      <div className="flex items-center gap-2">
        <span className="material-symbols-outlined text-title-md text-light-primary" aria-hidden="true">
          inventory
        </span>
        <h3 className="font-title text-title-md text-light-on-surface">
          Value Combo Bundles ({bundles.length})
        </h3>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
        {bundles.map((b) => {
          const pct =
            b.regularPrice > b.bundlePrice && b.regularPrice > 0
              ? Math.round(((b.regularPrice - b.bundlePrice) / b.regularPrice) * 100)
              : 0;
          return (
            <article
              key={b.id}
              className="rounded-md border border-light-primary/30 bg-light-surface-container-low p-4 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h4 className="font-title text-title-sm text-light-on-surface truncate">
                    {b.name}
                  </h4>
                  {pct > 0 && (
                    <span className="px-2 py-0.5 rounded bg-success-container text-on-success-container font-label text-label-sm tabular-nums">
                      Save {pct}%
                    </span>
                  )}
                </div>
                <p className="font-body text-body-sm text-light-on-surface-variant truncate mt-0.5">
                  {b.productNames.join(' + ')}
                </p>
                {b.description && (
                  <p className="font-body text-body-sm text-light-outline truncate mt-0.5">
                    {b.description}
                  </p>
                )}
              </div>
              <div className="flex flex-col items-end gap-1.5 shrink-0">
                <div className="flex items-baseline gap-1.5 tabular-nums">
                  {b.regularPrice > b.bundlePrice && (
                    <span className="font-body text-body-sm text-light-outline line-through">
                      ₹{b.regularPrice}
                    </span>
                  )}
                  <span className="font-title text-title-md text-light-primary">
                    ₹{b.bundlePrice}
                  </span>
                </div>
                {onAddBundle && (
                  <button
                    type="button"
                    onClick={() => onAddBundle(b.productIds, b.name)}
                    className="px-2.5 py-1 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
                  >
                    + Add items
                  </button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
};

// ---------- 3. Compact Save to Shopping List Button ----------

export const SaveToListButton: React.FC<{
  userId?: string | null;
  shopId: string;
  shopName: string;
  productId: string;
  productName: string;
  unitPrice: number;
  imageUrl?: string;
  compact?: boolean;
}> = ({ userId, shopId, shopName, productId, productName, unitPrice, imageUrl, compact }) => {
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.MouseEvent) => {
    e.stopPropagation();
    const lists = getShoppingLists(userId);
    const targetList = lists[0] || createShoppingList('My Shopping List', userId);
    addItemToShoppingList(
      targetList.id,
      {
        name: productName,
        quantity: 1,
        shopId,
        shopName,
        productId,
        unitPrice,
        imageUrl,
      },
      userId
    );
    setSaved(true);
    window.setTimeout(() => setSaved(false), 2000);
  };

  return (
    <button
      type="button"
      onClick={handleSave}
      title="Save to shopping list"
      className={`inline-flex items-center justify-center gap-1 rounded border transition-colors cursor-pointer whitespace-nowrap ${
        compact ? 'px-2 py-1 font-label text-label-sm' : 'px-2.5 py-1.5 font-label text-label-sm'
      } ${
        saved
          ? 'bg-success-container text-on-success-container border-transparent'
          : 'bg-light-surface text-light-on-surface border-light-outline-variant hover:border-light-primary'
      }`}
    >
      <span className="material-symbols-outlined text-body-md" aria-hidden="true">
        {saved ? 'check' : 'playlist_add'}
      </span>
      <span>{saved ? 'Saved' : 'List'}</span>
    </button>
  );
};

// ---------- 4. Printable Vendor QR Storefront Poster ----------

export const VendorQrPosterCard: React.FC<{
  shopId: string;
  shopName: string;
  categoryName?: string;
  locationText?: string;
}> = ({ shopId, shopName, categoryName, locationText }) => {
  const [copied, setCopied] = useState(false);
  const shareUrl = useMemo(() => buildShopShareUrl(shopId), [shopId]);
  const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&margin=8&data=${encodeURIComponent(
    shareUrl
  )}`;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col md:flex-row items-center gap-6">
      <div className="shrink-0 bg-white border-2 border-light-primary/30 rounded-lg p-3 flex flex-col items-center gap-2 shadow-sm">
        <img
          src={qrImgUrl}
          alt={`QR code for ${shopName}`}
          className="w-36 h-36 object-contain"
          loading="lazy"
        />
        <span className="font-label text-label-sm text-light-on-surface text-center max-w-[144px] truncate">
          Scan to visit
        </span>
      </div>

      <div className="flex-1 flex flex-col gap-2 text-center md:text-left">
        <span className="font-label text-label-sm text-light-secondary">
          Storefront Poster · NearNest
        </span>
        <h2 className="font-headline text-headline-sm text-light-on-surface">
          {shopName}
        </h2>
        <p className="font-body text-body-sm text-light-on-surface-variant">
          {[categoryName, locationText].filter(Boolean).join(' · ') ||
            'Print and display this QR code at your counter so walk-in shoppers can browse products, check offers, and reorder online.'}
        </p>
        <p className="font-body text-body-sm text-light-outline break-all">
          {shareUrl}
        </p>
        <div data-no-print="true" className="flex flex-wrap justify-center md:justify-start gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-md hover:bg-light-primary-container cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              print
            </span>
            Print QR Poster
          </button>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded border border-light-outline-variant font-label text-label-md text-light-on-surface hover:border-light-primary cursor-pointer"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              {copied ? 'check' : 'content_copy'}
            </span>
            {copied ? 'Link copied!' : 'Copy link'}
          </button>
          <a
            href={`https://wa.me/?text=${encodeURIComponent(
              `Browse ${shopName} on NearNest: ${shareUrl}`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-md hover:opacity-95"
          >
            <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
              share
            </span>
            WhatsApp
          </a>
        </div>
      </div>
    </section>
  );
};
