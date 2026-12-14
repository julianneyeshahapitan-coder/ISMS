import { useCallback, useEffect, useState } from "react";
import { adminListStores, adminStoreDecision } from "../../lib/api";
import type { AdminStore, StoreAction, StoreStatus } from "../../lib/api";

const FILTERS: { id: StoreStatus; label: string }[] = [
  { id: "pending", label: "Pending" },
  { id: "active", label: "Active" },
  { id: "rejected", label: "Rejected" },
  { id: "suspended", label: "Suspended" },
];

const BADGE: Record<StoreStatus, string> = {
  pending: "open",
  active: "answered",
  rejected: "closed",
  suspended: "closed",
};

function StoreCard({ store, onChanged }: { store: AdminStore; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const decide = async (action: StoreAction, reason?: string) => {
    setBusy(true);
    setError("");
    try {
      await adminStoreDecision(store.id, action, reason);
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  const reject = () => {
    const reason = window.prompt(
      `Reject "${store.name}"? Enter a reason the student will see:`
    );
    if (reason === null) return; // admin pressed Cancel
    void decide("reject", reason.trim());
  };

  return (
    <article className="ticket">
      <div className="ticket__head">
        <h3 className="ticket__subject">{store.name}</h3>
        <span className={`badge badge--${BADGE[store.status]}`}>{store.status}</span>
      </div>
      <p className="ticket__meta">
        {store.ownerName} ({store.ownerEmail})
        {store.ownerSchool ? ` | ${store.ownerSchool}` : ""} |{" "}
        {new Date(store.createdAt).toLocaleDateString()}
      </p>
      <p className="ticket__body">{store.description}</p>
      <p className="ticket__meta">
        Meet-up spot: {store.meetupLocation || "Not set"} | Delivery:{" "}
        {store.offersDelivery ? "Yes" : "No"}
      </p>
      {store.rejectionReason && (
        <p className="ticket__meta">Rejection reason: {store.rejectionReason}</p>
      )}

      {error && <p className="app-error">{error}</p>}

      <div className="data-table__actions">
        {store.status === "pending" && (
          <>
            <button
              type="button"
              className="btn-small btn-small--solid"
              disabled={busy}
              onClick={() => void decide("approve")}
            >
              Approve
            </button>
            <button
              type="button"
              className="btn-small btn-small--outline"
              disabled={busy}
              onClick={reject}
            >
              Reject
            </button>
          </>
        )}
        {store.status === "active" && (
          <button
            type="button"
            className="btn-small btn-small--outline"
            disabled={busy}
            onClick={() => void decide("suspend")}
          >
            Suspend
          </button>
        )}
        {store.status === "suspended" && (
          <button
            type="button"
            className="btn-small btn-small--solid"
            disabled={busy}
            onClick={() => void decide("restore")}
          >
            Restore
          </button>
        )}
      </div>
    </article>
  );
}

export default function StoresAdminPanel() {
  const [filter, setFilter] = useState<StoreStatus>("pending");
  const [stores, setStores] = useState<AdminStore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    try {
      setStores(await adminListStores(filter));
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load stores.");
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    setLoading(true);
    void load();
  }, [load]);

  return (
    <>
      <h2 className="section-title">Stores</h2>

      <div className="chips" role="group" aria-label="Store status">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            className={`chip${f.id === filter ? " chip--active" : ""}`}
            aria-pressed={f.id === filter}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {error && <p className="app-error">{error}</p>}

      {loading ? (
        <p className="page-subtitle">Loading...</p>
      ) : stores.length === 0 ? (
        <section className="empty-state">
          <h2>Nothing here</h2>
          <p>No {filter} stores.</p>
        </section>
      ) : (
        <div className="ticket-list">
          {stores.map((s) => (
            <StoreCard key={s.id} store={s} onChanged={load} />
          ))}
        </div>
      )}
    </>
  );
}