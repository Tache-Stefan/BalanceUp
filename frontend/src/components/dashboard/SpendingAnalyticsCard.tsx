import { useMemo, useState } from "react";

import type { CategorySpendingBreakdownItem, MonthlyTrendPoint } from "../../types/dashboard";
import { formatAmountRon } from "../../utils/budget";
import { formatShortMonthLabel, getCategoryColor, toNumberSafe } from "../../utils/dashboard";
import "./SpendingAnalyticsCard.css";

export interface SpendingAnalyticsCardProps {
  totalSpent: string;
  categoryBreakdown: CategorySpendingBreakdownItem[];
  monthlyTrends: MonthlyTrendPoint[];
  categoryColorMap?: Record<number, string>;
}

type AnalyticsTab = "breakdown" | "trend";

interface DonutSegment {
  item: CategorySpendingBreakdownItem;
  color: string;
  dashLength: number;
  dashOffset: number;
}

const DONUT_RADIUS = 72;
const DONUT_CIRCUMFERENCE = 2 * Math.PI * DONUT_RADIUS;
const BAR_CHART_WIDTH = 520;
const BAR_CHART_HEIGHT = 205;
const BAR_TOP_PAD = 18;
const BAR_BOTTOM_PAD = 34;
const BAR_LEFT_PAD = 46;
const BAR_RIGHT_PAD = 16;

function computeNiceMaxValue(rawMax: number): number {
  if (rawMax <= 0) {
    return 100;
  }
  const magnitude = 10 ** Math.floor(Math.log10(rawMax));
  const normalized = rawMax / magnitude;
  if (normalized <= 1.2) {
    return 1.2 * magnitude;
  }
  if (normalized <= 2) {
    return 2 * magnitude;
  }
  if (normalized <= 5) {
    return 5 * magnitude;
  }
  return 10 * magnitude;
}

function formatAxisCompact(value: number): string {
  if (value >= 1000) {
    const thousands = value / 1000;
    return `${Number.isInteger(thousands) ? thousands : thousands.toFixed(1)}k`;
  }
  return String(Math.round(value));
}

