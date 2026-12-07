import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import type { BudgetConstructiveAlert } from "../../types/budget";
import "./BudgetAlertsBanner.css";

export interface BudgetAlertsBannerProps {
  alerts: BudgetConstructiveAlert[];
}

export function BudgetAlertsBanner({ alerts }: BudgetAlertsBannerProps) {
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const currentKey = alerts
    .map((alert) => `${alert.budget_id}:${alert.alert_level}:${alert.percentage_used}`)
    .join("|");

  if (alerts.length === 0 || dismissedKey === currentKey) {
    return null;
  }

  const hasExceeded = alerts.some((alert) => alert.alert_level === "exceeded");

  return (
    <section
      className={`budget-alerts-banner${
        hasExceeded ? " budget-alerts-banner--exceeded" : " budget-alerts-banner--warning"
      }`}
      role="region"
      aria-label="Budget alerts"
    >
      <div className="budget-alerts-banner__top">
        <div className="budget-alerts-banner__heading">
          <span className="budget-alerts-banner__dot" aria-hidden="true" />
          <strong>
            {alerts.length === 1
              ? "1 budget alert needs your attention"
              : `${alerts.length} budget alerts need your attention`}
          </strong>
        </div>

        <div className="budget-alerts-banner__actions">
          <Link to="/budgets" className="budget-alerts-banner__link">
            Review Budgets
          </Link>
          <button
            type="button"
            className="budget-alerts-banner__dismiss"
            aria-label="Dismiss budget alerts"
            onClick={() => setDismissedKey(currentKey)}
          >
            &times;
          </button>
        </div>
      </div>

      <ul className="budget-alerts-banner__list">
        {alerts.map((alert) => (
          <li key={alert.budget_id} className="budget-alerts-banner__item">
            <span
              className={`budget-alerts-banner__tag budget-alerts-banner__tag--${alert.alert_level}`}
            >
              {alert.alert_level === "exceeded" ? "100%+" : `${alert.alert_threshold_pct ?? 80}%+`}
            </span>
            <div className="budget-alerts-banner__copy">
              <p className="budget-alerts-banner__title">{alert.title}</p>
              <p className="budget-alerts-banner__msg">{alert.message}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export interface BudgetAlertsBellProps {
  alerts: BudgetConstructiveAlert[];
}

function BellIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </svg>
  );
}

export function BudgetAlertsBell({ alerts }: BudgetAlertsBellProps) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleOutsideClick = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  return (
    <div className="alerts-bell" ref={containerRef}>
      <button
        type="button"
        className="alerts-bell__btn"
        aria-label={
          alerts.length > 0
            ? `Budget alerts (${alerts.length} active)`
            : "Budget alerts (no active alerts)"
        }
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        onClick={() => setIsOpen((prev) => !prev)}
      >
        <BellIcon />
        {alerts.length > 0 && (
          <span className="alerts-bell__badge" aria-hidden="true">
            {alerts.length}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="alerts-bell__popover" role="dialog" aria-label="Budget alert notifications">
          <div className="alerts-bell__popover-header">
            <h4>Budget Alerts</h4>
            <Link to="/budgets" onClick={() => setIsOpen(false)}>
              Manage
            </Link>
          </div>

          {alerts.length === 0 ? (
            <p className="alerts-bell__empty">
              All configured category budgets are within their alert thresholds.
            </p>
          ) : (
            <ul className="alerts-bell__list">
              {alerts.map((alert) => (
                <li key={alert.budget_id} className="alerts-bell__item">
                  <p className="alerts-bell__item-title">{alert.title}</p>
                  <p className="alerts-bell__item-msg">{alert.message}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
