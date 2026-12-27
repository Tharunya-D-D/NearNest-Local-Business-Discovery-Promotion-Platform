import React, { useEffect, useState } from 'react';
import { api } from '../services/api';
import type { BusinessHealthScoreResult } from '../types';

interface BusinessHealthScoreWidgetProps {
  shopId: string;
}

export const BusinessHealthScoreWidget: React.FC<BusinessHealthScoreWidgetProps> = ({ shopId }) => {
  const [data, setData] = useState<BusinessHealthScoreResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!shopId) {
        setData(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await api.getVendorHealthScore(shopId);
        if (active) setData(res.healthScore);
      } catch (err: any) {
        if (active) setError(err?.message || 'Unable to compute NearNest Business Health Score');
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, [shopId]);

  if (loading) {
    return (
      <section className="bg-light-surface border border-light-outline-variant rounded-md p-6">
        <p className="font-body text-body-sm text-light-on-surface-variant">
          Calculating NearNest Business Health Score...
        </p>
      </section>
    );
  }

  if (error || !data) {
    return error ? (
      <section className="bg-light-surface border border-light-outline-variant rounded-md p-5 font-body text-body-sm text-light-error">
        {error}
      </section>
    ) : null;
  }

  const tierTone =
    data.tierLabel === 'Strong Profile'
      ? 'text-light-secondary'
      : data.tierLabel === 'Growing Profile'
      ? 'text-light-primary'
      : 'text-light-error';

  return (
    <section className="bg-light-surface border border-light-outline-variant rounded-md p-6 flex flex-col gap-5">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-light-outline-variant pb-4">
        <div>
          <p className="font-label text-label-sm text-light-secondary">
            NearNest Business Health Score
          </p>
          <div className="flex flex-wrap items-baseline gap-3 mt-1">
            <span className="font-headline text-display-sm text-light-on-surface tabular-nums">
              {data.totalScore} / {data.maxScore}
            </span>
            <span className={`font-title text-title-md ${tierTone}`}>
              {data.tierLabel}
            </span>
            <span className="font-body text-body-sm text-light-on-surface-variant tabular-nums">
              · Profile {data.completionPercent}% complete
            </span>
          </div>
        </div>

        <div className="flex flex-col md:items-end gap-1 font-body text-body-sm tabular-nums">
          <span className="text-light-on-surface">
            7-day activity: <strong>{data.activityTrend.last7DaysEvents}</strong> events
            <span className="text-light-on-surface-variant">
              {' '}
              (prev 7d: {data.activityTrend.previous7DaysEvents}
              {data.activityTrend.deltaPercent !== null
                ? ` · ${data.activityTrend.deltaPercent >= 0 ? '+' : ''}${data.activityTrend.deltaPercent}%`
                : ''}
              )
            </span>
          </span>
          <span className="text-light-on-surface-variant">
            Last updated {new Date(data.activityTrend.lastUpdatedAt).toLocaleDateString()}
          </span>
        </div>
      </div>

      {/* 6 Pillar Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {data.breakdown.map((pillar) => {
          const pct = pillar.maxScore > 0 ? Math.round((pillar.score / pillar.maxScore) * 100) : 0;
          return (
            <div
              key={pillar.key}
              className="p-3.5 rounded border border-light-outline-variant bg-light-surface-container-low flex flex-col gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-title text-title-sm text-light-on-surface">
                  {pillar.label}
                </span>
                <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                  {pillar.score}/{pillar.maxScore}
                </span>
              </div>
              <div className="h-1.5 w-full rounded bg-light-surface border border-light-outline-variant overflow-hidden">
                <div
                  className="h-full bg-light-primary transition-all"
                  style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
                />
              </div>
              <p className="font-body text-body-sm text-light-on-surface-variant">
                {pillar.summary}
              </p>
            </div>
          );
        })}
      </div>

      {/* Missing Info & Actionable Improvement Tips */}
      {(data.missingInfo.length > 0 || data.improvementTips.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-light-outline-variant">
          {data.missingInfo.length > 0 && (
            <div>
              <h3 className="font-title text-title-sm text-light-on-surface mb-1.5">
                Missing profile information
              </h3>
              <ul className="list-disc pl-5 space-y-1 font-body text-body-sm text-light-on-surface-variant">
                {data.missingInfo.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          )}
          {data.improvementTips.length > 0 && (
            <div>
              <h3 className="font-title text-title-sm text-light-on-surface mb-1.5">
                Recommended next steps
              </h3>
              <ul className="list-disc pl-5 space-y-1 font-body text-body-sm text-light-on-surface-variant">
                {data.improvementTips.map((tip) => (
                  <li key={tip}>{tip}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <p className="font-body text-body-sm text-light-outline">
        {data.disclaimer}
      </p>
    </section>
  );
};
