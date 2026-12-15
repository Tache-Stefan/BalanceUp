import { type FormEvent, useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";

import { AppLayout } from "../components/layout/AppLayout";
import { useAuth } from "../hooks/useAuth";
import {
  createAdminCategory,
  deleteAdminCategory,
  downloadAdminAdvisorAttachment,
  downloadAuditLogCsv,
  getAdminGamificationRules,
  getAdminStats,
  listAdminCategories,
  listAdminUsers,
  reviewModeratorVerification,
  updateAdminCategory,
  updateAdminGamificationRules,
  updateAdminUser,
} from "../services/adminService";
import type {
  AdminCategoryItem,
  AdminPlatformStats,
  AdminUserItem,
  CategoryType,
} from "../types/admin";
import type { UserRole } from "../types/auth";
import "./AdminPage.css";

type UserFilterTab = "all" | "students" | "moderators" | "suspended" | "pending";

function formatShortDate(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString("en-US", {
    month: "short",
    day: "2-digit",
    year: "numeric",
  });
}

function formatNumber(value: number): string {
  return value.toLocaleString("en-US");
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function isProtectedOtherCategory(name: string): boolean {
  const normalized = name.trim().toLowerCase();
  return normalized === "other" || normalized === "other expense" || normalized === "other income";
}

function CategoryGlyph({ name }: { name: string }) {
  const lower = name.toLowerCase();
  if (lower.includes("food") || lower.includes("grocer") || lower.includes("dining")) {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="9" cy="21" r="1" />
        <circle cx="20" cy="21" r="1" />
        <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
      </svg>
    );
  }
  if (lower.includes("rent") || lower.includes("housing") || lower.includes("utilit")) {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M3 10.5 12 3l9 7.5" />
        <path d="M5 9.5V20h14V9.5" />
      </svg>
    );
  }
  if (lower.includes("educat")) {
    return (
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
        <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
      </svg>
    );
  }
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 8v8" />
      <path d="M8 12h8" />
    </svg>
  );
}

