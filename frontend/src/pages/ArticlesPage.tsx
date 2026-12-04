import { useCallback, useEffect, useState } from "react";

import { ArticleEditorModal } from "../components/articles/ArticleEditorModal";
import { ArticleReaderModal } from "../components/articles/ArticleReaderModal";
import { AppLayout } from "../components/layout/AppLayout";
import { useAuth } from "../hooks/useAuth";
import {
  createArticle,
  deleteArticle,
  listArticles,
  publishArticle,
  updateArticle,
  withdrawArticle,
} from "../services/articleService";
import {
  ARTICLE_TOPICS,
  type ArticleCreatePayload,
  type ArticleItem,
  type ArticleTopic,
} from "../types/article";
import "./ArticlesPage.css";

type TopicTab = "all" | "drafts" | ArticleTopic;

function SearchIcon() {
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
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function ShieldCheckIcon() {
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
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <path d="m9 12 2 2 4-4" />
    </svg>
  );
}

function WalletIcon() {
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
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </svg>
  );
}

function CartIcon() {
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

function BookOpenIcon() {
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

function TopicIcon({ topic }: { topic: ArticleTopic }) {
  switch (topic) {
    case "Saving":
      return <ShieldCheckIcon />;
    case "Budgeting":
      return <WalletIcon />;
    case "Student Life":
      return <CartIcon />;
    default:
      return <BookOpenIcon />;
  }
}

function formatUpdatedDate(isoString: string | null): string {
  if (!isoString) {
    return "";
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

export function ArticlesPage() {
  const { user } = useAuth();
  const isAuthorRole = user?.role === "moderator" || user?.role === "admin";

  const [articles, setArticles] = useState<ArticleItem[]>([]);
  const [publishedCount, setPublishedCount] = useState(0);
  const [draftCount, setDraftCount] = useState(0);

  const [activeTab, setActiveTab] = useState<TopicTab>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [readingArticle, setReadingArticle] = useState<ArticleItem | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingArticle, setEditingArticle] = useState<ArticleItem | null>(null);

  const [refreshTick, setRefreshTick] = useState(0);

  const reloadArticles = useCallback(() => {
    setRefreshTick((tick) => tick + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function fetchArticles() {
      setErrorMessage(null);
      try {
        const data = await listArticles();
        if (cancelled) {
          return;
        }
        setArticles(data.items);
        setPublishedCount(data.published_count);
        setDraftCount(data.draft_count);
      } catch (error: unknown) {
        if (!cancelled) {
          setErrorMessage(
            error instanceof Error ? error.message : "Unable to load educational articles.",
          );
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void fetchArticles();

    return () => {
      cancelled = true;
    };
  }, [refreshTick]);

  const canManageArticle = (article: ArticleItem): boolean => {
    if (!user) {
      return false;
    }
    if (user.role === "admin") {
      return true;
    }
    return user.role === "moderator" && article.author_id === user.id;
  };

  const handleOpenCreate = () => {
    setEditingArticle(null);
    setIsEditorOpen(true);
  };

  const handleOpenEdit = (article: ArticleItem) => {
    setReadingArticle(null);
    setEditingArticle(article);
    setIsEditorOpen(true);
  };

  const handleSaveArticle = async (payload: ArticleCreatePayload, editingId: number | null) => {
    setActionError(null);
    if (editingId !== null) {
      await updateArticle(editingId, payload);
    } else {
      await createArticle(payload);
    }
    setIsEditorOpen(false);
    setEditingArticle(null);
    reloadArticles();
  };

  const handleDeleteArticle = async (article: ArticleItem) => {
    setActionError(null);
    await deleteArticle(article.id);
    setIsEditorOpen(false);
    setEditingArticle(null);
    setReadingArticle(null);
    reloadArticles();
  };

  const handleTogglePublish = async (article: ArticleItem) => {
    setActionError(null);
    try {
      const updated =
        article.status === "published"
          ? await withdrawArticle(article.id)
          : await publishArticle(article.id);
      if (readingArticle?.id === article.id) {
        setReadingArticle(updated);
      }
      reloadArticles();
    } catch (error: unknown) {
      setActionError(
        error instanceof Error ? error.message : "Could not update article publication status.",
      );
    }
  };

  const headerActions = isAuthorRole ? (
    <div className="articles-moderator-bar">
      <span className="articles-role-pill">
        {user?.role === "admin" ? "Role: Admin" : "Role: Content Moderator"}
      </span>
      <span className="articles-count-meta">
        {publishedCount} Published &bull; {draftCount} {draftCount === 1 ? "Draft" : "Drafts"}
      </span>
      <button
        type="button"
        className="articles-btn articles-btn--primary"
        onClick={handleOpenCreate}
      >
        + New Article
      </button>
    </div>
  ) : undefined;

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const filteredArticles = articles.filter((article) => {
    if (activeTab === "drafts") {
      if (article.status !== "draft") {
        return false;
      }
    } else if (activeTab !== "all") {
      if (article.topic !== activeTab) {
        return false;
      }
    }
    if (normalizedSearch) {
      const haystack = `${article.title} ${article.topic} ${article.content}`.toLowerCase();
      if (!haystack.includes(normalizedSearch)) {
        return false;
      }
    }
    return true;
  });

  const showFeaturedHero =
    activeTab === "all" &&
    normalizedSearch === "" &&
    filteredArticles.some((item) => item.status === "published");

  const featuredArticle = showFeaturedHero
    ? (filteredArticles.find((item) => item.status === "published") ?? null)
    : null;

  const gridArticles = featuredArticle
    ? filteredArticles.filter((item) => item.id !== featuredArticle.id)
    : filteredArticles;

  const filterTabs: { id: TopicTab; label: string }[] = [
    { id: "all", label: "All" },
    ...ARTICLE_TOPICS.map((topic) => ({ id: topic as TopicTab, label: topic })),
    ...(isAuthorRole ? [{ id: "drafts" as TopicTab, label: `Drafts (${draftCount})` }] : []),
  ];

  return (
    <AppLayout
      title="Financial Education"
      subtitle="Bite-sized guides to help you master personal budgeting and smart spending."
      headerActions={headerActions}
    >
      <div className="articles-page">
        {/* Search Bar */}
        <div className="articles-search-wrap">
          <span className="articles-search-icon">
            <SearchIcon />
          </span>
          <input
            type="search"
            className="articles-search-input"
            placeholder="Search topics (budgeting, emergency funds, debt)..."
            aria-label="Search educational articles"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
        </div>

        {/* Topic Filter Pills */}
        <div className="articles-tabs" role="tablist" aria-label="Filter articles by topic">
          {filterTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              className={`articles-tab${activeTab === tab.id ? " articles-tab--active" : ""}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {actionError && (
          <div className="articles-inline-alert" role="alert">
            {actionError}
          </div>
        )}

        {isLoading && (
          <div className="articles-state-card" role="status">
            Loading financial education guides...
          </div>
        )}

        {!isLoading && errorMessage && (
          <div className="articles-state-card articles-state-card--error" role="alert">
            <p>{errorMessage}</p>
            <button
              type="button"
              className="articles-btn articles-btn--primary"
              onClick={reloadArticles}
            >
              Retry
            </button>
          </div>
        )}

        {!isLoading && !errorMessage && filteredArticles.length === 0 && (
          <div className="articles-state-card">
            <p>
              {activeTab === "drafts"
                ? "You have no draft articles right now."
                : "No educational articles match your current filter."}
            </p>
            {isAuthorRole && (
              <button
                type="button"
                className="articles-btn articles-btn--primary"
                onClick={handleOpenCreate}
              >
                + New Article
              </button>
            )}
          </div>
        )}

        {!isLoading && !errorMessage && filteredArticles.length > 0 && (
          <>
            {/* Editor's Pick Featured Card */}
            {featuredArticle && (
              <section className="featured-article" aria-label="Editor's Pick">
                <div className="featured-article__content">
                  <span className="article-pill article-pill--soft">
                    Editor&apos;s Pick &bull; {featuredArticle.reading_time_minutes} min read
                  </span>

                  <h3 className="featured-article__title">{featuredArticle.title}</h3>
                  <p className="featured-article__excerpt">{featuredArticle.excerpt}</p>

                  <div className="featured-article__actions">
                    <button
                      type="button"
                      className="articles-btn articles-btn--primary"
                      onClick={() => setReadingArticle(featuredArticle)}
                    >
                      Read Article
                    </button>
                    <span className="featured-article__meta">
                      By {featuredArticle.author_name} &bull; Updated{" "}
                      {formatUpdatedDate(
                        featuredArticle.published_at ?? featuredArticle.updated_at,
                      )}
                    </span>
                    {canManageArticle(featuredArticle) && (
                      <div className="article-card__manage">
                        <button
                          type="button"
                          className="articles-link-btn"
                          onClick={() => handleOpenEdit(featuredArticle)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="articles-link-btn"
                          onClick={() => void handleTogglePublish(featuredArticle)}
                        >
                          Withdraw
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <aside className="structure-widget" aria-label="50/30/20 budgeting structure">
                  <p className="structure-widget__title">A little structure. More balance.</p>
                  <div className="structure-widget__bar" aria-hidden="true">
                    <span className="structure-widget__seg structure-widget__seg--needs" />
                    <span className="structure-widget__seg structure-widget__seg--wants" />
                    <span className="structure-widget__seg structure-widget__seg--savings" />
                  </div>
                  <ul className="structure-widget__legend">
                    <li>
                      <span className="structure-widget__label">
                        <span className="structure-widget__dot structure-widget__dot--needs" />
                        Needs
                      </span>
                      <strong>50%</strong>
                    </li>
                    <li>
                      <span className="structure-widget__label">
                        <span className="structure-widget__dot structure-widget__dot--wants" />
                        Wants
                      </span>
                      <strong>30%</strong>
                    </li>
                    <li>
                      <span className="structure-widget__label">
                        <span className="structure-widget__dot structure-widget__dot--savings" />
                        Savings
                      </span>
                      <strong>20%</strong>
                    </li>
                  </ul>
                </aside>
              </section>
            )}

            {/* Articles Grid */}
            {gridArticles.length > 0 && (
              <section className="articles-grid" aria-label="Educational articles">
                {gridArticles.map((article) => (
                  <article key={article.id} className="article-card">
                    <div className="article-card__top">
                      <span className="article-card__icon">
                        <TopicIcon topic={article.topic} />
                      </span>
                      <span className="article-card__meta">
                        {article.topic} &bull; {article.reading_time_minutes} min read
                      </span>
                      {article.status === "draft" && (
                        <span className="article-pill article-pill--draft">Draft</span>
                      )}
                    </div>

                    <h4 className="article-card__title">{article.title}</h4>
                    <p className="article-card__excerpt">{article.excerpt}</p>

                    <div className="article-card__footer">
                      <button
                        type="button"
                        className="article-card__read-more"
                        onClick={() => setReadingArticle(article)}
                      >
                        Read more &rarr;
                      </button>

                      {canManageArticle(article) && (
                        <div className="article-card__manage">
                          <button
                            type="button"
                            className="articles-link-btn"
                            onClick={() => handleOpenEdit(article)}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="articles-link-btn"
                            onClick={() => void handleTogglePublish(article)}
                          >
                            {article.status === "published" ? "Withdraw" : "Publish"}
                          </button>
                        </div>
                      )}
                    </div>
                  </article>
                ))}
              </section>
            )}
          </>
        )}
      </div>

      <ArticleReaderModal
        article={readingArticle}
        canManage={readingArticle ? canManageArticle(readingArticle) : false}
        onClose={() => setReadingArticle(null)}
        onEdit={handleOpenEdit}
        onTogglePublish={handleTogglePublish}
      />

      {isAuthorRole && isEditorOpen && (
        <ArticleEditorModal
          key={editingArticle ? `edit-${editingArticle.id}` : "create-new"}
          isOpen={isEditorOpen}
          editingArticle={editingArticle}
          onClose={() => {
            setIsEditorOpen(false);
            setEditingArticle(null);
          }}
          onSave={handleSaveArticle}
          onDelete={handleDeleteArticle}
        />
      )}
    </AppLayout>
  );
}
