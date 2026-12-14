import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { getMyStore } from "../../lib/api";
import type { Store } from "../../lib/api";
import { getSellerSummary } from "../../lib/shop";
import type { SellerSummary } from "../../lib/shop";
import { formatPrice } from "../../lib/products";
import OrdersPanel from "./OrdersPanel";
import ProductsPanel from "./ProductsPanel";
import StorePanel from "./StorePanel";
import StarRating from "../StarRating";
import "../../styles/seller.css";

type Tab = "overview" | "orders" | "products" | "store";

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "orders", label: "Orders" },
  { id: "products", label: "Products" },
  { id: "store", label: "Store" },
];

export default function SellerDashboard() {
  const [store, setStore] = useState<Store | null | undefined>(undefined);
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => {
    const wanted = searchParams.get("tab");
    return TABS.some((t) => t.id === wanted) ? (wanted as Tab) : "overview";
  });
  const [summary, setSummary] = useState<SellerSummary | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    getMyStore()
      .then((s) => {
        if (!cancelled) setStore(s);
      })
      .catch((err) => {
        if (!cancelled) {
          setStore(null);
          setError(err instanceof Error ? err.message : "Could not load your store.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const refreshSummary = useCallback(async () => {
    try {
      setSummary(await getSellerSummary());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load your summary.");
    }
  }, []);

  const open = store?.status === "active";
  useEffect(() => {
    if (open) void refreshSummary();
  }, [open, refreshSummary, tab]);

  if (store === undefined) return <p className="page-subtitle">Loading...</p>;

  // Not open yet: the application (or its review status) is the whole dashboard.
  if (!open) {
    return (
      <div className="seller seller--apply">
        {error && <p className="app-error">{error}</p>}
        <StorePanel />
      </div>
    );
  }

  return (
    <div className="seller">
      <div className="seller__head">
        <div>
          <h2 className="panel-title">{store.name}</h2>
          <p className="panel-subtitle">Your seller dashboard</p>
        </div>
      </div>

      <div className="chips" role="tablist" aria-label="Seller dashboard">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={t.id === tab}
            className={`chip${t.id === tab ? " chip--active" : ""}`}
            onClick={() => setTab(t.id)}
          >
            {t.label}
            {t.id === "orders" && summary && summary.toAccept > 0 && (
              <span className="chip__count">{summary.toAccept}</span>
            )}
          </button>
        ))}
      </div>

      {error && <p className="app-error">{error}</p>}

      {tab === "overview" && (
        <div>
          <div className="stat-row">
            <button type="button" className="stat-card stat-card--link" onClick={() => setTab("orders")}>
              <div className="stat-card__value">{summary?.toAccept ?? "-"}</div>
              <div className="stat-card__label">Orders to accept</div>
            </button>
            <button type="button" className="stat-card stat-card--link" onClick={() => setTab("orders")}>
              <div className="stat-card__value">{summary?.toHandOver ?? "-"}</div>
              <div className="stat-card__label">To hand over</div>
            </button>
            <button type="button" className="stat-card stat-card--link" onClick={() => setTab("products")}>
              <div className="stat-card__value">{summary?.activeListings ?? "-"}</div>
              <div className="stat-card__label">Active listings</div>
            </button>
            <div className="stat-card">
              <div className="stat-card__value">{summary?.unitsInStock ?? "-"}</div>
              <div className="stat-card__label">Units in stock</div>
            </div>
            <div className="stat-card">
              <div className="stat-card__value">{summary?.unitsSold ?? "-"}</div>
              <div className="stat-card__label">Units sold</div>
            </div>
            <div className="stat-card">
              <div className="stat-card__value">{summary ? formatPrice(summary.revenue) : "-"}</div>
              <div className="stat-card__label">Sales (completed orders)</div>
            </div>
          </div>

          <div className="seller__cols">
            <section className="settings-card">
              <h3>Your rating</h3>
              {summary && summary.ratingCount > 0 && summary.ratingAverage !== null ? (
                <p className="seller__rating">
                  <StarRating value={summary.ratingAverage} size={22} />
                  <strong>{summary.ratingAverage.toFixed(1)}</strong>
                  <span>
                    from {summary.ratingCount} {summary.ratingCount === 1 ? "review" : "reviews"}
                  </span>
                </p>
              ) : (
                <p className="field-note">No reviews yet. Buyers can review once they receive their order.</p>
              )}
            </section>

            <section className="settings-card">
              <h3>Running low</h3>
              {summary && summary.lowStock.length > 0 ? (
                <ul className="low-list">
                  {summary.lowStock.map((l) => (
                    <li key={`${l.productId}-${l.variantName}`}>
                      <span>
                        {l.title}
                        {l.variantName !== "Standard" ? ` (${l.variantName})` : ""}
                      </span>
                      <strong>{l.stock === 0 ? "Sold out" : `${l.stock} left`}</strong>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="field-note">Nothing is running low.</p>
              )}
              <button type="button" className="btn-small btn-small--outline" onClick={() => setTab("products")}>
                Manage products
              </button>
            </section>
          </div>
        </div>
      )}

      {tab === "orders" && <OrdersPanel role="seller" onChanged={() => void refreshSummary()} />}
      {tab === "products" && <ProductsPanel onChanged={() => void refreshSummary()} />}
      {tab === "store" && <StorePanel />}
    </div>
  );
}