export function AdminPage() {
  const { user } = useAuth();

  const [stats, setStats] = useState<AdminPlatformStats | null>(null);
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [totalUsersCount, setTotalUsersCount] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [userFilter, setUserFilter] = useState<UserFilterTab>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const [categories, setCategories] = useState<AdminCategoryItem[]>([]);
  const [categoryType, setCategoryType] = useState<CategoryType>("expense");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [isAddingCategory, setIsAddingCategory] = useState(false);

  const [monthlyReward, setMonthlyReward] = useState("50");
  const [weeklyReward, setWeeklyReward] = useState("20");
  const [bronzePoints, setBronzePoints] = useState("100");
  const [silverPoints, setSilverPoints] = useState("300");
  const [goldPoints, setGoldPoints] = useState("600");
  const [isSavingRules, setIsSavingRules] = useState(false);
  const [rulesSuccess, setRulesSuccess] = useState<string | null>(null);

  const [openMenu, setOpenMenu] = useState<{
    user: AdminUserItem;
    top: number;
    right: number;
  } | null>(null);
  const [inspectingUser, setInspectingUser] = useState<AdminUserItem | null>(null);

  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionBanner, setActionBanner] = useState<string | null>(null);

  const fetchDashboardData = useCallback(async () => {
    const [statsData, categoriesData, rulesData] = await Promise.all([
      getAdminStats(),
      listAdminCategories(),
      getAdminGamificationRules(),
    ]);
    setStats(statsData);
    setCategories(categoriesData);
    setMonthlyReward(String(rulesData.monthly_budget_reward_points));
    setWeeklyReward(String(rulesData.weekly_challenge_reward_points));
    setBronzePoints(String(rulesData.bronze_points));
    setSilverPoints(String(rulesData.silver_points));
    setGoldPoints(String(rulesData.gold_points));
  }, []);

  const fetchUsersPage = useCallback(
    async (targetPage: number, filterTab: UserFilterTab, search: string) => {
      const params: Parameters<typeof listAdminUsers>[0] = {
        page: targetPage,
        page_size: 6,
      };
      if (filterTab === "students") {
        params.role = "user";
      } else if (filterTab === "moderators") {
        params.role = "moderator";
      } else if (filterTab === "suspended") {
        params.status = "suspended";
      } else if (filterTab === "pending") {
        params.verification_status = "pending";
      }
      if (search.trim()) {
        params.search = search.trim();
      }
      const data = await listAdminUsers(params);
      setUsers(data.items);
      setTotalUsersCount(data.total);
      setPage(data.page);
      setTotalPages(data.total_pages);
    },
    [],
  );

  useEffect(() => {
    if (user?.role !== "admin") {
      return;
    }
    let cancelled = false;
    async function init() {
      setErrorMessage(null);
      try {
        await Promise.all([fetchDashboardData(), fetchUsersPage(1, "all", "")]);
      } catch (error: unknown) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error ? error.message : "Unable to load administration dashboard.",
          );
        }
      } finally {
        if (!cancelled) {
          setIsInitialLoading(false);
        }
      }
    }
    void init();
    return () => {
      cancelled = true;
    };
  }, [user?.role, fetchDashboardData, fetchUsersPage]);

  useEffect(() => {
    if (user?.role !== "admin" || isInitialLoading) {
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void fetchUsersPage(page, userFilter, searchQuery).catch((error: unknown) => {
        if (!cancelled) {
          setActionBanner(
            error instanceof Error ? error.message : "Could not refresh user directory.",
          );
        }
      });
    }, 120);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [user?.role, isInitialLoading, page, userFilter, searchQuery, fetchUsersPage]);

  useEffect(() => {
    if (!openMenu) {
      return;
    }
    const closeMenu = () => setOpenMenu(null);
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpenMenu(null);
      }
    };
    window.addEventListener("click", closeMenu);
    window.addEventListener("scroll", closeMenu, true);
    window.addEventListener("resize", closeMenu);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("scroll", closeMenu, true);
      window.removeEventListener("resize", closeMenu);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [openMenu]);

  if (user && user.role !== "admin") {
    const roleDisplay =
      user.role === "moderator" ? "Financial Advisor (Moderator)" : "Student / User";
    return (
      <AppLayout
        title="Platform Administration"
        subtitle="Role-based access control restricts administration tools to platform administrators."
      >
        <section className="admin-access-denied" role="alert" aria-labelledby="admin-denied-title">
          <span className="admin-access-denied__badge">403 · Access Denied</span>
          <h3 id="admin-denied-title" className="admin-access-denied__title">
            Access Denied
          </h3>
          <p className="admin-access-denied__message">
            You do not have permission to access the Platform Administration Control Center. Each
            role only has access to its designated features.
          </p>
          <p className="admin-access-denied__role">
            Signed in as: <strong>{roleDisplay}</strong>
          </p>
          <Link to="/" className="admin-btn admin-btn--primary">
            Back to Dashboard
          </Link>
        </section>
      </AppLayout>
    );
  }

  const handleFilterChange = (nextTab: UserFilterTab) => {
    setUserFilter(nextTab);
    setPage(1);
    setOpenMenu(null);
  };

  const handleRoleChange = async (targetUser: AdminUserItem, nextRole: UserRole) => {
    setActionBanner(null);
    try {
      const updated = await updateAdminUser(targetUser.id, { role: nextRole });
      setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      const nextStats = await getAdminStats();
      setStats(nextStats);
    } catch (error: unknown) {
      setActionBanner(error instanceof Error ? error.message : "Could not update user role.");
    }
  };

  const handleToggleUserActive = async (targetUser: AdminUserItem) => {
    setActionBanner(null);
    setOpenMenu(null);
    try {
      const updated = await updateAdminUser(targetUser.id, {
        is_active: !targetUser.is_active,
      });
      setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      const nextStats = await getAdminStats();
      setStats(nextStats);
    } catch (error: unknown) {
      setActionBanner(error instanceof Error ? error.message : "Could not update account status.");
    }
  };

  const handleVerificationDecision = async (
    targetUser: AdminUserItem,
    decision: "approved" | "rejected",
  ) => {
    setActionBanner(null);
    setOpenMenu(null);
    try {
      const updated = await reviewModeratorVerification(targetUser.id, decision);
      setUsers((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setInspectingUser(null);
      const nextStats = await getAdminStats();
      setStats(nextStats);
    } catch (error: unknown) {
      setActionBanner(
        error instanceof Error ? error.message : "Could not process verification decision.",
      );
    }
  };

  const handleAddCategory = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newCategoryName.trim();
    if (trimmed.length < 2 || isAddingCategory) {
      return;
    }
    setIsAddingCategory(true);
    setActionBanner(null);
    try {
      const created = await createAdminCategory(trimmed, categoryType);
      setCategories((prev) => [...prev, created]);
      setNewCategoryName("");
    } catch (error: unknown) {
      setActionBanner(error instanceof Error ? error.message : "Could not create global category.");
    } finally {
      setIsAddingCategory(false);
    }
  };

  const handleToggleCategoryActive = async (cat: AdminCategoryItem) => {
    setActionBanner(null);
    try {
      const updated = await updateAdminCategory(cat.id, { is_active: !cat.is_active });
      setCategories((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    } catch (error: unknown) {
      setActionBanner(error instanceof Error ? error.message : "Could not update global category.");
    }
  };

  const handleDeleteCategory = async (cat: AdminCategoryItem) => {
    setActionBanner(null);
    try {
      await deleteAdminCategory(cat.id);
      setCategories((prev) => prev.filter((item) => item.id !== cat.id));
    } catch (error: unknown) {
      setActionBanner(error instanceof Error ? error.message : "Could not delete global category.");
    }
  };

  const handleSaveRules = async (event: FormEvent) => {
    event.preventDefault();
    setActionBanner(null);
    setRulesSuccess(null);

    const payload = {
      monthly_budget_reward_points: Number.parseInt(monthlyReward, 10),
      weekly_challenge_reward_points: Number.parseInt(weeklyReward, 10),
      bronze_points: Number.parseInt(bronzePoints, 10),
      silver_points: Number.parseInt(silverPoints, 10),
      gold_points: Number.parseInt(goldPoints, 10),
    };

    if (
      Object.values(payload).some((val) => !Number.isFinite(val) || val <= 0) ||
      !(
        payload.bronze_points < payload.silver_points && payload.silver_points < payload.gold_points
      )
    ) {
      setActionBanner(
        "Please enter valid positive numbers with Bronze < Silver < Gold milestone tiers.",
      );
      return;
    }

    setIsSavingRules(true);
    try {
      const updated = await updateAdminGamificationRules(payload);
      setMonthlyReward(String(updated.monthly_budget_reward_points));
      setWeeklyReward(String(updated.weekly_challenge_reward_points));
      setBronzePoints(String(updated.bronze_points));
      setSilverPoints(String(updated.silver_points));
      setGoldPoints(String(updated.gold_points));
      setRulesSuccess("Configuration saved.");
    } catch (error: unknown) {
      setActionBanner(
        error instanceof Error ? error.message : "Could not save gamification rules.",
      );
    } finally {
      setIsSavingRules(false);
    }
  };

  const handleExportAuditLog = async () => {
    setActionBanner(null);
    try {
      await downloadAuditLogCsv();
    } catch (error: unknown) {
      setActionBanner(error instanceof Error ? error.message : "Could not export audit log.");
    }
  };

  const visibleCategories = categories.filter((cat) => cat.type === categoryType);
  const showingStart = totalUsersCount === 0 ? 0 : (page - 1) * 6 + 1;
  const showingEnd = Math.min(page * 6, totalUsersCount);

  const headerActions = (
    <div className="admin-header-controls">
      <input
        type="search"
        className="admin-header-search"
        placeholder="Search user by name or email..."
        aria-label="Search user by name or email"
        value={searchQuery}
        onChange={(event) => {
          setSearchQuery(event.target.value);
          setPage(1);
        }}
      />
      <button
        type="button"
        className="admin-btn admin-btn--outline"
        onClick={() => void handleExportAuditLog()}
      >
        Export Audit Log (.CSV)
      </button>
    </div>
  );

  return (
    <AppLayout
      title="Platform Administration"
      subtitle="Manage system access, governance rules, global categories, and reward thresholds."
      headerActions={headerActions}
    >
      <div className="admin-page">
        {isInitialLoading && (
          <div className="admin-state-card" role="status">
            Loading platform administration metrics...
          </div>
        )}

        {!isInitialLoading && errorMessage && (
          <div className="admin-state-card admin-state-card--error" role="alert">
            <p>{errorMessage}</p>
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={() => void fetchDashboardData()}
            >
              Retry
            </button>
          </div>
        )}

        {!isInitialLoading && !errorMessage && stats && (
          <>
            {actionBanner && (
              <div className="admin-inline-alert" role="alert">
                {actionBanner}
              </div>
            )}

            {/* 3 KPI Summary Cards */}
            <section className="admin-kpi-grid" aria-label="Platform statistics">
              <article className="admin-kpi-card">
                <p className="admin-kpi-card__label">Total Registered Users</p>
                <p className="admin-kpi-card__value">
                  {formatNumber(stats.total_users)}{" "}
                  {stats.total_users === 1 ? "Account" : "Accounts"}
                </p>
                <div className="admin-kpi-card__pills">
                  <span className="admin-pill admin-pill--soft">
                    {formatNumber(stats.moderator_count)}{" "}
                    {stats.moderator_count === 1 ? "Moderator" : "Moderators"}
                  </span>
                  {stats.pending_moderators_count > 0 && (
                    <span className="admin-pill admin-pill--warn">
                      {stats.pending_moderators_count} Pending
                    </span>
                  )}
                </div>
              </article>

              <article className="admin-kpi-card">
                <p className="admin-kpi-card__label">Platform Activity</p>
                <p className="admin-kpi-card__value">
                  {formatNumber(stats.total_transactions)} Transactions Logged
                </p>
                <div className="admin-kpi-card__pills">
                  <span className="admin-pill admin-pill--soft">
                    {stats.transactions_growth_pct >= 0 ? "+" : ""}
                    {stats.transactions_growth_pct}% this month
                  </span>
                </div>
              </article>

              <article className="admin-kpi-card">
                <p className="admin-kpi-card__label">Gamification Engagement</p>
                <p className="admin-kpi-card__value">
                  {formatNumber(stats.active_streaks_count)} Active Streaks
                </p>
                <div className="admin-kpi-card__pills">
                  <span className="admin-pill admin-pill--soft">
                    {stats.gamification_participation_pct}% participation
                  </span>
                </div>
              </article>
            </section>

            {/* Main 2-Column Workspace */}
            <div className="admin-workspace">
              {/* Left Column: User Management */}
              <section className="admin-users-section" aria-label="User management">
                <h3 className="admin-section-title">
                  User Management ({formatNumber(stats.total_users)} Total)
                </h3>

                <div className="admin-filter-pills" role="tablist" aria-label="Filter accounts">
                  {(
                    [
                      { id: "all", label: "All" },
                      { id: "students", label: "Students" },
                      { id: "moderators", label: "Moderators" },
                      { id: "suspended", label: "Suspended" },
                      ...(stats.pending_moderators_count > 0
                        ? [
                            {
                              id: "pending" as UserFilterTab,
                              label: `Pending Review (${stats.pending_moderators_count})`,
                            },
                          ]
                        : []),
                    ] as { id: UserFilterTab; label: string }[]
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={userFilter === tab.id}
                      className={`admin-filter-pill${
                        userFilter === tab.id ? " admin-filter-pill--active" : ""
                      }`}
                      onClick={() => handleFilterChange(tab.id)}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="admin-table-card">
                  <div className="admin-table-scroll">
                    <table className="admin-table">
                      <thead>
                        <tr>
                          <th>Name &amp; Email</th>
                          <th>Registered</th>
                          <th>Role</th>
                          <th>Status</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {users.length === 0 ? (
                          <tr>
                            <td colSpan={5} className="admin-table__empty">
                              No user accounts match the current filter.
                            </td>
                          </tr>
                        ) : (
                          users.map((item) => {
                            const isSelf = item.id === user?.id;
                            const isMenuOpen = openMenu?.user.id === item.id;
                            return (
                              <tr key={item.id}>
                                <td>
                                  <div className="admin-user-cell">
                                    <strong>{item.display_name}</strong>
                                    <span>{item.email}</span>
                                    {item.moderator_profile && (
                                      <span
                                        className={`admin-verify-badge admin-verify-badge--${item.moderator_profile.verification_status}`}
                                      >
                                        {item.moderator_profile.verification_status === "pending"
                                          ? "Pending Moderator Verification"
                                          : item.moderator_profile.verification_status ===
                                              "approved"
                                            ? "Verified Advisor"
                                            : "Verification Rejected"}
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="admin-table__date">
                                  {formatShortDate(item.created_at)}
                                </td>
                                <td>
                                  <select
                                    className="admin-role-select"
                                    aria-label={`Role for ${item.display_name}`}
                                    value={item.role}
                                    disabled={isSelf}
                                    onChange={(event) =>
                                      void handleRoleChange(item, event.target.value as UserRole)
                                    }
                                  >
                                    <option value="user">Student / User</option>
                                    <option value="moderator">Moderator / Advisor</option>
                                    <option value="admin">Administrator</option>
                                  </select>
                                </td>
                                <td>
                                  <span
                                    className={`admin-status-pill ${
                                      item.is_active
                                        ? "admin-status-pill--active"
                                        : "admin-status-pill--suspended"
                                    }`}
                                  >
                                    {item.is_active ? "Active" : "Suspended"}
                                  </span>
                                </td>
                                <td className="admin-action-cell">
                                  <button
                                    type="button"
                                    className="admin-manage-btn"
                                    aria-expanded={isMenuOpen}
                                    onClick={(event) => {
                                      event.stopPropagation();
                                      if (isMenuOpen) {
                                        setOpenMenu(null);
                                        return;
                                      }
                                      const rect = event.currentTarget.getBoundingClientRect();
                                      setOpenMenu({
                                        user: item,
                                        top: rect.bottom + 6,
                                        right: Math.max(12, window.innerWidth - rect.right),
                                      });
                                    }}
                                  >
                                    Manage &#9662;
                                  </button>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>

                  <div className="admin-table-footer">
                    <span>
                      Showing {showingStart}&ndash;{showingEnd} of {formatNumber(totalUsersCount)}{" "}
                      accounts
                    </span>
                    <div className="admin-pagination">
                      <button
                        type="button"
                        className="admin-page-btn"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        &lsaquo; Previous
                      </button>
                      <span className="admin-page-indicator">
                        {page} / {totalPages}
                      </span>
                      <button
                        type="button"
                        className="admin-page-btn"
                        disabled={page >= totalPages}
                        onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      >
                        Next &rsaquo;
                      </button>
                    </div>
                  </div>
                </div>
              </section>

              {/* Right Column: Global Categories + Gamification Rules */}
              <aside className="admin-side-column">
                {/* Global Categories Card */}
                <section className="admin-panel-card" aria-label="Global categories">
                  <div className="admin-panel-card__header">
                    <h3 className="admin-panel-card__title">
                      {categoryType === "expense"
                        ? "Global Expense Categories"
                        : "Global Income Categories"}
                    </h3>
                    <div className="admin-type-toggle">
                      <button
                        type="button"
                        className={`admin-type-btn${
                          categoryType === "expense" ? " admin-type-btn--active" : ""
                        }`}
                        onClick={() => setCategoryType("expense")}
                      >
                        Expense
                      </button>
                      <button
                        type="button"
                        className={`admin-type-btn${
                          categoryType === "income" ? " admin-type-btn--active" : ""
                        }`}
                        onClick={() => setCategoryType("income")}
                      >
                        Income
                      </button>
                    </div>
                  </div>

                  <ul className="admin-category-list">
                    {visibleCategories.map((cat) => {
                      const isProtected = isProtectedOtherCategory(cat.name);
                      return (
                        <li
                          key={cat.id}
                          className={`admin-category-item${
                            cat.is_active ? "" : " admin-category-item--inactive"
                          }`}
                        >
                          <span className="admin-category-item__main">
                            <span className="admin-category-item__icon">
                              <CategoryGlyph name={cat.name} />
                            </span>
                            <span>{cat.name}</span>
                          </span>
                          {isProtected ? (
                            <span
                              className="admin-category-protected"
                              title="Default fallback category cannot be archived or deleted"
                            >
                              Default
                            </span>
                          ) : (
                            <span className="admin-category-actions">
                              <button
                                type="button"
                                className="admin-category-toggle"
                                onClick={() => void handleToggleCategoryActive(cat)}
                              >
                                {cat.is_active ? "Archive" : "Restore"}
                              </button>
                              <button
                                type="button"
                                className="admin-category-toggle admin-category-toggle--danger"
                                onClick={() => void handleDeleteCategory(cat)}
                              >
                                Delete
                              </button>
                            </span>
                          )}
                        </li>
                      );
                    })}
                  </ul>

                  <form className="admin-category-form" onSubmit={(e) => void handleAddCategory(e)}>
                    <input
                      type="text"
                      className="admin-input"
                      placeholder="New category name"
                      aria-label="New category name"
                      value={newCategoryName}
                      onChange={(event) => setNewCategoryName(event.target.value)}
                      disabled={isAddingCategory}
                    />
                    <button
                      type="submit"
                      className="admin-btn admin-btn--outline"
                      disabled={isAddingCategory || newCategoryName.trim().length < 2}
                    >
                      + Add Category
                    </button>
                  </form>
                </section>

                {/* Gamification & Reward Rules Card */}
                <section className="admin-panel-card" aria-label="Gamification and reward rules">
                  <h3 className="admin-panel-card__title">Gamification &amp; Reward Rules</h3>

                  <form className="admin-rules-form" onSubmit={(e) => void handleSaveRules(e)}>
                    <div className="admin-rule-row">
                      <label htmlFor="admin-monthly-reward">
                        Monthly Budget Under Limit Reward
                      </label>
                      <div className="admin-rule-input-group">
                        <input
                          id="admin-monthly-reward"
                          type="number"
                          min={5}
                          max={1000}
                          className="admin-num-input"
                          value={monthlyReward}
                          onChange={(event) => setMonthlyReward(event.target.value)}
                        />
                        <span>pts</span>
                      </div>
                    </div>

                    <div className="admin-rule-row">
                      <label htmlFor="admin-weekly-reward">Weekly Challenge Reward</label>
                      <div className="admin-rule-input-group">
                        <input
                          id="admin-weekly-reward"
                          type="number"
                          min={5}
                          max={1000}
                          className="admin-num-input"
                          value={weeklyReward}
                          onChange={(event) => setWeeklyReward(event.target.value)}
                        />
                        <span>pts</span>
                      </div>
                    </div>

                    <div className="admin-tiers-block">
                      <span className="admin-tiers-label">
                        Milestone Tiers (Bronze / Silver / Gold)
                      </span>
                      <div className="admin-tiers-inputs">
                        <input
                          aria-label="Bronze tier points"
                          type="number"
                          min={10}
                          className="admin-num-input"
                          value={bronzePoints}
                          onChange={(event) => setBronzePoints(event.target.value)}
                        />
                        <span className="admin-tiers-sep">/</span>
                        <input
                          aria-label="Silver tier points"
                          type="number"
                          min={20}
                          className="admin-num-input"
                          value={silverPoints}
                          onChange={(event) => setSilverPoints(event.target.value)}
                        />
                        <span className="admin-tiers-sep">/</span>
                        <input
                          aria-label="Gold tier points"
                          type="number"
                          min={30}
                          className="admin-num-input"
                          value={goldPoints}
                          onChange={(event) => setGoldPoints(event.target.value)}
                        />
                        <span className="admin-tiers-unit">pts</span>
                      </div>
                    </div>

                    {rulesSuccess && (
                      <p className="admin-rules-success" role="status">
                        {rulesSuccess}
                      </p>
                    )}

                    <button
                      type="submit"
                      className="admin-btn admin-btn--primary admin-btn--full"
                      disabled={isSavingRules}
                    >
                      {isSavingRules ? "Saving..." : "Save Configuration"}
                    </button>
                  </form>
                </section>
              </aside>
            </div>
          </>
        )}
      </div>

      {/* Floating Manage Popover (unclipped by table scroll) */}
      {openMenu && (
        <div
          className="admin-manage-menu"
          role="menu"
          style={{ top: `${openMenu.top}px`, right: `${openMenu.right}px` }}
          onClick={(event) => event.stopPropagation()}
        >
          <button
            type="button"
            role="menuitem"
            disabled={openMenu.user.id === user?.id}
            onClick={() => void handleToggleUserActive(openMenu.user)}
          >
            {openMenu.user.is_active ? "Suspend Account" : "Activate Account"}
          </button>
          {openMenu.user.moderator_profile && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                const target = openMenu.user;
                setOpenMenu(null);
                setInspectingUser(target);
              }}
            >
              Review Accreditation
            </button>
          )}
        </div>
      )}

      {/* Moderator Accreditation Inspection Modal */}
      {inspectingUser && inspectingUser.moderator_profile && (
        <div
          className="admin-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setInspectingUser(null);
            }
          }}
        >
          <div
            className="admin-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="accreditation-modal-title"
          >
            <div className="admin-modal__header">
              <h3 id="accreditation-modal-title">Moderator Accreditation Review</h3>
              <button
                type="button"
                className="admin-modal-close"
                onClick={() => setInspectingUser(null)}
                aria-label="Close accreditation dialog"
              >
                &times;
              </button>
            </div>

            <div className="admin-modal__body">
              <p>
                <strong>Applicant:</strong> {inspectingUser.display_name} ({inspectingUser.email})
              </p>
              {inspectingUser.moderator_profile.specialization && (
                <p>
                  <strong>Specialization:</strong> {inspectingUser.moderator_profile.specialization}
                </p>
              )}
              {inspectingUser.moderator_profile.experience_years !== null && (
                <p>
                  <strong>Experience:</strong> {inspectingUser.moderator_profile.experience_years}{" "}
                  years
                </p>
              )}
              <p>
                <strong>Status:</strong> {inspectingUser.moderator_profile.verification_status}
              </p>
              <div className="admin-accreditation-box">
                <strong>Accreditation Details</strong>
                <p>{inspectingUser.moderator_profile.accreditation_details}</p>
              </div>
              {inspectingUser.moderator_profile.attachments &&
                inspectingUser.moderator_profile.attachments.length > 0 && (
                  <div className="admin-attachments-box">
                    <strong>
                      Submitted Attachments ({inspectingUser.moderator_profile.attachments.length})
                    </strong>
                    <ul className="admin-attachments-list">
                      {inspectingUser.moderator_profile.attachments.map((att) => (
                        <li key={att.id} className="admin-attachment-item">
                          <span className="admin-attachment-item__meta">
                            <span>{att.filename}</span>
                            <span className="admin-attachment-item__size">
                              {formatFileSize(att.size_bytes)}
                            </span>
                          </span>
                          <button
                            type="button"
                            className="admin-btn admin-btn--outline admin-btn--xs"
                            onClick={() =>
                              void downloadAdminAdvisorAttachment(
                                inspectingUser.id,
                                att.id,
                                att.filename,
                              ).catch((error: unknown) => {
                                setActionBanner(
                                  error instanceof Error
                                    ? error.message
                                    : "Could not download attachment.",
                                );
                              })
                            }
                          >
                            Download
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
            </div>

            <div className="admin-modal__footer">
              <button
                type="button"
                className="admin-btn admin-btn--danger"
                onClick={() => void handleVerificationDecision(inspectingUser, "rejected")}
              >
                Reject
              </button>
              <button
                type="button"
                className="admin-btn admin-btn--primary"
                onClick={() => void handleVerificationDecision(inspectingUser, "approved")}
              >
                Approve &amp; Grant Moderator Role
              </button>
            </div>
          </div>
        </div>
      )}
    </AppLayout>
  );
}
