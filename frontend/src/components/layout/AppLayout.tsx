import type { ReactNode } from "react";
import { NavLink } from "react-router-dom";

import { useAuth } from "../../hooks/useAuth";
import type { UserRole } from "../../types/auth";
import { StreakCard } from "../dashboard/StreakCard";
import "./AppLayout.css";

export interface AppLayoutProps {
  title: string;
  subtitle: string;
  headerActions?: ReactNode;
  children: ReactNode;
}

function formatRoleLabel(role: UserRole): string {
  switch (role) {
    case "admin":
      return "Platform Administrator";
    case "moderator":
      return "Moderator";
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

function TransactionsIcon() {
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
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <line x1="8" y1="13" x2="16" y2="13" />
      <line x1="8" y1="17" x2="16" y2="17" />
      <line x1="8" y1="9" x2="10" y2="9" />
    </svg>
  );
}

function BudgetsIcon() {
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
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </svg>
  );
}

function ChallengesIcon() {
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
      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6" />
      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18" />
      <path d="M4 22h16" />
      <path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22" />
      <path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22" />
      <path d="M18 2H6v7a6 6 0 0 0 12 0V2Z" />
    </svg>
  );
}

function ArticlesIcon() {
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
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

function AdvisorsIcon() {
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
      <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="m16 11 2 2 4-4" />
    </svg>
  );
}

function ControlCenterIcon() {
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
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function AccountIcon() {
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
      <circle cx="12" cy="8" r="4" />
      <path d="M20 21a8 8 0 0 0-16 0" />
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

export function AppLayout({ title, subtitle, headerActions, children }: AppLayoutProps) {
  const { user, isLoading, logout } = useAuth();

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
              <p className="app-brand__subtitle">
                {user?.role === "admin"
                  ? "Administration"
                  : user?.role === "moderator"
                    ? "Moderator workspace"
                    : "Student budgeting"}
              </p>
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

            {user?.role !== "moderator" && (
              <StreakCard
                currentStreakDays={user?.current_streak_days}
                lastActivityDate={user?.last_activity_date}
                isLoading={isLoading}
              />
            )}
          </section>

          <nav className="app-sidebar__nav" aria-label="Main navigation">
            {user?.role === "admin" && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `app-sidebar__nav-item${isActive ? " app-sidebar__nav-item--active" : ""}`
                }
              >
                <ControlCenterIcon />
                <span>Control Center</span>
              </NavLink>
            )}

            <NavLink
              to="/"
              end
              className={({ isActive }) =>
                `app-sidebar__nav-item${isActive ? " app-sidebar__nav-item--active" : ""}`
              }
            >
              <DashboardIcon />
              <span>Dashboard</span>
            </NavLink>

            <NavLink
              to="/transactions"
              className={({ isActive }) =>
                `app-sidebar__nav-item${isActive ? " app-sidebar__nav-item--active" : ""}`
              }
            >
              <TransactionsIcon />
              <span>Transactions &amp; CSV Import</span>
            </NavLink>

            <NavLink
              to="/budgets"
              className={({ isActive }) =>
                `app-sidebar__nav-item${isActive ? " app-sidebar__nav-item--active" : ""}`
              }
            >
              <BudgetsIcon />
              <span>Budgets &amp; Limits</span>
            </NavLink>

            <NavLink
              to="/challenges"
              className={({ isActive }) =>
                `app-sidebar__nav-item${isActive ? " app-sidebar__nav-item--active" : ""}`
              }
            >
              <ChallengesIcon />
              <span>
                {user?.role === "moderator" ? "Challenges Management" : "Challenges & Badges"}
              </span>
            </NavLink>

            <NavLink
              to="/articles"
              className={({ isActive }) =>
                `app-sidebar__nav-item${isActive ? " app-sidebar__nav-item--active" : ""}`
              }
            >
              <ArticlesIcon />
              <span>Financial Articles</span>
            </NavLink>

            <NavLink
              to="/advisors"
              className={({ isActive }) =>
                `app-sidebar__nav-item${isActive ? " app-sidebar__nav-item--active" : ""}`
              }
            >
              <AdvisorsIcon />
              <span>Financial Advisors</span>
            </NavLink>
          </nav>
        </div>

        <div className="app-sidebar__footer">
          <NavLink
            to="/account"
            className={({ isActive }) =>
              `app-sidebar__nav-item app-sidebar__account-link${
                isActive ? " app-sidebar__nav-item--active" : ""
              }`
            }
          >
            <AccountIcon />
            <span>My Account</span>
          </NavLink>

          <button type="button" className="sidebar-signout-btn" onClick={logout}>
            <SignOutIcon />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      <main className="app-main">
        <header className="app-main__header">
          <div>
            <h2 className="app-main__title">{title}</h2>
            <p className="app-main__subtitle">{subtitle}</p>
          </div>
          {headerActions && <div className="app-main__actions">{headerActions}</div>}
        </header>

        {children}
      </main>
    </div>
  );
}