export function SpendingAnalyticsCard({
  totalSpent,
  categoryBreakdown,
  monthlyTrends,
  categoryColorMap,
}: SpendingAnalyticsCardProps) {
  const [activeTab, setActiveTab] = useState<AnalyticsTab>("breakdown");
  const [hoveredCategoryId, setHoveredCategoryId] = useState<number | null>(null);
  const [pinnedCategoryId, setPinnedCategoryId] = useState<number | null>(null);
  const [activeMonthKey, setActiveMonthKey] = useState<string | null>(null);

  const activeCategoryId = hoveredCategoryId ?? pinnedCategoryId;

  const donutSegments = useMemo<DonutSegment[]>(() => {
    const totalNumeric = categoryBreakdown.reduce(
      (acc, item) => acc + toNumberSafe(item.amount),
      0,
    );
    if (totalNumeric <= 0) {
      return [];
    }

    return categoryBreakdown.reduce<{ offset: number; segments: DonutSegment[] }>(
      (acc, item) => {
        const fraction = toNumberSafe(item.amount) / totalNumeric;
        const dashLength = fraction * DONUT_CIRCUMFERENCE;
        acc.segments.push({
          item,
          color: categoryColorMap?.[item.category_id] ?? getCategoryColor(item.category_name),
          dashLength,
          dashOffset: -acc.offset,
        });
        acc.offset += dashLength;
        return acc;
      },
      { offset: 0, segments: [] },
    ).segments;
  }, [categoryBreakdown, categoryColorMap]);

  const activeCategory = useMemo(
    () => categoryBreakdown.find((item) => item.category_id === activeCategoryId) ?? null,
    [categoryBreakdown, activeCategoryId],
  );

  const maxCategoryAmount = useMemo(
    () =>
      categoryBreakdown.reduce((maxVal, item) => Math.max(maxVal, toNumberSafe(item.amount)), 0),
    [categoryBreakdown],
  );

  const hasTrendData = useMemo(
    () =>
      monthlyTrends.some(
        (point) => toNumberSafe(point.total_income) > 0 || toNumberSafe(point.total_spent) > 0,
      ),
    [monthlyTrends],
  );

  const maxTrendValue = useMemo(() => {
    const rawMax = monthlyTrends.reduce(
      (maxVal, point) =>
        Math.max(maxVal, toNumberSafe(point.total_income), toNumberSafe(point.total_spent)),
      0,
    );
    return computeNiceMaxValue(rawMax);
  }, [monthlyTrends]);

  const selectedTrendPoint = useMemo(() => {
    if (monthlyTrends.length === 0) {
      return null;
    }
    if (activeMonthKey) {
      const match = monthlyTrends.find((point) => point.month_key === activeMonthKey);
      if (match) {
        return match;
      }
    }
    return monthlyTrends[monthlyTrends.length - 1];
  }, [monthlyTrends, activeMonthKey]);

  const plotHeight = BAR_CHART_HEIGHT - BAR_TOP_PAD - BAR_BOTTOM_PAD;
  const plotWidth = BAR_CHART_WIDTH - BAR_LEFT_PAD - BAR_RIGHT_PAD;
  const groupWidth = monthlyTrends.length > 0 ? plotWidth / monthlyTrends.length : plotWidth;
  const barWidth = Math.min(22, Math.max(10, groupWidth * 0.28));
  const barGap = 5;

  const togglePinnedCategory = (categoryId: number) => {
    setPinnedCategoryId((prev) => (prev === categoryId ? null : categoryId));
  };

  return (
    <section className="analytics-card" aria-label="Budget and spending analytics">
      <header className="analytics-card__header">
        <div>
          <h3 className="analytics-card__title">Budget &amp; Spending Analytics</h3>
          <p className="analytics-card__subtitle">
            {activeTab === "breakdown"
              ? "Monthly category breakdown"
              : "6-month income vs. expenses trend"}
          </p>
        </div>

        <div className="analytics-card__controls">
          <span className="analytics-card__pill">
            {activeTab === "breakdown"
              ? `${categoryBreakdown.length} ${
                  categoryBreakdown.length === 1 ? "category" : "categories"
                }`
              : `${monthlyTrends.length} months`}
          </span>

          <div className="analytics-tabs" role="tablist" aria-label="Analytics chart view">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "breakdown"}
              className={`analytics-tabs__btn${
                activeTab === "breakdown" ? " analytics-tabs__btn--active" : ""
              }`}
              onClick={() => setActiveTab("breakdown")}
            >
              Breakdown
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "trend"}
              className={`analytics-tabs__btn${
                activeTab === "trend" ? " analytics-tabs__btn--active" : ""
              }`}
              onClick={() => setActiveTab("trend")}
            >
              Monthly Trend
            </button>
          </div>
        </div>
      </header>

      {activeTab === "breakdown" ? (
        categoryBreakdown.length === 0 ? (
          <div className="analytics-empty" role="status">
            <svg
              className="analytics-empty__ring"
              viewBox="0 0 120 120"
              width="92"
              height="92"
              aria-hidden="true"
            >
              <circle
                cx="60"
                cy="60"
                r="44"
                fill="none"
                stroke="#e7ece8"
                strokeWidth="16"
                strokeDasharray="6 6"
              />
            </svg>
            <p className="analytics-empty__title">No expenses recorded this month</p>
            <p className="analytics-empty__desc">
              Add an expense transaction or import a CSV to see your category spending breakdown.
            </p>
          </div>
        ) : (
          <>
            <div className="analytics-breakdown">
              <div className="analytics-donut-wrap">
                <svg
                  className="analytics-donut"
                  viewBox="0 0 200 200"
                  role="img"
                  aria-label={`Monthly spending breakdown totaling ${formatAmountRon(totalSpent)} RON`}
                >
                  <circle
                    cx="100"
                    cy="100"
                    r={DONUT_RADIUS}
                    fill="none"
                    stroke="#eef2ef"
                    strokeWidth="26"
                  />
                  <g transform="rotate(-90 100 100)">
                    {donutSegments.map((segment) => {
                      const isActive = activeCategoryId === segment.item.category_id;
                      const isDimmed = activeCategoryId !== null && !isActive;

                      return (
                        <circle
                          key={segment.item.category_id}
                          cx="100"
                          cy="100"
                          r={DONUT_RADIUS}
                          fill="none"
                          stroke={segment.color}
                          strokeWidth={isActive ? 30 : 26}
                          strokeDasharray={`${segment.dashLength} ${DONUT_CIRCUMFERENCE}`}
                          strokeDashoffset={segment.dashOffset}
                          className={`analytics-donut__slice${
                            isDimmed ? " analytics-donut__slice--dimmed" : ""
                          }`}
                          role="button"
                          tabIndex={0}
                          aria-label={`${segment.item.category_name}: ${formatAmountRon(
                            segment.item.amount,
                          )} RON (${segment.item.percentage_share}%)`}
                          onMouseEnter={() => setHoveredCategoryId(segment.item.category_id)}
                          onMouseLeave={() => setHoveredCategoryId(null)}
                          onFocus={() => setHoveredCategoryId(segment.item.category_id)}
                          onBlur={() => setHoveredCategoryId(null)}
                          onClick={() => togglePinnedCategory(segment.item.category_id)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              togglePinnedCategory(segment.item.category_id);
                            }
                          }}
                        />
                      );
                    })}
                  </g>
                </svg>

                <div className="analytics-donut__center" aria-live="polite">
                  <span className="analytics-donut__center-label">
                    {activeCategory ? activeCategory.category_name : "Total spent"}
                  </span>
                  <strong className="analytics-donut__center-value">
                    {formatAmountRon(activeCategory ? activeCategory.amount : totalSpent)} RON
                  </strong>
                  {activeCategory && (
                    <span className="analytics-donut__center-share">
                      {activeCategory.percentage_share}% of spending
                    </span>
                  )}
                </div>
              </div>

              <ul className="analytics-legend" aria-label="Category spending legend">
                {donutSegments.map((segment) => {
                  const isActive = activeCategoryId === segment.item.category_id;
                  return (
                    <li key={segment.item.category_id}>
                      <button
                        type="button"
                        className={`analytics-legend__row${
                          isActive ? " analytics-legend__row--active" : ""
                        }`}
                        onMouseEnter={() => setHoveredCategoryId(segment.item.category_id)}
                        onMouseLeave={() => setHoveredCategoryId(null)}
                        onFocus={() => setHoveredCategoryId(segment.item.category_id)}
                        onBlur={() => setHoveredCategoryId(null)}
                        onClick={() => togglePinnedCategory(segment.item.category_id)}
                      >
                        <span className="analytics-legend__name-wrap">
                          <span
                            className="analytics-legend__dot"
                            style={{ backgroundColor: segment.color }}
                            aria-hidden="true"
                          />
                          <span className="analytics-legend__name">
                            {segment.item.category_name}
                          </span>
                        </span>
                        <span className="analytics-legend__amount">
                          {formatAmountRon(segment.item.amount)} RON
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="analytics-mini-bars" aria-label="Category spending quick summary">
              {donutSegments.slice(0, 6).map((segment) => {
                const numericAmount = toNumberSafe(segment.item.amount);
                const widthPct =
                  maxCategoryAmount > 0
                    ? Math.max(12, (numericAmount / maxCategoryAmount) * 100)
                    : 0;
                const isActive = activeCategoryId === segment.item.category_id;

                return (
                  <button
                    key={segment.item.category_id}
                    type="button"
                    className={`analytics-mini-bar${isActive ? " analytics-mini-bar--active" : ""}`}
                    onMouseEnter={() => setHoveredCategoryId(segment.item.category_id)}
                    onMouseLeave={() => setHoveredCategoryId(null)}
                    onClick={() => togglePinnedCategory(segment.item.category_id)}
                  >
                    <span className="analytics-mini-bar__label">{segment.item.category_name}</span>
                    <strong className="analytics-mini-bar__amount">
                      {formatAmountRon(segment.item.amount)} RON
                    </strong>
                    <span className="analytics-mini-bar__track" aria-hidden="true">
                      <span
                        className="analytics-mini-bar__fill"
                        style={{ width: `${widthPct}%`, backgroundColor: segment.color }}
                      />
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )
      ) : !hasTrendData ? (
        <div className="analytics-empty" role="status">
          <p className="analytics-empty__title">No 6-month trend data yet</p>
          <p className="analytics-empty__desc">
            Record income and expenses across months to compare your monthly cashflow trends.
          </p>
        </div>
      ) : (
        <div className="analytics-trend">
          <div className="analytics-trend__toolbar">
            <div className="analytics-trend__legend" aria-hidden="true">
              <span className="analytics-trend__legend-item">
                <span className="analytics-trend__swatch analytics-trend__swatch--income" />
                Income
              </span>
              <span className="analytics-trend__legend-item">
                <span className="analytics-trend__swatch analytics-trend__swatch--spent" />
                Expenses
              </span>
            </div>

            {selectedTrendPoint && (
              <div className="analytics-trend__readout" aria-live="polite">
                <strong>{formatShortMonthLabel(selectedTrendPoint.month_key)}:</strong>{" "}
                <span className="analytics-trend__income-val">
                  +{formatAmountRon(selectedTrendPoint.total_income)} RON
                </span>{" "}
                &middot;{" "}
                <span className="analytics-trend__spent-val">
                  -{formatAmountRon(selectedTrendPoint.total_spent)} RON
                </span>
              </div>
            )}
          </div>

          <svg
            className="analytics-bar-svg"
            viewBox={`0 0 ${BAR_CHART_WIDTH} ${BAR_CHART_HEIGHT}`}
            role="img"
            aria-label="6-month income versus expenses bar chart"
          >
            {[0, 0.5, 1].map((tickRatio) => {
              const y = BAR_TOP_PAD + plotHeight * (1 - tickRatio);
              const labelVal = maxTrendValue * tickRatio;
              return (
                <g key={tickRatio}>
                  <line
                    x1={BAR_LEFT_PAD}
                    x2={BAR_CHART_WIDTH - BAR_RIGHT_PAD}
                    y1={y}
                    y2={y}
                    className="analytics-bar-svg__grid"
                  />
                  <text
                    x={BAR_LEFT_PAD - 8}
                    y={y + 4}
                    textAnchor="end"
                    className="analytics-bar-svg__axis-label"
                  >
                    {formatAxisCompact(labelVal)}
                  </text>
                </g>
              );
            })}

            {monthlyTrends.map((point, index) => {
              const incomeVal = toNumberSafe(point.total_income);
              const spentVal = toNumberSafe(point.total_spent);
              const incomeHeight = (incomeVal / maxTrendValue) * plotHeight;
              const spentHeight = (spentVal / maxTrendValue) * plotHeight;

              const groupX = BAR_LEFT_PAD + index * groupWidth;
              const centerX = groupX + groupWidth / 2;
              const incomeX = centerX - barWidth - barGap / 2;
              const spentX = centerX + barGap / 2;
              const baseY = BAR_TOP_PAD + plotHeight;
              const isSelected = selectedTrendPoint?.month_key === point.month_key;
              const shortLabel = formatShortMonthLabel(point.month_key);

              return (
                <g
                  key={point.month_key}
                  className={`analytics-bar-group${
                    isSelected ? " analytics-bar-group--active" : ""
                  }`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${shortLabel}: Income ${formatAmountRon(
                    point.total_income,
                  )} RON, Expenses ${formatAmountRon(point.total_spent)} RON`}
                  onMouseEnter={() => setActiveMonthKey(point.month_key)}
                  onFocus={() => setActiveMonthKey(point.month_key)}
                  onClick={() => setActiveMonthKey(point.month_key)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setActiveMonthKey(point.month_key);
                    }
                  }}
                >
                  <rect
                    x={groupX + 3}
                    y={BAR_TOP_PAD}
                    width={Math.max(1, groupWidth - 6)}
                    height={plotHeight}
                    rx="8"
                    className="analytics-bar-group__hit"
                  />
                  <rect
                    x={incomeX}
                    y={baseY - incomeHeight}
                    width={barWidth}
                    height={Math.max(0, incomeHeight)}
                    rx="4"
                    className="analytics-bar-group__income"
                  />
                  <rect
                    x={spentX}
                    y={baseY - spentHeight}
                    width={barWidth}
                    height={Math.max(0, spentHeight)}
                    rx="4"
                    className="analytics-bar-group__spent"
                  />
                  <text
                    x={centerX}
                    y={BAR_CHART_HEIGHT - 10}
                    textAnchor="middle"
                    className="analytics-bar-svg__month-label"
                  >
                    {shortLabel}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      )}
    </section>
  );
}
