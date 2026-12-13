import { useEffect, useState } from "react";

import type {
  AdvisorCatalogItem,
  AdvisorProfileUpdatePayload,
  PlanDurationUnit,
} from "../../types/advisor";

export interface EditAdvisorProfileModalProps {
  isOpen: boolean;
  profile: AdvisorCatalogItem;
  onClose: () => void;
  onSave: (payload: AdvisorProfileUpdatePayload) => Promise<void>;
}

const DEFAULT_HIGHLIGHTS = [
  "Personalized monthly budget architecture based on your income profile",
  "Weekly check-in checklist to keep impulse spending under control",
  "Complete action plan with habit trackers and milestone goals",
];

function padHighlights(highlights: string[]): string[] {
  const cleaned = highlights.filter((item) => item.trim().length > 0);
  if (cleaned.length >= 3) {
    return cleaned;
  }
  const padded = [...cleaned];
  for (let i = padded.length; i < 3; i += 1) {
    padded.push(DEFAULT_HIGHLIGHTS[i] ?? "");
  }
  return padded;
}

export function EditAdvisorProfileModal({
  isOpen,
  profile,
  onClose,
  onSave,
}: EditAdvisorProfileModalProps) {
  const [bio, setBio] = useState(profile.bio || profile.accreditation_details || "");
  const [planTitle, setPlanTitle] = useState(profile.plan_title || "3-Month Student Starter Plan");
  const [priceInput, setPriceInput] = useState(String(profile.consultation_price || 99));
  const [durationValueInput, setDurationValueInput] = useState(
    String(profile.plan_duration_value ?? 30),
  );
  const [durationUnit, setDurationUnit] = useState<PlanDurationUnit>(
    profile.plan_duration_unit ?? "days",
  );
  const [highlights, setHighlights] = useState<string[]>(padHighlights(profile.plan_highlights));
  const [isListed, setIsListed] = useState<boolean>(profile.is_listed);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSaving) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, isSaving, onClose]);

  if (!isOpen) {
    return null;
  }

  const handleHighlightChange = (index: number, value: string) => {
    setHighlights((prev) => prev.map((item, idx) => (idx === index ? value : item)));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const trimmedBio = bio.trim();
    const trimmedTitle = planTitle.trim();
    const parsedPrice = Number.parseFloat(priceInput);
    const parsedDuration = Number.parseInt(durationValueInput, 10);
    const cleanedHighlights = highlights.map((item) => item.trim()).filter(Boolean);

    if (trimmedBio.length < 10) {
      setErrorMessage("Bio & Credentials must be at least 10 characters.");
      return;
    }
    if (trimmedTitle.length < 3) {
      setErrorMessage("Saving Plan Title must be at least 3 characters.");
      return;
    }
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0) {
      setErrorMessage("Plan Pricing must be a positive amount in RON.");
      return;
    }
    if (!Number.isInteger(parsedDuration) || parsedDuration < 1) {
      setErrorMessage("Plan Duration must be at least 1 day or month.");
      return;
    }
    if (durationUnit === "months" && parsedDuration > 60) {
      setErrorMessage("Month-based duration cannot exceed 60 months.");
      return;
    }
    if (durationUnit === "days" && parsedDuration > 1825) {
      setErrorMessage("Day-based duration cannot exceed 1825 days.");
      return;
    }
    if (cleanedHighlights.length === 0) {
      setErrorMessage("Add at least one item under What's included.");
      return;
    }

    setErrorMessage(null);
    setIsSaving(true);
    try {
      await onSave({
        bio: trimmedBio,
        plan_title: trimmedTitle,
        consultation_price: parsedPrice,
        plan_duration_value: parsedDuration,
        plan_duration_unit: durationUnit,
        plan_highlights: cleanedHighlights,
        is_listed: isListed,
      });
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : "Failed to save advisor profile.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div
      className="advisors-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSaving) {
          onClose();
        }
      }}
    >
      <div
        className="advisors-modal advisors-modal--edit"
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-advisor-modal-title"
      >
        <div className="advisors-modal__header">
          <div>
            <h3 id="edit-advisor-modal-title" className="advisors-modal__title">
              Edit Advisor Profile &amp; Plan
            </h3>
            <p className="advisors-modal__subtitle">
              Update your public credentials, saving plan, and pricing.
            </p>
          </div>
          <button
            type="button"
            className="advisors-modal__close"
            onClick={onClose}
            aria-label="Close modal"
            disabled={isSaving}
          >
            &times;
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)}>
          <div className="advisors-modal__body advisors-edit-form">
            <div className="advisors-form-field">
              <label htmlFor="advisor-bio-input">Bio &amp; Credentials</label>
              <textarea
                id="advisor-bio-input"
                rows={4}
                value={bio}
                onChange={(event) => setBio(event.target.value)}
                placeholder="B.Sc. Finance, CFP®, cash flow coaching..."
              />
            </div>

            <div className="advisors-edit-form__row advisors-edit-form__row--triple">
              <div className="advisors-form-field advisors-form-field--grow">
                <label htmlFor="advisor-plan-title-input">Saving Plan Title</label>
                <input
                  id="advisor-plan-title-input"
                  type="text"
                  value={planTitle}
                  onChange={(event) => setPlanTitle(event.target.value)}
                  placeholder="3-Month Student Starter Plan"
                />
              </div>

              <div className="advisors-form-field advisors-form-field--price">
                <label htmlFor="advisor-plan-price-input">Plan Pricing</label>
                <div className="advisors-price-input-wrap">
                  <input
                    id="advisor-plan-price-input"
                    type="number"
                    min="1"
                    step="1"
                    value={priceInput}
                    onChange={(event) => setPriceInput(event.target.value)}
                    placeholder="99"
                  />
                  <span className="advisors-price-input-suffix">RON</span>
                </div>
              </div>

              <div className="advisors-form-field advisors-form-field--duration">
                <label htmlFor="advisor-plan-duration-input">Plan Duration</label>
                <div className="advisors-duration-inputs">
                  <input
                    id="advisor-plan-duration-input"
                    type="number"
                    min="1"
                    max={durationUnit === "months" ? 60 : 1825}
                    step="1"
                    value={durationValueInput}
                    onChange={(event) => setDurationValueInput(event.target.value)}
                    placeholder="30"
                  />
                  <select
                    aria-label="Duration unit"
                    value={durationUnit}
                    onChange={(event) =>
                      setDurationUnit(event.target.value === "months" ? "months" : "days")
                    }
                  >
                    <option value="days">Days</option>
                    <option value="months">Months</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="advisors-form-field">
              <span className="advisors-form-field__label">What&apos;s included</span>
              <div className="advisors-highlights-editor">
                {highlights.map((item, idx) => (
                  <div key={`highlight-${idx}`} className="advisors-highlight-row">
                    <span className="advisors-highlight-bullet" aria-hidden="true">
                      &bull;
                    </span>
                    <input
                      type="text"
                      aria-label={`Included feature ${idx + 1}`}
                      value={item}
                      onChange={(event) => handleHighlightChange(idx, event.target.value)}
                      placeholder="Describe what students receive..."
                    />
                  </div>
                ))}
              </div>
            </div>

            <label className="advisors-checkbox-row">
              <input
                type="checkbox"
                checked={isListed}
                onChange={(event) => setIsListed(event.target.checked)}
              />
              <span>Show my profile in the public student marketplace</span>
            </label>

            {errorMessage && (
              <div className="advisors-banner advisors-banner--error" role="alert">
                {errorMessage}
              </div>
            )}
          </div>

          <div className="advisors-modal__footer">
            <button
              type="button"
              className="advisors-btn advisors-btn--outline"
              onClick={onClose}
              disabled={isSaving}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="advisors-btn advisors-btn--primary"
              disabled={isSaving}
            >
              {isSaving ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
