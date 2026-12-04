import { useEffect, useRef, useState } from "react";

import {
  ARTICLE_TOPICS,
  type ArticleCreatePayload,
  type ArticleItem,
  type ArticleStatus,
  type ArticleTopic,
} from "../../types/article";

export interface ArticleEditorModalProps {
  isOpen: boolean;
  editingArticle: ArticleItem | null;
  onClose: () => void;
  onSave: (payload: ArticleCreatePayload, editingId: number | null) => Promise<void>;
  onDelete?: (article: ArticleItem) => Promise<void>;
}

interface FormErrors {
  title?: string;
  readingTime?: string;
  content?: string;
}

function parseReadingTimeMinutes(raw: string): number | null {
  const match = raw.trim().match(/^(\d+)/);
  if (!match) {
    return null;
  }
  const value = Number.parseInt(match[1], 10);
  if (!Number.isFinite(value) || value < 1 || value > 60) {
    return null;
  }
  return value;
}

export function ArticleEditorModal({
  isOpen,
  editingArticle,
  onClose,
  onSave,
  onDelete,
}: ArticleEditorModalProps) {
  const [title, setTitle] = useState(editingArticle?.title ?? "");
  const [topic, setTopic] = useState<ArticleTopic>(editingArticle?.topic ?? "Basics");
  const [readingTimeInput, setReadingTimeInput] = useState(
    editingArticle ? `${editingArticle.reading_time_minutes} min read` : "4 min read",
  );
  const [content, setContent] = useState(editingArticle?.content ?? "");
  const [errors, setErrors] = useState<FormErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const contentTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const timer = window.setTimeout(() => titleInputRef.current?.focus(), 0);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) {
    return null;
  }

  const applyFormat = (prefix: string, suffix = "", placeholder = "text") => {
    const textarea = contentTextareaRef.current;
    if (!textarea) {
      setContent((prev) => `${prev}${prefix}${placeholder}${suffix}`);
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = content.slice(start, end) || placeholder;
    const nextValue = `${content.slice(0, start)}${prefix}${selected}${suffix}${content.slice(end)}`;
    setContent(nextValue);
    window.requestAnimationFrame(() => {
      textarea.focus();
      const cursorStart = start + prefix.length;
      textarea.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  const handleSubmitWithStatus = async (targetStatus: ArticleStatus) => {
    const nextErrors: FormErrors = {};
    const trimmedTitle = title.trim();
    const trimmedContent = content.trim();
    const parsedMinutes = parseReadingTimeMinutes(readingTimeInput);

    if (trimmedTitle.length < 3) {
      nextErrors.title = "Article title must be at least 3 characters.";
    } else if (trimmedTitle.length > 200) {
      nextErrors.title = "Article title cannot exceed 200 characters.";
    }

    if (parsedMinutes === null) {
      nextErrors.readingTime = "Enter a reading time between 1 and 60 minutes (e.g., 4 min read).";
    }

    if (trimmedContent.length < 10) {
      nextErrors.content = "Article content must be at least 10 characters.";
    }

    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || parsedMinutes === null) {
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onSave(
        {
          title: trimmedTitle,
          topic,
          reading_time_minutes: parsedMinutes,
          content: trimmedContent,
          status: targetStatus,
        },
        editingArticle ? editingArticle.id : null,
      );
    } catch (error: unknown) {
      setSubmitError(
        error instanceof Error ? error.message : "Could not save article. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!editingArticle || !onDelete || isSubmitting) {
      return;
    }
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      await onDelete(editingArticle);
    } catch (error: unknown) {
      setSubmitError(
        error instanceof Error ? error.message : "Could not delete article. Please try again.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="articles-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        className="article-editor-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="article-editor-title"
      >
        <div className="article-editor-modal__header">
          <div>
            <h2 id="article-editor-title" className="article-editor-modal__title">
              {editingArticle ? "Edit Educational Article" : "Create New Educational Article"}
            </h2>
            <p className="article-editor-modal__subtitle">
              Draft short, practical guidance for students and young adults.
            </p>
          </div>
          <button
            type="button"
            className="articles-modal-close"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close editor"
          >
            &times;
          </button>
        </div>

        <form
          className="article-editor-form"
          onSubmit={(event) => {
            event.preventDefault();
            void handleSubmitWithStatus("published");
          }}
          noValidate
        >
          {submitError && (
            <div className="articles-inline-alert" role="alert">
              {submitError}
            </div>
          )}

          <div className="article-editor-field">
            <label htmlFor="article-title-input" className="article-editor-label">
              Article Title
            </label>
            <input
              ref={titleInputRef}
              id="article-title-input"
              type="text"
              className="article-editor-input"
              placeholder="e.g., 5 Practical Ways to Cut Down on Food Delivery"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              disabled={isSubmitting}
            />
            {errors.title && <span className="article-editor-error">{errors.title}</span>}
          </div>

          <div className="article-editor-row">
            <div className="article-editor-field">
              <label htmlFor="article-topic-select" className="article-editor-label">
                Category
              </label>
              <select
                id="article-topic-select"
                className="article-editor-input"
                value={topic}
                onChange={(event) => setTopic(event.target.value as ArticleTopic)}
                disabled={isSubmitting}
              >
                {ARTICLE_TOPICS.map((item) => (
                  <option key={item} value={item}>
                    {item === "Basics" ? "Budgeting Basics" : item}
                  </option>
                ))}
              </select>
            </div>

            <div className="article-editor-field">
              <label htmlFor="article-reading-time-input" className="article-editor-label">
                Estimated Reading Time
              </label>
              <input
                id="article-reading-time-input"
                type="text"
                className="article-editor-input"
                placeholder="e.g., 4 min read"
                value={readingTimeInput}
                onChange={(event) => setReadingTimeInput(event.target.value)}
                disabled={isSubmitting}
              />
              {errors.readingTime && (
                <span className="article-editor-error">{errors.readingTime}</span>
              )}
            </div>
          </div>

          <div className="article-editor-field">
            <label htmlFor="article-content-textarea" className="article-editor-label">
              Content
            </label>
            <div className="article-editor-box">
              <div className="article-editor-toolbar" role="toolbar" aria-label="Text formatting">
                <button
                  type="button"
                  className="toolbar-btn toolbar-btn--bold"
                  onClick={() => applyFormat("**", "**", "bold text")}
                  disabled={isSubmitting}
                  title="Bold"
                >
                  B
                </button>
                <button
                  type="button"
                  className="toolbar-btn toolbar-btn--italic"
                  onClick={() => applyFormat("*", "*", "italic text")}
                  disabled={isSubmitting}
                  title="Italic"
                >
                  I
                </button>
                <button
                  type="button"
                  className="toolbar-btn toolbar-btn--underline"
                  onClick={() => applyFormat("__", "__", "underlined text")}
                  disabled={isSubmitting}
                  title="Underline"
                >
                  U
                </button>
                <button
                  type="button"
                  className="toolbar-btn"
                  onClick={() => applyFormat("\n## ", "\n", "Section Heading")}
                  disabled={isSubmitting}
                >
                  Heading
                </button>
                <button
                  type="button"
                  className="toolbar-btn"
                  onClick={() => applyFormat("\n- ", "", "List item")}
                  disabled={isSubmitting}
                >
                  &bull; List
                </button>
                <button
                  type="button"
                  className="toolbar-btn"
                  onClick={() => applyFormat("\n1. ", "", "Numbered item")}
                  disabled={isSubmitting}
                >
                  1. List
                </button>
                <button
                  type="button"
                  className="toolbar-btn"
                  onClick={() => applyFormat("[", "](https://example.com)", "Link text")}
                  disabled={isSubmitting}
                >
                  Link
                </button>
              </div>

              <textarea
                ref={contentTextareaRef}
                id="article-content-textarea"
                className="article-editor-textarea"
                rows={8}
                placeholder="Write article content here using clear, non-judgmental language..."
                value={content}
                onChange={(event) => setContent(event.target.value)}
                disabled={isSubmitting}
              />
            </div>
            {errors.content && <span className="article-editor-error">{errors.content}</span>}
          </div>

          <div className="article-editor-modal__footer">
            <div className="article-editor-modal__footer-left">
              <button
                type="button"
                className="articles-btn articles-btn--soft"
                disabled={isSubmitting}
                onClick={() => void handleSubmitWithStatus("draft")}
              >
                {editingArticle?.status === "published" ? "Withdraw to Draft" : "Save as Draft"}
              </button>
              {editingArticle && onDelete && (
                <button
                  type="button"
                  className="articles-btn articles-btn--danger"
                  disabled={isSubmitting}
                  onClick={() => void handleDelete()}
                >
                  Delete
                </button>
              )}
            </div>

            <div className="article-editor-modal__footer-right">
              <button
                type="button"
                className="articles-btn articles-btn--outline"
                disabled={isSubmitting}
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="articles-btn articles-btn--primary"
                disabled={isSubmitting}
              >
                {isSubmitting
                  ? "Saving..."
                  : editingArticle?.status === "published"
                    ? "Save & Keep Published"
                    : "Publish Article"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
