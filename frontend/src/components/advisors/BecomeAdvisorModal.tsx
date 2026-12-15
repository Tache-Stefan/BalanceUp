import { type ChangeEvent, type FormEvent, useEffect, useState } from "react";

import type { AdvisorApplication, AdvisorApplicationSubmitPayload } from "../../types/advisor";

export interface BecomeAdvisorModalProps {
  isOpen: boolean;
  existingApplication: AdvisorApplication | null;
  onClose: () => void;
  onSubmit: (payload: AdvisorApplicationSubmitPayload) => Promise<void>;
}

const MAX_FILES = 5;
const MAX_FILE_SIZE_BYTES = 5 * 1024 * 1024;
const ALLOWED_ACCEPT = ".pdf,.png,.jpg,.jpeg,.webp,.doc,.docx,.txt";

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function BecomeAdvisorModal({
  isOpen,
  existingApplication,
  onClose,
  onSubmit,
}: BecomeAdvisorModalProps) {
  const [specialization, setSpecialization] = useState(existingApplication?.specialization ?? "");
  const [experienceYears, setExperienceYears] = useState(
    existingApplication?.experience_years !== null &&
      existingApplication?.experience_years !== undefined
      ? String(existingApplication.experience_years)
      : "",
  );
  const [accreditationDetails, setAccreditationDetails] = useState(
    existingApplication?.accreditation_details ?? "",
  );
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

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

  const isPending = existingApplication?.verification_status === "pending";
  const isRejected = existingApplication?.verification_status === "rejected";

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const incoming = Array.from(event.target.files ?? []);
    if (incoming.length === 0) {
      return;
    }
    const combined = [...selectedFiles, ...incoming];
    if (combined.length > MAX_FILES) {
      setFormError(`You can attach up to ${MAX_FILES} files.`);
      event.target.value = "";
      return;
    }
    const oversized = incoming.find((file) => file.size > MAX_FILE_SIZE_BYTES);
    if (oversized) {
      setFormError(`"${oversized.name}" exceeds the 5 MB file size limit.`);
      event.target.value = "";
      return;
    }
    setSelectedFiles(combined);
    event.target.value = "";
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setFormError(null);

    const trimmedDetails = accreditationDetails.trim();
    if (trimmedDetails.length < 10) {
      setFormError("Please describe your credentials or background (at least 10 characters).");
      return;
    }

    let parsedYears: number | null = null;
    if (experienceYears.trim() !== "") {
      const num = Number.parseInt(experienceYears, 10);
      if (!Number.isFinite(num) || num < 0 || num > 60) {
        setFormError("Experience years must be a whole number between 0 and 60.");
        return;
      }
      parsedYears = num;
    }

    setIsSubmitting(true);
    try {
      await onSubmit({
        accreditation_details: trimmedDetails,
        specialization: specialization.trim() || undefined,
        experience_years: parsedYears,
        attachments: selectedFiles,
      });
    } catch (error: unknown) {
      setFormError(
        error instanceof Error ? error.message : "Could not submit advisor application.",
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="advisors-modal-backdrop"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        className="advisor-apply-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="become-advisor-title"
      >
        <div className="advisor-apply-modal__header">
          <div>
            <h2 id="become-advisor-title" className="advisor-apply-modal__title">
              {isPending ? "Advisor Application Pending" : "Apply to Become a Financial Advisor"}
            </h2>
            <p className="advisor-apply-modal__subtitle">
              {isPending
                ? "An administrator will review your credentials and attachments shortly."
                : "Share your background and optional supporting documents for admin review."}
            </p>
          </div>
          <button
            type="button"
            className="advisors-modal-close"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close advisor application modal"
          >
            &times;
          </button>
        </div>

        {isPending && existingApplication ? (
          <div className="advisor-apply-modal__body">
            <div className="advisor-apply-status advisor-apply-status--pending" role="status">
              Your application is currently <strong>pending review</strong> by a platform
              administrator.
            </div>
            {existingApplication.specialization && (
              <p className="advisor-apply-summary-row">
                <strong>Specialization:</strong> {existingApplication.specialization}
              </p>
            )}
            {existingApplication.experience_years !== null && (
              <p className="advisor-apply-summary-row">
                <strong>Experience:</strong> {existingApplication.experience_years} years
              </p>
            )}
            <div className="advisor-apply-summary-box">
              <strong>Accreditation &amp; Details</strong>
              <p>{existingApplication.accreditation_details}</p>
            </div>
            {existingApplication.attachments.length > 0 && (
              <div className="advisor-apply-files">
                <strong>Submitted Attachments ({existingApplication.attachments.length})</strong>
                <ul>
                  {existingApplication.attachments.map((att) => (
                    <li key={att.id}>
                      <span>{att.filename}</span>
                      <span className="advisor-apply-file-size">{formatBytes(att.size_bytes)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="advisor-apply-modal__footer">
              <button
                type="button"
                className="advisors-btn advisors-btn--primary"
                onClick={onClose}
              >
                Close
              </button>
            </div>
          </div>
        ) : (
          <form className="advisor-apply-form" onSubmit={(e) => void handleSubmit(e)} noValidate>
            {isRejected && (
              <div className="advisor-apply-status advisor-apply-status--rejected" role="alert">
                Your previous advisor application was not approved. You can update your details and
                resubmit below.
              </div>
            )}

            {formError && (
              <div className="advisors-banner advisors-banner--error" role="alert">
                {formError}
              </div>
            )}

            <div className="advisor-apply-row">
              <div className="advisor-apply-field">
                <label htmlFor="advisor-apply-specialization">Specialization</label>
                <input
                  id="advisor-apply-specialization"
                  type="text"
                  placeholder="e.g., Student Budgeting & Debt Reduction"
                  value={specialization}
                  onChange={(event) => setSpecialization(event.target.value)}
                  disabled={isSubmitting}
                />
              </div>

              <div className="advisor-apply-field">
                <label htmlFor="advisor-apply-experience">Years of Experience</label>
                <input
                  id="advisor-apply-experience"
                  type="number"
                  min={0}
                  max={60}
                  placeholder="e.g., 3"
                  value={experienceYears}
                  onChange={(event) => setExperienceYears(event.target.value)}
                  disabled={isSubmitting}
                />
              </div>
            </div>

            <div className="advisor-apply-field">
              <label htmlFor="advisor-apply-details">
                Accreditation, Qualifications &amp; Motivation *
              </label>
              <textarea
                id="advisor-apply-details"
                rows={4}
                placeholder="Briefly describe your certifications, financial education background, and how you plan to help students..."
                value={accreditationDetails}
                onChange={(event) => setAccreditationDetails(event.target.value)}
                disabled={isSubmitting}
              />
            </div>

            <div className="advisor-apply-field">
              <label htmlFor="advisor-apply-attachments">
                Supporting Attachments (optional, up to 5 files · max 5 MB each)
              </label>
              <input
                id="advisor-apply-attachments"
                type="file"
                multiple
                accept={ALLOWED_ACCEPT}
                onChange={handleFileChange}
                disabled={isSubmitting}
              />
              <span className="advisor-apply-hint">
                Accepted formats: PDF, PNG, JPG, WEBP, DOC, DOCX, TXT (e.g. certificates, CV).
              </span>

              {selectedFiles.length > 0 && (
                <ul className="advisor-apply-selected-files">
                  {selectedFiles.map((file, idx) => (
                    <li key={`${file.name}-${idx}`}>
                      <span>
                        {file.name}{" "}
                        <em className="advisor-apply-file-size">({formatBytes(file.size)})</em>
                      </span>
                      <button
                        type="button"
                        className="advisor-apply-remove-file"
                        onClick={() => handleRemoveFile(idx)}
                        disabled={isSubmitting}
                      >
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="advisor-apply-modal__footer">
              <button
                type="button"
                className="advisors-btn advisors-btn--outline"
                onClick={onClose}
                disabled={isSubmitting}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="advisors-btn advisors-btn--primary"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Submitting..." : "Submit Application"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
