import React, { useCallback, useEffect, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../services/api';

// ---------- 1. Platform Growth & Category Distribution Charts ----------

export const AdminDirectoryInsightsCharts: React.FC<{ onOpenBulkTools?: () => void }> = ({
  onOpenBulkTools,
}) => {
  const [insights, setInsights] = useState<{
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
  } | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);
    api
      .adminGetDirectoryInsights()
      .then((res) => {
        if (active) setInsights(res);
      })
      .catch(() => {
        if (active) setInsights(null);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  if (loading && !insights) {
    return (
      <div className="bg-light-surface border border-light-outline-variant rounded-md p-6 h-64 animate-pulse" />
    );
  }
  if (!insights) return null;

  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Directory Growth &amp; Category Insights
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            {insights.totalShops} total shops · {insights.coreCategoryCount} core categories ·{' '}
            <strong className="text-light-primary">{insights.otherGroupedCount}</strong> currently grouped under Other.
          </p>
        </div>
        {onOpenBulkTools && (
          <button
            type="button"
            onClick={onOpenBulkTools}
            className="px-3.5 py-2 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer whitespace-nowrap"
          >
            Recategorize Other ({insights.otherGroupedCount})
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low">
          <h3 className="font-title text-title-sm text-light-on-surface mb-3">
            Category Distribution
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={insights.categoryDistribution} margin={{ bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.2)" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10 }}
                  angle={-25}
                  textAnchor="end"
                  interval={0}
                />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
                <Tooltip />
                <Bar dataKey="count" name="Shops" radius={[4, 4, 0, 0]}>
                  {insights.categoryDistribution.map((entry) => (
                    <Cell
                      key={entry.id}
                      fill={entry.isOther ? '#d97706' : '#0f766e'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="border border-light-outline-variant rounded-md p-4 bg-light-surface-container-low">
          <h3 className="font-title text-title-sm text-light-on-surface mb-3">
            Listing Growth &amp; Completeness
          </h3>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={insights.growthByMonth}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(128,128,128,0.2)" />
                <XAxis dataKey="month" tick={{ fontSize: 11 }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11 }} width={28} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="cumulative"
                  name="Total Shops"
                  stroke="#2563eb"
                  fill="#2563eb"
                  fillOpacity={0.2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {insights.otherBreakdown.length > 0 && (
        <div className="pt-3 border-t border-light-outline-variant flex flex-wrap items-center gap-2">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Inside Other:
          </span>
          {insights.otherBreakdown.map((item) => (
            <span
              key={item.rawCategory}
              className="px-2.5 py-1 rounded bg-light-surface-container border border-light-outline-variant font-label text-label-sm text-light-on-surface tabular-nums"
            >
              {item.rawCategory}: {item.count}
              {item.suggestion ? ` → ${item.suggestion.categoryName}` : ''}
            </span>
          ))}
        </div>
      )}
    </section>
  );
};

// ---------- 2. Bulk Recategorize & Quick Moderation Panel for Other Shops ----------

export const AdminBulkRecategorizePanel: React.FC<{ onDataChanged?: () => void }> = ({
  onDataChanged,
}) => {
  const [summary, setSummary] = useState<{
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
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [targetCategoryId, setTargetCategoryId] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ msg: string; error?: boolean } | null>(null);

  const loadSummary = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.adminGetOtherCategorySummary();
      setSummary(res);
      setTargetCategoryId((prev) => prev || res.coreCategories[0]?.id || '');
    } catch (err: any) {
      setNotice({ msg: err?.message || 'Unable to load Other category summary', error: true });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadSummary();
  }, [loadSummary]);

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const runBulkAction = async (
    action: 'recategorize' | 'approve' | 'flag' | 'feature' | 'unfeature',
    overrideIds?: string[],
    overrideCategoryId?: string
  ) => {
    const ids = overrideIds || selectedIds;
    if (ids.length === 0) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await api.adminBulkBusinessAction({
        ids,
        action,
        targetCategoryId: action === 'recategorize' ? overrideCategoryId || targetCategoryId : undefined,
        reviewedConfirmed: true,
      });
      setNotice({
        msg: `Applied "${action}" to ${res.updatedCount} shop(s)${
          res.categoryName ? ` → ${res.categoryName}` : ''
        }.`,
      });
      setSelectedIds([]);
      await loadSummary();
      onDataChanged?.();
    } catch (err: any) {
      setNotice({ msg: err?.message || 'Bulk action failed', error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-headline text-headline-sm text-light-on-surface">
            Bulk Recategorize &amp; Moderation (Other Shops)
          </h2>
          <p className="font-body text-body-sm text-light-on-surface-variant">
            Review shops currently grouped under Other and explicitly move, approve, flag, or feature selected listings. Nothing changes until you click an action.
          </p>
        </div>
        <button
          type="button"
          onClick={loadSummary}
          disabled={loading}
          className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface cursor-pointer"
        >
          Refresh
        </button>
      </div>

      {notice && (
        <div
          className={`px-4 py-2.5 rounded font-label text-label-sm ${
            notice.error
              ? 'bg-light-error-container text-light-on-error-container'
              : 'bg-success-container text-on-success-container'
          }`}
        >
          {notice.msg}
        </div>
      )}

      {/* Bulk action bar */}
      {selectedIds.length > 0 && summary && (
        <div className="p-3 rounded border border-light-primary bg-light-surface-container-low flex flex-wrap items-center gap-2">
          <span className="font-title text-title-sm text-light-on-surface mr-1 tabular-nums">
            {selectedIds.length} selected
          </span>
          <select
            value={targetCategoryId}
            onChange={(e) => setTargetCategoryId(e.target.value)}
            className="rounded border border-light-outline-variant bg-light-surface px-2.5 py-1.5 font-body text-body-sm text-light-on-surface"
          >
            {summary.coreCategories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy || !targetCategoryId}
            onClick={() => runBulkAction('recategorize')}
            className="px-3 py-1.5 rounded bg-light-primary text-light-on-primary font-label text-label-sm cursor-pointer disabled:opacity-50"
          >
            Move Category
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => runBulkAction('approve')}
            className="px-3 py-1.5 rounded bg-light-secondary text-light-on-secondary font-label text-label-sm cursor-pointer disabled:opacity-50"
          >
            Approve
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => runBulkAction('flag')}
            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface cursor-pointer disabled:opacity-50"
          >
            Flag
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => runBulkAction('feature')}
            className="px-3 py-1.5 rounded border border-light-outline-variant font-label text-label-sm text-light-on-surface cursor-pointer disabled:opacity-50"
          >
            Feature
          </button>
        </div>
      )}

      {loading && !summary ? (
        <div className="h-32 bg-light-surface-container rounded animate-pulse" />
      ) : !summary || summary.groups.length === 0 ? (
        <div className="p-6 text-center border border-dashed border-light-outline-variant rounded-md">
          <p className="font-body text-body-md text-light-on-surface-variant">
            Every shop is mapped to one of the 9 core categories!
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {summary.groups.map((group) => {
            const groupIds = group.shops.map((s) => s.id);
            const allSelected = groupIds.every((id) => selectedIds.includes(id));
            return (
              <div
                key={group.rawCategory}
                className="border border-light-outline-variant rounded-md overflow-hidden"
              >
                <div className="px-4 py-3 bg-light-surface-container-low flex flex-wrap items-center justify-between gap-2 border-b border-light-outline-variant">
                  <label className="flex items-center gap-2.5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={() => {
                        setSelectedIds((prev) =>
                          allSelected
                            ? prev.filter((id) => !groupIds.includes(id))
                            : [...new Set([...prev, ...groupIds])]
                        );
                      }}
                      className="w-4 h-4 accent-light-primary"
                    />
                    <span className="font-title text-title-sm text-light-on-surface">
                      {group.rawCategory}
                    </span>
                    <span className="font-label text-label-sm text-light-on-surface-variant tabular-nums">
                      ({group.shops.length} shop{group.shops.length === 1 ? '' : 's'})
                    </span>
                  </label>
                  {group.suggestion && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        runBulkAction(
                          'recategorize',
                          groupIds,
                          group.suggestion!.categoryId
                        )
                      }
                      className="px-3 py-1 rounded bg-light-primary/10 text-light-primary border border-light-primary/30 font-label text-label-sm hover:bg-light-primary hover:text-light-on-primary transition-colors cursor-pointer"
                    >
                      Apply suggestion: {group.suggestion.categoryName}
                    </button>
                  )}
                </div>
                <ul className="divide-y divide-light-outline-variant">
                  {group.shops.map((shop) => (
                    <li
                      key={shop.id}
                      className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-2"
                    >
                      <label className="flex items-center gap-2.5 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(shop.id)}
                          onChange={() => toggleId(shop.id)}
                          className="w-4 h-4 accent-light-primary shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="font-title text-title-sm text-light-on-surface truncate">
                            {shop.name}
                          </p>
                          <p className="font-body text-body-sm text-light-on-surface-variant truncate tabular-nums">
                            {[shop.area, shop.city, shop.dataSource, `${shop.profileCompletion}% complete`]
                              .filter(Boolean)
                              .join(' · ')}
                          </p>
                        </div>
                      </label>
                      <div className="flex items-center gap-2">
                        {shop.featured && (
                          <span className="px-2 py-0.5 rounded bg-light-secondary-container text-light-on-surface font-label text-label-sm">
                            Featured
                          </span>
                        )}
                        <span className="px-2 py-0.5 rounded bg-light-surface-container font-label text-label-sm text-light-on-surface-variant">
                          {shop.status}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
