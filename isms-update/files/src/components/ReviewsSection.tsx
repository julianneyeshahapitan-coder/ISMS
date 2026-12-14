import { useCallback, useEffect, useRef, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { useLocation } from "react-router-dom";
import { assetUrl } from "../lib/api";
import { getReviews, submitReview } from "../lib/shop";
import type { ReviewData } from "../lib/shop";
import StarRating from "./StarRating";
import "../styles/shop.css";

const MAX_PHOTOS = 4;
const MAX_BYTES = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const LABELS = ["", "Poor", "Fair", "Good", "Very good", "Excellent"];

interface Photo {
  id: number;
  file: File;
  preview: string;
}

interface ReviewsSectionProps {
  productId: number;
  onChanged: () => void;
}

export default function ReviewsSection({ productId, onChanged }: ReviewsSectionProps) {
  const [data, setData] = useState<ReviewData | null>(null);
  const [error, setError] = useState("");
  const [orderId, setOrderId] = useState<number | null>(null);
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [formError, setFormError] = useState("");
  const [sent, setSent] = useState(false);
  const [saving, setSaving] = useState(false);
  const nextId = useRef(1);
  const photosRef = useRef<Photo[]>([]);
  const location = useLocation();

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // Free the photo previews when leaving the page.
  useEffect(() => {
    return () => {
      photosRef.current.forEach((p) => URL.revokeObjectURL(p.preview));
    };
  }, []);

  const load = useCallback(async () => {
    try {
      setData(await getReviews(productId));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load reviews.");
    }
  }, [productId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Links like /product/1#reviews scroll down to this section.
  useEffect(() => {
    if (data && location.hash === "#reviews") {
      document.getElementById("reviews")?.scrollIntoView({ behavior: "smooth" });
    }
  }, [data, location.hash]);

  const addPhotos = (e: ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    e.target.value = "";
    const next = [...photos];
    let problem = "";
    for (const file of picked) {
      if (!TYPES.includes(file.type)) {
        problem = "Only JPG, PNG, or WebP photos are allowed.";
        continue;
      }
      if (file.size > MAX_BYTES) {
        problem = "Each photo must be 5 MB or smaller.";
        continue;
      }
      if (next.length >= MAX_PHOTOS) {
        problem = `You can add up to ${MAX_PHOTOS} photos.`;
        break;
      }
      next.push({ id: nextId.current++, file, preview: URL.createObjectURL(file) });
    }
    setPhotos(next);
    setFormError(problem);
  };

  const removePhoto = (id: number) => {
    setPhotos((prev) => {
      const gone = prev.find((p) => p.id === id);
      if (gone) URL.revokeObjectURL(gone.preview);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError("");
    setSent(false);
    const target = data?.reviewableOrders.find((o) => o.orderId === orderId) ?? data?.reviewableOrders[0];
    if (!target) return;
    if (rating < 1) {
      setFormError("Please choose a star rating.");
      return;
    }

    const form = new FormData();
    form.append("orderId", String(target.orderId));
    form.append("rating", String(rating));
    form.append("comment", comment.trim());
    photos.forEach((p) => form.append("photos", p.file));

    setSaving(true);
    try {
      await submitReview(form);
      photos.forEach((p) => URL.revokeObjectURL(p.preview));
      setPhotos([]);
      setRating(0);
      setComment("");
      setSent(true);
      await load();
      onChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <section id="reviews" className="reviews">
      <h2 className="section-title">Reviews</h2>

      {error && <p className="app-error">{error}</p>}
      {sent && <p className="form-message form-message--success">Thank you! Your review was posted.</p>}

      {data && (
        <>
          {data.reviewableOrders.length > 0 && (
            <form className="review-form" onSubmit={handleSubmit} noValidate>
              <h3>Write a review</h3>
              <p className="panel-subtitle">You received this item. Tell other students what you think.</p>

              {data.reviewableOrders.length > 1 && (
                <div className="field">
                  <label htmlFor="review-order">Which purchase are you reviewing?</label>
                  <select
                    id="review-order"
                    className="plain-input"
                    value={orderId ?? data.reviewableOrders[0]?.orderId}
                    onChange={(e) => setOrderId(Number(e.target.value))}
                  >
                    {data.reviewableOrders.map((o) => (
                      <option key={o.orderId} value={o.orderId}>
                        {o.variantName ?? "This item"} x {o.quantity}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {data.reviewableOrders.length === 1 && data.reviewableOrders[0]?.variantName && (
                <p className="field-note">Reviewing: {data.reviewableOrders[0].variantName}</p>
              )}

              <div className="rate-pick" role="radiogroup" aria-label="Your rating">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    role="radio"
                    aria-checked={n === rating}
                    aria-label={`${n} out of 5`}
                    className={`rate-pick__star${n <= rating ? " rate-pick__star--on" : ""}`}
                    onClick={() => setRating(n)}
                  >
                    {"\u2605"}
                  </button>
                ))}
                <span className="rate-pick__label">{LABELS[rating]}</span>
              </div>

              <textarea
                className="review-form__text"
                maxLength={1000}
                placeholder="How is the item? Is it as described? Was the seller honest?"
                aria-label="Your comment"
                value={comment}
                onChange={(e) => setComment(e.target.value)}
              />

              <div className="review-form__photos">
                <label className="btn-small btn-small--outline">
                  Add photos
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    hidden
                    onChange={addPhotos}
                  />
                </label>
                <span className="field-note">
                  Up to {MAX_PHOTOS} photos (JPG, PNG, or WebP, 5 MB each).
                </span>
              </div>

              {photos.length > 0 && (
                <div className="photo-previews">
                  {photos.map((p, i) => (
                    <div key={p.id} className="photo-preview">
                      <img src={p.preview} alt={`Photo ${i + 1}`} />
                      <button
                        type="button"
                        className="photo-preview__remove"
                        aria-label={`Remove photo ${i + 1}`}
                        onClick={() => removePhoto(p.id)}
                      >
                        x
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {formError && <p className="field__error">{formError}</p>}

              <button type="submit" className="btn-small btn-small--solid" disabled={saving}>
                {saving ? "Posting..." : "Post review"}
              </button>
            </form>
          )}

          <div className="reviews__grid">
            <div className="rv-summary">
              {data.count === 0 || data.average === null ? (
                <p className="rv-summary__empty">
                  No reviews yet. Buyers can review after they receive the item.
                </p>
              ) : (
                <>
                  <div className="rv-summary__score">{data.average.toFixed(1)}</div>
                  <StarRating value={data.average} size={22} />
                  <p className="rv-summary__count">
                    {data.count} {data.count === 1 ? "review" : "reviews"}
                  </p>
                  <div className="rv-bars">
                    {[5, 4, 3, 2, 1].map((n) => {
                      const c = data.distribution[String(n)] ?? 0;
                      const pct = data.count > 0 ? (c / data.count) * 100 : 0;
                      return (
                        <div key={n} className="rv-bar-row">
                          <span>{n} {"\u2605"}</span>
                          <div className="rv-bar">
                            <div className="rv-bar__fill" style={{ width: `${pct}%` }} />
                          </div>
                          <span>{c}</span>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>

            <div className="rv-list">
              {data.reviews.map((r) => (
                <article key={r.id} className="review">
                  <div className="review__head">
                    <strong>{r.reviewer}</strong>
                    <span className="review__date">{new Date(r.createdAt).toLocaleDateString()}</span>
                  </div>
                  <StarRating value={r.rating} size={16} />
                  {r.variantName && <p className="review__choice">Bought: {r.variantName}</p>}
                  {r.comment && <p className="review__text">{r.comment}</p>}
                  {r.photos.length > 0 && (
                    <div className="review__photos">
                      {r.photos.map((url) => (
                        <a key={url} href={assetUrl(url)} target="_blank" rel="noopener noreferrer">
                          <img src={assetUrl(url)} alt="Photo from the buyer" loading="lazy" />
                        </a>
                      ))}
                    </div>
                  )}
                </article>
              ))}
            </div>
          </div>
        </>
      )}
    </section>
  );
}