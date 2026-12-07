import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { AppLayout } from "../components/layout/AppLayout";
import { useAuth } from "../hooks/useAuth";
import { changePassword, deleteAccount, updateAccount } from "../services/authService";
import {
  createPersonalCategory,
  deletePersonalCategory,
  listManageableCategories,
  updatePersonalCategory,
} from "../services/categoryService";
import type { UserRole } from "../types/auth";
import type { CategoryItem, CategoryType } from "../types/budget";
import "./AccountPage.css";

type AccountTab = "account" | "categories";

function formatRoleBadge(role?: UserRole): string {
  switch (role) {
    case "admin":
      return "Platform Administrator";
    case "moderator":
      return "Financial Advisor";
    default:
      return "Student / User";
  }
}

function formatMemberSince(isoString?: string): string {
  if (!isoString) {
    return "";
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function getInitial(name?: string): string {
  const trimmed = name?.trim();
  return trimmed ? trimmed.charAt(0).toUpperCase() : "?";
}

export function AccountPage() {
  const { user, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<AccountTab>("account");

  // Account details state
  const [displayNameDraft, setDisplayNameDraft] = useState<string | null>(null);
  const displayName = displayNameDraft ?? user?.display_name ?? "";
  const [profileNotice, setProfileNotice] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // Change password state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordNotice, setPasswordNotice] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [isUpdatingPassword, setIsUpdatingPassword] = useState(false);

  // Manage categories state
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [categoryTab, setCategoryTab] = useState<CategoryType>("expense");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [categoriesLoading, setCategoriesLoading] = useState(true);
  const [categoryError, setCategoryError] = useState<string | null>(null);
  const [categoryNotice, setCategoryNotice] = useState<string | null>(null);
  const [isCreatingCategory, setIsCreatingCategory] = useState(false);
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [editingCategoryName, setEditingCategoryName] = useState("");
  const [busyCategoryId, setBusyCategoryId] = useState<number | null>(null);

  // Delete account modal state
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deleteStep, setDeleteStep] = useState<"warning" | "password">("warning");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [isDeletingAccount, setIsDeletingAccount] = useState(false);

  const loadCategories = useCallback(async () => {
    setCategoriesLoading(true);
    setCategoryError(null);
    try {
      const items = await listManageableCategories();
      setCategories(items);
    } catch (err) {
      setCategoryError(err instanceof Error ? err.message : "Failed to load categories.");
    } finally {
      setCategoriesLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCategories();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadCategories]);

  useEffect(() => {
    if (!isDeleteModalOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isDeletingAccount) {
        setIsDeleteModalOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDeleteModalOpen, isDeletingAccount]);

  const personalCategories = useMemo(
    () => categories.filter((cat) => cat.user_id !== null && cat.type === categoryTab),
    [categories, categoryTab],
  );

  const globalCategories = useMemo(
    () => categories.filter((cat) => cat.user_id === null && cat.type === categoryTab),
    [categories, categoryTab],
  );

  const handleSaveProfile = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = displayName.trim();
    setProfileNotice(null);
    setProfileError(null);

    if (trimmed.length < 2 || trimmed.length > 100) {
      setProfileError("Display name must be between 2 and 100 characters.");
      return;
    }

    setIsSavingProfile(true);
    try {
      const updated = await updateAccount({ display_name: trimmed });
      setDisplayNameDraft(updated.display_name);
      await refreshUser();
      setProfileNotice("Account details updated.");
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Failed to update account details.");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleChangePassword = async (event: FormEvent) => {
    event.preventDefault();
    setPasswordNotice(null);
    setPasswordError(null);

    if (!currentPassword) {
      setPasswordError("Please enter your current password.");
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError("New password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError("New password and confirmation do not match.");
      return;
    }
    if (newPassword === currentPassword) {
      setPasswordError("New password must be different from your current password.");
      return;
    }

    setIsUpdatingPassword(true);
    try {
      await changePassword({
        current_password: currentPassword,
        new_password: newPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordNotice("Password updated successfully.");
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Failed to update password.");
    } finally {
      setIsUpdatingPassword(false);
    }
  };

  const handleAddCategory = async (event: FormEvent) => {
    event.preventDefault();
    const trimmed = newCategoryName.trim();
    setCategoryError(null);
    setCategoryNotice(null);

    if (trimmed.length < 2 || trimmed.length > 80) {
      setCategoryError("Category name must be between 2 and 80 characters.");
      return;
    }

    setIsCreatingCategory(true);
    try {
      const created = await createPersonalCategory({ name: trimmed, type: categoryTab });
      setCategories((prev) => [...prev, created]);
      setNewCategoryName("");
      setCategoryNotice(`Added personal category "${created.name}".`);
    } catch (err) {
      setCategoryError(err instanceof Error ? err.message : "Could not create personal category.");
    } finally {
      setIsCreatingCategory(false);
    }
  };

  const handleStartRename = (cat: CategoryItem) => {
    setEditingCategoryId(cat.id);
    setEditingCategoryName(cat.name);
    setCategoryError(null);
    setCategoryNotice(null);
  };

  const handleSaveRename = async (categoryId: number) => {
    const trimmed = editingCategoryName.trim();
    if (trimmed.length < 2 || trimmed.length > 80) {
      setCategoryError("Category name must be between 2 and 80 characters.");
      return;
    }

    setBusyCategoryId(categoryId);
    setCategoryError(null);
    try {
      const updated = await updatePersonalCategory(categoryId, { name: trimmed });
      setCategories((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
      setEditingCategoryId(null);
      setEditingCategoryName("");
      setCategoryNotice(`Renamed category to "${updated.name}".`);
    } catch (err) {
      setCategoryError(err instanceof Error ? err.message : "Could not rename category.");
    } finally {
      setBusyCategoryId(null);
    }
  };

  const handleDeleteCategory = async (cat: CategoryItem) => {
    setBusyCategoryId(cat.id);
    setCategoryError(null);
    setCategoryNotice(null);
    try {
      await deletePersonalCategory(cat.id);
      setCategories((prev) => prev.filter((item) => item.id !== cat.id));
      if (editingCategoryId === cat.id) {
        setEditingCategoryId(null);
        setEditingCategoryName("");
      }
      setCategoryNotice(`Deleted personal category "${cat.name}".`);
    } catch (err) {
      setCategoryError(err instanceof Error ? err.message : "Could not delete category.");
    } finally {
      setBusyCategoryId(null);
    }
  };

  const openDeleteModal = () => {
    setDeleteStep("warning");
    setDeletePassword("");
    setDeleteError(null);
    setIsDeleteModalOpen(true);
  };

  const closeDeleteModal = () => {
    if (isDeletingAccount) {
      return;
    }
    setIsDeleteModalOpen(false);
    setDeleteStep("warning");
    setDeletePassword("");
    setDeleteError(null);
  };

  const handleDeleteAccount = async (event: FormEvent) => {
    event.preventDefault();
    setDeleteError(null);

    if (!deletePassword) {
      setDeleteError("Enter your current password to confirm account deletion.");
      return;
    }

    setIsDeletingAccount(true);
    try {
      await deleteAccount({ password: deletePassword });
      logout();
      navigate("/login", { replace: true });
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Could not delete your account.");
    } finally {
      setIsDeletingAccount(false);
    }
  };

  return (
    <AppLayout
      title="My Account"
      subtitle="Manage your profile details, password, and personal categories."
    >
      <div className="account-page">
        <div className="account-tabs" role="tablist" aria-label="Account sections">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "account"}
            className={`account-tab${activeTab === "account" ? " account-tab--active" : ""}`}
            onClick={() => setActiveTab("account")}
          >
            Account &amp; Security
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "categories"}
            className={`account-tab${activeTab === "categories" ? " account-tab--active" : ""}`}
            onClick={() => setActiveTab("categories")}
          >
            Manage Categories
          </button>
        </div>

        {activeTab === "account" && (
          <div className="account-stack">
            <section className="account-card" aria-label="Account details">
              <div className="account-identity">
                <span className="account-avatar" aria-hidden="true">
                  {getInitial(user?.display_name)}
                </span>
                <div>
                  <h3 className="account-card__title">Account Details</h3>
                  <p className="account-identity__meta">
                    <span>{formatRoleBadge(user?.role)}</span>
                    {user?.created_at && (
                      <span> &bull; Member since {formatMemberSince(user.created_at)}</span>
                    )}
                  </p>
                </div>
              </div>

              {profileNotice && (
                <div className="account-banner account-banner--success" role="status">
                  {profileNotice}
                </div>
              )}
              {profileError && (
                <div className="account-banner account-banner--error" role="alert">
                  {profileError}
                </div>
              )}

              <form className="account-form" onSubmit={(e) => void handleSaveProfile(e)} noValidate>
                <div className="account-form__grid">
                  <div className="account-field">
                    <label htmlFor="account-display-name">Display Name</label>
                    <input
                      id="account-display-name"
                      type="text"
                      value={displayName}
                      disabled={isSavingProfile}
                      onChange={(event) => setDisplayNameDraft(event.target.value)}
                      placeholder="Your display name"
                    />
                  </div>

                  <div className="account-field">
                    <label htmlFor="account-email">Email Address</label>
                    <input
                      id="account-email"
                      type="email"
                      value={user?.email ?? ""}
                      disabled
                      readOnly
                    />
                  </div>
                </div>

                <div className="account-form__actions">
                  <button
                    type="submit"
                    className="account-btn account-btn--primary"
                    disabled={isSavingProfile}
                  >
                    {isSavingProfile ? "Saving..." : "Save Profile"}
                  </button>
                </div>
              </form>
            </section>

            <section className="account-card" aria-label="Change password">
              <h3 className="account-card__title">Change Password</h3>
              <p className="account-card__subtitle">
                Choose a strong password of at least 8 characters to keep your account secure.
              </p>

              {passwordNotice && (
                <div className="account-banner account-banner--success" role="status">
                  {passwordNotice}
                </div>
              )}
              {passwordError && (
                <div className="account-banner account-banner--error" role="alert">
                  {passwordError}
                </div>
              )}

              <form
                className="account-form"
                onSubmit={(e) => void handleChangePassword(e)}
                noValidate
              >
                <div className="account-form__grid account-form__grid--three">
                  <div className="account-field">
                    <label htmlFor="account-current-password">Current Password</label>
                    <input
                      id="account-current-password"
                      type="password"
                      value={currentPassword}
                      disabled={isUpdatingPassword}
                      onChange={(event) => setCurrentPassword(event.target.value)}
                      autoComplete="current-password"
                    />
                  </div>

                  <div className="account-field">
                    <label htmlFor="account-new-password">New Password</label>
                    <input
                      id="account-new-password"
                      type="password"
                      value={newPassword}
                      disabled={isUpdatingPassword}
                      onChange={(event) => setNewPassword(event.target.value)}
                      autoComplete="new-password"
                    />
                  </div>

                  <div className="account-field">
                    <label htmlFor="account-confirm-password">Confirm New Password</label>
                    <input
                      id="account-confirm-password"
                      type="password"
                      value={confirmPassword}
                      disabled={isUpdatingPassword}
                      onChange={(event) => setConfirmPassword(event.target.value)}
                      autoComplete="new-password"
                    />
                  </div>
                </div>

                <div className="account-form__actions">
                  <button
                    type="submit"
                    className="account-btn account-btn--primary"
                    disabled={isUpdatingPassword}
                  >
                    {isUpdatingPassword ? "Updating..." : "Update Password"}
                  </button>
                </div>
              </form>
            </section>

            <section className="account-card account-card--danger" aria-label="Delete account">
              <div className="account-danger-header">
                <span className="account-danger-pill">Danger Zone</span>
                <h3 className="account-card__title">Delete Account</h3>
              </div>
              <p className="account-card__subtitle">
                Permanently delete your account and personal financial data. Some published content
                and activity records may be retained in anonymized form. This action cannot be
                undone.
              </p>

              <div className="account-form__actions">
                <button
                  type="button"
                  className="account-btn account-btn--danger"
                  onClick={openDeleteModal}
                >
                  Delete Account
                </button>
              </div>
            </section>
          </div>
        )}

        {activeTab === "categories" && (
          <div className="account-stack">
            <section className="account-card" aria-label="Manage personal categories">
              <div className="categories-header">
                <div>
                  <h3 className="account-card__title">Manage Personal Categories</h3>
                  <p className="account-card__subtitle">
                    Create, rename, or delete your personal categories.
                  </p>
                </div>

                <div className="category-type-pills" role="tablist" aria-label="Category type">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={categoryTab === "expense"}
                    className={`category-type-pill${
                      categoryTab === "expense" ? " category-type-pill--active" : ""
                    }`}
                    onClick={() => {
                      setCategoryTab("expense");
                      setEditingCategoryId(null);
                    }}
                  >
                    Expense
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={categoryTab === "income"}
                    className={`category-type-pill${
                      categoryTab === "income" ? " category-type-pill--active" : ""
                    }`}
                    onClick={() => {
                      setCategoryTab("income");
                      setEditingCategoryId(null);
                    }}
                  >
                    Income
                  </button>
                </div>
              </div>

              {categoryNotice && (
                <div className="account-banner account-banner--success" role="status">
                  {categoryNotice}
                </div>
              )}
              {categoryError && (
                <div className="account-banner account-banner--error" role="alert">
                  {categoryError}
                </div>
              )}

              <form
                className="category-add-row"
                onSubmit={(e) => void handleAddCategory(e)}
                noValidate
              >
                <input
                  type="text"
                  aria-label="New personal category name"
                  placeholder={`New ${categoryTab} category name...`}
                  value={newCategoryName}
                  disabled={isCreatingCategory}
                  onChange={(event) => setNewCategoryName(event.target.value)}
                />
                <button
                  type="submit"
                  className="account-btn account-btn--primary"
                  disabled={isCreatingCategory}
                >
                  {isCreatingCategory ? "Adding..." : "+ Add Category"}
                </button>
              </form>

              {categoriesLoading ? (
                <p className="account-muted">Loading your categories...</p>
              ) : (
                <>
                  <div className="categories-block">
                    <h4 className="categories-block__title">
                      Your Personal {categoryTab === "expense" ? "Expense" : "Income"} Categories (
                      {personalCategories.length})
                    </h4>

                    {personalCategories.length === 0 ? (
                      <p className="account-muted">
                        You haven&apos;t created any personal {categoryTab} categories yet.
                      </p>
                    ) : (
                      <ul className="personal-category-list">
                        {personalCategories.map((cat) => {
                          const isEditing = editingCategoryId === cat.id;
                          const isBusy = busyCategoryId === cat.id;

                          return (
                            <li key={cat.id} className="personal-category-item">
                              {isEditing ? (
                                <div className="personal-category-item__edit">
                                  <input
                                    type="text"
                                    aria-label={`Rename ${cat.name}`}
                                    value={editingCategoryName}
                                    disabled={isBusy}
                                    onChange={(event) => setEditingCategoryName(event.target.value)}
                                  />
                                  <button
                                    type="button"
                                    className="account-btn account-btn--primary account-btn--sm"
                                    disabled={isBusy}
                                    onClick={() => void handleSaveRename(cat.id)}
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    className="account-btn account-btn--outline account-btn--sm"
                                    disabled={isBusy}
                                    onClick={() => setEditingCategoryId(null)}
                                  >
                                    Cancel
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <div className="personal-category-item__info">
                                    <span className="personal-category-item__name">{cat.name}</span>
                                    {!cat.is_active && (
                                      <span className="category-status-pill category-status-pill--inactive">
                                        Inactive
                                      </span>
                                    )}
                                  </div>

                                  <div className="personal-category-item__actions">
                                    <button
                                      type="button"
                                      className="account-btn account-btn--outline account-btn--sm"
                                      disabled={isBusy}
                                      onClick={() => handleStartRename(cat)}
                                    >
                                      Rename
                                    </button>
                                    <button
                                      type="button"
                                      className="account-btn account-btn--danger-outline account-btn--sm"
                                      disabled={isBusy}
                                      onClick={() => void handleDeleteCategory(cat)}
                                    >
                                      Delete
                                    </button>
                                  </div>
                                </>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  <div className="categories-block">
                    <h4 className="categories-block__title">
                      Platform Global Categories (Read-only)
                    </h4>
                    <div className="global-category-chips">
                      {globalCategories.map((cat) => (
                        <span key={cat.id} className="global-category-chip">
                          {cat.name}
                        </span>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </div>

      {isDeleteModalOpen && (
        <div
          className="account-modal-backdrop"
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              closeDeleteModal();
            }
          }}
        >
          <div
            className="account-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="delete-account-modal-title"
          >
            <div className="account-modal__header">
              <div>
                <span className="account-danger-pill">Danger Zone</span>
                <h3 id="delete-account-modal-title" className="account-modal__title">
                  {deleteStep === "warning" ? "Delete your account?" : "Confirm account deletion"}
                </h3>
              </div>
              <button
                type="button"
                className="account-modal__close"
                aria-label="Close modal"
                disabled={isDeletingAccount}
                onClick={closeDeleteModal}
              >
                &times;
              </button>
            </div>

            {deleteStep === "warning" ? (
              <>
                <p className="account-card__subtitle">
                  You will lose access to your account and personal financial data, including your
                  transactions, budgets, and progress.
                </p>
                <p className="account-card__subtitle">This action cannot be undone.</p>

                <div className="account-modal__footer">
                  <button
                    type="button"
                    className="account-btn account-btn--outline"
                    onClick={closeDeleteModal}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="account-btn account-btn--danger"
                    onClick={() => {
                      setDeleteError(null);
                      setDeleteStep("password");
                    }}
                  >
                    Continue
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="account-card__subtitle">
                  For your security, please enter your password to confirm that you want to
                  permanently delete your account.
                </p>

                {deleteError && (
                  <div className="account-banner account-banner--error" role="alert">
                    {deleteError}
                  </div>
                )}

                <form
                  className="account-form"
                  onSubmit={(e) => void handleDeleteAccount(e)}
                  noValidate
                >
                  <div className="account-field">
                    <label htmlFor="account-delete-password">Current password</label>
                    <input
                      id="account-delete-password"
                      type="password"
                      value={deletePassword}
                      disabled={isDeletingAccount}
                      onChange={(event) => setDeletePassword(event.target.value)}
                      placeholder="Enter your password"
                      autoComplete="current-password"
                    />
                  </div>

                  <div className="account-modal__footer">
                    <button
                      type="button"
                      className="account-btn account-btn--outline"
                      disabled={isDeletingAccount}
                      onClick={closeDeleteModal}
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      className="account-btn account-btn--danger"
                      disabled={isDeletingAccount}
                    >
                      {isDeletingAccount ? "Deleting..." : "Delete Account"}
                    </button>
                  </div>
                </form>
              </>
            )}
          </div>
        </div>
      )}
    </AppLayout>
  );
}
