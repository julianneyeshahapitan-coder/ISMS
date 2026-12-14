import { useEffect, useState } from "react";
import type { ChangeEvent, FormEvent } from "react";
import { ApiError, createStore, getMyStore, removeStoreLogo, updateStore, uploadStoreLogo } from "../../lib/api";
import type { Store, StoreStatus } from "../../lib/api";
import PhotoPicker from "../PhotoPicker";
import "../../styles/store.css";

interface Values {
  name: string;
  description: string;
  meetupLocation: string;
  offersDelivery: boolean;
}

type FieldName = "name" | "description" | "meetupLocation";
type Errors = Partial<Record<FieldName, string>>;
type Notice = { type: "success" | "error"; text: string } | null;

const EMPTY: Values = { name: "", description: "", meetupLocation: "", offersDelivery: false };

const STATUS_LABEL: Record<StoreStatus, string> = {
  pending: "Under review",
  active: "Open",
  rejected: "Rejected",
  suspended: "Suspended",
};

const STATUS_BADGE: Record<StoreStatus, string> = {
  pending: "open",
  active: "answered",
  rejected: "closed",
  suspended: "closed",
};

function toValues(s: Store): Values {
  return {
    name: s.name,
    description: s.description,
    meetupLocation: s.meetupLocation,
    offersDelivery: s.offersDelivery,
  };
}

function statusMessage(store: Store): string {
  switch (store.status) {
    case "pending":
      return "Your application is being reviewed by an admin. You can still edit your details.";
    case "active":
      return "Your store is open. Adding products is coming next.";
    case "rejected":
      return store.rejectionReason
        ? `Your application was rejected: ${store.rejectionReason}. Update your details and resubmit.`
        : "Your application was rejected. Update your details and resubmit.";
    case "suspended":
      return "Your store is suspended. Please use Message an admin for help.";
  }
}

export default function StorePanel() {
  const [store, setStore] = useState<Store | null>(null);
  const [values, setValues] = useState<Values>(EMPTY);
  const [errors, setErrors] = useState<Errors>({});
  const [notice, setNotice] = useState<Notice>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getMyStore()
      .then((s) => {
        if (cancelled) return;
        setStore(s);
        if (s) setValues(toValues(s));
      })
      .catch((err) => {
        if (!cancelled) {
          setNotice({
            type: "error",
            text: err instanceof Error ? err.message : "Could not load your store.",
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

  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value, type } = e.target;
    const checked = e.target instanceof HTMLInputElement ? e.target.checked : false;
    setValues((prev) => ({ ...prev, [name]: type === "checkbox" ? checked : value }));
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setNotice(null);

    const found: Errors = {};
    if (values.name.trim().length < 3) found.name = "Store name must be at least 3 characters.";
    if (values.description.trim().length < 10) {
      found.description = "Please describe your store (at least 10 characters).";
    }
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    const input = {
      name: values.name.trim(),
      description: values.description.trim(),
      meetupLocation: values.meetupLocation.trim(),
      offersDelivery: values.offersDelivery,
    };

    setSaving(true);
    try {
      const wasRejected = store?.status === "rejected";
      const saved = store ? await updateStore(input) : await createStore(input);
      setStore(saved);
      setValues(toValues(saved));
      setNotice({
        type: "success",
        text: !store
          ? "Application submitted! An admin will review it."
          : wasRejected
            ? "Resubmitted! An admin will review it again."
            : "Store updated.",
      });
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.field === "name" || err.field === "description" || err.field === "meetupLocation")
      ) {
        setErrors({ [err.field]: err.message });
      } else {
        setNotice({
          type: "error",
          text: err instanceof Error ? err.message : "Something went wrong.",
        });
      }
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p className="page-subtitle">Loading...</p>;

  const locked = store?.status === "suspended";
  const submitLabel = !store
    ? "Submit application"
    : store.status === "rejected"
      ? "Resubmit for review"
      : "Save changes";

  return (
    <>
      <div className="panel-block">
        <h2 className="panel-title">{store ? "Your store" : "Open your store"}</h2>

        {store ? (
          <>
            <div className="store-status">
              <span className={`badge badge--${STATUS_BADGE[store.status]}`}>
                {STATUS_LABEL[store.status]}
              </span>
            </div>
            <p className="panel-subtitle">{statusMessage(store)}</p>

            <PhotoPicker
              label="Store logo"
              url={store.logoUrl}
              fallback={store.name.trim().charAt(0).toUpperCase() || "S"}
              disabled={store.status === "suspended"}
              onUpload={async (file) => {
                const url = await uploadStoreLogo(file);
                setStore({ ...store, logoUrl: url });
              }}
              onRemove={async () => {
                await removeStoreLogo();
                setStore({ ...store, logoUrl: null });
              }}
            />

            <div className="store-card">
              <h3>{store.name}</h3>
              <p>{store.description}</p>
              <p>Meet-up spot: {store.meetupLocation || "Not set"}</p>
              <p>Delivery: {store.offersDelivery ? "Yes, I can deliver" : "Meet-up only"}</p>
            </div>
          </>
        ) : (
          <>
            <p className="panel-subtitle">Sell school supplies and second-hand items to students.</p>
            <ol className="store-steps">
              <li>Fill in your store details and submit.</li>
              <li>An admin reviews your application.</li>
              <li>Once approved, your store is open. Payment is cash on meet-up or delivery.</li>
            </ol>
          </>
        )}
      </div>

      <div className="panel-block">
        <form onSubmit={handleSubmit} noValidate>
          <h2 className="panel-title">{store ? "Store details" : "Application"}</h2>

          {notice && (
            <p className={`form-message form-message--${notice.type}`}>{notice.text}</p>
          )}

          <div className="field">
            <label htmlFor="store-name">Store name</label>
            <input
              id="store-name"
              name="name"
              type="text"
              maxLength={60}
              placeholder="e.g. Julianne's Study Corner"
              value={values.name}
              onChange={handleChange}
              disabled={locked}
              aria-invalid={!!errors.name}
            />
            {errors.name && <span className="field__error">{errors.name}</span>}
          </div>

          <div className="field">
            <label htmlFor="store-description">What do you sell?</label>
            <textarea
              id="store-description"
              name="description"
              maxLength={500}
              placeholder="Tell buyers what your store offers"
              value={values.description}
              onChange={handleChange}
              disabled={locked}
              aria-invalid={!!errors.description}
            />
            <span className="field-note">{values.description.length}/500</span>
            {errors.description && <span className="field__error">{errors.description}</span>}
          </div>

          <div className="field">
            <label htmlFor="store-meetup">Usual meet-up spot (optional)</label>
            <input
              id="store-meetup"
              name="meetupLocation"
              type="text"
              maxLength={150}
              placeholder="e.g. SKSU Isulan Campus main gate"
              value={values.meetupLocation}
              onChange={handleChange}
              disabled={locked}
              aria-invalid={!!errors.meetupLocation}
            />
            {errors.meetupLocation && (
              <span className="field__error">{errors.meetupLocation}</span>
            )}
          </div>

          <div className="field">
            <label className="checkbox">
              <input
                type="checkbox"
                name="offersDelivery"
                checked={values.offersDelivery}
                onChange={handleChange}
                disabled={locked}
              />
              I can deliver to buyers
            </label>
          </div>

          <button type="submit" className="btn-small btn-small--solid" disabled={saving || locked}>
            {saving ? "Saving..." : submitLabel}
          </button>
        </form>
      </div>
    </>
  );
}