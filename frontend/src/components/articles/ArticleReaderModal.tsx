import { type ReactNode, useEffect } from "react";

import type { ArticleItem } from "../../types/article";

export interface ArticleReaderModalProps {
  article: ArticleItem | null;
  canManage: boolean;
  onClose: () => void;
  onEdit?: (article: ArticleItem) => void;
  onTogglePublish?: (article: ArticleItem) => Promise<void>;
}

function LightbulbIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 18h6" />
      <path d="M10 22h4" />
      <path d="M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1V17h6v-.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2z" />
    </svg>
  );
}

function formatMonthYear(isoString: string | null): string {
  if (!isoString) {
    return "";
  }
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return date.toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function renderInlineFormatting(text: string): ReactNode[] {
  const tokenRegex = /(\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+)\))/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null = tokenRegex.exec(text);
  let keyIdx = 0;

  while (match !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(<strong key={`b-${keyIdx++}`}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("__") && token.endsWith("__")) {
      nodes.push(<u key={`u-${keyIdx++}`}>{token.slice(2, -2)}</u>);
    } else if (token.startsWith("*") && token.endsWith("*")) {
      nodes.push(<em key={`i-${keyIdx++}`}>{token.slice(1, -1)}</em>);
    } else if (match[2] && match[3]) {
      nodes.push(
        <a
          key={`a-${keyIdx++}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="article-reader__link"
        >
          {match[2]}
        </a>,
      );
    }
    lastIndex = match.index + token.length;
    match = tokenRegex.exec(text);
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function renderContentBlocks(content: string): ReactNode[] {
  const blocks: ReactNode[] = [];
  const lines = content.split(/\r?\n/);
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith("## ") || trimmed.startsWith("### ") || trimmed.startsWith("# ")) {
      const headingText = trimmed.replace(/^#{1,3}\s+/, "");
      blocks.push(
        <h3 key={`h-${blockKey++}`} className="article-reader__heading">
          {renderInlineFormatting(headingText)}
        </h3>,
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith(">")) {
      const calloutLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        calloutLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      const combined = calloutLines.join(" ");
      const colonIdx = combined.indexOf(":");
      const hasLabel = colonIdx > 0 && colonIdx <= 28;
      blocks.push(
        <div key={`c-${blockKey++}`} className="article-reader__callout">
          <span className="article-reader__callout-icon">
            <LightbulbIcon />
          </span>
          <p className="article-reader__callout-text">
            {hasLabel ? (
              <>
                <strong>{combined.slice(0, colonIdx + 1)}</strong>{" "}
                {renderInlineFormatting(combined.slice(colonIdx + 1).trim())}
              </>
            ) : (
              renderInlineFormatting(combined)
            )}
          </p>
        </div>,
      );
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul key={`ul-${blockKey++}`} className="article-reader__list">
          {items.map((item, idx) => (
            <li key={`li-${idx}`}>{renderInlineFormatting(item)}</li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol key={`ol-${blockKey++}`} className="article-reader__list article-reader__list--ordered">
          {items.map((item, idx) => (
            <li key={`oli-${idx}`}>{renderInlineFormatting(item)}</li>
          ))}
        </ol>,
      );
      continue;
    }

    const paragraphLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !lines[i].trim().startsWith("#") &&
      !lines[i].trim().startsWith(">") &&
      !/^[-*+]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paragraphLines.push(lines[i].trim());
      i += 1;
    }
    blocks.push(
      <p key={`p-${blockKey++}`} className="article-reader__paragraph">
        {renderInlineFormatting(paragraphLines.join(" "))}
      </p>,
    );
  }

  return blocks;
}

export function ArticleReaderModal({
  article,
  canManage,
  onClose,
  onEdit,
  onTogglePublish,
}: ArticleReaderModalProps) {
  useEffect(() => {
    if (!article) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [article, onClose]);

  if (!article) {
    return null;
  }

  const displayDate = formatMonthYear(article.published_at ?? article.updated_at);
  const statusLabel =
    article.status === "published"
      ? `Published by ${article.author_name}`
      : `Draft by ${article.author_name}`;

  return (
    <div
      className="articles-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="article-reader-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="article-reader-title"
      >
        <div className="article-reader-modal__header">
          <div className="article-reader-modal__top-row">
            <div className="article-reader-modal__pills">
              <span className="article-pill article-pill--soft">
                {article.topic} &bull; {article.reading_time_minutes} min read
              </span>
              {article.status === "draft" && (
                <span className="article-pill article-pill--draft">Draft</span>
              )}
            </div>
            <button
              type="button"
              className="articles-modal-close"
              onClick={onClose}
              aria-label="Close article"
            >
              &times;
            </button>
          </div>

          <h2 id="article-reader-title" className="article-reader-modal__title">
            {article.title}
          </h2>

          <div className="article-reader-modal__meta-row">
            <p className="article-reader-modal__meta">
              {statusLabel}
              {displayDate ? ` • ${displayDate}` : ""}
            </p>
            {canManage && (
              <div className="article-reader-modal__manage-actions">
                {onEdit && (
                  <button
                    type="button"
                    className="articles-btn articles-btn--ghost"
                    onClick={() => onEdit(article)}
                  >
                    Edit
                  </button>
                )}
                {onTogglePublish && (
                  <button
                    type="button"
                    className="articles-btn articles-btn--soft"
                    onClick={() => void onTogglePublish(article)}
                  >
                    {article.status === "published" ? "Withdraw" : "Publish"}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="article-reader-modal__body">{renderContentBlocks(article.content)}</div>

        <div className="article-reader-modal__footer">
          <p className="article-reader-modal__completion">You completed this educational guide!</p>
          <button
            type="button"
            className="articles-btn articles-btn--primary articles-btn--full"
            onClick={onClose}
          >
            Done &amp; Close
          </button>
        </div>
      </div>
    </div>
  );
}
