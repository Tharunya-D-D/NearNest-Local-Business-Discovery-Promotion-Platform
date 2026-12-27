import React, { useEffect, useState } from 'react';
import { BusinessHealthScoreWidget } from '../components/BusinessHealthScoreWidget';
import { VendorChartsPanel } from '../components/VendorGrowthWidgets';
import { VendorSidebarLayout } from '../components/VendorSidebarLayout';
import { useApp } from '../context/AppContext';
import { useVendor } from '../context/VendorContext';
import { api } from '../services/api';
import type {
  LocalPulseAnalyticsResponse,
  PromotionalPost,
  PromotionalPostType,
} from '../types';
import { downloadCsvFile } from '../utils/discovery';

interface PromoAnalyticsData {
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
}

export const VendorAnalyticsPage: React.FC = () => {
  const { navigate } = useApp();
  const { activeShop, vendorEnquiries } = useVendor();

  const [promoAnalytics, setPromoAnalytics] = useState<PromoAnalyticsData | null>(null);
  const [pulseData, setPulseData] = useState<LocalPulseAnalyticsResponse | null>(null);
  const [trendGranularity, setTrendGranularity] = useState<'weekly' | 'monthly'>('weekly');
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [pulseError, setPulseError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function loadAllAnalytics() {
      if (!activeShop?.id) {
        setPromoAnalytics(null);
        setPulseData(null);
        return;
      }
      setLoadingAnalytics(true);
      setPulseError(null);
      try {
        const [promoRes, pulseRes] = await Promise.all([
          api.getVendorPromotionAnalytics(activeShop.id).catch(() => null),
          api.getVendorLocalPulseAnalytics(activeShop.id).catch((err: any) => {
            if (active) {
              setPulseError(err?.message || 'Unable to load Local Pulse intelligence');
            }
            return null;
          }),
        ]);
        if (active) {
          setPromoAnalytics(promoRes);
          setPulseData(pulseRes);
        }
      } finally {
        if (active) setLoadingAnalytics(false);
      }
    }
    loadAllAnalytics();
    return () => {
      active = false;
    };
  }, [activeShop?.id]);

  const shopEnquiries = activeShop
    ? vendorEnquiries.filter((e) => e.shopId === activeShop.id)
    : [];
  const repliedCount = shopEnquiries.filter(
    (e) => e.status === 'Responded' || e.status === 'Closed' || (e.status as string) === 'Replied'
  ).length;
  const pendingCount = shopEnquiries.filter(
    (e) => e.status === 'New' || e.status === 'Pending'
  ).length;
  const activeOffersCount = activeShop
    ? activeShop.offers.filter((o) => o.status === 'Active').length
    : 0;
  const inStockProductsCount = activeShop
    ? activeShop.products.filter((p) => p.availability === 'In stock').length
    : 0;

  const activeTrends =
    trendGranularity === 'weekly'
      ? pulseData?.weeklyTrends || []
      : pulseData?.monthlyTrends || [];

  const maxTrendActivity = Math.max(
    1,
    ...activeTrends.map(
      (pt) => pt.businessViews + pt.productViews + pt.promotionClicks + pt.enquiries + pt.searches
    )
  );

  const handleExportReport = () => {
    if (!activeShop) return;
    const today = new Date().toISOString().slice(0, 10);
    const slug = activeShop.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40) || 'shop';
    const rows: unknown[][] = [
      ['NearNest Vendor Performance Report'],
      ['Shop Name', activeShop.name],
      ['Category', activeShop.categoryName],
      ['Verification Status', activeShop.ownershipStatus],
      ['Listing Status', activeShop.status],
      ['Export Date', today],
      [],
      ['SUMMARY KPIs', 'Value'],
      ['Total Products & Services', activeShop.products.length],
      ['In-Stock Products', inStockProductsCount],
      ['Active Offers', activeOffersCount],
      ['Total Offers', activeShop.offers.length],
      ['Total Enquiries', shopEnquiries.length],
      ['Pending Enquiries', pendingCount],
      ['Replied / Closed Enquiries', repliedCount],
      ['Profile Views', pulseData?.summary.businessViews ?? 0],
      ['Product Views', pulseData?.summary.productViews ?? 0],
      ['Promotion Views', pulseData?.summary.promotionViews ?? 0],
      ['Promotion Clicks', pulseData?.summary.promotionClicks ?? 0],
      ['Saved Favourites', pulseData?.summary.favoritesCount ?? 0],
      ['Local Search Demand', pulseData?.summary.localSearchDemand ?? 0],
      [],
      ['ACTIVITY TRENDS (' + trendGranularity.toUpperCase() + ')'],
      ['Period', 'Shop Views', 'Product Views', 'Promo Clicks', 'Enquiries', 'Searches'],
      ...activeTrends.map((pt) => [
        pt.label,
        pt.businessViews,
        pt.productViews,
        pt.promotionClicks,
        pt.enquiries,
        pt.searches,
      ]),
    ];

    if (promoAnalytics?.posts?.length) {
      rows.push([], ['PROMOTION POSTS'], ['Title', 'Type', 'Status', 'Views', 'Clicks']);
      for (const p of promoAnalytics.posts) {
        rows.push([p.productName, p.postType, p.status, p.viewsCount ?? 0, p.clicksCount ?? 0]);
      }
    }

    if (shopEnquiries.length > 0) {
      rows.push([], ['RECENT ENQUIRIES'], ['Date', 'Customer', 'Topic', 'Product', 'Status']);
      for (const enq of shopEnquiries.slice(0, 50)) {
        rows.push([
          new Date(enq.createdAt).toLocaleDateString(),
          enq.customerName,
          enq.topic,
          enq.productName || '',
          enq.status,
        ]);
      }
    }

    downloadCsvFile(`${slug}-performance-report-${today}.csv`, rows);
  };

  return (
    <VendorSidebarLayout
      activeSection="vendor-analytics"
      headerTitle="NearNest Local Pulse & analytics"
      headerRight={
        <div className="flex flex-wrap items-center gap-2">
          {activeShop && (
            <button
              type="button"
              onClick={handleExportReport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-on-surface hover:border-light-primary hover:text-light-primary cursor-pointer whitespace-nowrap"
            >
              <span className="material-symbols-outlined text-title-sm" aria-hidden="true">
                download
              </span>
              <span>Export CSV</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => navigate('vendor-promotions')}
            className="px-3.5 py-2 rounded border border-light-outline-variant bg-light-surface font-label text-label-md text-light-primary hover:bg-light-surface-container-low cursor-pointer whitespace-nowrap"
          >
            Open Promotion Studio
          </button>
        </div>
      }
    >
      {activeShop && (
        <main className="flex-1 p-6 max-w-6xl w-full mx-auto flex flex-col gap-6">
          {/* Core Shop KPIs */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-5">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Products &amp; services
              </p>
              <p className="font-headline text-headline-lg text-light-primary tabular-nums mt-1">
                {activeShop.products.length}
              </p>
              <p className="font-label text-label-sm text-light-secondary mt-1 tabular-nums">
                {inStockProductsCount} in stock
              </p>
            </div>
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-5">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Total customer enquiries
              </p>
              <p className="font-headline text-headline-lg text-light-on-surface tabular-nums mt-1">
                {shopEnquiries.length}
              </p>
              <p className="font-label text-label-sm text-light-secondary mt-1 tabular-nums">
                {pendingCount} pending · {repliedCount} replied
              </p>
            </div>
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-5">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Active coupons &amp; offers
              </p>
              <p className="font-headline text-headline-lg text-light-on-surface tabular-nums mt-1">
                {activeOffersCount}
              </p>
              <p className="font-label text-label-sm text-light-on-surface-variant mt-1 tabular-nums">
                {activeShop.offers.length} total offers
              </p>
            </div>
            <div className="bg-light-surface border border-light-outline-variant rounded-md p-5">
              <p className="font-body text-body-sm text-light-on-surface-variant">
                Verification &amp; listing status
              </p>
              <p className="font-headline text-headline-sm text-light-secondary mt-1">
                {activeShop.ownershipStatus}
              </p>
              <p className="font-label text-label-sm text-light-on-surface-variant mt-1 capitalize">
                Listing: {activeShop.status} · {activeShop.images.length} photos
              </p>
            </div>
          </div>

          <VendorChartsPanel shopId={activeShop.id} />

          <BusinessHealthScoreWidget shopId={activeShop.id} />

          {/* NearNest Local Pulse Intelligence */}
          <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  NearNest Local Pulse
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Real customer discovery signals recorded across storefront views, catalog taps,
                  promotions, searches, and enquiries.
                </p>
              </div>
              <div className="inline-flex rounded border border-light-outline-variant bg-light-surface-container-low p-0.5">
                <button
                  type="button"
                  onClick={() => setTrendGranularity('weekly')}
                  className={`px-3 py-1.5 rounded font-label text-label-sm cursor-pointer transition-colors ${
                    trendGranularity === 'weekly'
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Weekly (7 days)
                </button>
                <button
                  type="button"
                  onClick={() => setTrendGranularity('monthly')}
                  className={`px-3 py-1.5 rounded font-label text-label-sm cursor-pointer transition-colors ${
                    trendGranularity === 'monthly'
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Monthly (4 months)
                </button>
              </div>
            </div>

            {loadingAnalytics && !pulseData ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                Loading Local Pulse platform intelligence...
              </p>
            ) : pulseError ? (
              <div className="p-4 rounded border border-light-outline-variant bg-light-error-container text-light-on-error-container font-body text-body-sm">
                {pulseError}
              </div>
            ) : !pulseData ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                Local Pulse analytics will populate as shoppers interact with your storefront.
              </p>
            ) : (
              <>
                {/* 6 Pulse Summary Metrics */}
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
                  <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Profile views
                    </p>
                    <p className="font-headline text-headline-md text-light-primary tabular-nums mt-1">
                      {pulseData.summary.businessViews.toLocaleString()}
                    </p>
                  </div>
                  <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Product views
                    </p>
                    <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-1">
                      {pulseData.summary.productViews.toLocaleString()}
                    </p>
                  </div>
                  <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Promo clicks
                    </p>
                    <p className="font-headline text-headline-md text-light-secondary tabular-nums mt-1">
                      {pulseData.summary.promotionClicks.toLocaleString()}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {pulseData.summary.promotionViews.toLocaleString()} views
                    </p>
                  </div>
                  <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Enquiries
                    </p>
                    <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-1">
                      {pulseData.summary.enquiriesTotal.toLocaleString()}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
                      {pulseData.summary.enquiriesPending} pending
                    </p>
                  </div>
                  <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Saved favourites
                    </p>
                    <p className="font-headline text-headline-md text-light-secondary tabular-nums mt-1">
                      {pulseData.summary.favoritesCount.toLocaleString()}
                    </p>
                  </div>
                  <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Local searches
                    </p>
                    <p className="font-headline text-headline-md text-light-primary tabular-nums mt-1">
                      {pulseData.summary.localSearchDemand.toLocaleString()}
                    </p>
                  </div>
                </div>

                {/* Activity Trend Bars + Breakdown Table */}
                <div className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="font-title text-title-sm text-light-on-surface">
                      {trendGranularity === 'weekly'
                        ? '7-day discovery & enquiry activity'
                        : '4-month discovery & enquiry trend'}
                    </h3>
                    <span className="font-body text-body-sm text-light-on-surface-variant">
                      Enquiries indicate buyer interest, not confirmed sales
                    </span>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead className="border-b border-light-outline-variant">
                        <tr className="font-label text-label-sm text-light-on-surface-variant">
                          <th className="py-2 pr-3">Period</th>
                          <th className="py-2 px-3 w-40">Activity volume</th>
                          <th className="py-2 px-2 text-right">Shop views</th>
                          <th className="py-2 px-2 text-right">Product views</th>
                          <th className="py-2 px-2 text-right">Promo clicks</th>
                          <th className="py-2 px-2 text-right">Enquiries</th>
                          <th className="py-2 pl-2 text-right">Searches</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant font-body text-body-sm">
                        {activeTrends.map((pt) => {
                          const total =
                            pt.businessViews +
                            pt.productViews +
                            pt.promotionClicks +
                            pt.enquiries +
                            pt.searches;
                          const widthPct = Math.round((total / maxTrendActivity) * 100);
                          return (
                            <tr key={pt.periodKey}>
                              <td className="py-2 pr-3 font-medium text-light-on-surface whitespace-nowrap">
                                {pt.label}
                              </td>
                              <td className="py-2 px-3">
                                <div className="h-2 w-full rounded bg-light-surface border border-light-outline-variant overflow-hidden">
                                  <div
                                    className="h-full bg-light-primary transition-all"
                                    style={{ width: `${widthPct}%` }}
                                  />
                                </div>
                              </td>
                              <td className="py-2 px-2 text-right tabular-nums">
                                {pt.businessViews}
                              </td>
                              <td className="py-2 px-2 text-right tabular-nums">
                                {pt.productViews}
                              </td>
                              <td className="py-2 px-2 text-right tabular-nums">
                                {pt.promotionClicks}
                              </td>
                              <td className="py-2 px-2 text-right tabular-nums font-medium text-light-secondary">
                                {pt.enquiries}
                              </td>
                              <td className="py-2 pl-2 text-right tabular-nums">{pt.searches}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Category Interest, Locality Demand & Top Search Terms */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                  {/* Category-wise Interest */}
                  <div className="border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
                    <div>
                      <h3 className="font-title text-title-sm text-light-on-surface">
                        Category-wise interest
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Share of recorded discovery events by category
                      </p>
                    </div>
                    {pulseData.categoryInterest.length === 0 ? (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        No category discovery signals recorded yet.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {pulseData.categoryInterest.map((cat) => (
                          <div key={cat.categoryName} className="flex flex-col gap-1">
                            <div className="flex items-center justify-between font-body text-body-sm">
                              <span className="text-light-on-surface truncate">
                                {cat.categoryName}
                              </span>
                              <span className="tabular-nums text-light-on-surface-variant shrink-0 ml-2">
                                {cat.count} ({cat.sharePercent}%)
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded bg-light-surface-container-low overflow-hidden">
                              <div
                                className="h-full bg-light-secondary"
                                style={{ width: `${Math.min(100, cat.sharePercent)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Locality-wise Demand */}
                  <div className="border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
                    <div>
                      <h3 className="font-title text-title-sm text-light-on-surface">
                        Locality-wise demand
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        Aggregated city &amp; area interest (individual shopper locations are never
                        tracked)
                      </p>
                    </div>
                    {pulseData.localityDemand.length === 0 ? (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        No city or locality demand events recorded yet.
                      </p>
                    ) : (
                      <div className="flex flex-col gap-2.5">
                        {pulseData.localityDemand.map((loc, idx) => (
                          <div
                            key={`${loc.city}-${loc.locality}-${idx}`}
                            className="flex flex-col gap-1"
                          >
                            <div className="flex items-center justify-between font-body text-body-sm">
                              <span className="text-light-on-surface truncate">
                                {loc.locality}
                                {loc.city && loc.city !== loc.locality ? `, ${loc.city}` : ''}
                              </span>
                              <span className="tabular-nums text-light-on-surface-variant shrink-0 ml-2">
                                {loc.count} ({loc.sharePercent}%)
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded bg-light-surface-container-low overflow-hidden">
                              <div
                                className="h-full bg-light-primary"
                                style={{ width: `${Math.min(100, loc.sharePercent)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Top Local Search Queries */}
                  <div className="border border-light-outline-variant rounded-md p-4 flex flex-col gap-3">
                    <div>
                      <h3 className="font-title text-title-sm text-light-on-surface">
                        Top local search keywords
                      </h3>
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        What shoppers searched for near your city or category
                      </p>
                    </div>
                    {pulseData.topSearchQueries.length === 0 ? (
                      <p className="font-body text-body-sm text-light-on-surface-variant">
                        No keyword searches recorded yet.
                      </p>
                    ) : (
                      <ul className="divide-y divide-light-outline-variant">
                        {pulseData.topSearchQueries.map((sq) => (
                          <li
                            key={sq.query}
                            className="py-2 flex items-center justify-between gap-2 font-body text-body-sm"
                          >
                            <span className="text-light-on-surface truncate">{sq.query}</span>
                            <span className="tabular-nums font-label text-label-sm text-light-primary shrink-0">
                              {sq.count} {sq.count === 1 ? 'search' : 'searches'}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </>
            )}
          </section>

          {/* Smart Vendor Growth Suggestions */}
          {pulseData && (
            <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-headline text-headline-sm text-light-on-surface">
                    Smart Vendor Growth Suggestions
                  </h2>
                  <p className="font-body text-body-sm text-light-on-surface-variant">
                    Actionable, rule-based recommendations derived strictly from your shop&apos;s
                    live views, search demand, catalog, and enquiry responsiveness.
                  </p>
                </div>
              </div>

              {pulseData.suggestions.length === 0 ? (
                <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low font-body text-body-sm text-light-on-surface-variant">
                  Your storefront profile, catalog, and enquiry inbox look well balanced right now.
                  Keep publishing seasonal offers and replying promptly to incoming customer
                  questions.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {pulseData.suggestions.map((sug) => {
                    const severityLabel =
                      sug.severity === 'high'
                        ? 'Priority action'
                        : sug.severity === 'medium'
                        ? 'Recommended'
                        : 'Growth insight';
                    const severityColor =
                      sug.severity === 'high'
                        ? 'text-light-error'
                        : sug.severity === 'medium'
                        ? 'text-light-primary'
                        : 'text-light-secondary';
                    return (
                      <article
                        key={sug.id}
                        className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low flex flex-col justify-between gap-3"
                      >
                        <div>
                          <div className="flex flex-wrap items-center justify-between gap-2 font-label text-label-sm mb-1.5">
                            <span className={severityColor}>
                              {severityLabel} · {sug.category}
                            </span>
                            <span className="text-light-on-surface-variant tabular-nums">
                              {sug.metricLabel}
                            </span>
                          </div>
                          <h3 className="font-title text-title-md text-light-on-surface">
                            {sug.title}
                          </h3>
                          <p className="font-body text-body-sm text-light-on-surface-variant mt-1">
                            {sug.description}
                          </p>
                        </div>
                        <div className="pt-2 border-t border-light-outline-variant flex items-center justify-end">
                          <button
                            type="button"
                            onClick={() => navigate(sug.actionRoute)}
                            className="px-3.5 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm hover:bg-light-primary-container cursor-pointer whitespace-nowrap"
                          >
                            {sug.actionLabel}
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* Promotion Studio Performance Analytics */}
          <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Promotion performance analytics
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Real storefront impressions, engagement clicks, and conversion rate across your
                  promotional campaigns.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('vendor-promotions')}
                className="font-label text-label-md text-light-primary hover:underline cursor-pointer"
              >
                Manage campaigns
              </button>
            </div>

            {loadingAnalytics && !promoAnalytics ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                Loading promotion performance metrics...
              </p>
            ) : !promoAnalytics ? (
              <p className="font-body text-body-md text-light-on-surface-variant">
                Promotion performance metrics will appear once campaigns are created.
              </p>
            ) : (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Published / Total Posts
                    </p>
                    <p className="font-headline text-headline-md text-light-primary tabular-nums mt-1">
                      {promoAnalytics.summary.publishedPosts} / {promoAnalytics.summary.totalPosts}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5 tabular-nums">
                      {promoAnalytics.summary.pendingPosts} pending · {promoAnalytics.summary.draftPosts} draft
                    </p>
                  </div>

                  <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Promotion Views
                    </p>
                    <p className="font-headline text-headline-md text-light-on-surface tabular-nums mt-1">
                      {promoAnalytics.summary.totalViews.toLocaleString()}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                      Storefront impressions
                    </p>
                  </div>

                  <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Promotion Clicks
                    </p>
                    <p className="font-headline text-headline-md text-light-secondary tabular-nums mt-1">
                      {promoAnalytics.summary.totalClicks.toLocaleString()}
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5">
                      Promo code &amp; enquiry taps
                    </p>
                  </div>

                  <div className="p-4 rounded border border-light-outline-variant bg-light-surface-container-low">
                    <p className="font-body text-body-sm text-light-on-surface-variant">
                      Click-Through Rate (CTR)
                    </p>
                    <p className="font-headline text-headline-md text-light-primary tabular-nums mt-1">
                      {promoAnalytics.summary.ctrPercent.toFixed(1)}%
                    </p>
                    <p className="font-body text-body-sm text-light-on-surface-variant mt-0.5 tabular-nums">
                      {promoAnalytics.summary.expiredPosts} expired · {promoAnalytics.summary.rejectedPosts} rejected
                    </p>
                  </div>
                </div>

                {/* Breakdown by Campaign Type */}
                <div className="overflow-x-auto border border-light-outline-variant rounded">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                      <tr>
                        <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                          Promotion Format
                        </th>
                        <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                          Posts
                        </th>
                        <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                          Views
                        </th>
                        <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                          Clicks
                        </th>
                        <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                          CTR
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-light-outline-variant font-body text-body-sm">
                      {promoAnalytics.byType.map((row) => {
                        const rowCtr =
                          row.views > 0 ? ((row.clicks / row.views) * 100).toFixed(1) : '0.0';
                        return (
                          <tr key={row.postType}>
                            <td className="px-4 py-2.5 font-medium text-light-on-surface">
                              {row.postType}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{row.count}</td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {row.views.toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {row.clicks.toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">{rowCtr}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Per-Post Metrics */}
                {promoAnalytics.posts.length > 0 && (
                  <div className="overflow-x-auto border border-light-outline-variant rounded">
                    <table className="w-full text-left border-collapse">
                      <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                        <tr>
                          <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                            Campaign / Product
                          </th>
                          <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                            Type
                          </th>
                          <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                            Status
                          </th>
                          <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant">
                            Expires
                          </th>
                          <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                            Views
                          </th>
                          <th className="px-4 py-2.5 font-label text-label-sm text-light-on-surface-variant text-right">
                            Clicks
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-light-outline-variant font-body text-body-sm">
                        {promoAnalytics.posts.map((post) => (
                          <tr key={post.id}>
                            <td className="px-4 py-2.5 font-medium text-light-on-surface">
                              {post.productName}
                            </td>
                            <td className="px-4 py-2.5 text-light-on-surface-variant">
                              {post.postType}
                            </td>
                            <td className="px-4 py-2.5 font-label text-label-sm">{post.status}</td>
                            <td className="px-4 py-2.5 text-light-on-surface-variant tabular-nums">
                              {post.expiresAt}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {post.viewsCount.toLocaleString()}
                            </td>
                            <td className="px-4 py-2.5 text-right tabular-nums">
                              {post.clicksCount.toLocaleString()}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </>
            )}
          </section>

          {/* Enquiry Breakdown */}
          <section className="bg-light-surface border border-light-outline-variant rounded-md p-6">
            <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
              <div>
                <h2 className="font-headline text-headline-sm text-light-on-surface">
                  Recent enquiry activity
                </h2>
                <p className="font-body text-body-sm text-light-on-surface-variant">
                  Live enquiries recorded in the database for {activeShop.name}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => navigate('vendor-enquiries')}
                className="font-label text-label-md text-light-primary hover:underline cursor-pointer"
              >
                Open inbox
              </button>
            </div>

            {shopEnquiries.length === 0 ? (
              <div className="border border-dashed border-light-outline-variant rounded-md p-8 text-center">
                <p className="font-body text-body-md text-light-on-surface-variant">
                  No customer enquiries have been recorded yet for this shop.
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">
                        Customer
                      </th>
                      <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">
                        Topic
                      </th>
                      <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">
                        Submitted
                      </th>
                      <th className="px-4 py-3 font-label text-label-md text-light-on-surface-variant">
                        Status
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {shopEnquiries.slice(0, 8).map((enq) => (
                      <tr key={enq.id}>
                        <td className="px-4 py-3 font-title text-title-sm text-light-on-surface">
                          {enq.customerName}
                        </td>
                        <td className="px-4 py-3 font-body text-body-md text-light-on-surface-variant">
                          {enq.topic}
                        </td>
                        <td className="px-4 py-3 font-body text-body-sm text-light-on-surface-variant tabular-nums">
                          {new Date(enq.createdAt).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-3 font-label text-label-sm">
                          <span
                            className={
                              enq.status === 'Responded' || enq.status === 'Closed'
                                ? 'text-light-secondary'
                                : 'text-light-primary'
                            }
                          >
                            {enq.status}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Listed Catalog Breakdown */}
          <section className="bg-light-surface border border-light-outline-variant rounded-md overflow-hidden">
            <div className="p-5 border-b border-light-outline-variant flex items-center justify-between gap-4">
              <h2 className="font-headline text-headline-sm text-light-on-surface">
                Catalog inventory summary
              </h2>
              <button
                type="button"
                onClick={() => navigate('vendor-products')}
                className="font-label text-label-md text-light-primary hover:underline cursor-pointer"
              >
                Manage products
              </button>
            </div>
            {activeShop.products.length === 0 ? (
              <div className="p-8 text-center font-body text-body-md text-light-on-surface-variant">
                No products or services have been added yet.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-light-surface-container-low border-b border-light-outline-variant">
                    <tr>
                      <th
                        scope="col"
                        className="px-5 py-3 font-label text-label-md text-light-on-surface-variant"
                      >
                        Product / Service
                      </th>
                      <th
                        scope="col"
                        className="px-5 py-3 font-label text-label-md text-light-on-surface-variant"
                      >
                        Category
                      </th>
                      <th
                        scope="col"
                        className="px-5 py-3 font-label text-label-md text-light-on-surface-variant"
                      >
                        Price
                      </th>
                      <th
                        scope="col"
                        className="px-5 py-3 font-label text-label-md text-light-on-surface-variant"
                      >
                        Availability
                      </th>
                      <th
                        scope="col"
                        className="px-5 py-3 font-label text-label-md text-light-on-surface-variant text-right"
                      >
                        Views
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-light-outline-variant">
                    {activeShop.products.map((item) => (
                      <tr key={item.id}>
                        <td className="px-5 py-3.5 font-title text-title-sm text-light-on-surface">
                          {item.name}
                        </td>
                        <td className="px-5 py-3.5 font-body text-body-md text-light-on-surface-variant">
                          {item.category}
                        </td>
                        <td className="px-5 py-3.5 font-body text-body-md tabular-nums">
                          {item.price}
                        </td>
                        <td className="px-5 py-3.5 font-label text-label-md text-light-secondary">
                          {item.availability}
                        </td>
                        <td className="px-5 py-3.5 font-body text-body-md tabular-nums text-right">
                          {(item.views || 0).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </main>
      )}
    </VendorSidebarLayout>
  );
};
