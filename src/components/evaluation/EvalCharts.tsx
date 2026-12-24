import { useState } from 'react';
import type {
  CategoryMetricSummary,
  ThresholdSweepPoint,
  TopKComparisonMetric,
} from '../../types/api';

interface TopKComparisonChartProps {
  metrics: TopKComparisonMetric[];
}

export function TopKComparisonChart({ metrics }: TopKComparisonChartProps) {
  const [hoveredK, setHoveredK] = useState<number | null>(null);
  const active = metrics.find((m) => m.top_k === hoveredK) ?? metrics.find((m) => m.top_k === 8) ?? metrics[0];

  const chartW = 460;
  const chartH = 210;
  const padL = 38;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;
  const groupWidth = innerW / Math.max(metrics.length, 1);
  const barW = Math.min(20, groupWidth * 0.22);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-indigo-600 dark:bg-indigo-400" aria-hidden="true" />
            Exact Doc+Page Hit
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-emerald-600 dark:bg-emerald-400" aria-hidden="true" />
            Cross-Doc Full Recall
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-xs bg-slate-400 dark:bg-slate-500" aria-hidden="true" />
            MRR × 100
          </span>
        </div>

        {active ? (
          <div className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
            Top-{active.top_k}: Cross-Doc {active.cross_doc_full_hits}/{active.cross_doc_count} ({(active.multi_doc_recall_rate * 100).toFixed(0)}%) · {active.avg_retrieval_ms.toFixed(1)} ms
          </div>
        ) : null}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartW} ${chartH}`}
          className="w-full min-w-[320px] max-h-[220px]"
          role="img"
          aria-label="Top-K retrieval comparison chart for K equals 3, 5, 8, and 10"
        >
          {[0, 25, 50, 75, 100].map((tick) => {
            const y = padT + innerH - (tick / 100) * innerH;
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={chartW - padR}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text
                  x={padL - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          {metrics.map((m, idx) => {
            const cx = padL + idx * groupWidth + groupWidth / 2;
            const exactPct = m.exact_doc_page_hit_rate * 100;
            const crossPct = m.multi_doc_recall_rate * 100;
            const mrrPct = m.mrr * 100;

            const exactH = (exactPct / 100) * innerH;
            const crossH = (crossPct / 100) * innerH;
            const mrrH = (mrrPct / 100) * innerH;

            const x1 = cx - barW * 1.5 - 3;
            const x2 = cx - barW * 0.5;
            const x3 = cx + barW * 0.5 + 3;
            const isSelected = active?.top_k === m.top_k;

            return (
              <g
                key={m.top_k}
                onMouseEnter={() => setHoveredK(m.top_k)}
                onFocus={() => setHoveredK(m.top_k)}
                tabIndex={0}
                className="cursor-pointer outline-none"
              >
                {isSelected ? (
                  <rect
                    x={cx - groupWidth * 0.44}
                    y={padT}
                    width={groupWidth * 0.88}
                    height={innerH}
                    rx={6}
                    className="fill-slate-100/70 dark:fill-slate-800/45"
                  />
                ) : null}

                <rect
                  x={x1}
                  y={padT + innerH - exactH}
                  width={barW}
                  height={Math.max(exactH, 2)}
                  rx={3}
                  className="fill-indigo-600 dark:fill-indigo-400"
                />
                <rect
                  x={x2}
                  y={padT + innerH - crossH}
                  width={barW}
                  height={Math.max(crossH, 2)}
                  rx={3}
                  className="fill-emerald-600 dark:fill-emerald-400"
                />
                <rect
                  x={x3}
                  y={padT + innerH - mrrH}
                  width={barW}
                  height={Math.max(mrrH, 2)}
                  rx={3}
                  className="fill-slate-400 dark:fill-slate-500"
                />

                <text
                  x={cx}
                  y={chartH - 12}
                  textAnchor="middle"
                  className={`text-[11px] font-mono ${
                    isSelected
                      ? 'fill-slate-900 dark:fill-slate-100 font-semibold'
                      : 'fill-slate-500 dark:fill-slate-400'
                  }`}
                >
                  Top-{m.top_k}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800 pt-3">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500 dark:text-slate-400">
            <tr>
              <th className="py-1.5 pr-3 font-medium">Setting</th>
              <th className="py-1.5 px-2 text-right font-medium">Exact Doc+Page</th>
              <th className="py-1.5 px-2 text-right font-medium">Cross-Doc Full</th>
              <th className="py-1.5 px-2 text-right font-medium">MRR</th>
              <th className="py-1.5 pl-2 text-right font-medium">Avg Search</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {metrics.map((m) => (
              <tr
                key={m.top_k}
                onMouseEnter={() => setHoveredK(m.top_k)}
                className={`transition-colors ${
                  m.top_k === 8
                    ? 'bg-emerald-50/50 dark:bg-emerald-950/20'
                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                }`}
              >
                <td className="py-2 pr-3 font-mono font-medium text-slate-900 dark:text-slate-100">
                  Top-{m.top_k}
                  {m.top_k === 8 ? (
                    <span className="ml-2 font-sans text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
                      Optimal Recall
                    </span>
                  ) : null}
                </td>
                <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {(m.exact_doc_page_hit_rate * 100).toFixed(1)}%
                </td>
                <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                  {m.cross_doc_full_hits}/{m.cross_doc_count} ({(m.multi_doc_recall_rate * 100).toFixed(0)}%)
                </td>
                <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {m.mrr.toFixed(3)}
                </td>
                <td className="py-2 pl-2 text-right font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {m.avg_retrieval_ms.toFixed(1)} ms
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface ThresholdSweepChartProps {
  points: ThresholdSweepPoint[];
  currentThreshold: number;
  recommendedThreshold: number;
}

export function ThresholdSweepChart({
  points,
  currentThreshold,
  recommendedThreshold,
}: ThresholdSweepChartProps) {
  const [selectedTh, setSelectedTh] = useState<number>(currentThreshold);
  const activePoint =
    points.find((p) => Math.abs(p.threshold - selectedTh) < 0.001) ??
    points.find((p) => Math.abs(p.threshold - currentThreshold) < 0.001) ??
    points[0];

  const chartW = 460;
  const chartH = 210;
  const padL = 38;
  const padR = 16;
  const padT = 18;
  const padB = 34;
  const innerW = chartW - padL - padR;
  const innerH = chartH - padT - padB;

  const getX = (idx: number) =>
    points.length <= 1 ? padL + innerW / 2 : padL + (idx / (points.length - 1)) * innerW;
  const getY = (val01: number) => padT + innerH - val01 * innerH;

  const buildPath = (accessor: (p: ThresholdSweepPoint) => number) =>
    points
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${getX(idx).toFixed(1)} ${getY(accessor(p)).toFixed(1)}`)
      .join(' ');

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600 dark:text-slate-300">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-indigo-600 dark:bg-indigo-400" aria-hidden="true" />
            TPR (Answerable Kept)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-emerald-600 dark:bg-emerald-400" aria-hidden="true" />
            TNR (OOS Blocked)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-amber-600 dark:bg-amber-400" aria-hidden="true" />
            F1 Score
          </span>
        </div>

        {activePoint ? (
          <div className="font-mono tabular-nums text-slate-700 dark:text-slate-200">
            th={activePoint.threshold.toFixed(2)}: F1 {activePoint.f1_score.toFixed(3)} · BalAcc{' '}
            {(activePoint.balanced_accuracy * 100).toFixed(1)}%
          </div>
        ) : null}
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${chartW} ${chartH}`}
          className="w-full min-w-[320px] max-h-[220px]"
          role="img"
          aria-label="Relevance threshold sweep from 0.30 to 0.50 comparing TPR, TNR, and F1 score"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((tick) => {
            const y = getY(tick);
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={chartW - padR}
                  y2={y}
                  className="stroke-slate-200 dark:stroke-slate-800"
                  strokeDasharray={tick === 0 ? undefined : '3 3'}
                />
                <text
                  x={padL - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-slate-400 dark:fill-slate-500 text-[10px] font-mono"
                >
                  {Math.round(tick * 100)}%
                </text>
              </g>
            );
          })}

          {/* Highlight configured 0.42 marker */}
          {points.map((p, idx) => {
            if (Math.abs(p.threshold - currentThreshold) > 0.001) return null;
            const x = getX(idx);
            return (
              <g key="configured-marker">
                <line
                  x1={x}
                  y1={padT}
                  x2={x}
                  y2={padT + innerH}
                  className="stroke-indigo-500/70 dark:stroke-indigo-400/70"
                  strokeDasharray="4 3"
                  strokeWidth={1.5}
                />
                <text
                  x={x}
                  y={padT - 5}
                  textAnchor="middle"
                  className="fill-indigo-600 dark:fill-indigo-400 text-[10px] font-mono font-semibold"
                >
                  {currentThreshold.toFixed(2)} (cfg)
                </text>
              </g>
            );
          })}

          <path
            d={buildPath((p) => p.true_positive_rate)}
            fill="none"
            strokeWidth={2.2}
            className="stroke-indigo-600 dark:stroke-indigo-400"
          />
          <path
            d={buildPath((p) => p.true_negative_rate)}
            fill="none"
            strokeWidth={2.2}
            className="stroke-emerald-600 dark:stroke-emerald-400"
          />
          <path
            d={buildPath((p) => p.f1_score)}
            fill="none"
            strokeWidth={2}
            strokeDasharray="4 2"
            className="stroke-amber-600 dark:stroke-amber-400"
          />

          {points.map((p, idx) => {
            const x = getX(idx);
            const isActive = Math.abs(p.threshold - selectedTh) < 0.001;
            return (
              <g
                key={p.threshold}
                onMouseEnter={() => setSelectedTh(p.threshold)}
                onClick={() => setSelectedTh(p.threshold)}
                tabIndex={0}
                className="cursor-pointer outline-none"
              >
                <rect
                  x={x - 16}
                  y={padT}
                  width={32}
                  height={innerH + 22}
                  fill="transparent"
                />
                <circle
                  cx={x}
                  cy={getY(p.true_positive_rate)}
                  r={isActive ? 4.5 : 3}
                  className="fill-indigo-600 dark:fill-indigo-400"
                />
                <circle
                  cx={x}
                  cy={getY(p.true_negative_rate)}
                  r={isActive ? 4.5 : 3}
                  className="fill-emerald-600 dark:fill-emerald-400"
                />
                <circle
                  cx={x}
                  cy={getY(p.f1_score)}
                  r={isActive ? 4 : 2.5}
                  className="fill-amber-600 dark:fill-amber-400"
                />
                <text
                  x={x}
                  y={chartH - 12}
                  textAnchor="middle"
                  className={`text-[10px] font-mono ${
                    isActive
                      ? 'fill-slate-900 dark:fill-slate-100 font-semibold'
                      : 'fill-slate-500 dark:fill-slate-400'
                  }`}
                >
                  {p.threshold.toFixed(2)}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="overflow-x-auto border-t border-slate-100 dark:border-slate-800 pt-3">
        <table className="w-full text-left text-xs">
          <thead className="text-slate-500 dark:text-slate-400">
            <tr>
              <th className="py-1.5 pr-2 font-medium">Threshold</th>
              <th className="py-1.5 px-2 text-right font-medium">TPR (FN)</th>
              <th className="py-1.5 px-2 text-right font-medium">TNR (FP)</th>
              <th className="py-1.5 px-2 text-right font-medium">Bal Acc</th>
              <th className="py-1.5 pl-2 text-right font-medium">F1 Score</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {points.map((pt) => {
              const isConfigured = Math.abs(pt.threshold - currentThreshold) < 0.001;
              const isRec = Math.abs(pt.threshold - recommendedThreshold) < 0.001;
              return (
                <tr
                  key={pt.threshold}
                  onMouseEnter={() => setSelectedTh(pt.threshold)}
                  className={`transition-colors ${
                    isConfigured
                      ? 'bg-indigo-50/60 dark:bg-indigo-950/30'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                  }`}
                >
                  <td className="py-2 pr-2 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {pt.threshold.toFixed(2)}
                    {isConfigured ? (
                      <span className="ml-1.5 font-sans text-[11px] font-medium text-indigo-700 dark:text-indigo-400">
                        Configured
                      </span>
                    ) : isRec ? (
                      <span className="ml-1.5 font-sans text-[11px] font-medium text-slate-500 dark:text-slate-400">
                        Max BalAcc
                      </span>
                    ) : null}
                  </td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {(pt.true_positive_rate * 100).toFixed(1)}% ({pt.false_rejections.length})
                  </td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {(pt.true_negative_rate * 100).toFixed(1)}% ({pt.false_acceptances.length})
                  </td>
                  <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {(pt.balanced_accuracy * 100).toFixed(1)}%
                  </td>
                  <td className="py-2 pl-2 text-right font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                    {pt.f1_score.toFixed(3)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

interface CategoryBreakdownChartProps {
  categories: CategoryMetricSummary[];
}

export function CategoryBreakdownChart({ categories }: CategoryBreakdownChartProps) {
  return (
    <div className="space-y-3">
      {categories.map((cat) => {
        const pct = Math.round(cat.pass_rate * 100);
        const barColor =
          pct >= 90
            ? 'bg-emerald-600 dark:bg-emerald-500'
            : pct >= 70
              ? 'bg-indigo-600 dark:bg-indigo-400'
              : 'bg-amber-600 dark:bg-amber-500';

        return (
          <div key={cat.category} className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  {cat.category}
                </span>
                <span className="text-slate-400 dark:text-slate-600" aria-hidden="true">
                  ·
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                  {cat.passed}/{cat.total} passed
                </span>
              </div>
              <div className="flex items-center gap-3 font-mono tabular-nums text-slate-600 dark:text-slate-300">
                <span>Ret {(cat.retrieval_rate * 100).toFixed(0)}%</span>
                <span>Cit {(cat.citation_rate * 100).toFixed(0)}%</span>
                <span className="font-semibold text-slate-900 dark:text-slate-100">{pct}%</span>
              </div>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div
                className={`h-full rounded-full transition-all duration-200 ${barColor}`}
                style={{ width: `${Math.max(pct, 2)}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
