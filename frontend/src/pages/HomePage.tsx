import { useEffect, useState } from "react";

import { StreakCard } from "../components/dashboard/StreakCard";
import { useAuth } from "../hooks/useAuth";
import { API_BASE_URL } from "../services/api";
import type { UserRole } from "../types/auth";
import "./HomePage.css";

function formatRoleLabel(role: UserRole): string {
  switch (role) {
    case "admin":
      return "Admin";
    case "moderator":
      return "Financial Advisor";
    default:
      return "Student / User";
  }
}

function getInitial(displayName?: string): string {
  const trimmed = displayName?.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : "?";
}

function BrandLeafIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
    </svg>
  );
}

function DashboardIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M3 10.5 12 3l9 7.5" />
      <path d="M5 9.5V20h14V9.5" />
    </svg>
  );
}

function SignOutIcon() {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </svg>
  );
}

export function HomePage() {
  const { user, isLoading, logout } = useAuth();
  const [apiStatus, setApiStatus] = useState<string>("checking...");

  useEffect(() => {
    let active = true;

    fetch(`${API_BASE_URL}/api/v1/health`)
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
      .then((data: { status?: string }) => {
        if (active) {
          setApiStatus(data.status ?? "ok");
        }
      })
      .catch(() => {
        if (active) {
          setApiStatus("unavailable");
        }
      });

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="app-shell">
      <aside className="app-sidebar" aria-label="Sidebar">
        <div className="app-sidebar__top">
          <div className="app-brand">
            <span className="app-brand__logo">
              <BrandLeafIcon />
            </span>
            <div className="app-brand__text">
              <h1 className="app-brand__title">BalanceUp</h1>
              <p className="app-brand__subtitle">Student budgeting</p>
            </div>
          </div>

          <section className="sidebar-profile" aria-label="User profile">
            <div className="sidebar-profile__identity">
              <span className="sidebar-profile__avatar" aria-hidden="true">
                {getInitial(user?.display_name)}
              </span>
              <div className="sidebar-profile__meta">
                <p className="sidebar-profile__name">{user ? user.display_name : "Account"}</p>
                <span className="sidebar-profile__role">
                  {user ? formatRoleLabel(user.role) : "Active session"}
                </span>
              </div>
            </div>

            <StreakCard
              currentStreakDays={user?.current_streak_days}
              lastActivityDate={user?.last_activity_date}
              isLoading={isLoading}
            />
          </section>

          <nav className="app-sidebar__nav" aria-label="Main navigation">
            <span className="app-sidebar__nav-item app-sidebar__nav-item--active">
              <DashboardIcon />
              <span>Dashboard</span>
            </span>
          </nav>
        </div>

        <div className="app-sidebar__footer">
          <button type="button" className="sidebar-signout-btn" onClick={logout}>
            <SignOutIcon />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <main className="app-main">
        <header className="app-main__header">
          <h2 className="app-main__title">Dashboard</h2>
          <p className="app-main__subtitle">
            Personal finance, budgeting, and gamified savings platform.
          </p>
        </header>

        <section className="dashboard-summary-card">
          {user ? (
            <p>
              Account: <strong>{user.email}</strong> &middot; Role: <strong>{user.role}</strong>
            </p>
          ) : (
            <p>Signed in with an active session token.</p>
          )}

          <p className="dashboard-api-status">
            Backend API status: <strong>{apiStatus}</strong>
          </p>
        </section>
      </main>
    </div>
  );
}
