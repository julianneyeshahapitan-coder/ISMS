import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import Avatar from "../components/Avatar";
import ProductCard from "../components/ProductCard";
import { getPublicStore, listStoreCategories, listStoreProducts } from "../lib/api";
import type { ProductSummary, PublicStore, StoreCategory } from "../lib/api";
import "../styles/products.css";
import "../styles/shop.css";

export default function StorePage() {
  const { id } = useParams();
  const storeId = Number(id);
  const valid = Number.isInteger(storeId) && storeId > 0;
  const [store, setStore] = useState<PublicStore | null>(null);
  const [categories, setCategories] = useState<StoreCategory[]>([]);
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [categoryId, setCategoryId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!valid) {
      setError("Store not found.");
      setLoading(false);
      return;
    }
    let cancelled = false;
    Promise.all([getPublicStore(storeId), listStoreCategories(storeId)])
      .then(([s, c]) => {
        if (cancelled) return;
        setStore(s);
        setCategories(c);
        document.title = s.name + " | ISMS";
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load this store.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [storeId, valid]);

  useEffect(() => {
    if (!valid) return;
    let cancelled = false;
    listStoreProducts(storeId, categoryId)
      .then((p) => {
        if (!cancelled) setProducts(p);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Could not load products.");
      });
    return () => {
      cancelled = true;
    };
  }, [storeId, valid, categoryId]);

  return (
    <>
      <AppHeader />
      <main className="app-main">
        <Link to="/home" className="back-link">
          &larr; Back to listings
        </Link>

        {loading && <p className="page-subtitle">Loading...</p>}
        {error && <p className="app-error">{error}</p>}

        {store && (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 14, margin: "8px 0" }}>
              <Avatar url={store.logoUrl} fallback={store.name.trim().charAt(0).toUpperCase() || "S"} size={64} />
              <h1 className="page-title" style={{ margin: 0 }}>
                {store.name}
              </h1>
            </div>
            <p className="page-subtitle">{store.description}</p>
            <div className="seller-box">
              <p>Meet-up spot: {store.meetupLocation || "Agree with the seller"}</p>
              <p>Delivery: {store.offersDelivery ? "Seller can deliver" : "Meet-up only"}</p>
            </div>

            {categories.length > 0 && (
              <div className="chips" role="group" aria-label="Store categories">
                <button
                  type="button"
                  className={"chip" + (categoryId === null ? " chip--active" : "")}
                  aria-pressed={categoryId === null}
                  onClick={() => setCategoryId(null)}
                >
                  All
                </button>
                {categories.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    className={"chip" + (categoryId === c.id ? " chip--active" : "")}
                    aria-pressed={categoryId === c.id}
                    onClick={() => setCategoryId(c.id)}
                  >
                    {c.name} ({c.productCount})
                  </button>
                ))}
              </div>
            )}

            {products.length === 0 ? (
              <section className="empty-state">
                <h2>No products here yet</h2>
                <p>This store has no listings in this category.</p>
              </section>
            ) : (
              <div className="product-grid">
                {products.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
            )}
          </>
        )}
      </main>
    </>
  );
}
