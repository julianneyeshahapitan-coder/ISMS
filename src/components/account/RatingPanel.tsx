import { useEffect, useState } from "react";
import type { FormEvent } from "react";
import { getMyRating, saveMyRating } from "../../lib/api";

type Notice = { type: "success" | "error"; text: string } | null;

const LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

export default function RatingPanel() {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [hasRated, setHasRated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);

  useEffect(() => {
    let cancelled = false;
    getMyRating()
      .then((r) => {
        if (cancelled || !r) return;
        setRating(r.rating);
        setComment(r.comment);
        setHasRated(true);
      })
      .catch((err) => {
        if (!cancelled) {
          setNotice({
            type: "error",
            text: err instanceof Error ? err.message : "Could not load your rating.",
          });
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setNotice(null);
    if (rating < 1) {
      setNotice({ type: "error", text: "Please choose a star rating." });
      return;
    }
    setSaving(true);
    try {
      await saveMyRating(rating, comment.trim());
      setHasRated(true);
      setNotice({ type: "success", text: "Thank you for your feedback!" });
    } catch (err) {
      setNotice({
        type: "error",
        text: err instanceof Error ? err.message : "Something went wrong.",
      });
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="page-subtitle">Loading...</p>;

  return (
    <form onSubmit={handleSubmit} noValidate>
      <h2 className="panel-title">Rate ISMS</h2>
      <p className="panel-subtitle">
        {hasRated
          ? "You already rated the platform. You can update your rating anytime."
          : "How is your experience so far? Your feedback helps us improve."}
      </p>

      {notice && (
        <p className={`form-message form-message--${notice.type}`}>{notice.text}</p>
      )}

      <div className="stars" role="radiogroup" aria-label="Star rating">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            role="radio"
            aria-checked={n === rating}
            aria-label={`${n} out of 5`}
            className={`star${n <= rating ? " star--on" : ""}`}
            onClick={() => setRating(n)}
          >
            ★
          </button>
        ))}
        <span className="stars__label">{LABELS[rating]}</span>
      </div>

      <div className="field">
        <label htmlFor="rating-comment">Comment (optional)</label>
        <textarea
          id="rating-comment"
          maxLength={500}
          placeholder="Tell us what you like or what we can improve"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
        <span className="field-note">{comment.length}/500</span>
      </div>

      <button type="submit" className="btn-small btn-small--solid" disabled={saving}>
        {saving ? "Saving..." : hasRated ? "Update rating" : "Submit rating"}
      </button>
    </form>
  );
}