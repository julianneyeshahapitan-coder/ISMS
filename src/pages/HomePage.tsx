import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import AppHeader from "../components/AppHeader";
import Avatar from "../components/Avatar";
import ProductCard from "../components/ProductCard";
import { listCategories, listProducts, searchStores } from "../lib/api";
import type { Category, ProductSummary, StoreSearchResult } from "../lib/api";
import "../styles/products.css";

export default function HomePage() {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("All");
  const [products, setProducts] = useState<ProductSummary[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [stores, setStores] = useState<StoreSearchResult[]>([]);

  useEffect(() => {
    document.title = "Home | ISMS";
  }, []);

  useEffect(() => {
    let cancelled = false;
    Promise.all([listProducts(), listCategories()])
      .then(([p, c]) => {
        if (cancelled) return;
        setProducts(p);
        setCategories(c);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Could not load listings.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const q = search.trim();
    if (q.length < 2) {
      setStores([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      searchStores(q)
        .then((s) => {
          if (!cancelled) setStores(s);
        })
        .catch(() => {
          if (!cancelled) setStores([]);
        });
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search]);

  useEffect(() => {
    const term = search.trim();
    let cancelled = false;
    const timer = window.setTimeout(() => {
      listProducts(term)
        .then((p) => {
          if (!cancelled) setProducts(p);
        })
        .catch(() => undefined);
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [search]);

  const shown = useMemo(() => {

    return products.filter(
      (p) =>
        (category === "All" || p.categoryName === category) &&
        true
    );
  }, [products, category, search]);

  const chips = ["All", ...categories.map((c) => c.name)];

  return (
    <>
      <AppHeader search={search} onSearchChange={setSearch} />
      <main className="app-main">
        <h1 className="page-title">Browse listings</h1>
        <p className="page-subtitle">
          School supplies and second-hand materials from students in Isulan.
        </p>

        <div className="chips" role="group" aria-label="Categories">
          {chips.map((c) => (
            <button
              key={c}
              type="button"
              className={`chip${c === category ? " chip--active" : ""}`}
              aria-pressed={c === category}
              onClick={() => setCategory(c)}
            >
              {c}
            </button>
          ))}
        </div>

        {stores.length > 0 && (
          <section aria-label="Matching stores" style={{ marginBottom: 24 }}>
            <h2 style={{ fontSize: 18, margin: "0 0 10px" }}>Stores</h2>
            <div
              style={{
                display: "grid",
                gap: 12,
                gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
              }}
            >
              {stores.map((s) => (
                <Link
                  key={s.id}
                  to={"/store/" + s.id}
                  style={{
                    display: "block",
                    textDecoration: "none",
                    color: "inherit",
                    background: "#fff",
                    border: "1px solid #d9d9d3",
                    borderRadius: 12,
                    padding: 14,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <Avatar url={s.logoUrl} fallback={s.name.trim().charAt(0).toUpperCase() || "S"} size={40} />
                    <strong style={{ fontSize: 16 }}>{s.name}</strong>
                  </div>
                  <p style={{ margin: "4px 0", fontSize: 14 }}>
                    {s.description.length > 90 ? s.description.slice(0, 90) + "..." : s.description}
                  </p>
                  <span style={{ fontSize: 13, opacity: 0.75 }}>
                    {s.productCount} {s.productCount === 1 ? "product" : "products"}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        {error && <p className="app-error">{error}</p>}

        {loading ? (
          <p className="page-subtitle">Loading...</p>
        ) : shown.length === 0 && stores.length > 0 ? null : shown.length === 0 ? (
          <section className="empty-state">
            <h2>{products.length === 0 ? "No listings yet" : "No matches"}</h2>
            <p>
              {products.length === 0
                ? "Products will appear here once students start selling."
                : "Try a different category or search."}
            </p>
          </section>
        ) : (
          <div className="product-grid">
            {shown.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        )}
      </main>
    </>
  );
}