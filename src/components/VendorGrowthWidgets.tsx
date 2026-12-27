import React, { useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';
import type { OfferItem, ProductItem } from '../types';
import {
  DAYS_ORDER,
  getComboBundles,
  getOfferSchedulesMap,
  getOfferScheduleStatus,
  getProductVariantsMap,
  getWeeklyHours,
  saveComboBundles,
  saveOfferSchedulesMap,
  saveProductVariantsMap,
  saveWeeklyHours,
  summarizeWeeklyHours,
  type ComboBundle,
  type OfferScheduleMeta,
  type ProductVariant,
  type WeeklyHoursConfig,
} from '../utils/growthFeatures';

// ---------- 1. Vendor Weekly Store Hours & Holiday Closures ----------

export const VendorWeeklyHoursCard: React.FC<{
  shopId: string;
  onApplySummary?: (summary: string) => void;
}> = ({ shopId, onApplySummary }) => {
  const [config, setConfig] = useState<WeeklyHoursConfig>(() => getWeeklyHours(shopId));
  const [holidayDate, setHolidayDate] = useState('');
  const [holidayLabel, setHolidayLabel] = useState('');
  const [savedToast, setSavedToast] = useState<string | null>(null);

  useEffect(() => {
    setConfig(getWeeklyHours(shopId));
  }, [shopId]);

  const persist = (next: WeeklyHoursConfig, msg?: string) => {
    setConfig(next);
    saveWeeklyHours(shopId, next);
    if (msg) {
      setSavedToast(msg);
      window.setTimeout(() => setSavedToast(null), 2500);
    }
  };

  const applyPreset = (kind: 'mon-sat' | 'daily' | 'copy-mon') => {
    if (kind === 'mon-sat') {
      persist(
        {
          ...config,
          schedule: DAYS_ORDER.map((day) => ({
            day,
            closed: day === 'Sun',
            open: '09:00',
            close: '21:00',
          })),
        },
        'Applied Mon–Sat 9 AM–9 PM'
      );
    } else if (kind === 'daily') {
      persist(
        {
          ...config,
          schedule: DAYS_ORDER.map((day) => ({
            day,
            closed: false,
            open: '08:00',
            close: '22:00',
          })),
        },
        'Applied Daily 8 AM–10 PM'
      );
    } else {
      const mon = config.schedule[0];
      persist(
        {
          ...config,
          schedule: config.schedule.map((entry, idx) =>
            idx < 5 ? { ...entry, closed: mon.closed, open: mon.open, close: mon.close } : entry
          ),
        },
        'Copied Monday hours to weekdays'
      );
    }
  };

  const addHoliday = () => {
    if (!holidayDate) return;
    const next: WeeklyHoursConfig = {
      ...config,
      holidays: [
        ...config.holidays,
        {
          id: `hol_${Date.now()}`,
          date: holidayDate,
          label: holidayLabel.trim() || 'Store Holiday',
        },
      ].sort((a, b) => a.date.localeCompare(b.date)),
    };
    setHolidayDate('');
    setHolidayLabel('');
    persist(next, 'Holiday closure saved');
  };

  const summary = summarizeWeeklyHours(config);

  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Weekly Store Hours &amp; Holidays
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
            Current summary: <strong className="text-light-on-surface">{summary}</strong>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => applyPreset('mon-sat')}
            className="px-2.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary cursor-pointer"
          >
            Mon–Sat 9–9
          </button>
          <button
            type="button"
            onClick={() => applyPreset('daily')}
            className="px-2.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary cursor-pointer"
          >
            Daily 8–10
          </button>
          <button
            type="button"
            onClick={() => applyPreset('copy-mon')}
            className="px-2.5 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface hover:border-light-primary cursor-pointer"
          >
            Copy Mon → Fri
          </button>
          {onApplySummary && (
            <button
              type="button"
              onClick={() => {
                onApplySummary(summary);
                setSavedToast('Copied summary into Opening Hours field');
                window.setTimeout(() => setSavedToast(null), 2500);
              }}
              className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer"
            >
              Sync to Profile
            </button>
          )}
        </div>
      </div>

      {savedToast && (
        <div className="px-3 py-2 rounded bg-success-container text-on-success-container font-label text-label-sm">
          {savedToast}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
        {config.schedule.map((entry, idx) => (
          <div
            key={entry.day}
            className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 rounded border border-light-outline-variant bg-light-surface-container-low"
          >
            <div className="flex items-center gap-2.5 min-w-24">
              <input
                type="checkbox"
                checked={!entry.closed}
                onChange={(e) => {
                  const nextSchedule = config.schedule.map((row, i) =>
                    i === idx ? { ...row, closed: !e.target.checked } : row
                  );
                  persist({ ...config, schedule: nextSchedule });
                }}
                className="w-4 h-4 accent-light-primary"
              />
              <span className="font-title text-title-sm text-light-on-surface">{entry.day}</span>
            </div>
            {entry.closed ? (
              <span className="font-label text-label-sm text-light-outline">Closed</span>
            ) : (
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  value={entry.open}
                  onChange={(e) => {
                    const nextSchedule = config.schedule.map((row, i) =>
                      i === idx ? { ...row, open: e.target.value } : row
                    );
                    persist({ ...config, schedule: nextSchedule });
                  }}
                  className="rounded border border-light-outline-variant bg-light-surface px-2 py-1 font-body text-body-sm text-light-on-surface"
                />
                <span className="text-light-outline">–</span>
                <input
                  type="time"
                  value={entry.close}
                  onChange={(e) => {
                    const nextSchedule = config.schedule.map((row, i) =>
                      i === idx ? { ...row, close: e.target.value } : row
                    );
                    persist({ ...config, schedule: nextSchedule });
                  }}
                  className="rounded border border-light-outline-variant bg-light-surface px-2 py-1 font-body text-body-sm text-light-on-surface"
                />
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Holiday Closures */}
      <div className="pt-4 border-t border-light-outline-variant flex flex-col gap-3">
        <h3 className="font-title text-title-sm text-light-on-surface">
          Planned Holiday Closures
        </h3>
        <div className="flex flex-col sm:flex-row gap-2">
          <input
            type="date"
            value={holidayDate}
            onChange={(e) => setHolidayDate(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface"
          />
          <input
            type="text"
            value={holidayLabel}
            onChange={(e) => setHolidayLabel(e.target.value)}
            placeholder="Reason (e.g. Diwali, Maintenance)"
            className="flex-1 rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface"
          />
          <button
            type="button"
            onClick={addHoliday}
            className="px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer whitespace-nowrap"
          >
            + Add Holiday
          </button>
        </div>

        {config.holidays.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {config.holidays.map((h) => (
              <span
                key={h.id}
                className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-light-surface-container border border-light-outline-variant font-label text-label-sm text-light-on-surface"
              >
                <span className="tabular-nums">{h.date}</span>
                <span className="text-light-on-surface-variant">· {h.label}</span>
                <button
                  type="button"
                  onClick={() =>
                    persist(
                      { ...config, holidays: config.holidays.filter((row) => row.id !== h.id) },
                      'Removed holiday'
                    )
                  }
                  className="text-light-outline hover:text-light-error cursor-pointer"
                  aria-label={`Remove ${h.label}`}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
};

// ---------- 2. Vendor Revenue, Order & Peak-Hour Charts ----------

export const VendorChartsPanel: React.FC<{ shopId: string }> = ({ shopId }) => {
  const [data, setData] = useState<{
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
  } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .getVendorChartAnalytics(shopId)
      .then((res) => {
        if (active) setData(res);
      })
      .catch(() => {
        if (active) setData(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [shopId]);

  if (loading && !data) {
    return (
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-6 h-64 animate-pulse" />
    );
  }

  if (!data) return null;

  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Revenue, Orders &amp; Peak Hours
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            14-day live order breakdown and busiest shopping hours for this storefront.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-right">
          <div className="px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant">
            <p className="font-label text-label-sm text-light-on-surface-variant">Revenue</p>
            <p className="font-title text-title-md text-light-on-surface tabular-nums">
              ₹{data.totals.revenue.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant">
            <p className="font-label text-label-sm text-light-on-surface-variant">Avg Order</p>
            <p className="font-title text-title-md text-light-on-surface tabular-nums">
              ₹{data.totals.avgOrderValue.toLocaleString('en-IN')}
            </p>
          </div>
          <div className="px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant">
            <p className="font-label text-label-sm text-light-on-surface-variant">Peak Hour</p>
            <p className="font-title text-title-md text-light-secondary tabular-nums">
              {data.totals.peakHourLabel}
            </p>
          </div>
          <div className="px-3 py-2 rounded bg-light-surface-container-low border border-light-outline-variant">
            <p className="font-label text-label-sm text-light-on-surface-variant">Fulfillment</p>
            <p className="font-title text-title-md text-light-primary tabular-nums">
              {data.totals.completionRate}%
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low">
          <h3 className="font-title text-title-sm text-light-on-surface mb-3">
            14-Day Revenue Trend (₹)
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data.dailyRevenue}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.2)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} width={44} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="revenue"
                  name="Revenue (₹)"
                  stroke="#0f766e"
                  fill="#0f766e"
                  fillOpacity={0.2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low">
          <h3 className="font-title text-title-sm text-light-on-surface mb-3">
            Orders by Hour of Day
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.peakHours}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.2)" />
                <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={30} />
                <Tooltip />
                <Bar dataKey="orders" name="Orders" fill="#2563eb" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {data.statusBreakdown.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-light-outline-variant">
          <span className="font-label text-label-sm text-light-on-surface-variant mr-1">
            Order mix:
          </span>
          {data.statusBreakdown.map((st) => (
            <span
              key={st.status}
              className="px-2.5 py-1 rounded bg-light-surface-container font-label text-label-sm text-light-on-surface tabular-nums"
            >
              {st.status}: {st.count}
            </span>
          ))}
        </div>
      )}
    </section>
  );
};

// ---------- 3. Vendor Product Variants & Combo Bundle Builder ----------

export const VendorBundlesAndVariantsPanel: React.FC<{
  shopId: string;
  products: ProductItem[];
}> = ({ shopId, products }) => {
  const [variantsMap, setVariantsMap] = useState<Record<string, ProductVariant[]>>(() =>
    getProductVariantsMap(shopId)
  );
  const [bundles, setBundles] = useState<ComboBundle[]>(() => getComboBundles(shopId));

  const [selectedProdId, setSelectedProdId] = useState<string>(products[0]?.id || '');
  const [varLabel, setVarLabel] = useState('');
  const [varPrice, setVarPrice] = useState('');
  const [varSku, setVarSku] = useState('');

  const [bundleName, setBundleName] = useState('');
  const [bundleDesc, setBundleDesc] = useState('');
  const [bundlePrice, setBundlePrice] = useState('');
  const [bundleProductIds, setBundleProductIds] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setVariantsMap(getProductVariantsMap(shopId));
    setBundles(getComboBundles(shopId));
  }, [shopId]);

  useEffect(() => {
    if (!selectedProdId && products[0]?.id) {
      setSelectedProdId(products[0].id);
    }
  }, [products, selectedProdId]);

  const activeVariants = variantsMap[selectedProdId] || [];

  const handleAddVariant = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProdId || !varLabel.trim() || !varPrice.trim()) return;
    const priceNum = Number(varPrice);
    if (!Number.isFinite(priceNum) || priceNum < 0) return;
    const nextMap = {
      ...variantsMap,
      [selectedProdId]: [
        ...(variantsMap[selectedProdId] || []),
        {
          id: `var_${Date.now()}`,
          label: varLabel.trim(),
          price: priceNum,
          sku: varSku.trim() || undefined,
        },
      ],
    };
    setVariantsMap(nextMap);
    saveProductVariantsMap(shopId, nextMap);
    setVarLabel('');
    setVarPrice('');
    setVarSku('');
    setNotice('Variant saved.');
  };

  const handleDeleteVariant = (prodId: string, varId: string) => {
    const nextMap = {
      ...variantsMap,
      [prodId]: (variantsMap[prodId] || []).filter((v) => v.id !== varId),
    };
    setVariantsMap(nextMap);
    saveProductVariantsMap(shopId, nextMap);
  };

  const regularTotal = bundleProductIds.reduce((sum, id) => {
    const p = products.find((item) => item.id === id);
    if (!p) return sum;
    const num =
      typeof p.priceAmount === 'number' && Number.isFinite(p.priceAmount)
        ? p.priceAmount
        : Number(String(p.price || '').replace(/[^0-9.]/g, '')) || 0;
    return sum + num;
  }, 0);

  const handleCreateBundle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bundleName.trim() || bundleProductIds.length < 2) return;
    const bPrice = Number(bundlePrice);
    if (!Number.isFinite(bPrice) || bPrice <= 0) return;
    const names = bundleProductIds
      .map((id) => products.find((p) => p.id === id)?.name)
      .filter(Boolean) as string[];
    const next: ComboBundle[] = [
      {
        id: `bnd_${Date.now()}`,
        name: bundleName.trim(),
        description: bundleDesc.trim(),
        productIds: bundleProductIds,
        productNames: names,
        regularPrice: regularTotal,
        bundlePrice: bPrice,
        active: true,
        createdAt: new Date().toISOString(),
      },
      ...bundles,
    ];
    setBundles(next);
    saveComboBundles(shopId, next);
    setBundleName('');
    setBundleDesc('');
    setBundlePrice('');
    setBundleProductIds([]);
    setNotice('Combo bundle created.');
  };

  if (products.length === 0) return null;

  return (
    <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-6">
      {/* Product Variants */}
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="font-headline text-headline-sm text-light-on-surface">
              Product Size &amp; Pack Variants
            </h2>
            <p className="font-body text-body-sm text-light-on-surface-variant">
              Add options like 500g, 1kg, Small, Large, or Family Pack with custom pricing.
            </p>
          </div>
          {notice && (
            <span className="px-2.5 py-1 rounded bg-success-container text-on-success-container font-label text-label-sm">
              {notice}
            </span>
          )}
        </div>

        <select
          value={selectedProdId}
          onChange={(e) => setSelectedProdId(e.target.value)}
          className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface"
        >
          {products.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name} ({p.price || '—'})
            </option>
          ))}
        </select>

        <form onSubmit={handleAddVariant} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
          <input
            type="text"
            value={varLabel}
            onChange={(e) => setVarLabel(e.target.value)}
            placeholder="e.g. 500g pack"
            className="sm:col-span-5 rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface"
          />
          <input
            type="number"
            min={0}
            step="0.01"
            value={varPrice}
            onChange={(e) => setVarPrice(e.target.value)}
            placeholder="Price ₹"
            className="sm:col-span-3 rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface"
          />
          <input
            type="text"
            value={varSku}
            onChange={(e) => setVarSku(e.target.value)}
            placeholder="SKU"
            className="sm:col-span-2 rounded border border-light-outline-variant bg-light-surface px-2 py-2 font-body text-body-sm text-light-on-surface"
          />
          <button
            type="submit"
            className="sm:col-span-2 px-3 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer"
          >
            Add
          </button>
        </form>

        {activeVariants.length === 0 ? (
          <p className="font-body text-body-sm text-light-outline">
            No variants attached to this product yet.
          </p>
        ) : (
          <ul className="divide-y divide-light-outline-variant">
            {activeVariants.map((v) => (
              <li key={v.id} className="py-2 flex items-center justify-between gap-2">
                <div>
                  <span className="font-title text-title-sm text-light-on-surface">{v.label}</span>
                  {v.sku && (
                    <span className="ml-2 font-label text-label-sm text-light-outline">
                      SKU: {v.sku}
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-title text-title-sm text-light-primary tabular-nums">
                    ₹{v.price}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDeleteVariant(selectedProdId, v.id)}
                    className="font-label text-label-sm text-light-error cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* Combo Bundle Builder */}
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-5 flex flex-col gap-4">
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Combo Bundle Builder
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Pair 2 or more products together with a discounted bundle price.
          </p>
        </div>

        <form onSubmit={handleCreateBundle} className="flex flex-col gap-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <input
              type="text"
              value={bundleName}
              onChange={(e) => setBundleName(e.target.value)}
              placeholder="Bundle name (e.g. Breakfast Combo)"
              className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface"
            />
            <input
              type="number"
              min={1}
              step="0.01"
              value={bundlePrice}
              onChange={(e) => setBundlePrice(e.target.value)}
              placeholder={`Bundle ₹ (reg ₹${regularTotal})`}
              className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface"
            />
          </div>
          <input
            type="text"
            value={bundleDesc}
            onChange={(e) => setBundleDesc(e.target.value)}
            placeholder="Short combo description (optional)"
            className="rounded border border-light-outline-variant bg-light-surface px-3 py-2 font-body text-body-sm text-light-on-surface"
          />
          <div className="max-h-28 overflow-y-auto border border-light-outline-variant rounded p-2 flex flex-wrap gap-1.5">
            {products.map((p) => {
              const checked = bundleProductIds.includes(p.id);
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() =>
                    setBundleProductIds((prev) =>
                      prev.includes(p.id) ? prev.filter((id) => id !== p.id) : [...prev, p.id]
                    )
                  }
                  className={`px-2.5 py-1 rounded border font-label text-label-sm cursor-pointer ${
                    checked
                      ? 'bg-light-primary text-light-on-primary border-light-primary'
                      : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant'
                  }`}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
          <button
            type="submit"
            disabled={bundleProductIds.length < 2 || !bundleName.trim() || !bundlePrice}
            className="self-start px-4 py-2 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm disabled:opacity-50 cursor-pointer"
          >
            + Save Combo Bundle ({bundleProductIds.length} items)
          </button>
        </form>

        {bundles.length > 0 && (
          <div className="flex flex-col gap-2 pt-2 border-t border-light-outline-variant">
            {bundles.map((b) => {
              const pct =
                b.regularPrice > b.bundlePrice && b.regularPrice > 0
                  ? Math.round(((b.regularPrice - b.bundlePrice) / b.regularPrice) * 100)
                  : 0;
              return (
                <div
                  key={b.id}
                  className="p-3 rounded border border-light-outline-variant bg-light-surface-container-low flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-title text-title-sm text-light-on-surface truncate">
                      {b.name}
                      {pct > 0 && (
                        <span className="ml-2 font-label text-label-sm text-light-secondary">
                          Save {pct}%
                        </span>
                      )}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant truncate">
                      {b.productNames.join(' + ')}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <span className="font-title text-title-sm text-light-on-surface tabular-nums">
                      ₹{b.bundlePrice}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = bundles.filter((row) => row.id !== b.id);
                        setBundles(next);
                        saveComboBundles(shopId, next);
                      }}
                      className="font-label text-label-sm text-light-error cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
};

// ---------- 4. Vendor Offer Schedule & Expiry Alerts ----------

export const VendorOfferScheduleStrip: React.FC<{
  shopId: string;
  offers: OfferItem[];
}> = ({ shopId, offers }) => {
  const [schedules, setSchedules] = useState<Record<string, OfferScheduleMeta>>(() =>
    getOfferSchedulesMap(shopId)
  );
  const [editingOfferId, setEditingOfferId] = useState<string>('');
  const [publishAt, setPublishAt] = useState('');
  const [alertDays, setAlertDays] = useState(5);
  const [autoPause, setAutoPause] = useState(true);

  useEffect(() => {
    setSchedules(getOfferSchedulesMap(shopId));
  }, [shopId]);

  if (offers.length === 0) return null;

  const statuses = offers.map((o) => ({
    offer: o,
    meta: schedules[o.id],
    status: getOfferScheduleStatus(o.validUntilDate, schedules[o.id]),
  }));
  const endingSoon = statuses.filter((s) => s.status.state === 'ending_soon');
  const scheduled = statuses.filter((s) => s.status.state === 'scheduled');
  const expired = statuses.filter((s) => s.status.state === 'expired');

  const handleSaveSchedule = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingOfferId) return;
    const next: Record<string, OfferScheduleMeta> = {
      ...schedules,
      [editingOfferId]: {
        offerId: editingOfferId,
        publishAt: publishAt || undefined,
        alertDaysBefore: alertDays,
        autoPauseExpired: autoPause,
      },
    };
    setSchedules(next);
    saveOfferSchedulesMap(shopId, next);
    setEditingOfferId('');
  };

  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-md p-4 mb-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-title text-title-sm text-light-on-surface">
            Scheduling &amp; Expiry Alerts
          </span>
          <span className="px-2.5 py-1 rounded bg-light-surface-container font-label text-label-sm text-light-primary tabular-nums">
            {scheduled.length} scheduled
          </span>
          <span
            className={`px-2.5 py-1 rounded font-label text-label-sm tabular-nums ${
              endingSoon.length > 0
                ? 'bg-light-error-container text-light-on-error-container'
                : 'bg-light-surface-container text-light-on-surface-variant'
            }`}
          >
            {endingSoon.length} ending soon
          </span>
          <span className="px-2.5 py-1 rounded bg-light-surface-container font-label text-label-sm text-light-outline tabular-nums">
            {expired.length} expired
          </span>
        </div>

        <select
          value={editingOfferId}
          onChange={(e) => {
            const id = e.target.value;
            setEditingOfferId(id);
            const meta = schedules[id];
            setPublishAt(meta?.publishAt || '');
            setAlertDays(meta?.alertDaysBefore ?? 5);
            setAutoPause(meta?.autoPauseExpired ?? true);
          }}
          className="rounded border border-light-outline-variant bg-light-surface px-3 py-1.5 font-body text-body-sm text-light-on-surface"
        >
          <option value="">Configure offer schedule...</option>
          {offers.map((o) => (
            <option key={o.id} value={o.id}>
              {o.title} ({getOfferScheduleStatus(o.validUntilDate, schedules[o.id]).label})
            </option>
          ))}
        </select>
      </div>

      {editingOfferId && (
        <form
          onSubmit={handleSaveSchedule}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-3 border-t border-light-outline-variant items-end"
        >
          <label className="sm:col-span-4 flex flex-col gap-1 font-label text-label-sm text-light-on-surface-variant">
            Scheduled publish date
            <input
              type="date"
              value={publishAt}
              onChange={(e) => setPublishAt(e.target.value)}
              className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-body text-body-sm text-light-on-surface"
            />
          </label>
          <label className="sm:col-span-3 flex flex-col gap-1 font-label text-label-sm text-light-on-surface-variant">
            Alert days before expiry
            <input
              type="number"
              min={1}
              max={30}
              value={alertDays}
              onChange={(e) => setAlertDays(Math.max(1, Number(e.target.value) || 5))}
              className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-body text-body-sm text-light-on-surface"
            />
          </label>
          <label className="sm:col-span-3 flex items-center gap-2 pb-2 font-body text-body-sm text-light-on-surface cursor-pointer">
            <input
              type="checkbox"
              checked={autoPause}
              onChange={(e) => setAutoPause(e.target.checked)}
              className="w-4 h-4 accent-light-primary"
            />
            Flag on expiry
          </label>
          <div className="sm:col-span-2 flex gap-2">
            <button
              type="submit"
              className="flex-1 px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer"
            >
              Save
            </button>
          </div>
        </form>
      )}
    </section>
  );
};
